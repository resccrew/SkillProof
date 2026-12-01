import { describe, expect, it } from "vitest";
import { isMouthOpen, MouthOpenDetector } from "./mouth";

describe("isMouthOpen", () => {
  it("is true above the threshold", () => {
    expect(isMouthOpen({ jawOpen: 0.6 })).toBe(true);
  });

  it("is false below the threshold", () => {
    expect(isMouthOpen({ jawOpen: 0.1 })).toBe(false);
  });

  it("respects a custom threshold", () => {
    expect(isMouthOpen({ jawOpen: 0.25 }, 0.2)).toBe(true);
  });
});

describe("MouthOpenDetector", () => {
  it("does not count a single open frame", () => {
    const d = new MouthOpenDetector();
    expect(d.update({ jawOpen: 0.6 })).toBe(false);
    expect(d.count).toBe(0);
  });

  it("counts one open->close cycle", () => {
    const d = new MouthOpenDetector();
    d.update({ jawOpen: 0.6 });
    const closed = d.update({ jawOpen: 0.05 });
    expect(closed).toBe(true);
    expect(d.count).toBe(1);
  });

  it("does not double count while mouth stays open", () => {
    const d = new MouthOpenDetector();
    d.update({ jawOpen: 0.6 });
    d.update({ jawOpen: 0.55 });
    d.update({ jawOpen: 0.05 });
    expect(d.count).toBe(1);
  });

  it("counts repeated gestures", () => {
    const d = new MouthOpenDetector();
    d.update({ jawOpen: 0.6 });
    d.update({ jawOpen: 0.05 });
    d.update({ jawOpen: 0.6 });
    d.update({ jawOpen: 0.05 });
    expect(d.count).toBe(2);
  });

  it("ignores values between the close and open thresholds", () => {
    const d = new MouthOpenDetector();
    d.update({ jawOpen: 0.6 });
    expect(d.update({ jawOpen: 0.25 })).toBe(false);
    expect(d.count).toBe(0);
  });
});
