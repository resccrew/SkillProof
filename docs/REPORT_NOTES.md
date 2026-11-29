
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
