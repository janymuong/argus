from datetime import timedelta

from django.db import migrations, models
from django.db.models import Count, Max, Q
from django.utils import timezone

import diagnosis.models


def populate_session_expiry(apps, schema_editor):
    ScreeningSession = apps.get_model("diagnosis", "ScreeningSession")
    database = schema_editor.connection.alias
    sessions = ScreeningSession.objects.using(database).annotate(
        completed_eye_count=Count(
            "eye_records",
            filter=Q(eye_records__eye_side__in=["OD", "OS"]),
        ),
        last_eye_created_at=Max(
            "eye_records__created_at",
            filter=Q(eye_records__eye_side__in=["OD", "OS"]),
        ),
    )
    for session in sessions.iterator():
        expiry = (
            session.created_at + timedelta(hours=24)
            if session.created_at
            else timezone.now() + timedelta(hours=24)
        )
        updates = {"expires_at": expiry}
        if session.completed_eye_count >= 2:
            updates["status"] = "COMPLETED"
            updates["completed_at"] = session.last_eye_created_at or session.created_at
        ScreeningSession.objects.using(database).filter(pk=session.pk).update(**updates)



class Migration(migrations.Migration):
    dependencies = [("diagnosis", "0004_screening_session_idempotency")]

    operations = [
        migrations.AddField(
            model_name="screeningsession",
            name="status",
            field=models.CharField(
                choices=[
                    ("IN_PROGRESS", "In progress"),
                    ("COMPLETED", "Completed"),
                    ("CANCELLED", "Cancelled"),
                    ("EXPIRED", "Expired"),
                ],
                db_index=True,
                default="IN_PROGRESS",
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="screeningsession",
            name="completed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="screeningsession",
            name="cancelled_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="screeningsession",
            name="expires_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True),
        ),
        migrations.RunPython(populate_session_expiry, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="screeningsession",
            name="expires_at",
            field=models.DateTimeField(db_index=True, default=diagnosis.models.default_screening_session_expiry),
        ),
    ]
