import type { BindiStyle, CatchlightPoint, GazeState } from './eyeTypes';

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deterministic pseudo-random helper so brow hairs & eyelashes never flicker
const hash1 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
};

const gray = (lum: number, alpha = 1): string => {
  const v = Math.round(clamp(lum, 0, 1) * 255);
  return alpha >= 0.999
    ? `rgb(${v},${v},${v})`
    : `rgba(${v},${v},${v},${clamp(alpha, 0, 1).toFixed(3)})`;
};

interface EyeAnatomyConfig {
  side: -1 | 1; // -1 viewer-left (her right eye), +1 viewer-right (her left eye)
  centerX: number;
  centerY: number;
  halfWidth: number;
  tilt: number; // Subtle positive canthal tilt (outer corner lifted)
  openUpperPeak: number; // How tall upper lid arches above axis
  openLowerDepth: number; // How low lower lid dips below axis
  browOffsetY: number;
  browArchLift: number;
  browThickness: number;
  lashLengthScale: number;
}

/**
 * Computes the graceful, asymmetric South Asian almond upper-lid curve.
 * t ∈ [0, 1] where 0 = inner tear duct (medial canthus), 1 = outer corner (lateral canthus).
 * Note: Peak sits slightly medially (~0.40), NOT a symmetric football curve!
 */
function sampleUpperCurve(t: number, openPeak: number, blink: number, closedDip: number): number {
  const innerAnchor = 0.020; // Inner tear duct sits gently lower
  const outerAnchor = -0.022; // Graceful ~5.3° natural almond lift
  const baseline = lerp(innerAnchor, outerAnchor, t);

  // Asymmetric envelope peaking around t = 0.40
  const env = Math.sin(Math.pow(t, 0.80) * Math.PI);
  const almondLift = -env * (openPeak + 0.026 * Math.sin(t * Math.PI * 1.35) * (1 - t));

  // Closed almond eyelid sweeps gently downward across the eyeball
  const closedCurve = baseline + Math.sin(Math.pow(t, 0.90) * Math.PI) * closedDip;

  return lerp(baseline + almondLift, closedCurve, blink);
}

/**
 * Computes the soft lower-lid curve.
 * Peak depth sits slightly laterally (~0.60) for natural human eye anatomy.
 */
function sampleLowerCurve(
  t: number,
  openDepth: number,
  blink: number,
  closedDip: number,
  squint: number
): number {
  const innerAnchor = 0.020;
  const outerAnchor = -0.022;
  const baseline = lerp(innerAnchor, outerAnchor, t);

  const env = Math.sin(Math.pow(t, 1.18) * Math.PI);
  const openY = baseline + env * (openDepth * (1 - squint * 0.24));
  const closedCurve = baseline + Math.sin(Math.pow(t, 0.90) * Math.PI) * closedDip;

  return lerp(openY, closedCurve, blink);
}

export interface AnatomyRenderOptions {
  kajal: number; // 0..1 Bengali kohl richness
  bindi: BindiStyle;
}

/**
 * Renders a high-resolution, supersampled grayscale portrait of a young adult
 * Bengali woman's eyes onto an offscreen canvas.
 *
 * The particle field samples this smooth anatomical luminance buffer so every
 * almond lid curve, eyelid crease, brow hair, deep dark-brown iris striation,
 * specular catchlight, kajal rim, and blinking eyelash translates faithfully
 * into thousands of luminous white halftone dots.
 */
export class AnatomyRenderer {
  public readonly width: number;
  public readonly height: number;
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  // Precomputed stable skin base texture to avoid rebuilding soft gradients needlessly
  public catchlights: CatchlightPoint[] = [];

