"""Object storage: S3Storage (MinIO via boto3) and LocalStorage (filesystem fallback).

Both backends expose the same interface so callers never branch on which one is active:
presign_put(key, content_type, max_bytes), presign_get(key, ttl), exists(key), size(key),
delete(key). LocalStorage is used whenever MINIO_ENDPOINT is unset, so the whole upload/
confirm/download flow works in tests and local dev without Docker or network access.
"""

import uuid
from pathlib import Path

from django.conf import settings
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner

PUT_SALT = "storage-upload"
GET_SALT = "storage-download"


class SignatureInvalid(Exception):
    pass


class S3Storage:
    """MinIO-compatible storage using boto3 presigned URLs."""

    def __init__(self):
        import boto3
        from botocore.client import Config

        self.bucket = settings.MINIO_BUCKET
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.MINIO_ENDPOINT,
            aws_access_key_id=settings.MINIO_ACCESS_KEY,
            aws_secret_access_key=settings.MINIO_SECRET_KEY,
            config=Config(signature_version="s3v4"),
        )

    def presign_put(self, key, content_type, max_bytes):  # noqa: ARG002 - S3 can't cap bytes in a PUT url
        ttl = settings.STORAGE_UPLOAD_TTL_SECONDS
        url = self.client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=ttl,
        )
        return {
            "upload_url": url,
            "method": "PUT",
            "headers": {"Content-Type": content_type},
            "expires_in": ttl,
        }

    def presign_get(self, key, ttl=600):
        url = self.client.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=ttl
        )
        return {"url": url, "expires_in": ttl}

    def exists(self, key):
        from botocore.exceptions import ClientError

        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except ClientError:
            return False

    def size(self, key):
        from botocore.exceptions import ClientError

        try:
            resp = self.client.head_object(Bucket=self.bucket, Key=key)
        except ClientError:
            return None
        return resp["ContentLength"]

    def delete(self, key):
        self.client.delete_object(Bucket=self.bucket, Key=key)


class LocalStorage:
    """Filesystem fallback under MEDIA_ROOT/uploads, signed URLs served by Django views."""

    def __init__(self):
        self.root = (Path(settings.MEDIA_ROOT) / "uploads").resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key):
        path = (self.root / key).resolve()
        if path != self.root and self.root not in path.parents:
            raise SignatureInvalid("invalid storage key")
        return path

    def presign_put(self, key, content_type, max_bytes):
        ttl = settings.STORAGE_UPLOAD_TTL_SECONDS
        signer = TimestampSigner(salt=PUT_SALT)
        token = signer.sign(f"{key}|{content_type}|{max_bytes}")
        return {
            "upload_url": f"/api/storage/upload/{token}/",
            "method": "PUT",
            "headers": {"Content-Type": content_type},
            "expires_in": ttl,
        }

    def presign_get(self, key, ttl=600):
        signer = TimestampSigner(salt=GET_SALT)
        token = signer.sign(f"{key}|{ttl}")
        return {
            "url": f"/api/storage/download/{token}/",
            "expires_in": ttl,
        }

    def verify_put_token(self, token):
        signer = TimestampSigner(salt=PUT_SALT)
        try:
            payload = signer.unsign(token, max_age=settings.STORAGE_UPLOAD_TTL_SECONDS)
        except (BadSignature, SignatureExpired) as err:
            raise SignatureInvalid(str(err)) from err
        key, content_type, max_bytes = payload.rsplit("|", 2)
        return key, content_type, int(max_bytes)

    def verify_get_token(self, token):
        signer = TimestampSigner(salt=GET_SALT)
        try:
            # ttl travels inside the signed payload, so the age check below uses the
            # exact value presign_get was called with rather than one global cap.
            raw = signer.unsign(token)
        except BadSignature as err:
            raise SignatureInvalid(str(err)) from err
        key, ttl = raw.rsplit("|", 1)
        ttl = int(ttl)
        try:
            signer.unsign(token, max_age=ttl)
        except (BadSignature, SignatureExpired) as err:
            raise SignatureInvalid(str(err)) from err
        return key, ttl

    def write(self, key, content):
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as fh:
            fh.write(content)

    def read_path(self, key):
        return self._path(key)

    def exists(self, key):
        try:
            return self._path(key).is_file()
        except SignatureInvalid:
            return False

    def size(self, key):
        try:
            path = self._path(key)
        except SignatureInvalid:
            return None
        if not path.is_file():
            return None
        return path.stat().st_size

    def delete(self, key):
        try:
            path = self._path(key)
        except SignatureInvalid:
            return
        path.unlink(missing_ok=True)


def new_object_id():
    return uuid.uuid4().hex


def get_storage():
    if settings.MINIO_ENDPOINT:
        return S3Storage()
    return LocalStorage()
