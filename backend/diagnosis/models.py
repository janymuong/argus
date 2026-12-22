from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def default_screening_session_expiry():
    ttl_hours = int(getattr(settings, "ARGUS_SCREENING_SESSION_TTL_HOURS", 24))
    return timezone.now() + timedelta(hours=ttl_hours)


class ScreeningSession(models.Model):
    """One patient/clinician encounter that may contain either or both eyes."""

    class Status(models.TextChoices):
        IN_PROGRESS = "IN_PROGRESS", "In progress"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"
        EXPIRED = "EXPIRED", "Expired"

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="screening_sessions",
    )
    clinician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="conducted_screening_sessions",
    )
    idempotency_key = models.UUIDField(null=True, blank=True, editable=False)
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.IN_PROGRESS,
        db_index=True,
    )
    expires_at = models.DateTimeField(default=default_screening_session_expiry, db_index=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["clinician", "idempotency_key"],
                condition=models.Q(idempotency_key__isnull=False),
                name="unique_clinician_screening_request_key",
            ),
        ]

    def __str__(self):
        return f"Screening session #{self.pk} for {self.patient.username}"


class ScreeningRecord(models.Model):
    class EyeSide(models.TextChoices):
        RIGHT = "OD", "Right eye (OD)"
        LEFT = "OS", "Left eye (OS)"
        UNSPECIFIED = "UNSPECIFIED", "Not specified (legacy)"

    session = models.ForeignKey(
        ScreeningSession,
        on_delete=models.PROTECT,
        related_name="eye_records",
        null=True,
        blank=True,
    )
    eye_side = models.CharField(
        max_length=16,
        choices=EyeSide.choices,
        default=EyeSide.UNSPECIFIED,
    )

    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="patient_screenings",
    )

    clinician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="clinician_screenings",
    )

    predicted_class = models.CharField(max_length=64)

    confidence = models.FloatField()

    all_probabilities = models.JSONField(default=dict)

    # clinical review
    clinical_assessment = models.TextField(blank=True)

    follow_up_required = models.BooleanField(default=False)

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="screening_reviews",
        null=True,
        blank=True,
    )

    reviewed_at = models.DateTimeField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        db_index=True,
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Screening record"
        verbose_name_plural = "Screening records"
        constraints = [
            models.UniqueConstraint(
                fields=["session", "eye_side"],
                condition=models.Q(eye_side__in=["OD", "OS"]),
                name="unique_eye_per_screening_session",
            ),
        ]

    @property
    def is_reviewed(self):
        return self.reviewed_at is not None

    def __str__(self):
        return (
            f"Screening for {self.patient.username} "
            f"on {self.created_at:%Y-%m-%d %H:%M}"
        )
