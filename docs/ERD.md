# SkillProof — data model (ERD draft)

Status: **updated with the Sprint 1-2 contract amendments.** In code: `Organization`, `User`
(`backend/src/users`) and `Candidate`, `Assessment`, `Section`, `Question`, `AnswerVariant`,
`Invitation` (`backend/src/assessments`).
`CandidateSession`, `Answer`, `VideoAnswer`, `Report` are still the plan for Sprints 3–5.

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
    INVITATION ||--o| CANDIDATE_SESSION : "starts (Sprint 3)"
    ASSESSMENT ||--o{ CANDIDATE_SESSION : "taken in"
    CANDIDATE ||--o{ CANDIDATE_SESSION : takes
    CANDIDATE_SESSION ||--o{ ANSWER : records
    QUESTION ||--o{ ANSWER : "answered by"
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
        bigint assessment_id FK
        bigint candidate_id FK
        uuid invite_token UK
        enum status "invited | started | submitted | expired | graded"
        datetime started_at
        datetime submitted_at
        datetime expires_at
        json fraud_events "tab-switch, paste, timing"
        float risk_score
    }
    ANSWER {
        bigint id PK
        bigint session_id FK
        bigint question_id FK
        json selected_variant_ids
        text text
        float points
        float ai_written_score
        datetime answered_at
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
