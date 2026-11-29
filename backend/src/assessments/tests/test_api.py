from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from assessments.models import Assessment, Invitation, Question, Section
from users.models import User

PASSWORD = "Sk1llProof!2026"


def make_client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def owner(db):
    return User.objects.create_user(email="hr@firma.pl", password=PASSWORD)


@pytest.fixture
def other(db):
    return User.objects.create_user(email="obcy@firma.pl", password=PASSWORD)


@pytest.fixture
def api(owner):
    return make_client(owner)


@pytest.fixture
def other_api(other):
    return make_client(other)


SINGLE = {
    "text": "2+2?",
    "type": "single",
    "points": 2,
    "variants": [{"text": "4", "is_correct": True}, {"text": "5", "is_correct": False}],
}
OPEN = {
    "text": "Opisz REST.",
    "type": "open",
    "points": 5,
    "rubric": [{"criterion": "Poprawność", "max_points": 5}],
}


@pytest.fixture
def assessment(api):
    return api.post("/api/assessments/", {"title": "Python Dev"}, format="json").json()


@pytest.fixture
def section(api, assessment):
    url = f"/api/assessments/{assessment['id']}/sections/"
    return api.post(url, {"title": "Teoria", "kind": "text"}, format="json").json()


@pytest.fixture
def question(api, section):
    return api.post(f"/api/sections/{section['id']}/questions/", SINGLE, format="json").json()


@pytest.fixture
def invitation(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    return api.post(url, {"email": "Jan@x.pl", "name": "Jan"}, format="json").json()


# --- auth / smoke ---


def test_requires_auth(db):
    assert APIClient().get("/api/assessments/").status_code == 401


def test_bearer_jwt_header_works(owner):
    client = APIClient()
    login = client.post(
        "/api/auth/login/", {"email": owner.email, "password": PASSWORD}, format="json"
    )
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.json()['access']}")
    assert client.get("/api/assessments/").status_code == 200


# --- assessments ---


def test_create_assessment_defaults(api, assessment):
    assert assessment["status"] == "draft"
    assert assessment["sections_count"] == 0
    assert set(assessment["grade_thresholds"]) == {"junior", "middle", "senior"}
    assert Assessment.objects.get(pk=assessment["id"]).owner.email == "hr@firma.pl"


def test_list_paginated_and_search(api):
    for title in ["Python Dev", "Java Dev", "Python Senior"]:
        api.post("/api/assessments/", {"title": title}, format="json")
    body = api.get("/api/assessments/").json()
    assert set(body) == {"count", "next", "previous", "results"}
    assert body["count"] == 3
    found = api.get("/api/assessments/?search=python").json()
    assert {a["title"] for a in found["results"]} == {"Python Dev", "Python Senior"}


def test_list_shows_only_own(api, other_api, assessment):
    assert other_api.get("/api/assessments/").json()["count"] == 0


def test_detail_includes_nested_sections(api, assessment, section, question):
    body = api.get(f"/api/assessments/{assessment['id']}/").json()
    assert body["sections_count"] == 1
    assert body["sections"][0]["questions"][0]["variants"][0]["text"] == "4"


def test_patch_and_delete_assessment(api, assessment):
    url = f"/api/assessments/{assessment['id']}/"
    assert api.patch(url, {"title": "Nowy"}, format="json").json()["title"] == "Nowy"
    assert api.delete(url).status_code == 204
    assert not Assessment.objects.exists()


@pytest.mark.parametrize(
    "thresholds",
    [
        {"junior": 70, "middle": 60, "senior": 80},
        {"junior": 10, "middle": 60, "senior": 101},
        {"junior": -1, "middle": 60, "senior": 80},
        {"junior": "abc", "middle": 60, "senior": 80},
        {"junior": 10, "middle": 60},
        {"junior": True, "middle": 60, "senior": 80},
    ],
)
def test_invalid_grade_thresholds(api, thresholds):
    resp = api.post(
        "/api/assessments/", {"title": "X", "grade_thresholds": thresholds}, format="json"
    )
    assert resp.status_code == 400
    assert "grade_thresholds" in resp.json()


def test_valid_grade_thresholds(api):
    thresholds = {"junior": 30, "middle": 30, "senior": 90.5}
    resp = api.post(
        "/api/assessments/", {"title": "X", "grade_thresholds": thresholds}, format="json"
    )
    assert resp.status_code == 201
    assert resp.json()["grade_thresholds"] == thresholds


def test_publish_requires_section_with_question(api, assessment, section):
    url = f"/api/assessments/{assessment['id']}/"
    resp = api.patch(url, {"status": "published"}, format="json")
    assert resp.status_code == 400
    assert "status" in resp.json()


