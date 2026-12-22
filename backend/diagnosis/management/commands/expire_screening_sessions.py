from django.core.management.base import BaseCommand
from django.utils import timezone

from diagnosis.models import ScreeningSession


class Command(BaseCommand):
    help = "Mark unfinished screening sessions past their expiry deadline as expired."

    def handle(self, *args, **options):
        now = timezone.now()
        updated = ScreeningSession.objects.filter(
            status=ScreeningSession.Status.IN_PROGRESS,
            expires_at__lte=now,
        ).update(status=ScreeningSession.Status.EXPIRED)
        self.stdout.write(
            self.style.SUCCESS(f"Expired {updated} screening session(s).")
        )
