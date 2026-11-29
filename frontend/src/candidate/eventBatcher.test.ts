import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attachUnloadFlush, EventBatcher, scheduleFlush } from "./eventBatcher";

function ev(type: string): { type: string; ts: string } {
  return { type, ts: new Date().toISOString() };
}

describe("EventBatcher", () => {
  it("starts empty", () => {
    const batcher = new EventBatcher();
    expect(batcher.isEmpty()).toBe(true);
    expect(batcher.size).toBe(0);
  });

  it("queues pushed events", () => {
    const batcher = new EventBatcher();
    batcher.push(ev("paste"));
    batcher.push(ev("copy"));
    expect(batcher.size).toBe(2);
    expect(batcher.isEmpty()).toBe(false);
  });

  it("takeBatch returns events in push order and clears the queue", () => {
    const batcher = new EventBatcher();
    batcher.push(ev("tab_hidden"));
    batcher.push(ev("window_blur"));
    const batch = batcher.takeBatch();
    expect(batch.map((e) => e.type)).toEqual(["tab_hidden", "window_blur"]);
    expect(batcher.isEmpty()).toBe(true);
  });

  it("caps a batch at maxPerFlush and keeps the remainder queued", () => {
    const batcher = new EventBatcher(2);
    batcher.push(ev("a"));
    batcher.push(ev("b"));
    batcher.push(ev("c"));
    const first = batcher.takeBatch();
    expect(first).toHaveLength(2);
    expect(batcher.size).toBe(1);
    const second = batcher.takeBatch();
    expect(second).toHaveLength(1);
    expect(batcher.isEmpty()).toBe(true);
  });

  it("returns an empty array when nothing is queued", () => {
    const batcher = new EventBatcher();
    expect(batcher.takeBatch()).toEqual([]);
  });
});

describe("scheduleFlush", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("calls flush on every interval tick", () => {
    const flush = vi.fn();
    scheduleFlush(flush, 5000);
    vi.advanceTimersByTime(15000);
    expect(flush).toHaveBeenCalledTimes(3);
  });

  it("stops calling flush once the returned stop function runs", () => {
    const flush = vi.fn();
    const stop = scheduleFlush(flush, 5000);
    vi.advanceTimersByTime(5000);
    stop();
    vi.advanceTimersByTime(20000);
    expect(flush).toHaveBeenCalledTimes(1);
  });
});

describe("attachUnloadFlush", () => {
  it("flushes once on beforeunload", () => {
    const flush = vi.fn();
    attachUnloadFlush(flush);
    window.dispatchEvent(new Event("beforeunload"));
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("flushes on pagehide too", () => {
    const flush = vi.fn();
    attachUnloadFlush(flush);
    window.dispatchEvent(new Event("pagehide"));
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it("stops listening after cleanup", () => {
    const flush = vi.fn();
    const cleanup = attachUnloadFlush(flush);
    cleanup();
    window.dispatchEvent(new Event("beforeunload"));
    expect(flush).not.toHaveBeenCalled();
  });
});
