# SkillProof — project brief for Claude Code

## What this is

SkillProof is a platform for HR teams and recruitment agencies to verify
candidates with a timed written test plus video answers. It detects cheating,
confirms a live person is answering, and uses a local AI model to generate
and grade questions. The recruiter gets a score, a level (grade), and a short
analysis.

Source of truth for scope: Trello board "Skill Proof (19.10.2026-17.01.2027)",
6 sprints, mirrored below. Build sprint by sprint, in order. Do not skip ahead.
After finishing a sprint's cards, create the milestone card's deliverable
(a short SPRINT_N.md summary under docs/) and stop — do not start the next
sprint without being asked.

## Design system — reuse, do not reinvent

`design-reference/nextstep-styles.css` is the production CSS (design tokens +
component classes) from our sister project NextStep (github.com/resccrew/NextStep).
Reuse its approach:
- CSS custom properties under `:root` and `[data-theme="dark"]` for colors,
  radii, fonts (Bricolage Grotesque for display, Geist for body/mono).
- Utility classes: `.btn .btn-primary/.btn-ghost/.btn-mint`, `.input`,
  `.field`, `.chip`, `.pill`, `.row/.col/.gap-*`, status pill colors.
- Copy this file into `frontend/src/styles/tokens.css` (adapt class names if
  you move to CSS modules, but keep the same variable names and palette) and
  build SkillProof's UI on top of it so both apps look like one family.
- Fonts: Bricolage Grotesque (headings), Geist (body), Geist Mono (mono/code).
- Primary accent: mint green (#96FF99 light / #2DBE49 "green" / #8EF293 dark).

## Target architecture (mirrors NextStep's conventions)

```
SkillProof/
  backend/
    Dockerfile
    requirements.txt
    pytest.ini
    src/
      base/           # Django project: settings, urls, celery, asgi/wsgi
      users/          # HR auth (register/login), roles
      assessments/     # tests, sections, questions, answer variants (Sprint 2)
      sessions/        # candidate sessions, timing, answers (Sprint 3)
      video/           # video upload, liveness, MinIO (Sprint 4)
      scoring/         # AI grading, Ollama integration, reports (Sprint 5)
  frontend/
    package.json       # Vite + React
    src/
      styles/tokens.css
      api/client.ts     # API client, i18n (pl/en), routing
      pages/
      components/
  docker-compose.yml    # api, celery, db (postgres), redis, minio, ollama, frontend
  .github/workflows/ci.yml
  docs/
    ERD.md
    SPRINT_1.md ...
  README.md (pl + en, same structure as NextStep's)
```

Use Django 5 + DRF + SimpleJWT for auth (same major libs as NextStep's
requirements.txt in design-reference/nextstep-requirements.txt — copy
versions from there where the same library is needed, so both repos stay
compatible). Use Celery + Redis for background jobs (video processing, AI
grading). Use MinIO (S3-compatible) for video storage. Use Ollama for local
LLM (question generation + grading), matching NextStep's LLM_PROVIDER pattern
(ollama | anthropic | gemini, default ollama).

## Full backlog (translated from Trello, Polish originals in parens)

### Sprint 1 — Foundations
1. Create the repo and monorepo structure (Utworzyć repozytorium i strukturę monorepo)
2. docker-compose: Django, PostgreSQL, Redis, MinIO, Ollama, React (Docker Compose: Django, PostgreSQL, Redis, MinIO, Ollama, React)
3. CI in GitHub Actions — lint + backend tests on push/PR (CI w GitHub Actions)
4. Data model and ERD — draft the core entities: User(HR), Candidate, Assessment, Section, Question, AnswerVariant, CandidateSession, Answer, VideoAnswer, Report (Model danych i ERD)
5. HR can register and log in to use the platform — JWT auth, register/login/refresh endpoints + basic rate limiting (Jako HR chcę się zarejestrować i zalogować, aby pracować z platformą)
6. React skeleton: routing, layout, i18n (pl/en), API client (Szkielet React: routing, layout, i18n, klient API)
7. Wireframes of key screens — since there's no Figma access here, produce simple static layout pages (HTML/React, no real data) for: HR login/register, assessment list, assessment builder, candidate test intro, candidate report (Wireframe'y kluczowych ekranów w Figmie)
8. Lab 1 documentation — docs/SPRINT_1.md summarizing what was built, how to run it, screenshots if feasible (Dokumentacja Lab 1)
9. Milestone: Sprint 1 done

