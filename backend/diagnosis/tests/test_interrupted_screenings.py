from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase

from diagnosis.models import ScreeningRecord, ScreeningSession
from diagnosis.schema import schema

User = get_user_model()

INCOMPLETE_QUERY = """
query IncompleteSessions {
  incompleteScreeningSessions {
    id
    patientId
    patientUsername
    completedEyeSides
    records { id eyeSide predictedClass confidence }
  }
}
"""


class IncompleteScreeningSessionQueryTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="resume_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.other_clinician = User.objects.create_user(
            username="other_resume_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="resume_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.admin = User.objects.create_user(
            username="resume_admin", password="StrongTestPass123!", role=User.Role.ADMIN
        )

    def execute(self, user):
        return schema.execute_sync(
            INCOMPLETE_QUERY,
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

    def test_clinician_sees_only_their_one_eye_sessions(self):
        resumable = ScreeningSession.objects.create(patient=self.patient, clinician=self.clinician)
        self.create_record(resumable, "OD")
        completed = ScreeningSession.objects.create(patient=self.patient, clinician=self.clinician)
        self.create_record(completed, "OD")
        self.create_record(completed, "OS")
        other_clinician_session = ScreeningSession.objects.create(patient=self.patient, clinician=self.other_clinician)
        self.create_record(other_clinician_session, "OS")

        response = self.execute(self.clinician)
        self.assertIsNone(response.errors)
        sessions = response.data["incompleteScreeningSessions"]
        self.assertEqual(len(sessions), 1)
        self.assertEqual(sessions[0]["id"], str(resumable.pk))
        self.assertEqual(sessions[0]["completedEyeSides"], ["OD"])
        self.assertEqual(len(sessions[0]["records"]), 1)

    def test_non_clinicians_cannot_list_resumable_sessions(self):
        session = ScreeningSession.objects.create(patient=self.patient, clinician=self.clinician)
        self.create_record(session, "OD")
        self.assertEqual(self.execute(self.patient).data["incompleteScreeningSessions"], [])
        self.assertEqual(self.execute(self.admin).data["incompleteScreeningSessions"], [])

    def test_inactive_patients_are_not_offered_for_resume(self):
        self.patient.is_active = False
        self.patient.save(update_fields=["is_active"])
        session = ScreeningSession.objects.create(patient=self.patient, clinician=self.clinician)
        self.create_record(session, "OD")
        self.assertEqual(self.execute(self.clinician).data["incompleteScreeningSessions"], [])
