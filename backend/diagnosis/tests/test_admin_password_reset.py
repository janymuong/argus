from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from argus_api.middleware import JWTAuthenticationMiddleware
from diagnosis.schema import schema

User = get_user_model()

RESET_MUTATION = """
mutation Reset($id: ID!, $password: String!) {
  resetClinicianPassword(clinicianId: $id, newPassword: $password) {
    success message clinician { id username isActive }
  }
}
"""


class AdminClinicianPasswordResetTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="reset_admin", password="AdminPassword123!", role=User.Role.ADMIN
        )
        cls.clinician = User.objects.create_user(
            username="reset_clinician", password="OldClinicianPassword123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="reset_patient", password="PatientPassword123!", role=User.Role.PATIENT
        )

    def execute(self, user, clinician_id=None, password="NewClinicianPassword456!"):
        return schema.execute_sync(
            RESET_MUTATION,
            variable_values={"id": str(clinician_id or self.clinician.pk), "password": password},
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def test_admin_can_reset_password_and_revoke_old_access_and_refresh_tokens(self):
        old_refresh = RefreshToken.for_user(self.clinician)
        old_refresh["argus_pwd"] = __import__("hashlib").sha256(self.clinician.password.encode()).hexdigest()
        old_access = old_refresh.access_token

        response = self.execute(self.admin)
        self.assertIsNone(response.errors)
        payload = response.data["resetClinicianPassword"]
        self.assertTrue(payload["success"])
        self.assertTrue(payload["message"].startswith("Password reset"))

        self.clinician.refresh_from_db()
        self.assertTrue(self.clinician.check_password("NewClinicianPassword456!"))
        self.assertFalse(self.clinician.check_password("OldClinicianPassword123!"))
        request = SimpleNamespace(headers={"Authorization": f"Bearer {old_access}"})
        self.assertFalse(JWTAuthenticationMiddleware._get_user_from_request(request).is_authenticated)

        with self.assertRaises(Exception):
            RefreshToken(str(old_refresh))

    def test_non_admin_cannot_reset_password(self):
        for user in (self.clinician, self.patient, None):
            response = self.execute(user)
            self.assertIsNone(response.errors)
            self.assertFalse(response.data["resetClinicianPassword"]["success"])
        self.clinician.refresh_from_db()
        self.assertTrue(self.clinician.check_password("OldClinicianPassword123!"))

    def test_admin_cannot_reset_patient_password_through_clinician_mutation(self):
        response = self.execute(self.admin, self.patient.pk)
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["resetClinicianPassword"]["success"])
        self.patient.refresh_from_db()
        self.assertTrue(self.patient.check_password("PatientPassword123!"))

    def test_weak_password_is_rejected(self):
        response = self.execute(self.admin, password="123")
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["resetClinicianPassword"]["success"])
        self.clinician.refresh_from_db()
        self.assertTrue(self.clinician.check_password("OldClinicianPassword123!"))

    def test_unknown_clinician_returns_failure(self):
        response = self.execute(self.admin, clinician_id="999999")
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["resetClinicianPassword"]["success"])

    def test_new_tokens_include_password_fingerprint_and_authenticate(self):
        from diagnosis.schema import _issue_tokens
        payload = _issue_tokens(self.clinician, "test")
        request = SimpleNamespace(headers={"Authorization": f"Bearer {payload.access_token}"})
        authenticated = JWTAuthenticationMiddleware._get_user_from_request(request)
        self.assertEqual(authenticated.pk, self.clinician.pk)
