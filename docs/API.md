# API contract (Sprint 2) — source of truth for backend and frontend

Base: `/api`. Auth: `Authorization: Bearer <access>` for HR endpoints. Errors: `{"detail": "..."}` or field map, 400/401/403/404.
Pagination: DRF PageNumber `{count,next,previous,results}`, `?page=`, `?search=`.

## Auth (done in Sprint 1)
POST /api/auth/register/, /login/, /refresh/ ; GET /api/auth/me/

`GET /api/auth/me/` → `{id, email, first_name, last_name, company, role, organization: {id, name}}`.
Registration creates an `Organization` (name = `company`, falls back to the e-mail domain) and
assigns it to the new user — see "Organization scoping" below.

## Assessments (organization-scoped, see below; other organizations get 404)
- GET/POST `/api/assessments/` — fields: id, title, description, time_limit_minutes, grade_thresholds {junior,middle,senior} (min score %, default `{50,70,85}`), status (draft|published), created_at, updated_at, sections_count. `?search=` by title.
- GET/PATCH/DELETE `/api/assessments/{id}/` — detail includes nested `sections[]`.
- POST `/api/assessments/{id}/duplicate/` -> 201 new assessment (title + " (kopia)"), deep copy.
- Sections: GET/POST `/api/assessments/{id}/sections/`; PATCH/DELETE `/api/sections/{id}/`. Fields: id, title, kind (text|video), order, time_limit_minutes.
  - `POST /api/assessments/{id}/sections/reorder/` — body `{"ids": [3, 1, 2]}`, sets `order` by position; `ids` must match the assessment's existing section ids exactly (400 otherwise). Returns the reordered section list.
- Questions: GET/POST `/api/sections/{id}/questions/`; PATCH/DELETE `/api/questions/{id}/`. Fields: id, text, type (single|multiple|open|video), points, order, rubric (open only: [{criterion, max_points}]), variants[] (closed only), time_limit_seconds (int|null, per-question timer).
  - `video` questions carry no `variants`/`rubric` (400 if provided).
  - `POST /api/sections/{id}/questions/reorder/` — same shape as section reorder, scoped to one section.
  - Deleting the last question of a `published` assessment sets its status back to `draft`.
- Variants: nested in question write as `variants: [{text, is_correct}]` (replace-all on PATCH).

## Invitations
- GET/POST `/api/assessments/{id}/invitations/` — POST `{email, name?, expires_in_days?}` -> `{id, candidate:{email,name}, token, url, status (invited|started|submitted|expired|interrupted), expires_at, email_sent}`.
  - `expires_in_days` (int, default 7, max 30) sets `expires_at = now + N days`.
  - Creating an invitation sends an e-mail with the link to the candidate (backend from `EMAIL_BACKEND` env var; console backend in dev, see "E-mail" below). `email_sent` reports whether delivery succeeded.
- `POST /api/invitations/{id}/resend/` — re-sends the invitation e-mail, returns the invitation with a fresh `email_sent`.
- GET `/api/invitations/` — all of the organization's invitations with candidate + assessment title + status, `?status=`.
- GET `/api/invite/{token}/` — public, no auth: {assessment_title, time_limit_minutes, status}; 404 for unknown/expired. The token is single-use: once a session API (Sprint 3) moves status away from `invited`, this endpoint keeps reporting the current state (e.g. `interrupted`) but nothing can restart the token from here.

## Validation
Closed questions need >=2 variants and >=1 correct (single: exactly 1). Points > 0. Published assessment needs >=1 section with >=1 question.

## Organization scoping (Sprint 1-2 debt, implemented)
Every HR `User` belongs to exactly one `Organization`, created at registration. `Assessment`,
`Invitation` and `Candidate` are all scoped by organization: HR members of the same organization
see and can edit each other's assessments/invitations/candidates; every other organization's
objects are invisible (404, not 403) — the same convention used for the old owner-only scoping.
`Candidate` uniqueness is `(organization, email)`, so two HR users in the same org inviting the
same e-mail address re-use one `Candidate` row.

