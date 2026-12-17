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
mutation Predict($image: Upload!, $patientId: ID!, $eyeSide: String!, $sessionId: ID) {
  predict(image: $image, patientId: $patientId, eyeSide: $eyeSide, sessionId: $sessionId) {
    __typename
    ... on PredictionResult { screeningRecordId sessionId eyeSide predictedClass confidence }
    ... on PredictionError { message }
  }
}
"""


def jpeg_upload():
    output = BytesIO()
    Image.new("RGB", (128, 128), color=(100, 120, 140)).save(output, format="JPEG")
    return SimpleUploadedFile("fundus.jpg", output.getvalue(), content_type="image/jpeg")


class PredictionErrorHandlingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="error_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="error_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )
        cls.inactive_patient = User.objects.create_user(
            username="inactive_patient", password="StrongTestPass123!", role=User.Role.PATIENT,
            is_active=False,
        )

    def execute_predict(self, *, patient=None, session_id=None):
        return schema.execute_sync(
            PREDICT_MUTATION,
            variable_values={
                "image": jpeg_upload(),
                "patientId": str((patient or self.patient).pk),
                "eyeSide": "OD",
                "sessionId": str(session_id) if session_id is not None else None,
            },
            context_value=SimpleNamespace(
                request=SimpleNamespace(user=self.clinician)
            ),
        )

    def assert_no_partial_screening(self):
        self.assertEqual(ScreeningSession.objects.count(), 0)
        self.assertEqual(ScreeningRecord.objects.count(), 0)

    @patch("diagnosis.schema.get_model", side_effect=FileNotFoundError("missing model"))
    def test_missing_model_returns_safe_error_without_creating_session(self, _get_model):
        response = self.execute_predict()
        self.assertIsNone(response.errors)
        payload = response.data["predict"]
        self.assertEqual(payload["__typename"], "PredictionError")
        self.assertEqual(payload["message"], "The prediction model is currently unavailable.")
        self.assert_no_partial_screening()

    @patch("diagnosis.schema.get_model")
    def test_runtime_inference_failure_returns_safe_error_without_partial_record(self, get_model):
        get_model.return_value.predict.side_effect = RuntimeError("internal runtime detail")
        response = self.execute_predict()
        self.assertIsNone(response.errors)
        payload = response.data["predict"]
        self.assertEqual(payload["__typename"], "PredictionError")
        self.assertEqual(
            payload["message"],
            "The image could not be analysed. Please try another image.",
        )
        self.assertNotIn("internal runtime detail", payload["message"])
        self.assert_no_partial_screening()

    @patch("diagnosis.schema.get_model")
    def test_malformed_model_output_returns_safe_error_without_partial_record(self, get_model):
        get_model.return_value.predict.return_value = {
            "predicted_class": "Moderate",
            "confidence": 0.82,
            "all_probabilities": {"Moderate": "not-a-number"},
        }
        response = self.execute_predict()
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assertEqual(
            response.data["predict"]["message"],
            "The image could not be analysed. Please try another image.",
        )
        self.assert_no_partial_screening()

    @patch("diagnosis.schema.get_model")
    def test_non_normalized_probabilities_are_rejected(self, get_model):
        get_model.return_value.predict.return_value = {
            "predicted_class": "Moderate",
            "confidence": 0.82,
            "all_probabilities": {
                "No DR": 0.03,
                "Mild": 0.10,
                "Moderate": 0.82,
                "Severe": 0.10,
                "Proliferative DR": 0.05,
            },
        }
        response = self.execute_predict()
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        self.assert_no_partial_screening()

    @patch("diagnosis.schema.get_model")
    def test_inactive_patient_is_rejected_before_model_load(self, get_model):
        response = self.execute_predict(patient=self.inactive_patient)
        self.assertIsNone(response.errors)
        self.assertEqual(response.data["predict"]["__typename"], "PredictionError")
        get_model.assert_not_called()
        self.assert_no_partial_screening()

    @patch("diagnosis.schema.get_model")
    def test_successful_prediction_persists_complete_result_and_session(self, get_model):
        get_model.return_value.predict.return_value = {
            "predicted_class": "Moderate",
            "confidence": 0.82,
            "all_probabilities": {
                "No DR": 0.03,
                "Mild": 0.10,
                "Moderate": 0.82,
                "Severe": 0.03,
                "Proliferative DR": 0.02,
            },
        }
        response = self.execute_predict()
        self.assertIsNone(response.errors)
        payload = response.data["predict"]
        self.assertEqual(payload["__typename"], "PredictionResult")

        record = ScreeningRecord.objects.get(pk=payload["screeningRecordId"])
        self.assertEqual(ScreeningSession.objects.count(), 1)
        self.assertEqual(record.session_id, int(payload["sessionId"]))
        self.assertEqual(record.patient, self.patient)
        self.assertEqual(record.clinician, self.clinician)
        self.assertEqual(record.eye_side, "OD")
        self.assertEqual(record.predicted_class, "Moderate")
        self.assertAlmostEqual(record.confidence, 0.82)
        self.assertEqual(record.all_probabilities["Moderate"], 0.82)
        self.assertFalse(record.is_reviewed)
