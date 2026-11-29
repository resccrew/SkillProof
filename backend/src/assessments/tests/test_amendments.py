from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from assessments.models import Assessment, Candidate, Invitation
from users.models import Organization, User

PASSWORD = "Sk1llProof!2026"


def make_client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def org(db):
    return Organization.objects.create(name="Acme")


@pytest.fixture
def owner(org):
    return User.objects.create_user(email="hr@acme.pl", password=PASSWORD, organization=org)


@pytest.fixture
def colleague(org):
    return User.objects.create_user(email="colleague@acme.pl", password=PASSWORD, organization=org)


@pytest.fixture
def stranger(db):
    """A user in a different organization."""
    return User.objects.create_user(email="hr@inny.pl", password=PASSWORD)


@pytest.fixture
def api(owner):
    return make_client(owner)


@pytest.fixture
def colleague_api(colleague):
    return make_client(colleague)


@pytest.fixture
def stranger_api(stranger):
    return make_client(stranger)


@pytest.fixture
def assessment(api):
    return api.post("/api/assessments/", {"title": "Python Dev"}, format="json").json()


@pytest.fixture
def section(api, assessment):
    url = f"/api/assessments/{assessment['id']}/sections/"
    return api.post(url, {"title": "Teoria", "kind": "text"}, format="json").json()


# --- organization isolation (mandatory) ---


def test_colleague_in_same_organization_sees_assessment(colleague_api, assessment):
    resp = colleague_api.get(f"/api/assessments/{assessment['id']}/")
    assert resp.status_code == 200
    assert resp.json()["id"] == assessment["id"]

    listed = colleague_api.get("/api/assessments/").json()
    assert listed["count"] == 1


def test_stranger_in_other_organization_gets_404(stranger_api, assessment, section):
    assert stranger_api.get(f"/api/assessments/{assessment['id']}/").status_code == 404
    assert stranger_api.get(f"/api/sections/{section['id']}/").status_code == 404
    assert stranger_api.get("/api/assessments/").json()["count"] == 0


def test_candidates_scoped_to_organization(api, colleague_api, assessment, stranger_api):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    api.post(url, {"email": "kandydat@x.pl"}, format="json")
    assert Candidate.objects.filter(email="kandydat@x.pl").count() == 1

    # colleague can invite the same candidate within the org without a duplicate Candidate row
    colleague_assessment = colleague_api.post(
        "/api/assessments/", {"title": "Java Dev"}, format="json"
    ).json()
    colleague_api.post(
        f"/api/assessments/{colleague_assessment['id']}/invitations/",
        {"email": "kandydat@x.pl"},
        format="json",
    )
    assert Candidate.objects.filter(email="kandydat@x.pl").count() == 1

    assert stranger_api.get("/api/invitations/").json()["count"] == 0


# --- grade thresholds default ---


def test_default_grade_thresholds(assessment):
    assert assessment["grade_thresholds"] == {"junior": 50, "middle": 70, "senior": 85}


# --- question type video + time_limit_seconds ---


def test_create_video_question(api, section):
    payload = {"text": "Opisz projekt", "type": "video", "points": 3, "time_limit_seconds": 120}
    resp = api.post(f"/api/sections/{section['id']}/questions/", payload, format="json")
    assert resp.status_code == 201
    body = resp.json()
    assert body["type"] == "video"
    assert body["time_limit_seconds"] == 120
    assert body["variants"] == []
    assert body["rubric"] == []


def test_video_question_rejects_variants(api, section):
    payload = {
        "text": "Nagraj się",
        "type": "video",
        "points": 1,
        "variants": [{"text": "a", "is_correct": True}],
    }
    resp = api.post(f"/api/sections/{section['id']}/questions/", payload, format="json")
    assert resp.status_code == 400
    assert "variants" in resp.json()


def test_video_question_rejects_rubric(api, section):
    payload = {
        "text": "Nagraj się",
        "type": "video",
        "points": 1,
        "rubric": [{"criterion": "x", "max_points": 1}],
    }
    resp = api.post(f"/api/sections/{section['id']}/questions/", payload, format="json")
    assert resp.status_code == 400
    assert "rubric" in resp.json()


# --- reorder endpoints ---


def test_reorder_sections(api, assessment):
    url = f"/api/assessments/{assessment['id']}/sections/"
    s1 = api.post(url, {"title": "A"}, format="json").json()
    s2 = api.post(url, {"title": "B"}, format="json").json()
    s3 = api.post(url, {"title": "C"}, format="json").json()

    reorder_url = f"/api/assessments/{assessment['id']}/sections/reorder/"
    resp = api.post(reorder_url, {"ids": [s3["id"], s1["id"], s2["id"]]}, format="json")
    assert resp.status_code == 200
    ordered = [s["id"] for s in resp.json()]
    assert ordered == [s3["id"], s1["id"], s2["id"]]

    listed = api.get(url).json()["results"]
    assert [s["id"] for s in listed] == [s3["id"], s1["id"], s2["id"]]


