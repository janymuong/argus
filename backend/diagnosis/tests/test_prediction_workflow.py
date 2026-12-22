from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image

from diagnosis.models import ScreeningRecord, ScreeningSession
from diagnosis.schema import schema

User = get_user_model()

PREDICT_MUTATION = """
mutation Predict($image: Upload!, $patientId: ID!, $eyeSide: String!, $sessionId: ID, $idempotencyKey: String) {
  predict(image: $image, patientId: $patientId, eyeSide: $eyeSide, sessionId: $sessionId, idempotencyKey: $idempotencyKey) {
    __typename
    ... on PredictionResult {
      screeningRecordId
      sessionId
      eyeSide
      predictedClass
      confidence
    }
    ... on PredictionError { message }
  }
}
"""

REVIEW_MUTATION = """
mutation Review($recordId: ID!, $clinicalAssessment: String!, $followUpRequired: Boolean!) {
  reviewScreening(
    recordId: $recordId,
    clinicalAssessment: $clinicalAssessment,
    followUpRequired: $followUpRequired
  ) {
    success
    message
    record { id isReviewed clinicalAssessment followUpRequired reviewedByUsername }
  }
}
"""


def jpeg_upload():
    output = BytesIO()
    Image.new("RGB", (128, 128), color=(100, 120, 140)).save(output, format="JPEG")
    return SimpleUploadedFile("fundus.jpg", output.getvalue(), content_type="image/jpeg")


class PredictionWorkflowTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="clinician_one", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.other_clinician = User.objects.create_user(
            username="clinician_two", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="patient_one", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.other_patient = User.objects.create_user(
            username="patient_two", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.admin = User.objects.create_user(
            username="admin_one", password="StrongTestPass123!", role=User.Role.ADMIN
        )

    def context(self, user=None):
        request = SimpleNamespace(user=user)
        return SimpleNamespace(request=request)

    def execute_predict(self, user, *, patient=None, eye="OD", session_id=None, idempotency_key=None, upload=None):
        return schema.execute_sync(
            PREDICT_MUTATION,
            variable_values={
                "image": upload or jpeg_upload(),
                "patientId": str((patient or self.patient).pk),
                "eyeSide": eye,
                "sessionId": str(session_id) if session_id is not None else None,
                "idempotencyKey": idempotency_key,
            },
            context_value=self.context(user),
        )

    @staticmethod
    def model_result():
        return {
            "predicted_class": "Moderate",
            "confidence": 0.82,
            "all_probabilities": {
                "No DR": 0.02,
                "Mild": 0.08,
                "Moderate": 0.82,
                "Severe": 0.05,
                "Proliferative DR": 0.03,
            },
        }

    @patch("diagnosis.schema.get_model")
    def test_clinician_can_create_session_then_add_other_eye(self, get_model_mock):
        model = get_model_mock.return_value
        model.predict.return_value = self.model_result()

        right = self.execute_predict(self.clinician, eye="OD")
        self.assertIsNone(right.errors)
        right_data = right.data["predict"]
        self.assertEqual(right_data["__typename"], "PredictionResult")
        self.assertEqual(right_data["eyeSide"], "OD")

        left = self.execute_predict(
            self.clinician, eye="OS", session_id=right_data["sessionId"]
        )
        self.assertIsNone(left.errors)
        left_data = left.data["predict"]
        self.assertEqual(left_data["__typename"], "PredictionResult")
        self.assertEqual(left_data["sessionId"], right_data["sessionId"])
        self.assertEqual(left_data["eyeSide"], "OS")

        self.assertEqual(ScreeningSession.objects.count(), 1)
        session = ScreeningSession.objects.get()
        self.assertEqual(session.status, ScreeningSession.Status.COMPLETED)
        self.assertIsNotNone(session.completed_at)
        self.assertEqual(ScreeningRecord.objects.count(), 2)
        self.assertEqual(
            set(ScreeningRecord.objects.values_list("eye_side", flat=True)), {"OD", "OS"}
        )
        self.assertEqual(model.predict.call_count, 2)


    @patch("diagnosis.schema.get_model")
    def test_same_request_key_reuses_session_for_both_eyes(self, get_model_mock):
        get_model_mock.return_value.predict.return_value = self.model_result()
        key = "6b2b6c5d-5b31-4bb7-8a2a-2b5d5f2a6e11"

        right = self.execute_predict(self.clinician, eye="OD", idempotency_key=key)
        left = self.execute_predict(self.clinician, eye="OS", idempotency_key=key)

        self.assertEqual(right.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(left.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(right.data["predict"]["sessionId"], left.data["predict"]["sessionId"])
        session = ScreeningSession.objects.get()
        self.assertEqual(str(session.idempotency_key), key)
        self.assertEqual(session.status, ScreeningSession.Status.COMPLETED)
        self.assertEqual(ScreeningRecord.objects.filter(session=session).count(), 2)
        retry = self.execute_predict(self.clinician, eye="OD", idempotency_key=key)
        self.assertEqual(retry.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(
            retry.data["predict"]["screeningRecordId"],
            right.data["predict"]["screeningRecordId"],
        )
        self.assertEqual(get_model_mock.return_value.predict.call_count, 2)

    @patch("diagnosis.schema.get_model")
    def test_retry_of_successful_eye_returns_original_record(self, get_model_mock):
        get_model_mock.return_value.predict.return_value = self.model_result()
        key = "8c5d4c6b-7b61-4e5f-9f6b-2f8d6a4c1e20"

        first = self.execute_predict(self.clinician, eye="OD", idempotency_key=key)
        retry = self.execute_predict(self.clinician, eye="OD", idempotency_key=key)

        self.assertEqual(first.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(retry.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(first.data["predict"]["screeningRecordId"], retry.data["predict"]["screeningRecordId"])
        self.assertEqual(ScreeningSession.objects.count(), 1)
        self.assertEqual(ScreeningRecord.objects.count(), 1)
        self.assertEqual(get_model_mock.return_value.predict.call_count, 1)

    @patch("diagnosis.schema.get_model")
    def test_request_key_cannot_be_reused_for_another_patient(self, get_model_mock):
        get_model_mock.return_value.predict.return_value = self.model_result()
        key = "9c5d4c6b-7b61-4e5f-9f6b-2f8d6a4c1e20"
        first = self.execute_predict(self.clinician, eye="OD", idempotency_key=key)
        second = self.execute_predict(self.clinician, patient=self.other_patient, eye="OD", idempotency_key=key)

        self.assertEqual(first.data["predict"]["__typename"], "PredictionResult")
        self.assertEqual(second.data["predict"]["__typename"], "PredictionError")
        self.assertIn("another patient", second.data["predict"]["message"])
        self.assertEqual(ScreeningSession.objects.count(), 1)

    @patch("diagnosis.schema.get_model")
    def test_rejects_malformed_request_key_before_inference(self, get_model_mock):
        response = self.execute_predict(self.clinician, idempotency_key="not-a-uuid")
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("request key is invalid", response.data["predict"]["message"])
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_rejects_invalid_eye_side_before_model_inference(self, get_model_mock):
        response = self.execute_predict(self.clinician, eye="MIDDLE")
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("Eye side must be", response.data["predict"]["message"])
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_rejects_session_owned_by_another_patient_before_inference(self, get_model_mock):
        session = ScreeningSession.objects.create(
            patient=self.other_patient, clinician=self.clinician
        )
        response = self.execute_predict(
            self.clinician, patient=self.patient, eye="OS", session_id=session.pk
        )
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_rejects_session_owned_by_another_clinician_before_inference(self, get_model_mock):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.other_clinician
        )
        response = self.execute_predict(
            self.clinician, eye="OS", session_id=session.pk
        )
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_rejects_duplicate_eye_before_inference(self, get_model_mock):
        session = ScreeningSession.objects.create(
            patient=self.patient, clinician=self.clinician
        )
        ScreeningRecord.objects.create(
            session=session,
            eye_side="OD",
            patient=self.patient,
            clinician=self.clinician,
            predicted_class="Mild",
            confidence=0.7,
            all_probabilities={"Mild": 0.7},
        )
        response = self.execute_predict(
            self.clinician, eye="OD", session_id=session.pk
        )
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("already has a result", response.data["predict"]["message"])
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_patient_cannot_run_prediction(self, get_model_mock):
        response = self.execute_predict(self.patient)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("Only clinicians", response.data["predict"]["message"])
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_admin_cannot_run_prediction(self, get_model_mock):
        response = self.execute_predict(self.admin)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_unauthenticated_user_cannot_run_prediction(self, get_model_mock):
        response = self.execute_predict(None)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("Authentication required", response.data["predict"]["message"])
        get_model_mock.assert_not_called()

    @patch("diagnosis.schema.get_model")
    def test_rejects_corrupt_image_without_model_inference(self, get_model_mock):
        upload = SimpleUploadedFile("bad.jpg", b"not an image", content_type="image/jpeg")
        response = self.execute_predict(self.clinician, upload=upload)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertIn("valid or safe image", response.data["predict"]["message"])
        get_model_mock.assert_not_called()


class ClinicalReviewPermissionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="reviewer_one", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.other_clinician = User.objects.create_user(
            username="reviewer_two", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="review_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.admin = User.objects.create_user(
            username="review_admin", password="StrongTestPass123!", role=User.Role.ADMIN
        )

    def setUp(self):
        self.record = ScreeningRecord.objects.create(
            patient=self.patient,
            clinician=self.clinician,
            predicted_class="Moderate",
            confidence=0.8,
            all_probabilities={"Moderate": 0.8},
        )

    def execute_review(self, user, record=None, assessment="Refer for ophthalmology review"):
        return schema.execute_sync(
            REVIEW_MUTATION,
            variable_values={
                "recordId": str((record or self.record).pk),
                "clinicalAssessment": assessment,
                "followUpRequired": True,
            },
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def test_owning_clinician_can_review_record(self):
        response = self.execute_review(self.clinician)
        self.assertIsNone(response.errors)
        payload = response.data["reviewScreening"]
        self.assertTrue(payload["success"])
        self.record.refresh_from_db()
        self.assertTrue(self.record.is_reviewed)
        self.assertEqual(self.record.reviewed_by, self.clinician)
        self.assertTrue(self.record.follow_up_required)

    def test_other_clinician_cannot_review_record(self):
        response = self.execute_review(self.other_clinician)
        payload = response.data["reviewScreening"]
        self.assertFalse(payload["success"])
        self.assertIn("only review screenings you performed", payload["message"])
        self.record.refresh_from_db()
        self.assertFalse(self.record.is_reviewed)

    def test_patient_cannot_review_record(self):
        response = self.execute_review(self.patient)
        self.assertFalse(response.data["reviewScreening"]["success"])

    def test_admin_cannot_review_record(self):
        response = self.execute_review(self.admin)
        self.assertFalse(response.data["reviewScreening"]["success"])

    def test_review_cannot_be_submitted_twice(self):
        first = self.execute_review(self.clinician)
        self.assertTrue(first.data["reviewScreening"]["success"])
        second = self.execute_review(self.clinician)
        payload = second.data["reviewScreening"]
        self.assertFalse(payload["success"])
        self.assertIn("already been reviewed", payload["message"])
