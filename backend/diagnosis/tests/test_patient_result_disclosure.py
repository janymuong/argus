from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase

from diagnosis.models import ScreeningRecord, ScreeningSession
from diagnosis.schema import schema

User = get_user_model()

HISTORY_QUERY = """
query ScreeningHistory {
  screeningHistory {
    id
    predictedClass
    confidence
    allProbabilities { label probability }
    clinicalAssessment
    followUpRequired
    reviewedByUsername
    reviewedAt
    isReviewed
  }
}
"""


class PatientResultDisclosureTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.patient = User.objects.create_user(
            username="disclosure_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.clinician = User.objects.create_user(
            username="disclosure_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )

    def setUp(self):
        self.session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        self.pending = ScreeningRecord.objects.create(
            session=self.session,
            eye_side="OD",
            patient=self.patient,
            clinician=self.clinician,
            predicted_class="Moderate",
            confidence=0.82,
            all_probabilities={"No DR": 0.03, "Mild": 0.05, "Moderate": 0.82, "Severe": 0.08, "Proliferative DR": 0.02},
        )

    def execute(self, user):
        return schema.execute_sync(
            HISTORY_QUERY,
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def test_patient_cannot_see_unreviewed_prediction_or_model_probabilities(self):
        response = self.execute(self.patient)
        self.assertIsNone(response.errors)
        record = response.data["screeningHistory"][0]
        self.assertFalse(record["isReviewed"])
        self.assertIsNone(record["predictedClass"])
        self.assertIsNone(record["confidence"])
        self.assertIsNone(record["allProbabilities"])
        self.assertEqual(record["clinicalAssessment"], "")
        self.assertFalse(record["followUpRequired"])
        self.assertIsNone(record["reviewedByUsername"])
        self.assertIsNone(record["reviewedAt"])

    def test_patient_can_see_prediction_after_clinician_review(self):
        self.pending.clinical_assessment = "Moderate diabetic retinopathy."
        self.pending.follow_up_required = True
        self.pending.reviewed_by = self.clinician
        from django.utils import timezone
        self.pending.reviewed_at = timezone.now()
        self.pending.save()

        response = self.execute(self.patient)
        self.assertIsNone(response.errors)
        record = response.data["screeningHistory"][0]
        self.assertTrue(record["isReviewed"])
        self.assertEqual(record["predictedClass"], "Moderate")
        self.assertAlmostEqual(record["confidence"], 0.82)
        self.assertEqual(len(record["allProbabilities"]), 5)
        self.assertEqual(record["clinicalAssessment"], "Moderate diabetic retinopathy.")
        self.assertTrue(record["followUpRequired"])

    def test_clinician_retains_full_access_before_review(self):
        response = self.execute(self.clinician)
        self.assertIsNone(response.errors)
        record = response.data["screeningHistory"][0]
        self.assertFalse(record["isReviewed"])
        self.assertEqual(record["predictedClass"], "Moderate")
        self.assertAlmostEqual(record["confidence"], 0.82)
        self.assertEqual(len(record["allProbabilities"]), 5)
