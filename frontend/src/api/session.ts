// Typed wrappers for the Sprint 3 & 4 candidate session endpoints (docs/API.md).
// Candidate session calls carry an X-Session-Token header instead of the HR JWT.
import type { ChallengeStep } from "../candidate/liveness/challenge";
import { withRetry, type RetryOptions, type RetryResult } from "../candidate/retry";
import { API_URL, request, type ApiResult } from "./client";

export type SessionStatus = "in_progress" | "submitted" | "expired" | "interrupted";
export type RiskLevel = "low" | "medium" | "high";

export type SessionQuestionType = "single" | "multiple" | "open" | "video";
export type SessionVariant = { id: number; text: string };
export type SessionQuestion = {
  id: number;
  text: string;
  type: SessionQuestionType;
  points: number;
  time_limit_seconds: number | null;
  variants: SessionVariant[];
};
export type SessionSectionSummary = { id: number; title: string; kind: string; question_count: number };
export type SavedAnswer = { text?: string; variant_ids?: number[] } | null;
export type SessionCurrent = { section_id: number; question: SessionQuestion | null; time_left_seconds: number } | null;

export type SessionState = {
  id: number;
  status: SessionStatus;
  assessment_title: string;
  sections: SessionSectionSummary[];
  progress: { answered: number; total: number };
  current: SessionCurrent;
  saved_answer: SavedAnswer;
};

export type FraudEventType =
  | "tab_hidden"
  | "window_blur"
  | "fullscreen_exit"
  | "paste"
  | "copy"
  | "contextmenu"
  | "typing_burst"
  | "fast_typing"
  | "no_face"
  | "multiple_faces"
  | "liveness_failed";

export type FraudEventInput = { type: FraudEventType; ts: string; payload?: Record<string, unknown> };

export type VideoPresignResponse = {
  answer_id: number;
  upload_url: string;
  method: "PUT";
  headers: Record<string, string>;
  expires_in: number;
};

export type LivenessChallengeResponse = {
  challenge_id: string | number;
  steps: ChallengeStep[];
  expires_in: number;
};

export type LivenessScreenshotPresignResponse = {
  upload_url: string;
  method: "PUT";
  headers: Record<string, string>;
  key: string;
};

export type LivenessMetrics = {
  no_face_ratio: number;
  max_faces: number;
  blinks: number;
  head_turns: number;
};

export type LivenessKind = "start" | "video_section" | "challenge";

export type LivenessSubmitPayload = {
  kind: LivenessKind;
  passed: boolean;
  metrics: LivenessMetrics;
  challenge_id?: string | number;
  steps_done?: ChallengeStep[];
  screenshot_keys?: string[];
};

const SESSION_TOKEN_HEADER = "X-Session-Token";

/** Resolves a presigned upload URL that may be absolute (MinIO/S3) or relative (LocalStorage). */
export function resolveUploadUrl(uploadUrl: string, apiUrl = API_URL): string {
  if (/^https?:\/\//i.test(uploadUrl)) return uploadUrl;
  try {
    const origin = new URL(apiUrl).origin;
    return `${origin}${uploadUrl.startsWith("/") ? "" : "/"}${uploadUrl}`;
  } catch {
    return uploadUrl;
  }
}

/** PUTs a binary blob to a presigned URL with exponential backoff retries. */
export async function uploadBlobWithRetry(
  uploadUrl: string,
  blob: Blob,
  headers: Record<string, string> = {},
  opts: RetryOptions = {},
): Promise<RetryResult> {
  const url = resolveUploadUrl(uploadUrl);
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && blob.type) {
    reqHeaders.set("Content-Type", blob.type);
  }
  return withRetry(async () => {
    try {
      const resp = await fetch(url, { method: "PUT", headers: reqHeaders, body: blob });
      return { ok: resp.ok, status: resp.status };
    } catch {
      return { ok: false, status: 0 };
    }
  }, opts);
}

async function sessionFetch<T>(path: string, sessionToken: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  headers.set(SESSION_TOKEN_HEADER, sessionToken);
  let resp: Response;
  try {
    resp = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    return { ok: false, status: 0, error: { detail: "network" } };
  }
  const body = resp.status === 204 ? null : await resp.json().catch(() => null);
  if (!resp.ok) return { ok: false, status: resp.status, error: body ?? {} };
  return { ok: true, data: body as T };
}

export const sessionApi = {
  start: (inviteToken: string, payload: { name: string; email: string; consent: boolean }) =>
    request<{ session_token: string; session: SessionState }>(
      `/invite/${encodeURIComponent(inviteToken)}/start/`,
      { method: "POST", body: JSON.stringify(payload) },
    ),
  getState: (sessionToken: string) => sessionFetch<SessionState>("/session/", sessionToken),
  saveAnswer: (sessionToken: string, questionId: number, payload: { text?: string; variant_ids?: number[] }) =>
    sessionFetch<SessionState>(`/session/answers/${questionId}/`, sessionToken, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  advance: (sessionToken: string) => sessionFetch<SessionState>("/session/advance/", sessionToken, { method: "POST" }),
  heartbeat: (sessionToken: string) =>
    sessionFetch<{ time_left_seconds: number; status: SessionStatus }>("/session/heartbeat/", sessionToken, {
      method: "POST",
    }),
  submit: (sessionToken: string) =>
    sessionFetch<{ status: SessionStatus; closed_points: number; closed_max_points: number }>(
      "/session/submit/",
      sessionToken,
      { method: "POST" },
    ),
  sendEvents: (sessionToken: string, events: FraudEventInput[]) =>
    sessionFetch<unknown>("/session/events/", sessionToken, {
      method: "POST",
      body: JSON.stringify({ events }),
    }),
  /** Starts the server-side recording clock of the current video question (idempotent). */
  startVideo: (sessionToken: string, payload: { question_id: number }) =>
    sessionFetch<SessionState>("/session/videos/start/", sessionToken, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  presignVideo: (sessionToken: string, payload: { question_id: number; content_type: string; size: number }) =>
    sessionFetch<VideoPresignResponse>("/session/videos/presign/", sessionToken, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  confirmVideo: (sessionToken: string, answerId: number, payload: { duration_seconds: number }) =>
    sessionFetch<unknown>(`/session/videos/${answerId}/confirm/`, sessionToken, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  requestLivenessChallenge: (sessionToken: string) =>
    sessionFetch<LivenessChallengeResponse>("/session/liveness/challenge/", sessionToken, {
      method: "POST",
    }),
  presignLivenessScreenshot: (sessionToken: string, payload: { kind: "start" | "video" }) =>
    sessionFetch<LivenessScreenshotPresignResponse>("/session/liveness/screenshot/presign/", sessionToken, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitLiveness: (sessionToken: string, payload: LivenessSubmitPayload) =>
    sessionFetch<unknown>("/session/liveness/", sessionToken, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};
