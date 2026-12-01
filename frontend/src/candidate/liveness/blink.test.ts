import { describe, expect, it } from "vitest";
import { BlinkDetector, isEyesClosed } from "./blink";

describe("isEyesClosed", () => {
  it("is true when both eyes score above the threshold", () => {
    expect(isEyesClosed({ eyeBlinkLeft: 0.8, eyeBlinkRight: 0.75 })).toBe(true);
  });

  it("is false when only one eye is closed", () => {
    expect(isEyesClosed({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.1 })).toBe(false);
  });

  it("is false when both eyes are open", () => {
    expect(isEyesClosed({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.1 })).toBe(false);
  });

  it("respects a custom threshold", () => {
    expect(isEyesClosed({ eyeBlinkLeft: 0.3, eyeBlinkRight: 0.35 }, 0.25)).toBe(true);
  });
});

describe("BlinkDetector", () => {
  it("does not count a single open frame", () => {
    const d = new BlinkDetector();
    expect(d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 })).toBe(false);
    expect(d.count).toBe(0);
  });

  it("counts one blink for a full close->open cycle", () => {
    const d = new BlinkDetector();
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    const closed = d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 });
    expect(closed).toBe(true);
    expect(d.count).toBe(1);
  });

  it("does not double count while eyes stay closed across frames", () => {
    const d = new BlinkDetector();
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    d.update({ eyeBlinkLeft: 0.85, eyeBlinkRight: 0.88 });
    d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 });
    expect(d.count).toBe(1);
  });

  it("counts multiple separate blinks", () => {
    const d = new BlinkDetector();
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 });
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 });
    expect(d.count).toBe(2);
  });

  it("ignores a one-eye wink (asymmetric close)", () => {
    const d = new BlinkDetector();
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.05 });
    d.update({ eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 });
    expect(d.count).toBe(0);
  });

  it("requires scores to drop below the open threshold, not just under close", () => {
    const d = new BlinkDetector();
    d.update({ eyeBlinkLeft: 0.9, eyeBlinkRight: 0.9 });
    expect(d.update({ eyeBlinkLeft: 0.3, eyeBlinkRight: 0.3 })).toBe(false);
    expect(d.count).toBe(0);
  });
});
