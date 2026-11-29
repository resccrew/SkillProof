import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from users.models import User

PASSWORD = "Sk1llProof!2026"


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def hr_user(db):
    return User.objects.create_user(email="hr@firma.pl", password=PASSWORD, company="Firma")


@pytest.mark.django_db
def test_health(client):
    assert client.get(reverse("health")).json() == {"status": "ok"}


@pytest.mark.django_db
def test_register_returns_tokens_and_creates_hr(client):
    resp = client.post(
        reverse("auth-register"),
        {"email": "New@Firma.pl", "password": PASSWORD, "company": "Firma"},
        format="json",
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["access"] and body["refresh"]
    assert body["user"]["email"] == "new@firma.pl"
    assert body["user"]["role"] == "hr"
    assert "password" not in body["user"]


@pytest.mark.django_db
def test_register_rejects_duplicate_email(client, hr_user):
    resp = client.post(
        reverse("auth-register"), {"email": "HR@firma.pl", "password": PASSWORD}, format="json"
    )
    assert resp.status_code == 400
    assert "email" in resp.json()


@pytest.mark.django_db
def test_register_rejects_weak_password(client):
    resp = client.post(
        reverse("auth-register"), {"email": "a@firma.pl", "password": "12345678"}, format="json"
    )
    assert resp.status_code == 400


@pytest.mark.django_db
def test_register_cannot_escalate_role(client):
    resp = client.post(
        reverse("auth-register"),
        {"email": "x@firma.pl", "password": PASSWORD, "role": "admin"},
        format="json",
    )
    assert resp.status_code == 201
    assert User.objects.get(email="x@firma.pl").role == User.Role.HR


@pytest.mark.django_db
def test_login_refresh_and_me(client, hr_user):
    resp = client.post(
        reverse("auth-login"), {"email": "hr@firma.pl", "password": PASSWORD}, format="json"
    )
    assert resp.status_code == 200
    tokens = resp.json()

    refreshed = client.post(reverse("auth-refresh"), {"refresh": tokens["refresh"]}, format="json")
    assert refreshed.status_code == 200
    assert refreshed.json()["access"]

    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    me = client.get(reverse("auth-me"))
    assert me.status_code == 200
    assert me.json()["email"] == "hr@firma.pl"


@pytest.mark.django_db
def test_login_wrong_password(client, hr_user):
    resp = client.post(
        reverse("auth-login"), {"email": "hr@firma.pl", "password": "wrong"}, format="json"
    )
    assert resp.status_code == 401


@pytest.mark.django_db
def test_me_requires_auth(client):
    assert client.get(reverse("auth-me")).status_code == 401


@pytest.mark.django_db
def test_login_is_rate_limited(client, hr_user, settings):
    from users.throttles import AuthRateThrottle

    rates = {**AuthRateThrottle.THROTTLE_RATES, "auth": "3/min"}
    AuthRateThrottle.THROTTLE_RATES = rates
    try:
        codes = [
            client.post(
                reverse("auth-login"), {"email": "hr@firma.pl", "password": "x"}, format="json"
            ).status_code
            for _ in range(4)
        ]
    finally:
        AuthRateThrottle.THROTTLE_RATES = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    assert codes[:3] == [401, 401, 401]
    assert codes[3] == 429
