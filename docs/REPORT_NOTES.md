
## Sprint 2 — backend (2026-11-29)

- **Architecture decision: ownership through querysets.** Each HR view filters on the owner
  (`owner=request.user`, `assessment__owner=...`). Other users' objects return 404, not 403,
  so ids cannot be probed. One test checks GET/PATCH/DELETE/POST on every resource type as a
  second user.
- **Decision: invite token on `Invitation`.** The Sprint 1 ERD put it on `CandidateSession`.
  It was moved because sessions only appear in Sprint 3.
- **Security.** Tokens come from `secrets.token_urlsafe(32)` (256 bits). The public endpoint returns
  only 3 whitelisted fields. A test checks that the response does not contain correct answers,
  question text, emails or the token. The endpoint has no authentication classes, so a stale
  header cannot break it.
- **Problem hit:** a list query with `annotate(Count)` lost the model's default ordering (Django ignores
  `Meta.ordering` in GROUP BY queries). That triggered DRF's UnorderedObjectListWarning.
  Fixed with an explicit `order_by`.
- **GDPR note.** Candidate and Invitation cascade-delete with the owner / assessment, which keeps
  Sprint 6 deletion simple.
- **Test results:** 55 passed (46 assessments + 9 auth), ruff clean. SQLite only; PostgreSQL not run.

## Sprint 1-2 contract amendments (organization scoping, reorder, e-mail, expiry)

- **Multi-tenancy fix.** Scoping by `owner` only worked for a single HR user per account; it did
  not model a company with several HR accounts. Added `Organization`, moved every assessment/
  invitation/candidate query to filter by organization instead of owner, and kept `owner` only
  for "who created this" bookkeeping. 404 (not 403) is still used for out-of-scope objects, to
  avoid leaking existence.
- **Migration safety.** Both new required foreign keys (`User.organization`,
  `Assessment.organization`, `Candidate.organization`) were introduced as nullable, backfilled via
  a `RunPython` data migration, then tightened to non-null in a follow-up migration — the usual
  safe pattern for adding a required FK to tables that may already have rows.
- **E-mail.** Delivery goes through Django's pluggable backend so the same code path works with
  the dev console backend and a real SMTP backend in production, switched purely by the
  `EMAIL_BACKEND` env var. Failures are swallowed (`fail_silently=True`) and surfaced to the
  caller as `email_sent: false` instead of a 500, since a dead mail server should not block
  creating the invitation record itself.
- **Test results:** 79 passed (57 previously existing + 22 new), ruff clean. SQLite only;
  PostgreSQL and a real SMTP server were not exercised.

## Sprint 3 — candidate session, grading, anti-fraud (backend, 2026-11-29)

- **Architecture decision: a dedicated session token, separate from the invite token.** The
  invitation `token` only ever starts a session once; the candidate's ongoing identity inside that
  session is a different, independently generated token sent as `X-Session-Token`. This keeps the
  two trust boundaries (can-start-a-test vs. is-this-ongoing-test) from being the same secret, so
  a leaked invite link (e.g. forwarded, logged, or shared after the test started) cannot be used to
  read or tamper with answers.
- **Architecture decision: server-side timers, one forward pointer, no stored "answer history".**
  The session only tracks the current question and when it started; there is deliberately no
  endpoint that can move the pointer backwards. This was chosen over a client-reported timer (which
  a candidate could manipulate) and over a richer state machine (which would need its own
  anti-tamper checks) — a single forward pointer is both the simplest implementation and the
  strictest anti-cheat guarantee available without extra bookkeeping.
- **Grading determinism.** Single/multiple-choice grading is pure set comparison against the
  question's correct-variant set, run once in one function (`grade_closed_answers`) regardless of
  whether the session ends via explicit submit, per-question timeout, or overall assessment
  timeout — so "ran out of time" and "clicked submit" produce identical, auditable results instead
  of three slightly different code paths.
- **Security / no leakage.** `is_correct` is never serialized anywhere, including to HR — HR only
  ever sees `points_awarded`/`max_points`. The candidate-facing session state never includes
  `rubric` (open questions) or `is_correct`/`variants[].is_correct` (closed questions); a dedicated
  test asserts neither key is anywhere in the serialized response at any point in the flow,
  including on the final (post-timeout) question.
- **Anti-fraud weighting.** Event weights are resolved and persisted on the `FraudEvent` row at
  write time from a fixed table, not recomputed from a live table at read time — so the risk score
  of a past session stays stable even if weights are retuned later. `risk_score`/`risk_level` on
  the session itself are a read-through cache, recomputed after every event batch and on every
  state read, to avoid re-summing potentially thousands of events on every request.
- **GDPR note.** `Answer` and `FraudEvent` cascade-delete with their `CandidateSession`, which
  cascades with its `Invitation` — consistent with the existing Candidate/Invitation cascade, so
  Sprint 6's retention/deletion job has one cascade root (`Candidate`) to delete from.
- **Problem hit:** DRF returns 403 instead of 401 for a custom authentication class whose
  `authenticate()` raises `AuthenticationFailed`, unless the class also implements
  `authenticate_header()` (DRF uses its presence to decide whether a 401 WWW-Authenticate response
  is meaningful). Added `authenticate_header` to `SessionTokenAuthentication` to get the expected
  401 for a missing or invalid session token.
- **Test results:** 124 passed (79 previously existing + 45 new), ruff clean (`ruff check` and
  `ruff format --check`), migrations in sync (`makemigrations --check --dry-run`: no changes).
  SQLite only; PostgreSQL, Celery/Redis and the candidate-facing frontend screens were not
  exercised in this pass.
