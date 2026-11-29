from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models


class Organization(models.Model):
    """A company/team whose HR members share assessments, invitations and candidates."""

    name = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return self.name


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        email = self.normalize_email(email).lower()
        if not extra.get("organization"):
            org_name = extra.get("company") or email.split("@")[-1]
            extra["organization"] = Organization.objects.create(name=org_name)
        user = self.model(email=email, **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        extra.setdefault("role", User.Role.ADMIN)
        return self.create_user(email, password, **extra)


class User(AbstractUser):
    """HR user of the platform. Logs in with email; candidates are not users."""

    class Role(models.TextChoices):
        HR = "hr", "HR"
        ADMIN = "admin", "Admin"

    username = None
    email = models.EmailField(unique=True)
    company = models.CharField(max_length=200, blank=True)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.HR)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="members")

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    objects = UserManager()

    def __str__(self) -> str:
        return self.email
