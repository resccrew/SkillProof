import json
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from assessments.models import Assessment, Candidate, Invitation, Question, Section
from candidate_sessions.models import CandidateSession
from users.models import User

PASSWORD = "Sk1llProof!2026"


def make_hr_client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_session_client(token):
    client = APIClient()
    client.credentials(HTTP_X_SESSION_TOKEN=token)
    return client


def start(invitation, email=None):
    client = APIClient()
    resp = client.post(
        f"/api/invite/{invitation.token}/start/",
        {"name": "Jan", "email": email or invitation.candidate.email, "consent": True},
        format="json",
    )
    return resp


def rewind(session_id, **fields):
    """Move a session's timestamps into the past without going through save()."""
    CandidateSession.objects.filter(pk=session_id).update(**fields)


@pytest.fixture
def owner(db):
    return User.objects.create_user(email="hr@firma.pl", password=PASSWORD)


@pytest.fixture
def other(db):
    return User.objects.create_user(email="obcy@firma.pl", password=PASSWORD)


@pytest.fixture
def hr(owner):
    return make_hr_client(owner)


@pytest.fixture
def other_hr(other):
    return make_hr_client(other)


@pytest.fixture
def assessment(owner):
    return Assessment.objects.create(
        owner=owner,
        organization=owner.organization,
        title="Python Dev",
        time_limit_minutes=60,
    )


@pytest.fixture
def section(assessment):
    return Section.objects.create(assessment=assessment, title="Teoria", kind="text", order=0)


@pytest.fixture
def single_question(section):
    q = Question.objects.create(
        section=section,
        text="2+2?",
        type=Question.Type.SINGLE,
        points=2,
        order=0,
        time_limit_seconds=30,
    )
    q.variants.create(text="4", is_correct=True, order=0)
    q.variants.create(text="5", is_correct=False, order=1)
    return q


@pytest.fixture
def multiple_question(section):
    q = Question.objects.create(
        section=section,
        text="Wybierz liczby parzyste",
        type=Question.Type.MULTIPLE,
        points=3,
        order=1,
        time_limit_seconds=30,
    )
    q.variants.create(text="2", is_correct=True, order=0)
    q.variants.create(text="3", is_correct=False, order=1)
    q.variants.create(text="4", is_correct=True, order=2)
    return q


@pytest.fixture
def open_question(section):
    return Question.objects.create(
        section=section,
        text="Opisz REST.",
        type=Question.Type.OPEN,
        points=5,
        order=2,
        rubric=[{"criterion": "Poprawność", "max_points": 5}],
    )


@pytest.fixture
def questions(single_question, multiple_question, open_question):
    return [single_question, multiple_question, open_question]


@pytest.fixture
def make_invitation(assessment, owner):
    counter = {"n": 0}

    def _make():
        counter["n"] += 1
        candidate = Candidate.objects.create(
            organization=owner.organization,
            owner=owner,
            email=f"kandydat{counter['n']}@x.pl",
            name="Jan",
        )
        return Invitation.objects.create(assessment=assessment, candidate=candidate)

    return _make


@pytest.fixture
def invitation(make_invitation):
    return make_invitation()


@pytest.fixture
def started(invitation, questions):
    resp = start(invitation)
    assert resp.status_code == 201
    body = resp.json()
    token = body["session_token"]
    return token, make_session_client(token), body


# --- start / single-use ---


def test_start_requires_consent(invitation, questions):
    resp = APIClient().post(
        f"/api/invite/{invitation.token}/start/",
        {"name": "Jan", "email": invitation.candidate.email, "consent": False},
        format="json",
    )
    assert resp.status_code == 400


def test_start_creates_session_in_progress(started):
    token, client, body = started
    assert token
    assert body["session"]["status"] == "in_progress"


def test_start_sets_invitation_status_started(invitation, questions):
    start(invitation)
    invitation.refresh_from_db()
    assert invitation.status == Invitation.Status.STARTED


def test_start_is_single_use(invitation, questions):
    first = start(invitation)
    assert first.status_code == 201
    second = start(invitation)
    assert second.status_code == 409


def test_start_unknown_token_404(questions):
    resp = APIClient().post(
        "/api/invite/does-not-exist/start/",
        {"name": "Jan", "email": "jan@x.pl", "consent": True},
        format="json",
    )
    assert resp.status_code == 404


