import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { debounce } from "./debounce";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("debounce", () => {
  it("does not call fn before the delay elapses", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.call("a");
    vi.advanceTimersByTime(700);
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls fn once the delay elapses", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.call("a");
    vi.advanceTimersByTime(800);
    expect(fn).toHaveBeenCalledWith("a");
  });

  it("collapses rapid calls into a single trailing call", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.call("a");
    vi.advanceTimersByTime(400);
    d.call("b");
    vi.advanceTimersByTime(800);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("b");
  });

  it("flush runs the pending call immediately", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.call("a");
    d.flush();
    expect(fn).toHaveBeenCalledWith("a");
  });

  it("flush is a no-op when nothing is pending", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.flush();
    expect(fn).not.toHaveBeenCalled();
  });

  it("cancel drops the pending call", () => {
    const fn = vi.fn();
    const d = debounce(fn, 800);
    d.call("a");
    d.cancel();
    vi.advanceTimersByTime(800);
    expect(fn).not.toHaveBeenCalled();
  });
});
