import { describe, expect, it, vi } from "vitest";
import { backoffDelayMs, withRetry } from "./retry";

describe("backoffDelayMs", () => {
  it("doubles the delay for each attempt", () => {
    expect(backoffDelayMs(0, 500)).toBe(500);
    expect(backoffDelayMs(1, 500)).toBe(1000);
    expect(backoffDelayMs(2, 500)).toBe(2000);
  });

  it("caps at maxMs", () => {
    expect(backoffDelayMs(10, 500, 4000)).toBe(4000);
  });

  it("uses the default base and cap when not given", () => {
    expect(backoffDelayMs(0)).toBe(500);
  });
});

describe("withRetry", () => {
  it("returns immediately on the first success, with no sleeping", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const attempt = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const result = await withRetry(attempt, { sleep });
    expect(result).toEqual({ ok: true, status: 200, attempts: 1 });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries after a failed attempt and succeeds on the second try", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const attempt = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    const result = await withRetry(attempt, { sleep, maxRetries: 3 });
    expect(result).toEqual({ ok: true, status: 200, attempts: 2 });
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("gives up after exhausting maxRetries and reports the last failure", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const attempt = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const result = await withRetry(attempt, { sleep, maxRetries: 2 });
    expect(result).toEqual({ ok: false, status: 503, attempts: 3 });
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("sleeps with increasing backoff delays between retries", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const attempt = vi.fn().mockResolvedValue({ ok: false });
    await withRetry(attempt, { sleep, maxRetries: 3, baseMs: 100 });
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([100, 200, 400]);
  });

  it("defaults to 3 retries (4 attempts total) when maxRetries is omitted", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const attempt = vi.fn().mockResolvedValue({ ok: false });
    const result = await withRetry(attempt, { sleep });
    expect(result.attempts).toBe(4);
  });
});
