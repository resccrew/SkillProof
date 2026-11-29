# DEVLOG

Append-only development log. One entry per card or small group of cards.

## Sprint 1 (backfilled from git history, 2026-11-29)

| Time | Commit | What |
|---|---|---|
| 17:09 | 6e2ad9e | Monorepo structure, .gitignore, env template (card 1) |
| 17:09 | 81cca96 | Django + DRF + SimpleJWT: HR register/login/refresh/me, rate limit 10/min per IP, 9 pytest tests (card 5) |
| 17:11 | 1d30302 | Vite + React skeleton: routing, layout, pl/en i18n, API client with token refresh, 6 wireframe pages (cards 6, 7) |
| 17:11 | 9b85279 | docker-compose (db, redis, minio, ollama, api, celery, frontend) and GitHub Actions CI (cards 2, 3) |
| 17:11 | eb6f87e | ERD draft, SPRINT_1.md, bilingual README (cards 4, 8) |

Verification: `pytest` 9 passed (re-run independently). `docker-compose config -q` valid.
Not verified: `docker-compose up` was never run (Docker daemon not running on the dev machine).
Tool: Claude Code CLI, model claude-opus-5-5, 14 turns, about 5 min.

## Sprint 2 — backend (2026-11-29, branch feat/s2-backend)

Cards: "API testów, sekcji, pytań i wariantów odpowiedzi" (API for tests, sections, questions,
answer variants), "Rubryki do pytań otwartych i progi poziomów (grade)" (rubrics and grade
thresholds), "Jako HR chcę zaprosić kandydata linkiem" (HR invites a candidate via link),
backend part of "Lista testów: wyszukiwanie, kopiowanie, usuwanie" (search, duplicate, delete).

What was built:
- New app `backend/src/assessments`: models Assessment, Section, Question, AnswerVariant,
  Candidate, Invitation; migration 0001; serializers, views, urls under `/api/`.
- All endpoints from `docs/API.md` (contract unchanged). Ownership is enforced by filtering
  every queryset on `request.user`, so other users get 404 rather than 403. This avoids
  revealing that an id exists.
- Validation lives in the serializers: grade thresholds (keys junior/middle/senior, numbers 0–100,
  ascending; bool rejected), points > 0, closed questions >= 2 variants and >= 1 correct
  (single: exactly 1), rubric only for open questions, no variants on open questions.
  On PATCH the question is validated against the merged state (existing variants if not sent),
  so switching type to `open` without `variants: []` is rejected.
- Publish rule: `status=published` needs at least one question in any section. Creating an
  assessment directly as published is therefore rejected.
- Duplicate: deep copy in one transaction, title + " (kopia)", always `draft`, 201.
- Invitations: `Candidate` is reused per (owner, email). Token from `secrets.token_urlsafe(32)`.
  URL = `FRONTEND_URL` + `/t/<token>`. TTL from env `INVITATION_TTL_DAYS` (default 7).
  Expired status is computed at read time; `?status=` filter uses the same rule in SQL.
- Public `GET /api/invite/{token}/`: no authentication classes (a stale Bearer header does not
  cause 401), returns only assessment_title, time_limit_minutes, status. Unknown/expired -> 404.
- Global DRF `PageNumberPagination`, `PAGE_SIZE` 20, on every list endpoint.
- Alternatives rejected: token on CandidateSession (Sprint 1 ERD draft). It was moved to
  Invitation because sessions do not exist until Sprint 3. A periodic Celery job to mark expired
  invitations was skipped; computing it at read time is enough for now.

Commits: a64b14e (models + API), cbdc07d (tests), docs commit follows.

Verification (run in `backend/`):
- `.venv/bin/pytest` -> 55 passed (46 new in `assessments/tests/test_api.py`, 9 existing auth tests).
- `.venv/bin/ruff check .` -> All checks passed. `.venv/bin/ruff format --check .` -> 28 files already formatted.

Known gaps / follow-ups:
- Deleting the last question of a published assessment does not unpublish it.
- Invitations can be created for a draft assessment (the contract does not forbid it).
- Public invite endpoint has no rate limit yet (Sprint 6 security card).
- Tests use `force_authenticate` except one test that checks the real Bearer JWT flow.
- Not run against PostgreSQL; tests use SQLite.