  constructor(width = 480, height = 288) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const context = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      throw new Error('Could not initialize 2D anatomical buffer.');
    }
    this.ctx = context;
  }

  public render(gaze: GazeState, options: AnatomyRenderOptions): ImageData {
    const { ctx, width: W, height: H } = this;
    const S = W * 0.5; // Normalized scale: u ∈ [-1, 1], v ∈ [-H/W, H/W]
    const cx = W * 0.5;
    const cy = H * 0.51;

    this.catchlights = [];

    // Pure pitch black canvas backdrop
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    // Subtle organic romantic head tilt & breathing drift (matching reference angle)
    ctx.save();
    ctx.translate(cx + gaze.headShiftX * S, cy + gaze.headShiftY * S);
    ctx.rotate(gaze.headTilt);

    // 1. Sculpted soft skin lighting across forehead, nose bridge, cheeks & temples
    this.paintFaceVolume(ctx, S, gaze);

    // Subtle natural Bengali eyes with slight organic human asymmetry
    const leftEye: EyeAnatomyConfig = {
      side: -1,
      centerX: -0.392,
      centerY: 0.044,
      halfWidth: 0.226,
      tilt: 0.0,
      openUpperPeak: 0.114,
      openLowerDepth: 0.076,
      browOffsetY: -0.194,
      browArchLift: 0.072,
      browThickness: 0.058,
      lashLengthScale: 1.0,
    };

    const rightEye: EyeAnatomyConfig = {
      side: 1,
      centerX: 0.398,
      centerY: 0.039,
      halfWidth: 0.222,
      tilt: -0.008,
      openUpperPeak: 0.111,
      openLowerDepth: 0.074,
      browOffsetY: -0.200,
      browArchLift: 0.076,
      browThickness: 0.056,
      lashLengthScale: 0.97,
    };

    // 2. Soft orbital shadow sockets blending nose bridge into upper eyelids
    this.paintOrbitalHollow(ctx, S, leftEye);
    this.paintOrbitalHollow(ctx, S, rightEye);

    // 3. Nose bridge highlight ridge & subtle tip contour (between both eyes)
    this.paintNoseBridge(ctx, S);

    // 4. Individual sculpted Bengali eyes (sclera, dark iris, catchlights, lids, kajal, lashes)
    this.paintEye(ctx, S, leftEye, gaze, gaze.blinkLeft, options.kajal);
    this.paintEye(ctx, S, rightEye, gaze, gaze.blinkRight, options.kajal);

    // 5. Expressive South Asian eyebrows with layered natural hair strokes
    this.paintEyebrow(ctx, S, leftEye);
    this.paintEyebrow(ctx, S, rightEye);

    // 6. Optional subtle beauty mark (echoing the reference) or classic Bengali bindi
    this.paintBindiOrMark(ctx, S, options.bindi);

    // 7. Delicate temple hair strands & soft cinematic outer vignette
    this.paintHairFramingAndVignette(ctx, S);

    ctx.restore();

    return ctx.getImageData(0, 0, W, H);
  }

  private paintFaceVolume(ctx: CanvasRenderingContext2D, S: number, gaze: GazeState): void {
    // Broad luminous skin oval centered slightly upper-left (warm front-3/4 key light)
    const skinGrad = ctx.createRadialGradient(-0.08 * S, -0.04 * S, 0.12 * S, 0, 0.04 * S, 1.06 * S);
    skinGrad.addColorStop(0.0, gray(0.92));
    skinGrad.addColorStop(0.42, gray(0.84));
    skinGrad.addColorStop(0.72, gray(0.68));
    skinGrad.addColorStop(0.90, gray(0.32));
    skinGrad.addColorStop(1.0, gray(0.03));

    ctx.save();
    ctx.scale(1.22, 0.88);
    ctx.fillStyle = skinGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 0.94 * S, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Soft forehead illumination dome
    const foreheadGrad = ctx.createRadialGradient(
      -0.06 * S,
      -0.36 * S,
      0.04 * S,
      -0.02 * S,
      -0.34 * S,
      0.56 * S
    );
    foreheadGrad.addColorStop(0.0, gray(0.96, 0.65));
    foreheadGrad.addColorStop(0.55, gray(0.88, 0.25));
    foreheadGrad.addColorStop(1.0, gray(0.82, 0));
    ctx.fillStyle = foreheadGrad;
    ctx.beginPath();
    ctx.ellipse(-0.02 * S, -0.34 * S, 0.68 * S, 0.26 * S, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft luminous cheekbone/infraorbital glow beneath both eyes (critical for Screenshot 3 look!)
    const cheekShift = gaze.breath * 0.008;
    for (const side of [-1, 1] as const) {
      const cheekGrad = ctx.createRadialGradient(
        side * 0.40 * S,
        (0.31 + cheekShift) * S,
        0.02 * S,
        side * 0.42 * S,
        0.34 * S,
        0.38 * S
      );
      cheekGrad.addColorStop(0.0, gray(side === -1 ? 0.95 : 0.91, 0.62));
      cheekGrad.addColorStop(0.55, gray(0.85, 0.25));
      cheekGrad.addColorStop(1.0, gray(0.75, 0));
      ctx.fillStyle = cheekGrad;
      ctx.beginPath();
      ctx.ellipse(side * 0.42 * S, 0.34 * S, 0.36 * S, 0.22 * S, side * -0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gentle brow-bone under-arch highlight
    for (const side of [-1, 1] as const) {
      const browGlow = ctx.createRadialGradient(
        side * 0.46 * S,
        -0.17 * S,
        0.01 * S,
        side * 0.45 * S,
        -0.16 * S,
        0.16 * S
      );
      browGlow.addColorStop(0.0, gray(0.92, 0.44));
      browGlow.addColorStop(1.0, gray(0.85, 0));
      ctx.fillStyle = browGlow;
      ctx.beginPath();
      ctx.ellipse(side * 0.46 * S, -0.16 * S, 0.16 * S, 0.065 * S, side * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private paintOrbitalHollow(ctx: CanvasRenderingContext2D, S: number, cfg: EyeAnatomyConfig): void {
    const sx = cfg.side;
    // Inner orbital depression between nose bridge and inner brow head
    const innerHollow = ctx.createRadialGradient(
      sx * 0.18 * S,
      -0.08 * S,
      0.01 * S,
      sx * 0.20 * S,
      -0.05 * S,
      0.19 * S
    );
    innerHollow.addColorStop(0.0, gray(0.28, 0.52));
    innerHollow.addColorStop(0.55, gray(0.42, 0.24));
    innerHollow.addColorStop(1.0, gray(0.55, 0));
    ctx.fillStyle = innerHollow;
    ctx.beginPath();
    ctx.ellipse(sx * 0.20 * S, -0.05 * S, 0.16 * S, 0.17 * S, sx * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Soft outer orbital contour shading toward the temple
    const outerShade = ctx.createRadialGradient(
      sx * 0.72 * S,
      0.01 * S,
      0.01 * S,
      sx * 0.75 * S,
      0.02 * S,
      0.24 * S
    );
    outerShade.addColorStop(0.0, gray(0.32, 0.45));
    outerShade.addColorStop(0.65, gray(0.48, 0.18));
    outerShade.addColorStop(1.0, gray(0.65, 0));
    ctx.fillStyle = outerShade;
    ctx.beginPath();
    ctx.ellipse(sx * 0.74 * S, 0.02 * S, 0.21 * S, 0.24 * S, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private paintNoseBridge(ctx: CanvasRenderingContext2D, S: number): void {
    // Soft paranasal side shadows defining slender bridge of the nose
    for (const side of [-1, 1] as const) {
      const sideGrad = ctx.createLinearGradient(side * 0.05 * S, 0, side * 0.17 * S, 0);
      const shadowStrength = side === 1 ? 0.56 : 0.42; // Slight natural key light from left
      sideGrad.addColorStop(0.0, gray(0.38, 0));
      sideGrad.addColorStop(0.45, gray(0.28, shadowStrength));
      sideGrad.addColorStop(1.0, gray(0.48, 0));
      ctx.fillStyle = sideGrad;
      ctx.beginPath();
      ctx.moveTo(side * 0.03 * S, -0.22 * S);
      ctx.quadraticCurveTo(side * 0.13 * S, 0.12 * S, side * 0.19 * S, 0.56 * S);
      ctx.lineTo(side * 0.06 * S, 0.56 * S);
      ctx.quadraticCurveTo(side * 0.06 * S, 0.12 * S, side * 0.03 * S, -0.22 * S);
      ctx.closePath();
      ctx.fill();
    }

    // Slender luminous ridge running down the center of the nose bridge
    const ridgeGrad = ctx.createLinearGradient(-0.075 * S, 0, 0.075 * S, 0);
    ridgeGrad.addColorStop(0.0, gray(0.92, 0));
    ridgeGrad.addColorStop(0.38, gray(0.97, 0.58));
    ridgeGrad.addColorStop(0.5, gray(1.0, 0.72));
    ridgeGrad.addColorStop(0.68, gray(0.94, 0.42));
    ridgeGrad.addColorStop(1.0, gray(0.88, 0));

    ctx.fillStyle = ridgeGrad;
    ctx.beginPath();
    ctx.moveTo(-0.058 * S, -0.24 * S);
    ctx.lineTo(0.048 * S, -0.24 * S);
    ctx.quadraticCurveTo(0.062 * S, 0.10 * S, 0.095 * S, 0.56 * S);
    ctx.lineTo(-0.098 * S, 0.56 * S);
    ctx.quadraticCurveTo(-0.068 * S, 0.10 * S, -0.058 * S, -0.24 * S);
    ctx.closePath();
    ctx.fill();
  }

  private paintEye(
    ctx: CanvasRenderingContext2D,
    S: number,
    cfg: EyeAnatomyConfig,
    gaze: GazeState,
    blink: number,
    kajal: number
  ): void {
    const { side, centerX, centerY, halfWidth } = cfg;
    const width = halfWidth * 2;

    // Sympathetic eyelid follow: upper lid gently lifts when gazing up, lowers when gazing down
    const gazeLidShift = gaze.gazeY * 0.024 * (1 - blink);
    const openPeak = clamp(cfg.openUpperPeak - gazeLidShift - gaze.squint * 0.012, 0.088, 0.136);
    const openDepth = cfg.openLowerDepth;
    const closedDip = 0.048;

    ctx.save();
    ctx.translate(centerX * S, centerY * S);
    // Use scale(side, 1) so local +x always points toward the outer temple!
    ctx.scale(side, 1);
    ctx.rotate(cfg.tilt);

    // Precompute upper & lower lid curve points
    const segments = 32;
    const upperPts: Array<{ x: number; y: number }> = [];
    const lowerPts: Array<{ x: number; y: number }> = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const lx = lerp(-halfWidth, halfWidth, t);
      const uy = sampleUpperCurve(t, openPeak, blink, closedDip);
      const ly = sampleLowerCurve(t, openDepth, blink, closedDip, gaze.squint);
      upperPts.push({ x: lx * S, y: uy * S });
      lowerPts.push({ x: lx * S, y: ly * S });
    }

    // --- A. Upper Eyelid Skin Dome (gently stretches down as blink closes) ---
    const lidCoverAlpha = smoothstep(0.0, 0.18, blink);
    if (lidCoverAlpha > 0.01 || true) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(upperPts[0].x - 0.04 * S, upperPts[0].y - 0.16 * S);
      for (let i = 0; i <= segments; i++) {
        ctx.lineTo(upperPts[i].x, upperPts[i].y - (0.068 + blink * 0.018) * S);
      }
      ctx.lineTo(upperPts[segments].x + 0.04 * S, upperPts[segments].y - 0.08 * S);
      for (let i = segments; i >= 0; i--) {
        ctx.lineTo(upperPts[i].x, upperPts[i].y + 0.008 * S);
      }
      ctx.closePath();

      // Convex warm illuminated eyelid dome with soft crease shading at top
      const lidGrad = ctx.createLinearGradient(0, (-openPeak - 0.08) * S, 0, (closedDip + 0.01) * S);
      lidGrad.addColorStop(0.0, gray(0.46, 0.78));
      lidGrad.addColorStop(0.32, gray(0.76, 0.90));
      lidGrad.addColorStop(0.72, gray(0.82, 0.92));
      lidGrad.addColorStop(1.0, gray(0.58, 0.85));
      ctx.fillStyle = lidGrad;
      ctx.fill();
      ctx.restore();
    }

    // --- B. Soft Lower Lid Tear Trough & Cheek Contour ---
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lowerPts[0].x - 0.02 * S, lowerPts[0].y + 0.025 * S);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const drop = 0.028 + Math.sin(t * Math.PI) * 0.036;
      ctx.lineTo(lowerPts[i].x, lowerPts[i].y + drop * S);
    }
    ctx.strokeStyle = gray(0.44, 0.42);
    ctx.lineWidth = 0.028 * S;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Subtle plump highlight of lower orbicularis edge ("smiling eyes" warmth)
    ctx.beginPath();
    for (let i = 2; i <= segments - 2; i++) {
      const p = lowerPts[i];
      if (i === 2) ctx.moveTo(p.x, p.y + 0.019 * S);
      else ctx.lineTo(p.x, p.y + 0.019 * S);
    }
    ctx.strokeStyle = gray(0.92, 0.34 + gaze.squint * 0.25);
    ctx.lineWidth = 0.018 * S;
    ctx.stroke();
    ctx.restore();

    // --- C. Clipped Eyeball Interior (Sclera, Deep Dark-Brown Iris, Pupil, Catchlights) ---
    const isEyeVisible = blink < 0.96;
    if (isEyeVisible) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(upperPts[0].x, upperPts[0].y);
      for (let i = 1; i <= segments; i++) {
        ctx.lineTo(upperPts[i].x, upperPts[i].y);
      }
      for (let i = segments - 1; i >= 0; i--) {
        ctx.lineTo(lowerPts[i].x, lowerPts[i].y);
      }
      ctx.closePath();
      ctx.clip();

      // Base luminous sclera (warm bright white eyeball)
      const scleraGrad = ctx.createRadialGradient(0, -0.01 * S, 0.06 * S, 0, 0.0, halfWidth * 1.05 * S);
      scleraGrad.addColorStop(0.0, gray(0.96));
      scleraGrad.addColorStop(0.62, gray(0.89));
      scleraGrad.addColorStop(0.88, gray(0.62));
      scleraGrad.addColorStop(1.0, gray(0.42));
      ctx.fillStyle = scleraGrad;
      ctx.fillRect(-halfWidth * 1.2 * S, -0.25 * S, width * 1.2 * S, 0.5 * S);

      // Subtle inner tear duct caruncle shadow
      const caruncleGrad = ctx.createRadialGradient(
        -halfWidth * 0.96 * S,
        0.048 * S,
        0.005 * S,
        -halfWidth * 0.92 * S,
        0.045 * S,
        0.068 * S
      );
      caruncleGrad.addColorStop(0.0, gray(0.32, 0.78));
      caruncleGrad.addColorStop(0.55, gray(0.54, 0.35));
      caruncleGrad.addColorStop(1.0, gray(0.75, 0));
      ctx.fillStyle = caruncleGrad;
      ctx.beginPath();
      ctx.arc(-halfWidth * 0.94 * S, 0.048 * S, 0.072 * S, 0, Math.PI * 2);
      ctx.fill();

      // Iris center moves cleanly inside eye socket (note: side=-1 mirrors X, so multiply gazeX by side!)
      const localGazeX = gaze.gazeX * side * 0.095;
      const localGazeY = gaze.gazeY * 0.048;
      // Slightly raised iris center so top ~16% nestles beneath upper lid when relaxed
      const irisCx = (localGazeX - 0.012) * S;
      const irisCy = (localGazeY - 0.022) * S;
      const irisR = 0.112 * S;
      const pupilR = 0.046 * gaze.pupilDilation * S;

      // Soft ambient drop shadow cast by upper rim onto the iris & sclera
      // Draw deep dark-brown Bengali iris FIRST, then cast upper-lid shadow across top edge!
      const irisGrad = ctx.createRadialGradient(
        irisCx + side * 0.015 * S,
        irisCy + 0.024 * S,
        pupilR * 0.65,
        irisCx,
        irisCy,
        irisR
      );
      // Expressive South Asian near-black dark brown iris with subtle warm velvety sheen
      irisGrad.addColorStop(0.0, gray(0.01));
      irisGrad.addColorStop(0.45, gray(0.055));
      irisGrad.addColorStop(0.72, gray(0.11));
      irisGrad.addColorStop(0.88, gray(0.075));
      irisGrad.addColorStop(1.0, gray(0.015));

      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, irisR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle delicate radial iris stroma flecks (adds liquid dark-brown depth)
      ctx.save();
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, irisR * 0.96, 0, Math.PI * 2);
      ctx.clip();

      for (let k = 0; k < 36; k++) {
        const ang = (k / 36) * Math.PI * 2 + hash1(k + side * 19) * 0.09;
        const innerF = 0.42 + hash1(k * 2.1 + 7) * 0.08;
        const outerF = 0.78 + hash1(k * 3.3 + 3) * 0.14;
        const bright = 0.08 + hash1(k * 5.7) * 0.11;
        ctx.strokeStyle = gray(bright, 0.36);
        ctx.lineWidth = (0.003 + hash1(k * 4.1) * 0.003) * S;
        ctx.beginPath();
        ctx.moveTo(irisCx + Math.cos(ang) * irisR * innerF, irisCy + Math.sin(ang) * irisR * innerF);
        ctx.lineTo(irisCx + Math.cos(ang) * irisR * outerF, irisCy + Math.sin(ang) * irisR * outerF);
        ctx.stroke();
      }

      // Soft warm corneal bounce arc along lower-right inside the iris
      const bounceX = irisCx + side * 0.022 * S;
      const bounceY = irisCy + 0.036 * S;
      const bounceGrad = ctx.createRadialGradient(bounceX, bounceY, 0.005 * S, bounceX, bounceY, 0.068 * S);
      bounceGrad.addColorStop(0.0, gray(0.24, 0.55));
      bounceGrad.addColorStop(0.55, gray(0.14, 0.22));
      bounceGrad.addColorStop(1.0, gray(0.05, 0));
      ctx.fillStyle = bounceGrad;
      ctx.beginPath();
      ctx.arc(bounceX, bounceY, 0.072 * S, 0, Math.PI * 2);
      ctx.fill();

      // Deep velvety black limbal ring encircling the dark iris
      ctx.strokeStyle = gray(0.01, 0.94);
      ctx.lineWidth = 0.013 * S;
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, irisR - 0.004 * S, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp pitch-black pupil
      ctx.fillStyle = gray(0.0);
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, pupilR, 0, Math.PI * 2);
      ctx.fill();

      // Specular window catchlights (light consistently comes from viewer's upper-left!)
      const catch1LocalX = irisCx - side * 0.036 * S;
      const catch1LocalY = irisCy - 0.038 * S;
      const catch2LocalX = irisCx + side * 0.034 * S;
      const catch2LocalY = irisCy + 0.028 * S;

      // Record exact canvas coordinates only when visible between the actual lid curves
      const isCatchVisible = (lx: number, ly: number): number => {
        const t = clamp((lx / S + halfWidth) / width, 0, 1);
        const uY = sampleUpperCurve(t, openPeak, blink, closedDip);
        const lY = sampleLowerCurve(t, openDepth, blink, closedDip, gaze.squint);
        const yn = ly / S;
        const topFade = smoothstep(uY + 0.004, uY + 0.022, yn);
        const botFade = 1 - smoothstep(lY - 0.018, lY - 0.002, yn);
        return topFade * botFade * (1 - smoothstep(0.55, 0.85, blink));
      };

      this.recordCatchlight(ctx, catch1LocalX, catch1LocalY, 1.0 * isCatchVisible(catch1LocalX, catch1LocalY), 0.022);
      this.recordCatchlight(ctx, catch2LocalX, catch2LocalY, 0.82 * isCatchVisible(catch2LocalX, catch2LocalY), 0.011);

      const c1Grad = ctx.createRadialGradient(catch1LocalX, catch1LocalY, 0, catch1LocalX, catch1LocalY, 0.028 * S);
      c1Grad.addColorStop(0.0, gray(1.0, 1.0));
      c1Grad.addColorStop(0.65, gray(0.98, 0.92));
      c1Grad.addColorStop(1.0, gray(0.95, 0));
      ctx.fillStyle = c1Grad;
      ctx.beginPath();
      ctx.ellipse(catch1LocalX, catch1LocalY, 0.026 * S, 0.021 * S, -0.3 * side, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = gray(0.98, 0.86);
      ctx.beginPath();
      ctx.arc(catch2LocalX, catch2LocalY, 0.011 * S, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Soft feathered cast shadow from upper eyelid & lashes across top of eyeball
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(upperPts[0].x, upperPts[0].y - 0.01 * S);
      for (let i = 1; i <= segments; i++) {
        ctx.lineTo(upperPts[i].x, upperPts[i].y - 0.01 * S);
      }
      for (let i = segments; i >= 0; i--) {
        ctx.lineTo(upperPts[i].x, upperPts[i].y + 0.056 * S);
      }
      ctx.closePath();
      const castGrad = ctx.createLinearGradient(0, (-openPeak - 0.01) * S, 0, (-openPeak + 0.068) * S);
      castGrad.addColorStop(0.0, gray(0.02, 0.72));
      castGrad.addColorStop(0.45, gray(0.04, 0.36));
      castGrad.addColorStop(1.0, gray(0.05, 0.0));
      ctx.fillStyle = castGrad;
      ctx.fill();
      ctx.restore();

      // Delicate bright wet tear-line gleam just above lower lash rim
      ctx.beginPath();
      for (let i = 3; i <= segments - 3; i++) {
        const p = lowerPts[i];
        if (i === 3) ctx.moveTo(p.x, p.y - 0.005 * S);
        else ctx.lineTo(p.x, p.y - 0.005 * S);
      }
      ctx.strokeStyle = gray(0.96, 0.55);
      ctx.lineWidth = 0.009 * S;
      ctx.stroke();

      ctx.restore();
    }

    // --- D. Upper Eyelid Crease (Supratarsal Fold) ---
    ctx.save();
    ctx.beginPath();
    for (let i = 1; i <= segments - 1; i++) {
      const t = i / segments;
      const creaseLift = (0.048 - blink * 0.012) * Math.sin(Math.pow(t, 0.85) * Math.PI) + 0.015;
      const px = upperPts[i].x;
      const py = upperPts[i].y - creaseLift * S;
      if (i === 1) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = gray(0.18, 0.62 - blink * 0.14);
    ctx.lineWidth = 0.020 * S;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // --- E. Bengali Kajal / Kohl Eyeliner Rim (gracefully tapering & subtly winged) ---
    const kajalBoost = 0.6 + kajal * 0.72;
    ctx.save();
    ctx.strokeStyle = gray(0.01, 0.96);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Upper lash tightline
    for (let i = 0; i < segments; i++) {
      const t = i / segments;
      const p0 = upperPts[i];
      const p1 = upperPts[i + 1];
      const thickness = (0.011 + Math.sin(Math.pow(t, 0.82) * Math.PI) * 0.014 + t * 0.007) * kajalBoost;
      ctx.lineWidth = thickness * S;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y - thickness * 0.25 * S);
      ctx.lineTo(p1.x, p1.y - thickness * 0.25 * S);
      ctx.stroke();
    }

    // Subtle soft classic winged outer extension (very graceful, never cartoonish)
    if (kajal > 0.18) {
      const corner = upperPts[segments];
      ctx.beginPath();
      ctx.moveTo(corner.x - 0.018 * S, corner.y + 0.001 * S);
      ctx.quadraticCurveTo(
        corner.x + 0.018 * S,
        corner.y - 0.004 * S * (1 - blink * 0.85),
        corner.x + (0.032 + kajal * 0.026) * S,
        corner.y - (0.014 + kajal * 0.012) * S * (1 - blink * 0.95)
      );
      ctx.strokeStyle = gray(0.02, 0.68 + kajal * 0.26);
      ctx.lineWidth = (0.009 + kajal * 0.009) * S;
      ctx.stroke();
    }

    // Softly smoked lower lash kajal line
    for (let i = 2; i < segments - 1; i++) {
      const t = i / segments;
      const p0 = lowerPts[i];
      const p1 = lowerPts[i + 1];
      const thickness = (0.005 + Math.sin(Math.pow(t, 1.05) * Math.PI) * 0.009) * (0.55 + kajal * 0.65);
      ctx.strokeStyle = gray(0.03, 0.62 + kajal * 0.28);
      ctx.lineWidth = thickness * S;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y + thickness * 0.3 * S);
      ctx.lineTo(p1.x, p1.y + thickness * 0.3 * S);
      ctx.stroke();
    }
    ctx.restore();

    // --- F. Natural Tapered Upper & Lower Eyelashes (sweep gracefully downward on blink!) ---
    this.paintEyelashes(ctx, S, upperPts, lowerPts, blink, cfg.lashLengthScale, side, kajal);

    ctx.restore();
  }

  private paintEyelashes(
    ctx: CanvasRenderingContext2D,
    S: number,
    upperPts: Array<{ x: number; y: number }>,
    lowerPts: Array<{ x: number; y: number }>,
    blink: number,
    scale: number,
    side: -1 | 1,
    kajal: number
  ): void {
    const segments = upperPts.length - 1;
    const lashCount = 34;

    ctx.save();
    ctx.lineCap = 'round';

    // Upper eyelashes: sweep upward/outward when open, flip gracefully downward when blinking!
    for (let i = 0; i < lashCount; i++) {
      const t = 0.08 + (i / (lashCount - 1)) * 0.90;
      const idx = Math.min(segments - 1, Math.floor(t * segments));
      const frac = t * segments - idx;
      const rx = lerp(upperPts[idx].x, upperPts[idx + 1].x, frac);
      const ry = lerp(upperPts[idx].y, upperPts[idx + 1].y, frac);

      const seed = hash1(i * 11.7 + side * 41);
      // Naturally fuller & longer along outer half of the almond eye
      const lengthProfile = Math.pow(t, 0.62) * (0.48 + 0.52 * Math.sin(t * Math.PI * 0.88));
      const len = (0.022 + lengthProfile * 0.056) * scale * (0.82 + seed * 0.36) * (0.9 + kajal * 0.2);

      // Angle sweeps upward/outward when open -> downward/outward when closed (Screenshot 4!)
      const openAngle = lerp(-Math.PI * 0.56, -Math.PI * 0.14, Math.pow(t, 0.92)) + (seed - 0.5) * 0.16;
      const closedAngle = lerp(Math.PI * 0.62, Math.PI * 0.18, Math.pow(t, 0.95)) + (seed - 0.5) * 0.14;
      const angle = lerp(openAngle, closedAngle, Math.pow(blink, 0.82));

      const curveLift = lerp(-0.016, 0.014, blink) * len;
      const tipX = rx + Math.cos(angle) * len * S;
      const tipY = ry + Math.sin(angle) * len * S;
      const ctrlX = rx + Math.cos(angle) * len * 0.48 * S + curveLift * S * 0.3;
      const ctrlY = ry + Math.sin(angle) * len * 0.48 * S + curveLift * S;

      ctx.strokeStyle = gray(0.015, 0.72 + lengthProfile * 0.24);
      ctx.lineWidth = (0.0045 + lengthProfile * 0.0065) * (0.85 + kajal * 0.25) * S;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();
    }

    // Soft delicate lower eyelashes along outer two-thirds
    if (blink < 0.75) {
      const lowerAlpha = 1 - smoothstep(0.35, 0.75, blink);
      const lowerCount = 18;
      for (let i = 0; i < lowerCount; i++) {
        const t = 0.26 + (i / (lowerCount - 1)) * 0.68;
        const idx = Math.min(segments - 1, Math.floor(t * segments));
        const frac = t * segments - idx;
        const rx = lerp(lowerPts[idx].x, lowerPts[idx + 1].x, frac);
        const ry = lerp(lowerPts[idx].y, lowerPts[idx + 1].y, frac);

        const seed = hash1(i * 7.3 + side * 67);
        const len = (0.015 + Math.sin(t * Math.PI) * 0.022) * (0.75 + seed * 0.45);
        const ang = lerp(Math.PI * 0.56, Math.PI * 0.22, t) + (seed - 0.5) * 0.2;

        ctx.strokeStyle = gray(0.04, (0.36 + kajal * 0.24) * lowerAlpha);
        ctx.lineWidth = 0.0042 * S;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + Math.cos(ang) * len * S, ry + Math.sin(ang) * len * S);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private paintEyebrow(ctx: CanvasRenderingContext2D, S: number, cfg: EyeAnatomyConfig): void {
    const { side, browOffsetY, browArchLift, browThickness } = cfg;

    ctx.save();
    ctx.scale(side, 1);

    // Inner brow begins near 0.14 (natural Bengali eyebrow framing), gracefully arches over 0.50, tapers to 0.78
    const browSpineY = (t: number): number => {
      const arch = Math.sin(Math.pow(t, 0.88) * Math.PI);
      const peakBoost = Math.exp(-Math.pow((t - 0.62) / 0.22, 2)) * 0.028;
      return browOffsetY - arch * browArchLift - peakBoost + t * 0.048;
    };
    const browX = (t: number): number => lerp(0.145, 0.785, t);
    const browHalfH = (t: number): number => {
      // Softly fuller medially, elegantly tapered outward toward temple
      const taper = Math.pow(1 - t, 0.68) * (0.45 + 0.55 * Math.sin(Math.pow(t, 0.55) * Math.PI));
      return Math.max(0.006, browThickness * 0.55 * (0.35 + taper * 0.92));
    };

    // Soft velvety shadow mass under the individual hairs
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = browX(t) * S;
      const y = (browSpineY(t) - browHalfH(t)) * S;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = browX(t) * S;
      const y = (browSpineY(t) + browHalfH(t)) * S;
      ctx.lineTo(x, y);
    }
    ctx.closePath();

    const browGrad = ctx.createLinearGradient(0.14 * S, 0, 0.80 * S, 0);
    browGrad.addColorStop(0.0, gray(0.16, 0.18));
    browGrad.addColorStop(0.16, gray(0.07, 0.76));
    browGrad.addColorStop(0.55, gray(0.04, 0.84));
    browGrad.addColorStop(0.84, gray(0.08, 0.62));
    browGrad.addColorStop(1.0, gray(0.24, 0.08));
    ctx.fillStyle = browGrad;
    ctx.fill();

    // Directional layered South Asian eyebrow hair strokes for organic texture
    const hairs = 92;
    ctx.lineCap = 'round';
    for (let i = 0; i < hairs; i++) {
      const t = i / (hairs - 1);
      const seed = hash1(i * 17.3 + side * 53);
      const offsetY = (seed - 0.5) * 2 * browHalfH(t) * 0.92;
      const bx = (browX(t) + (hash1(i * 3.1) - 0.5) * 0.012) * S;
      const by = (browSpineY(t) + offsetY) * S;

      // Inner head hairs brush gently upward; mid/tail hairs sweep sleekly outward
      const angle = lerp(-1.12, 0.24, Math.pow(t, 0.68)) + (seed - 0.5) * 0.18;
      const len = (0.026 + (1 - Math.abs(t - 0.35)) * 0.024) * (0.72 + seed * 0.42) * S;

      const fadeEdge = smoothstep(0.0, 0.12, t) * (1 - smoothstep(0.82, 1.0, t));
      ctx.strokeStyle = gray(0.02 + seed * 0.06, (0.55 + seed * 0.32) * (0.35 + fadeEdge * 0.65));
      ctx.lineWidth = (0.004 + (1 - t) * 0.003) * S;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(angle) * len, by + Math.sin(angle) * len);
      ctx.stroke();
    }

    ctx.restore();
  }

  private paintBindiOrMark(ctx: CanvasRenderingContext2D, S: number, style: BindiStyle): void {
    if (style === 'none') return;
    if (style === 'mark') {
      // Subtle charming dark beauty mark near upper center bridge (matches reference)
      const mx = 0.022 * S;
      const my = -0.195 * S;
      const grad = ctx.createRadialGradient(mx, my, 0, mx, my, 0.026 * S);
      grad.addColorStop(0.0, gray(0.05, 0.88));
      grad.addColorStop(0.55, gray(0.14, 0.65));
      grad.addColorStop(1.0, gray(0.45, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, 0.026 * S, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Classic small centered Bengali bindi (elegant dark velvet dot with delicate soft halo)
    const bx = 0.0 * S;
    const by = -0.215 * S;
    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, 0.042 * S);
    grad.addColorStop(0.0, gray(0.01, 0.96));
    grad.addColorStop(0.72, gray(0.02, 0.92));
    grad.addColorStop(0.92, gray(0.12, 0.4));
    grad.addColorStop(1.0, gray(0.4, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, 0.042 * S, 0, Math.PI * 2);
    ctx.fill();
  }

  private paintHairFramingAndVignette(ctx: CanvasRenderingContext2D, S: number): void {
    // Soft dark hair framing sweeping naturally down the left and right temples
    for (const side of [-1, 1] as const) {
      const hairGrad = ctx.createLinearGradient(side * 0.72 * S, 0, side * 1.08 * S, 0);
      hairGrad.addColorStop(0.0, gray(0.0, 0));
      hairGrad.addColorStop(0.55, gray(0.02, 0.72));
      hairGrad.addColorStop(1.0, gray(0.0, 0.98));
      ctx.fillStyle = hairGrad;
      ctx.beginPath();
      ctx.moveTo(side * 0.74 * S, -0.75 * S);
      ctx.quadraticCurveTo(side * 0.94 * S, 0.02 * S, side * 0.86 * S, 0.75 * S);
      ctx.lineTo(side * 1.35 * S, 0.75 * S);
      ctx.lineTo(side * 1.35 * S, -0.75 * S);
      ctx.closePath();
      ctx.fill();

      // Delicate wispy hair strands near temple edges
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const s = hash1(i * 19.3 + side * 7);
        const startX = side * (0.76 + s * 0.14) * S;
        const startY = (-0.62 - s * 0.1) * S;
        const ctrlX = side * (0.72 + hash1(i * 7.7) * 0.18) * S;
        const ctrlY = (-0.10 + s * 0.25) * S;
        const endX = side * (0.82 + hash1(i * 4.3) * 0.14) * S;
        const endY = 0.68 * S;
        ctx.strokeStyle = gray(0.02, 0.42 + s * 0.35);
        ctx.lineWidth = (0.008 + s * 0.014) * S;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle soft photographic edge vignette blending smoothly into pitch black
    const vig = ctx.createRadialGradient(0, -0.02 * S, 0.44 * S, 0, 0.0, 1.18 * S);
    vig.addColorStop(0.0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.70, 'rgba(0,0,0,0.14)');
    vig.addColorStop(1.0, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = vig;
    ctx.fillRect(-1.4 * S, -0.9 * S, 2.8 * S, 1.8 * S);
  }

  private recordCatchlight(
    ctx: CanvasRenderingContext2D,
    localX: number,
    localY: number,
    intensity: number,
    radiusNorm: number
  ): void {
    if (intensity <= 0.05) return;
    const m = ctx.getTransform();
    const px = m.a * localX + m.c * localY + m.e;
    const py = m.b * localX + m.d * localY + m.f;
    this.catchlights.push({
      nx: px / this.width,
      ny: py / this.height,
      intensity,
      radiusNorm,
    });
  }
}
