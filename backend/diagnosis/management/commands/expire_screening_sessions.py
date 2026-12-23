from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from diagnosis.models import ScreeningAuditEvent, ScreeningSession


class Command(BaseCommand):
    help = "Mark unfinished screening sessions past their expiry deadline as expired."

    def handle(self, *args, **options):
        now = timezone.now()
        expired_ids = []
        with transaction.atomic():
            sessions = ScreeningSession.objects.select_for_update().filter(
                status=ScreeningSession.Status.IN_PROGRESS,
                expires_at__lte=now,
            )
            for session in sessions:
                session.status = ScreeningSession.Status.EXPIRED
                session.save(update_fields=["status"])
                ScreeningAuditEvent.objects.create(
                    action=ScreeningAuditEvent.Action.EXPIRED,
                    session=session,
                    details={"reason": "expiry_deadline"},
                )
                expired_ids.append(session.pk)

        self.stdout.write(
            self.style.SUCCESS(f"Expired {len(expired_ids)} screening session(s).")
        )
