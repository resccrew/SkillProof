from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from assessments.models import Assessment, Candidate, Invitation, Question, Section
from candidate_sessions.models import Answer, CandidateSession, LivenessChallenge
from storage.backends import LocalStorage
from users.models import User

PASSWORD = "Sk1llProof!2026"
VALID_METRICS = {"no_face_ratio": 0.05, "max_faces": 1, "blinks": 3, "head_turns": 2}


def make_hr_client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_session_client(token):
    client = APIClient()
    client.credentials(HTTP_X_SESSION_TOKEN=token)
    return client


def start_session(invitation):
    client = APIClient()
    resp = client.post(
        f"/api/invite/{invitation.token}/start/",
        {"name": "Anna", "email": invitation.candidate.email, "consent": True},
        format="json",
    )
    assert resp.status_code == 201
    return resp.data["session_token"], resp.data["session"]


@pytest.fixture
def local_media(tmp_path, settings):
    settings.MEDIA_ROOT = str(tmp_path)
    settings.MINIO_ENDPOINT = ""
    return LocalStorage()


@pytest.fixture
def owner(db):
    return User.objects.create_user(email="hr@video.pl", password=PASSWORD, company="VideoOrg")


@pytest.fixture
def colleague(owner):
    return User.objects.create_user(
        email="colleague@video.pl", password=PASSWORD, organization=owner.organization
    )


@pytest.fixture
def other_owner(db):
    return User.objects.create_user(email="hr@other.pl", password=PASSWORD, company="OtherOrg")


@pytest.fixture
def hr(owner):
    return make_hr_client(owner)


@pytest.fixture
def other_hr(other_owner):
    return make_hr_client(other_owner)


@pytest.fixture
def assessment(owner):
    return Assessment.objects.create(
        owner=owner,
        organization=owner.organization,
        title="Video Assessment",
        time_limit_minutes=30,
    )


@pytest.fixture
def video_section(assessment):
    return Section.objects.create(assessment=assessment, title="Wideo", kind="video", order=0)


@pytest.fixture
def video_question(video_section):
    return Question.objects.create(
        section=video_section,
        text="Opowiedz o swoim projekcie.",
        type=Question.Type.VIDEO,
        points=5,
        order=0,
        time_limit_seconds=60,
    )


@pytest.fixture
def invitation(assessment, owner, video_question):
    candidate = Candidate.objects.create(
        owner=owner,
        organization=owner.organization,
        email="kandydat@example.com",
        name="Anna Nowak",
    )
    return Invitation.objects.create(assessment=assessment, candidate=candidate)


def make_second_invitation(assessment, owner, email="drugi@example.com"):
    candidate = Candidate.objects.create(
        owner=owner,
        organization=owner.organization,
        email=email,
        name="Drugi",
    )
    return Invitation.objects.create(assessment=assessment, candidate=candidate)


# --- Video presign, upload, confirm roundtrip & validation ---


@pytest.mark.django_db
def test_video_presign_upload_confirm_roundtrip(
    client, hr, invitation, video_question, local_media
):
    token, state = start_session(invitation)
    api = make_session_client(token)

    start_resp = api.post(
        "/api/session/videos/start/", {"question_id": video_question.id}, format="json"
    )
    assert start_resp.status_code == 200

    presign_resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 128},
        format="json",
    )
    assert presign_resp.status_code == 200
    answer_id = presign_resp.data["answer_id"]
    assert presign_resp.data["method"] == "PUT"
    assert presign_resp.data["headers"]["Content-Type"] == "video/webm"
    assert presign_resp.data["expires_in"] > 0

    payload = b"webm-binary-content"
    put_resp = client.put(presign_resp.data["upload_url"], data=payload, content_type="video/webm")
    assert put_resp.status_code == 204

    confirm_resp = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 14.5}, format="json"
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.data["video_key"] == f"videos/{state['id']}/{answer_id}.webm"
    assert confirm_resp.data["duration_seconds"] == 14.5
    assert confirm_resp.data["size"] == len(payload)

    state_resp = api.get("/api/session/")
    assert state_resp.data["saved_answer"] == {
        "video": {"duration_seconds": 14.5, "size": len(payload)}
    }

    url_resp = hr.get(f"/api/answers/{answer_id}/video-url/")
    assert url_resp.status_code == 200
    assert url_resp.data["expires_in"] == 600
    dl = client.get(url_resp.data["url"])
    assert dl.status_code == 200
    assert b"".join(dl.streaming_content) == payload


