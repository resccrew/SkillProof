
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
