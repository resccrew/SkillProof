// "open_mouth" challenge step detection from the jawOpen blendshape. Same
// open/close state machine shape as blink.ts, mirrored here because the
// thresholds and semantics (a completed gesture, not a single frame) differ.

export type MouthScore = { jawOpen: number };

const OPEN_THRESHOLD = 0.4;
const CLOSE_THRESHOLD = 0.15;

export function isMouthOpen(score: MouthScore, threshold = OPEN_THRESHOLD): boolean {
  return score.jawOpen >= threshold;
}

export class MouthOpenDetector {
  private open = false;
  private opens = 0;

  /** Call once per frame with the current jawOpen score. Returns true when a full open->close cycle completes. */
  update(score: MouthScore): boolean {
    if (!this.open && isMouthOpen(score)) {
      this.open = true;
      return false;
    }
    if (this.open && score.jawOpen <= CLOSE_THRESHOLD) {
      this.open = false;
      this.opens += 1;
      return true;
    }
    return false;
  }

  get count(): number {
    return this.opens;
  }
}
