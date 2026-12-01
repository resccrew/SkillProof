import { describe, expect, it } from "vitest";
import { ChallengeTracker } from "./challenge";

describe("ChallengeTracker", () => {
  it("starts incomplete with the first step as next", () => {
    const t = new ChallengeTracker(["blink", "turn_left", "open_mouth"]);
    expect(t.isComplete).toBe(false);
    expect(t.nextStep).toBe("blink");
    expect(t.stepsDone).toEqual([]);
  });

  it("advances on a matching detection", () => {
    const t = new ChallengeTracker(["blink", "turn_left"]);
    expect(t.onDetected("blink")).toBe(true);
    expect(t.stepsDone).toEqual(["blink"]);
    expect(t.nextStep).toBe("turn_left");
  });

  it("ignores a detection that is not the expected next step", () => {
    const t = new ChallengeTracker(["blink", "turn_left"]);
    expect(t.onDetected("turn_left")).toBe(false);
    expect(t.stepsDone).toEqual([]);
  });

  it("completes once every step is done in order", () => {
    const t = new ChallengeTracker(["blink", "turn_left", "open_mouth"]);
    t.onDetected("blink");
    t.onDetected("turn_left");
    expect(t.isComplete).toBe(false);
    t.onDetected("open_mouth");
    expect(t.isComplete).toBe(true);
    expect(t.nextStep).toBeNull();
  });

  it("ignores further detections once complete", () => {
    const t = new ChallengeTracker(["blink"]);
    t.onDetected("blink");
    expect(t.onDetected("blink")).toBe(false);
    expect(t.stepsDone).toEqual(["blink"]);
  });

  it("does not let a repeated matching gesture double count out of order", () => {
    const t = new ChallengeTracker(["turn_left", "turn_left"]);
    expect(t.onDetected("turn_left")).toBe(true);
    expect(t.onDetected("turn_left")).toBe(true);
    expect(t.isComplete).toBe(true);
  });

  it("stepsDone returns a snapshot, not a live reference", () => {
    const t = new ChallengeTracker(["blink", "turn_left"]);
    t.onDetected("blink");
    const snapshot = t.stepsDone;
    t.onDetected("turn_left");
    expect(snapshot).toEqual(["blink"]);
  });
});
