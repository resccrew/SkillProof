"""LocalStorage upload/download endpoints behind signed, short-lived URLs.

Only reached when get_storage() returns LocalStorage (MINIO_ENDPOINT unset) — against S3/MinIO
the browser talks to the bucket directly via the presigned URL instead.
"""

from django.http import FileResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .backends import LocalStorage, SignatureInvalid, get_storage


@csrf_exempt
@require_http_methods(["PUT"])
def upload_view(request, signed):
    storage = get_storage()
    if not isinstance(storage, LocalStorage):
        return HttpResponse(status=404)
    try:
        key, _content_type, max_bytes = storage.verify_put_token(signed)
    except SignatureInvalid:
        return HttpResponse(status=403)
    body = request.body
    if len(body) > max_bytes:
        return HttpResponse(status=413)
    storage.write(key, body)
    return HttpResponse(status=204)


@require_http_methods(["GET"])
def download_view(request, signed):
    storage = get_storage()
    if not isinstance(storage, LocalStorage):
        return HttpResponse(status=404)
    try:
        key, _ttl = storage.verify_get_token(signed)
    except SignatureInvalid:
        return HttpResponse(status=403)
    if not storage.exists(key):
        return HttpResponse(status=404)
    return FileResponse(open(storage.read_path(key), "rb"))
