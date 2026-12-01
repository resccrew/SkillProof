from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
)
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from assessments.models import Assessment, Invitation
from storage.backends import get_storage

from .authentication import HasSessionToken, SessionTokenAuthentication
from .models import Answer, CandidateSession, FraudEvent
from .serializers import (
    AnswerSerializer,
    EventBatchSerializer,
    SessionDetailSerializer,
    SessionListSerializer,
    StartSessionSerializer,
    VideoConfirmSerializer,
    VideoPresignSerializer,
    VideoStartSerializer,
)
from .services import (
    advance_question,
    event_weight,
    finalize_session,
    flattened_questions,
    is_video_question,
    recompute_risk,
    session_state,
    sync_session,
    time_left_seconds,
    video_confirm_deadline,
)


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def start_session(request, token):
    invitation = get_object_or_404(Invitation.objects.select_related("assessment"), token=token)
    serializer = StartSessionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    if invitation.is_expired:
        return Response({"detail": "Zaproszenie wygasło."}, status=status.HTTP_404_NOT_FOUND)
    if invitation.status != Invitation.Status.INVITED:
        return Response(
            {"detail": "Zaproszenie zostało już użyte."}, status=status.HTTP_409_CONFLICT
        )

    assessment = invitation.assessment
    with transaction.atomic():
        now = timezone.now()
        session = CandidateSession.objects.create(
            invitation=invitation,
            last_heartbeat_at=now,
        )
        first_question = next(iter(flattened_questions(assessment)), None)
        if first_question is not None:
            session.current_question = first_question
            session.question_started_at = now
            session.save(update_fields=["current_question", "question_started_at"])
        invitation.status = Invitation.Status.STARTED
        invitation.save(update_fields=["status"])
    return Response(
        {"session_token": session.session_token, "session": session_state(session)},
        status=status.HTTP_201_CREATED,
    )


class SessionStateView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def get(self, request):
        session = sync_session(request.auth)
        return Response(session_state(session))


class AnswerView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def put(self, request, question_id):
        session = sync_session(request.auth)
        if session.current_question_id != int(question_id):
            return Response(
                {"detail": "To nie jest aktualne pytanie."}, status=status.HTTP_409_CONFLICT
            )
        left = time_left_seconds(session)
        if left is not None and left <= 0:
            return Response({"detail": "Czas minął."}, status=status.HTTP_409_CONFLICT)

        serializer = AnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        answer, _ = Answer.objects.get_or_create(session=session, question=session.current_question)
        if answer.locked:
            return Response(
                {"detail": "Pytanie jest zablokowane."}, status=status.HTTP_409_CONFLICT
            )
        if "text" in serializer.validated_data:
            answer.text = serializer.validated_data["text"]
        if "variant_ids" in serializer.validated_data:
            answer.variant_ids = serializer.validated_data["variant_ids"]
        answer.save(update_fields=["text", "variant_ids", "updated_at"])
        return Response(session_state(session))


class AdvanceView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        session = sync_session(request.auth)
        if session.status == CandidateSession.Status.IN_PROGRESS and session.current_question:
            advance_question(session)
        return Response(session_state(session))


class HeartbeatView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        session = request.auth
        if session.status not in (
            CandidateSession.Status.SUBMITTED,
            CandidateSession.Status.EXPIRED,
        ):
            session.last_heartbeat_at = timezone.now()
            session.save(update_fields=["last_heartbeat_at"])
        session = sync_session(session)
        return Response({"time_left_seconds": time_left_seconds(session), "status": session.status})


class SubmitView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        session = sync_session(request.auth)
        if session.status == CandidateSession.Status.IN_PROGRESS:
            finalize_session(session, CandidateSession.Status.SUBMITTED)
        return Response(
            {
                "status": session.status,
                "closed_points": session.closed_points,
                "closed_max_points": session.closed_max_points,
            }
        )


class EventsView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        session = request.auth
        serializer = EventBatchSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        events = serializer.validated_data["events"]
        FraudEvent.objects.bulk_create(
            FraudEvent(
                session=session,
                type=e["type"],
                ts=e["ts"],
                payload=e.get("payload", {}),
                weight=event_weight(e["type"]),
            )
            for e in events
        )
        session = recompute_risk(session)
        return Response({"risk_score": session.risk_score, "risk_level": session.risk_level})


