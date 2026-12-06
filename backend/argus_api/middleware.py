
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
import hashlib
import hmac
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken


class JWTAuthenticationMiddleware:
    """
    Populate request.user from a SimpleJWT access token when supplied.

    Preserve Django's existing session authentication when no bearer
    token is present. This allows Django admin and session-based views
    to continue working normally.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        header = request.headers.get("Authorization", "")

        # Preserve Django session authentication when no JWT is supplied.
        if not header.lower().startswith("bearer "):
            return self.get_response(request)

        # If a JWT is supplied, use JWT authentication.
        request.user = self._get_user_from_request(request)

        return self.get_response(request)

    @staticmethod
    def _get_user_from_request(request):
        header = request.headers.get("Authorization", "")
        raw_token = header[7:].strip()

        if not raw_token:
            return AnonymousUser()

        try:
            token = AccessToken(raw_token)
            user_id = token.get("user_id")

            if user_id is None:
                return AnonymousUser()

            user = get_user_model().objects.get(pk=user_id)
            if not user.is_active:
                return AnonymousUser()

            token_fingerprint = token.get("argus_pwd")
            current_fingerprint = hashlib.sha256(
                user.password.encode("utf-8")
            ).hexdigest()
            if not token_fingerprint or not hmac.compare_digest(
                str(token_fingerprint), current_fingerprint
            ):
                return AnonymousUser()

            return user

        except (
            TokenError,
            ValueError,
            TypeError,
            get_user_model().DoesNotExist,
        ):
            return AnonymousUser()
