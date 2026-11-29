import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("assessments", "0003_backfill_organization"),
    ]

    operations = [
        migrations.AlterField(
            model_name="assessment",
            name="organization",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="assessments",
                to="users.organization",
            ),
        ),
        migrations.AlterField(
            model_name="candidate",
            name="organization",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="candidates",
                to="users.organization",
            ),
        ),
    ]
