import pytest

from storage.backends import LocalStorage


@pytest.fixture
def local_storage(tmp_path, settings):
    settings.MEDIA_ROOT = str(tmp_path)
    settings.MINIO_ENDPOINT = ""
    return LocalStorage()


def upload_url_path(presign):
    return presign["upload_url"]


def download_url_path(presign):
    return presign["url"]


@pytest.mark.django_db
def test_upload_view_accepts_raw_put_body(client, local_storage):
    presign = local_storage.presign_put("videos/9/9.webm", "video/webm", 1000)
    resp = client.put(upload_url_path(presign), data=b"raw-bytes", content_type="video/webm")
    assert resp.status_code == 204
    assert local_storage.exists("videos/9/9.webm")
    assert local_storage.size("videos/9/9.webm") == len(b"raw-bytes")


@pytest.mark.django_db
def test_upload_view_rejects_body_over_max_bytes(client, local_storage):
    presign = local_storage.presign_put("videos/9/10.webm", "video/webm", 4)
    resp = client.put(upload_url_path(presign), data=b"too-many-bytes", content_type="video/webm")
    assert resp.status_code == 413


@pytest.mark.django_db
def test_upload_view_rejects_bad_signature(client, local_storage):
    presign = local_storage.presign_put("videos/9/11.webm", "video/webm", 1000)
    tampered = upload_url_path(presign).rstrip("/") + "x/"
    resp = client.put(tampered, data=b"data", content_type="video/webm")
    assert resp.status_code in (403, 404)


@pytest.mark.django_db
def test_download_view_returns_uploaded_bytes(client, local_storage):
    local_storage.write("videos/9/12.webm", b"hello")
    presign = local_storage.presign_get("videos/9/12.webm", ttl=600)
    resp = client.get(download_url_path(presign))
    assert resp.status_code == 200
    assert b"".join(resp.streaming_content) == b"hello"


@pytest.mark.django_db
def test_download_view_404_for_missing_key(client, local_storage):
    presign = local_storage.presign_get("videos/9/does-not-exist.webm", ttl=600)
    resp = client.get(download_url_path(presign))
    assert resp.status_code == 404


@pytest.mark.django_db
@pytest.mark.parametrize("content_type", ["video/webm", "image/jpeg"])
def test_cors_preflight_allows_put_with_content_type(client, content_type):
    resp = client.options(
        "/api/storage/upload/anything/",
        HTTP_ORIGIN="http://localhost:5173",
        HTTP_ACCESS_CONTROL_REQUEST_METHOD="PUT",
        HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type",
    )
    assert resp.status_code == 200
    allowed_methods = resp.headers.get("access-control-allow-methods", "")
    allowed_headers = resp.headers.get("access-control-allow-headers", "").lower()
    assert "PUT" in allowed_methods
    assert "content-type" in allowed_headers
