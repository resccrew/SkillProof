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
