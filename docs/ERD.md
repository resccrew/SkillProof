# SkillProof — data model (ERD draft)

Status: **draft from Sprint 1.** Only `User` exists in code today (`backend/src/users`).
The other entities are the plan that Sprints 2–5 will implement. Field lists may change.

```mermaid
erDiagram
    USER ||--o{ ASSESSMENT : owns
    USER ||--o{ CANDIDATE : invites
    ASSESSMENT ||--|{ SECTION : contains
    SECTION ||--|{ QUESTION : contains
    QUESTION ||--o{ ANSWER_VARIANT : "has (closed questions)"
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
        string email
        string full_name
        datetime created_at
    }
    ASSESSMENT {
        bigint id PK
        bigint owner_id FK "User"
        string title
        text job_description
        int time_limit_minutes
        json grade_thresholds "e.g. junior<50, mid<80, senior"
        datetime created_at
    }
    SECTION {
        bigint id PK
        bigint assessment_id FK
        enum kind "written | video"
        string title
        int order
        int time_limit_seconds
    }
    QUESTION {
        bigint id PK
        bigint section_id FK
        enum type "single | multiple | open | video"
        text prompt
        json rubric "open questions"
        int max_points
        int order
    }
    ANSWER_VARIANT {
        bigint id PK
        bigint question_id FK
        text text
        bool is_correct
        int order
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
