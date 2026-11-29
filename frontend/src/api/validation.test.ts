import { describe, expect, it } from "vitest";
import { canPublish, validateBasics, validateExpiresInDays, validateQuestion } from "./validation";

describe("validateBasics", () => {
  const base = {
    title: "Test",
    time_limit_minutes: 30,
    grade_thresholds: { junior: 50, middle: 70, senior: 85 },
  };

  it("accepts a valid set of basics", () => {
    expect(validateBasics(base)).toEqual({});
  });

  it("requires a non-blank title", () => {
    expect(validateBasics({ ...base, title: "   " })).toEqual({ title: "val.required" });
  });

  it("requires a positive time limit", () => {
    expect(validateBasics({ ...base, time_limit_minutes: 0 })).toEqual({ time_limit_minutes: "val.positive" });
  });

  it("rejects thresholds outside 0-100", () => {
    expect(validateBasics({ ...base, grade_thresholds: { junior: -1, middle: 70, senior: 85 } })).toEqual({
      grade_thresholds: "val.percent",
    });
  });

  it("rejects thresholds that are not ascending", () => {
    expect(validateBasics({ ...base, grade_thresholds: { junior: 80, middle: 70, senior: 85 } })).toEqual({
      grade_thresholds: "val.thresholdOrder",
    });
  });
});

describe("validateQuestion", () => {
  const closedBase = {
    text: "2+2?",
    type: "single" as const,
    points: 1,
    time_limit_seconds: null,
    rubric: [],
    variants: [
      { text: "3", is_correct: false },
      { text: "4", is_correct: true },
    ],
  };

  it("accepts a valid single-choice question", () => {
    expect(validateQuestion(closedBase)).toEqual({});
  });

  it("requires exactly one correct variant for single choice", () => {
    const twoCorrect = { ...closedBase, variants: [{ text: "a", is_correct: true }, { text: "b", is_correct: true }] };
    expect(validateQuestion(twoCorrect)).toEqual({ variants: "val.singleCorrect" });
  });

  it("requires at least one correct variant for multiple choice", () => {
    const noneCorrect = {
      ...closedBase,
      type: "multiple" as const,
      variants: [{ text: "a", is_correct: false }, { text: "b", is_correct: false }],
    };
    expect(validateQuestion(noneCorrect)).toEqual({ variants: "val.minCorrect" });
  });

  it("requires at least 2 variants for a closed question", () => {
    const oneVariant = { ...closedBase, variants: [{ text: "only", is_correct: true }] };
    expect(validateQuestion(oneVariant)).toEqual({ variants: "val.minVariants" });
  });

  it("validates the rubric for an open question and ignores variants", () => {
    const open = {
      text: "Explain X",
      type: "open" as const,
      points: 5,
      time_limit_seconds: null,
      rubric: [{ criterion: "", max_points: 0 }],
      variants: [],
    };
    expect(validateQuestion(open)).toEqual({ rubric: "val.rubric" });
  });

  it("accepts a video question with no variants and no rubric (contract amendment)", () => {
    const video = {
      text: "Record yourself",
      type: "video" as const,
      points: 3,
      time_limit_seconds: 60,
      rubric: [],
      variants: [],
    };
    expect(validateQuestion(video)).toEqual({});
  });

  it("still validates text/points for a video question", () => {
    const video = {
      text: "",
      type: "video" as const,
      points: 0,
      time_limit_seconds: null,
      rubric: [],
      variants: [],
    };
    expect(validateQuestion(video)).toEqual({ text: "val.required", points: "val.positive" });
  });

  it("rejects a non-positive per-question time limit when set", () => {
    const withBadTimer = { ...closedBase, time_limit_seconds: 0 };
    expect(validateQuestion(withBadTimer)).toEqual({ time_limit_seconds: "val.positive" });
  });

  it("allows a null per-question time limit (no timer)", () => {
    expect(validateQuestion({ ...closedBase, time_limit_seconds: null })).toEqual({});
  });
});

describe("canPublish", () => {
  it("is false when every section has zero questions", () => {
    expect(canPublish([0, 0, 0])).toBe(false);
  });

  it("is false for an empty assessment", () => {
    expect(canPublish([])).toBe(false);
  });

  it("is true when at least one section has a question", () => {
    expect(canPublish([0, 2, 0])).toBe(true);
  });
});

describe("validateExpiresInDays", () => {
  it("accepts the default of 7 days", () => {
    expect(validateExpiresInDays(7)).toEqual({});
  });

  it("accepts the boundaries 1 and 30", () => {
    expect(validateExpiresInDays(1)).toEqual({});
    expect(validateExpiresInDays(30)).toEqual({});
  });

  it("rejects 0 and values above 30", () => {
    expect(validateExpiresInDays(0)).toEqual({ expires_in_days: "val.expiresInDays" });
    expect(validateExpiresInDays(31)).toEqual({ expires_in_days: "val.expiresInDays" });
  });

  it("rejects NaN", () => {
    expect(validateExpiresInDays(Number.NaN)).toEqual({ expires_in_days: "val.expiresInDays" });
  });
});
