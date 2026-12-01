# SkillProof — data model (ERD draft)

Status: **updated with the Sprint 4 contract.** In code: `Organization`, `User`
(`backend/src/users`); `Candidate`, `Assessment`, `Section`, `Question`, `AnswerVariant`,
`Invitation` (`backend/src/assessments`); `CandidateSession`, `Answer`, `FraudEvent`,
`LivenessChallenge`, `LivenessCheck` (`backend/src/candidate_sessions`); object storage
abstraction (`backend/src/storage`).
`Report` is still the plan for Sprint 5.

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
    CANDIDATE_SESSION ||--o{ LIVENESS_CHALLENGE : issues
    CANDIDATE_SESSION ||--o{ LIVENESS_CHECK : records
    LIVENESS_CHALLENGE ||--o{ LIVENESS_CHECK : verifies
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
        datetime recording_started_at "nullable, video question timer anchor (starts on /videos/start/)"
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
        string video_key "confirmed storage key videos/<session>/<answer>.webm"
        float video_duration "nullable, seconds"
        bigint video_size "nullable, bytes"
        string video_upload_key "issued presigned key before confirm"
        datetime video_presigned_at "nullable"
        datetime created_at
        datetime updated_at
    }
    FRAUD_EVENT {
        bigint id PK
        bigint session_id FK
        string type "tab_hidden | window_blur | fullscreen_exit | paste | copy | contextmenu | typing_burst | fast_typing | no_face | multiple_faces | liveness_failed"
        datetime ts "candidate-reported or server-generated on liveness failure"
        json payload
        int weight "resolved server-side from type at write time"
        datetime created_at
    }
    LIVENESS_CHALLENGE {
        bigint id PK
        bigint session_id FK
        json steps "3 random distinct from blink/turn_left/turn_right/open_mouth"
        datetime expires_at "60s TTL"
        datetime used_at "nullable, single-use"
        datetime created_at
    }
    LIVENESS_CHECK {
        bigint id PK
        bigint session_id FK
        enum kind "start | video_section | challenge"
        bool passed "forced false when challenge invalid"
        json metrics "{no_face_ratio, max_faces, blinks, head_turns}"
        bigint challenge_id FK "nullable"
        json challenge_steps "issued steps snapshot"
        json steps_done
        json screenshot_keys "liveness/<session>/*.jpg"
        datetime created_at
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
- **Video storage & liveness (Sprint 4 decision).** Instead of a separate `VIDEO_ANSWER` table,
  video metadata (`video_key`, `video_duration`, `video_size`, `video_upload_key`,
  `video_presigned_at`) lives directly on `Answer`, keeping one answer row per `(session, question)`.
  Object storage is abstracted behind `S3Storage` (MinIO via `boto3`, active when `MINIO_ENDPOINT`
  is set) and `LocalStorage` (files under `MEDIA_ROOT/uploads/` served via signed short-lived Django
  views) with an identical interface.
  For video questions, the per-question timer stays frozen until `POST /api/session/videos/start/`
  sets `CandidateSession.recording_started_at`; an already presigned upload can still be confirmed
  up to 60 s past the recording deadline without auto-advancing the question.
  `LivenessChallenge` stores server-generated 3-step challenges (60 s TTL, single-use, order-checked),
  and `LivenessCheck` stores metrics, outcome, and screenshot keys. Any check saved with
  `passed=false` also records a `liveness_failed` fraud event (weight 8) server-side.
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
