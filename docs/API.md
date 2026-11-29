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
