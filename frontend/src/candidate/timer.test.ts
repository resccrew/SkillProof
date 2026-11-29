import { describe, expect, it } from "vitest";
import { deadlineFrom, formatClock, progressPercent, secondsUntil } from "./timer";

describe("formatClock", () => {
  it("pads seconds under 10", () => {
    expect(formatClock(65)).toBe("1:05");
  });

  it("formats whole minutes", () => {
    expect(formatClock(120)).toBe("2:00");
  });

  it("clamps negative values to 0:00", () => {
    expect(formatClock(-5)).toBe("0:00");
  });

  it("floors fractional seconds", () => {
    expect(formatClock(59.9)).toBe("0:59");
  });
});

describe("deadlineFrom / secondsUntil", () => {
  it("computes a future deadline from seconds left", () => {
    expect(deadlineFrom(30, 1000)).toBe(31000);
  });

  it("clamps a negative time_left to now", () => {
    expect(deadlineFrom(-10, 1000)).toBe(1000);
  });

  it("reports remaining seconds before the deadline", () => {
    expect(secondsUntil(31000, 1000)).toBe(30);
  });

  it("never reports negative remaining seconds", () => {
    expect(secondsUntil(1000, 5000)).toBe(0);
  });

  it("round-trips through deadlineFrom", () => {
    const deadline = deadlineFrom(45, 2000);
    expect(secondsUntil(deadline, 2000)).toBe(45);
  });
});

describe("progressPercent", () => {
  it("returns 0 when there are no questions", () => {
    expect(progressPercent(0, 0)).toBe(0);
  });

  it("computes a rounded percentage", () => {
    expect(progressPercent(1, 3)).toBe(33);
  });

  it("clamps above 100", () => {
    expect(progressPercent(5, 3)).toBe(100);
  });

  it("clamps below 0", () => {
    expect(progressPercent(-2, 3)).toBe(0);
  });
});
