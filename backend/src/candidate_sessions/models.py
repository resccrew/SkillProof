import secrets

from django.db import models

EVENT_WEIGHTS = {
    "tab_hidden": 3,
    "window_blur": 1,
    "fullscreen_exit": 3,
    "paste": 5,
    "copy": 2,
    "contextmenu": 1,
    "typing_burst": 4,
    "fast_typing": 3,
    "no_face": 4,
    "multiple_faces": 6,
    "liveness_failed": 8,
}

LIVENESS_STEPS = ("blink", "turn_left", "turn_right", "open_mouth")

HEARTBEAT_TIMEOUT_SECONDS = 60
RISK_MEDIUM_THRESHOLD = 10
RISK_HIGH_THRESHOLD = 25


def generate_session_token():
    return secrets.token_urlsafe(32)


def risk_level_for(score):
    if score >= RISK_HIGH_THRESHOLD:
        return "high"
    if score >= RISK_MEDIUM_THRESHOLD:
        return "medium"
    return "low"


class CandidateSession(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "W trakcie"
        SUBMITTED = "submitted", "Przesłany"
        EXPIRED = "expired", "Wygasły"
        INTERRUPTED = "interrupted", "Przerwany"

    invitation = models.OneToOneField(
        "assessments.Invitation", on_delete=models.CASCADE, related_name="session"
    )
    session_token = models.CharField(
        max_length=64, unique=True, default=generate_session_token, editable=False
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.IN_PROGRESS)
    current_question = models.ForeignKey(
        "assessments.Question",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    question_started_at = models.DateTimeField(null=True, blank=True)
    recording_started_at = models.DateTimeField(null=True, blank=True)
    last_heartbeat_at = models.DateTimeField(null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    closed_points = models.IntegerField(null=True, blank=True)
    closed_max_points = models.IntegerField(null=True, blank=True)
    risk_score = models.PositiveIntegerField(default=0)
    risk_level = models.CharField(max_length=8, default="low")

    class Meta:
        ordering = ["-started_at", "-id"]

    def __str__(self):
        return f"Session #{self.pk} ({self.status})"


class Answer(models.Model):
    session = models.ForeignKey(CandidateSession, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey("assessments.Question", on_delete=models.CASCADE, related_name="+")
    text = models.TextField(blank=True, default="")
    variant_ids = models.JSONField(default=list, blank=True)
    locked = models.BooleanField(default=False)
    locked_at = models.DateTimeField(null=True, blank=True)
    points_awarded = models.IntegerField(null=True, blank=True)
    is_correct = models.BooleanField(null=True, blank=True)
    video_key = models.CharField(max_length=255, blank=True, default="")
    video_duration = models.FloatField(null=True, blank=True)
    video_size = models.PositiveBigIntegerField(null=True, blank=True)
    video_upload_key = models.CharField(max_length=255, blank=True, default="")
    video_presigned_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = [
            "question__section__order",
            "question__section_id",
            "question__order",
            "question_id",
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "question"], name="uniq_answer_session_question"
            )
        ]


class FraudEvent(models.Model):
    session = models.ForeignKey(CandidateSession, on_delete=models.CASCADE, related_name="events")
    type = models.CharField(max_length=32)
    ts = models.DateTimeField()
    payload = models.JSONField(default=dict, blank=True)
    weight = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["ts", "id"]


class LivenessChallenge(models.Model):
    session = models.ForeignKey(
        CandidateSession, on_delete=models.CASCADE, related_name="liveness_challenges"
    )
    steps = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class LivenessCheck(models.Model):
    class Kind(models.TextChoices):
        START = "start", "Start"
        VIDEO_SECTION = "video_section", "Sekcja wideo"
        CHALLENGE = "challenge", "Wyzwanie"

    session = models.ForeignKey(
        CandidateSession, on_delete=models.CASCADE, related_name="liveness_checks"
    )
    kind = models.CharField(max_length=16, choices=Kind.choices)
    passed = models.BooleanField()
    metrics = models.JSONField(default=dict)
    challenge = models.ForeignKey(
        LivenessChallenge, null=True, blank=True, on_delete=models.SET_NULL, related_name="checks"
    )
    challenge_steps = models.JSONField(default=list, blank=True)
    steps_done = models.JSONField(default=list, blank=True)
    screenshot_keys = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
