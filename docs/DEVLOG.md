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

## 2026-11-29 — Sprint 2, frontend (branch feat/s2-frontend)

Cards: "Jako HR chcę zbudować test w kreatorze" (HR builds a test in a wizard), "Lista testów: wyszukiwanie, kopiowanie, usuwanie" (test list: search, duplicate, delete), "Ekran zaproszeń i lista kandydatów ze statusami" (invitations screen + candidate list with statuses), frontend part of "Jako HR chcę zaprosić kandydata linkiem" (invite by link) and of "Rubryki do pytań otwartych i progi poziomów" (rubrics and grade thresholds).

What was built:
- `src/api/assessments.ts`: types (Assessment, AssessmentDetail, Section, Question, Variant, RubricItem, Invitation, PublicInvite, Paginated<T>) and one function per endpoint in docs/API.md, built on the existing Result-style `request()`. Nested list endpoints accept a plain array or a paginated body (`unwrap`), because the contract does not say whether they are paginated.
- `src/api/validation.ts`: client mirror of the contract's Validation section (closed questions: >=2 variants, >=1 correct, single exactly 1; points > 0; publish needs >=1 section with >=1 question). Added on the client only: title required, time limit > 0, thresholds 0–100 and junior <= middle <= senior. The backend may not enforce the last two.
- List page: search debounced 300 ms (`?search=`), prev/next pagination (`?page=`, page count assumes PAGE_SIZE 20), duplicate, delete with `window.confirm`, status pill.
- Builder (`/assessments/new`, `/assessments/:id/edit`): 4 steps (basics + time limit + thresholds, sections, questions, review + publish). The draft is saved on the server step by step through the granular endpoints. We did not use one big submit at the end because the contract has no nested write for sections. Backend field errors are shown under the matching inputs.
- Invitations: `/assessments/:id/invitations` (form email + optional name, generated `url` with copy button, list), `/invitations` (all invitations, chip filter `?status=`, status pills). New nav item "Kandydaci".
- Public `/t/:token`: calls `GET /api/invite/{token}/`, shows title, time limit, status; 404 -> "link invalid or expired" state. The Start button is disabled until Sprint 3.
- All new strings are in pl and en. Key parity is enforced by the type `Record<MessageKey, string>` in en.ts.

Commits: 4f16f75 (API layer, validation, i18n), aa76e57 (list), 5bca822 (builder), 1641750 (invitations, routes), 5d5dcb0 (public invite).

Verification: `npx tsc --noEmit` exit 0; `npm run build` OK (58 modules, 210 kB JS).

Not verified / gaps:
- Not integrated with the backend: no page was opened against a running API, so the request/response shapes were checked only against docs/API.md.
- No frontend unit tests and no e2e tests (no test runner in the frontend yet; Playwright is planned for Sprint 6).
- Pagination page count assumes backend PAGE_SIZE = 20.
- Reordering sections/questions and editing a section after creation are not in the UI (delete and re-add instead).
- The `assessment_title` field in `GET /api/invitations/` is assumed to be flat. The contract does not name the field.
