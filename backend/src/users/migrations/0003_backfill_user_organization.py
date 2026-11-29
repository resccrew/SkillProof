from django.db import migrations


def backfill_organization(apps, schema_editor):
    User = apps.get_model("users", "User")
    Organization = apps.get_model("users", "Organization")
    for user in User.objects.filter(organization__isnull=True):
        org_name = user.company or user.email.split("@")[-1]
        org = Organization.objects.create(name=org_name)
        user.organization = org
        user.save(update_fields=["organization"])


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ("users", "0002_organization_user_organization"),
    ]

    operations = [
        migrations.RunPython(backfill_organization, noop),
    ]
