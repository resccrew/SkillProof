import { describe, expect, it } from "vitest";
import { TypingTracker } from "./typingTracker";

describe("TypingTracker.onKeydown (fast_typing)", () => {
  it("stays quiet under the 20-key window", () => {
    const tracker = new TypingTracker();
    let signal = null;
    for (let i = 0; i < 19; i++) signal = tracker.onKeydown(i * 10);
    expect(signal).toBeNull();
  });

  it("fires fast_typing once the mean interval drops below 40ms over 20 keys", () => {
    const tracker = new TypingTracker();
    let signal = null;
    for (let i = 0; i < 20; i++) signal = tracker.onKeydown(i * 10); // 10ms apart
    expect(signal).toEqual({ type: "fast_typing", payload: { mean_interval_ms: 10, keys: 20 } });
  });

  it("does not fire when typing is slower than the threshold", () => {
    const tracker = new TypingTracker();
    let signal = null;
    for (let i = 0; i < 20; i++) signal = tracker.onKeydown(i * 200); // 200ms apart
    expect(signal).toBeNull();
  });

  it("only fires once per question even if fast typing continues", () => {
    const tracker = new TypingTracker();
    for (let i = 0; i < 20; i++) tracker.onKeydown(i * 10);
    const again = tracker.onKeydown(20 * 10);
    expect(again).toBeNull();
  });

  it("can fire again after reset", () => {
    const tracker = new TypingTracker();
    for (let i = 0; i < 20; i++) tracker.onKeydown(i * 10);
    tracker.reset();
    let signal = null;
    for (let i = 0; i < 20; i++) signal = tracker.onKeydown(i * 5);
    expect(signal?.type).toBe("fast_typing");
  });
});

describe("TypingTracker.onTextChange (typing_burst)", () => {
  it("fires when text grows a lot with no key presses recorded", () => {
    const tracker = new TypingTracker();
    const signal = tracker.onTextChange("x".repeat(40));
    expect(signal).toEqual({ type: "typing_burst", payload: { grew: 40 } });
  });

  it("does not fire when the growth came from real keystrokes", () => {
    const tracker = new TypingTracker();
    for (let i = 0; i < 35; i++) tracker.onKeydown(i * 100);
    const signal = tracker.onTextChange("x".repeat(35));
    expect(signal).toBeNull();
  });

  it("does not fire for small text growth", () => {
    const tracker = new TypingTracker();
    const signal = tracker.onTextChange("short");
    expect(signal).toBeNull();
  });

  it("tracks length deltas across multiple changes", () => {
    const tracker = new TypingTracker();
    tracker.onTextChange("hello");
    const signal = tracker.onTextChange("hello" + "y".repeat(31));
    expect(signal).toEqual({ type: "typing_burst", payload: { grew: 31 } });
  });

  it("resets the key counter after each text check", () => {
    const tracker = new TypingTracker();
    tracker.onKeydown(0);
    tracker.onTextChange("a");
    const signal = tracker.onTextChange("a" + "b".repeat(30));
    expect(signal).toEqual({ type: "typing_burst", payload: { grew: 30 } });
  });

  it("reset(initialLength) seeds the baseline for the next question", () => {
    const tracker = new TypingTracker();
    tracker.reset(10);
    const signal = tracker.onTextChange("y".repeat(15));
    expect(signal).toBeNull();
  });
});
