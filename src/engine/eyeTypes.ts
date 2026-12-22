export type VisualMode = 'matrix' | 'organic' | 'disperse';

export type GazeMode = 'alive' | 'follow';

export type DotTone = 'champagne' | 'ivory' | 'white' | 'amber';

export type BindiStyle = 'classic' | 'mark' | 'none';

export type EyelidMode = 'auto' | 'closed' | 'open';

export interface EyeSettings {
  mode: VisualMode;
  gazeMode: GazeMode;
  eyelidMode: EyelidMode;
  density: number; // Horizontal dot count (110 to 240)
  contrast: number; // 0.72 to 1.45
  brightness: number; // 0.65 to 1.45 (illumination strength)
  kajal: number; // 0 to 1 (intensity of Bengali kohl tightline & lashes)
  dotTone: DotTone;
  bindi: BindiStyle;
  autoWave: boolean; // Periodically ripples/disperses gently and reforms
  paused: boolean;
}

export const DEFAULT_SETTINGS: EyeSettings = {
  mode: 'matrix',
  gazeMode: 'alive',
  eyelidMode: 'auto',
  density: 204,
  contrast: 1.0,
  brightness: 1.12,
  kajal: 0.65,
  dotTone: 'champagne',
  bindi: 'classic',
  autoWave: true,
  paused: false,
};

export interface CatchlightPoint {
  nx: number; // Normalized [0, 1] x inside portrait buffer
  ny: number; // Normalized [0, 1] y inside portrait buffer
  intensity: number; // 0 to 1
  radiusNorm: number; // Relative to portrait width
}

export interface GazeState {
  gazeX: number; // -1 (left) to +1 (right)
  gazeY: number; // -1 (up) to +1 (down)
  blinkLeft: number; // 0 (open) to 1 (closed)
  blinkRight: number; // 0 (open) to 1 (closed)
  headTilt: number; // Radians
  headShiftX: number; // Subtle breathing drift
  headShiftY: number; // Subtle breathing drift
  breath: number; // 0..1 sine breathing phase
  squint: number; // 0..1 subtle warmth/smile lower-lid lift
  pupilDilation: number; // 0.85..1.18 subtle living pupil breathing
}

export interface TonePalette {
  label: string;
  coreRgb: string;
  haloRgba: string;
  swatch: string;
  tint: [number, number, number];
}

export const TONE_PALETTES: Record<DotTone, TonePalette> = {
  champagne: {
    label: 'Warm Colour',
    coreRgb: 'rgb(238, 206, 158)',
    haloRgba: 'rgba(232, 192, 134, 0.34)',
    swatch: '#e5b97d',
    tint: [1, 1, 1],
  },
  ivory: {
    label: 'Warm Ivory',
    coreRgb: 'rgb(248, 242, 228)',
    haloRgba: 'rgba(244, 234, 210, 0.38)',
    swatch: '#f8f2e4',
    tint: [0.97, 0.95, 0.89],
  },
  white: {
    label: 'Pure White',
    coreRgb: 'rgb(252, 252, 250)',
    haloRgba: 'rgba(238, 242, 252, 0.36)',
    swatch: '#fcfcfa',
    tint: [0.99, 0.99, 0.98],
  },
  amber: {
    label: 'Soft Amber',
    coreRgb: 'rgb(246, 222, 182)',
    haloRgba: 'rgba(235, 195, 130, 0.36)',
    swatch: '#f6deb6',
    tint: [0.97, 0.86, 0.68],
  },
};
