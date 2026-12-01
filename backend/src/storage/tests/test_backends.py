import pytest
from django.test import override_settings

from storage.backends import LocalStorage, S3Storage, SignatureInvalid, get_storage


def test_get_storage_returns_local_when_minio_endpoint_unset(settings):
    settings.MINIO_ENDPOINT = ""
    assert isinstance(get_storage(), LocalStorage)


def test_get_storage_returns_s3_when_minio_endpoint_set(settings):
    settings.MINIO_ENDPOINT = "http://minio:9000"
    assert isinstance(get_storage(), S3Storage)


@pytest.fixture
def local_storage(tmp_path, settings):
    settings.MEDIA_ROOT = str(tmp_path)
    return LocalStorage()


def test_local_storage_roundtrip_write_exists_size(local_storage):
    key = "videos/1/1.webm"
    assert not local_storage.exists(key)
    local_storage.write(key, b"hello world")
    assert local_storage.exists(key)
    assert local_storage.size(key) == len(b"hello world")


def test_local_storage_delete(local_storage):
    key = "videos/1/1.webm"
    local_storage.write(key, b"data")
    local_storage.delete(key)
    assert not local_storage.exists(key)


def test_local_storage_size_of_missing_key_is_none(local_storage):
    assert local_storage.size("nope") is None


def test_local_storage_rejects_path_traversal_key(local_storage):
    with pytest.raises(SignatureInvalid):
        local_storage._path("../../etc/passwd")


def test_presign_put_returns_putable_url(local_storage):
    presign = local_storage.presign_put("videos/1/1.webm", "video/webm", 1000)
    assert presign["method"] == "PUT"
    assert presign["headers"]["Content-Type"] == "video/webm"
    assert "/api/storage/upload/" in presign["upload_url"]


def test_verify_put_token_roundtrip(local_storage):
    presign = local_storage.presign_put("videos/1/1.webm", "video/webm", 1000)
    token = presign["upload_url"].split("/api/storage/upload/")[1].rstrip("/")
    from urllib.parse import unquote

    key, content_type, max_bytes = local_storage.verify_put_token(unquote(token))
    assert key == "videos/1/1.webm"
    assert content_type == "video/webm"
    assert max_bytes == 1000


def test_verify_put_token_rejects_tampered_signature(local_storage):
    presign = local_storage.presign_put("videos/1/1.webm", "video/webm", 1000)
    token = presign["upload_url"].split("/api/storage/upload/")[1].rstrip("/")
    with pytest.raises(SignatureInvalid):
        local_storage.verify_put_token(token + "x")


@override_settings(STORAGE_UPLOAD_TTL_SECONDS=0)
def test_verify_put_token_rejects_expired(local_storage):
    import time

    presign = local_storage.presign_put("videos/1/1.webm", "video/webm", 1000)
    token = presign["upload_url"].split("/api/storage/upload/")[1].rstrip("/")
    from urllib.parse import unquote

    time.sleep(1.1)
    with pytest.raises(SignatureInvalid):
        local_storage.verify_put_token(unquote(token))


def test_presign_get_and_verify_roundtrip(local_storage):
    presign = local_storage.presign_get("videos/1/1.webm", ttl=600)
    token = presign["url"].split("/api/storage/download/")[1].rstrip("/")
    from urllib.parse import unquote

    key, ttl = local_storage.verify_get_token(unquote(token))
    assert key == "videos/1/1.webm"
    assert ttl == 600


def test_verify_get_token_rejects_expired(local_storage):
    import time

    presign = local_storage.presign_get("videos/1/1.webm", ttl=0)
    token = presign["url"].split("/api/storage/download/")[1].rstrip("/")
    from urllib.parse import unquote

    time.sleep(1.1)
    with pytest.raises(SignatureInvalid):
        local_storage.verify_get_token(unquote(token))