@pytest.mark.django_db
@pytest.mark.parametrize("bad_type", ["video/mp4", "image/jpeg", "video/webm;codecs=vp8"])
def test_video_presign_rejects_non_webm_content_type(
    invitation, video_question, local_media, bad_type
):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": bad_type, "size": 100},
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_video_presign_rejects_size_over_100mb(invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {
            "question_id": video_question.id,
            "content_type": "video/webm",
            "size": 100 * 1024 * 1024 + 1,
        },
        format="json",
    )
    assert resp.status_code == 413


@pytest.mark.django_db
def test_video_presign_allows_exact_100mb(invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {
            "question_id": video_question.id,
            "content_type": "video/webm",
            "size": 100 * 1024 * 1024,
        },
        format="json",
    )
    assert resp.status_code == 200


@pytest.mark.django_db
def test_video_presign_rejects_zero_size(invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 0},
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_video_presign_rejects_non_current_question(
    invitation, video_section, video_question, local_media
):
    second = Question.objects.create(
        section=video_section,
        text="Drugie pytanie wideo",
        type=Question.Type.VIDEO,
        points=5,
        order=1,
        time_limit_seconds=60,
    )
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": second.id, "content_type": "video/webm", "size": 100},
        format="json",
    )
    assert resp.status_code == 409


@pytest.mark.django_db
def test_video_presign_rejects_non_video_question(assessment, owner, local_media):
    text_section = Section.objects.create(
        assessment=assessment, title="Tekst", kind="text", order=0
    )
    open_q = Question.objects.create(
        section=text_section, text="Opisz GIL", type=Question.Type.OPEN, points=5, order=0
    )
    inv = make_second_invitation(assessment, owner, "text@example.com")
    token, _ = start_session(inv)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": open_q.id, "content_type": "video/webm", "size": 100},
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_video_presign_rejects_after_recording_deadline(invitation, video_question, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    # Rewind recording_started_at past the 60s limit
    CandidateSession.objects.filter(pk=state["id"]).update(
        recording_started_at=timezone.now() - timedelta(seconds=65)
    )
    resp = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 100},
        format="json",
    )
    assert resp.status_code == 409


@pytest.mark.django_db
def test_video_confirm_missing_upload_returns_400(invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 100},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    resp = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 5}, format="json"
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_video_confirm_is_idempotent(client, invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    client.put(presign.data["upload_url"], data=b"video-data", content_type="video/webm")

    first = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 10}, format="json"
    )
    second = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 99}, format="json"
    )
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.data == first.data


@pytest.mark.django_db
def test_video_confirm_other_session_answer_returns_404(
    assessment, owner, invitation, video_question, local_media
):
    token_a, _ = start_session(invitation)
    api_a = make_session_client(token_a)
    presign = api_a.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    answer_id = presign.data["answer_id"]

    inv_b = make_second_invitation(assessment, owner, "other_cand@example.com")
    token_b, _ = start_session(inv_b)
    api_b = make_session_client(token_b)
    resp = api_b.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 5}, format="json"
    )
    assert resp.status_code == 404


@pytest.mark.django_db
def test_video_confirm_rejects_without_prior_presign(invitation, video_question, local_media):
    token, state = start_session(invitation)
    answer = Answer.objects.create(session_id=state["id"], question=video_question)
    api = make_session_client(token)
    resp = api.post(
        f"/api/session/videos/{answer.id}/confirm/", {"duration_seconds": 5}, format="json"
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_video_confirm_rejects_oversized_file(settings, invitation, video_question, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 10},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    answer = Answer.objects.get(pk=answer_id)
    local_media.write(answer.video_upload_key, b"x" * 20)
    settings.VIDEO_MAX_UPLOAD_BYTES = 10

    resp = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 5}, format="json"
    )
    assert resp.status_code == 413


# --- Video clock freeze, start, grace period, and submit (Amendments 1 & 2) ---


