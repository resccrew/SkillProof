import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from users.models import Organization, User

PASSWORD = "Sk1llProof!2026"


@pytest.mark.django_db
def test_register_creates_organization_named_after_company():
    client = APIClient()
    resp = client.post(
        reverse("auth-register"),
        {"email": "hr@firma.pl", "password": PASSWORD, "company": "Firma SA"},
        format="json",
    )
    assert resp.status_code == 201
    org = resp.json()["user"]["organization"]
    assert org["name"] == "Firma SA"
    user = User.objects.get(email="hr@firma.pl")
    assert user.organization_id == org["id"]


@pytest.mark.django_db
def test_register_without_company_falls_back_to_email_domain():
    client = APIClient()
    resp = client.post(
        reverse("auth-register"),
        {"email": "hr@acme.io", "password": PASSWORD},
        format="json",
    )
    assert resp.status_code == 201
    assert resp.json()["user"]["organization"]["name"] == "acme.io"


@pytest.mark.django_db
def test_two_registrations_get_separate_organizations():
    client = APIClient()
    client.post(
        reverse("auth-register"), {"email": "a@firma.pl", "password": PASSWORD}, format="json"
    )
    client.post(
        reverse("auth-register"), {"email": "b@firma.pl", "password": PASSWORD}, format="json"
    )
    a = User.objects.get(email="a@firma.pl")
    b = User.objects.get(email="b@firma.pl")
    assert a.organization_id != b.organization_id


@pytest.mark.django_db
def test_me_endpoint_includes_organization():
    org = Organization.objects.create(name="Firma SA")
    user = User.objects.create_user(email="hr@firma.pl", password=PASSWORD, organization=org)
    client = APIClient()
    client.force_authenticate(user)
    resp = client.get(reverse("auth-me"))
    assert resp.status_code == 200
    assert resp.json()["organization"] == {"id": org.id, "name": "Firma SA"}
