from types import SimpleNamespace
from django.contrib.auth import get_user_model
from django.test import TestCase
from diagnosis.schema import schema

User = get_user_model()

class AdminPatientManagementTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(username="admin_patients", password="StrongTestPass123!", role=User.Role.ADMIN)
        cls.clinician = User.objects.create_user(username="clinician_patients", password="StrongTestPass123!", role=User.Role.CLINICIAN)
        cls.patient = User.objects.create_user(username="patient_manage", password="StrongTestPass123!", email="patient@example.org", role=User.Role.PATIENT)
        cls.inactive = User.objects.create_user(username="patient_inactive", password="StrongTestPass123!", role=User.Role.PATIENT, is_active=False)

    def execute(self, query, user=None, variables=None):
        context = SimpleNamespace(request=SimpleNamespace(user=user))
        return schema.execute_sync(query, variable_values=variables or {}, context_value=context)

    def test_admin_lists_active_and_inactive_patients(self):
        response = self.execute("{ patientAccounts { id username isActive } }", self.admin)
        self.assertIsNone(response.errors)
        self.assertEqual(len(response.data["patientAccounts"]), 2)

    def test_non_admin_cannot_list_patient_accounts(self):
        for user in (self.clinician, self.patient, None):
            response = self.execute("{ patientAccounts { id username } }", user)
            self.assertIsNone(response.errors)
            self.assertEqual(response.data["patientAccounts"], [])

    def test_admin_can_deactivate_and_reactivate_patient(self):
        mutation = "mutation($id: ID!, $active: Boolean!) { setPatientActive(patientId: $id, isActive: $active) { success patient { isActive } } }"
        response = self.execute(mutation, self.admin, {"id": str(self.patient.pk), "active": False})
        self.assertTrue(response.data["setPatientActive"]["success"])
        self.patient.refresh_from_db(); self.assertFalse(self.patient.is_active)
        response = self.execute(mutation, self.admin, {"id": str(self.patient.pk), "active": True})
        self.assertTrue(response.data["setPatientActive"]["success"])
        self.patient.refresh_from_db(); self.assertTrue(self.patient.is_active)

    def test_patient_mutation_cannot_target_clinician(self):
        mutation = "mutation($id: ID!) { setPatientActive(patientId: $id, isActive: false) { success } }"
        response = self.execute(mutation, self.admin, {"id": str(self.clinician.pk)})
        self.assertFalse(response.data["setPatientActive"]["success"])

    def test_admin_can_reset_patient_password(self):
        mutation = "mutation($id: ID!, $password: String!) { resetPatientPassword(patientId: $id, newPassword: $password) { success } }"
        response = self.execute(mutation, self.admin, {"id": str(self.patient.pk), "password": "NewStrongPatientPass123!"})
        self.assertTrue(response.data["resetPatientPassword"]["success"])
        self.patient.refresh_from_db(); self.assertTrue(self.patient.check_password("NewStrongPatientPass123!"))

    def test_non_admin_cannot_reset_patient_password(self):
        mutation = "mutation($id: ID!, $password: String!) { resetPatientPassword(patientId: $id, newPassword: $password) { success } }"
        response = self.execute(mutation, self.clinician, {"id": str(self.patient.pk), "password": "NewStrongPatientPass123!"})
        self.assertFalse(response.data["resetPatientPassword"]["success"])