@pytest.mark.django_db
def test_video_clock_frozen_before_start(invitation, video_question, local_media):
    token, state = start_session(invitation)
    assert state["current"]["time_left_seconds"] == 60

    # Even 10 minutes later, question_started_at does not tick down a video question
    CandidateSession.objects.filter(pk=state["id"]).update(
        question_started_at=timezone.now() - timedelta(minutes=10)
    )
    api = make_session_client(token)
    resp = api.get("/api/session/")
    assert resp.status_code == 200
    assert resp.data["status"] == "in_progress"
    assert resp.data["current"]["question"]["id"] == video_question.id
    assert resp.data["current"]["time_left_seconds"] == 60


@pytest.mark.django_db
def test_video_start_starts_countdown_and_is_idempotent(invitation, video_question, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)

    r1 = api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    assert r1.status_code == 200
    started = CandidateSession.objects.get(pk=state["id"]).recording_started_at
    assert started is not None

    past = timezone.now() - timedelta(seconds=20)
    CandidateSession.objects.filter(pk=state["id"]).update(recording_started_at=past)

    r2 = api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    assert r2.status_code == 200
    assert CandidateSession.objects.get(pk=state["id"]).recording_started_at == past
    assert 38 <= r2.data["current"]["time_left_seconds"] <= 41


@pytest.mark.django_db
def test_video_start_rejects_non_current_question(
    invitation, video_section, video_question, local_media
):
    second = Question.objects.create(
        section=video_section,
        text="Q2",
        type=Question.Type.VIDEO,
        points=5,
        order=1,
        time_limit_seconds=60,
    )
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post("/api/session/videos/start/", {"question_id": second.id}, format="json")
    assert resp.status_code == 409


@pytest.mark.django_db
def test_video_start_rejects_non_video_question(assessment, owner, local_media):
    text_section = Section.objects.create(assessment=assessment, title="T", kind="text", order=0)
    open_q = Question.objects.create(
        section=text_section, text="Open", type=Question.Type.OPEN, points=2, order=0
    )
    inv = make_second_invitation(assessment, owner, "nonvid@example.com")
    token, _ = start_session(inv)
    api = make_session_client(token)
    resp = api.post("/api/session/videos/start/", {"question_id": open_q.id}, format="json")
    assert resp.status_code == 400


@pytest.mark.django_db
def test_overall_assessment_limit_expires_frozen_video_question(
    invitation, video_question, local_media
):
    token, state = start_session(invitation)
    CandidateSession.objects.filter(pk=state["id"]).update(
        started_at=timezone.now() - timedelta(minutes=35)
    )
    api = make_session_client(token)
    resp = api.get("/api/session/")
    assert resp.status_code == 200
    assert resp.data["status"] == "expired"


@pytest.mark.django_db
def test_video_auto_advances_after_deadline_without_pending_upload(
    invitation, video_section, video_question, local_media
):
    second = Question.objects.create(
        section=video_section,
        text="Q2",
        type=Question.Type.VIDEO,
        points=5,
        order=1,
        time_limit_seconds=45,
    )
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    CandidateSession.objects.filter(pk=state["id"]).update(
        recording_started_at=timezone.now() - timedelta(seconds=65)
    )
    resp = api.get("/api/session/")
    assert resp.status_code == 200
    assert resp.data["current"]["question"]["id"] == second.id
    assert resp.data["current"]["time_left_seconds"] == 45


@pytest.mark.django_db
def test_video_does_not_auto_advance_while_upload_pending_in_grace(
    invitation, video_section, video_question, local_media
):
    Question.objects.create(
        section=video_section,
        text="Q2",
        type=Question.Type.VIDEO,
        points=5,
        order=1,
        time_limit_seconds=45,
    )
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    # 30s past the 60s deadline (inside 60s grace window)
    CandidateSession.objects.filter(pk=state["id"]).update(
        recording_started_at=timezone.now() - timedelta(seconds=90)
    )
    resp = api.get("/api/session/")
    assert resp.status_code == 200
    assert resp.data["current"]["question"]["id"] == video_question.id
    assert resp.data["current"]["time_left_seconds"] == 0


@pytest.mark.django_db
def test_video_confirm_succeeds_after_deadline_within_grace(
    client, invitation, video_question, local_media
):
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    client.put(presign.data["upload_url"], data=b"late-but-within-grace", content_type="video/webm")

    # 45s past the 60s deadline (within 60s grace)
    CandidateSession.objects.filter(pk=state["id"]).update(
        recording_started_at=timezone.now() - timedelta(seconds=105)
    )
    confirm = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 60}, format="json"
    )
    assert confirm.status_code == 200
    assert confirm.data["size"] == len(b"late-but-within-grace")


