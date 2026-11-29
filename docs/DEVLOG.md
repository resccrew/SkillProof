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
