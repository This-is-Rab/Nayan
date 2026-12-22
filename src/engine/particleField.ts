import { AnatomyRenderer } from './anatomyRenderer';
import { TONE_PALETTES, type DotTone, type EyeSettings, type GazeState } from './eyeTypes';
import { PORTRAIT_H, PORTRAIT_W, PhotoEyeEngine } from './photoEyeEngine';

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const hash2 = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

interface Ripple {
  x: number; // Normalized [0, 1] in portrait space
  y: number;
  age: number;
  maxAge: number;
  strength: number;
}

/**
 * Renders the unified straight-on Bengali eye portrait buffer as a dense,
 * continuous high-resolution LED micro-pixel matrix on pure black (#000000).
 *
 * In default 'champagne' tone, each dot reproduces true photographic LED color:
 * warm champagne-gold / ivory skin tones, cool pale silver-white sclera,
 * deep espresso irises, pure white catchlights, and crimson-red bindi.
 * Monochrome phosphor tones ('ivory', 'white', 'amber') map luminance cleanly.
 */
export class ParticleField {
  private readonly photoEngine: PhotoEyeEngine;
  private readonly fallbackAnatomy: AnatomyRenderer;
  private spriteCanvas: HTMLCanvasElement;
  private currentTone: DotTone | null = null;

  // Grid topology
  private cols = 0;
  private rows = 0;
  private count = 0;

  // Typed arrays for zero-GC 60fps simulation
  private baseU = new Float32Array(0);
  private baseV = new Float32Array(0);
  private jitterX = new Float32Array(0);
  private jitterY = new Float32Array(0);
  private offX = new Float32Array(0);
  private offY = new Float32Array(0);
  private velX = new Float32Array(0);
  private velY = new Float32Array(0);
  private lumSmooth = new Float32Array(0);
  private colRSmooth = new Float32Array(0);
  private colGSmooth = new Float32Array(0);
  private colBSmooth = new Float32Array(0);
  private seed = new Float32Array(0);
  private phase = new Float32Array(0);

  // Subtle interactive click/tap ripples
  private ripples: Ripple[] = [];

  // Periodic gentle wave sweep
  private time = 0;
  private waveCooldown = 14.0;
  private waveProgress = -1;

  // Pointer in portrait coordinates
  private pointerActive = false;
  private pointerU = 0.5;
  private pointerV = 0.5;

  // Latest computed portrait screen box
  private stageX = 0;
  private stageY = 0;
  private stageW = 1280;
  private stageH = 536;

  constructor() {
    this.photoEngine = new PhotoEyeEngine();
    this.fallbackAnatomy = new AnatomyRenderer(PORTRAIT_W, PORTRAIT_H);
    this.spriteCanvas = document.createElement('canvas');
    this.ensureSprite('champagne');
    this.rebuildGrid(204);
  }

  public get dotCount(): number {
    return this.count;
  }

  public get aspectRatio(): number {
    return this.photoEngine.width / this.photoEngine.height; // 640 / 268
  }

  public triggerRipple(clientX: number, clientY: number, rect: DOMRect): void {
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    this.ripples.push({
      x: (px - this.stageX) / this.stageW,
      y: (py - this.stageY) / this.stageH,
      age: 0,
      maxAge: 1.35,
      strength: 1.0,
    });
  }

  public triggerWave(): void {
    if (this.waveProgress < 0) {
      this.waveProgress = 0;
    }
  }

  public setPointer(clientX: number, clientY: number, rect: DOMRect, active: boolean): void {
    this.pointerActive = active;
    if (!active) return;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    this.pointerU = (px - this.stageX) / this.stageW;
    this.pointerV = (py - this.stageY) / this.stageH;
  }