## E-mail
`EMAIL_BACKEND` (env var) selects the Django e-mail backend — defaults to the console backend in
dev. Other relevant env vars: `DEFAULT_FROM_EMAIL`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`,
`EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`. Invitation creation and resend both send through
`assessments.emails.send_invitation_email`, which never raises (delivery failure just reports
`email_sent: false`).

## Example: creating and resending an invitation

```
POST /api/assessments/12/invitations/
{"email": "kandydat@example.com", "name": "Jan Kowalski", "expires_in_days": 10}
```
```
201
{
  "id": 7,
  "candidate": {"email": "kandydat@example.com", "name": "Jan Kowalski"},
  "token": "…",
  "url": "http://localhost:5173/t/…",
  "status": "invited",
  "expires_at": "2026-12-09T12:00:00Z",
  "assessment_id": 12,
  "assessment_title": "Python Dev",
  "created_at": "2026-11-29T12:00:00Z",
  "email_sent": true
}
```
```
POST /api/invitations/7/resend/
```
```
200
{ "...": "same shape as above", "email_sent": true }
```

# Sprint 3 contract (cards 16-22)

## Candidate session (public, no HR auth). Header `X-Session-Token: <session_token>` on every /api/session/* call.
- `POST /api/invite/{token}/start/` body `{name, email, consent: true}` (consent required, else 400). Allowed only while invitation status is `invited` and not expired; otherwise 409/404. Creates `CandidateSession`, sets invitation `started`. Returns `{session_token, session: <state>}`.
- `GET /api/session/` -> state: `{id, status (in_progress|submitted|expired|interrupted), assessment_title, sections:[{id,title,kind,question_count}], progress:{answered,total}, current:{section_id, question:{id,text,type,points,time_limit_seconds,variants:[{id,text}]}|null, time_left_seconds}, saved_answer:{text?,variant_ids?}|null}`. Never exposes `is_correct` or rubric. Used for resume after a dropped connection (status `interrupted` flips back to `in_progress`).
- `PUT /api/session/answers/{question_id}/` autosave `{text?: string, variant_ids?: number[]}`. 409 if the question is not the current one, is locked, or time is up.
- `POST /api/session/advance/` locks the current question and moves to the next one (no way back). The server also auto-advances/locks when the question timer (`time_limit_seconds`, else section timer share) ran out; time is always server-side (`question_started_at`). Returns new state.
- `POST /api/session/heartbeat/` -> `{time_left_seconds, status}`. No heartbeat for 60 s => session `interrupted` (computed lazily on next read).
- `POST /api/session/submit/` finishes the session (status `submitted`, invitation `submitted`), runs auto grading of single/multiple questions (card 17: single = all-or-nothing; multiple = all correct and none wrong -> full points, else 0) and returns `{status, closed_points, closed_max_points}`. Idempotent.
- Sessions expire when the assessment `time_limit_minutes` is exceeded (status `expired`, answers kept).

## Anti-fraud (cards 18, 21, 22)
- `POST /api/session/events/` body `{events:[{type, ts (ISO), payload?}]}` max 100 per call, stored as `FraudEvent` (JSONField payload).
- Types and weights: `tab_hidden`=3, `window_blur`=1, `fullscreen_exit`=3, `paste`=5, `copy`=2, `contextmenu`=1, `typing_burst`=4 (text grew >= 30 chars without key presses), `fast_typing`=3 (mean inter-key interval < 40 ms over >= 20 keys), `no_face`/`multiple_faces` reserved for Sprint 4. Unknown type => 400.
- `risk_score` = sum of weights; `risk_level`: `low` < 10, `medium` 10-24, `high` >= 25. Computed on read and stored on the session.

## HR read endpoints (JWT, org-scoped, other org => 404)
- `GET /api/assessments/{id}/sessions/` -> `[{id, candidate:{name,email}, status, started_at, submitted_at, closed_points, closed_max_points, risk_level, risk_score}]`.
- `GET /api/sessions/{id}/` -> same + `answers:[{question_id, question_text, type, text, variant_ids, points_awarded, max_points}]` and `events:[{type, ts, payload, weight}]`.
- `GET /api/invitations/` rows add `session_status`, `risk_level` (null if no session).

## Frontend flow (card 19-22)
`/t/:token`: welcome -> name + e-mail -> RODO consent checkbox -> camera/microphone check (getUserMedia, pass or explicit skip with warning event) -> rules -> `start` -> runner. Runner: server-driven timer, autosave (debounce 800 ms), auto-advance on timeout, progress bar, fullscreen request, listeners for visibilitychange/blur/fullscreenchange, blocked + reported paste/copy/contextmenu, typing analysis, events flushed every 5 s and on unload, heartbeat every 15 s. End screen after submit.

# Sprint 4 contract (cards 23-28)

## Storage (card 23)
Service `storage` with two backends chosen by env: `S3Storage` (boto3, presigned PUT/GET; used when `MINIO_ENDPOINT` is set) and `LocalStorage` (used otherwise, so the whole flow works without Docker): files under `MEDIA_ROOT/uploads/`, signed short-lived URLs served by Django views (`PUT /api/storage/upload/<signed>/`, `GET /api/storage/download/<signed>/`). Same interface for both: `presign_put(key, content_type, max_bytes)`, `presign_get(key, ttl)`, `exists(key)`, `size(key)`, `delete(key)`. Tests must not need network or Docker.

## Video answers (cards 23, 25)
- `POST /api/session/videos/presign/` body `{question_id, content_type: "video/webm", size}` (X-Session-Token). Only for the current question of a `video` question/section, session in progress. Rejects other content types (400), size > 100 MB (413), not current question (409). Returns `{answer_id, upload_url, method: "PUT", headers:{...}, expires_in}`; storage key `videos/<session_id>/<answer_id>.webm`.
- `POST /api/session/videos/{answer_id}/confirm/` body `{duration_seconds}` -> checks object exists and size <= limit, stores `Answer.video_key`, `video_duration`, `video_size`; 400 if the upload is missing. Idempotent.
- Time rules: the question timer is the recording limit (server-side); confirm after the deadline + 15 s grace is rejected (409).

## Liveness (cards 24, 26, 27)
- `POST /api/session/liveness/challenge/` -> `{challenge_id, steps:[..3 random distinct from ["blink","turn_left","turn_right","open_mouth"]], expires_in: 60}` stored server-side.
- `POST /api/session/liveness/screenshot/presign/` body `{kind: "start"|"video"}` -> `{upload_url, method, headers, key}` (image/jpeg, <= 2 MB).
- `POST /api/session/liveness/` body `{kind: "start"|"video_section"|"challenge", passed: bool, metrics: {no_face_ratio: 0..1, max_faces: int, blinks: int, head_turns: int}, challenge_id?, steps_done?: [..], screenshot_keys?: [..]}`. For `kind=challenge` the server verifies `steps_done` equals the issued steps (in order), the challenge is unexpired and used once; otherwise `passed` is forced to false. Stored as `LivenessCheck`.
- Fraud events now active: `no_face`=4, `multiple_faces`=6, `liveness_failed`=8 (added to the weight table; same risk thresholds).

## HR (card 28, org-scoped, JWT)
- `GET /api/answers/{id}/video-url/` -> `{url, expires_in: 600}` (presigned GET); 404 for other orgs or when no video.
- `GET /api/sessions/{id}/` adds `liveness: [{id, kind, passed, metrics, challenge_steps, screenshot_urls: [] (presigned), created_at}]` and answer rows add `video: {duration_seconds, size} | null`.

## Frontend (cards 25-28)
- Recording: MediaRecorder WebM; preparation countdown (10 s, shows the question), recording with visible timer, automatic stop at the question limit, upload to `upload_url` with up to 3 retries (exponential backoff), then confirm. Progress and error states.
- Liveness (MediaPipe Face Landmarker via `@mediapipe/tasks-vision`, model fetched from a configurable URL): face present, exactly one face, share of frames without a face, blink detection from blendshapes (eyeBlinkLeft/Right), head turn from landmark yaw. Pure logic in separate modules with vitest tests (no camera needed). Random challenge before the video section: show the steps, check them, post the result; snapshot uploads at test start and during video.
- HR: route `/sessions/:id` (session detail: answers, video player next to the question using the signed URL, liveness results with screenshots, fraud log). Link from the candidates list. (Report page is extended in Sprint 5.)

## Sprint 4 amendments (found in a live browser run)
1. **Video question clock.** For a `video` question the question timer does NOT run while the candidate is in liveness/preparation. New endpoint `POST /api/session/videos/start/` body `{question_id}` (current video question only; idempotent) sets `recording_started_at`; from then on `time_left_seconds` counts down from `time_limit_seconds`. Before it is called, the session state returns `time_left_seconds = time_limit_seconds` unchanged (clock frozen) and the server never auto-advances that question. The overall assessment limit still applies.
2. **Upload survives the deadline.** After the recording limit passes, `presign` is refused (409) but an already issued presigned upload may still be confirmed up to 60 s after the deadline. While an issued upload is not yet confirmed (and < 60 s past the deadline) the server does not auto-advance or close the question. A session submit with an unconfirmed upload keeps the question unanswered (no video) instead of failing.
3. **HR readability.** `GET /api/sessions/{id}/` answer rows add `variant_texts: [string]` (texts of the chosen variants) next to `variant_ids`.
4. A liveness post with `passed=false` also records a `liveness_failed` fraud event (weight 8) server-side, so the risk level does not depend on the client sending it.
