import secrets
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def default_grade_thresholds():
    return {"junior": 50, "middle": 70, "senior": 85}


class Assessment(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "Szkic"
        PUBLISHED = "published", "Opublikowany"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="assessments"
    )
    organization = models.ForeignKey(
        "users.Organization", on_delete=models.CASCADE, related_name="assessments"
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    time_limit_minutes = models.PositiveIntegerField(null=True, blank=True)
    grade_thresholds = models.JSONField(default=default_grade_thresholds)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return self.title


class Section(models.Model):
    class Kind(models.TextChoices):
        TEXT = "text", "Tekst"
        VIDEO = "video", "Wideo"

    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE, related_name="sections")
    title = models.CharField(max_length=200)
    kind = models.CharField(max_length=8, choices=Kind.choices, default=Kind.TEXT)
    order = models.PositiveIntegerField(default=0)
    time_limit_minutes = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.title


class Question(models.Model):
    class Type(models.TextChoices):
        SINGLE = "single", "Jednokrotny wybór"
        MULTIPLE = "multiple", "Wielokrotny wybór"
        OPEN = "open", "Otwarte"
        VIDEO = "video", "Wideo"

    section = models.ForeignKey(Section, on_delete=models.CASCADE, related_name="questions")
    text = models.TextField()
    type = models.CharField(max_length=8, choices=Type.choices)
    points = models.PositiveIntegerField(default=1)
    order = models.PositiveIntegerField(default=0)
    rubric = models.JSONField(default=list, blank=True)
    time_limit_seconds = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.text[:50]


class AnswerVariant(models.Model):
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="variants")
    text = models.CharField(max_length=500)
    is_correct = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]


class Candidate(models.Model):
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="candidates"
    )
    organization = models.ForeignKey(
        "users.Organization", on_delete=models.CASCADE, related_name="candidates"
    )
    email = models.EmailField()
    name = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "email"], name="uniq_candidate_organization_email"
            )
        ]

    def __str__(self):
        return self.email


def generate_token():
    return secrets.token_urlsafe(32)


def default_expires_at():
    return timezone.now() + timedelta(days=settings.INVITATION_TTL_DAYS)


class Invitation(models.Model):
    class Status(models.TextChoices):
        INVITED = "invited", "Zaproszony"
        STARTED = "started", "Rozpoczęty"
        SUBMITTED = "submitted", "Przesłany"
        EXPIRED = "expired", "Wygasły"
        INTERRUPTED = "interrupted", "Przerwany"

    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE, related_name="invitations")
    candidate = models.ForeignKey(Candidate, on_delete=models.CASCADE, related_name="invitations")
    token = models.CharField(max_length=64, unique=True, default=generate_token, editable=False)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.INVITED)
    expires_at = models.DateTimeField(default=default_expires_at)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    @property
    def is_expired(self):
        return self.status == self.Status.EXPIRED or (
            self.status == self.Status.INVITED and self.expires_at <= timezone.now()
        )

    @property
    def effective_status(self):
        return self.Status.EXPIRED if self.is_expired else self.status