  private ensureSprite(tone: DotTone): void {
    if (this.currentTone === tone) return;
    this.currentTone = tone;
    const palette = TONE_PALETTES[tone];
    const size = 64;
    const half = size * 0.5;
    this.spriteCanvas.width = size;
    this.spriteCanvas.height = size;
    const sctx = this.spriteCanvas.getContext('2d');
    if (!sctx) return;

    sctx.clearRect(0, 0, size, size);

    const rgbMatch = palette.coreRgb.match(/\d+/g) ?? ['248', '242', '228'];
    const [r, g, b] = rgbMatch;

    const halo = sctx.createRadialGradient(half, half, half * 0.22, half, half, half);
    halo.addColorStop(0.0, palette.haloRgba);
    halo.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.13)`);
    halo.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = halo;
    sctx.beginPath();
    sctx.arc(half, half, half, 0, Math.PI * 2);
    sctx.fill();

    const core = sctx.createRadialGradient(half, half, 0, half, half, half * 0.64);
    core.addColorStop(0.0, palette.coreRgb);
    core.addColorStop(0.78, palette.coreRgb);
    core.addColorStop(0.95, `rgba(${r}, ${g}, ${b}, 0.42)`);
    core.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0)`);
    sctx.fillStyle = core;
    sctx.beginPath();
    sctx.arc(half, half, half * 0.66, 0, Math.PI * 2);
    sctx.fill();
  }

  private rebuildGrid(cols: number): void {
    const clampedCols = Math.round(clamp(cols, 110, 240));
    const aspect = this.photoEngine.height / this.photoEngine.width; // 268 / 640
    const rows = Math.round(clampedCols * aspect);

    if (clampedCols === this.cols && rows === this.rows) return;
    this.cols = clampedCols;
    this.rows = rows;
    this.count = clampedCols * rows;

    this.baseU = new Float32Array(this.count);
    this.baseV = new Float32Array(this.count);
    this.jitterX = new Float32Array(this.count);
    this.jitterY = new Float32Array(this.count);
    this.offX = new Float32Array(this.count);
    this.offY = new Float32Array(this.count);
    this.velX = new Float32Array(this.count);
    this.velY = new Float32Array(this.count);
    this.lumSmooth = new Float32Array(this.count);
    this.colRSmooth = new Float32Array(this.count);
    this.colGSmooth = new Float32Array(this.count);
    this.colBSmooth = new Float32Array(this.count);
    this.seed = new Float32Array(this.count);
    this.phase = new Float32Array(this.count);

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows;
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        const s = hash2(c + 1, r + 1);
        const s2 = hash2(c + 17.3, r + 9.7);
        this.baseU[idx] = u;
        this.baseV[idx] = v;
        this.jitterX[idx] = (s - 0.5) * 0.58;
        this.jitterY[idx] = (s2 - 0.5) * 0.58;
        this.seed[idx] = s;
        this.phase[idx] = s * Math.PI * 2;
        idx++;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    dtRaw: number,
    gaze: GazeState,
    settings: EyeSettings,
    reducedMotion: boolean
  ): void {
    const dt = Math.min(dtRaw, 0.05);

    this.ensureSprite(settings.dotTone);
    this.rebuildGrid(settings.density);

    if (!settings.paused) {
      this.time += dt;
    }

    if (!reducedMotion && settings.autoWave && !settings.paused && settings.mode === 'matrix') {
      if (this.waveProgress >= 0) {
        this.waveProgress += dt / 3.4;
        if (this.waveProgress >= 1) {
          this.waveProgress = -1;
          this.waveCooldown = 16.0 + Math.random() * 8.0;
        }
      } else {
        this.waveCooldown -= dt;
        if (this.waveCooldown <= 0) {
          this.waveProgress = 0;
        }
      }
    } else if (!settings.autoWave && this.waveProgress >= 0) {
      this.waveProgress = -1;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age >= this.ripples[i].maxAge) {
        this.ripples.splice(i, 1);
      }
    }

    // 1. Render reference-matched portrait buffer
    const usePhoto = this.photoEngine.isReady && !this.photoEngine.hasFailed;
    const imageData = usePhoto
      ? this.photoEngine.render(gaze, {
          kajal: settings.kajal,
          bindi: settings.bindi,
          contrast: settings.contrast,
          brightness: settings.brightness,
        })
      : this.fallbackAnatomy.render(gaze, {
          kajal: settings.kajal,
          bindi: settings.bindi,
        });

    const catchlights = usePhoto
      ? this.photoEngine.catchlights
      : this.fallbackAnatomy.catchlights;

    const pixels = imageData.data;
    const AW = imageData.width;
    const AH = imageData.height;

    // 2. Box-average RGB color + luminance per LED cell
    const cellW = AW / this.cols;
    const cellH = AH / this.rows;
    const { cols, rows, lumSmooth, colRSmooth, colGSmooth, colBSmooth } = this;
    const smoothRate = 1 - Math.exp(-28 * dt);

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      const y0 = Math.floor(r * cellH);
      const y1 = Math.min(AH, Math.max(y0 + 1, Math.ceil((r + 1) * cellH)));
      for (let c = 0; c < cols; c++) {
        const x0 = Math.floor(c * cellW);
        const x1 = Math.min(AW, Math.max(x0 + 1, Math.ceil((c + 1) * cellW)));

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let samples = 0;
        const stepY = y1 - y0 > 3 ? 2 : 1;
        const stepX = x1 - x0 > 3 ? 2 : 1;
        for (let y = y0; y < y1; y += stepY) {
          const rowOff = y * AW * 4;
          for (let x = x0; x < x1; x += stepX) {
            const p = rowOff + x * 4;
            sr += pixels[p];
            sg += pixels[p + 1];
            sb += pixels[p + 2];
            samples++;
          }
        }
        const inv = samples > 0 ? 1 / (samples * 255) : 0;
        const ar = sr * inv;
        const ag = sg * inv;
        const ab = sb * inv;
        const al = 0.299 * ar + 0.587 * ag + 0.114 * ab;

        colRSmooth[idx] += (ar - colRSmooth[idx]) * smoothRate;
        colGSmooth[idx] += (ag - colGSmooth[idx]) * smoothRate;
        colBSmooth[idx] += (ab - colBSmooth[idx]) * smoothRate;
        lumSmooth[idx] += (al - lumSmooth[idx]) * smoothRate;
        idx++;
      }
    }

    // 3. Inject crisp pure-white specular catchlights onto nearest dots when eyes are open
    for (const cl of catchlights) {
      const cc = Math.round(cl.nx * (cols - 1));
      const cr = Math.round(cl.ny * (rows - 1));
      const spread = cl.radiusNorm > 0.013 ? 1 : 0;
      for (let dr = -spread; dr <= spread; dr++) {
        const rr = cr + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -spread; dc <= spread; dc++) {
          const ccc = cc + dc;
          if (ccc < 0 || ccc >= cols) continue;
          const dist = Math.hypot(dr, dc);
          if (dist > 1.05) continue;
          const boost = cl.intensity * (dist < 0.2 ? 1.0 : 0.68);
          const ci = rr * cols + ccc;
          lumSmooth[ci] = Math.max(lumSmooth[ci], boost);
          colRSmooth[ci] = Math.max(colRSmooth[ci], boost);
          colGSmooth[ci] = Math.max(colGSmooth[ci], boost);
          colBSmooth[ci] = Math.max(colBSmooth[ci], boost);
        }
      }
    }

    // 4. Compute wide, clean edge-to-edge rectangular LED display framing
    const portraitAspect = AW / AH;
    let drawW = viewW * 0.94;
    let drawH = drawW / portraitAspect;
    if (drawH > viewH * 0.84) {
      drawH = viewH * 0.84;
      drawW = drawH * portraitAspect;
    }
    if (viewW < 640) {
      drawW = viewW * 0.98;
      drawH = drawW / portraitAspect;
    }
    const startX = (viewW - drawW) * 0.5;
    const startY = (viewH - drawH) * 0.5;
    this.stageX = startX;
    this.stageY = startY;
    this.stageW = drawW;
    this.stageH = drawH;

    const spacingX = drawW / cols;
    const spacingY = drawH / rows;
    const baseCell = Math.min(spacingX, spacingY);

    // 5. Clear viewport to pure pitch black #000000
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, viewW, viewH);

    const isColour = settings.dotTone === 'champagne' && usePhoto;
    const isMatrix = settings.mode === 'matrix';
    const isOrganic = settings.mode === 'organic';
    const isDisperse = settings.mode === 'disperse';
    const time = this.time;

    const tint = TONE_PALETTES[settings.dotTone].tint;
    const brightnessGain = clamp(settings.brightness, 0.65, 1.45);
    const monoGamma = clamp(1.32 - settings.contrast * 0.36, 0.72, 1.24);
    const spritePerCoreRadius = 1 / 0.315;
    const maxRadius = baseCell * 0.52;

    const { offX, offY, velX, velY, baseU, baseV, jitterX, jitterY, seed, phase } = this;
    const springK = isDisperse ? 3.2 : 16.5;
    const damping = isDisperse ? 0.90 : 0.78;
    const organicMix = isOrganic ? 1.0 : 0.0;
    const disperseMix = isDisperse ? 1.0 : 0.0;

    // LED pixel geometry for crisp Matrix display (uniform rows/cols with subtle micro-gap)
    const ledW = Math.max(1.2, spacingX * 0.72);
    const ledH = Math.max(1.2, spacingY * 0.72);
    const useRoundedLed = isMatrix && baseCell >= 4.2;

    // 6. Update particles & draw illuminated micro-dots
    for (let i = 0; i < this.count; i++) {
      const rCol = colRSmooth[i];
      const gCol = colGSmooth[i];
      const bCol = colBSmooth[i];
      const lum = lumSmooth[i];
      const maxCh = Math.max(rCol, gCol, bCol);

      if (maxCh < 0.015 && !isDisperse) {
        offX[i] *= 0.85;
        offY[i] *= 0.85;
        continue;
      }

      const u = baseU[i];
      const v = baseV[i];
      const s = seed[i];
      const ph = phase[i];

      let targetOX = 0;
      let targetOY = 0;

      if (organicMix > 0) {
        targetOX += jitterX[i] * 0.54 * (spacingX / drawW);
        targetOY += jitterY[i] * 0.54 * (spacingY / drawH);
        if (!reducedMotion) {
          targetOX += Math.sin(time * 0.85 + ph) * 0.0012;
          targetOY += Math.cos(time * 0.75 + ph * 1.3) * 0.0012;
        }
      }

      if (disperseMix > 0 && !reducedMotion) {
        const wave = Math.sin(u * 9.5 + time * 1.25 + v * 4.2);
        const swirl = Math.cos(v * 11.0 - time * 1.05 + u * 5.0);
        const radialDx = u - 0.5;
        const radialDy = v - 0.5;
        const edgeBoost = 0.45 + Math.hypot(radialDx, radialDy) * 1.35;
        const amp = (0.024 + (1 - lum) * 0.028) * edgeBoost * (0.65 + 0.35 * Math.sin(time * 0.7));
        targetOX += (wave * 0.7 + (s - 0.5) * 1.1) * amp;
        targetOY += (swirl * 0.7 + Math.cos(ph + time * 0.6) * 0.6) * amp;
      }

      if (this.waveProgress >= 0 && !reducedMotion) {
        const centerWave = this.waveProgress * 1.5 - 0.25;
        const distWave = Math.abs(u - centerWave + (v - 0.5) * 0.14);
        if (distWave < 0.16) {
          const bell = Math.cos((distWave / 0.16) * Math.PI * 0.5);
          const env = bell * bell;
          targetOX += Math.sin(v * 18.0 + time * 6.0 + ph) * env * 0.011;
          targetOY += Math.cos(u * 16.0 - time * 5.0 + ph) * env * 0.009;
        }
      }

      if (this.pointerActive && !reducedMotion) {
        const pdx = u - this.pointerU;
        const pdy = v - this.pointerV;
        const pdist = Math.hypot(pdx, pdy * 0.72);
        if (pdist < 0.09 && pdist > 0.001) {
          const push = (1 - pdist / 0.09) * 0.008;
          targetOX += (pdx / pdist) * push;
          targetOY += (pdy / pdist) * push;
        }
      }

      for (let r = 0; r < this.ripples.length; r++) {
        const rp = this.ripples[r];
        const rdx = u - rp.x;
        const rdy = (v - rp.y) * (drawH / drawW);
        const rdist = Math.hypot(rdx, rdy);
        const radius = rp.age * 0.42;
        const band = Math.abs(rdist - radius);
        if (band < 0.065 && rdist > 0.001) {
          const fade = (1 - rp.age / rp.maxAge) * Math.cos((band / 0.065) * Math.PI * 0.5);
          const push = fade * fade * 0.013 * rp.strength;
          targetOX += (rdx / rdist) * push;
          targetOY += (rdy / rdist) * push;
        }
      }

      if (!settings.paused) {
        velX[i] = (velX[i] + (targetOX - offX[i]) * springK * dt) * Math.pow(damping, dt * 60);
        velY[i] = (velY[i] + (targetOY - offY[i]) * springK * dt) * Math.pow(damping, dt * 60);
        offX[i] += velX[i] * dt * 16;
        offY[i] += velY[i] * dt * 16;
      }

      // Gentle living LED illumination shimmer (very subtle — preserves exact facial detail)
      const shimmer = reducedMotion
        ? 1.0
        : 0.965 + 0.035 * Math.sin(time * 1.45 + ph + u * 5.2);

      const screenX = startX + (u + offX[i]) * drawW;
      const screenY = startY + (v + offY[i]) * drawH;

      if (isMatrix) {
        // Uniform tightly packed horizontal rows & columns — authentic LED screen look
        if (isColour) {
          const scale = (Math.pow(clamp(maxCh, 0, 1), 0.90) / Math.max(maxCh, 0.0001)) * shimmer;
          const dr = Math.round(clamp(rCol * scale, 0, 1) * 255);
          const dg = Math.round(clamp(gCol * scale, 0, 1) * 255);
          const db = Math.round(clamp(bCol * scale, 0, 1) * 255);
          if (dr + dg + db < 10) continue;
          ctx.fillStyle = `rgb(${dr},${dg},${db})`;
        } else {
          const shaped = Math.pow(clamp(lum, 0, 1), monoGamma) * shimmer * brightnessGain * 0.92;
          const v255 = clamp(shaped, 0, 1) * 255;
          const dr = Math.round(v255 * tint[0]);
          const dg = Math.round(v255 * tint[1]);
          const db = Math.round(v255 * tint[2]);
          if (dr + dg + db < 10) continue;
          ctx.fillStyle = `rgb(${dr},${dg},${db})`;
        }

        const x = screenX - ledW * 0.5;
        const y = screenY - ledH * 0.5;
        if (useRoundedLed) {
          ctx.beginPath();
          ctx.roundRect(x, y, ledW, ledH, ledW * 0.24);
          ctx.fill();
        } else {
          ctx.fillRect(x, y, ledW, ledH);
        }
      } else {
        // Organic / Disperse modes: soft glowing circular phosphor dots
        const shaped = Math.pow(clamp(lum, 0, 1), monoGamma) * shimmer;
        const radius = maxRadius * (0.24 + 0.80 * shaped) * (isOrganic ? 0.92 + s * 0.20 : 1.0);
        const alpha = clamp(
          Math.pow(shaped, 0.72) * brightnessGain * (isDisperse ? 0.98 : 0.94),
          0,
          1
        );
        if (alpha < 0.04 || radius < 0.35) continue;

        if (isColour) {
          const dr = Math.round(clamp(rCol * shimmer * 1.06, 0, 1) * 255);
          const dg = Math.round(clamp(gCol * shimmer * 1.06, 0, 1) * 255);
          const db = Math.round(clamp(bCol * shimmer * 1.06, 0, 1) * 255);
          ctx.globalAlpha = clamp(alpha, 0, 1);
          ctx.fillStyle = `rgb(${dr},${dg},${db})`;
          ctx.beginPath();
          ctx.arc(screenX, screenY, radius * 0.92, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const spriteSize = radius * spritePerCoreRadius;
          ctx.globalAlpha = alpha;
          ctx.drawImage(
            this.spriteCanvas,
            screenX - spriteSize * 0.5,
            screenY - spriteSize * 0.5,
            spriteSize,
            spriteSize
          );
        }
      }
    }

    ctx.globalAlpha = 1;
  }
}
