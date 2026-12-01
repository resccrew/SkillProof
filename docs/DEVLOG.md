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

## Frontend debts of Sprint 1-2 (branch VH-6-frontend-debts)
- Added eslint (flat config) and vitest + testing-library; 6 test files, 57 tests passing; CI frontend job now runs lint, tests and build.
- UI for contract amendments: video question type, per-question timer, up/down reorder of sections and questions, section editing, `interrupted` status with filter, resend e-mail, `expires_in_days`, organization name in the layout, default thresholds 50/70/85.
- Verified: `npm run lint` 0 errors (3 warnings), `npm test` 57 passed, `tsc --noEmit` ok, `npm run build` ok.
- Not verified: behaviour in a browser against the new backend; Tailwind/shadcn/TanStack Query from card 6 remain not adopted (design tokens from NextStep are used instead).

## 2026-11-29 — Sprint 1-2 contract amendments (backend, branch VH-12-backend-debts)

Cards: contract amendments drafted in `docs/API.md` on this branch — organization scoping (card 1),
grade threshold defaults, question `video` type and per-question timer, reorder endpoints, section
editing already covered, invitation `interrupted` status and resend, invitation e-mail sending,
invitation expiry/single-use, delete-last-question-reverts-to-draft (cards 5, 10, 11, 12, 13).

What was built:
- `users.Organization` model. `User.organization` is now a required FK. `UserManager.create_user`
  auto-creates an organization when none is passed (name = `company`, falling back to the e-mail
  domain), so registration and every direct `User.objects.create_user(...)` call keep working
  without having to thread an organization through every test and fixture. Two users created
  without an explicit organization land in two different organizations, which is what makes the
  existing owner-isolation tests keep passing unchanged under org-based scoping.
- Three-step migration (add nullable FK -> `RunPython` backfill -> `AlterField` non-null), once for
  `users.User.organization` and once for `assessments.Assessment.organization` /
  `assessments.Candidate.organization`. The backfill migration gives every pre-existing user their
  own organization (named from `company` or e-mail domain) and copies it onto their assessments
  and candidates — no cross-user merging, since there was no "invite a colleague" flow before this
  change to justify sharing an organization.
- `Candidate` uniqueness moved from `(owner, email)` to `(organization, email)`; invitation creation
  now looks up candidates by organization, so two HR users in the same org inviting the same address
  share one `Candidate` row.
- All assessment/section/question/invitation querysets switched from `owner=request.user` to
  `organization=request.user.organization` filters (still 404, not 403, for other organizations).
- `Question.Type` gained `video`; added nullable `time_limit_seconds`. Serializer validation
  extended so `video` questions reject both `variants` and `rubric`, mirroring the existing `open`
  question checks.
- `default_grade_thresholds()` changed from `{40,60,80}` to `{50,70,85}`.
- `POST /api/assessments/{id}/sections/reorder/` and `POST /api/sections/{id}/questions/reorder/`:
  both take `{"ids": [...]}`, reject (400) if the id set doesn't exactly match the existing
  children, otherwise set `order` by list position and return the reordered list.
- `Invitation.Status.INTERRUPTED` added. `assessments/emails.py::send_invitation_email` sends the
  invitation link through Django's e-mail backend (`fail_silently=True`, so a delivery failure
  never breaks the request — it only flips the new `email_sent` response field to `false`).
  `POST /api/invitations/{id}/resend/` re-sends the same link. `InvitationSerializer` gained a
  write-only `expires_in_days` (default 7, max 30, validated via `IntegerField(min_value=1,
  max_value=30)`) that sets `expires_at` on create.
- `QuestionDetailView.perform_destroy` now checks, after deleting a question, whether its
  assessment is `published` and has no questions left anywhere; if so it reverts the assessment to
  `draft`.
