import { describe, expect, it } from "vitest";
import { DEFAULT_EXPIRES_IN_DAYS, DEFAULT_GRADE_THRESHOLDS, MAX_EXPIRES_IN_DAYS, isVideoQuestion, unwrap } from "./assessments";

describe("DEFAULT_GRADE_THRESHOLDS", () => {
  it("matches the contract amendment defaults (junior 50 / middle 70 / senior 85)", () => {
    expect(DEFAULT_GRADE_THRESHOLDS).toEqual({ junior: 50, middle: 70, senior: 85 });
  });
});

describe("invitation expiry defaults", () => {
  it("defaults to 7 days with a 30-day maximum", () => {
    expect(DEFAULT_EXPIRES_IN_DAYS).toBe(7);
    expect(MAX_EXPIRES_IN_DAYS).toBe(30);
  });
});

describe("isVideoQuestion", () => {
  it("is true only for the video question type", () => {
    expect(isVideoQuestion("video")).toBe(true);
    expect(isVideoQuestion("single")).toBe(false);
    expect(isVideoQuestion("multiple")).toBe(false);
    expect(isVideoQuestion("open")).toBe(false);
  });
});

describe("unwrap", () => {
  it("returns a plain array unchanged", () => {
    expect(unwrap([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("extracts results from a paginated response", () => {
    expect(unwrap({ count: 2, next: null, previous: null, results: [1, 2] })).toEqual([1, 2]);
  });
});
