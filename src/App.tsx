/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { DEFAULT_SETTINGS, type EyeSettings } from './engine/eyeTypes';
import { GazeController } from './engine/gazeController';
import { ParticleField } from './engine/particleField';

const PHOTO_ASPECT = 268 / 640;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gazeRef = useRef<GazeController | null>(null);
  const fieldRef = useRef<ParticleField | null>(null);
  const settingsRef = useRef<EyeSettings>(DEFAULT_SETTINGS);
  const idleTimerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<EyeSettings>(DEFAULT_SETTINGS);
  const [uiVisible, setUiVisible] = useState(true);
  const [uiHidden, setUiHidden] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dotCount, setDotCount] = useState(() => {
    const cols = DEFAULT_SETTINGS.density;
    return cols * Math.round(cols * PHOTO_ASPECT);
  });

  useEffect(() => {
    settingsRef.current = settings;
    const cols = Math.round(Math.max(110, Math.min(240, settings.density)));
    const rows = Math.round(cols * PHOTO_ASPECT);
    setDotCount(cols * rows);
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<EyeSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const revealUI = useCallback(() => {
    if (uiHidden) return;
    setUiVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setUiVisible(false);
    }, 3600);
  }, [uiHidden]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        // Ignore browsers blocking fullscreen in restricted iframes
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    revealUI();
  }, [revealUI]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Main animation loop & DPR-aware resize management
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const gaze = new GazeController();
    const field = new ParticleField();
    gazeRef.current = gaze;
    fieldRef.current = field;
    setDotCount(field.dotCount);

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    motionQuery.addEventListener('change', onMotionChange);

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const current = settingsRef.current;
      const gazeState = current.paused
        ? gaze.update(0, current.gazeMode, reducedMotion, current.eyelidMode)
        : gaze.update(dt, current.gazeMode, reducedMotion, current.eyelidMode);

      field.render(ctx, viewW, viewH, dt, gazeState, current, reducedMotion);

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    revealUI();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      motionQuery.removeEventListener('change', onMotionChange);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, [revealUI]);

  // Subtle keyboard shortcuts (Space = blink, C = closed pose, F = fullscreen, H = hide UI, 1/2/3 = mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (settingsRef.current.eyelidMode === 'closed') {
          updateSettings({ eyelidMode: 'auto' });
        }
        gazeRef.current?.triggerBlink(1.0);
      } else if (e.key === 'c' || e.key === 'C') {
        updateSettings({
          eyelidMode: settingsRef.current.eyelidMode === 'closed' ? 'auto' : 'closed',
        });
        revealUI();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'h' || e.key === 'H') {
        setUiHidden((prev) => {
          const next = !prev;
          if (!next) setUiVisible(true);
          return next;
        });
        setDrawerOpen(false);
      } else if (e.key === '1') {
        updateSettings({ mode: 'matrix' });
        revealUI();
      } else if (e.key === '2') {
        updateSettings({ mode: 'organic' });
        revealUI();
      } else if (e.key === '3') {
        updateSettings({ mode: 'disperse' });
        revealUI();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revealUI, toggleFullscreen, updateSettings]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    revealUI();
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    gazeRef.current?.setPointer(nx, ny);
    fieldRef.current?.setPointer(e.clientX, e.clientY, rect, true);
  };

  const handlePointerLeave = () => {
    fieldRef.current?.setPointer(0, 0, new DOMRect(), false);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (uiHidden) {
      setUiHidden(false);
      setUiVisible(true);
    } else {
      revealUI();
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    gazeRef.current?.lookAt(nx * 0.75, ny * 0.55, 2.2);
    fieldRef.current?.triggerRipple(e.clientX, e.clientY, rect);
  };

  const handleCanvasDoubleClick = () => {
    gazeRef.current?.triggerBlink(1.0);
  };

  const handleBlink = useCallback(() => {
    if (settingsRef.current.eyelidMode === 'closed') {
      updateSettings({ eyelidMode: 'auto' });
    }
    gazeRef.current?.triggerBlink(1.0);
    revealUI();
  }, [revealUI, updateSettings]);

  const handleWave = useCallback(() => {
    if (settingsRef.current.mode === 'disperse') {
      updateSettings({ mode: 'matrix' });
    }
    fieldRef.current?.triggerWave();
    revealUI();
  }, [revealUI, updateSettings]);

  const handleHideUI = useCallback(() => {
    setDrawerOpen(false);
    setUiHidden(true);
    setUiVisible(false);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black">
      {/* Full-viewport interactive particle eye portrait */}
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleCanvasClick}
        onDoubleClick={handleCanvasDoubleClick}
        aria-label="Interactive illuminated particle portrait recreated from reference photographs of a Bengali woman's eyes"
        className="block h-full w-full cursor-crosshair touch-none"
      />

      {/* Quiet minimal wordmark anchored cleanly at top-left */}
      <header
        className={`pointer-events-none fixed inset-x-0 top-0 z-10 flex items-baseline justify-between px-6 py-5 transition-opacity duration-300 ${
          !uiHidden && (uiVisible || drawerOpen) ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <h1
          className="text-xl tracking-wide text-[#f4efe4]/90 whitespace-nowrap"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Nayan
        </h1>
        <p className="hidden text-xs tracking-wide text-stone-400/80 sm:block">
          Click to look · Space to blink · C to close · F fullscreen · H to hide
        </p>
      </header>

      {/* Auto-fading gallery controls */}
      {!uiHidden && (
        <ControlDock
          settings={settings}
          visible={uiVisible}
          drawerOpen={drawerOpen}
          isFullscreen={isFullscreen}
          dotCount={dotCount}
          onUpdate={updateSettings}
          onToggleDrawer={() => {
            setDrawerOpen((prev) => !prev);
            revealUI();
          }}
          onToggleFullscreen={toggleFullscreen}
          onBlink={handleBlink}
          onWave={handleWave}
          onHideUI={handleHideUI}
        />
      )}
    </main>
  );
}
