from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from argus_api.middleware import JWTAuthenticationMiddleware
from diagnosis.schema import _issue_tokens, schema

User = get_user_model()

CHANGE_PASSWORD_MUTATION = """
mutation ChangeMyPassword($current: String!, $new: String!) {
  changeMyPassword(currentPassword: $current, newPassword: $new) {
    success
    message
  }
}
"""


class AccountPasswordChangeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = [
            User.objects.create_user(
                username=f"password_user_{role}",
                password="OriginalSecurePassword123!",
                role=role,
            )
            for role in (User.Role.PATIENT, User.Role.CLINICIAN, User.Role.ADMIN)
        ]

    def execute(self, user, current="OriginalSecurePassword123!", new="DifferentSecurePassword456!"):
        return schema.execute_sync(
            CHANGE_PASSWORD_MUTATION,
            variable_values={"current": current, "new": new},
            context_value=SimpleNamespace(request=SimpleNamespace(user=user)),
        )

    def test_each_authenticated_role_can_change_own_password_and_old_tokens_are_revoked(self):
        for user in self.users:
            with self.subTest(role=user.role):
                tokens = _issue_tokens(user, "test")
                old_refresh = tokens.refresh_token
                old_access = tokens.access_token

                response = self.execute(user)
                self.assertIsNone(response.errors)
                payload = response.data["changeMyPassword"]
                self.assertTrue(payload["success"])

                user.refresh_from_db()
                self.assertTrue(user.check_password("DifferentSecurePassword456!"))
                request = SimpleNamespace(headers={"Authorization": f"Bearer {old_access}"})
                self.assertFalse(JWTAuthenticationMiddleware._get_user_from_request(request).is_authenticated)
                with self.assertRaises(TokenError):
                    RefreshToken(old_refresh)

    def test_wrong_current_password_is_rejected(self):
        response = self.execute(self.users[0], current="incorrect-current-password")
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["changeMyPassword"]["success"])
        self.users[0].refresh_from_db()
        self.assertTrue(self.users[0].check_password("OriginalSecurePassword123!"))

    def test_weak_password_is_rejected(self):
        response = self.execute(self.users[0], new="123")
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["changeMyPassword"]["success"])
        self.users[0].refresh_from_db()
        self.assertTrue(self.users[0].check_password("OriginalSecurePassword123!"))

    def test_current_password_cannot_be_reused(self):
        response = self.execute(self.users[0], new="OriginalSecurePassword123!")
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["changeMyPassword"]["success"])

    def test_unauthenticated_request_is_rejected(self):
        response = self.execute(None)
        self.assertIsNone(response.errors)
        self.assertFalse(response.data["changeMyPassword"]["success"])
