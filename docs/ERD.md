# SkillProof — data model (ERD draft)

Status: **updated in Sprint 2.** In code: `User` (`backend/src/users`) and `Candidate`, `Assessment`,
`Section`, `Question`, `AnswerVariant`, `Invitation` (`backend/src/assessments`).
`CandidateSession`, `Answer`, `VideoAnswer`, `Report` are still the plan for Sprints 3–5.

```mermaid
erDiagram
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

    USER {
        bigint id PK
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
        string email "unique per owner"
        string name
        datetime created_at
    }
    ASSESSMENT {
        bigint id PK
        bigint owner_id FK "User"
        string title
        text description
        int time_limit_minutes "nullable"
        json grade_thresholds "{junior,middle,senior} min score %, 0-100, ascending"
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
        enum type "single | multiple | open"
        text text
        json rubric "open only: [{criterion, max_points}]"
        int points "> 0"
        int order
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
        string token UK "secrets.token_urlsafe(32)"
        enum status "invited | started | submitted | expired"
        datetime expires_at "default now + INVITATION_TTL_DAYS (7)"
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
- **Multi-tenancy.** Each `Assessment` and `Candidate` belongs to one HR `User` (the owner).
  Every query is filtered by owner.
- **Video storage.** Videos live in MinIO. The DB keeps only object keys, and uploads use presigned URLs (Sprint 4).
- **GDPR.** Candidate data, sessions, answers and videos are deleted after the retention
  period and on request (Sprint 6). Keep foreign keys on cascade so deletion stays simple.
- **Invitation vs CandidateSession (Sprint 2 decision).** The invite token lives on `Invitation`,
  not on `CandidateSession` as the Sprint 1 draft said. Sprint 3 will create the session from an
  invitation. An `invited` invitation whose `expires_at` has passed is reported as `expired`
  (computed at read time; no background job yet).
- Question field names follow the API contract (`text`, `points`), not the Sprint 1 draft
  (`prompt`, `max_points`). Question type `video` was dropped; the section `kind` marks video.
