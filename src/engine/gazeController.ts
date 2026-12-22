import type { GazeMode, GazeState } from './eyeTypes';

interface BlinkEvent {
  elapsed: number;
  closeDuration: number;
  holdDuration: number;
  openDuration: number;
  depth: number; // 1.0 = full blink, 0.55 = gentle half-blink
  followUpGap: number | null; // Optional double-blink pause
}

const clamp = (v: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, v));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// Smooth easing curves for realistic muscular eyelid motion
const easeInCubic = (t: number): number => t * t * t;
const easeOutQuart = (t: number): number => 1 - Math.pow(1 - t, 4);

/**
 * Generates authentic, serene human eye choreography:
 * - Occasional direct viewer contact
 * - Gentle drifting glances around the room
 * - Realistic micro-saccades between holds
 * - Asymmetric fast-close / soft-open blinks, half-blinks, and rare double-blinks
 * - Subtle breathing & head sway
 */
export class GazeController {
  private time = 0;

  // Current smoothed gaze
  private gazeX = 0;
  private gazeY = 0;

  // Target gaze anchor
  private targetX = 0;
  private targetY = 0;

  // Tiny involuntary eye tremor / micro-saccade offset
  private microX = 0;
  private microY = 0;
  private nextMicroTime = 0.6;

  // Autonomous gaze timing
  private nextGazeTime = 2.4;
  private gazeSequenceIndex = 0;

  // Pointer tracking state
  private pointerX = 0;
  private pointerY = 0;
  private pointerActiveUntil = -1;

  // Blink state machine
  private activeBlink: BlinkEvent | null = null;
  private nextBlinkTime = 2.9;
  private pendingDoubleBlinkTimer: number | null = null;

  // Gentle emotional warmth (subtle lower-lid lift when gazing warmly at viewer)
  private squint = 0.08;
  private targetSquint = 0.08;

  public setPointer(normX: number, normY: number): void {
    this.pointerX = clamp(normX, -1, 1);
    this.pointerY = clamp(normY, -1, 1);
    this.pointerActiveUntil = this.time + 3.2;
  }

  public lookAt(normX: number, normY: number, duration = 2.2): void {
    const dx = Math.abs(normX - this.targetX);
    this.targetX = clamp(normX, -0.82, 0.82);
    this.targetY = clamp(normY, -0.62, 0.62);
    this.nextGazeTime = this.time + duration;
    // Large horizontal eye shifts naturally prompt a blink
    if (dx > 0.52 && !this.activeBlink) {
      this.triggerBlink(1.0);
    }
  }

  public triggerBlink(depth = 1.0, slow = false): void {
    if (this.activeBlink && this.activeBlink.elapsed < 0.08) {
      return;
    }
    this.activeBlink = {
      elapsed: 0,
      closeDuration: slow ? 0.145 : 0.088 + Math.random() * 0.022,
      holdDuration: slow ? 0.095 : 0.032 + Math.random() * 0.028,
      openDuration: slow ? 0.28 : 0.175 + Math.random() * 0.055,
      depth,
      followUpGap: null,
    };
  }

  private scheduleNextBlink(): void {
    const roll = Math.random();
    if (roll < 0.15) {
      // Quick double-blink pattern
      this.nextBlinkTime = this.time + 2.6 + Math.random() * 2.2;
      this.pendingDoubleBlinkTimer = 0.26 + Math.random() * 0.12;
    } else if (roll < 0.27) {
      // Serene slow blink
      this.nextBlinkTime = this.time + 3.8 + Math.random() * 2.5;
    } else {
      this.nextBlinkTime = this.time + 2.5 + Math.random() * 3.4;
    }
  }

  private chooseNextAutonomousGaze(): void {
    // Choreographed natural loop alternating warm direct gaze with soft glances
    const presets: Array<{ x: number; y: number; hold: number; squint: number }> = [
      { x: 0.0, y: -0.02, hold: 3.1, squint: 0.14 }, // Direct warm contact
      { x: -0.44, y: -0.08, hold: 2.0, squint: 0.05 }, // Thoughtful left glance
      { x: -0.18, y: 0.14, hold: 1.7, squint: 0.09 }, // Soft downward drift
      { x: 0.0, y: 0.0, hold: 3.4, squint: 0.16 }, // Return to viewer
      { x: 0.48, y: -0.05, hold: 2.1, squint: 0.06 }, // Gentle right glance
      { x: 0.22, y: -0.16, hold: 1.6, squint: 0.03 }, // Slightly upward curious
      { x: -0.03, y: 0.01, hold: 3.6, squint: 0.18 }, // Lingering soulful gaze
      { x: -0.52, y: 0.08, hold: 1.9, squint: 0.05 }, // Sideways soft look
      { x: 0.34, y: 0.15, hold: 1.8, squint: 0.08 }, // Shy downward-right glance
    ];

    const pick =
      Math.random() < 0.22
        ? presets[Math.floor(Math.random() * presets.length)]
        : presets[this.gazeSequenceIndex % presets.length];
    this.gazeSequenceIndex += 1;

    const jitterX = (Math.random() - 0.5) * 0.08;
    const jitterY = (Math.random() - 0.5) * 0.06;
    const prevX = this.targetX;

    this.targetX = clamp(pick.x + jitterX, -0.78, 0.78);
    this.targetY = clamp(pick.y + jitterY, -0.48, 0.48);
    this.targetSquint = pick.squint;
    this.nextGazeTime = this.time + pick.hold * (0.85 + Math.random() * 0.35);

    // Subtle natural blink coupling on noticeable gaze shifts
    if (Math.abs(this.targetX - prevX) > 0.38 && !this.activeBlink && Math.random() < 0.65) {
      this.triggerBlink(1.0);
    }
  }

