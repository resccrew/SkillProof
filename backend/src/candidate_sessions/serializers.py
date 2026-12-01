from rest_framework import serializers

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

    class Meta:
        model = Answer
        fields = [
            "question_id",
            "question_text",
            "type",
            "text",
            "variant_ids",
            "points_awarded",
            "max_points",
        ]


class EventDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = FraudEvent
        fields = ["type", "ts", "payload", "weight"]


class SessionDetailSerializer(SessionListSerializer):
    answers = AnswerDetailSerializer(many=True, read_only=True)
    events = EventDetailSerializer(many=True, read_only=True)

    class Meta(SessionListSerializer.Meta):
        fields = SessionListSerializer.Meta.fields + ["answers", "events"]