### Sprint 2 — Test builder
1. API for tests, sections, questions, answer variants (CRUD) (API testów, sekcji, pytań i wariantów odpowiedzi)
2. Grading rubrics for open questions and grade level thresholds (Rubryki do pytań otwartych i progi poziomów (grade))
3. HR invites a candidate via link to take a test (Jako HR chcę zaprosić kandydata linkiem, aby mógł rozwiązać test)
4. HR builds a test in a wizard/builder UI (Jako HR chcę zbudować test w kreatorze)
5. Test list: search, duplicate, delete (Lista testów: wyszukiwanie, kopiowanie, usuwanie)
6. Invitations screen + candidate list with statuses (Ekran zaproszeń i lista kandydatów ze statusami)
7. Milestone: Sprint 2 done

### Sprint 3 — Candidate session + anti-fraud
1. Candidate session API (start, resume, submit, expire) (API sesji kandydata)
2. Automatic grading of closed-ended questions (Automatyczne sprawdzanie pytań zamkniętych)
3. Anti-fraud log API + risk score calculation (tab-switch, paste, timing anomalies) (API dziennika antyfraudowego i obliczanie poziomu ryzyka)
4. Candidate-facing: clear test start screen (Jako kandydat chcę czytelnego startu testu)
5. Candidate: timed written section (Jako kandydat rozwiązuję część tekstową na czas)
6. Anti-fraud on the frontend: fullscreen enforcement, cards, copy/paste detection (Antyfraud we froncie: pełny ekran, karty, wklejanie/kopiowanie)
7. Typing analysis: sudden pastes and typing speed anomalies (Analiza pisania: nagłe wklejenia i szybkość pisania)
8. Milestone: Sprint 3 done

### Sprint 4 — Video + liveness
1. Presigned URLs for uploading video to MinIO (Presigned URL do wysyłania wideo do MinIO)
2. Store liveness results and screenshots (Przechowywanie wyników liveness i zrzutów ekranu)
3. Candidate: record a timed video answer (Jako kandydat nagrywam odpowiedź wideo na czas)
4. Liveness via MediaPipe: face detection, single face, blink, head turn (Liveness na MediaPipe: twarz, jedna twarz, mrugnięcie, obrót)
5. Random liveness challenge before the video section (Losowe wyzwanie liveness przed częścią wideo)
6. Video answer player for HR (Odtwarzacz odpowiedzi wideo dla HR)
7. Milestone: Sprint 4 done

### Sprint 5 — AI scoring + reporting
1. Ollama integration via Celery (Integracja Ollama przez Celery)
2. HR generates questions from a job description (Jako HR chcę wygenerować pytania na podstawie opisu stanowiska)
3. Grade open answers against the rubric + "AI-written text" signal (Sprawdzanie odpowiedzi otwartych wg rubryki + sygnał "tekst od AI")
4. Short candidate analysis for the report (Krótka analiza kandydata do raportu)
5. Final score and grade level (Wynik końcowy i poziom (grade))
6. UI for generating questions in the builder (UI generowania pytań w kreatorze)
7. HR sees the full candidate report (Jako HR chcę zobaczyć pełny raport o kandydacie)
8. Manual score adjustment by HR (Ręczna korekta punktów przez HR)
9. Milestone: Sprint 5 done

