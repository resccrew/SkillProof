from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .emails import send_invitation_email
from .models import AnswerVariant, Assessment, Candidate, Invitation, Question, Section

GRADE_LEVELS = ("junior", "middle", "senior")


class AnswerVariantSerializer(serializers.ModelSerializer):
    class Meta:
        model = AnswerVariant
        fields = ["id", "text", "is_correct"]
        read_only_fields = ["id"]


class RubricItemSerializer(serializers.Serializer):
    criterion = serializers.CharField(max_length=500)
    max_points = serializers.IntegerField(min_value=1)


class QuestionSerializer(serializers.ModelSerializer):
    variants = AnswerVariantSerializer(many=True, required=False)
    rubric = RubricItemSerializer(many=True, required=False)
    points = serializers.IntegerField(min_value=1, required=False)

    class Meta:
        model = Question
        fields = [
            "id",
            "text",
            "type",
            "points",
            "order",
            "rubric",
            "variants",
            "time_limit_seconds",
        ]
        read_only_fields = ["id"]

    def validate(self, attrs):
        instance = self.instance
        qtype = attrs.get("type", instance.type if instance else None)
        if "variants" in attrs:
            variants = attrs["variants"]
        elif instance:
            variants = [
                {"text": v.text, "is_correct": v.is_correct} for v in instance.variants.all()
            ]
        else:
            variants = []
        rubric = attrs.get("rubric", instance.rubric if instance else [])

        errors = {}
        if qtype == Question.Type.OPEN:
            if variants:
                errors["variants"] = "Pytanie otwarte nie może mieć wariantów odpowiedzi."
        elif qtype == Question.Type.VIDEO:
            if variants:
                errors["variants"] = "Pytanie wideo nie może mieć wariantów odpowiedzi."
            if rubric:
                errors["rubric"] = "Pytanie wideo nie może mieć rubryki."
        else:
            if rubric:
                errors["rubric"] = "Rubryka jest dozwolona tylko dla pytań otwartych."
            correct = sum(1 for v in variants if v.get("is_correct"))
            if len(variants) < 2:
                errors["variants"] = "Pytanie zamknięte wymaga co najmniej 2 wariantów."
            elif qtype == Question.Type.SINGLE and correct != 1:
                errors["variants"] = "Pytanie jednokrotnego wyboru wymaga dokładnie 1 poprawnej."
            elif correct < 1:
                errors["variants"] = "Wymagany jest co najmniej 1 poprawny wariant."
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    @staticmethod
    def _write_variants(question, variants):
        question.variants.all().delete()
        AnswerVariant.objects.bulk_create(
            AnswerVariant(question=question, order=i, **v) for i, v in enumerate(variants)
        )

    @transaction.atomic
    def create(self, validated_data):
        variants = validated_data.pop("variants", [])
        question = Question.objects.create(**validated_data)
        self._write_variants(question, variants)
        return question

    @transaction.atomic
    def update(self, instance, validated_data):
        variants = validated_data.pop("variants", None)
        question = super().update(instance, validated_data)
        if variants is not None:
            self._write_variants(question, variants)
        return question


class SectionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Section
        fields = ["id", "title", "kind", "order", "time_limit_minutes"]
        read_only_fields = ["id"]


class SectionDetailSerializer(SectionSerializer):
    questions = QuestionSerializer(many=True, read_only=True)

    class Meta(SectionSerializer.Meta):
        fields = SectionSerializer.Meta.fields + ["questions"]


