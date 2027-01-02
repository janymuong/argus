"""GraphQL schema for Argus diagnosis and authentication."""

from io import BytesIO
import hashlib
from enum import Enum
import logging
import math
import warnings
from datetime import datetime
from uuid import UUID
from typing import Annotated, List, Optional, Union

import strawberry
from strawberry.types import Info
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from strawberry.file_uploads import Upload
from PIL import Image, UnidentifiedImageError
from django.utils import timezone

from diagnosis.inference import get_model
from diagnosis.models import AdminAuditEvent, ScreeningAuditEvent, ScreeningRecord, ScreeningSession


logger = logging.getLogger(__name__)

User = get_user_model()


def _read_valid_screening_image(upload: Upload) -> Image.Image:
    """Read and validate an uploaded fundus image before model inference.

    NOTE: limits are configurable in Django settings. 
    The byte read is bounded so a
    multipart upload cannot cause an unbounded in-memory read here.
    """
    max_bytes = int(getattr(settings, "ARGUS_MAX_UPLOAD_BYTES", 10 * 1024 * 1024))
    max_dimension = int(getattr(settings, "ARGUS_MAX_IMAGE_DIMENSION", 6000))
    max_pixels = int(getattr(settings, "ARGUS_MAX_IMAGE_PIXELS", 25_000_000))
    allowed_formats = set(getattr(
        settings, "ARGUS_ALLOWED_IMAGE_FORMATS", ("JPEG", "PNG", "WEBP")
    ))

    raw_bytes = upload.read(max_bytes + 1)
    if not raw_bytes:
        raise ValueError("The uploaded image is empty.")
    if len(raw_bytes) > max_bytes:
        raise ValueError(f"Image is too large. Maximum upload size is {max_bytes / (1024 * 1024):g} MB.")

    try:
        # convert Pillow's decompression-bomb warning into a rejected upload.
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw_bytes)) as source:
                image_format = (source.format or '').upper()
                if image_format not in allowed_formats:
                    raise ValueError('Unsupported image format. Upload a JPEG, PNG or WebP image.')

                width, height = source.size
                if width < 1 or height < 1:
                    raise ValueError('The uploaded image has invalid dimensions.')
                if width > max_dimension or height > max_dimension:
                    raise ValueError(f"Image dimensions exceed the {max_dimension:,}-pixel limit.")
                if width * height > max_pixels:
                    raise ValueError(f"Image resolution is too large. Maximum is {max_pixels / 1_000_000:g} megapixels.")
                if getattr(source, "n_frames", 1) != 1:
                    raise ValueError("Animated images are not supported. Upload a single-frame image.")

                source.verify()

            # re-open after verify(), then fully decode before handing it to inference.
            with Image.open(BytesIO(raw_bytes)) as decoded:
                decoded.load()
                return decoded.copy()
    except ValueError:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as exc:
        raise ValueError("Uploaded file is not a valid or safe image.") from exc


@strawberry.enum
class UserRole(str, Enum):
    PATIENT = "patient"
    CLINICIAN = "clinician"
    ADMIN = "admin"


@strawberry.type
class UserType:
    id: strawberry.ID
    username: str
    email: str
    role: UserRole


def to_user_type(user: User) -> UserType: # type: ignore
    return UserType(
        id=strawberry.ID(str(user.pk)),
        username=user.username,
        email=user.email,
        role=UserRole(user.role),
    )


@strawberry.type
class ClinicianAccountType:
    id: strawberry.ID
    username: str
    email: str
    is_active: bool


@strawberry.type
class ClinicianAdminPayload:
    success: bool
    message: str
    clinician: Optional[ClinicianAccountType] = None


@strawberry.type
class PatientAccountType:
    id: strawberry.ID
    username: str
    email: str
    is_active: bool


@strawberry.type
class PatientAdminPayload:
    success: bool
    message: str
    patient: Optional[PatientAccountType] = None


@strawberry.type
class AdminAuditEventType:
    id: strawberry.ID
    action: str
    actor_username: Optional[str]
    target_username: str
    target_role: str
    details: strawberry.scalars.JSON
    created_at: datetime


def _record_admin_audit(actor, target, action, details=None):
    """Persist an administrative action without recording credentials or secrets."""
    AdminAuditEvent.objects.create(
        actor=actor, target_user=target, target_username=target.username,
        target_role=target.role, action=action, details=details or {},
    )


@strawberry.type
class AuthPayload:
    success: bool
    message: str
    user: Optional[UserType] = None
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None


@strawberry.type
class LogoutPayload:
    success: bool
    message: str


@strawberry.type
class AccountActionPayload:
    success: bool
    message: str


@strawberry.type
class ClassProbability:
    label: str
    probability: float

@strawberry.type
class ScreeningRecordType:
    id: strawberry.ID
    session_id: Optional[strawberry.ID]
    eye_side: str
    patient_username: str
    clinician_username: str
    predicted_class: Optional[str]
    confidence: Optional[float]
    all_probabilities: Optional[List[ClassProbability]]
    created_at: datetime
    clinical_assessment: str
    follow_up_required: bool
    reviewed_by_username: Optional[str]
    reviewed_at: Optional[datetime]
    is_reviewed: bool
    session_status: Optional[str]

@strawberry.type
class IncompleteScreeningSessionType:
    id: strawberry.ID
    patient_id: strawberry.ID
    patient_username: str
    patient_email: str
    created_at: datetime
    expires_at: datetime
    status: str
    idempotency_key: Optional[str]
    completed_eye_sides: List[str]
    records: List[ScreeningRecordType]