def test_start_expired_invitation_404(invitation, questions):
    invitation.expires_at = timezone.now() - timedelta(days=1)
    invitation.save(update_fields=["expires_at"])
    resp = start(invitation)
    assert resp.status_code == 404


# --- session state / navigation ---


def test_session_state_requires_token(started):
    resp = APIClient().get("/api/session/")
    assert resp.status_code == 401


def test_session_state_rejects_invalid_token(started):
    client = make_session_client("not-a-real-token")
    resp = client.get("/api/session/")
    assert resp.status_code == 401


def test_session_state_returns_current_question(started, single_question):
    _, client, _ = started
    body = client.get("/api/session/").json()
    assert body["current"]["question"]["id"] == single_question.id
    assert body["progress"] == {"answered": 0, "total": 3}


def test_session_state_never_exposes_is_correct(started):
    _, client, _ = started
    body = client.get("/api/session/").json()
    assert "is_correct" not in json.dumps(body)


def test_session_state_never_exposes_rubric_on_open_question(started):
    _, client, _ = started
    client.post("/api/session/advance/")
    client.post("/api/session/advance/")
    body = client.get("/api/session/").json()
    assert "rubric" not in body["current"]["question"]


def test_advance_locks_current_and_moves_to_next(started, single_question, multiple_question):
    _, client, _ = started
    body = client.post("/api/session/advance/").json()
    assert body["current"]["question"]["id"] == multiple_question.id


def test_cannot_go_back_to_a_locked_question(started, single_question):
    _, client, _ = started
    client.post("/api/session/advance/")
    resp = client.put(
        f"/api/session/answers/{single_question.id}/", {"variant_ids": [1]}, format="json"
    )
    assert resp.status_code == 409


def test_advance_past_last_question_submits_session(started):
    _, client, _ = started
    for _ in range(3):
        body = client.post("/api/session/advance/").json()
    assert body["status"] == "submitted"
    assert body["current"]["question"] is None


# --- autosave ---


def test_autosave_text_answer(started):
    invitation = Invitation.objects.first()
    section = invitation.assessment.sections.first()
    open_q = section.questions.filter(type=Question.Type.OPEN).first()
    _, client, _ = started
    client.post("/api/session/advance/")
    client.post("/api/session/advance/")
    resp = client.put(
        f"/api/session/answers/{open_q.id}/", {"text": "Moja odpowiedź"}, format="json"
    )
    assert resp.status_code == 200
    assert resp.json()["saved_answer"] == {"text": "Moja odpowiedź"}


def test_autosave_variant_ids(started, single_question):
    _, client, _ = started
    correct_id = single_question.variants.get(is_correct=True).id
    resp = client.put(
        f"/api/session/answers/{single_question.id}/",
        {"variant_ids": [correct_id]},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.json()["saved_answer"] == {"variant_ids": [correct_id]}


def test_autosave_rejects_non_current_question(started, multiple_question):
    _, client, _ = started
    resp = client.put(
        f"/api/session/answers/{multiple_question.id}/", {"variant_ids": [1]}, format="json"
    )
    assert resp.status_code == 409


def test_autosave_rejects_locked_question(started, single_question):
    _, client, _ = started
    client.put(f"/api/session/answers/{single_question.id}/", {"text": "x"}, format="json")
    client.post("/api/session/advance/")
    client.post("/api/session/advance/")
    client.post("/api/session/advance/")  # submits
    resp = client.put(f"/api/session/answers/{single_question.id}/", {"text": "y"}, format="json")
    assert resp.status_code == 409


# --- timers ---


def test_question_timer_expiry_auto_advances(started, single_question, multiple_question):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, question_started_at=timezone.now() - timedelta(seconds=31))
    state = client.get("/api/session/").json()
    assert state["current"]["question"]["id"] == multiple_question.id
    assert state["progress"]["answered"] == 1


def test_overall_assessment_time_limit_expires_session(started):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, started_at=timezone.now() - timedelta(minutes=61))
    state = client.get("/api/session/").json()
    assert state["status"] == "expired"


