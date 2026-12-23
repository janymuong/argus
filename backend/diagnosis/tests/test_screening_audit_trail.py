from datetime import timedelta
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from diagnosis.models import ScreeningAuditEvent, ScreeningRecord, ScreeningSession
from diagnosis.schema import schema

User = get_user_model()

AUDIT_QUERY = """
query Audit {
  screeningAuditLog(limit: 50) {
    action
    actorUsername
    sessionId
    recordId
  }
}
"""

CANCEL_MUTATION = """
mutation Cancel($sessionId: ID!) {
  cancelScreeningSession(sessionId: $sessionId) { success status }
}
"""

REVIEW_MUTATION = """
mutation Review($recordId: ID!, $clinicalAssessment: String!, $followUpRequired: Boolean!) {
  reviewScreening(recordId: $recordId, clinicalAssessment: $clinicalAssessment, followUpRequired: $followUpRequired) {
    success
  }
}
"""


class ScreeningAuditTrailTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="audit_clinician", password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
        )
        cls.other_clinician = User.objects.create_user(
            username="audit_other", password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
        )
        cls.patient = User.objects.create_user(
            username="audit_patient", password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )

    def context(self, user):
        return SimpleNamespace(request=SimpleNamespace(user=user))

    def execute(self, query, user, variables=None):
        return schema.execute_sync(
            query, variable_values=variables or {}, context_value=self.context(user)
        )

    def test_cancel_action_is_audited_and_visible_to_owning_clinician(self):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        response = self.execute(
            CANCEL_MUTATION, self.clinician, {"sessionId": str(session.pk)}
        )
        self.assertIsNone(response.errors)
        self.assertTrue(response.data["cancelScreeningSession"]["success"])
        event = ScreeningAuditEvent.objects.get(
            session=session, action=ScreeningAuditEvent.Action.CANCELLED
        )
        self.assertEqual(event.actor, self.clinician)
        audit = self.execute(AUDIT_QUERY, self.clinician)
        self.assertIsNone(audit.errors)
        self.assertEqual(audit.data["screeningAuditLog"][0]["action"], "CANCELLED")

    def test_review_action_is_audited_with_record_reference(self):
        record = ScreeningRecord.objects.create(
            patient=self.patient, clinician=self.clinician,
            predicted_class="Moderate", confidence=0.8,
            all_probabilities={"Moderate": 0.8},
        )
        response = self.execute(
            REVIEW_MUTATION, self.clinician,
            {"recordId": str(record.pk), "clinicalAssessment": "Moderate changes observed.", "followUpRequired": True},
        )
        self.assertIsNone(response.errors)
        self.assertTrue(response.data["reviewScreening"]["success"])
        event = ScreeningAuditEvent.objects.get(
            record=record, action=ScreeningAuditEvent.Action.REVIEWED
        )
        self.assertEqual(event.actor, self.clinician)
        self.assertTrue(event.details["follow_up_required"])

    def test_clinician_cannot_read_another_clinicians_audit_events(self):
        own_session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        other_session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.other_clinician
        )
        ScreeningAuditEvent.objects.create(
            session=own_session, actor=self.clinician,
            action=ScreeningAuditEvent.Action.CREATED,
        )
        ScreeningAuditEvent.objects.create(
            session=other_session, actor=self.other_clinician,
            action=ScreeningAuditEvent.Action.CREATED,
        )
        response = self.execute(AUDIT_QUERY, self.clinician)
        self.assertIsNone(response.errors)
        events = response.data["screeningAuditLog"]
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["sessionId"], str(own_session.pk))

    def test_patient_cannot_read_clinician_audit_log(self):
        response = self.execute(AUDIT_QUERY, self.patient)
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["screeningAuditLog"], [])

    def test_expiry_helper_creates_system_audit_event(self):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        from diagnosis.schema import _expire_session_if_needed
        self.assertTrue(_expire_session_if_needed(session))
        event = ScreeningAuditEvent.objects.get(
            session=session, action=ScreeningAuditEvent.Action.EXPIRED
        )
        self.assertIsNone(event.actor)