  // Smooth resting eyelid closure for 'closed' hold mode or restful pauses
  private holdClosedMix = 0;

  public update(
    dtRaw: number,
    gazeMode: GazeMode,
    reducedMotion: boolean,
    eyelidMode: 'auto' | 'closed' | 'open' = 'auto'
  ): GazeState {
    const dt = Math.min(dtRaw, 0.05);
    this.time += dt;

    // Smooth transition into 'closed' pose when user wants to admire middle photo directly
    const wantClosed = eyelidMode === 'closed' ? 1 : 0;
    this.holdClosedMix = lerp(this.holdClosedMix, wantClosed, 1 - Math.exp(-6.5 * dt));

    if (reducedMotion) {
      this.gazeX = lerp(this.gazeX, 0, Math.min(1, dt * 4));
      this.gazeY = lerp(this.gazeY, 0, Math.min(1, dt * 4));
      return {
        gazeX: this.gazeX,
        gazeY: this.gazeY,
        blinkLeft: this.holdClosedMix,
        blinkRight: this.holdClosedMix,
        headTilt: 0,
        headShiftX: 0,
        headShiftY: 0,
        breath: 0.5,
        squint: 0.1,
        pupilDilation: 1.0,
      };
    }

    // Autonomous micro-saccades for living presence
    if (this.time >= this.nextMicroTime) {
      this.microX = (Math.random() - 0.5) * 0.036;
      this.microY = (Math.random() - 0.5) * 0.026;
      this.nextMicroTime = this.time + 0.38 + Math.random() * 0.85;
    }

    // Determine gaze goal
    const followingPointer = gazeMode === 'follow' || this.time < this.pointerActiveUntil;
    if (followingPointer && this.time < this.pointerActiveUntil) {
      this.targetX = this.pointerX * 0.72;
      this.targetY = this.pointerY * 0.5;
      this.targetSquint = 0.12 + (1 - Math.min(1, Math.hypot(this.pointerX, this.pointerY))) * 0.08;
    } else if (this.time >= this.nextGazeTime) {
      this.chooseNextAutonomousGaze();
    }

    // Smooth ocular tracking with natural damped springiness
    const followSpeed = followingPointer ? 7.2 : 5.4;
    const alpha = 1 - Math.exp(-followSpeed * dt);
    this.gazeX = lerp(this.gazeX, this.targetX + this.microX, alpha);
    this.gazeY = lerp(this.gazeY, this.targetY + this.microY, alpha);
    this.squint = lerp(this.squint, this.targetSquint, 1 - Math.exp(-2.2 * dt));

    // Handle scheduled natural blinks (only auto-schedule in 'auto' mode)
    let blinkValue = 0;
    if (!this.activeBlink) {
      if (eyelidMode === 'auto') {
        if (this.pendingDoubleBlinkTimer !== null) {
          this.pendingDoubleBlinkTimer -= dt;
          if (this.pendingDoubleBlinkTimer <= 0) {
            this.pendingDoubleBlinkTimer = null;
            this.triggerBlink(0.98, false);
          }
        } else if (this.time >= this.nextBlinkTime) {
          const roll = Math.random();
          if (roll < 0.24) {
            // Serene prolonged closed-eye pause showcasing exact middle reference photo
            this.activeBlink = {
              elapsed: 0,
              closeDuration: 0.24,
              holdDuration: 1.45 + Math.random() * 0.9,
              openDuration: 0.34,
              depth: 1.0,
              followUpGap: null,
            };
          } else if (roll < 0.36) {
            this.triggerBlink(0.56 + Math.random() * 0.14, true);
          } else {
            this.triggerBlink(1.0, Math.random() < 0.3);
          }
          this.scheduleNextBlink();
        }
      }
    }

    if (this.activeBlink) {
      this.activeBlink.elapsed += dt;
      const { elapsed, closeDuration, holdDuration, openDuration, depth } = this.activeBlink;
      const total = closeDuration + holdDuration + openDuration;
      if (elapsed < closeDuration) {
        blinkValue = easeInCubic(elapsed / closeDuration) * depth;
      } else if (elapsed < closeDuration + holdDuration) {
        blinkValue = depth;
      } else if (elapsed < total) {
        const t = (elapsed - closeDuration - holdDuration) / openDuration;
        blinkValue = (1 - easeOutQuart(t)) * depth;
      } else {
        this.activeBlink = null;
        blinkValue = 0;
      }
    }

    const combinedBlink = clamp(Math.max(blinkValue, this.holdClosedMix), 0, 1);

    // Lock head strictly straight-on and horizontally level during all animations
    const breath = 0.5 + 0.5 * Math.sin(this.time * 1.12);
    const pupilDilation = 1.0 + Math.sin(this.time * 0.85) * 0.04;

    // Tiny natural asymmetry between left and right eyelid closing timing
    const blinkLeft = clamp(combinedBlink, 0, 1);
    const blinkRight = clamp(
      combinedBlink * 0.99 + (combinedBlink > 0.05 ? 0.01 : 0),
      0,
      1
    );

    return {
      gazeX: this.gazeX,
      gazeY: this.gazeY,
      blinkLeft,
      blinkRight,
      headTilt: 0,
      headShiftX: 0,
      headShiftY: 0,
      breath,
      squint: this.squint,
      pupilDilation,
    };
  }
}
