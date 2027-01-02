import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("diagnosis", "0006_screening_audit_trail"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="AdminAuditEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("target_username", models.CharField(db_index=True, max_length=150)),
                ("target_role", models.CharField(max_length=16)),
                ("action", models.CharField(choices=[("CLINICIAN_CREATED", "Clinician account created"), ("CLINICIAN_ACTIVATED", "Clinician account activated"), ("CLINICIAN_DEACTIVATED", "Clinician account deactivated"), ("CLINICIAN_PASSWORD_RESET", "Clinician password reset"), ("PATIENT_ACTIVATED", "Patient account activated"), ("PATIENT_DEACTIVATED", "Patient account deactivated"), ("PATIENT_PASSWORD_RESET", "Patient password reset")], db_index=True, max_length=32)),
                ("details", models.JSONField(blank=True, default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("actor", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="admin_audit_actions", to=settings.AUTH_USER_MODEL)),
                ("target_user", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="admin_audit_targets", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddIndex(model_name="adminauditevent", index=models.Index(fields=["-created_at", "action"], name="admin_audit_time_action_idx")),
    ]
