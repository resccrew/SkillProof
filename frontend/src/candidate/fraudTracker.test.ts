import { describe, expect, it } from "vitest";
import { FraudTracker } from "./fraudTracker";

describe("FraudTracker fullscreen transitions", () => {
  it("emits fullscreen_exit when leaving fullscreen", () => {
    const tracker = new FraudTracker();
    expect(tracker.setFullscreen(false)).toMatchObject({ type: "fullscreen_exit" });
  });

  it("does not emit when re-entering fullscreen", () => {
    const tracker = new FraudTracker();
    tracker.setFullscreen(false);
    expect(tracker.setFullscreen(true)).toBeNull();
  });

  it("does not emit twice in a row for repeated false", () => {
    const tracker = new FraudTracker();
    tracker.setFullscreen(false);
    expect(tracker.setFullscreen(false)).toBeNull();
  });

  it("includes an ISO timestamp", () => {
    const tracker = new FraudTracker();
    const event = tracker.setFullscreen(false);
    expect(event?.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe("FraudTracker.onVisibilityChange", () => {
  it("emits tab_hidden when the tab becomes hidden", () => {
    const tracker = new FraudTracker();
    expect(tracker.onVisibilityChange(true)).toMatchObject({ type: "tab_hidden" });
  });

  it("emits nothing when the tab becomes visible again", () => {
    const tracker = new FraudTracker();
    expect(tracker.onVisibilityChange(false)).toBeNull();
  });
});

describe("FraudTracker direct event emitters", () => {
  it("onBlur emits window_blur", () => {
    expect(new FraudTracker().onBlur()).toMatchObject({ type: "window_blur" });
  });

  it("onPaste emits paste", () => {
    expect(new FraudTracker().onPaste()).toMatchObject({ type: "paste" });
  });

  it("onCopy emits copy", () => {
    expect(new FraudTracker().onCopy()).toMatchObject({ type: "copy" });
  });

  it("onContextMenu emits contextmenu", () => {
    expect(new FraudTracker().onContextMenu()).toMatchObject({ type: "contextmenu" });
  });
});
