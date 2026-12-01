from rest_framework import serializers

from storage.backends import get_storage

from .models import EVENT_WEIGHTS, Answer, CandidateSession, FraudEvent, LivenessCheck


class StartSessionSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200, allow_blank=True, required=False, default="")
    email = serializers.EmailField()
    consent = serializers.BooleanField()

    def validate_consent(self, value):
        if not value:
            raise serializers.ValidationError("Zgoda jest wymagana.")
        return value


class AnswerSerializer(serializers.Serializer):
    text = serializers.CharField(allow_blank=True, required=False)
    variant_ids = serializers.ListField(child=serializers.IntegerField(), required=False)


class EventItemSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=list(EVENT_WEIGHTS))
    ts = serializers.DateTimeField()
    payload = serializers.JSONField(required=False, default=dict)


class EventBatchSerializer(serializers.Serializer):
    events = serializers.ListField(child=EventItemSerializer(), min_length=1, max_length=100)


class VideoStartSerializer(serializers.Serializer):
    question_id = serializers.IntegerField()


class VideoPresignSerializer(serializers.Serializer):
    question_id = serializers.IntegerField()
    content_type = serializers.CharField(max_length=100)
    size = serializers.IntegerField(min_value=1)


class VideoConfirmSerializer(serializers.Serializer):
    duration_seconds = serializers.FloatField(min_value=0)


class LivenessScreenshotPresignSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=["start", "video"])


class LivenessMetricsSerializer(serializers.Serializer):
    no_face_ratio = serializers.FloatField(min_value=0.0, max_value=1.0)
    max_faces = serializers.IntegerField(min_value=0)
    blinks = serializers.IntegerField(min_value=0)
    head_turns = serializers.IntegerField(min_value=0)


class LivenessCheckCreateSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=LivenessCheck.Kind.choices)
    passed = serializers.BooleanField()
    metrics = LivenessMetricsSerializer()
    challenge_id = serializers.IntegerField(required=False, allow_null=True, default=None)
    steps_done = serializers.ListField(
        child=serializers.CharField(max_length=32), required=False, default=list
    )
    screenshot_keys = serializers.ListField(
        child=serializers.CharField(max_length=255), required=False, default=list
    )


class CandidateSummarySerializer(serializers.Serializer):
    name = serializers.CharField()
    email = serializers.EmailField()


class SessionListSerializer(serializers.ModelSerializer):
    candidate = serializers.SerializerMethodField()
    started_at = serializers.DateTimeField()

    class Meta:
        model = CandidateSession
        fields = [
            "id",
            "candidate",
            "status",
            "started_at",
            "submitted_at",
            "closed_points",
            "closed_max_points",
            "risk_level",
            "risk_score",
        ]

    def get_candidate(self, obj):
        candidate = obj.invitation.candidate
        return {"name": candidate.name, "email": candidate.email}


class AnswerDetailSerializer(serializers.ModelSerializer):
    question_id = serializers.IntegerField()
    question_text = serializers.CharField(source="question.text")
    type = serializers.CharField(source="question.type")
    max_points = serializers.IntegerField(source="question.points")
    variant_texts = serializers.SerializerMethodField()
    video = serializers.SerializerMethodField()

    class Meta:
        model = Answer
        fields = [
            "id",
            "question_id",
            "question_text",
            "type",
            "text",
            "variant_ids",
            "variant_texts",
            "points_awarded",
            "max_points",
            "video",
        ]

    def get_variant_texts(self, obj):
        if not obj.variant_ids:
            return []
        by_id = {v.id: v.text for v in obj.question.variants.all()}
        return [by_id[vid] for vid in obj.variant_ids if vid in by_id]

    def get_video(self, obj):
        if not obj.video_key:
            return None
        return {"duration_seconds": obj.video_duration, "size": obj.video_size}


class EventDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = FraudEvent
        fields = ["type", "ts", "payload", "weight"]


class LivenessCheckDetailSerializer(serializers.ModelSerializer):
    screenshot_urls = serializers.SerializerMethodField()

    class Meta:
        model = LivenessCheck
        fields = [
            "id",
            "kind",
            "passed",
            "metrics",
            "challenge_steps",
            "screenshot_urls",
            "created_at",
        ]

    def get_screenshot_urls(self, obj):
        if not obj.screenshot_keys:
            return []
        storage = get_storage()
        return [storage.presign_get(key, ttl=600)["url"] for key in obj.screenshot_keys]


class SessionDetailSerializer(SessionListSerializer):
    answers = AnswerDetailSerializer(many=True, read_only=True)
    events = EventDetailSerializer(many=True, read_only=True)
    liveness = LivenessCheckDetailSerializer(source="liveness_checks", many=True, read_only=True)

    class Meta(SessionListSerializer.Meta):
        fields = SessionListSerializer.Meta.fields + ["answers", "events", "liveness"]
