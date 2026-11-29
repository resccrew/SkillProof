# Sprint 1 — Foundations (Lab 1)

## Status: done ✅

| # | Card | Result |
|---|------|--------|
| 1 | Repo and monorepo structure | `backend/` (Django), `frontend/` (Vite + React), `docs/`, `.github/` |
| 2 | docker-compose | `db` (Postgres 16), `redis`, `minio`, `ollama`, `api`, `celery`, `frontend` |
| 3 | CI in GitHub Actions | `.github/workflows/ci.yml`. Backend: ruff, migration check, pytest on Postgres. Frontend: typecheck + build |
| 4 | Data model and ERD | [`docs/ERD.md`](ERD.md) (Mermaid). `User` is implemented |
| 5 | HR register/login | JWT (SimpleJWT): `POST /api/auth/register/`, `/login/`, `/refresh/`, `GET /api/auth/me/`. Rate limit is 10/min per IP (`AUTH_THROTTLE_RATE`) |
| 6 | React skeleton | react-router, layout with sidebar, i18n pl/en (context + dictionaries), API client with auto-refresh, light/dark theme |
| 7 | Wireframes | Real React pages using `tokens.css`: `/login`, `/register`, `/assessments`, `/assessments/new`, `/t/:token`, `/reports/:id` |
| 8 | Lab 1 documentation | This file |

## Design system
`frontend/src/styles/tokens.css` is a 1:1 copy of the NextStep CSS (same variables,
palette and classes). `app.css` adds only a few SkillProof-specific classes.

## How to run

```bash
cp .env.example .env          # optional, compose has dev defaults
docker-compose up --build
# API:       http://localhost:8000/api/health/
# Frontend:  http://localhost:5173
# MinIO:     http://localhost:9001  (minioadmin / minioadmin)
# Ollama:    http://localhost:11434 (docker-compose exec ollama ollama pull llama3.1:8b)
```

Without Docker:

```bash
cd backend && python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest                                   # tests
cd src && DJANGO_DEBUG=1 ../.venv/bin/python manage.py migrate && DJANGO_DEBUG=1 ../.venv/bin/python manage.py runserver
cd frontend && npm install && npm run dev
```

Without `POSTGRES_HOST`, the backend uses SQLite. Without `REDIS_URL`, it uses a local cache and Celery runs in eager mode.

## Verification
- `pytest`: 9 passed (health, register, duplicate email, weak password, no role
  escalation, login/refresh/me, wrong password, 401 without token, 429 rate limit).
- `ruff check` / `ruff format --check`: clean.
- `npm run lint` (tsc) and `npm run build`: OK.
- `docker-compose config`: valid.
- Manual smoke test: `runserver` + curl register/login returns JWTs.

## Known limitations
- The full `docker-compose up` was not started in the build environment because no Docker daemon was available. Only the configuration was validated.
- Wireframe pages show sample data. Real data comes in Sprints 2–5.
- The Ollama model has to be pulled manually after the first start.
- No screenshots: no browser was available in the build environment.
