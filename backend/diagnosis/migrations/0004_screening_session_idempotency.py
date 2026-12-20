# Generated for idempotent screening-session creation.
import django.db.models
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("diagnosis", "0003_screeningsession_and_eye_side")]

    operations = [
        migrations.AddField(
            model_name="screeningsession",
            name="idempotency_key",
            field=models.UUIDField(blank=True, editable=False, null=True),
        ),
        migrations.AddConstraint(
            model_name="screeningsession",
            constraint=models.UniqueConstraint(
                condition=models.Q(idempotency_key__isnull=False),
                fields=("clinician", "idempotency_key"),
                name="unique_clinician_screening_request_key",
            ),
        ),
    ]
