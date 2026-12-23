# Generated for the screening audit trail.
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("diagnosis", "0005_screening_session_lifecycle"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ScreeningAuditEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("action", models.CharField(choices=[("CREATED", "Screening created"), ("REVIEWED", "Clinical review completed"), ("CANCELLED", "Screening cancelled"), ("EXPIRED", "Screening expired"), ("COMPLETED", "Screening completed")], db_index=True, max_length=16)),
                ("details", models.JSONField(blank=True, default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("actor", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="screening_audit_events", to=settings.AUTH_USER_MODEL)),
                ("record", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="audit_events", to="diagnosis.screeningrecord")),
                ("session", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="audit_events", to="diagnosis.screeningsession")),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddIndex(
            model_name="screeningauditevent",
            index=models.Index(fields=["session", "-created_at"], name="audit_session_time_idx"),
        ),
        migrations.AddIndex(
            model_name="screeningauditevent",
            index=models.Index(fields=["actor", "-created_at"], name="audit_actor_time_idx"),
        ),
    ]
