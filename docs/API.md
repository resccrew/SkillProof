# API contract (Sprint 2) — source of truth for backend and frontend

Base: `/api`. Auth: `Authorization: Bearer <access>` for HR endpoints. Errors: `{"detail": "..."}` or field map, 400/401/403/404.
Pagination: DRF PageNumber `{count,next,previous,results}`, `?page=`, `?search=`.

## Auth (done in Sprint 1)
POST /api/auth/register/, /login/, /refresh/ ; GET /api/auth/me/

## Assessments (owner = request.user, other users get 404)
- GET/POST `/api/assessments/` — fields: id, title, description, time_limit_minutes, grade_thresholds {junior,middle,senior} (min score %), status (draft|published), created_at, updated_at, sections_count. `?search=` by title.
- GET/PATCH/DELETE `/api/assessments/{id}/` — detail includes nested `sections[]`.
- POST `/api/assessments/{id}/duplicate/` -> 201 new assessment (title + " (kopia)"), deep copy.
- Sections: GET/POST `/api/assessments/{id}/sections/`; PATCH/DELETE `/api/sections/{id}/`. Fields: id, title, kind (text|video), order, time_limit_minutes.
- Questions: GET/POST `/api/sections/{id}/questions/`; PATCH/DELETE `/api/questions/{id}/`. Fields: id, text, type (single|multiple|open), points, order, rubric (open only: [{criterion, max_points}]), variants[] (closed only).
- Variants: nested in question write as `variants: [{text, is_correct}]` (replace-all on PATCH).

## Invitations
- GET/POST `/api/assessments/{id}/invitations/` — POST {email, name?} -> {id, candidate:{email,name}, token, url, status (invited|started|submitted|expired), expires_at}.
- GET `/api/invitations/` — all HR's invitations with candidate + assessment title + status, `?status=`.
- GET `/api/invite/{token}/` — public, no auth: {assessment_title, time_limit_minutes, status}; 404 for unknown/expired.

## Validation
Closed questions need >=2 variants and >=1 correct (single: exactly 1). Points > 0. Published assessment needs >=1 section with >=1 question.

## Contract amendments (debts of Sprint 1-2; cards 1, 5, 10, 11, 12, 13)
- **Organization**: registration creates an `Organization` (name = `company`, falls back to email domain); `User.organization`. Assessments, invitations and candidates are scoped to the organization (members of the same org see each other's assessments; other orgs get 404). `GET /api/auth/me/` adds `organization: {id, name}`.
- **Grade thresholds default** = `{junior: 50, middle: 70, senior: 85}` (bands: <50 / 50-69 / 70-84 / 85+).
- **Question**: `type` adds `video`; new optional `time_limit_seconds` (int|null, per-question timer). Video questions have no variants/rubric.
- **Reorder**: `POST /api/assessments/{id}/sections/reorder/` and `POST /api/sections/{id}/questions/reorder/` with `{ "ids": [..] }` set `order` by list position.
- **Sections** editable: PATCH `/api/sections/{id}/` (title, kind, order, time_limit_minutes) already exists; UI must use it.
- **Invitation status** adds `interrupted` (values: invited|started|submitted|expired|interrupted). `POST /api/invitations/{id}/resend/` re-sends the e-mail.
- **E-mail**: creating an invitation sends an e-mail with the link (Django `EMAIL_BACKEND` from env; console backend in dev). Response adds `email_sent: bool`.
- **Invitation expiry**: `expires_at` settable on create (`expires_in_days`, default 7, max 30). A token is single-use: once status != invited, public GET still shows state but it cannot be re-started.
- Deleting the last question of a published assessment sets it back to `draft`.