def test_section_timer_share_used_without_question_limit(owner, assessment):
    section = Section.objects.create(
        assessment=assessment, title="Bez limitu", kind="text", order=1, time_limit_minutes=1
    )
    q1 = Question.objects.create(
        section=section, text="A", type=Question.Type.OPEN, points=1, order=0
    )
    Question.objects.create(section=section, text="B", type=Question.Type.OPEN, points=1, order=1)
    candidate = Candidate.objects.create(
        organization=owner.organization, owner=owner, email="share@x.pl", name="Jan"
    )
    invitation = Invitation.objects.create(assessment=assessment, candidate=candidate)
    resp = start(invitation)
    body = resp.json()
    assert body["session"]["current"]["question"]["id"] == q1.id
    assert body["session"]["current"]["time_left_seconds"] in (29, 30)


def test_time_left_seconds_decreases_over_time(started):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, question_started_at=timezone.now() - timedelta(seconds=10))
    state = client.get("/api/session/").json()
    assert 0 < state["current"]["time_left_seconds"] <= 20


# --- heartbeat / resume ---


def test_heartbeat_returns_time_left_and_status(started):
    _, client, _ = started
    resp = client.post("/api/session/heartbeat/")
    assert resp.status_code == 200
    assert set(resp.json()) == {"time_left_seconds", "status"}
    assert resp.json()["status"] == "in_progress"


def test_missing_heartbeat_marks_session_interrupted(started):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, last_heartbeat_at=timezone.now() - timedelta(seconds=61))
    state = client.get("/api/session/").json()
    assert state["status"] == "interrupted"


def test_resume_after_interrupt_flips_back_to_in_progress(started):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, last_heartbeat_at=timezone.now() - timedelta(seconds=61))
    assert client.get("/api/session/").json()["status"] == "interrupted"
    resp = client.post("/api/session/heartbeat/")
    assert resp.json()["status"] == "in_progress"


def test_interrupted_session_reflects_on_invitation(started, hr, assessment):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rewind(session.id, last_heartbeat_at=timezone.now() - timedelta(seconds=61))
    client.get("/api/session/")
    invitations = hr.get("/api/invitations/").json()["results"]
    row = next(r for r in invitations if r["id"] == session.invitation_id)
    assert row["session_status"] == "interrupted"


# --- submit / grading ---


def answer_and_advance(client, question, payload=None):
    if payload is not None:
        client.put(f"/api/session/answers/{question.id}/", payload, format="json")
    return client.post("/api/session/advance/").json()


def test_submit_grades_single_question_correct(started, single_question, multiple_question):
    _, client, _ = started
    correct_single = single_question.variants.get(is_correct=True).id
    answer_and_advance(client, single_question, {"variant_ids": [correct_single]})
    client.post("/api/session/advance/")
    resp = client.post("/api/session/submit/").json()
    assert resp["status"] == "submitted"
    assert resp["closed_max_points"] == 5


def test_submit_grades_single_question_incorrect(started, single_question):
    _, client, _ = started
    wrong_id = single_question.variants.get(is_correct=False).id
    client.put(
        f"/api/session/answers/{single_question.id}/", {"variant_ids": [wrong_id]}, format="json"
    )
    client.post("/api/session/advance/")
    client.post("/api/session/advance/")
    resp = client.post("/api/session/submit/").json()
    assert resp["closed_points"] == 0


def test_submit_grades_multiple_all_correct_full_points(started, multiple_question):
    _, client, _ = started
    client.post("/api/session/advance/")
    correct_ids = list(
        multiple_question.variants.filter(is_correct=True).values_list("id", flat=True)
    )
    client.put(
        f"/api/session/answers/{multiple_question.id}/",
        {"variant_ids": correct_ids},
        format="json",
    )
    client.post("/api/session/advance/")
    resp = client.post("/api/session/submit/").json()
    assert resp["closed_points"] == 3


def test_submit_grades_multiple_partial_selection_gives_zero(started, multiple_question):
    _, client, _ = started
    client.post("/api/session/advance/")
    one_correct_id = multiple_question.variants.filter(is_correct=True).first().id
    client.put(
        f"/api/session/answers/{multiple_question.id}/",
        {"variant_ids": [one_correct_id]},
        format="json",
    )
    client.post("/api/session/advance/")
    resp = client.post("/api/session/submit/").json()
    assert resp["closed_points"] == 0


def test_submit_grades_multiple_extra_wrong_variant_gives_zero(started, multiple_question):
    _, client, _ = started
    client.post("/api/session/advance/")
    ids = list(multiple_question.variants.values_list("id", flat=True))
    client.put(f"/api/session/answers/{multiple_question.id}/", {"variant_ids": ids}, format="json")
    client.post("/api/session/advance/")
    resp = client.post("/api/session/submit/").json()
    assert resp["closed_points"] == 0


