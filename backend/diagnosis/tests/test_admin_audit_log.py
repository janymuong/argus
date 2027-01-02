from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase

from diagnosis.models import AdminAuditEvent
from diagnosis.schema import schema

User = get_user_model()


class AdminAuditLogTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user(
            username="audit_admin", password="StrongTestPass123!", role=User.Role.ADMIN
        )
        cls.clinician = User.objects.create_user(
            username="audit_clinician", password="StrongTestPass123!", role=User.Role.CLINICIAN
        )
        cls.patient = User.objects.create_user(
            username="audit_patient", password="StrongTestPass123!", role=User.Role.PATIENT
        )

    def execute(self, query, user=None, variables=None):
        context = SimpleNamespace(request=SimpleNamespace(user=user))
        return schema.execute_sync(query, variable_values=variables or {}, context_value=context)

    def test_admin_status_changes_are_recorded_without_secrets(self):
        query = "mutation($id: ID!) { setPatientActive(patientId: $id, isActive: false) { success } }"
        result = self.execute(query, self.admin, {"id": str(self.patient.pk)})
        self.assertIsNone(result.errors)
        self.assertTrue(result.data["setPatientActive"]["success"])
        event = AdminAuditEvent.objects.get(target_user=self.patient)
        self.assertEqual(event.action, AdminAuditEvent.Action.PATIENT_DEACTIVATED)
        self.assertEqual(event.actor, self.admin)
        self.assertNotIn("password", str(event.details).lower())

    def test_clinician_status_change_is_recorded(self):
        query = "mutation($id: ID!) { setClinicianActive(clinicianId: $id, isActive: false) { success } }"
        result = self.execute(query, self.admin, {"id": str(self.clinician.pk)})
        self.assertIsNone(result.errors)
        self.assertTrue(result.data["setClinicianActive"]["success"])
        self.assertTrue(AdminAuditEvent.objects.filter(
            target_user=self.clinician, action=AdminAuditEvent.Action.CLINICIAN_DEACTIVATED
        ).exists())

    def test_admin_can_read_events_and_non_admin_cannot(self):
        AdminAuditEvent.objects.create(
            actor=self.admin, target_user=self.patient, target_username=self.patient.username,
            target_role=self.patient.role, action=AdminAuditEvent.Action.PATIENT_ACTIVATED,
        )
        query = "{ adminAuditLog(limit: 20) { id action actorUsername targetUsername targetRole } }"
        admin_result = self.execute(query, self.admin)
        self.assertIsNone(admin_result.errors)
        self.assertEqual(len(admin_result.data["adminAuditLog"]), 1)
        for user in (self.clinician, self.patient, None):
            result = self.execute(query, user)
            self.assertIsNone(result.errors)
            self.assertEqual(result.data["adminAuditLog"], [])

    def test_password_reset_events_do_not_store_password(self):
        query = "mutation($id: ID!, $password: String!) { resetPatientPassword(patientId: $id, newPassword: $password) { success } }"
        result = self.execute(query, self.admin, {
            "id": str(self.patient.pk), "password": "NewStrongAuditPass123!",
        })
        self.assertIsNone(result.errors)
        self.assertTrue(result.data["resetPatientPassword"]["success"])
        event = AdminAuditEvent.objects.get(target_user=self.patient)
        self.assertEqual(event.action, AdminAuditEvent.Action.PATIENT_PASSWORD_RESET)
        self.assertEqual(event.details, {})
        self.assertNotIn("NewStrongAuditPass123!", str(event))
