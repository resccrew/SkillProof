// Client-side mirror of the "Validation" section of docs/API.md.
// Returns i18n keys so pages can render messages in the active language.
import type { MessageKey } from "../i18n/pl";
import type { GradeThresholds, QuestionType, RubricItem } from "./assessments";

export type Errors = Record<string, MessageKey>;

export function validateBasics(input: {
  title: string;
  time_limit_minutes: number;
  grade_thresholds: GradeThresholds;
}): Errors {
  const errors: Errors = {};
  if (!input.title.trim()) errors.title = "val.required";
  if (!(input.time_limit_minutes > 0)) errors.time_limit_minutes = "val.positive";
  const { junior, middle, senior } = input.grade_thresholds;
  const inRange = [junior, middle, senior].every((v) => Number.isFinite(v) && v >= 0 && v <= 100);
  if (!inRange) errors.grade_thresholds = "val.percent";
  else if (!(junior <= middle && middle <= senior)) errors.grade_thresholds = "val.thresholdOrder";
  return errors;
}

export function validateQuestion(input: {
  text: string;
  type: QuestionType;
  points: number;
  time_limit_seconds: number | null;
  variants: { text: string; is_correct: boolean }[];
  rubric: RubricItem[];
}): Errors {
  const errors: Errors = {};
  if (!input.text.trim()) errors.text = "val.required";
  if (!(input.points > 0)) errors.points = "val.positive";
  if (input.time_limit_seconds !== null && !(input.time_limit_seconds > 0)) errors.time_limit_seconds = "val.positive";
  // Video questions have neither variants nor a rubric (contract amendment).
  if (input.type === "video") return errors;
  if (input.type === "open") {
    if (input.rubric.some((r) => !r.criterion.trim() || !(r.max_points > 0))) errors.rubric = "val.rubric";
    return errors;
  }
  if (input.variants.length < 2) errors.variants = "val.minVariants";
  else if (input.variants.some((v) => !v.text.trim())) errors.variants = "val.variantText";
  else {
    const correct = input.variants.filter((v) => v.is_correct).length;
    if (input.type === "single" && correct !== 1) errors.variants = "val.singleCorrect";
    if (input.type === "multiple" && correct < 1) errors.variants = "val.minCorrect";
  }
  return errors;
}

/** Contract amendment: invitation expires_in_days, default 7, max 30 (min 1). */
export function validateExpiresInDays(value: number): Errors {
  return Number.isFinite(value) && value >= 1 && value <= 30 ? {} : { expires_in_days: "val.expiresInDays" };
}

/** Published assessment needs >=1 section with >=1 question. */
export function canPublish(questionCounts: number[]): boolean {
  return questionCounts.some((n) => n > 0);
}