class AssessmentSerializer(serializers.ModelSerializer):
    sections_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Assessment
        fields = [
            "id",
            "title",
            "description",
            "time_limit_minutes",
            "grade_thresholds",
            "status",
            "created_at",
            "updated_at",
            "sections_count",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "sections_count"]

    def validate_grade_thresholds(self, value):
        if not isinstance(value, dict) or set(value) != set(GRADE_LEVELS):
            raise serializers.ValidationError("Wymagane klucze: junior, middle, senior.")
        for key in GRADE_LEVELS:
            v = value[key]
            if isinstance(v, bool) or not isinstance(v, int | float) or not 0 <= v <= 100:
                raise serializers.ValidationError(f"{key}: wartość liczbowa 0-100.")
        if not value["junior"] <= value["middle"] <= value["senior"]:
            raise serializers.ValidationError("Wymagane junior <= middle <= senior.")
        return value

    def validate(self, attrs):
        if attrs.get("status") != Assessment.Status.PUBLISHED:
            return attrs
        has_question = (
            self.instance is not None
            and Question.objects.filter(section__assessment=self.instance).exists()
        )
        if not has_question:
            raise serializers.ValidationError(
                {"status": "Publikacja wymaga co najmniej 1 sekcji z co najmniej 1 pytaniem."}
            )
        return attrs


class AssessmentDetailSerializer(AssessmentSerializer):
    sections = SectionDetailSerializer(many=True, read_only=True)

    class Meta(AssessmentSerializer.Meta):
        fields = AssessmentSerializer.Meta.fields + ["sections"]


class CandidateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Candidate
        fields = ["email", "name"]


class InvitationSerializer(serializers.ModelSerializer):
    candidate = CandidateSerializer(read_only=True)
    email = serializers.EmailField(write_only=True)
    name = serializers.CharField(write_only=True, required=False, allow_blank=True, default="")
    expires_in_days = serializers.IntegerField(
        write_only=True, required=False, min_value=1, max_value=30, default=7
    )
    url = serializers.SerializerMethodField()
    status = serializers.CharField(source="effective_status", read_only=True)
    assessment_id = serializers.IntegerField(source="assessment.id", read_only=True)
    assessment_title = serializers.CharField(source="assessment.title", read_only=True)
    email_sent = serializers.SerializerMethodField()
    session_status = serializers.SerializerMethodField()
    risk_level = serializers.SerializerMethodField()

    class Meta:
        model = Invitation
        fields = [
            "id",
            "candidate",
            "email",
            "name",
            "expires_in_days",
            "token",
            "url",
            "status",
            "expires_at",
            "assessment_id",
            "assessment_title",
            "created_at",
            "email_sent",
            "session_status",
            "risk_level",
        ]
        read_only_fields = ["id", "token", "expires_at", "created_at"]

    def get_url(self, obj):
        return f"{settings.FRONTEND_URL.rstrip('/')}/t/{obj.token}"

    def get_email_sent(self, obj):
        return getattr(obj, "email_sent", False)

    def get_session_status(self, obj):
        session = getattr(obj, "session", None)
        return session.status if session else None

    def get_risk_level(self, obj):
        session = getattr(obj, "session", None)
        return session.risk_level if session else None

    def create(self, validated_data):
        assessment = validated_data["assessment"]
        expires_in_days = validated_data.pop("expires_in_days", 7)
        candidate, created = Candidate.objects.get_or_create(
            organization=assessment.organization,
            email=validated_data["email"].lower(),
            defaults={"owner": assessment.owner, "name": validated_data.get("name", "")},
        )
        if not created and validated_data.get("name"):
            candidate.name = validated_data["name"]
            candidate.save(update_fields=["name"])
        invitation = Invitation.objects.create(
            assessment=assessment,
            candidate=candidate,
            expires_at=timezone.now() + timedelta(days=expires_in_days),
        )
        invitation.email_sent = send_invitation_email(invitation)
        return invitation


class PublicInvitationSerializer(serializers.ModelSerializer):
    assessment_title = serializers.CharField(source="assessment.title")
    time_limit_minutes = serializers.IntegerField(source="assessment.time_limit_minutes")
    status = serializers.CharField(source="effective_status")

    class Meta:
        model = Invitation
        fields = ["assessment_title", "time_limit_minutes", "status"]
