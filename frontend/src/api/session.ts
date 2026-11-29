// Typed wrappers for the Sprint 3 candidate session endpoints (docs/API.md,
// "Sprint 3 contract"). Candidate session calls carry an X-Session-Token
// header instead of the HR JWT used by the rest of api/.
import { API_URL, request, type ApiResult } from "./client";

export type SessionStatus = "in_progress" | "submitted" | "expired" | "interrupted";
export type RiskLevel = "low" | "medium" | "high";

export type SessionQuestionType = "single" | "multiple" | "open";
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
  | "fast_typing";

export type FraudEventInput = { type: FraudEventType; ts: string; payload?: Record<string, unknown> };

const SESSION_TOKEN_HEADER = "X-Session-Token";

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
};
