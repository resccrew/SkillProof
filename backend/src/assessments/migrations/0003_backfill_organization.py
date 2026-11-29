from django.db import migrations


def backfill_organization(apps, schema_editor):
    Assessment = apps.get_model("assessments", "Assessment")
    Candidate = apps.get_model("assessments", "Candidate")
    for assessment in Assessment.objects.filter(organization__isnull=True).select_related("owner"):
        assessment.organization = assessment.owner.organization
        assessment.save(update_fields=["organization"])
    for candidate in Candidate.objects.filter(organization__isnull=True).select_related("owner"):
        candidate.organization = candidate.owner.organization
        candidate.save(update_fields=["organization"])


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("assessments", "0002_remove_candidate_uniq_candidate_owner_email_and_more"),
        ("users", "0004_user_organization_required"),
    ]

    operations = [
        migrations.RunPython(backfill_organization, noop),
    ]