@pytest.mark.django_db
def test_video_confirm_rejected_after_grace_expires(
    client, invitation, video_question, local_media
):
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    client.put(presign.data["upload_url"], data=b"too-late", content_type="video/webm")

    # 65s past the 60s deadline (beyond 60s grace)
    CandidateSession.objects.filter(pk=state["id"]).update(
        recording_started_at=timezone.now() - timedelta(seconds=125)
    )
    confirm = api.post(
        f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 60}, format="json"
    )
    assert confirm.status_code == 409


@pytest.mark.django_db
def test_submit_with_unconfirmed_upload_keeps_question_unanswered(
    hr, invitation, video_question, local_media
):
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    submit_resp = api.post("/api/session/submit/")
    assert submit_resp.status_code == 200
    assert submit_resp.data["status"] == "submitted"

    detail = hr.get(f"/api/sessions/{state['id']}/")
    assert detail.status_code == 200
    assert detail.data["answers"][0]["video"] is None


@pytest.mark.django_db
def test_advance_resets_recording_clock_for_next_video_question(
    invitation, video_section, video_question, local_media
):
    second = Question.objects.create(
        section=video_section,
        text="Q2",
        type=Question.Type.VIDEO,
        points=5,
        order=1,
        time_limit_seconds=90,
    )
    token, state = start_session(invitation)
    api = make_session_client(token)
    api.post("/api/session/videos/start/", {"question_id": video_question.id}, format="json")
    adv = api.post("/api/session/advance/")
    assert adv.status_code == 200
    assert adv.data["current"]["question"]["id"] == second.id
    assert adv.data["current"]["time_left_seconds"] == 90
    assert CandidateSession.objects.get(pk=state["id"]).recording_started_at is None


# --- Liveness challenge, screenshot presign, liveness post, auto fraud event ---


@pytest.mark.django_db
def test_liveness_challenge_returns_three_distinct_valid_steps(invitation, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post("/api/session/liveness/challenge/")
    assert resp.status_code == 201
    steps = resp.data["steps"]
    assert len(steps) == 3
    assert len(set(steps)) == 3
    assert set(steps).issubset({"blink", "turn_left", "turn_right", "open_mouth"})
    assert resp.data["expires_in"] == 60
    assert isinstance(resp.data["challenge_id"], int)


@pytest.mark.django_db
@pytest.mark.parametrize("kind", ["start", "video"])
def test_liveness_screenshot_presign_and_upload(client, invitation, local_media, kind):
    token, state = start_session(invitation)
    api = make_session_client(token)
    resp = api.post("/api/session/liveness/screenshot/presign/", {"kind": kind}, format="json")
    assert resp.status_code == 200
    assert resp.data["method"] == "PUT"
    assert resp.data["headers"]["Content-Type"] == "image/jpeg"
    assert resp.data["key"].startswith(f"liveness/{state['id']}/{kind}-")
    assert resp.data["key"].endswith(".jpg")

    put_ok = client.put(resp.data["upload_url"], data=b"\xff\xd8\xff", content_type="image/jpeg")
    assert put_ok.status_code == 204
    assert local_media.exists(resp.data["key"])

    put_big = client.put(
        resp.data["upload_url"], data=b"0" * (2 * 1024 * 1024 + 1), content_type="image/jpeg"
    )
    assert put_big.status_code == 413


@pytest.mark.django_db
def test_liveness_screenshot_presign_rejects_invalid_kind(invitation, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post("/api/session/liveness/screenshot/presign/", {"kind": "other"}, format="json")
    assert resp.status_code == 400


@pytest.mark.django_db
def test_liveness_challenge_passes_with_exact_order(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    ch = api.post("/api/session/liveness/challenge/").data

    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": ch["steps"],
        },
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["passed"] is True
    assert resp.data["challenge_steps"] == ch["steps"]
    session = CandidateSession.objects.get(pk=state["id"])
    assert session.risk_score == 0
    assert session.events.count() == 0


@pytest.mark.django_db
def test_liveness_challenge_wrong_order_forces_passed_false_and_logs_event(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    ch = api.post("/api/session/liveness/challenge/").data

    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": list(reversed(ch["steps"])),
        },
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["passed"] is False
    session = CandidateSession.objects.get(pk=state["id"])
    assert session.risk_score == 8
    assert list(session.events.values_list("type", "weight")) == [("liveness_failed", 8)]


@pytest.mark.django_db
def test_liveness_challenge_reuse_forces_passed_false(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    ch = api.post("/api/session/liveness/challenge/").data

    first = api.post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": ch["steps"],
        },
        format="json",
    )
    assert first.data["passed"] is True

    second = api.post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": ch["steps"],
        },
        format="json",
    )
    assert second.status_code == 201
    assert second.data["passed"] is False
    session = CandidateSession.objects.get(pk=state["id"])
    assert session.risk_score == 8