class VideoStartView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        serializer = VideoStartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question_id = serializer.validated_data["question_id"]

        session = sync_session(request.auth)
        if session.status != CandidateSession.Status.IN_PROGRESS:
            return Response({"detail": "Sesja nie jest aktywna."}, status=status.HTTP_409_CONFLICT)
        if session.current_question_id != question_id:
            return Response(
                {"detail": "To nie jest aktualne pytanie."}, status=status.HTTP_409_CONFLICT
            )
        if not is_video_question(session.current_question):
            return Response(
                {"detail": "To pytanie nie jest pytaniem wideo."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if session.recording_started_at is None:
            session.recording_started_at = timezone.now()
            session.save(update_fields=["recording_started_at"])
        return Response(session_state(session))


class VideoPresignView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request):
        serializer = VideoPresignSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question_id = serializer.validated_data["question_id"]
        content_type = serializer.validated_data["content_type"]
        size = serializer.validated_data["size"]

        if content_type != "video/webm":
            return Response(
                {"detail": "Dozwolony jest wyłącznie format video/webm."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if size > settings.VIDEO_MAX_UPLOAD_BYTES:
            return Response(
                {"detail": "Plik przekracza maksymalny rozmiar 100 MB."},
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        session = sync_session(request.auth)
        if session.status != CandidateSession.Status.IN_PROGRESS:
            return Response({"detail": "Sesja nie jest aktywna."}, status=status.HTTP_409_CONFLICT)
        if session.current_question_id != question_id:
            return Response(
                {"detail": "To nie jest aktualne pytanie."}, status=status.HTTP_409_CONFLICT
            )
        if not is_video_question(session.current_question):
            return Response(
                {"detail": "To pytanie nie jest pytaniem wideo."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        left = time_left_seconds(session)
        if left is not None and left <= 0:
            return Response({"detail": "Czas na nagranie minął."}, status=status.HTTP_409_CONFLICT)

        answer, _ = Answer.objects.get_or_create(session=session, question=session.current_question)
        if answer.locked:
            return Response(
                {"detail": "Pytanie jest zablokowane."}, status=status.HTTP_409_CONFLICT
            )

        key = f"videos/{session.id}/{answer.id}.webm"
        presigned = get_storage().presign_put(key, content_type, settings.VIDEO_MAX_UPLOAD_BYTES)
        answer.video_upload_key = key
        answer.video_presigned_at = timezone.now()
        answer.save(update_fields=["video_upload_key", "video_presigned_at", "updated_at"])

        return Response(
            {
                "answer_id": answer.id,
                "upload_url": presigned["upload_url"],
                "method": presigned["method"],
                "headers": presigned["headers"],
                "expires_in": presigned["expires_in"],
            }
        )


class VideoConfirmView(APIView):
    authentication_classes = [SessionTokenAuthentication]
    permission_classes = [HasSessionToken]

    def post(self, request, answer_id):
        serializer = VideoConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        duration_seconds = serializer.validated_data["duration_seconds"]

        answer = get_object_or_404(
            Answer.objects.select_related("question", "question__section"),
            pk=answer_id,
            session=request.auth,
        )
        if answer.video_key:
            return Response(
                {
                    "answer_id": answer.id,
                    "video_key": answer.video_key,
                    "duration_seconds": answer.video_duration,
                    "size": answer.video_size,
                }
            )

        session = sync_session(request.auth)
        answer.refresh_from_db()

        if session.status != CandidateSession.Status.IN_PROGRESS or answer.locked:
            return Response(
                {"detail": "Czas na przesłanie wideo minął."}, status=status.HTTP_409_CONFLICT
            )
        if session.current_question_id != answer.question_id:
            return Response(
                {"detail": "To nie jest aktualne pytanie."}, status=status.HTTP_409_CONFLICT
            )
        grace_end = video_confirm_deadline(session, answer.question)
        if grace_end is not None and timezone.now() > grace_end:
            return Response(
                {"detail": "Czas na potwierdzenie wideo minął."}, status=status.HTTP_409_CONFLICT
            )
        if not answer.video_upload_key:
            return Response(
                {"detail": "Brak wygenerowanego adresu przesyłania."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        storage = get_storage()
        key = answer.video_upload_key
        if not storage.exists(key):
            return Response(
                {"detail": "Plik wideo nie został przesłany."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        actual_size = storage.size(key)
        if actual_size is None:
            return Response(
                {"detail": "Plik wideo nie został przesłany."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if actual_size > settings.VIDEO_MAX_UPLOAD_BYTES:
            return Response(
                {"detail": "Plik przekracza maksymalny rozmiar 100 MB."},
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        answer.video_key = key
        answer.video_duration = duration_seconds
        answer.video_size = actual_size
        answer.save(update_fields=["video_key", "video_duration", "video_size", "updated_at"])

        return Response(
            {
                "answer_id": answer.id,
                "video_key": answer.video_key,
                "duration_seconds": answer.video_duration,
                "size": answer.video_size,
            }
        )


# --- HR read endpoints (JWT, org-scoped) ---


class AssessmentSessionListView(generics.ListAPIView):
    serializer_class = SessionListSerializer

    def get_queryset(self):
        assessment = get_object_or_404(
            Assessment, pk=self.kwargs["pk"], organization=self.request.user.organization
        )
        return CandidateSession.objects.filter(invitation__assessment=assessment).select_related(
            "invitation__candidate", "invitation__assessment"
        )


class SessionDetailView(generics.RetrieveAPIView):
    serializer_class = SessionDetailSerializer

    def get_queryset(self):
        return CandidateSession.objects.filter(
            invitation__assessment__organization=self.request.user.organization
        ).select_related("invitation__candidate", "invitation__assessment")