@strawberry.type
class PatientProfileType:
    id: strawberry.ID
    username: str
    email: str
    screening_records: List[ScreeningRecordType]


@strawberry.type
class ScreeningSessionActionPayload:
    success: bool
    message: str
    status: Optional[str] = None

@strawberry.type
class ScreeningAuditEventType:
    id: strawberry.ID
    action: str
    actor_username: Optional[str]
    session_id: Optional[strawberry.ID]
    record_id: Optional[strawberry.ID]
    details: strawberry.scalars.JSON
    created_at: datetime
    
@strawberry.type
class ScreeningReviewPayload:
    success: bool
    message: str
    record: Optional[ScreeningRecordType] = None

@strawberry.type
class PredictionResult:
    screening_record_id: strawberry.ID
    session_id: strawberry.ID
    eye_side: str
    predicted_class: str
    confidence: float
    all_probabilities: List[ClassProbability]


@strawberry.type
class PredictionError:
    message: str


PredictionResponse = Annotated[
    Union[PredictionResult, PredictionError],
    strawberry.union("PredictionResponse"),
]


def get_request(info: Info):
    """Return the Django request from Strawberry's GraphQL context."""
    context = info.context

    request = getattr(context, "request", None)
    if request is not None:
        return request

    if isinstance(context, dict):
        return context.get("request")

    return None


def authenticated_user(info: Info):
    """Return the authenticated Django user, or None."""
    request = get_request(info)

    if request is None:
        return None

    user = getattr(request, "user", None)

    if not user or not user.is_authenticated:
        return None

    return user

def to_screening_record_type(
    record: ScreeningRecord, *, disclose_prediction: bool = True
) -> ScreeningRecordType:
    """Serialize a screening record, optionally withholding unreviewed model output."""
    can_disclose = disclose_prediction or record.is_reviewed
    return ScreeningRecordType(
        id=strawberry.ID(str(record.pk)),
        session_id=(strawberry.ID(str(record.session_id)) if record.session_id else None),
        eye_side=record.eye_side,
        patient_username=record.patient.username,
        clinician_username=record.clinician.username,
        predicted_class=(record.predicted_class if can_disclose else None),
        confidence=(record.confidence if can_disclose else None),
        all_probabilities=([
            ClassProbability(
                label=label,
                probability=float(probability),
            )
            for label, probability in (record.all_probabilities or {}).items()
        ] if can_disclose else None),
        created_at=record.created_at,
        clinical_assessment=(record.clinical_assessment if can_disclose else ""),
        follow_up_required=(record.follow_up_required if can_disclose else False),
        reviewed_by_username=(
            record.reviewed_by.username if can_disclose and record.reviewed_by else None
        ),
        reviewed_at=(record.reviewed_at if can_disclose else None),
        is_reviewed=record.is_reviewed,
        session_status=(record.session.status if record.session_id else None),
    )

def _record_screening_audit(*, action, actor=None, session=None, record=None, details=None):
    """Persist a minimal, non-clinical audit event inside the caller's transaction."""
    return ScreeningAuditEvent.objects.create(
        action=action,
        actor=actor,
        session=session,
        record=record,
        details=details or {},
    )


def _expire_session_if_needed(session: ScreeningSession, now=None) -> bool:
    """Persist expiry for an unfinished session whose deadline has passed."""
    now = now or timezone.now()
    if (
        session.status == ScreeningSession.Status.IN_PROGRESS
        and session.expires_at <= now
    ):
        session.status = ScreeningSession.Status.EXPIRED
        session.save(update_fields=["status"])
        _record_screening_audit(
            action=ScreeningAuditEvent.Action.EXPIRED,
            session=session,
            details={"reason": "expiry_deadline"},
        )
        return True
    return session.status == ScreeningSession.Status.EXPIRED


