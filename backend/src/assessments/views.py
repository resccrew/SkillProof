from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import filters, generics, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import AnswerVariant, Assessment, Invitation, Question, Section
from .serializers import (
    AssessmentDetailSerializer,
    AssessmentSerializer,
    InvitationSerializer,
    PublicInvitationSerializer,
    QuestionSerializer,
    SectionSerializer,
)

# Ownership is enforced by filtering every queryset on request.user, so
# objects of other HR users are simply not found (404, not 403).


def owned_assessments(user):
    return (
        Assessment.objects.filter(owner=user)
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
        serializer.save(owner=self.request.user)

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
    source = get_object_or_404(Assessment, pk=pk, owner=request.user)
    with transaction.atomic():
        copy = Assessment.objects.create(
            owner=request.user,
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
        return get_object_or_404(Assessment, pk=self.kwargs["pk"], owner=self.request.user)

    def get_queryset(self):
        return Section.objects.filter(assessment=self.get_assessment())

    def perform_create(self, serializer):
        serializer.save(assessment=self.get_assessment())


class SectionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = SectionSerializer

    def get_queryset(self):
        return Section.objects.filter(assessment__owner=self.request.user)


class QuestionListCreateView(generics.ListCreateAPIView):
    serializer_class = QuestionSerializer

    def get_section(self):
        return get_object_or_404(Section, pk=self.kwargs["pk"], assessment__owner=self.request.user)

    def get_queryset(self):
        return Question.objects.filter(section=self.get_section()).prefetch_related("variants")

    def perform_create(self, serializer):
        serializer.save(section=self.get_section())


class QuestionDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = QuestionSerializer

    def get_queryset(self):
        return Question.objects.filter(section__assessment__owner=self.request.user)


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
        return get_object_or_404(Assessment, pk=self.kwargs["pk"], owner=self.request.user)

    def get_queryset(self):
        return Invitation.objects.filter(assessment=self.get_assessment()).select_related(
            "candidate", "assessment"
        )

    def perform_create(self, serializer):
        serializer.save(assessment=self.get_assessment())


class InvitationListView(generics.ListAPIView):
    serializer_class = InvitationSerializer

    def get_queryset(self):
        queryset = Invitation.objects.filter(assessment__owner=self.request.user).select_related(
            "candidate", "assessment"
        )
        return filter_by_status(queryset, self.request.query_params.get("status"))


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def public_invitation(request, token):
    invitation = get_object_or_404(Invitation.objects.select_related("assessment"), token=token)
    if invitation.is_expired:
        return Response({"detail": "Zaproszenie wygasło."}, status=status.HTTP_404_NOT_FOUND)
    return Response(PublicInvitationSerializer(invitation).data)
