from datetime import timedelta
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from PIL import Image

from diagnosis.models import ScreeningRecord, ScreeningSession
from diagnosis.schema import schema

User = get_user_model()

CANCEL_MUTATION = """
mutation CancelSession($sessionId: ID!) {
  cancelScreeningSession(sessionId: $sessionId) {
    success
    message
    status
  }
}
"""

INCOMPLETE_QUERY = """
query IncompleteSessions {
  incompleteScreeningSessions { id status expiresAt }
}
"""

HISTORY_QUERY = """
query History {
  screeningHistory { id sessionStatus }
}
"""

PREDICT_MUTATION = """
mutation Predict($image: Upload!, $patientId: ID!, $eyeSide: String!, $sessionId: ID) {
  predict(image: $image, patientId: $patientId, eyeSide: $eyeSide, sessionId: $sessionId) {
    __typename
    ... on PredictionError { message }
  }
}
"""


class ScreeningSessionLifecycleTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="lifecycle_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.other_clinician = User.objects.create_user(
            username="lifecycle_other", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="lifecycle_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.admin = User.objects.create_user(
            username="lifecycle_admin", password="StrongTestPass123!", role=User.Role.ADMIN
        )

    def execute(self, query, user, variables=None):
        return schema.execute_sync(
            query,
            variable_values=variables or {},
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def create_record(self, session, eye):
        return ScreeningRecord.objects.create(
            session=session,
            eye_side=eye,
            patient=session.patient,
            clinician=session.clinician,
            predicted_class="Moderate",
            confidence=0.82,
            all_probabilities={"Moderate": 0.82},
        )

    def test_owner_can_cancel_in_progress_session_and_saved_records_remain(self):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        record = self.create_record(session, "OD")

        response = self.execute(
            CANCEL_MUTATION, self.clinician, {"sessionId": str(session.pk)}
        )
        self.assertIsNone(response.errors)
        self.assertTrue(response.data["cancelScreeningSession"]["success"])
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.CANCELLED)
        self.assertIsNotNone(session.cancelled_at)
        self.assertTrue(ScreeningRecord.objects.filter(pk=record.pk).exists())

    def test_other_clinician_and_admin_cannot_cancel_session(self):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        for user in (self.other_clinician, self.admin, self.patient):
            response = self.execute(
                CANCEL_MUTATION, user, {"sessionId": str(session.pk)}
            )
            self.assertFalse(response.data["cancelScreeningSession"]["success"])
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.IN_PROGRESS)

    def test_completed_session_cannot_be_cancelled(self):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            status=ScreeningSession.Status.COMPLETED,
            completed_at=timezone.now(),
        )
        response = self.execute(
            CANCEL_MUTATION, self.clinician, {"sessionId": str(session.pk)}
        )
        self.assertFalse(response.data["cancelScreeningSession"]["success"])
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.COMPLETED)

    def test_expired_sessions_are_marked_and_not_offered_for_resume(self):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        self.create_record(session, "OD")

        response = self.execute(INCOMPLETE_QUERY, self.clinician)
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["incompleteScreeningSessions"], [])
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.EXPIRED)

    def test_expired_session_cannot_be_cancelled_or_resumed(self):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        response = self.execute(
            CANCEL_MUTATION, self.clinician, {"sessionId": str(session.pk)}
        )
        self.assertFalse(response.data["cancelScreeningSession"]["success"])
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.EXPIRED)

    def test_session_lifecycle_status_is_exposed_in_screening_history(self):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            status=ScreeningSession.Status.CANCELLED,
            cancelled_at=timezone.now(),
        )
        record = self.create_record(session, "OD")
        response = self.execute(HISTORY_QUERY, self.clinician)
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["screeningHistory"][0]["id"], str(record.pk))
        self.assertEqual(
            response.data["screeningHistory"][0]["sessionStatus"],
            ScreeningSession.Status.CANCELLED,
        )

    def test_management_command_expires_all_due_sessions(self):
        due = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        active = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            expires_at=timezone.now() + timedelta(hours=1),
        )
        call_command("expire_screening_sessions", verbosity=0)
        due.refresh_from_db()
        active.refresh_from_db()
        self.assertEqual(due.status, ScreeningSession.Status.EXPIRED)
        self.assertEqual(active.status, ScreeningSession.Status.IN_PROGRESS)

    @patch("diagnosis.schema.get_model")
    def test_expired_session_rejects_missing_eye_before_inference(self, get_model_mock):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
        image_buffer = BytesIO()
        Image.new("RGB", (128, 128), color=(100, 120, 140)).save(
            image_buffer, format="JPEG"
        )
        upload = SimpleUploadedFile(
            "fundus.jpg", image_buffer.getvalue(), content_type="image/jpeg"
        )
        response = self.execute(
            PREDICT_MUTATION,
            self.clinician,
            {
                "image": upload,
                "patientId": str(self.patient.pk),
                "eyeSide": "OS",
                "sessionId": str(session.pk),
            },
        )
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model_mock.assert_not_called()
        session.refresh_from_db()
        self.assertEqual(session.status, ScreeningSession.Status.EXPIRED)

    @patch("diagnosis.schema.get_model")
    def test_cancelled_session_rejects_missing_eye_before_inference(self, get_model_mock):
        session = ScreeningSession.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            status=ScreeningSession.Status.CANCELLED,
            cancelled_at=timezone.now(),
        )
        image_buffer = BytesIO()
        Image.new("RGB", (128, 128), color=(100, 120, 140)).save(
            image_buffer, format="JPEG"
        )
        upload = SimpleUploadedFile(
            "fundus.jpg", image_buffer.getvalue(), content_type="image/jpeg"
        )
        response = self.execute(
            PREDICT_MUTATION,
            self.clinician,
            {
                "image": upload,
                "patientId": str(self.patient.pk),
                "eyeSide": "OS",
                "sessionId": str(session.pk),
            },
        )
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model_mock.assert_not_called()