@strawberry.type
class Query:
    @strawberry.field
    def health(self) -> str:
        return "ok"

    @strawberry.field
    def me(self, info: Info) -> Optional[UserType]:
        user = authenticated_user(info)
        return to_user_type(user) if user else None

    @strawberry.field
    def patients(
        self,
        info: Info,
        search: Optional[str] = None,
    ) -> List[UserType]:
        """List active patient accounts for clinicians, optionally by username/email."""
        user = authenticated_user(info)
        if user is None or user.role != User.Role.CLINICIAN:
            return []

        patients = User.objects.filter(
            role=User.Role.PATIENT,
            is_active=True,
        )

        term = (search or "").strip()
        if term:
            patients = patients.filter(
                Q(username__icontains=term) | Q(email__icontains=term)
            )

        return [
            to_user_type(patient)
            for patient in patients.order_by("username")[:100]
        ]

    @strawberry.field
    def screening_audit_log(self, info: Info, limit: int = 100) -> List[ScreeningAuditEventType]:
        """Return the authenticated clinician's own audit events only."""
        clinician = authenticated_user(info)
        if clinician is None or clinician.role != User.Role.CLINICIAN:
            return []
        safe_limit = max(1, min(int(limit), 200))
        events = (
            ScreeningAuditEvent.objects
            .filter(session__clinician=clinician)
            .select_related("actor", "session", "record")
            .order_by("-created_at")[:safe_limit]
        )
        return [
            ScreeningAuditEventType(
                id=strawberry.ID(str(event.pk)),
                action=event.action,
                actor_username=event.actor.username if event.actor else None,
                session_id=strawberry.ID(str(event.session_id)) if event.session_id else None,
                record_id=strawberry.ID(str(event.record_id)) if event.record_id else None,
                details=event.details,
                created_at=event.created_at,
            )
            for event in events
        ]

    @strawberry.field
    def admin_audit_log(self, info: Info, limit: int = 100) -> List[AdminAuditEventType]:
        """Return account-management events to administrators only."""
        admin_user = authenticated_user(info)
        if admin_user is None or admin_user.role != User.Role.ADMIN:
            return []
        safe_limit = max(1, min(int(limit), 200))
        events = AdminAuditEvent.objects.select_related("actor").order_by("-created_at")[:safe_limit]
        return [
            AdminAuditEventType(
                id=strawberry.ID(str(event.pk)), action=event.action,
                actor_username=event.actor.username if event.actor else None,
                target_username=event.target_username, target_role=event.target_role,
                details=event.details, created_at=event.created_at,
            ) for event in events
        ]

    @strawberry.field
    def clinicians(self, info: Info) -> List[ClinicianAccountType]:
        """List active and inactive clinician accounts for administrators only."""
        admin_user = authenticated_user(info)
        if admin_user is None or admin_user.role != User.Role.ADMIN:
            return []

        clinicians = User.objects.filter(
            role=User.Role.CLINICIAN,
        ).order_by("username")[:200]
        return [
            ClinicianAccountType(
                id=strawberry.ID(str(clinician.pk)),
                username=clinician.username,
                email=clinician.email,
                is_active=clinician.is_active,
            )
            for clinician in clinicians
        ]

    @strawberry.field
    def patient_accounts(self, info: Info, search: Optional[str] = None) -> List[PatientAccountType]:
        """List active and inactive patient accounts for administrators only."""
        admin_user = authenticated_user(info)
        if admin_user is None or admin_user.role != User.Role.ADMIN:
            return []
        patients = User.objects.filter(role=User.Role.PATIENT)
        term = (search or "").strip()
        if term:
            patients = patients.filter(Q(username__icontains=term) | Q(email__icontains=term))
        return [
            PatientAccountType(
                id=strawberry.ID(str(patient.pk)), username=patient.username,
                email=patient.email, is_active=patient.is_active,
            )
            for patient in patients.order_by("username")[:200]
        ]

    @strawberry.field
    def patient_detail(
        self,
        info: Info,
        patient_id: strawberry.ID,
    ) -> Optional[PatientProfileType]:
        """Return a patient profile and only screenings performed by this clinician."""
        clinician = authenticated_user(info)
        if clinician is None or clinician.role != User.Role.CLINICIAN:
            return None


        try:
            patient = User.objects.get(
                pk=int(patient_id),
                role=User.Role.PATIENT,
                is_active=True,
            )
        except (User.DoesNotExist, TypeError, ValueError):
            return None



        records = (
            ScreeningRecord.objects.select_related(
                "patient", "clinician", "reviewed_by", "session"
            )
            .filter(patient=patient, clinician=clinician)
            .order_by("-created_at")
        )

        return PatientProfileType(
            id=strawberry.ID(str(patient.pk)),
            username=patient.username,
            email=patient.email,
            screening_records=[
                to_screening_record_type(record) for record in records
            ],
        )

    @strawberry.field
    def incomplete_screening_sessions(
        self, info: Info
    ) -> List[IncompleteScreeningSessionType]:
        """Return this clinician's resumable sessions containing exactly one eye."""
        clinician = authenticated_user(info)
        if clinician is None or clinician.role != User.Role.CLINICIAN:
            return []

        now = timezone.now()
        ScreeningSession.objects.filter(
            clinician=clinician,
            status=ScreeningSession.Status.IN_PROGRESS,
            expires_at__lte=now,
        ).update(status=ScreeningSession.Status.EXPIRED)

        sessions = (
            ScreeningSession.objects.filter(
                clinician=clinician,
                patient__is_active=True,
                status=ScreeningSession.Status.IN_PROGRESS,
                expires_at__gt=now,
            )
            .annotate(
                completed_eye_count=Count(
                    "eye_records",
                    filter=Q(eye_records__eye_side__in=["OD", "OS"]),
                )
            )
            .filter(completed_eye_count=1)
            .select_related("patient", "clinician")
            .prefetch_related("eye_records__patient", "eye_records__clinician", "eye_records__reviewed_by")
            .order_by("-created_at")[:25]
        )

        results = []
        for session in sessions:
            records = [
                record for record in session.eye_records.all()
                if record.eye_side in {"OD", "OS"}
            ]
            # the aggregate and the returned list must agree. if legacy or
            # concurrently modified data is inconsistent, do not offer resume.
            if len(records) != 1:
                continue
            results.append(
                IncompleteScreeningSessionType(
                    id=strawberry.ID(str(session.pk)),
                    patient_id=strawberry.ID(str(session.patient_id)),
                    patient_username=session.patient.username,
                    patient_email=session.patient.email,
                    created_at=session.created_at,
                    expires_at=session.expires_at,
                    status=session.status,
                    idempotency_key=(str(session.idempotency_key) if session.idempotency_key else None),
                    completed_eye_sides=[record.eye_side for record in records],
                    records=[to_screening_record_type(record) for record in records],
                )
            )
        return results

    @strawberry.field
    def screening_history(self, info: Info,) -> List[ScreeningRecordType]:
        """
        Return screening records visible to the authenticated user.

        Clinicians see records they performed.
        Patients see their own records.
        Administrators can see all records.
        """
        user = authenticated_user(info)

        if user is None:
            return []

        records = ScreeningRecord.objects.select_related(
            "patient",
            "clinician",
            "session",
        )

        if user.role == User.Role.CLINICIAN:
            records = records.filter(clinician=user)

        elif user.role == User.Role.PATIENT:
            records = records.filter(patient=user)

        elif user.role != User.Role.ADMIN:
            return []

        return [
            to_screening_record_type(
                record, disclose_prediction=(user.role != User.Role.PATIENT)
            )
            for record in records.order_by("-created_at")
        ]