### Sprint 6 — Hardening, export, demo
1. Automatic data deletion after retention period + delete on request (GDPR) (Automatyczne usuwanie danych po terminie i usuwanie na żądanie)
2. Security: access permissions, rate limits, upload validation (Bezpieczeństwo: uprawnienia dostępu, limity, weryfikacja uploadów)
3. Export report to PDF and results to CSV (Eksport raportu do PDF i wyników do CSV)
4. Playwright e2e tests of the main scenario (Testy e2e Playwright głównego scenariusza)
5. UI polish and accessibility (Dopracowanie UI i dostępność)
6. Demo data and demo script (Dane demo i scenariusz demonstracji)
7. Deploy a demo version (Wdrożenie wersji demo)
8. Documentation and defense presentation (Dokumentacja i prezentacja na obronę)
9. Milestone: Sprint 6 done

## House rules

- Commit after each card (or small group of closely related cards) with a
  conventional-commit message, e.g. `feat(auth): add HR register/login with JWT`.
  Push to `main` directly unless told otherwise — this is a fresh solo project.
- Write real, runnable code. `docker-compose up` must actually bring up the
  stack. Don't leave TODOs where working code was asked for.
- Keep language mixed like NextStep: Polish for user-facing strings (the
  product is for the Polish market), English for code identifiers and comments.
- No Figma access — for "wireframe" cards, ship simple real React pages
  instead (unstyled is fine at this stage, but prefer using tokens.css).
- Tests: use pytest-django on the backend (mirrors NextStep). Add at least a
  smoke test per app you create.

## Current status

- **Sprint 1: done** (see docs/SPRINT_1.md). Next: Sprint 2. Wait until asked before starting it.
- Implemented decisions:
  - Custom `users.User`: email login, `role` hr|admin, `company`. Candidates are not users.
  - Auth: `/api/auth/{register,login,refresh,me}/`. AnonRateThrottle scope `auth`
    (env `AUTH_THROTTLE_RATE`, default 10/min). Default DRF permission is IsAuthenticated.
  - Settings use SQLite when `POSTGRES_HOST` is unset and LocMem cache + eager Celery
    when `REDIS_URL` is unset. This lets tests run without services.
  - Frontend i18n is a custom React context (`src/i18n`) with no extra deps. The API client
    returns a Result-style `ApiResult<T>` and auto-refreshes the JWT on 401.
  - Frontend "lint" is `tsc --noEmit` (ESLint not added yet).

## Documentation rules (mandatory, every sprint)

The documentation feeds the final project report, so write it as you go, not at the end.

1. **`docs/DEVLOG.md`** is an append-only log. After each card (or closely related group) add one entry:
   - Date/time, sprint, Trello card title (Polish original + English)
   - What was built and why (design decisions, alternatives rejected)
   - Files/modules touched and commit hashes
   - How it was verified (exact commands, test counts, output)
   - Known gaps, shortcuts, follow-ups
   Never rewrite old entries. Mark corrections as new entries.
2. **`docs/SPRINT_N.md`** is the sprint summary (table: card -> result, how to run, what is NOT verified).
3. **API reference:** keep `docs/API.md` current. Each endpoint: method, path, auth, request/response example, error codes.
4. **ERD:** update `docs/ERD.md` whenever a model changes.
5. **Report material:** keep `docs/REPORT_NOTES.md` with: architecture decisions, problems hit and how they were solved, security/GDPR considerations, test results, screenshots list. Append, do not rewrite.
6. Be honest: state what was not run or not verified (for example, docker-compose up not executed). No marketing wording.
7. Commit docs together with the code they describe, in the same commit when practical.

## Authorship wording (do not mention AI)

The university explicitly allows full use of neural networks and the teacher knows how the work is done.
So, in every document and report (docs/*.md, DEVLOG, README, sprawozdanie, commit messages, Trello comments):
- Do NOT write that something was made, generated or reviewed by an AI, a neural network, Claude Code,
  an agent or a model, and do not log the tool, model name or number of turns.
- Describe what was built, how it was verified and what is missing, in neutral wording ("zaimplementowano", "sprawdzono").
- Everything else stays honest: still report gaps, unverified items and deviations from the Trello cards.
