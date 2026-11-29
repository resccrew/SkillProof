# SkillProof — data model (ERD draft)

Status: **updated with the Sprint 3 contract.** In code: `Organization`, `User`
(`backend/src/users`); `Candidate`, `Assessment`, `Section`, `Question`, `AnswerVariant`,
`Invitation` (`backend/src/assessments`); `CandidateSession`, `Answer`, `FraudEvent`
(`backend/src/candidate_sessions`).
`VideoAnswer`, `Report` are still the plan for Sprints 4–5.

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : employs
    ORGANIZATION ||--o{ ASSESSMENT : scopes
    ORGANIZATION ||--o{ CANDIDATE : scopes
    USER ||--o{ ASSESSMENT : owns
    USER ||--o{ CANDIDATE : invites
    ASSESSMENT ||--|{ SECTION : contains
    SECTION ||--|{ QUESTION : contains
    QUESTION ||--o{ ANSWER_VARIANT : "has (closed questions)"
    ASSESSMENT ||--o{ INVITATION : "sent for"
    CANDIDATE ||--o{ INVITATION : receives
    INVITATION ||--o| CANDIDATE_SESSION : starts
    CANDIDATE_SESSION ||--o{ ANSWER : records
    QUESTION ||--o{ ANSWER : "answered by"
    CANDIDATE_SESSION ||--o{ FRAUD_EVENT : logs
    CANDIDATE_SESSION ||--o{ VIDEO_ANSWER : records
    QUESTION ||--o{ VIDEO_ANSWER : "answered by"
    CANDIDATE_SESSION ||--o| REPORT : produces

    ORGANIZATION {
        bigint id PK
        string name
        datetime created_at
    }
    USER {
        bigint id PK
        bigint organization_id FK
        string email UK
        string password
        string first_name
        string last_name
        string company
        enum role "hr | admin"
    }
    CANDIDATE {
        bigint id PK
        bigint owner_id FK "User"
        bigint organization_id FK
        string email "unique per organization"
        string name
        datetime created_at
    }
    ASSESSMENT {
        bigint id PK
        bigint owner_id FK "User"
        bigint organization_id FK
        string title
        text description
        int time_limit_minutes "nullable"
        json grade_thresholds "{junior,middle,senior} min score %, default 50/70/85, ascending"
        enum status "draft | published"
        datetime created_at
        datetime updated_at
    }
    SECTION {
        bigint id PK
        bigint assessment_id FK
        enum kind "text | video"
        string title
        int order
        int time_limit_minutes "nullable"
    }
    QUESTION {
        bigint id PK
        bigint section_id FK
        enum type "single | multiple | open | video"
        text text
        json rubric "open only: [{criterion, max_points}]"
        int points "> 0"
        int order
        int time_limit_seconds "nullable, per-question timer"
    }
    ANSWER_VARIANT {
        bigint id PK
        bigint question_id FK
        string text
        bool is_correct
        int order
    }
    INVITATION {
        bigint id PK
        bigint assessment_id FK
        bigint candidate_id FK
        string token UK "secrets.token_urlsafe(32), single-use"
        enum status "invited | started | submitted | expired | interrupted"
        datetime expires_at "settable on create via expires_in_days, default 7, max 30"
        datetime created_at
    }
    CANDIDATE_SESSION {
        bigint id PK
        bigint invitation_id FK "OneToOne, single-use"
        string session_token UK "secrets.token_urlsafe(32), sent as X-Session-Token"
        enum status "in_progress | submitted | expired | interrupted"
        bigint current_question_id FK "nullable, null once finished"
        datetime question_started_at "nullable, server-side per-question timer anchor"
        datetime last_heartbeat_at "nullable, >=60s stale => interrupted"
        datetime started_at
        datetime submitted_at "nullable"
        int closed_points "nullable, set on submit/expire"
        int closed_max_points "nullable, set on submit/expire"
        int risk_score "sum of FraudEvent.weight, cached"
        enum risk_level "low | medium | high, cached"
    }
    ANSWER {
        bigint id PK
        bigint session_id FK
        bigint question_id FK
        text text
        json variant_ids
        bool locked "true once advanced past"
        datetime locked_at "nullable"
        int points_awarded "nullable, closed questions only"
        bool is_correct "nullable, closed questions only, never sent to the candidate"
        datetime created_at
        datetime updated_at
    }
    FRAUD_EVENT {
        bigint id PK
        bigint session_id FK
        string type "tab_hidden | window_blur | fullscreen_exit | paste | copy | contextmenu | typing_burst | fast_typing | no_face | multiple_faces"
        datetime ts "candidate-reported, from the batch payload"
        json payload
        int weight "resolved server-side from type at write time"
        datetime created_at
    }
    VIDEO_ANSWER {
        bigint id PK
        bigint session_id FK
        bigint question_id FK
        string object_key "MinIO"
        int duration_seconds
        json liveness "face, single face, blink, head turn"
        string screenshot_key
    }
    REPORT {
        bigint id PK
        bigint session_id FK
        float total_score
        string grade
        text analysis
        float manual_adjustment
        datetime generated_at
    }
```

## Notes

- **HR users vs candidates.** Only HR people log in (`User`, JWT). Candidates have no
  account. They reach a session through `CandidateSession.invite_token` in the link `/t/<token>`.
- **Multi-tenancy (Sprint 1-2 debt, fixed).** Registration creates an `Organization`
  (name = `company`, falls back to the e-mail domain) and every `User` belongs to exactly one.
  `Assessment` and `Candidate` keep the `owner` FK for audit purposes, but every list/detail
  query is scoped by `organization`, so HR members of the same organization see each other's
  assessments, invitations and candidates, while other organizations get 404. `Candidate`
  uniqueness moved from `(owner, email)` to `(organization, email)`.
- **Video storage.** Videos live in MinIO. The DB keeps only object keys, and uploads use presigned URLs (Sprint 4).
- **GDPR.** Candidate data, sessions, answers and videos are deleted after the retention
  period and on request (Sprint 6). Keep foreign keys on cascade so deletion stays simple.
- **Invitation vs CandidateSession (Sprint 2 decision).** The invite token lives on `Invitation`,
  not on `CandidateSession` as the Sprint 1 draft said. Sprint 3 will create the session from an
  invitation. An `invited` invitation whose `expires_at` has passed is reported as `expired`
  (computed at read time; no background job yet).
- Question field names follow the API contract (`text`, `points`), not the Sprint 1 draft
  (`prompt`, `max_points`). Question type `video` was dropped; the section `kind` marks video.
- **Candidate session (Sprint 3 decision).** `CandidateSession` hangs off `Invitation`
  one-to-one (not off `Assessment`/`Candidate` directly as the Sprint 1 draft sketched), since the
  invitation already carries that pair and enforces single-use. The candidate authenticates with
  a separate `session_token` (header `X-Session-Token`), independent from the invitation `token`,
  so a leaked invite link cannot replay an in-progress session.
  Navigation is server-driven and one-way: `current_question_id` plus a per-question
  `question_started_at` anchor are the only state; "no going back" falls out of there being no
  action that moves the pointer backwards. An unanswered or timed-out question is still locked
  and graded (0 points for closed types) when its time elapses.
  Per-question timers use `Question.time_limit_seconds` when set, otherwise an equal share of the
  owning `Section.time_limit_minutes` across that section's questions; the assessment-level
  `time_limit_minutes` is enforced independently and expires the whole session.
  `FraudEvent.weight` is resolved from the event `type` at write time (not recomputed later), so
  historic events keep their original weight even if the weight table changes; `risk_score`/
  `risk_level` on the session are a cache recomputed after each event batch and on read.