@strawberry.type
class Mutation:
    @strawberry.mutation
    def register(
        self,
        username: str,
        password: str,
        email: str = "",
    ) -> AuthPayload:
        username = username.strip()
        email = email.strip().lower()

        if not username:
            return AuthPayload(
                success=False,
                message="Username is required.",
            )

        if not password:
            return AuthPayload(
                success=False,
                message="Password is required.",
            )

        if User.objects.filter(username__iexact=username).exists():
            return AuthPayload(
                success=False,
                message="That username is already in use.",
            )

        if email and User.objects.filter(email__iexact=email).exists():
            return AuthPayload(
                success=False,
                message="That email address is already in use.",
            )

        # public registration for patients.
        user = User(
            username=username,
            email=email,
            role=User.Role.PATIENT,
        )

        try:
            validate_password(password, user=user)
        except ValidationError as exc:
            return AuthPayload(
                success=False,
                message=" ".join(exc.messages),
            )

        user.set_password(password)
        user.save()

        return _issue_tokens(
            user,
            "Registration successful.",
        )


    @strawberry.mutation
    def create_clinician(
        self,
        info: Info,
        username: str,
        password: str,
        email: str = "",
    ) -> AuthPayload:
        admin_user = authenticated_user(info)

        if admin_user is None:
            return AuthPayload(
                success=False,
                message="Authentication required.",
            )

        if admin_user.role != User.Role.ADMIN:
            return AuthPayload(
                success=False,
                message="Only administrators can create clinician accounts.",
            )

        username = username.strip()
        email = email.strip().lower()

        if not username:
            return AuthPayload(
                success=False,
                message="Username is required.",
            )

        if not password:
            return AuthPayload(
                success=False,
                message="Password is required.",
            )

        if User.objects.filter(username__iexact=username).exists():
            return AuthPayload(
                success=False,
                message="That username is already in use.",
            )

        if email and User.objects.filter(email__iexact=email).exists():
            return AuthPayload(
                success=False,
                message="That email address is already in use.",
            )

        clinician = User(
            username=username,
            email=email,
            role=User.Role.CLINICIAN,
        )

        try:
            validate_password(password, user=clinician)
        except ValidationError as exc:
            return AuthPayload(
                success=False,
                message=" ".join(exc.messages),
            )

        clinician.set_password(password)
        clinician.save()
        _record_admin_audit(admin_user, clinician, AdminAuditEvent.Action.CLINICIAN_CREATED)

        return AuthPayload(
            success=True,
            message="Clinician account created successfully.",
            user=to_user_type(clinician),
        )

    @strawberry.mutation
    def set_clinician_active(
        self,
        info: Info,
        clinician_id: strawberry.ID,
        is_active: bool,
    ) -> ClinicianAdminPayload:
        """Activate or deactivate a clinician account. Administrators only."""
        admin_user = authenticated_user(info)
        if admin_user is None:
            return ClinicianAdminPayload(
                success=False,
                message="Authentication required.",
            )
        if admin_user.role != User.Role.ADMIN:
            return ClinicianAdminPayload(
                success=False,
                message="Only administrators can manage clinician accounts.",
            )

        try:
            clinician_pk = int(clinician_id)
        except (TypeError, ValueError):
            return ClinicianAdminPayload(
                success=False,
                message="The clinician account could not be found.",
            )

        with transaction.atomic():
            try:
                clinician = User.objects.select_for_update().get(
                    pk=clinician_pk,
                    role=User.Role.CLINICIAN,
                )
            except User.DoesNotExist:
                return ClinicianAdminPayload(
                    success=False,
                    message="The clinician account could not be found.",
                )

            clinician.is_active = is_active
            clinician.save(update_fields=["is_active"])
            action = (AdminAuditEvent.Action.CLINICIAN_ACTIVATED if is_active
                      else AdminAuditEvent.Action.CLINICIAN_DEACTIVATED)
            _record_admin_audit(admin_user, clinician, action)

        status = "activated" if is_active else "deactivated"
        return ClinicianAdminPayload(
            success=True,
            message=f"Clinician account {status} successfully.",
            clinician=ClinicianAccountType(
                id=strawberry.ID(str(clinician.pk)),
                username=clinician.username,
                email=clinician.email,
                is_active=clinician.is_active,
            ),
        )

    @strawberry.mutation
    def reset_clinician_password(
        self,
        info: Info,
        clinician_id: strawberry.ID,
        new_password: str,
    ) -> ClinicianAdminPayload:
        '''set a clinician password and revoke every previously issued token.'''
        admin_user = authenticated_user(info)
        if admin_user is None:
            return ClinicianAdminPayload(success=False, message="Authentication required.")
        if admin_user.role != User.Role.ADMIN:
            return ClinicianAdminPayload(
                success=False,
                message="Only administrators can reset clinician passwords.",
            )

        if not new_password:
            return ClinicianAdminPayload(success=False, message="A new password is required.")

        try:
            clinician_pk = int(clinician_id)
        except (TypeError, ValueError):
            return ClinicianAdminPayload(success=False, message="The clinician account could not be found.")

        with transaction.atomic():
            try:
                clinician = User.objects.select_for_update().get(
                    pk=clinician_pk, role=User.Role.CLINICIAN
                )
            except User.DoesNotExist:
                return ClinicianAdminPayload(success=False, message="The clinician account could not be found.")

            try:
                validate_password(new_password, user=clinician)
            except ValidationError as exc:
                return ClinicianAdminPayload(success=False, message=" ".join(exc.messages))

            clinician.set_password(new_password)
            clinician.save(update_fields=["password"])

            # revoke refresh tokens already recorded by SimpleJWT. 
            # access tokens:
            # are rejected by the password fingerprint checked in JWT middleware.
            outstanding = OutstandingToken.objects.filter(user=clinician)
            for token in outstanding:
                BlacklistedToken.objects.get_or_create(token=token)
            _record_admin_audit(admin_user, clinician, AdminAuditEvent.Action.CLINICIAN_PASSWORD_RESET)

        return ClinicianAdminPayload(
            success=True,
            message=f"Password reset for {clinician.username}. They must sign in again.",
            clinician=ClinicianAccountType(
                id=strawberry.ID(str(clinician.pk)),
                username=clinician.username,
                email=clinician.email,
                is_active=clinician.is_active,
            ),
        )

    @strawberry.mutation
    def set_patient_active(self, info: Info, patient_id: strawberry.ID, is_active: bool) -> PatientAdminPayload:
        """Activate or deactivate a patient account. Administrators only."""
        admin_user = authenticated_user(info)
        if admin_user is None:
            return PatientAdminPayload(success=False, message="Authentication required.")
        if admin_user.role != User.Role.ADMIN:
            return PatientAdminPayload(success=False, message="Only administrators can manage patient accounts.")
        try:
            patient_pk = int(patient_id)
        except (TypeError, ValueError):
            return PatientAdminPayload(success=False, message="The patient account could not be found.")
        with transaction.atomic():
            try:
                patient = User.objects.select_for_update().get(pk=patient_pk, role=User.Role.PATIENT)
            except User.DoesNotExist:
                return PatientAdminPayload(success=False, message="The patient account could not be found.")
            patient.is_active = is_active
            patient.save(update_fields=["is_active"])
            action = (AdminAuditEvent.Action.PATIENT_ACTIVATED if is_active
                      else AdminAuditEvent.Action.PATIENT_DEACTIVATED)
            _record_admin_audit(admin_user, patient, action)
        status = "activated" if is_active else "deactivated"
        return PatientAdminPayload(
            success=True, message=f"Patient account {status} successfully.",
            patient=PatientAccountType(id=strawberry.ID(str(patient.pk)), username=patient.username,
                email=patient.email, is_active=patient.is_active),
        )

    @strawberry.mutation
    def reset_patient_password(self, info: Info, patient_id: strawberry.ID, new_password: str) -> PatientAdminPayload:
        """Reset a patient password and revoke existing refresh tokens."""
        admin_user = authenticated_user(info)
        if admin_user is None:
            return PatientAdminPayload(success=False, message="Authentication required.")
        if admin_user.role != User.Role.ADMIN:
            return PatientAdminPayload(success=False, message="Only administrators can reset patient passwords.")
        if not new_password:
            return PatientAdminPayload(success=False, message="A new password is required.")
        try:
            patient_pk = int(patient_id)
        except (TypeError, ValueError):
            return PatientAdminPayload(success=False, message="The patient account could not be found.")
        with transaction.atomic():
            try:
                patient = User.objects.select_for_update().get(pk=patient_pk, role=User.Role.PATIENT)
            except User.DoesNotExist:
                return PatientAdminPayload(success=False, message="The patient account could not be found.")
            try:
                validate_password(new_password, user=patient)
            except ValidationError as exc:
                return PatientAdminPayload(success=False, message=" ".join(exc.messages))
            patient.set_password(new_password)
            patient.save(update_fields=["password"])
            for token in OutstandingToken.objects.filter(user=patient):
                BlacklistedToken.objects.get_or_create(token=token)
            _record_admin_audit(admin_user, patient, AdminAuditEvent.Action.PATIENT_PASSWORD_RESET)
        return PatientAdminPayload(
            success=True, message=f"Password reset for {patient.username}. They must sign in again.",
            patient=PatientAccountType(id=strawberry.ID(str(patient.pk)), username=patient.username,
                email=patient.email, is_active=patient.is_active),
        )

    @strawberry.mutation
    def review_screening(
        self,
        info: Info,
        record_id: strawberry.ID,
        clinical_assessment: str,
        follow_up_required: bool = False,
    ) -> ScreeningReviewPayload:
        clinician = authenticated_user(info)

        if clinician is None:
            return ScreeningReviewPayload(
                success=False,
                message="Authentication required.",
            )

        if clinician.role != User.Role.CLINICIAN:
            return ScreeningReviewPayload(
                success=False,
                message="Only clinicians can review screening records.",
            )

        assessment = clinical_assessment.strip()

        if not assessment:
            return ScreeningReviewPayload(
                success=False,
                message="A clinical assessment is required.",
            )

        try:
            record_pk = int(record_id)
        except (TypeError, ValueError):
            return ScreeningReviewPayload(
                success=False,
                message="Invalid screening record ID.",
            )

        with transaction.atomic():
            try:
                record = (
                    ScreeningRecord.objects
                    .select_for_update()
                    .get(pk=int(record_id))
                )
                # retrieve the record again to ensure we have the latest state after locking it.
                # record = (
                #     ScreeningRecord.objects
                #     .select_related("patient", "clinician", "reviewed_by")
                #     .get(pk=record.pk)
                # )
            except ScreeningRecord.DoesNotExist:
                return ScreeningReviewPayload(
                    success=False,
                    message="Screening record not found.",
                )

            if record.clinician_id != clinician.pk:
                return ScreeningReviewPayload(
                    success=False,
                    message="You can only review screenings you performed.",
                )

            if record.is_reviewed:
                return ScreeningReviewPayload(
                    success=False,
                    message="This screening has already been reviewed.",
                )

            record.clinical_assessment = assessment
            record.follow_up_required = follow_up_required
            record.reviewed_by = clinician
            record.reviewed_at = timezone.now()

            record.save(
                update_fields=[
                    "clinical_assessment",
                    "follow_up_required",
                    "reviewed_by",
                    "reviewed_at",
                ]
            )
            _record_screening_audit(
                action=ScreeningAuditEvent.Action.REVIEWED,
                actor=clinician,
                session=record.session,
                record=record,
                details={"eye_side": record.eye_side, "follow_up_required": follow_up_required},
            )

        record.refresh_from_db()

        return ScreeningReviewPayload(
            success=True,
            message="Clinical review saved successfully.",
            record=to_screening_record_type(record),
        )

    @strawberry.mutation
    def login(
        self,
        username: str,
        password: str,
    ) -> AuthPayload:
        username = username.strip()

        user = authenticate(
            username=username,
            password=password,
        )

        if user is None:
            return AuthPayload(
                success=False,
                message="Invalid username or password.",
            )

        if not user.is_active:
            return AuthPayload(
                success=False,
                message="This account is inactive.",
            )

        return _issue_tokens(
            user,
            "Login successful.",
        )

    @strawberry.mutation
    def logout(
        self,
        info: Info,
        refresh_token: str,
    ) -> LogoutPayload:
        '''revoke only the refresh token belonging to the authenticated user.'''
        user = authenticated_user(info)
        if user is None:
            return LogoutPayload(
                success=False,
                message="Authentication required.",
            )

        if not refresh_token:
            return LogoutPayload(
                success=False,
                message="Refresh token is required.",
            )

        try:
            token = RefreshToken(refresh_token)
            token_user_id = token.get("user_id")
            if token_user_id is None or str(token_user_id) != str(user.pk):
                return LogoutPayload(
                    success=False,
                    message="The refresh token does not belong to this account.",
                )

            token.blacklist()
            return LogoutPayload(
                success=True,
                message="Logged out successfully.",
            )

        except TokenError:
            # an expired or already-revoked token needs no further action.
            return LogoutPayload(
                success=True,
                message="Logged out.",
            )

    @strawberry.mutation
    def change_my_password(
        self,
        info: Info,
        current_password: str,
        new_password: str,
    ) -> AccountActionPayload:
        """Change the authenticated account password and revoke all existing tokens."""
        user = authenticated_user(info)
        if user is None:
            return AccountActionPayload(success=False, message="Authentication required.")
        if not current_password or not new_password:
            return AccountActionPayload(
                success=False,
                message="Current password and new password are required.",
            )

        with transaction.atomic():
            try:
                account = User.objects.select_for_update().get(pk=user.pk)
            except User.DoesNotExist:
                return AccountActionPayload(success=False, message="Account not found.")

            if not account.is_active:
                return AccountActionPayload(success=False, message="This account is inactive.")
            if not account.check_password(current_password):
                return AccountActionPayload(success=False, message="Your current password is incorrect.")
            if account.check_password(new_password):
                return AccountActionPayload(
                    success=False,
                    message="Choose a new password different from your current password.",
                )

            try:
                validate_password(new_password, user=account)
            except ValidationError as exc:
                return AccountActionPayload(success=False, message=" ".join(exc.messages))

            account.set_password(new_password)
            account.save(update_fields=["password"])

            outstanding = OutstandingToken.objects.filter(user=account)
            for token in outstanding:
                BlacklistedToken.objects.get_or_create(token=token)

        return AccountActionPayload(
            success=True,
            message="Password changed successfully. Please sign in again.",
        )

    @strawberry.mutation
    def cancel_screening_session(
        self,
        info: Info,
        session_id: strawberry.ID,
    ) -> ScreeningSessionActionPayload:
        clinician = authenticated_user(info)
        if clinician is None:
            return ScreeningSessionActionPayload(success=False, message="Authentication required.")
        if clinician.role != User.Role.CLINICIAN:
            return ScreeningSessionActionPayload(
                success=False,
                message="Only the clinician who owns a screening session can cancel it.",
            )

        try:
            with transaction.atomic():
                session = ScreeningSession.objects.select_for_update().get(
                    pk=int(session_id), clinician=clinician
                )
                if _expire_session_if_needed(session):
                    return ScreeningSessionActionPayload(
                        success=False,
                        message="This screening session has expired.",
                        status=session.status,
                    )
                if session.status == ScreeningSession.Status.COMPLETED:
                    return ScreeningSessionActionPayload(
                        success=False,
                        message="A completed screening session cannot be cancelled.",
                        status=session.status,
                    )
                if session.status == ScreeningSession.Status.CANCELLED:
                    return ScreeningSessionActionPayload(
                        success=True,
                        message="This screening session is already cancelled.",
                        status=session.status,
                    )
                session.status = ScreeningSession.Status.CANCELLED
                session.cancelled_at = timezone.now()
                session.save(update_fields=["status", "cancelled_at"])
                _record_screening_audit(
                    action=ScreeningAuditEvent.Action.CANCELLED,
                    actor=clinician,
                    session=session,
                )
                return ScreeningSessionActionPayload(
                    success=True,
                    message="Screening session cancelled. Saved eye results have been preserved.",
                    status=session.status,
                )
        except (ScreeningSession.DoesNotExist, TypeError, ValueError):
            return ScreeningSessionActionPayload(
                success=False,
                message="Screening session not found or you do not have access to it.",
            )

    @strawberry.mutation
    def predict(
        self,
        info: Info,
        image: Upload,
        patient_id: strawberry.ID,
        eye_side: str = "UNSPECIFIED",
        session_id: Optional[strawberry.ID] = None,
        idempotency_key: Optional[str] = None,
    ) -> PredictionResponse:
        clinician = authenticated_user(info)

        if clinician is None:
            return PredictionError(message="Authentication required.")
        if clinician.role != User.Role.CLINICIAN:
            return PredictionError(message="Only clinicians can run predictions.")

        normalized_eye = str(eye_side).upper().strip()
        if normalized_eye not in {"OD", "OS", "UNSPECIFIED"}:
            return PredictionError(message="Eye side must be OD (right) or OS (left).")
        if session_id is not None and normalized_eye == "UNSPECIFIED":
            return PredictionError(message="Select right (OD) or left (OS) eye for this screening.")

        parsed_request_key = None
        if idempotency_key:
            try:
                parsed_request_key = UUID(str(idempotency_key))
            except (TypeError, ValueError, AttributeError):
                return PredictionError(message="The screening request key is invalid. Start the screening again.")

        try:
            patient = User.objects.get(
                pk=int(patient_id),
                role=User.Role.PATIENT,
                is_active=True,
            )
        except (User.DoesNotExist, TypeError, ValueError):
            return PredictionError(
                message="Select a valid, active patient before screening."
            )

        # resolve a previously-created request key before inference. 
        # makes lost-response retries cheap 
        # and prevents a key being rebound to a different patient.
        def result_from_saved_record(record, session):
            return PredictionResult(
                screening_record_id=strawberry.ID(str(record.pk)),
                session_id=strawberry.ID(str(session.pk)),
                eye_side=record.eye_side,
                predicted_class=record.predicted_class,
                confidence=record.confidence,
                all_probabilities=[
                    ClassProbability(label=label, probability=float(probability))
                    for label, probability in record.all_probabilities.items()
                ],
            )

        existing_session = None
        if parsed_request_key is not None and session_id is None:
            existing_session = ScreeningSession.objects.filter(
                clinician=clinician, idempotency_key=parsed_request_key
            ).first()
            if existing_session and existing_session.patient_id != patient.pk:
                return PredictionError(
                    message="This screening request key is already associated with another patient."
                )
            if existing_session:
                saved_record = ScreeningRecord.objects.filter(
                    session=existing_session, eye_side=normalized_eye
                ).first()
                if saved_record:
                    return result_from_saved_record(saved_record, existing_session)
                if _expire_session_if_needed(existing_session):
                    return PredictionError(message="This screening session has expired. Start a new screening.")
                if existing_session.status != ScreeningSession.Status.IN_PROGRESS:
                    return PredictionError(message="This screening session is closed and cannot accept another eye.")

        # check session ownership and duplicate laterality before reading the
        # upload or spending time on model inference. 
        # re-check under a row lock immediately 
        # before saving to protect against concurrent submissions.
        if session_id is not None:
            try:
                existing_session = ScreeningSession.objects.get(
                    pk=int(session_id), patient=patient, clinician=clinician
                )
            except (ScreeningSession.DoesNotExist, TypeError, ValueError):
                return PredictionError(
                    message="This screening session is invalid or no longer available."
                )
            if parsed_request_key and existing_session.idempotency_key != parsed_request_key:
                return PredictionError(
                    message="The screening request key does not match this session."
                )
            saved_record = existing_session.eye_records.filter(eye_side=normalized_eye).first()
            if saved_record:
                if parsed_request_key and existing_session.idempotency_key == parsed_request_key:
                    return result_from_saved_record(saved_record, existing_session)
                return PredictionError(
                    message="This eye already has a result in the current screening session."
                )
            if _expire_session_if_needed(existing_session):
                return PredictionError(message="This screening session has expired. Start a new screening.")
            if existing_session.status != ScreeningSession.Status.IN_PROGRESS:
                return PredictionError(message="This screening session is closed and cannot accept another eye.")

        try:
            pil_image = _read_valid_screening_image(image)
        except ValueError as exc:
            return PredictionError(message=str(exc))

        try:
            model = get_model()
            result = model.predict(pil_image)

            # treat model output as an untrusted boundary. the ONNX wrapper
            # validates its own output, but this protects the API if the model
            # adapter is replaced, misconfigured, or unexpectedly regresses.
            if not isinstance(result, dict):
                raise ValueError("Model returned an invalid prediction object.")

            class_names = tuple(settings.ARGUS_CLASS_NAMES)
            raw_probabilities = result["all_probabilities"]
            if not isinstance(raw_probabilities, dict):
                raise ValueError("Model returned invalid class probabilities.")

            probabilities = {
                str(label): float(probability)
                for label, probability in raw_probabilities.items()
            }
            predicted_class = str(result["predicted_class"])
            confidence = float(result["confidence"])

            if set(probabilities) != set(class_names):
                raise ValueError("Model class probabilities do not match the configured classes.")
            if predicted_class not in class_names:
                raise ValueError("Model returned an unknown predicted class.")
            if not all(math.isfinite(value) and 0.0 <= value <= 1.0 for value in probabilities.values()):
                raise ValueError("Model returned invalid class probabilities.")
            if not math.isfinite(confidence) or not 0.0 <= confidence <= 1.0:
                raise ValueError("Model returned invalid confidence.")
            if not math.isclose(sum(probabilities.values()), 1.0, rel_tol=1e-4, abs_tol=1e-4):
                raise ValueError("Model class probabilities are not normalized.")
            if not math.isclose(confidence, probabilities[predicted_class], rel_tol=1e-4, abs_tol=1e-4):
                raise ValueError("Model confidence does not match its predicted class probability.")

        except FileNotFoundError:
            logger.exception("Argus ONNX model file is unavailable.")
            return PredictionError(message="The prediction model is currently unavailable.")
        except Exception:
            logger.exception("Argus prediction failed while processing an uploaded image.")
            return PredictionError(message="The image could not be analysed. Please try another image.")

        try:
            with transaction.atomic():
                if session_id is not None:
                    session = ScreeningSession.objects.select_for_update().get(
                        pk=existing_session.pk, patient=patient, clinician=clinician
                    )
                    if parsed_request_key and session.idempotency_key != parsed_request_key:
                        return PredictionError(
                            message="The screening request key does not match this session."
                        )
                elif parsed_request_key is not None:
                    # get_or_create is backed by a database uniqueness constraint,
                    # so simultaneous first-eye requests converge on one session.
                    session, _created = ScreeningSession.objects.get_or_create(
                        clinician=clinician,
                        idempotency_key=parsed_request_key,
                        defaults={"patient": patient},
                    )
                    session = ScreeningSession.objects.select_for_update().get(pk=session.pk)
                    if session.patient_id != patient.pk:
                        return PredictionError(
                            message="This screening request key is already associated with another patient."
                        )
                else:
                    # Compatibility for older clients which do not send a key.
                    session = ScreeningSession.objects.create(
                        patient=patient,
                        clinician=clinician,
                    )

                existing_record = ScreeningRecord.objects.filter(
                    session=session, eye_side=normalized_eye
                ).select_related("session").first()
                if existing_record:
                    if parsed_request_key is None or session.idempotency_key != parsed_request_key:
                        return PredictionError(
                            message="This eye already has a result in the current screening session."
                        )
                    # An exact retry returns the persisted result even after
                    # the session has subsequently completed or been closed.
                    return result_from_saved_record(existing_record, session)

                if _expire_session_if_needed(session):
                    return PredictionError(message="This screening session has expired. Start a new screening.")
                if session.status != ScreeningSession.Status.IN_PROGRESS:
                    return PredictionError(message="This screening session is closed and cannot accept another eye.")

                record = ScreeningRecord.objects.create(
                    session=session,
                    eye_side=normalized_eye,
                    patient=patient,
                    clinician=clinician,
                    predicted_class=predicted_class,
                    confidence=confidence,
                    all_probabilities=probabilities,
                )
                _record_screening_audit(
                    action=ScreeningAuditEvent.Action.CREATED,
                    actor=clinician,
                    session=session,
                    record=record,
                    details={"eye_side": normalized_eye},
                )
                if session.eye_records.filter(eye_side__in=["OD", "OS"]).count() == 2:
                    session.status = ScreeningSession.Status.COMPLETED
                    session.completed_at = timezone.now()
                    session.save(update_fields=["status", "completed_at"])
                    _record_screening_audit(
                        action=ScreeningAuditEvent.Action.COMPLETED,
                        actor=clinician,
                        session=session,
                        details={"eye_sides": ["OD", "OS"]},
                    )
        except IntegrityError:
            # The unique request-key and per-eye constraints are the final
            # database guards against concurrent duplicate submissions.
            if parsed_request_key is not None:
                session = ScreeningSession.objects.filter(
                    clinician=clinician, idempotency_key=parsed_request_key,
                    patient=patient,
                ).first()
                if session:
                    existing_record = ScreeningRecord.objects.filter(
                        session=session, eye_side=normalized_eye
                    ).first()
                    if existing_record:
                        return PredictionResult(
                            screening_record_id=strawberry.ID(str(existing_record.pk)),
                            session_id=strawberry.ID(str(session.pk)),
                            eye_side=existing_record.eye_side,
                            predicted_class=existing_record.predicted_class,
                            confidence=existing_record.confidence,
                            all_probabilities=[
                                ClassProbability(label=label, probability=float(probability))
                                for label, probability in existing_record.all_probabilities.items()
                            ],
                        )
            return PredictionError(
                message="This eye was submitted more than once. Refresh the screening and try again."
            )
        except ScreeningSession.DoesNotExist:
            return PredictionError(
                message="This screening session is invalid or no longer available."
            )

        return PredictionResult(
            screening_record_id=strawberry.ID(str(record.pk)),
            session_id=strawberry.ID(str(session.pk)),
            eye_side=record.eye_side,
            predicted_class=predicted_class,
            confidence=confidence,
            all_probabilities=[
                ClassProbability(label=label, probability=probability)
                for label, probability in probabilities.items()
            ],
        )



def _password_fingerprint(user: User) -> str:  # type: ignore
    '''stable, one-way marker changed whenever Django's stored password changes.'''
    return hashlib.sha256(user.password.encode("utf-8")).hexdigest()


def _issue_tokens(
    user: User, # type: ignore
    message: str,
) -> AuthPayload:
    refresh = RefreshToken.for_user(user)
    refresh["argus_pwd"] = _password_fingerprint(user)

    return AuthPayload(
        success=True,
        message=message,
        user=to_user_type(user),
        access_token=str(refresh.access_token),
        refresh_token=str(refresh),
    )


schema = strawberry.Schema(
    query=Query,
    mutation=Mutation,
)
