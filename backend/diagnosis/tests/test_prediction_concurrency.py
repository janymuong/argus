from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection
from django.test import TransactionTestCase, skipUnlessDBFeature
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from unittest.mock import patch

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
    }
    ... on PredictionError { message }
  }
}
"""


def jpeg_upload():
    output = BytesIO()
    Image.new("RGB", (128, 128), color=(100, 120, 140)).save(output, format="JPEG")
    return SimpleUploadedFile(
        "fundus.jpg", output.getvalue(), content_type="image/jpeg"
    )


@skipUnlessDBFeature("has_select_for_update")
class PredictionConcurrencyTests(TransactionTestCase):
    """Exercise competing requests using independent database connections."""

    reset_sequences = True

    def setUp(self):
        self.clinician = User.objects.create_user(
            username="concurrent_clinician",
            password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
        )
        self.patient = User.objects.create_user(
            username="concurrent_patient",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )
        self.session = ScreeningSession.objects.create(
            clinician=self.clinician,
            patient=self.patient,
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

    def _execute_in_thread(self, eye_side, *, session_id=None, idempotency_key=None):
        close_old_connections()
        try:
            # Fetch thread-local ORM instances on this worker's connection.
            clinician = User.objects.get(pk=self.clinician.pk)
            patient = User.objects.get(pk=self.patient.pk)
            output = BytesIO()
            Image.new("RGB", (128, 128), color=(100, 120, 140)).save(
                output, format="JPEG"
            )
            upload = SimpleUploadedFile(
                f"{eye_side.lower()}.jpg",
                output.getvalue(),
                content_type="image/jpeg",
            )
            return schema.execute_sync(
                PREDICT_MUTATION,
                variable_values={
                    "image": upload,
                    "patientId": str(patient.pk),
                    "eyeSide": eye_side,
                    "sessionId": str(session_id) if session_id is not None else None,
                    "idempotencyKey": idempotency_key,
                },
                context_value=type(
                    "Context",
                    (),
                    {"request": type("Request", (), {"user": clinician})()},
                )(),
            )
        finally:
            close_old_connections()

    def _run_competing_requests(self, eye_sides, *, session_id="use-fixture", idempotency_key=None):
        if session_id == "use-fixture":
            session_id = self.session.pk
        barrier = Barrier(2)

        def synchronized_prediction(_image):
            # Ensure both requests finish their early duplicate check and reach
            # inference before either is allowed to persist.
            barrier.wait(timeout=15)
            return self.model_result()

        with patch("diagnosis.schema.get_model") as get_model:
            get_model.return_value.predict.side_effect = synchronized_prediction
            with ThreadPoolExecutor(max_workers=2) as executor:
                futures = [
                    executor.submit(
                        self._execute_in_thread, eye,
                        session_id=session_id, idempotency_key=idempotency_key,
                    )
                    for eye in eye_sides
                ]
                return [future.result(timeout=30) for future in futures]


    def test_simultaneous_first_eye_requests_share_one_idempotent_session(self):
        # a fresh key with no session ID models two requests racing to create
        # the first eye/session after the client has lost the initial response.
        barrier = Barrier(2)
        key = "b4a6e7d8-2c31-4a9b-8c5d-6e7f8a9b0c1d"

        def synchronized_prediction(_image):
            barrier.wait(timeout=15)
            return self.model_result()

        with patch("diagnosis.schema.get_model") as get_model:
            get_model.return_value.predict.side_effect = synchronized_prediction
            with ThreadPoolExecutor(max_workers=2) as executor:
                futures = [
                    executor.submit(
                        self._execute_in_thread, eye,
                        session_id=None, idempotency_key=key,
                    )
                    for eye in ("OD", "OS")
                ]
                responses = [future.result(timeout=30) for future in futures]

        self.assertTrue(all(response.errors is None for response in responses))
        payloads = [response.data["predict"] for response in responses]
        self.assertEqual(
            [payload["__typename"] for payload in payloads],
            ["PredictionResult", "PredictionResult"],
        )
        self.assertEqual(payloads[0]["sessionId"], payloads[1]["sessionId"])
        self.assertEqual(ScreeningSession.objects.count(), 2)  # original fixture + one new session
        self.assertEqual(
            set(ScreeningRecord.objects.filter(session_id=payloads[0]["sessionId"]).values_list("eye_side", flat=True)),
            {"OD", "OS"},
        )
        completed_session = ScreeningSession.objects.get(pk=payloads[0]["sessionId"])
        self.assertEqual(completed_session.status, ScreeningSession.Status.COMPLETED)
        self.assertIsNotNone(completed_session.completed_at)

    def test_simultaneous_different_eyes_both_persist_in_one_session(self):
        responses = self._run_competing_requests(["OD", "OS"])

        self.assertTrue(all(response.errors is None for response in responses))
        payloads = [response.data["predict"] for response in responses]
        self.assertEqual(
            [payload["__typename"] for payload in payloads],
            ["PredictionResult", "PredictionResult"],
        )
        self.assertEqual(
            set(ScreeningRecord.objects.filter(session=self.session).values_list(
                "eye_side", flat=True
            )),
            {"OD", "OS"},
        )
        self.assertEqual(
            ScreeningRecord.objects.filter(session=self.session).count(), 2
        )
        self.session.refresh_from_db()
        self.assertEqual(self.session.status, ScreeningSession.Status.COMPLETED)
        self.assertIsNotNone(self.session.completed_at)
        self.assertEqual(ScreeningSession.objects.count(), 1)

    def test_simultaneous_same_eye_creates_only_one_record(self):
        responses = self._run_competing_requests(["OD", "OD"])

        self.assertTrue(all(response.errors is None for response in responses))
        payloads = [response.data["predict"] for response in responses]
        self.assertEqual(
            sorted(payload["__typename"] for payload in payloads),
            ["PredictionError", "PredictionResult"],
        )
        self.assertEqual(
            ScreeningRecord.objects.filter(
                session=self.session, eye_side="OD"
            ).count(),
            1,
        )
        self.assertEqual(ScreeningRecord.objects.filter(session=self.session).count(), 1)
        error_payload = next(
            payload for payload in payloads
            if payload["__typename"] == "PredictionError"
        )
        self.assertIn("already has a result", error_payload["message"])