def test_reorder_sections_rejects_mismatched_ids(api, assessment):
    url = f"/api/assessments/{assessment['id']}/sections/"
    s1 = api.post(url, {"title": "A"}, format="json").json()

    reorder_url = f"/api/assessments/{assessment['id']}/sections/reorder/"
    resp = api.post(reorder_url, {"ids": [s1["id"], 99999]}, format="json")
    assert resp.status_code == 400


def test_reorder_questions(api, section):
    url = f"/api/sections/{section['id']}/questions/"
    q1 = api.post(
        url, {"text": "1?", "type": "open", "points": 1}, format="json"
    ).json()
    q2 = api.post(
        url, {"text": "2?", "type": "open", "points": 1}, format="json"
    ).json()

    reorder_url = f"/api/sections/{section['id']}/questions/reorder/"
    resp = api.post(reorder_url, {"ids": [q2["id"], q1["id"]]}, format="json")
    assert resp.status_code == 200
    assert [q["id"] for q in resp.json()] == [q2["id"], q1["id"]]


def test_reorder_sections_other_organization_gets_404(stranger_api, assessment):
    reorder_url = f"/api/assessments/{assessment['id']}/sections/reorder/"
    assert stranger_api.post(reorder_url, {"ids": []}, format="json").status_code == 404


# --- invitations: e-mail, expiry, interrupted status, resend ---


def test_create_invitation_sends_email_and_reports_email_sent(api, assessment, mailoutbox):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    resp = api.post(url, {"email": "kandydat@x.pl", "name": "Jan"}, format="json")
    assert resp.status_code == 201
    body = resp.json()
    assert body["email_sent"] is True
    assert len(mailoutbox) == 1
    assert mailoutbox[0].to == ["kandydat@x.pl"]


def test_invitation_default_expiry_is_seven_days(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    resp = api.post(url, {"email": "kandydat@x.pl"}, format="json")
    invitation = Invitation.objects.get(pk=resp.json()["id"])
    delta = invitation.expires_at - timezone.now()
    assert timedelta(days=6, hours=23) < delta <= timedelta(days=7)


def test_invitation_custom_expires_in_days(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    resp = api.post(url, {"email": "kandydat@x.pl", "expires_in_days": 3}, format="json")
    invitation = Invitation.objects.get(pk=resp.json()["id"])
    delta = invitation.expires_at - timezone.now()
    assert timedelta(days=2, hours=23) < delta <= timedelta(days=3)


def test_invitation_expires_in_days_max_30(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    resp = api.post(url, {"email": "kandydat@x.pl", "expires_in_days": 31}, format="json")
    assert resp.status_code == 400


def test_invitation_resend_sends_new_email(api, assessment, mailoutbox):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    invitation = api.post(url, {"email": "kandydat@x.pl"}, format="json").json()
    assert len(mailoutbox) == 1

    resend = api.post(f"/api/invitations/{invitation['id']}/resend/")
    assert resend.status_code == 200
    assert resend.json()["email_sent"] is True
    assert len(mailoutbox) == 2


def test_invitation_resend_other_organization_gets_404(api, stranger_api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    invitation = api.post(url, {"email": "kandydat@x.pl"}, format="json").json()
    assert stranger_api.post(f"/api/invitations/{invitation['id']}/resend/").status_code == 404


def test_interrupted_status_is_shown_and_not_restartable(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    invitation = api.post(url, {"email": "kandydat@x.pl"}, format="json").json()
    Invitation.objects.filter(pk=invitation["id"]).update(status=Invitation.Status.INTERRUPTED)

    public = APIClient().get(f"/api/invite/{invitation['token']}/")
    assert public.status_code == 200
    assert public.json()["status"] == "interrupted"

    # token remains single-use: status is not reset by reading it again.
    again = APIClient().get(f"/api/invite/{invitation['token']}/")
    assert again.json()["status"] == "interrupted"


# --- delete last question of published assessment -> draft ---


def test_deleting_last_question_reverts_published_assessment_to_draft(api, assessment, section):
    question = api.post(
        f"/api/sections/{section['id']}/questions/",
        {"text": "1?", "type": "open", "points": 1},
        format="json",
    ).json()
    published = api.patch(
        f"/api/assessments/{assessment['id']}/", {"status": "published"}, format="json"
    ).json()
    assert published["status"] == "published"

    resp = api.delete(f"/api/questions/{question['id']}/")
    assert resp.status_code == 204
    assert Assessment.objects.get(pk=assessment["id"]).status == Assessment.Status.DRAFT


def test_deleting_one_of_several_questions_keeps_published(api, assessment, section):
    url = f"/api/sections/{section['id']}/questions/"
    q1 = api.post(url, {"text": "1?", "type": "open", "points": 1}, format="json").json()
    api.post(url, {"text": "2?", "type": "open", "points": 1}, format="json")
    api.patch(f"/api/assessments/{assessment['id']}/", {"status": "published"}, format="json")

    api.delete(f"/api/questions/{q1['id']}/")
    assert Assessment.objects.get(pk=assessment["id"]).status == Assessment.Status.PUBLISHED
