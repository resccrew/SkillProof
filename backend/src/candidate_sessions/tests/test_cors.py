import pytest


@pytest.mark.django_db
def test_preflight_allows_session_token_header(client):
    resp = client.options(
        "/api/session/",
        HTTP_ORIGIN="http://localhost:5173",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-session-token",
    )
    allowed = resp.headers.get("access-control-allow-headers", "").lower()
    assert "x-session-token" in allowed
