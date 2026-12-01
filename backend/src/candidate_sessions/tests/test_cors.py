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


@pytest.mark.django_db
@pytest.mark.parametrize(
    "path",
    [
        "/api/session/videos/start/",
        "/api/session/videos/presign/",
        "/api/session/liveness/challenge/",
        "/api/session/liveness/screenshot/presign/",
        "/api/session/liveness/",
    ],
)
def test_preflight_allows_session_token_and_content_type_on_sprint4_endpoints(client, path):
    resp = client.options(
        path,
        HTTP_ORIGIN="http://localhost:5173",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-session-token, content-type",
    )
    assert resp.status_code == 200
    allowed_headers = resp.headers.get("access-control-allow-headers", "").lower()
    allowed_methods = resp.headers.get("access-control-allow-methods", "")
    assert "x-session-token" in allowed_headers
    assert "content-type" in allowed_headers
    assert "POST" in allowed_methods
