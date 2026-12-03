from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase

from diagnosis.schema import schema

User = get_user_model()


CLINICIANS_QUERY = """
query Clinicians {
  clinicians { id username email isActive }
}
"""

SET_ACTIVE_MUTATION = """
mutation SetClinicianActive($clinicianId: ID!, $isActive: Boolean!) {
  setClinicianActive(clinicianId: $clinicianId, isActive: $isActive) {
    success
    message
    clinician { id username email isActive }
  }
}
"""


class AdminClinicianManagementTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="admin_manager",
            password="StrongTestPass123!",
            role=User.Role.ADMIN,
        )
        cls.clinician = User.objects.create_user(
            username="clinician_active",
            password="StrongTestPass123!",
            email="active@example.org",
            role=User.Role.CLINICIAN,
        )
        cls.inactive_clinician = User.objects.create_user(
            username="clinician_inactive",
            password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
            is_active=False,
        )
        cls.patient = User.objects.create_user(
            username="patient_account",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )

    @staticmethod
    def context(user=None):
        return SimpleNamespace(request=SimpleNamespace(user=user))

    def execute(self, query, user=None, variables=None):
        return schema.execute_sync(
            query,
            variable_values=variables or {},
            context_value=self.context(user),
        )

    def test_admin_can_list_active_and_inactive_clinicians(self):
        response = self.execute(CLINICIANS_QUERY, self.admin)
        self.assertIsNone(response.errors)
        accounts = response.data["clinicians"]
        self.assertEqual(len(accounts), 2)
        by_name = {item["username"]: item for item in accounts}
        self.assertTrue(by_name["clinician_active"]["isActive"])
        self.assertFalse(by_name["clinician_inactive"]["isActive"])

    def test_non_admin_cannot_list_clinicians(self):
        for user in (self.clinician, self.patient, None):
            response = self.execute(CLINICIANS_QUERY, user)
            self.assertIsNone(response.errors)
            self.assertEqual(response.data["clinicians"], [])

    def test_admin_can_deactivate_clinician(self):
        response = self.execute(
            SET_ACTIVE_MUTATION,
            self.admin,
            {"clinicianId": str(self.clinician.pk), "isActive": False},
        )
        self.assertIsNone(response.errors)
        payload = response.data["setClinicianActive"]
        self.assertTrue(payload["success"])
        self.assertFalse(payload["clinician"]["isActive"])
        self.clinician.refresh_from_db()
        self.assertFalse(self.clinician.is_active)

    def test_admin_can_reactivate_clinician(self):
        response = self.execute(
            SET_ACTIVE_MUTATION,
            self.admin,
            {"clinicianId": str(self.inactive_clinician.pk), "isActive": True},
        )
        self.assertIsNone(response.errors)
        payload = response.data["setClinicianActive"]
        self.assertTrue(payload["success"])
        self.assertTrue(payload["clinician"]["isActive"])
        self.inactive_clinician.refresh_from_db()
        self.assertTrue(self.inactive_clinician.is_active)

    def test_non_admin_cannot_change_clinician_status(self):
        for user in (self.clinician, self.patient, None):
            response = self.execute(
                SET_ACTIVE_MUTATION,
                user,
                {"clinicianId": str(self.clinician.pk), "isActive": False},
            )
            self.assertIsNone(response.errors)
            self.assertFalse(response.data["setClinicianActive"]["success"])
        self.clinician.refresh_from_db()
        self.assertTrue(self.clinician.is_active)

    def test_admin_cannot_change_patient_status_through_clinician_mutation(self):
        response = self.execute(
            SET_ACTIVE_MUTATION,
            self.admin,
            {"clinicianId": str(self.patient.pk), "isActive": False},
        )
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["setClinicianActive"]["success"])
        self.patient.refresh_from_db()
        self.assertTrue(self.patient.is_active)

    def test_unknown_clinician_id_returns_failure(self):
        response = self.execute(
            SET_ACTIVE_MUTATION,
            self.admin,
            {"clinicianId": "999999", "isActive": False},
        )
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["setClinicianActive"]["success"])
