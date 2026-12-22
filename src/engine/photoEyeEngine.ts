import type { BindiStyle, CatchlightPoint, GazeState } from './eyeTypes';

const CLOSED_SRC = '/assets/nayan/closed_straight.png';
const OPEN_SRC = '/assets/nayan/open_straight.png';
const IRIS_LEFT_SRC = '/assets/nayan/iris_left.png';
const IRIS_RIGHT_SRC = '/assets/nayan/iris_right.png';

// Unified straight-on, horizontally level rectangular canvas geometry (640x268)
export const PORTRAIT_W = 640;
export const PORTRAIT_H = 268;

interface RectEyeSpec {
  id: 'left' | 'right';
  cx: number;
  cy: number;
  halfW: number;
  openTopY: number; // Above cy
  openBotY: number; // Below cy
  closedLineY: number; // Closed lash curve offset below cy
  irisCx: number; // Resting iris center X in portrait coords
  irisCy: number; // Resting iris center Y in portrait coords
  irisR: number;
  catchDx: number; // Catchlight relative to iris center
  catchDy: number;
}

// Verified exact landmarks on the unified 640x268 straight-on matched pair
const LEFT_EYE: RectEyeSpec = {
  id: 'left',
  cx: 153,
  cy: 165,
  halfW: 102,
  openTopY: -50,
  openBotY: 44,
  closedLineY: 20,
  irisCx: 139,
  irisCy: 167,
  irisR: 35,
  catchDx: 3,
  catchDy: -8,
};

const RIGHT_EYE: RectEyeSpec = {
  id: 'right',
  cx: 491,
  cy: 165,
  halfW: 102,
  openTopY: -50,
  openBotY: 44,
  closedLineY: 20,
  irisCx: 496,
  irisCy: 164,
  irisR: 35,
  catchDx: 3,
  catchDy: -8,
};

const BINDI_POS = { x: 316.2, y: 38.4, radius: 21.5 };

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface PhotoRenderOptions {
  kajal: number;
  bindi: BindiStyle;
  contrast: number;
  brightness: number;
}

/**
 * Renders the unified, straight-on, horizontally level Bengali eye portrait
 * built from all three user reference photographs:
 *
 * - /assets/nayan/closed_straight.png: De-tilted, warm champagne-graded closed
 *   eyes, brows, crimson bindi, nose bridge, kajal, and lashes from the MIDDLE photo.
 * - /assets/nayan/open_straight.png: Same exact straight-on face with both real
 *   open eyes reconstructed from TOP (viewer's right) and BOTTOM (viewer's left).
 * - /assets/nayan/iris_left.png & iris_right.png: Real dark-brown iris discs
 *   for subtle natural ocular gaze motion without shifting head or eyelids.
 *
 * Preserves full RGB color (warm champagne-gold skin, cool pale silver-white sclera,
 * deep espresso irises, pure white catchlights, and crimson-red bindi).
 */
export class PhotoEyeEngine {
  public readonly width = PORTRAIT_W;
  public readonly height = PORTRAIT_H;
  public catchlights: CatchlightPoint[] = [];

  private loadedCount = 0;
  private failed = false;

  private readonly closedCanvas: HTMLCanvasElement;
  private readonly openCanvas: HTMLCanvasElement;
  private readonly irisLeftCanvas: HTMLCanvasElement;
  private readonly irisRightCanvas: HTMLCanvasElement;

  private readonly workCanvas: HTMLCanvasElement;
  private readonly workCtx: CanvasRenderingContext2D;
  private foreheadColor: [number, number, number] = [214, 174, 128];

