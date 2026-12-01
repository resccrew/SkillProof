// Typed wrappers for HR session detail, assessment sessions list, and signed
// video URL endpoints (docs/API.md Sprint 3 & 4 contracts, JWT auth).
import { request } from "./client";
import type { LivenessKind, LivenessMetrics, RiskLevel, SessionStatus } from "./session";

export type HrSessionSummary = {
  id: number;
  candidate: { name: string; email: string };
  status: SessionStatus;
  started_at: string;
  submitted_at: string | null;
  closed_points: number;
  closed_max_points: number;
  risk_level: RiskLevel;
  risk_score: number;
};

export type HrAnswerVideoMeta = {
  duration_seconds: number;
  size: number;
};

export type HrSessionAnswer = {
  id?: number;
  answer_id?: number;
  question_id: number;
  question_text: string;
  type: "single" | "multiple" | "open" | "video" | string;
  text: string;
  variant_ids: number[];
  variant_texts?: string[];
  points_awarded: number | null;
  max_points: number;
  video?: HrAnswerVideoMeta | null;
};

export type HrFraudEvent = {
  type: string;
  ts: string;
  payload: Record<string, unknown>;
  weight: number;
};

export type HrLivenessCheck = {
  id: number;
  kind: LivenessKind | string;
  passed: boolean;
  metrics: Partial<LivenessMetrics>;
  challenge_steps?: string[];
  screenshot_urls: string[];
  created_at: string;
};

export type HrSessionDetail = HrSessionSummary & {
  answers: HrSessionAnswer[];
  events: HrFraudEvent[];
  liveness?: HrLivenessCheck[];
};

export type AnswerVideoUrlResponse = {
  url: string;
  expires_in: number;
};

export const hrSessionsApi = {
  listForAssessment: (assessmentId: number) =>
    request<HrSessionSummary[]>(`/assessments/${assessmentId}/sessions/`),
  getDetail: (sessionId: number) => request<HrSessionDetail>(`/sessions/${sessionId}/`),
  getAnswerVideoUrl: (answerId: number) => request<AnswerVideoUrlResponse>(`/answers/${answerId}/video-url/`),
};