def test_submit_is_idempotent(started):
    _, client, _ = started
    first = client.post("/api/session/submit/").json()
    second = client.post("/api/session/submit/").json()
    assert first == second


def test_submit_sets_invitation_submitted(started, hr):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    client.post("/api/session/submit/")
    invitation = Invitation.objects.get(pk=session.invitation_id)
    assert invitation.status == Invitation.Status.SUBMITTED


# --- anti-fraud events / risk ---


def test_events_batch_stores_and_updates_risk(started):
    _, client, _ = started
    resp = client.post(
        "/api/session/events/",
        {"events": [{"type": "paste", "ts": timezone.now().isoformat()}]},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.json() == {"risk_score": 5, "risk_level": "low"}


def test_events_unknown_type_rejected(started):
    _, client, _ = started
    resp = client.post(
        "/api/session/events/",
        {"events": [{"type": "teleport", "ts": timezone.now().isoformat()}]},
        format="json",
    )
    assert resp.status_code == 400


def test_events_batch_over_100_rejected(started):
    _, client, _ = started
    events = [{"type": "copy", "ts": timezone.now().isoformat()} for _ in range(101)]
    resp = client.post("/api/session/events/", {"events": events}, format="json")
    assert resp.status_code == 400


def test_risk_level_low_under_10(started):
    _, client, _ = started
    resp = client.post(
        "/api/session/events/",
        {"events": [{"type": "window_blur", "ts": timezone.now().isoformat()}]},
        format="json",
    )
    assert resp.json()["risk_level"] == "low"


def test_risk_level_medium_between_10_and_24(started):
    _, client, _ = started
    events = [{"type": "paste", "ts": timezone.now().isoformat()} for _ in range(3)]
    resp = client.post("/api/session/events/", {"events": events}, format="json")
    assert resp.json() == {"risk_score": 15, "risk_level": "medium"}


def test_risk_level_high_at_or_above_25(started):
    _, client, _ = started
    events = [{"type": "paste", "ts": timezone.now().isoformat()} for _ in range(6)]
    resp = client.post("/api/session/events/", {"events": events}, format="json")
    assert resp.json() == {"risk_score": 30, "risk_level": "high"}


# --- HR read endpoints ---


def test_hr_sessions_list_for_assessment(started, hr, assessment):
    _, client, _ = started
    rows = hr.get(f"/api/assessments/{assessment.id}/sessions/").json()["results"]
    assert len(rows) == 1
    assert rows[0]["candidate"]["email"] == "kandydat1@x.pl"


def test_hr_session_detail_includes_answers_and_events(started, hr, single_question):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    correct_id = single_question.variants.get(is_correct=True).id
    client.put(
        f"/api/session/answers/{single_question.id}/", {"variant_ids": [correct_id]}, format="json"
    )
    client.post(
        "/api/session/events/",
        {"events": [{"type": "copy", "ts": timezone.now().isoformat()}]},
        format="json",
    )
    detail = hr.get(f"/api/sessions/{session.id}/").json()
    answer = next(a for a in detail["answers"] if a["question_id"] == single_question.id)
    assert answer["variant_ids"] == [correct_id]
    assert "points_awarded" in answer and "is_correct" not in answer
    assert detail["events"][0]["type"] == "copy"


def test_hr_sessions_list_org_isolation(started, other_hr, assessment):
    resp = other_hr.get(f"/api/assessments/{assessment.id}/sessions/")
    assert resp.status_code == 404


def test_hr_session_detail_org_isolation(started, other_hr):
    session = CandidateSession.objects.first()
    resp = other_hr.get(f"/api/sessions/{session.id}/")
    assert resp.status_code == 404


def test_invitations_list_includes_session_status_and_risk_level(started, hr):
    _, client, body = started
    session = CandidateSession.objects.get(session_token=body["session_token"])
    rows = hr.get("/api/invitations/").json()["results"]
    row = next(r for r in rows if r["id"] == session.invitation_id)
    assert row["session_status"] == "in_progress"
    assert row["risk_level"] == "low"


def test_invitations_list_session_status_null_without_session(hr, make_invitation):
    invitation = make_invitation()
    rows = hr.get("/api/invitations/").json()["results"]
    row = next(r for r in rows if r["id"] == invitation.id)
    assert row["session_status"] is None
    assert row["risk_level"] is None
