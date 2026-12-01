// Blink detection from MediaPipe Face Landmarker blendshapes (eyeBlinkLeft/Right,
// see docs/API.md "Liveness"). Pure state machine: a blink is a closed->open
// transition, so a single frame reading "closed" never counts on its own.

export type EyeScores = { eyeBlinkLeft: number; eyeBlinkRight: number };

const CLOSE_THRESHOLD = 0.5;
const OPEN_THRESHOLD = 0.2;

export function isEyesClosed(scores: EyeScores, threshold = CLOSE_THRESHOLD): boolean {
  return scores.eyeBlinkLeft >= threshold && scores.eyeBlinkRight >= threshold;
}

export class BlinkDetector {
  private closed = false;
  private blinks = 0;

  /** Call once per frame with the current blendshape scores. Returns true when a blink completes. */
  update(scores: EyeScores): boolean {
    if (!this.closed && isEyesClosed(scores)) {
      this.closed = true;
      return false;
    }
    if (this.closed && scores.eyeBlinkLeft < OPEN_THRESHOLD && scores.eyeBlinkRight < OPEN_THRESHOLD) {
      this.closed = false;
      this.blinks += 1;
      return true;
    }
    return false;
  }

  get count(): number {
    return this.blinks;
  }
}