def test_create_cannot_be_published(api):
    resp = api.post("/api/assessments/", {"title": "X", "status": "published"}, format="json")
    assert resp.status_code == 400


def test_publish_ok(api, assessment, question):
    url = f"/api/assessments/{assessment['id']}/"
    assert api.patch(url, {"status": "published"}, format="json").json()["status"] == "published"


def test_duplicate_deep_copy(api, assessment, section, question):
    api.post(f"/api/sections/{section['id']}/questions/", OPEN, format="json")
    api.patch(f"/api/assessments/{assessment['id']}/", {"status": "published"}, format="json")
    resp = api.post(f"/api/assessments/{assessment['id']}/duplicate/")
    assert resp.status_code == 201
    copy = resp.json()
    assert copy["id"] != assessment["id"]
    assert copy["title"] == "Python Dev (kopia)"
    assert copy["status"] == "draft"
    assert len(copy["sections"]) == 1
    new_section = copy["sections"][0]
    assert new_section["id"] != section["id"]
    q_single, q_open = new_section["questions"]
    assert q_single["id"] != question["id"]
    assert [v["text"] for v in q_single["variants"]] == ["4", "5"]
    assert q_open["rubric"] == OPEN["rubric"]
    # Editing the copy must not affect the original.
    api.patch(f"/api/questions/{q_single['id']}/", {"text": "zmienione"}, format="json")
    assert Question.objects.get(pk=question["id"]).text == "2+2?"
    assert Question.objects.count() == 4


# --- sections & questions ---


def test_section_crud(api, assessment, section):
    listed = api.get(f"/api/assessments/{assessment['id']}/sections/").json()
    assert listed["count"] == 1
    url = f"/api/sections/{section['id']}/"
    assert api.patch(url, {"kind": "video"}, format="json").json()["kind"] == "video"
    assert api.delete(url).status_code == 204
    assert not Section.objects.exists()


def test_create_open_question_with_rubric(api, section):
    resp = api.post(f"/api/sections/{section['id']}/questions/", OPEN, format="json")
    assert resp.status_code == 201
    assert resp.json()["rubric"] == OPEN["rubric"]
    assert resp.json()["variants"] == []


@pytest.mark.parametrize(
    "payload,field",
    [
        ({**SINGLE, "variants": [{"text": "a", "is_correct": True}]}, "variants"),
        ({**SINGLE, "variants": [{"text": "a"}, {"text": "b"}]}, "variants"),
        (
            {**SINGLE, "variants": [{"text": "a", "is_correct": True}] * 2},
            "variants",
        ),
        ({**SINGLE, "type": "multiple", "variants": [{"text": "a"}, {"text": "b"}]}, "variants"),
        ({**SINGLE, "points": 0}, "points"),
        ({**SINGLE, "rubric": [{"criterion": "x", "max_points": 1}]}, "rubric"),
        ({**OPEN, "variants": SINGLE["variants"]}, "variants"),
        ({**OPEN, "rubric": [{"criterion": "x", "max_points": 0}]}, "rubric"),
        ({**SINGLE, "type": "essay"}, "type"),
    ],
)
def test_question_validation(api, section, payload, field):
    resp = api.post(f"/api/sections/{section['id']}/questions/", payload, format="json")
    assert resp.status_code == 400
    assert field in resp.json()


def test_multiple_allows_several_correct(api, section):
    payload = {
        **SINGLE,
        "type": "multiple",
        "variants": [{"text": "a", "is_correct": True}, {"text": "b", "is_correct": True}],
    }
    resp = api.post(f"/api/sections/{section['id']}/questions/", payload, format="json")
    assert resp.status_code == 201


def test_patch_variants_replace_all(api, question):
    new = [
        {"text": "x", "is_correct": False},
        {"text": "y", "is_correct": False},
        {"text": "z", "is_correct": True},
    ]
    resp = api.patch(f"/api/questions/{question['id']}/", {"variants": new}, format="json")
    assert resp.status_code == 200
    assert [(v["text"], v["is_correct"]) for v in resp.json()["variants"]] == [
        ("x", False),
        ("y", False),
        ("z", True),
    ]
    assert Question.objects.get(pk=question["id"]).variants.count() == 3


def test_patch_without_variants_keeps_them(api, question):
    resp = api.patch(f"/api/questions/{question['id']}/", {"points": 3}, format="json")
    assert resp.status_code == 200
    assert len(resp.json()["variants"]) == 2


def test_patch_type_to_open_with_existing_variants_rejected(api, question):
    resp = api.patch(f"/api/questions/{question['id']}/", {"type": "open"}, format="json")
    assert resp.status_code == 400
    ok = api.patch(
        f"/api/questions/{question['id']}/", {"type": "open", "variants": []}, format="json"
    )
    assert ok.status_code == 200


