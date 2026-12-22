import {
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Waves,
  X,
} from 'lucide-react';
import {
  TONE_PALETTES,
  type BindiStyle,
  type DotTone,
  type EyelidMode,
  type EyeSettings,
  type VisualMode,
} from '../engine/eyeTypes';

interface ControlDockProps {
  settings: EyeSettings;
  visible: boolean;
  drawerOpen: boolean;
  isFullscreen: boolean;
  dotCount: number;
  onUpdate: (patch: Partial<EyeSettings>) => void;
  onToggleDrawer: () => void;
  onToggleFullscreen: () => void;
  onBlink: () => void;
  onWave: () => void;
  onHideUI: () => void;
}

const MODES: Array<{ id: VisualMode; label: string }> = [
  { id: 'matrix', label: 'Matrix' },
  { id: 'organic', label: 'Organic' },
  { id: 'disperse', label: 'Disperse' },
];

const BINDI_OPTIONS: Array<{ id: BindiStyle; label: string }> = [
  { id: 'classic', label: 'Bindi' },
  { id: 'mark', label: 'Mark' },
  { id: 'none', label: 'Clear' },
];

const EYELID_OPTIONS: Array<{ id: EyelidMode; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'closed', label: 'Closed' },
  { id: 'open', label: 'Open' },
];

