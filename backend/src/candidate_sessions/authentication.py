from django.contrib.auth.models import AnonymousUser
from rest_framework import exceptions
from rest_framework.authentication import BaseAuthentication
from rest_framework.permissions import BasePermission

from .models import CandidateSession


class SessionTokenAuthentication(BaseAuthentication):
    """Authenticates candidate session calls via the X-Session-Token header."""

    def authenticate(self, request):
        token = request.headers.get("X-Session-Token")
        if not token:
            raise exceptions.AuthenticationFailed("Brak tokenu sesji.")
        try:
            session = CandidateSession.objects.select_related(
                "invitation__assessment", "invitation__candidate", "current_question"
            ).get(session_token=token)
        except CandidateSession.DoesNotExist as err:
            raise exceptions.AuthenticationFailed("Nieprawidłowy token sesji.") from err
        return (AnonymousUser(), session)

    def authenticate_header(self, request):
        return "Session-Token"


class HasSessionToken(BasePermission):
    def has_permission(self, request, view):
        return request.auth is not None
