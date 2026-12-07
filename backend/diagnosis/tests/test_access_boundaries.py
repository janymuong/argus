from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from diagnosis.models import ScreeningRecord
from diagnosis.schema import schema

User = get_user_model()

SCREENING_HISTORY_QUERY = """
query ScreeningHistory {
  screeningHistory {
    id
    patientUsername
    clinicianUsername
    predictedClass
  }
}
"""

PATIENTS_QUERY = """
query Patients {
  patients { id username email role }
}
"""

PATIENT_DETAIL_QUERY = """
query PatientDetail($patientId: ID!) {
  patientDetail(patientId: $patientId) {
    id
    username
    screeningRecords { id clinicianUsername predictedClass }
  }
}
"""

LOGOUT_MUTATION = """
mutation Logout($refreshToken: String!) {
  logout(refreshToken: $refreshToken) { success message }
}
"""


class GraphQLAccessBoundaryTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.clinician = User.objects.create_user(
            username="boundary_clinician",
            password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
        )
        cls.other_clinician = User.objects.create_user(
            username="boundary_other_clinician",
            password="StrongTestPass123!",
            role=User.Role.CLINICIAN,
        )
        cls.patient = User.objects.create_user(
            username="boundary_patient",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )
        cls.other_patient = User.objects.create_user(
            username="boundary_other_patient",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )
        cls.admin = User.objects.create_user(
            username="boundary_admin",
            password="StrongTestPass123!",
            role=User.Role.ADMIN,
        )

        cls.own_record = ScreeningRecord.objects.create(
            patient=cls.patient,
            clinician=cls.clinician,
            predicted_class="Moderate",
            confidence=0.8,
            all_probabilities={"Moderate": 0.8},
        )
        cls.other_clinician_record = ScreeningRecord.objects.create(
            patient=cls.patient,
            clinician=cls.other_clinician,
            predicted_class="Mild",
            confidence=0.7,
            all_probabilities={"Mild": 0.7},
        )
        cls.other_patient_record = ScreeningRecord.objects.create(
            patient=cls.other_patient,
            clinician=cls.clinician,
            predicted_class="Severe",
            confidence=0.9,
            all_probabilities={"Severe": 0.9},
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

    def test_patient_sees_only_their_own_screening_history(self):
        response = self.execute(SCREENING_HISTORY_QUERY, self.patient)
        self.assertIsNone(response.errors)
        rows = response.data["screeningHistory"]
        self.assertEqual(len(rows), 2)
        self.assertEqual({row["patientUsername"] for row in rows}, {self.patient.username})

    def test_clinician_sees_only_screenings_they_performed(self):
        response = self.execute(SCREENING_HISTORY_QUERY, self.clinician)
        self.assertIsNone(response.errors)
        rows = response.data["screeningHistory"]
        self.assertEqual(len(rows), 2)
        self.assertEqual(
            {row["clinicianUsername"] for row in rows}, {self.clinician.username}
        )

    def test_admin_screening_history_is_explicitly_global(self):
        response = self.execute(SCREENING_HISTORY_QUERY, self.admin)
        self.assertIsNone(response.errors)
        self.assertEqual(len(response.data["screeningHistory"]), 3)

    def test_patient_directory_is_clinician_only(self):
        for user in (self.patient, self.admin, None):
            response = self.execute(PATIENTS_QUERY, user)
            self.assertIsNone(response.errors)
            self.assertEqual(response.data["patients"], [])

        clinician_response = self.execute(PATIENTS_QUERY, self.clinician)
        self.assertIsNone(clinician_response.errors)
        names = {item["username"] for item in clinician_response.data["patients"]}
        self.assertEqual(names, {self.patient.username, self.other_patient.username})

    def test_patient_detail_is_limited_to_requesting_clinicians_records(self):
        response = self.execute(
            PATIENT_DETAIL_QUERY,
            self.clinician,
            {"patientId": str(self.patient.pk)},
        )
        self.assertIsNone(response.errors)
        profile = response.data["patientDetail"]
        self.assertEqual(profile["username"], self.patient.username)
        self.assertEqual(len(profile["screeningRecords"]), 1)
        self.assertEqual(
            profile["screeningRecords"][0]["clinicianUsername"],
            self.clinician.username,
        )

    def test_patient_and_admin_cannot_open_clinician_patient_detail(self):
        for user in (self.patient, self.admin, None):
            response = self.execute(
                PATIENT_DETAIL_QUERY,
                user,
                {"patientId": str(self.patient.pk)},
            )
            self.assertIsNone(response.errors)
            self.assertIsNone(response.data["patientDetail"])


class LogoutOwnershipTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="logout_owner",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )
        self.other_user = User.objects.create_user(
            username="logout_other",
            password="StrongTestPass123!",
            role=User.Role.PATIENT,
        )

    def execute_logout(self, user, refresh_token):
        return schema.execute_sync(
            LOGOUT_MUTATION,
            variable_values={"refreshToken": refresh_token},
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def test_user_can_revoke_their_own_refresh_token(self):
        refresh = RefreshToken.for_user(self.user)
        response = self.execute_logout(self.user, str(refresh))
        self.assertIsNone(response.errors)
        self.assertTrue(response.data["logout"]["success"])
        with self.assertRaises(TokenError):
            RefreshToken(str(refresh))

    def test_user_cannot_revoke_another_users_refresh_token(self):
        refresh = RefreshToken.for_user(self.other_user)
        response = self.execute_logout(self.user, str(refresh))
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["logout"]["success"])
        # The rightful owner's refresh token remains usable.
        self.assertEqual(str(RefreshToken(str(refresh)).get("user_id")), str(self.other_user.pk))

    def test_unauthenticated_request_cannot_revoke_refresh_token(self):
        refresh = RefreshToken.for_user(self.user)
        response = self.execute_logout(None, str(refresh))
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["logout"]["success"])
        self.assertEqual(str(RefreshToken(str(refresh)).get("user_id")), str(self.user.pk))
