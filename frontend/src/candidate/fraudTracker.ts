// Pure event classification for the anti-fraud listeners (see docs/API.md,
// "Anti-fraud" section). DOM wiring (addEventListener) lives in the runner
// component; this class only decides which events to emit and keeps the
// minimal state needed to do that (e.g. fullscreen transitions).

export type RawFraudType = "tab_hidden" | "window_blur" | "fullscreen_exit" | "paste" | "copy" | "contextmenu";
export type FraudEvent = { type: RawFraudType; ts: string; payload?: Record<string, unknown> };

function stamp(type: RawFraudType): FraudEvent {
  return { type, ts: new Date().toISOString() };
}

export class FraudTracker {
  private fullscreen = true;

  /** Call with the current fullscreen state on every fullscreenchange. */
  setFullscreen(active: boolean): FraudEvent | null {
    const wasFullscreen = this.fullscreen;
    this.fullscreen = active;
    if (wasFullscreen && !active) return stamp("fullscreen_exit");
    return null;
  }

  onVisibilityChange(hidden: boolean): FraudEvent | null {
    return hidden ? stamp("tab_hidden") : null;
  }

  onBlur(): FraudEvent {
    return stamp("window_blur");
  }

  onPaste(): FraudEvent {
    return stamp("paste");
  }

  onCopy(): FraudEvent {
    return stamp("copy");
  }

  onContextMenu(): FraudEvent {
    return stamp("contextmenu");
  }
}