@pytest.mark.django_db
def test_liveness_challenge_expired_forces_passed_false(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    ch = api.post("/api/session/liveness/challenge/").data
    LivenessChallenge.objects.filter(pk=ch["challenge_id"]).update(
        expires_at=timezone.now() - timedelta(seconds=5)
    )

    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": ch["steps"],
        },
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["passed"] is False
    assert CandidateSession.objects.get(pk=state["id"]).risk_score == 8


@pytest.mark.django_db
def test_liveness_challenge_other_session_forces_passed_false(
    assessment, owner, invitation, local_media
):
    token_a, _ = start_session(invitation)
    ch = make_session_client(token_a).post("/api/session/liveness/challenge/").data

    inv_b = make_second_invitation(assessment, owner, "session_b@example.com")
    token_b, state_b = start_session(inv_b)
    resp = make_session_client(token_b).post(
        "/api/session/liveness/",
        {
            "kind": "challenge",
            "passed": True,
            "metrics": VALID_METRICS,
            "challenge_id": ch["challenge_id"],
            "steps_done": ch["steps"],
        },
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["passed"] is False
    assert CandidateSession.objects.get(pk=state_b["id"]).risk_score == 8


@pytest.mark.django_db
def test_liveness_start_failed_records_liveness_failed_event(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "start",
            "passed": False,
            "metrics": {"no_face_ratio": 0.9, "max_faces": 0, "blinks": 0, "head_turns": 0},
        },
        format="json",
    )
    assert resp.status_code == 201
    assert resp.data["passed"] is False
    session = CandidateSession.objects.get(pk=state["id"])
    assert session.risk_score == 8
    assert session.events.filter(type="liveness_failed", weight=8).count() == 1


@pytest.mark.django_db
def test_liveness_rejects_cross_session_screenshot_key(invitation, local_media):
    token, state = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "start",
            "passed": True,
            "metrics": VALID_METRICS,
            "screenshot_keys": [f"liveness/{state['id'] + 999}/start-abc.jpg"],
        },
        format="json",
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_liveness_rejects_invalid_metrics_ratio(invitation, local_media):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    resp = api.post(
        "/api/session/liveness/",
        {
            "kind": "start",
            "passed": True,
            "metrics": {"no_face_ratio": 1.5, "max_faces": 1, "blinks": 1, "head_turns": 0},
        },
        format="json",
    )
    assert resp.status_code == 400


# --- Fraud weights ---


@pytest.mark.django_db
def test_fraud_weights_for_no_face_multiple_faces_and_liveness_failed(invitation):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    now = timezone.now().isoformat()

    r1 = api.post(
        "/api/session/events/",
        {
            "events": [
                {"type": "no_face", "ts": now},
                {"type": "multiple_faces", "ts": now},
            ]
        },
        format="json",
    )
    assert r1.status_code == 200
    assert r1.data == {"risk_score": 10, "risk_level": "medium"}

    r2 = api.post(
        "/api/session/events/",
        {
            "events": [
                {"type": "liveness_failed", "ts": now},
                {"type": "liveness_failed", "ts": now},
            ]
        },
        format="json",
    )
    assert r2.status_code == 200
    assert r2.data == {"risk_score": 26, "risk_level": "high"}


# --- HR endpoints: video-url, session detail with liveness, video, variant_texts ---


@pytest.mark.django_db
def test_hr_answer_video_url_org_isolation_and_colleague_access(
    client, hr, colleague, other_hr, invitation, video_question, local_media
):
    token, _ = start_session(invitation)
    api = make_session_client(token)
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": video_question.id, "content_type": "video/webm", "size": 30},
        format="json",
    )
    answer_id = presign.data["answer_id"]
    client.put(presign.data["upload_url"], data=b"video-bytes", content_type="video/webm")
    api.post(f"/api/session/videos/{answer_id}/confirm/", {"duration_seconds": 12}, format="json")

    assert hr.get(f"/api/answers/{answer_id}/video-url/").status_code == 200
    assert make_hr_client(colleague).get(f"/api/answers/{answer_id}/video-url/").status_code == 200
    assert other_hr.get(f"/api/answers/{answer_id}/video-url/").status_code == 404
    assert APIClient().get(f"/api/answers/{answer_id}/video-url/").status_code == 401


