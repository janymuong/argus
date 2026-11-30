import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("diagnosis", "0002_screeningrecord_clinical_assessment_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ScreeningSession",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("clinician", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="conducted_screening_sessions", to=settings.AUTH_USER_MODEL)),
                ("patient", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="screening_sessions", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddField(
            model_name="screeningrecord",
            name="eye_side",
            field=models.CharField(choices=[("OD", "Right eye (OD)"), ("OS", "Left eye (OS)"), ("UNSPECIFIED", "Not specified (legacy)")], default="UNSPECIFIED", max_length=16),
        ),
        migrations.AddField(
            model_name="screeningrecord",
            name="session",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="eye_records", to="diagnosis.screeningsession"),
        ),
        migrations.AddConstraint(
            model_name="screeningrecord",
            constraint=models.UniqueConstraint(
                condition=models.Q(eye_side__in=["OD", "OS"]),
                fields=("session", "eye_side"),
                name="unique_eye_per_screening_session",
            ),
        ),
    ]
