from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import filters, generics, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .emails import send_invitation_email
from .models import AnswerVariant, Assessment, Invitation, Question, Section
from .serializers import (
    AssessmentDetailSerializer,
    AssessmentSerializer,
    InvitationSerializer,
    PublicInvitationSerializer,
    QuestionSerializer,
    SectionSerializer,
)

# Scoping is enforced by filtering every queryset on the user's organization, so
# objects of other organizations are simply not found (404, not 403). Members of
# the same organization see each other's assessments, invitations and candidates.


def owned_assessments(user):
    return (
        Assessment.objects.filter(organization=user.organization)
        .annotate(sections_count=Count("sections"))
        .order_by("-created_at", "-id")
    )


class AssessmentListCreateView(generics.ListCreateAPIView):
    serializer_class = AssessmentSerializer
    filter_backends = [filters.SearchFilter]
    search_fields = ["title"]

    def get_queryset(self):
        return owned_assessments(self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user, organization=self.request.user.organization)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        instance = self.get_queryset().get(pk=serializer.instance.pk)
        return Response(AssessmentSerializer(instance).data, status=status.HTTP_201_CREATED)


class AssessmentDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = AssessmentDetailSerializer

    def get_queryset(self):
        return owned_assessments(self.request.user).prefetch_related(
            "sections__questions__variants"
        )


@api_view(["POST"])
def duplicate_assessment(request, pk):
    source = get_object_or_404(Assessment, pk=pk, organization=request.user.organization)
    with transaction.atomic():
        copy = Assessment.objects.create(
            owner=request.user,
            organization=request.user.organization,
            title=f"{source.title} (kopia)",
            description=source.description,
            time_limit_minutes=source.time_limit_minutes,
            grade_thresholds=dict(source.grade_thresholds),
            status=Assessment.Status.DRAFT,
        )
        for section in source.sections.prefetch_related("questions__variants"):
            new_section = Section.objects.create(
                assessment=copy,
                title=section.title,
                kind=section.kind,
                order=section.order,
                time_limit_minutes=section.time_limit_minutes,
            )
            for question in section.questions.all():
                new_question = Question.objects.create(
                    section=new_section,
                    text=question.text,
                    type=question.type,
                    points=question.points,
                    order=question.order,
                    rubric=list(question.rubric),
                    time_limit_seconds=question.time_limit_seconds,
                )
                AnswerVariant.objects.bulk_create(
                    AnswerVariant(
                        question=new_question, text=v.text, is_correct=v.is_correct, order=v.order
                    )
                    for v in question.variants.all()
                )
    instance = owned_assessments(request.user).get(pk=copy.pk)
    return Response(AssessmentDetailSerializer(instance).data, status=status.HTTP_201_CREATED)


class SectionListCreateView(generics.ListCreateAPIView):
    serializer_class = SectionSerializer

    def get_assessment(self):
        return get_object_or_404(
            Assessment, pk=self.kwargs["pk"], organization=self.request.user.organization
        )

    def get_queryset(self):
        return Section.objects.filter(assessment=self.get_assessment())

    def perform_create(self, serializer):
        serializer.save(assessment=self.get_assessment())


class SectionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = SectionSerializer

    def get_queryset(self):
        return Section.objects.filter(assessment__organization=self.request.user.organization)


@api_view(["POST"])
def reorder_sections(request, pk):
    assessment = get_object_or_404(
        Assessment, pk=pk, organization=request.user.organization
    )
    ids = request.data.get("ids", [])
    sections = {s.id: s for s in assessment.sections.all()}
    if set(ids) != set(sections):
        return Response(
            {"detail": "Lista ids musi zawierać dokładnie te sekcje, które istnieją."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    for order, section_id in enumerate(ids):
        Section.objects.filter(pk=section_id).update(order=order)
    data = SectionSerializer(assessment.sections.order_by("order", "id"), many=True).data
    return Response(data)


class QuestionListCreateView(generics.ListCreateAPIView):
    serializer_class = QuestionSerializer

    def get_section(self):
        return get_object_or_404(
            Section, pk=self.kwargs["pk"], assessment__organization=self.request.user.organization
        )

    def get_queryset(self):
        return Question.objects.filter(section=self.get_section()).prefetch_related("variants")

    def perform_create(self, serializer):
        serializer.save(section=self.get_section())


class QuestionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = QuestionSerializer

    def get_queryset(self):
        return Question.objects.filter(
            section__assessment__organization=self.request.user.organization
        )

    def perform_destroy(self, instance):
        assessment = instance.section.assessment
        instance.delete()
        has_question = Question.objects.filter(section__assessment=assessment).exists()
        if assessment.status == Assessment.Status.PUBLISHED and not has_question:
            assessment.status = Assessment.Status.DRAFT
            assessment.save(update_fields=["status"])


@api_view(["POST"])
def reorder_questions(request, pk):
    section = get_object_or_404(
        Section, pk=pk, assessment__organization=request.user.organization
    )
    ids = request.data.get("ids", [])
    questions = {q.id: q for q in section.questions.all()}
    if set(ids) != set(questions):
        return Response(
            {"detail": "Lista ids musi zawierać dokładnie te pytania, które istnieją."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    for order, question_id in enumerate(ids):
        Question.objects.filter(pk=question_id).update(order=order)
    data = QuestionSerializer(section.questions.order_by("order", "id"), many=True).data
    return Response(data)


def filter_by_status(queryset, value):
    now = timezone.now()
    if value == Invitation.Status.EXPIRED:
        return queryset.filter(
            Q(status=Invitation.Status.EXPIRED)
            | Q(status=Invitation.Status.INVITED, expires_at__lte=now)
        )
    if value == Invitation.Status.INVITED:
        return queryset.filter(status=value, expires_at__gt=now)
    if value:
        return queryset.filter(status=value)
    return queryset


class AssessmentInvitationListCreateView(generics.ListCreateAPIView):
    serializer_class = InvitationSerializer

    def get_assessment(self):
        return get_object_or_404(
            Assessment, pk=self.kwargs["pk"], organization=self.request.user.organization
        )

    def get_queryset(self):
        return Invitation.objects.filter(assessment=self.get_assessment()).select_related(
            "candidate", "assessment"
        )

    def perform_create(self, serializer):
        serializer.save(assessment=self.get_assessment())


class InvitationListView(generics.ListAPIView):
    serializer_class = InvitationSerializer

    def get_queryset(self):
        queryset = Invitation.objects.filter(
            assessment__organization=self.request.user.organization
        ).select_related("candidate", "assessment")
        return filter_by_status(queryset, self.request.query_params.get("status"))


@api_view(["POST"])
def resend_invitation(request, pk):
    invitation = get_object_or_404(
        Invitation.objects.select_related("candidate", "assessment"),
        pk=pk,
        assessment__organization=request.user.organization,
    )
    invitation.email_sent = send_invitation_email(invitation)
    return Response(InvitationSerializer(invitation).data)


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def public_invitation(request, token):
    invitation = get_object_or_404(Invitation.objects.select_related("assessment"), token=token)
    if invitation.is_expired:
        return Response({"detail": "Zaproszenie wygasło."}, status=status.HTTP_404_NOT_FOUND)
    return Response(PublicInvitationSerializer(invitation).data)