- New settings: `EMAIL_BACKEND` (default: console backend), `DEFAULT_FROM_EMAIL`, `EMAIL_HOST`,
  `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, all env-configurable.

Alternatives rejected:
- Merging existing users into shared organizations by matching `company` string during the
  backfill — too fuzzy (typos, casing, same name across unrelated companies) for an automated
  migration; one organization per pre-existing user is the safe default and is documented as such.
- A real "token single-use" enforcement (blocking a restart) was not added as new application code:
  there is no session-start endpoint yet (that is Sprint 3's `CandidateSession` API), so there is
  nothing to guard against today. The public invite endpoint already only reads and reports
  `effective_status`, which satisfies the documented invariant; a test pins this down by forcing an
  `interrupted` status via the ORM and checking repeated reads don't change it.

Verification (run in `backend/`):
- `python3 -m pytest` -> 79 passed (57 previously existing + 22 new: 4 in
  `users/tests/test_organization.py`, 18 in `assessments/tests/test_amendments.py`, including a
  dedicated organization-isolation test with two HR users sharing one organization and a third HR
  user in a separate organization).
- `ruff check src/` -> All checks passed.
- Not run: PostgreSQL (tests use SQLite, as before), the frontend, and an end-to-end e-mail
  delivery check against a real SMTP server (only the console/locmem backends were exercised).

Known gaps / follow-ups:
- `expires_in_days` does not renew `expires_at` on resend — resend only re-sends the same link
  with the original expiry. Revisit if the frontend needs to extend expiry on resend.
- No background job marks `invited` invitations `expired`; it's still computed at read time.
- Organization has no "invite a teammate" flow yet — every registration creates a brand-new
  organization; a shared-signup-link feature is not in this sprint's backlog.

## 2026-11-29 — Sprint 3, candidate UI (cards 19-22, branch VH-19-candidate-ui)

Built the full candidate-facing flow at `/t/:token` against the Sprint 3 session contract
(`docs/API.md`, "Sprint 3 contract"), replacing the static placeholder from Sprint 1-2.

What was built:
- Pure, unit-tested logic modules under `frontend/src/candidate/` with no DOM/network
  dependencies, so the anti-fraud and timing rules are verified without a browser: `timer.ts`
  (server-driven countdown math — clock formatting, deadline/remaining-seconds conversion,
  progress percentage), `eventBatcher.ts` (queues anti-fraud events, caps a flush at 100 per
  `/api/session/events/` call, a 5s interval scheduler, and a beforeunload/pagehide flush),
  `typingTracker.ts` (per-question `fast_typing` — mean inter-key interval < 40ms over >= 20
  keys — and `typing_burst` — text growing >= 30 chars with zero key presses in between —
  exactly as weighted in the contract), `fraudTracker.ts` (classifies raw DOM signals into
  `tab_hidden`/`window_blur`/`fullscreen_exit`/`paste`/`copy`/`contextmenu` events, with
  fullscreen-exit only firing on the true->false transition), `sessionStore.ts` (session token
  persisted in `sessionStorage`, keyed by invite token, for resume-after-reload), and
  `debounce.ts` (the 800ms autosave debounce, with `flush()`/`cancel()`).
- `frontend/src/api/session.ts`: typed wrappers for all `/api/session/*` and
  `/api/invite/{token}/start/` calls. Session calls use an `X-Session-Token` header instead of
  the HR JWT, so they go through a separate small fetch helper rather than `api/client.ts`'s
  `request()`.
- `frontend/src/candidate/CandidateStart.tsx`: welcome -> name/e-mail form -> RODO consent
  checkbox -> camera/microphone check (`getUserMedia`, live preview, explicit skip path that
  shows a warning but is not sent to the backend since "device check skipped" has no event type
  in the contract's allowed list) -> rules -> calls `/start/`.
- `frontend/src/candidate/CandidateRunner.tsx`: the test runner. Timer is reconstructed from the
  server's `time_left_seconds` on every state read/heartbeat/advance (a wall-clock deadline, not
  a client-side countdown, to avoid drift); autosave debounced 800ms per answer edit; auto-advance
  when the per-question deadline passes; progress bar from `progress.answered/total`; single
  choice (radio-like), multiple choice (checkbox-like) and open-text question UIs; paste/copy/
  contextmenu are prevented and reported; fullscreen is requested on start and its loss is
  reported; anti-fraud events batch-flush every 5s and on unload; heartbeat every 15s; calls
  `/submit/` once `advance()` returns no further question.
- `frontend/src/candidate/CandidateEnd.tsx`: end screen, distinguishing a normal submission from
  a timed-out (`expired`) session.
- `frontend/src/pages/CandidateIntroPage.tsx` rewritten as the orchestrator: on mount it looks for
  a stored session token for this invite token and resumes via `GET /api/session/` if found,
  falling back to the public invite fetch (and the start flow) otherwise.
- HR-facing: `Invitation` gained `session_status`/`risk_level` (optional, null when no session
  exists yet); `InvitationRow` (used by both the assessment-scoped invitations screen and the
  candidates list) now shows a risk pill (colour-coded low/medium/high) and the session status
  next to the existing invitation-status pill.
- i18n: all new strings added to both `pl` and `en` dictionaries (`candidate.*`, `sessionStatus.*`,
  `risk.*`); styling reuses the existing token classes (`panel`, `chip`, `status-pill`, `btn-mint`)
  plus a handful of additions in `app.css` (`runner-timer`, `progress-track`/`-fill`,
  `device-preview`, `variant-option`, `form-warning`, `candidate-end`, risk-pill dot colours).

Alternatives rejected:
- Sending a `device_check_skipped` fraud event when the candidate skips the camera check — the
  contract's event-type list is closed (unknown type -> 400), so this is surfaced as a client-side
  warning message only, not persisted server-side.
- Re-fetching the full session state after every autosave PUT — the contract doesn't guarantee a
  body shape for that response, so the runner only tracks the save's success/failure locally and
  relies on `advance()`'s response for the authoritative next state.

Verification (run in `frontend/`):
- `npm test` (vitest) -> 112 passed, including 55 new tests across the six `candidate/*` logic
  modules (`timer`, `eventBatcher`, `typingTracker`, `fraudTracker`, `sessionStore`, `debounce`).
- `npm run typecheck` (`tsc -b --noEmit`) -> no errors.
- `npm run lint` (eslint) -> 0 errors (3 pre-existing fast-refresh warnings, unrelated files).
- `npm run build` (`tsc -b && vite build`) -> succeeded.

Known gaps / not verified:
- No manual browser run against a live backend (fullscreen/getUserMedia prompts need a real
  browser; jsdom can't exercise them). The camera preview, fullscreen request/exit detection and
  the full start-to-submit flow were only exercised through the unit-tested logic modules, not
  end-to-end.
- Liveness challenges and multi-face detection (`no_face`/`multiple_faces`) are reserved for
  Sprint 4 and intentionally not touched here.
- The HR candidates list change (`session_status`/`risk_level` display) was not checked against
  a backend actually returning those fields, since Sprint 3's backend contract is assumed, not
  re-verified, by this frontend-only change.

## 2026-11-29 — Sprint 3, candidate session + anti-fraud (backend, branch VH-16-session-api)

Cards covered: API sesji kandydata (card 16); Automatyczne sprawdzanie pytań zamkniętych (card 17);
API dziennika antyfraudowego i obliczanie poziomu ryzyka (card 18, plus the risk-score/threshold
parts of cards 21-22). Candidate-facing frontend screens (cards 19, 20, 22) are not part of this
entry.

What was built and why:
- New app `candidate_sessions` (`backend/src/candidate_sessions`), kept separate from `assessments`
  because it owns a different trust boundary: these endpoints authenticate a candidate via a
  session token, not an HR JWT.
- Models: `CandidateSession` (one-to-one with `Invitation`, so a session is inherently single-use
  and tied to one assessment/candidate pair), `Answer` (one row per question per session, unique
  together, carries `locked`/`points_awarded`/`is_correct`), `FraudEvent` (one row per reported
  event, `weight` resolved and stored at write time from a fixed type->weight table rather than
  recomputed later, so a future change to the weight table does not rewrite history).
- Authentication: `SessionTokenAuthentication` reads `X-Session-Token`, independent from the
  invitation's own `token` used by the public invite/start endpoints — a leaked invite link cannot
  replay or hijack an in-progress session, only start one while the invitation is still `invited`.
- Navigation model: a single `current_question_id` pointer plus `question_started_at`. There is no
  endpoint that moves the pointer backwards, so "no going back" is a structural property, not a
  guard that can be bypassed. `services.sync_session()` runs at the start of every candidate-facing
  view and resolves, in order: overall assessment time limit -> expire; stale heartbeat (>=60s) ->
  interrupt; expired per-question timer -> lock + advance (looping to auto-submit if the last
  question's timer lapses). This keeps all the timer/interruption logic in one place instead of
  duplicating it per endpoint.
- Per-question timers: `Question.time_limit_seconds` when set, otherwise an equal split of the
  owning section's `time_limit_minutes` across that section's questions; questions with neither
  have no timer (`time_left_seconds: null`) and are only bounded by the assessment-level limit.
- Grading (card 17): single-choice is correct only if the selected set is exactly the one correct
  variant; multiple-choice is correct only if the selected set exactly equals the correct set (no
  partial credit either way, matching the contract's "all correct and none wrong"). Open/video
  questions are excluded from `closed_points`/`closed_max_points` entirely (left for Sprint 5).
  Grading runs once, in `finalize_session()`, shared by both the explicit `submit` action and the
  automatic expire/auto-submit paths, so a session that times out is graded exactly like one that
  submits normally.
- Anti-fraud (card 18): `POST /api/session/events/` validates event `type` against the fixed
  weight table (unknown type -> 400) and batch size (1-100), then recomputes and caches
  `risk_score`/`risk_level` on the session. `no_face`/`multiple_faces` are accepted as valid types
  with weight 0 for now (Sprint 4 will give them real weights once liveness exists).
- HR read endpoints added to the existing `assessments` serializers/views where they extend
  existing resources (`InvitationSerializer` gained `session_status`/`risk_level`, both `None`
  when no session exists yet) and to the new app where they expose session-only data
  (`GET /api/assessments/{id}/sessions/`, `GET /api/sessions/{id}/`), scoped by organization the
  same way as every other HR endpoint (404, not 403, for other organizations). The session detail
  serializer deliberately omits `is_correct` from the per-answer payload even though HR can see
  `points_awarded` — the contract only promises `points_awarded`/`max_points`, and keeping
  `is_correct` out of every serializer (including the candidate-facing one) means there is exactly
  one place (`services.grade_closed_answers`) that ever reads or writes it off the `Answer` row.

Files/modules touched: `backend/src/candidate_sessions/*` (new app: models, services, views,
serializers, authentication, urls, migrations, tests), `backend/src/base/settings.py` (registered
app), `backend/src/base/urls.py` (mounted `candidate_sessions.urls`), `backend/src/assessments/
serializers.py` and `views.py` (invitation `session_status`/`risk_level`, `select_related`
additions), `docs/ERD.md`.

Verification (run in `backend/`):
- `python3 -m pytest` -> 124 passed (79 previously existing + 45 new in
  `candidate_sessions/tests/test_session_api.py`), covering: single-use start, timer expiry
  (per-question and overall), no-going-back after advance, autosave rejection on a non-current or
  locked question, heartbeat interruption and resume, idempotent submit, single/multiple grading
  (correct, incorrect, partial-selection, extra-wrong-variant), event weight/risk thresholds
  (low/medium/high), HR org isolation on both session endpoints, and that neither `is_correct` nor
  `rubric` ever appear in the candidate-facing session state response.
- `ruff check src/` -> All checks passed. `ruff format --check src/` -> all files formatted.
- `python3 manage.py makemigrations --check --dry-run` -> no changes detected (migration committed
  matches the models).
- Not run: PostgreSQL (tests use SQLite, as before), the frontend, Celery/Redis-backed background
  processing (none added this sprint — grading and risk scoring run synchronously in-request), and
  the candidate-facing React screens for this flow (Sprint 3 cards 19-22, out of scope here).

Known gaps / follow-ups:
- No endpoint renews a session's heartbeat except the heartbeat/read paths themselves; a candidate
  who never calls heartbeat but keeps hitting autosave will still be marked `interrupted` after
  60s of silence on those other endpoints too, since `sync_session` runs on all of them. This
  matches the contract ("no heartbeat for 60s => interrupted") but is worth re-checking once the
  real frontend's 15s heartbeat cadence is wired up.
- `no_face`/`multiple_faces` event weights are placeholders (0) until Sprint 4 liveness lands.
- Manual score adjustment, AI grading of open questions and the "AI-written text" signal are
  Sprint 5 scope and not touched here; `closed_points`/`closed_max_points` only ever cover
  single/multiple questions.

## Sprint 3 fix: CORS header for candidate sessions
- Found during a browser run against the live backend: the browser blocked `X-Session-Token` (not in the CORS allow-list), so autosave, resume and event batches never reached the server. API tests with a Python client did not show it.
- Fix: `CORS_ALLOW_HEADERS` extends the defaults with `x-session-token`; regression test `test_preflight_allows_session_token_header`.

## 2026-12-01 — Sprint 4: Frontend wideo, liveness (MediaPipe) i podgląd sesji HR (cards 25–28)

Karty:
- Jako kandydat nagrywam odpowiedź wideo na czas (Candidate: record a timed video answer)
- Liveness na MediaPipe: twarz, jedna twarz, mrugnięcie, obrót (Liveness via MediaPipe: face detection, single face, blink, head turn)
- Losowe wyzwanie liveness przed częścią wideo (Random liveness challenge before the video section)
- Odtwarzacz odpowiedzi wideo dla HR (Video answer player for HR)

Co zaimplementowano i decyzje projektowe:
- Czysta logika liveness i retry została wydzielona do osobnych modułów bez zależności od kamery ani WASM (`frontend/src/candidate/retry.ts`, `frontend/src/candidate/liveness/{blink,headTurn,mouth,faceAggregate,faceResult,challenge,evaluate}.ts`), co pozwala testować detekcję mrugnięć (blendshapes `eyeBlinkLeft`/`eyeBlinkRight`), obrót głowy (yaw z landmarków nosa i policzków), otwarcie ust (`jawOpen`), agregację klatek (`no_face_ratio`, `max_faces` oraz zdarzenia krawędziowe `no_face`/`multiple_faces`), walidację kolejności kroków wyzwania i backoff dla uploadu w Vitest.
- Dodano klienta `@mediapipe/tasks-vision` z leniwym ładowaniem `FaceLandmarker` (`frontend/src/candidate/liveness/faceLandmarker.ts`), konfigurowalnym URL modelu przez `VITE_FACE_MODEL_URL` (z domyślnym modelem float16) i fallbackiem GPU -> CPU. Błąd ładowania modelu lub odmowa dostępu do kamery nie blokują testu — wyświetlane są stany ostrzegawcze i możliwość kontynuacji.
- Rozszerzono warstwę API (`frontend/src/api/session.ts`, `frontend/src/api/hrSessions.ts`, `frontend/src/api/assessments.ts`) o presign/confirm wideo, wyzwanie liveness, presign/upload zrzutów JPEG, zapis wyników liveness, szczegóły sesji HR oraz podpisane URL wideo (`/api/answers/{id}/video-url/`). Relatywne ścieżki z `LocalStorage` są rozwiązywane względem originu `VITE_API_URL`.
- Usprawniono krok sprawdzenia kamery w `CandidateStart.tsx` (podgląd `getUserMedia` z obsługą braku API, ponowienia próby i pominięcia).
- W `CandidateRunner.tsx`, `LivenessChallenge.tsx` i `VideoQuestionView.tsx` zaimplementowano: początkowy check liveness na starcie testu wraz ze zrzutem `start`, pasywny monitoring `no_face`/`multiple_faces`, losowe 3-krokowe wyzwanie przed sekcją wideo, odliczanie przygotowania (10 s), nagrywanie `MediaRecorder` WebM z widocznym licznikiem i automatycznym zatrzymaniem przed końcem czasu pytania, upload z retry/exponential backoff (do 3 prób) i confirm.
- Dla HR dodano trasę `/sessions/:id` (`SessionDetailPage.tsx`) z odpowiedziami, komponentem `VideoPlayer.tsx` obok pytań wideo (pobieranie podpisanego URL i odświeżanie linku), sekcją wyników liveness ze zrzutami ekranu oraz dziennikiem zdarzeń antyfraudowych. Dodano link do sesji na liście kandydatów (`/invitations` i `/assessments/:id/invitations`, z fallbackiem mapowania sesji po `/assessments/{id}/sessions/`, jeśli lista zaproszeń nie zwraca `session_id`).
- Dodano tłumaczenia `pl`/`en` oraz style oparte na `tokens.css` w `frontend/src/styles/app.css`.

Pliki dotknięte: `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/api/{session,session.test,hrSessions,assessments}.ts`, `frontend/src/candidate/{retry,retry.test}.ts`, `frontend/src/candidate/liveness/*`, `frontend/src/candidate/{CandidateStart,CandidateRunner,LivenessChallenge,VideoQuestionView}.tsx`, `frontend/src/components/{VideoPlayer,VideoPlayer.test,InvitationRow}.tsx`, `frontend/src/pages/{SessionDetailPage,InvitationsPage,AssessmentInvitationsPage}.tsx`, `frontend/src/App.tsx`, `frontend/src/i18n/{pl,en}.ts`, `frontend/src/styles/app.css`.

Weryfikacja (uruchomiona w `frontend/`):
- `npm run lint` — 0 błędów (3 wcześniejsze ostrzeżenia `react-refresh/only-export-components`).
- `npm test` — 22 pliki testowe, 185 testów przeszło (w tym 73 nowe testy dla modułów liveness, retry, uploadu i `VideoPlayer`).
- `npx tsc --noEmit` — 0 błędów.
- `npm run build` — build produkcyjny Vite zakończony powodzeniem.
- Nie zweryfikowano: działania z fizyczną kamerą/mikrofonem, nagrywania `MediaRecorder` w żywej przeglądarce, pobierania modelu WASM/TFLite MediaPipe z sieci oraz integracji end-to-end z uruchomionym backendem Sprint 4.

## 2026-12-01 — Sprint 4 backend: Storage, video upload API, liveness, and HR playback (cards 23, 24, 28)

Cards:
- Presigned URL do wysyłania wideo do MinIO (Presigned URLs for uploading video to MinIO)
- Przechowywanie wyników liveness i zrzutów ekranu (Store liveness results and screenshots)
- Odtwarzacz odpowiedzi wideo dla HR — backend API (Video answer player for HR — backend API)

What was built and why:
- **Storage service (`backend/src/storage/`)**: added `S3Storage` (boto3 s3v4 presigned PUT/GET when `MINIO_ENDPOINT` is set) and `LocalStorage` fallback (files under `MEDIA_ROOT/uploads/`, signed short-lived Django views at `PUT /api/storage/upload/<signed>/` and `GET /api/storage/download/<signed>/`). Both expose the same interface (`presign_put`, `presign_get`, `exists`, `size`, `delete`) so callers and tests work without Docker or network access. Added `boto3==1.38.29` to `backend/requirements.txt` and `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY` to `.env.example` and `docker-compose.yml`.
- **Video upload & clock rules (`backend/src/candidate_sessions/`)**:
  - Extended `CandidateSession` with `recording_started_at` and `Answer` with `video_key`, `video_duration`, `video_size`, `video_upload_key`, `video_presigned_at` (migration `0002`).
  - Added `POST /api/session/videos/start/` (idempotent, starts the per-question timer for the current video question; before this call the clock stays frozen at `time_limit_seconds` and never auto-advances while the overall assessment timer still applies).
  - Added `POST /api/session/videos/presign/` (enforces `video/webm` only, `size <= 100 MB` with 413, current video question only with 409, refuses after recording deadline with 409) and `POST /api/session/videos/{answer_id}/confirm/` (verifies object existence and size, idempotent, allows confirmation up to 60 s past the recording deadline while suppressing auto-advance for pending uploads; submitting a session with an unconfirmed upload leaves the question without video).
- **Liveness & fraud weights**:
  - Added `LivenessChallenge` and `LivenessCheck` models.
  - Added `POST /api/session/liveness/challenge/` (3 random distinct steps from `blink`, `turn_left`, `turn_right`, `open_mouth`, 60 s TTL, single-use, order-checked), `POST /api/session/liveness/screenshot/presign/` (`image/jpeg`, `<= 2 MB`), and `POST /api/session/liveness/` (forces `passed=false` on invalid/expired/reused/out-of-order challenges and automatically records a `liveness_failed` fraud event with weight 8 on `passed=false`).
  - Activated Sprint 4 fraud weights: `no_face=4`, `multiple_faces=6`, `liveness_failed=8`.
- **HR endpoints & CORS**:
  - Added `GET /api/answers/{id}/video-url/` (org-scoped JWT, returns presigned GET URL with 600 s TTL, 404 for other organizations or missing video).
  - Extended `GET /api/sessions/{id}/` with `liveness[]` (including presigned `screenshot_urls`) and per-answer `id`, `video: {duration_seconds, size} | null`, and `variant_texts`.
  - Added CORS preflight regression tests for `PUT` with `Content-Type` (`video/webm`, `image/jpeg`) on LocalStorage upload URLs and `POST` with `X-Session-Token` on Sprint 4 session endpoints.

Files/modules touched: `backend/src/storage/*`, `backend/src/candidate_sessions/*`, `backend/src/base/settings.py`, `backend/src/base/urls.py`, `backend/requirements.txt`, `.env.example`, `docker-compose.yml`, `docs/ERD.md`, `docs/DEVLOG.md`.
Commits: `a849e19`, `e3d04f6`, `67e9bb2`, `3b6c719`, `041e161`, `8a36648`.

Verification (run in `backend/`):
- `.venv/bin/python -m pytest -q` -> 191 passed (125 previously existing + 66 new across `storage/tests/` and `candidate_sessions/tests/`).
- `.venv/bin/ruff check .` -> All checks passed.
- `.venv/bin/ruff format --check .` -> all files formatted.
- `DJANGO_DEBUG=1 .venv/bin/python src/manage.py makemigrations --check --dry-run` -> No changes detected.
- Not run: live MinIO / PostgreSQL / Docker Compose stack (tests run against SQLite and `LocalStorage`).

## 2026-12-01 — Sprint 4: zegar pytania wideo (branch VH-27-video-clock-start)

Problem znaleziony w ręcznym przejściu testu: przy limicie 20 s nagranie nie zatrzymywało się samo (doszło do 0:35), a pytanie nie kończyło się automatycznie.

Przyczyna: backend (poprawka nr 1 w `docs/API.md`) liczy czas pytania wideo dopiero po `POST /api/session/videos/start/`, ale frontend nigdy nie wywoływał tego endpointu. Serwer zwracał przy każdym heartbeat pełny limit (20 s), a klient przy każdej synchronizacji odnawiał termin.

Zmiany:
- `sessionApi.startVideo` w `frontend/src/api/session.ts`.
- `VideoQuestionView` wywołuje `onRecordingStart` w chwili startu nagrywania; `CandidateRunner` wysyła wtedy `videos/start` i ustawia termin z odpowiedzi serwera.
- Do startu nagrywania zegar pytania wideo stoi także po stronie klienta (liveness i czas na przygotowanie nie zużywają limitu).
- Test jednostkowy `sessionApi.startVideo` (metoda, ścieżka, nagłówek `X-Session-Token`, treść).

Weryfikacja:
- `npm test` -> 186 testów przeszło; `tsc --noEmit` i eslint bez błędów.
- Przejście w przeglądarce z podstawioną kamerą (bez twarzy): zegar stoi na 0:20 podczas przygotowania, od startu nagrywania liczy w dół, nagrywanie zatrzymuje się przy 0:01, komunikat „Nagranie wideo zostało zapisane”, test kończy się automatycznie.
- Nie zweryfikowano: prawdziwa kamera i rozpoznawanie twarzy (MediaPipe) przy prawdziwej twarzy.
