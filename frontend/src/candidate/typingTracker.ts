// Typing-pattern analysis for open-text answers (see docs/API.md anti-fraud weights):
// fast_typing = mean inter-key interval < 40ms over >= 20 keys;
// typing_burst = text grew >= 30 chars without any key presses in between.

export type TypingSignal =
  | { type: "fast_typing"; payload: { mean_interval_ms: number; keys: number } }
  | { type: "typing_burst"; payload: { grew: number } };

const FAST_TYPING_WINDOW = 20;
const FAST_TYPING_THRESHOLD_MS = 40;
const BURST_MIN_CHARS = 30;

export class TypingTracker {
  private keyTimestamps: number[] = [];
  private keysSinceLastTextCheck = 0;
  private lastLength = 0;
  private fastTypingFired = false;

  /** Call when switching to a new question. */
  reset(initialLength = 0): void {
    this.keyTimestamps = [];
    this.keysSinceLastTextCheck = 0;
    this.lastLength = initialLength;
    this.fastTypingFired = false;
  }

  /** Call on every keydown in the answer field. */
  onKeydown(ts: number): TypingSignal | null {
    this.keyTimestamps.push(ts);
    if (this.keyTimestamps.length > FAST_TYPING_WINDOW) this.keyTimestamps.shift();
    this.keysSinceLastTextCheck += 1;
    if (this.fastTypingFired || this.keyTimestamps.length < FAST_TYPING_WINDOW) return null;

    const intervals: number[] = [];
    for (let i = 1; i < this.keyTimestamps.length; i++) {
      intervals.push(this.keyTimestamps[i] - this.keyTimestamps[i - 1]);
    }
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    if (mean < FAST_TYPING_THRESHOLD_MS) {
      this.fastTypingFired = true;
      return { type: "fast_typing", payload: { mean_interval_ms: Math.round(mean), keys: this.keyTimestamps.length } };
    }
    return null;
  }

  /** Call whenever the answer text value changes. */
  onTextChange(newText: string): TypingSignal | null {
    const grew = newText.length - this.lastLength;
    const keysSinceCheck = this.keysSinceLastTextCheck;
    this.keysSinceLastTextCheck = 0;
    this.lastLength = newText.length;
    if (grew >= BURST_MIN_CHARS && keysSinceCheck === 0) {
      return { type: "typing_burst", payload: { grew } };
    }
    return null;
  }
}
