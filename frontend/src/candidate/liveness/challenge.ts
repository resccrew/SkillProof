// Tracks progress through the server-issued liveness challenge (docs/API.md
// "Liveness": steps must be completed in the order the server issued them —
// `steps_done` is only accepted if it equals `steps`, in order).

export type ChallengeStep = "blink" | "turn_left" | "turn_right" | "open_mouth";

export class ChallengeTracker {
  private done: ChallengeStep[] = [];

  constructor(private readonly steps: ChallengeStep[]) {}

  /** Call when a gesture detector reports a completed step. Returns true if it advanced the challenge. */
  onDetected(step: ChallengeStep): boolean {
    if (this.isComplete) return false;
    const next = this.steps[this.done.length];
    if (next !== step) return false;
    this.done.push(step);
    return true;
  }

  get stepsDone(): ChallengeStep[] {
    return [...this.done];
  }

  get isComplete(): boolean {
    return this.done.length === this.steps.length;
  }

  get nextStep(): ChallengeStep | null {
    return this.steps[this.done.length] ?? null;
  }
}