  constructor() {
    this.closedCanvas = this.createCanvas(PORTRAIT_W, PORTRAIT_H);
    this.openCanvas = this.createCanvas(PORTRAIT_W, PORTRAIT_H);
    this.irisLeftCanvas = this.createCanvas(64, 64);
    this.irisRightCanvas = this.createCanvas(64, 64);

    this.workCanvas = this.createCanvas(PORTRAIT_W, PORTRAIT_H);
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true })!;

    this.loadInto(CLOSED_SRC, this.closedCanvas, true);
    this.loadInto(OPEN_SRC, this.openCanvas, false);
    this.loadInto(IRIS_LEFT_SRC, this.irisLeftCanvas, false);
    this.loadInto(IRIS_RIGHT_SRC, this.irisRightCanvas, false);
  }

  public get isReady(): boolean {
    return this.loadedCount >= 4;
  }

  public get hasFailed(): boolean {
    return this.failed;
  }

  private createCanvas(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  private loadInto(src: string, target: HTMLCanvasElement, sampleForehead: boolean): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const ctx = target.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('No 2D context');
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(img, 0, 0, target.width, target.height);
        if (sampleForehead) {
          this.sampleForeheadTone(ctx);
        }
        this.loadedCount += 1;
      } catch {
        this.failed = true;
      }
    };
    img.onerror = () => {
      this.failed = true;
    };
    img.src = src;
  }

  private sampleForeheadTone(ctx: CanvasRenderingContext2D): void {
    const r = Math.round(BINDI_POS.radius * 2.4);
    const x0 = Math.max(0, Math.round(BINDI_POS.x - r));
    const y0 = Math.max(0, Math.round(BINDI_POS.y - r));
    const w = Math.min(PORTRAIT_W - x0, r * 2);
    const h = Math.min(PORTRAIT_H - y0, r * 2);
    const data = ctx.getImageData(x0, y0, w, h).data;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dist = Math.hypot(x0 + x - BINDI_POS.x, y0 + y - BINDI_POS.y);
        if (dist >= BINDI_POS.radius + 4 && dist <= r) {
          const o = (y * w + x) * 4;
          sr += data[o];
          sg += data[o + 1];
          sb += data[o + 2];
          count++;
        }
      }
    }
    if (count > 0) {
      this.foreheadColor = [
        Math.round(sr / count),
        Math.round(sg / count),
        Math.round(sb / count),
      ];
    }
  }

  public render(gaze: GazeState, options: PhotoRenderOptions): ImageData {
    const { workCtx: ctx, width: W, height: H } = this;
    this.catchlights = [];

    // Pure pitch black canvas — zero rotation, zero head shift, zero resize
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    // 1. Base unified straight-on CLOSED portrait (exact rectified MIDDLE photo)
    ctx.drawImage(this.closedCanvas, 0, 0);

    // 2. Smooth vertical-eyelid reveal of the unified straight-on OPEN portrait
    const openL = clamp(1 - gaze.blinkLeft, 0, 1);
    const openR = clamp(1 - gaze.blinkRight, 0, 1);

    this.compositeEyeBlink(ctx, LEFT_EYE, openL, gaze, this.irisLeftCanvas, options.kajal);
    this.compositeEyeBlink(ctx, RIGHT_EYE, openR, gaze, this.irisRightCanvas, options.kajal);

    // 3. Forehead bindi detail toggle
    const [fr, fg, fb] = this.foreheadColor;
    if (options.bindi === 'none') {
      const hg = ctx.createRadialGradient(
        BINDI_POS.x,
        BINDI_POS.y,
        2,
        BINDI_POS.x,
        BINDI_POS.y,
        BINDI_POS.radius * 1.45
      );
      hg.addColorStop(0.0, `rgba(${fr},${fg},${fb},1)`);
      hg.addColorStop(0.76, `rgba(${fr},${fg},${fb},0.96)`);
      hg.addColorStop(1.0, `rgba(${fr},${fg},${fb},0)`);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(BINDI_POS.x, BINDI_POS.y, BINDI_POS.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
    } else if (options.bindi === 'mark') {
      ctx.fillStyle = `rgba(${fr},${fg},${fb},0.98)`;
      ctx.beginPath();
      ctx.arc(BINDI_POS.x, BINDI_POS.y, BINDI_POS.radius * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(16,12,10,0.92)';
      ctx.beginPath();
      ctx.arc(BINDI_POS.x, BINDI_POS.y, 9.0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Gently preserve & enrich her velvet crimson-red bindi
      const bg = ctx.createRadialGradient(
        BINDI_POS.x,
        BINDI_POS.y,
        2,
        BINDI_POS.x,
        BINDI_POS.y,
        BINDI_POS.radius * 1.05
      );
      bg.addColorStop(0.0, 'rgba(218, 24, 30, 0.36)');
      bg.addColorStop(0.72, 'rgba(182, 18, 22, 0.22)');
      bg.addColorStop(1.0, 'rgba(150, 14, 18, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(BINDI_POS.x, BINDI_POS.y, BINDI_POS.radius * 1.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. True-color contrast & illumination shaping (preserves warm skin, cool sclera & red bindi!)
    const out = ctx.getImageData(0, 0, W, H);
    const d = out.data;
    const contrast = clamp(options.contrast, 0.65, 1.5);
    const bright = clamp(options.brightness, 0.6, 1.5);

    for (let i = 0; i < W * H; i++) {
      const o = i * 4;
      const r0 = d[o] / 255;
      const g0 = d[o + 1] / 255;
      const b0 = d[o + 2] / 255;
      const mx = Math.max(r0, g0, b0);
      if (mx <= 0.008) {
        d[o] = d[o + 1] = d[o + 2] = 0;
        continue;
      }
      // Apply smooth luminance contrast curve proportionally to RGB to retain authentic hues
      const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
      const targetLum = clamp(Math.pow(clamp(lum, 0, 1), 1 / Math.max(0.55, contrast * 0.96 + 0.04)), 0, 1);
      const gain = ((targetLum * 0.92 + ((lum - 0.42) * contrast + 0.42) * 0.08) / Math.max(lum, 0.001)) * bright;
      const gClamped = clamp(gain, 0, 2.4);
      d[o] = Math.round(clamp(r0 * gClamped, 0, 1) * 255);
      d[o + 1] = Math.round(clamp(g0 * gClamped, 0, 1) * 255);
      d[o + 2] = Math.round(clamp(b0 * gClamped, 0, 1) * 255);
    }

    return out;
  }

  private compositeEyeBlink(
    ctx: CanvasRenderingContext2D,
    spec: RectEyeSpec,
    openAmount: number,
    gaze: GazeState,
    irisCanvas: HTMLCanvasElement,
    kajal: number
  ): void {
    const effOpen = smoothstep(0.0, 1.0, openAmount);
    const { cx, cy, halfW, openTopY, openBotY, closedLineY } = spec;

    // 1. When opening or open, reveal the exact aligned OPEN portrait inside a smooth
    //    animated almond eyelid aperture that sweeps vertically straight out of closed_straight!
    if (effOpen > 0.02) {
      const segs = 28;
      const upperPts: Array<{ x: number; y: number }> = [];
      const lowerPts: Array<{ x: number; y: number }> = [];

      // Subtle upper lid follow when glancing slightly up or down
      const lidFollow = gaze.gazeY * 2.5 * effOpen;

      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = lerp(cx - halfW - 14, cx + halfW + 14, t);
        const env = Math.sin(t * Math.PI);
        const cY = cy + closedLineY * env * 0.72;
        const oTop = cy + openTopY * Math.pow(env, 0.72) - 8 * env - lidFollow * env;
        const oBot = cy + openBotY * Math.pow(env, 0.75) + 10 * env;
        upperPts.push({ x, y: lerp(cY, oTop, effOpen) });
        lowerPts.push({ x, y: lerp(cY, oBot, effOpen) });
      }

      // Softly cross-reveal the aligned real open-eye socket region
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(upperPts[0].x, upperPts[0].y);
      for (let i = 1; i <= segs; i++) ctx.lineTo(upperPts[i].x, upperPts[i].y);
      for (let i = segs - 1; i >= 0; i--) ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
      ctx.closePath();
      ctx.clip();

      // Draw exact straight-on open_straight photograph inside the expanding eyelid opening!
      // Gentle feather opacity during first 15% of opening prevents any sudden edge pop
      ctx.globalAlpha = smoothstep(0.0, 0.22, effOpen);
      ctx.drawImage(this.openCanvas, 0, 0);

      // Subtle living ocular gaze shift ONLY when noticeably gazing off-center
      // (keeps open_straight 100% pure when looking directly at the viewer!)
      const shiftX = clamp(gaze.gazeX * 7.5, -8, 8);
      const shiftY = clamp(gaze.gazeY * 3.0, -3.5, 3.5);
      const gazeMag = Math.hypot(shiftX, shiftY);
      if (gazeMag > 0.8 && effOpen > 0.45) {
        const gAlpha = smoothstep(0.8, 2.5, gazeMag) * smoothstep(0.45, 0.78, effOpen);
        // Gently reveal cool pale silver-white sclera behind vacated iris edge
        ctx.save();
        ctx.globalAlpha = gAlpha * 0.74;
        ctx.fillStyle = 'rgb(214,224,230)';
        ctx.beginPath();
        ctx.ellipse(spec.irisCx, spec.irisCy, spec.irisR * 1.02, spec.irisR * 0.86, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Draw her real extracted dark-brown iris softly translated to new gaze point
        ctx.save();
        ctx.globalAlpha = gAlpha * 0.96;
        const dx = spec.irisCx + shiftX;
        const dy = spec.irisCy + shiftY;
        const ir = spec.irisR;
        ctx.drawImage(irisCanvas, dx - ir, dy - ir, ir * 2, ir * 2);
        ctx.restore();
      }

      // Soft feathered drop shadow right beneath the moving upper eyelid while blinking
      const midBlinkShade = Math.sin(effOpen * Math.PI);
      if (midBlinkShade > 0.08) {
        ctx.fillStyle = `rgba(0,0,0,${(0.32 * midBlinkShade).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(upperPts[0].x, upperPts[0].y - 2);
        for (let i = 1; i <= segs; i++) ctx.lineTo(upperPts[i].x, upperPts[i].y - 2);
        for (let i = segs; i >= 0; i--) ctx.lineTo(upperPts[i].x, upperPts[i].y + 9);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();

      // Record exact specular catchlight sparkle dot when open
      const vis = smoothstep(0.42, 0.82, effOpen);
      if (vis > 0.05) {
        this.catchlights.push({
          nx: (spec.irisCx + shiftX + spec.catchDx) / this.width,
          ny: (spec.irisCy + shiftY + spec.catchDy) / this.height,
          intensity: 0.96 * vis,
          radiusNorm: 0.009,
        });
      }

      // Moving upper lash line sweeping smoothly upward/downward during the blink transition
      if (effOpen < 0.96) {
        const moveAlpha = Math.sin(effOpen * Math.PI) * (0.55 + kajal * 0.35);
        ctx.save();
        ctx.strokeStyle = `rgba(0,0,0,${moveAlpha.toFixed(3)})`;
        ctx.lineWidth = 3.2 + kajal * 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 2; i <= segs - 2; i++) {
          const p = upperPts[i];
          if (i === 2) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Subtle live Kajal & Lash depth reinforcement along exact straight-on eye contours
    const extraKajal = clamp((kajal - 0.55) / 0.45, 0, 1);
    if (extraKajal > 0.02) {
      ctx.save();
      ctx.strokeStyle = `rgba(0,0,0,${(extraKajal * 0.42).toFixed(3)})`;
      ctx.lineWidth = 2.6 + extraKajal * 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (effOpen < 0.5) {
        // Reinforce exact closed lash curve
        ctx.moveTo(cx - halfW + 6, cy + 4);
        ctx.quadraticCurveTo(cx, cy + closedLineY + 12, cx + halfW - 6, cy + 4);
      } else {
        // Reinforce exact open upper + lower kajal rims
        ctx.moveTo(cx - halfW + 8, cy + 2);
        ctx.quadraticCurveTo(cx, cy + openTopY + 4, cx + halfW - 8, cy + 2);
        ctx.moveTo(cx - halfW + 10, cy + 6);
        ctx.quadraticCurveTo(cx, cy + openBotY - 2, cx + halfW - 10, cy + 6);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