@pytest.mark.django_db
def test_hr_answer_video_url_404_when_no_video(hr, invitation, video_question, local_media):
    token, state = start_session(invitation)
    answer = Answer.objects.create(session_id=state["id"], question=video_question)
    assert hr.get(f"/api/answers/{answer.id}/video-url/").status_code == 404


@pytest.mark.django_db
def test_hr_session_detail_liveness_screenshots_video_and_variant_texts(
    client, hr, owner, assessment, local_media
):
    text_sec = Section.objects.create(assessment=assessment, title="Tekst", kind="text", order=0)
    closed_q = Question.objects.create(
        section=text_sec,
        text="Które języki są statycznie typowane?",
        type=Question.Type.MULTIPLE,
        points=4,
        order=0,
    )
    v_go = closed_q.variants.create(text="Go", is_correct=True, order=0)
    v_py = closed_q.variants.create(text="Python", is_correct=False, order=1)
    v_rs = closed_q.variants.create(text="Rust", is_correct=True, order=2)

    vid_sec = Section.objects.create(assessment=assessment, title="Wideo", kind="video", order=1)
    vid_q = Question.objects.create(
        section=vid_sec,
        text="Dlaczego nasza firma?",
        type=Question.Type.VIDEO,
        points=5,
        order=0,
        time_limit_seconds=60,
    )

    inv = make_second_invitation(assessment, owner, "full@example.com")
    token, state = start_session(inv)
    api = make_session_client(token)

    # Answer closed question
    api.put(
        f"/api/session/answers/{closed_q.id}/",
        {"variant_ids": [v_go.id, v_rs.id]},
        format="json",
    )
    api.post("/api/session/advance/")

    # Liveness screenshot + check
    shot = api.post("/api/session/liveness/screenshot/presign/", {"kind": "start"}, format="json")
    client.put(shot.data["upload_url"], data=b"jpeg-bytes", content_type="image/jpeg")
    api.post(
        "/api/session/liveness/",
        {
            "kind": "video_section",
            "passed": True,
            "metrics": VALID_METRICS,
            "screenshot_keys": [shot.data["key"]],
        },
        format="json",
    )

    # Record and confirm video answer
    api.post("/api/session/videos/start/", {"question_id": vid_q.id}, format="json")
    presign = api.post(
        "/api/session/videos/presign/",
        {"question_id": vid_q.id, "content_type": "video/webm", "size": 50},
        format="json",
    )
    vid_answer_id = presign.data["answer_id"]
    client.put(presign.data["upload_url"], data=b"webm-bytes", content_type="video/webm")
    api.post(
        f"/api/session/videos/{vid_answer_id}/confirm/", {"duration_seconds": 25}, format="json"
    )
    api.post("/api/session/submit/")

    detail = hr.get(f"/api/sessions/{state['id']}/")
    assert detail.status_code == 200
    answers = detail.data["answers"]
    assert len(answers) == 2

    closed_row = answers[0]
    assert closed_row["variant_ids"] == [v_go.id, v_rs.id]
    assert closed_row["variant_texts"] == ["Go", "Rust"]
    assert v_py.text not in closed_row["variant_texts"]
    assert closed_row["video"] is None

    video_row = answers[1]
    assert video_row["id"] == vid_answer_id
    assert video_row["variant_texts"] == []
    assert video_row["video"] == {"duration_seconds": 25.0, "size": len(b"webm-bytes")}

    liveness = detail.data["liveness"]
    assert len(liveness) == 1
    assert liveness[0]["kind"] == "video_section"
    assert liveness[0]["passed"] is True
    assert liveness[0]["metrics"] == VALID_METRICS
    assert len(liveness[0]["screenshot_urls"]) == 1
    shot_dl = client.get(liveness[0]["screenshot_urls"][0])
    assert shot_dl.status_code == 200
    assert b"".join(shot_dl.streaming_content) == b"jpeg-bytes"