export function ControlDock({
  settings,
  visible,
  drawerOpen,
  isFullscreen,
  dotCount,
  onUpdate,
  onToggleDrawer,
  onToggleFullscreen,
  onBlink,
  onWave,
  onHideUI,
}: ControlDockProps) {
  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center justify-end gap-3 px-4 pb-5 transition-opacity duration-300 ${
        visible || drawerOpen ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Sleek obsidian adjustment drawer */}
      {drawerOpen && (
        <aside
          aria-label="Portrait adjustments"
          className="pointer-events-auto max-h-[68vh] w-full max-w-md overflow-y-auto rounded-2xl border border-stone-100/12 bg-black/84 p-5 text-stone-100 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-4 flex items-center justify-between border-b border-stone-100/10 pb-3">
            <div>
              <h2 className="text-sm font-medium tracking-wide text-stone-100">
                Portrait Study
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-stone-400 tabular-nums">
                {dotCount.toLocaleString()} illuminated particles
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDrawer}
              aria-label="Close adjustments"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100/10 hover:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Dot Density */}
            <label className="block">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-stone-300">Dot Density</span>
                <span className="font-mono text-stone-400 tabular-nums">
                  {settings.density} cols
                </span>
              </div>
              <input
                type="range"
                min={110}
                max={240}
                step={2}
                value={settings.density}
                onChange={(e) => onUpdate({ density: Number(e.target.value) })}
                className="nayan-slider"
              />
            </label>

            {/* Brightness / Illumination */}
            <label className="block">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-stone-300">Illumination</span>
                <span className="font-mono text-stone-400 tabular-nums">
                  {Math.round(settings.brightness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.65}
                max={1.45}
                step={0.02}
                value={settings.brightness}
                onChange={(e) => onUpdate({ brightness: Number(e.target.value) })}
                className="nayan-slider"
              />
            </label>

            {/* Contrast */}
            <label className="block">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-stone-300">Luminance Contrast</span>
                <span className="font-mono text-stone-400 tabular-nums">
                  {Math.round(settings.contrast * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.72}
                max={1.45}
                step={0.02}
                value={settings.contrast}
                onChange={(e) => onUpdate({ contrast: Number(e.target.value) })}
                className="nayan-slider"
              />
            </label>

            {/* Bengali Kajal / Kohl Richness */}
            <label className="block">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-stone-300">Kajal &amp; Lash Depth</span>
                <span className="font-mono text-stone-400 tabular-nums">
                  {Math.round(settings.kajal * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.01}
                value={settings.kajal}
                onChange={(e) => onUpdate({ kajal: Number(e.target.value) })}
                className="nayan-slider"
              />
            </label>

            {/* Eyelid State (Auto Blink / Closed Middle Photo / Open Gaze) */}
            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-stone-300">Eyelids</span>
              <div className="flex items-center gap-1 rounded-lg bg-stone-100/6 p-0.5">
                {EYELID_OPTIONS.map((opt) => {
                  const active = settings.eyelidMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ eyelidMode: opt.id })}
                      className={`rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
                        active
                          ? 'bg-stone-100 text-black'
                          : 'text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dot Tone */}
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-xs text-stone-300">Light Tone</span>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {(Object.keys(TONE_PALETTES) as DotTone[]).map((tone) => {
                  const palette = TONE_PALETTES[tone];
                  const active = settings.dotTone === tone;
                  return (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => onUpdate({ dotTone: tone })}
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
                        active
                          ? 'border-stone-100/45 bg-stone-100/12 text-stone-100'
                          : 'border-stone-100/10 text-stone-400 hover:border-stone-100/25 hover:text-stone-200'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: palette.swatch }}
                        aria-hidden="true"
                      />
                      <span>{palette.label.split(' ')[1]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Forehead Detail */}
            <div className="flex items-center justify-between">
              <span className="text-xs text-stone-300">Detail</span>
              <div className="flex items-center gap-1 rounded-lg bg-stone-100/6 p-0.5">
                {BINDI_OPTIONS.map((opt) => {
                  const active = settings.bindi === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ bindi: opt.id })}
                      className={`rounded-md px-2.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
                        active
                          ? 'bg-stone-100 text-black'
                          : 'text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gaze & Auto-Wave Switches */}
            <div className="flex items-center justify-between border-t border-stone-100/10 pt-3">
              <button
                type="button"
                onClick={() =>
                  onUpdate({
                    gazeMode: settings.gazeMode === 'alive' ? 'follow' : 'alive',
                  })
                }
                className="flex items-center gap-2 rounded-lg border border-stone-100/12 px-3 py-1.5 text-xs text-stone-200 whitespace-nowrap transition-colors hover:border-stone-100/30 hover:bg-stone-100/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
              >
                <Eye className="h-3.5 w-3.5 text-stone-300" />
                <span>
                  Gaze: {settings.gazeMode === 'alive' ? 'Natural' : 'Cursor'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onUpdate({ autoWave: !settings.autoWave })}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
                  settings.autoWave
                    ? 'border-stone-100/35 bg-stone-100/10 text-stone-100'
                    : 'border-stone-100/12 text-stone-400 hover:text-stone-200'
                }`}
              >
                <Waves className="h-3.5 w-3.5" />
                <span>Drift Wave: {settings.autoWave ? 'On' : 'Off'}</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Minimal single-row floating control dock */}
      <nav
        aria-label="Particle eye controls"
        className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-stone-100/12 bg-black/74 p-1.5 backdrop-blur-xl"
      >
        {/* Mode segmented control */}
        <div className="flex items-center gap-0.5 rounded-xl bg-stone-100/6 p-0.5">
          {MODES.map((m) => {
            const active = settings.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdate({ mode: m.id })}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
                  active
                    ? 'bg-[#f4efe4] text-black'
                    : 'text-stone-300 hover:text-stone-100'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        <span className="mx-1 h-4 w-px shrink-0 bg-stone-100/15" aria-hidden="true" />

        <button
          type="button"
          onClick={onBlink}
          title="Blink (Space)"
          className="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-200 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
        >
          Blink
        </button>

        <button
          type="button"
          onClick={onWave}
          title="Send particle wave"
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-stone-200 whitespace-nowrap shrink-0 transition-colors hover:bg-stone-100/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
        >
          <Sparkles className="h-3.5 w-3.5 text-stone-300" />
          <span>Ripple</span>
        </button>

        <button
          type="button"
          onClick={() => onUpdate({ paused: !settings.paused })}
          aria-label={settings.paused ? 'Resume animation' : 'Pause animation'}
          title={settings.paused ? 'Resume' : 'Pause'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-stone-100/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
        >
          {settings.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleDrawer}
          aria-expanded={drawerOpen}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50 ${
            drawerOpen
              ? 'bg-stone-100/15 text-white'
              : 'text-stone-200 hover:bg-stone-100/10 hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Adjust</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen (F)'}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-300 transition-colors hover:bg-stone-100/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onHideUI}
          aria-label="Hide interface"
          title="Hide interface (H)"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100/10 hover:text-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-200/50"
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      </nav>
    </div>
  );
}
