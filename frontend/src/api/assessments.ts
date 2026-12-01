// Typed wrappers for the Sprint 2 endpoints (see docs/API.md).
import { request, type ApiResult } from "./client";
import type { RiskLevel, SessionStatus } from "./session";

export type Paginated<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type AssessmentStatus = "draft" | "published";
export type GradeThresholds = { junior: number; middle: number; senior: number };

/** Contract amendment: default grade thresholds for a new assessment. */
export const DEFAULT_GRADE_THRESHOLDS: GradeThresholds = { junior: 50, middle: 70, senior: 85 };

export type Assessment = {
  id: number;
  title: string;
  description: string;
  time_limit_minutes: number;
  grade_thresholds: GradeThresholds;
  status: AssessmentStatus;
  created_at: string;
  updated_at: string;
  sections_count: number;
};

export type SectionKind = "text" | "video";
export type Section = {
  id: number;
  title: string;
  kind: SectionKind;
  order: number;
  time_limit_minutes: number | null;
};

export type AssessmentDetail = Assessment & { sections: Section[] };

export type QuestionType = "single" | "multiple" | "open" | "video";
export type Variant = { id?: number; text: string; is_correct: boolean };
export type RubricItem = { criterion: string; max_points: number };
export type Question = {
  id: number;
  text: string;
  type: QuestionType;
  points: number;
  order: number;
  /** Contract amendment: optional per-question timer, null = no limit. */
  time_limit_seconds: number | null;
  rubric: RubricItem[];
  variants: Variant[];
};

/** Video questions carry neither variants nor a rubric. */
export function isVideoQuestion(type: QuestionType): boolean {
  return type === "video";
}

export type InvitationStatus = "invited" | "started" | "submitted" | "expired" | "interrupted";
export type Candidate = { email: string; name: string };
export type Invitation = {
  id: number;
  candidate: Candidate;
  token: string;
  url: string;
  status: InvitationStatus;
  expires_at: string;
  assessment_id?: number;
  assessment_title?: string;
  /** Contract amendment: whether the invite e-mail was actually sent. */
  email_sent?: boolean;
  /** Sprint 3/4: candidate session progress/risk/id, null when no session was started yet. */
  session_id?: number | null;
  session_status?: SessionStatus | null;
  risk_level?: RiskLevel | null;
};

export type PublicInvite = { assessment_title: string; time_limit_minutes: number; status: InvitationStatus };

/** Contract amendment: expires_in_days on invitation create, default 7, max 30. */
export const DEFAULT_EXPIRES_IN_DAYS = 7;
export const MAX_EXPIRES_IN_DAYS = 30;

export type AssessmentWrite = Partial<
  Pick<Assessment, "title" | "description" | "time_limit_minutes" | "grade_thresholds" | "status">
>;
export type SectionWrite = Partial<Omit<Section, "id">>;
export type QuestionWrite = Partial<Omit<Question, "id" | "variants">> & {
  variants?: { text: string; is_correct: boolean }[];
};

const json = (method: string, payload: unknown): RequestInit => ({ method, body: JSON.stringify(payload) });
const del = (path: string) => request<null>(path, { method: "DELETE" });

function query(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export const assessmentsApi = {
  list: (params: { search?: string; page?: number } = {}) =>
    request<Paginated<Assessment>>(`/assessments/${query(params)}`),
  get: (id: number) => request<AssessmentDetail>(`/assessments/${id}/`),
  create: (payload: AssessmentWrite) => request<Assessment>("/assessments/", json("POST", payload)),
  update: (id: number, payload: AssessmentWrite) =>
    request<Assessment>(`/assessments/${id}/`, json("PATCH", payload)),
  remove: (id: number) => del(`/assessments/${id}/`),
  duplicate: (id: number) => request<Assessment>(`/assessments/${id}/duplicate/`, { method: "POST" }),

  listSections: (assessmentId: number) => request<Section[] | Paginated<Section>>(`/assessments/${assessmentId}/sections/`),
  createSection: (assessmentId: number, payload: SectionWrite) =>
    request<Section>(`/assessments/${assessmentId}/sections/`, json("POST", payload)),
  updateSection: (id: number, payload: SectionWrite) => request<Section>(`/sections/${id}/`, json("PATCH", payload)),
  removeSection: (id: number) => del(`/sections/${id}/`),
  /** Contract amendment: order sections by list position. */
  reorderSections: (assessmentId: number, ids: number[]) =>
    request<unknown>(`/assessments/${assessmentId}/sections/reorder/`, json("POST", { ids })),

  listQuestions: (sectionId: number) => request<Question[] | Paginated<Question>>(`/sections/${sectionId}/questions/`),
  createQuestion: (sectionId: number, payload: QuestionWrite) =>
    request<Question>(`/sections/${sectionId}/questions/`, json("POST", payload)),
  updateQuestion: (id: number, payload: QuestionWrite) =>
    request<Question>(`/questions/${id}/`, json("PATCH", payload)),
  removeQuestion: (id: number) => del(`/questions/${id}/`),
  /** Contract amendment: order questions within a section by list position. */
  reorderQuestions: (sectionId: number, ids: number[]) =>
    request<unknown>(`/sections/${sectionId}/questions/reorder/`, json("POST", { ids })),
};

export const invitationsApi = {
  listForAssessment: (assessmentId: number) =>
    request<Invitation[] | Paginated<Invitation>>(`/assessments/${assessmentId}/invitations/`),
  create: (assessmentId: number, payload: { email: string; name?: string; expires_in_days?: number }) =>
    request<Invitation>(`/assessments/${assessmentId}/invitations/`, json("POST", payload)),
  list: (params: { status?: InvitationStatus | ""; page?: number } = {}) =>
    request<Paginated<Invitation>>(`/invitations/${query(params)}`),
  publicGet: (token: string) => request<PublicInvite>(`/invite/${encodeURIComponent(token)}/`),
  /** Contract amendment: re-send the invitation e-mail. */
  resend: (id: number) => request<Invitation>(`/invitations/${id}/resend/`, { method: "POST" }),
};

/** Nested list endpoints may or may not be paginated; accept both shapes. */
export function unwrap<T>(data: T[] | Paginated<T>): T[] {
  return Array.isArray(data) ? data : data.results;
}

/** Flattens a DRF error body into field -> message for forms. */
export function fieldErrors(result: ApiResult<unknown>): Record<string, string> {
  if (result.ok) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(result.error)) {
    out[k] = Array.isArray(v) ? v.map(String).join(" ") : typeof v === "object" && v ? JSON.stringify(v) : String(v);
  }
  return out;
}