def test_delete_question(api, section, question):
    assert api.delete(f"/api/questions/{question['id']}/").status_code == 204
    assert api.get(f"/api/sections/{section['id']}/questions/").json()["count"] == 0


# --- ownership isolation ---


def test_other_user_gets_404_everywhere(other_api, assessment, section, question, invitation):
    a, s, q = assessment["id"], section["id"], question["id"]
    get_urls = [
        f"/api/assessments/{a}/",
        f"/api/assessments/{a}/sections/",
        f"/api/assessments/{a}/invitations/",
        f"/api/sections/{s}/",
        f"/api/sections/{s}/questions/",
        f"/api/questions/{q}/",
    ]
    for url in get_urls:
        assert other_api.get(url).status_code == 404, url
    for url in [f"/api/assessments/{a}/", f"/api/sections/{s}/", f"/api/questions/{q}/"]:
        assert other_api.patch(url, {"title": "hack"}, format="json").status_code == 404
        assert other_api.delete(url).status_code == 404
    post_urls = [
        (f"/api/assessments/{a}/duplicate/", {}),
        (f"/api/assessments/{a}/sections/", {"title": "x"}),
        (f"/api/sections/{s}/questions/", SINGLE),
        (f"/api/assessments/{a}/invitations/", {"email": "a@b.pl"}),
    ]
    for url, data in post_urls:
        assert other_api.post(url, data, format="json").status_code == 404, url
    assert other_api.get("/api/invitations/").json()["count"] == 0
    assert Assessment.objects.count() == 1
    assert Invitation.objects.count() == 1


# --- invitations ---


def test_create_invitation(api, invitation):
    assert invitation["candidate"] == {"email": "jan@x.pl", "name": "Jan"}
    assert invitation["status"] == "invited"
    assert len(invitation["token"]) >= 32
    assert invitation["url"].endswith(f"/t/{invitation['token']}")
    assert invitation["expires_at"]


def test_invitation_tokens_unique(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    t1 = api.post(url, {"email": "a@x.pl"}, format="json").json()["token"]
    t2 = api.post(url, {"email": "a@x.pl"}, format="json").json()["token"]
    assert t1 != t2


def test_invitation_requires_valid_email(api, assessment):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    assert api.post(url, {"email": "nie-email"}, format="json").status_code == 400


def test_assessment_invitation_list(api, assessment, invitation):
    body = api.get(f"/api/assessments/{assessment['id']}/invitations/").json()
    assert body["count"] == 1
    assert body["results"][0]["token"] == invitation["token"]


def test_global_invitation_list_with_status_filter(api, assessment, invitation):
    url = f"/api/assessments/{assessment['id']}/invitations/"
    expired = api.post(url, {"email": "old@x.pl"}, format="json").json()
    Invitation.objects.filter(pk=expired["id"]).update(
        expires_at=timezone.now() - timedelta(days=1)
    )
    body = api.get("/api/invitations/").json()
    assert body["count"] == 2
    assert body["results"][0]["assessment_title"] == "Python Dev"
    invited = api.get("/api/invitations/?status=invited").json()["results"]
    assert [i["id"] for i in invited] == [invitation["id"]]
    exp = api.get("/api/invitations/?status=expired").json()["results"]
    assert [(i["id"], i["status"]) for i in exp] == [(expired["id"], "expired")]
    assert api.get("/api/invitations/?status=submitted").json()["count"] == 0


def test_public_invite(db, invitation):
    resp = APIClient().get(f"/api/invite/{invitation['token']}/")
    assert resp.status_code == 200
    assert resp.json() == {
        "assessment_title": "Python Dev",
        "time_limit_minutes": None,
        "status": "invited",
    }


def test_public_invite_does_not_leak(db, invitation, question):
    body = APIClient().get(f"/api/invite/{invitation['token']}/").content.decode()
    for secret in ["is_correct", "variants", "jan@x.pl", "hr@firma.pl", "2+2?", "token"]:
        assert secret not in body


def test_public_invite_ignores_invalid_bearer(db, invitation):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION="Bearer garbage")
    assert client.get(f"/api/invite/{invitation['token']}/").status_code == 200


def test_public_invite_unknown_token(db):
    assert APIClient().get("/api/invite/nope/").status_code == 404


def test_public_invite_expired(db, invitation):
    Invitation.objects.filter(pk=invitation["id"]).update(
        expires_at=timezone.now() - timedelta(minutes=1)
    )
    assert APIClient().get(f"/api/invite/{invitation['token']}/").status_code == 404


def test_deleting_assessment_cascades(api, assessment, question, invitation):
    api.delete(f"/api/assessments/{assessment['id']}/")
    assert not Question.objects.exists()
    assert not Invitation.objects.exists()
