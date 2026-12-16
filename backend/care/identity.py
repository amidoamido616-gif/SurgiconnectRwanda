from . import contracts as docs
import base64
import binascii
import io
import secrets
import uuid
from datetime import timedelta
from smtplib import SMTPException

from django.conf import settings
from django.contrib.auth.models import Permission
from django.contrib.auth.hashers import make_password, check_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as PasswordError
from django.core.mail import send_mail
from django.db import transaction, IntegrityError
from django.db.models import Q, Count
from django.utils import timezone
from PIL import Image
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied, ValidationError, APIException
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import enrollment
from . import models as m, workflows as flow
from .auth_api import AuthThrottle, send_account_link, user_info
from .pagination import Page

R = m.Role
LOCAL = (R.OFFICER, R.CENTER, R.DOCTOR, R.COORDINATOR)
NATIONAL = (R.MINISTRY, R.SUPER)


def require_role(actor, roles):
    if not actor.is_authenticated or actor.role not in roles:
        raise PermissionDenied()


def text(data, key, size=100):
    return serializers.CharField(max_length=size).run_validation(data.get(key))


def facility(data):
    return serializers.PrimaryKeyRelatedField(queryset=m.Hospital.objects.filter(active=True)).run_validation(data.get("hospital"))


def new_user(data, role, hospital, state):
    email = serializers.EmailField(max_length=254, allow_blank=role == R.PATIENT and data.get("channel") == "sms").run_validation(data.get("email","")).lower()
    username = serializers.RegexField(r"^[\w.@+-]+$", max_length=150).run_validation(data.get("username"))
    flow.require(not m.User.objects.filter(Q(username__iexact=username) | (Q(email__iexact=email) if email else Q())).exists(),
                 "These details conflict with an existing registration. For an unfinished signup, use the original username, phone, email and verification method. Otherwise sign in or use account recovery.")
    user = m.User(username=username, email=email, first_name=text(data, "first_name", 75),
                  last_name=text(data, "last_name", 74), role=role, hospital=hospital,
                  is_active=False, state=state)
    user.set_unusable_password()
    return user


def deliver(callback):
    try:
        callback()
    except (SMTPException, OSError) as exc:
        raise APIException("Email delivery failed. Please retry later.") from exc


def activate_patient(user, value):
    password = serializers.CharField(max_length=256, trim_whitespace=False).run_validation(value)
    try:
        validate_password(password, user)
    except PasswordError as exc:
        raise ValidationError({"password": exc.messages}) from exc
    user.set_password(password)
    user.patient_code = uuid.uuid4()
    user.state, user.is_active = "active", True


def local_training(request):
    return (settings.DEMO and settings.DATABASES["default"]["ENGINE"] == "django.db.backends.sqlite3"
            and request.META.get("REMOTE_ADDR") in ("127.0.0.1", "::1"))


def resume_challenge(pending):
    if pending.otp_until > timezone.now() + timedelta(minutes=9):
        return Response({"challenge": pending.challenge, "role": pending.role,
                         "detail": "Use the code already sent to your original contact."})
    result = challenge(pending)
    flow.audit(None, "registration_resumed", pending)
    return result


def finish_training_signup(user, data):
    activate_patient(user, data.get("password"))
    user.challenge, user.otp_digest, user.otp_until, user.otp_attempts = None, "", None, 0
    user.contact_verified = ""
    user.save()
    flow.audit(user, "training_signup", user)
    return Response({"state": "active", "patient_code": user.patient_code,
                     "detail": "Training account created without SMS verification."})


def challenge(user):
    code = f"{secrets.randbelow(1000000):06d}"
    user.challenge = uuid.uuid4()
    user.otp_digest = make_password(code)
    user.otp_until = timezone.now() + timedelta(minutes=10)
    user.otp_attempts = 0
    user.save()
    info = enrollment.profile(user)
    if info.get("channel") == "sms":
        deliver(lambda: enrollment.sms(info["phone"], f"SurgiConnect code {code}. Expires in 10 minutes. Do not share."))
        return Response({"challenge": user.challenge, "role": user.role, "detail": "Check your phone for the verification code."})
    deliver(lambda: send_mail("SurgiConnect email verification",
            f"Your code is {code}. It expires in ten minutes. Do not share it. "
            f"Continue at {settings.PORTAL_URL}/#verify/{user.challenge}/{user.role}",
            settings.DEFAULT_FROM_EMAIL, [user.email]))
    return Response({"challenge": user.challenge, "role": user.role, "detail": "Check your email for a six-digit code."})


@docs.extend_schema(methods=["GET"], responses={200:docs.array(docs.fields("id:integer name"))})
@api_view(["GET"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def facilities(request):
    return Response(list(m.Hospital.objects.filter(active=True).order_by("name").values("id", "name")))


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.fields("detail challenge role")})
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
@transaction.atomic
def register(request):
    data = request.data
    role = serializers.ChoiceField(choices=[R.PATIENT, R.DOCTOR, "facility"]).run_validation(data.get("role"))
    detailed = data.get("intake") == "full" or not settings.DEMO
    if role == "facility":
        name = text(data, "name", 140)
        province = serializers.ChoiceField(choices=m.PROVINCES).run_validation(data.get("province"))
        try:
            row = m.RegistryEntry.objects.create(application=enrollment.intake(data, role) if detailed else "", name=name, normalized_name=" ".join(name.lower().split()),
                province=province, district=text(data, "district", 70), category=text(data, "category"),
                sector=text(data, "sector"), cell=text(data, "cell", 80),
                source=serializers.URLField(max_length=200).run_validation(data.get("source")))
        except IntegrityError as exc:
            raise ValidationError("Facility already submitted.") from exc
        flow.audit(None, "facility_requested", row)
        return Response({"detail": "Pending Ministry review. Registration does not grant portal access."}, status=201)
    actor = request.user if request.user.is_authenticated else None
    if actor:
        require_role(actor, [R.ADMIN])
        flow.require(role == R.PATIENT and actor.hospital_id, "Only assisted patient registration is available.")
    if data.get("intake") == "resume_patient":
        flow.require(not actor and role == R.PATIENT, "Use patient registration.")
        pending = m.User.objects.select_for_update().filter(
            username=text(data, "username", 150), role=R.PATIENT, state="verification",
            is_active=False, hospital__active=True, challenge__isnull=False, otp_until__isnull=False,
        ).first()
        info = enrollment.profile(pending) if pending else {}
        flow.require(pending and info.get("acknowledged_at")
                     and pending.email.casefold() == str(data.get("email", "")).strip().casefold()
                     and info.get("phone") == enrollment.phone(data.get("phone")),
                     "We could not resume this registration. Check your original details or sign in.")
        if local_training(request) and info.get("channel") == "sms":
            return finish_training_signup(pending, data)
        return resume_challenge(pending)
    hospital = actor.hospital if actor else facility(data)
    if actor and data.get("channel") == "in_person":
        evidence = text(data,"reference",80)
        user = m.User(username="assisted-"+uuid.uuid4().hex,role=R.PATIENT,hospital=hospital,
            first_name=text(data,"first_name",75),last_name=text(data,"last_name",74),
            enrollment=enrollment.encode({"evidence":evidence}),state="assisted",is_active=False,
            patient_code=uuid.uuid4())
        user.set_unusable_password()
        user.save()
        flow.audit(actor,"assisted_intake",user)
        return Response({"detail":f"Assisted ID {user.patient_code}. No online sign-in. Give the ID privately to the patient."})
    training_signup = (
        local_training(request)
        and not actor and role == R.PATIENT and data.get("intake") == "full"
        and data.get("channel") == "sms" and data.get("training_signup") is True
    )
    if not actor and role == R.PATIENT and data.get("intake") == "full":
        username = text(data, "username", 150)
        pending = m.User.objects.select_for_update().filter(
            username=username, role=R.PATIENT, state="verification", is_active=False,
            hospital=hospital, challenge__isnull=False, otp_until__isnull=False,
        ).first()
        if pending:
            info = enrollment.profile(pending)
            # Retry only the original full intake. Never replace its delivery destination.
            if (info.get("acknowledged_at") and info.get("channel") == data.get("channel")
                    and pending.email.casefold() == str(data.get("email", "")).strip().casefold()
                    and info.get("phone") == enrollment.phone(data.get("phone"))):
                if training_signup:
                    return finish_training_signup(pending, data)
                return resume_challenge(pending)
    user = new_user(data, role, hospital, "verification")
    if actor and data.get("channel") == "sms":
        user.enrollment = enrollment.encode({"channel":"sms","phone":enrollment.phone(data.get("phone"))})
    elif detailed and not (actor and not data.get("intake") and user.email):
        user.enrollment = enrollment.intake(data, role)
    if not user.email and enrollment.profile(user).get("channel") != "sms":
        raise ValidationError("Provide an email address or select phone verification.")
    if role == R.DOCTOR:
        user.license_number = text(data, "license_number", 80)
    try:
        if training_signup:
            return finish_training_signup(user, data)
        result = challenge(user)
    except IntegrityError as exc:
        raise ValidationError("Registration could not be completed.") from exc
    flow.audit(actor, "assisted_registration" if actor else "registration", user)
    return result


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.fields("detail state patient_code")})
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
@transaction.atomic
def verify(request):
    key = serializers.UUIDField().run_validation(request.data.get("challenge"))
    user = m.User.objects.select_for_update().filter(challenge=key, state="verification").first()
    flow.require(user is not None, "This verification request is invalid or has already been used.")
    if request.data.get("resend") is True:
        flow.require(user.otp_until <= timezone.now()+timedelta(minutes=9), "Wait one minute before requesting another code.")
        return challenge(user)
    flow.require(user.otp_until > timezone.now() and user.otp_attempts < 5, "Request a new verification code.")
    if not check_password(text(request.data, "code", 6), user.otp_digest):
        user.otp_attempts += 1
        user.save(update_fields=["otp_attempts"])
        return Response({"detail": "Invalid verification code."}, status=400)
    if user.role == R.PATIENT:
        activate_patient(user, request.data.get("password"))
    else:
        user.state = "pending"
    user.contact_verified = enrollment.profile(user).get("channel","email")
    user.challenge, user.otp_digest, user.otp_until = None, "", None
    user.save()
    flow.audit(user, "email_verified", user)
    flow.notify(user, "account_verified")
    return Response({"state": user.state, "detail": "Contact verified.", "patient_code":user.patient_code})


def scope(actor):
    require_role(actor, [R.SUPER, R.ADMIN, R.MINISTRY])
    users = m.User.objects.all()
    if actor.role == R.ADMIN:
        if not actor.hospital_id:
            raise PermissionDenied()
        return users.filter(hospital_id=actor.hospital_id, role__in=LOCAL)
    if actor.role == R.MINISTRY:
        return users.filter(role=R.DOCTOR)
    return users


def paginate(request, rows, counts=None):
    pager = Page()
    page = pager.paginate_queryset(rows, request)
    result = pager.get_paginated_response(list(page))
    result.data["summary"] = counts or {}
    return result


def invite(user, actor):
    user.state = "invited"
    user.is_active = False
    user.session_version += 1
    user.set_unusable_password()
    user.totp_secret = ""
    user.totp_last_step = -1
    try:
        user.save()
    except IntegrityError as exc:
        raise ValidationError("Account already exists.") from exc
    deliver(lambda: send_account_link(user, "activation"))
    flow.audit(actor, "invitation_sent", user)


@docs.extend_schema(methods=["GET"], responses={200:docs.fields("count:integer next previous results:array summary:object")})
@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.MESSAGE})
@api_view(["GET", "POST"])
@transaction.atomic
def manage(request):
    actor = request.user
    users = scope(actor)
    if request.method == "GET":
        params = request.query_params
        term = params.get("search", "")[:100]
        if params.get("view") in ("assessment", "referral"):
            require_role(actor, [R.ADMIN])
            model = m.AssessmentReferral if params["view"] == "assessment" else m.Referral
            return Response(list(model.objects.filter(destination=actor.hospital, status="pending",
                clinician=None).order_by("id").values_list("pk", flat=True)[:50]))
        if params.get("view") in ("history", "audit"):
            require_role(actor, [R.SUPER])
            logs = m.Audit.objects.filter(Q(actor__username__icontains=term) | Q(event__icontains=term) | Q(target__icontains=term))
            if params["view"] == "history":
                logs = logs.filter(event__in=["login", "demo_login", "login_failed", "logout", "mfa_failed"])
            return paginate(request, logs.order_by("-id").values("id", "event", "target", "actor__username", "created_at"))
        counts = dict(users.values_list("state").annotate(total=Count("pk")))
        counts["total"] = users.count()
        counts["active"] = users.filter(is_active=True).count()
        users = users.filter(Q(username__icontains=term) | Q(first_name__icontains=term) | Q(last_name__icontains=term))
        if params.get("role")=="surgeon":
            users=users.filter(role=R.DOCTOR,doctor__profession="surgeon")
        elif params.get("role"):
            users = users.filter(role=params["role"])
        if params.get("state"):
            users = users.filter(is_active=True) if params["state"] == "active" else users.filter(state=params["state"])
        ordering = serializers.ChoiceField(choices=["id", "-id", "username", "-username"]).run_validation(params.get("ordering", "-id"))
        result = paginate(request, users.order_by(ordering).values("id", "username", "first_name", "last_name", "role",
            "hospital__name", "state", "is_active", "license_number", "license_until", "license_reference", "affiliation_reference"), counts)
        ids = [row["id"] for row in result.data["results"] if row["role"] == R.DOCTOR]
        profiles = {u.pk:enrollment.profile(u) for u in users.filter(pk__in=ids)}
        if actor.role == R.SUPER:
            support_ids = [row["id"] for row in result.data["results"] if row["role"] == R.MINISTRY]
            grants = {}
            for uid, perm in m.User.objects.filter(pk__in=support_ids,
                    user_permissions__content_type__app_label="care",
                    user_permissions__codename__in=["view_supportticket", "change_supportticket"]
                    ).values_list("id", "user_permissions__codename"):
                grants.setdefault(uid, set()).add(perm)
            for row in result.data["results"]:
                if row["role"] == R.MINISTRY:
                    perms = grants.get(row["id"], set())
                    row["support_access"] = "resolve" if "change_supportticket" in perms else "view" if perms else "none"
        for row in result.data["results"]:
            row["credentials"] = profiles.get(row["id"],{})
        return result
    data = request.data
    op = text(data, "operation", 30)
    if op in ("assessment", "referral", "patient", "link"):
        require_role(actor, [R.ADMIN])
        models = {"assessment": m.AssessmentReferral, "referral": m.Referral, "patient": m.Patient, "link": m.Patient}
        criteria = {"hospital": actor.hospital} if op in ("patient", "link") else {"destination": actor.hospital, "status": "pending"}
        record = models[op].objects.select_for_update().filter(pk=serializers.IntegerField().run_validation(data.get("record")), **criteria).first()
        if not record:
            raise PermissionDenied()
        account = m.User.objects.select_for_update().filter(username=text(data, "username", 150), hospital=actor.hospital, is_active=True,
                                        role=R.PATIENT if op == "link" else R.DOCTOR).first()
        from .security import eligible
        if op=="link" and not account:
            try:
                code = uuid.UUID(data.get("username",""))
            except ValueError:
                code = None
            if code:
                account=m.User.objects.select_for_update().filter(hospital=actor.hospital,role=R.PATIENT,
                    patient_code=code,state="assisted").first()
        flow.require(eligible(account) or (op=="link" and account and account.state=="assisted"), "No eligible local account.")
        if op == "link":
            flow.require(not record.user_id and not m.Patient.objects.filter(user=account).exists(), "Already linked.")
            proof = text(data, "reference", 40)
            flow.require(data.get("confirmed") is True, "Verify patient identity before linking.")
            record.user = account
            m.Audit.objects.create(actor=actor, event="identity_checked", target="proof:" + proof)
        elif op == "patient":
            flow.require(hasattr(account, "doctor"), "Create the clinical profile under Doctors and surgeons first.")
            record.assigned_doctor = account.doctor
        else:
            record.clinician = account
        record.save()
        flow.audit(actor, "assigned_" + op, record)
        flow.notify(account, "assignment")
        if op=="patient":
            flow.notify(record.user,"assignment")
        return Response({"detail": "Assignment saved."})
    if op == "invite":
        require_role(actor, [R.ADMIN, R.SUPER])
        allowed = [R.OFFICER, R.CENTER, R.COORDINATOR] if actor.role == R.ADMIN else [R.ADMIN, R.OFFICER, R.CENTER, R.COORDINATOR, *NATIONAL]
        role = serializers.ChoiceField(choices=allowed).run_validation(data.get("role"))
        hospital = actor.hospital if actor.role == R.ADMIN else None if role in NATIONAL else facility(data)
        user = new_user(data, role, hospital, "invited")
        invite(user, actor)
        return Response({"detail": "Private activation link sent."}, status=201)
    user = users.select_for_update().filter(pk=serializers.IntegerField().run_validation(data.get("id"))).first()
    if not user or user == actor:
        raise PermissionDenied()
    if op == "support_access":
        require_role(actor, [R.SUPER])
        flow.require(user.role == R.MINISTRY and user.is_active, "Select an active Ministry account.")
        level = serializers.ChoiceField(choices=["none", "view", "resolve"]).run_validation(data.get("support_access"))
        permissions = Permission.objects.filter(content_type__app_label="care",
            content_type__model="supportticket", codename__in=["view_supportticket","change_supportticket"])
        user.user_permissions.remove(*permissions)
        if level == "resolve":
            user.user_permissions.add(*permissions)
        elif level == "view":
            user.user_permissions.add(permissions.get(codename="view_supportticket"))
        flow.audit(actor, "support_access_" + level, user)
        flow.notify(user, "account_update")
        return Response({"detail":"Direct support permissions updated."})
    if op == "renew":
        require_role(actor, [R.MINISTRY])
        flow.require(user.role == R.DOCTOR and user.state == "active", "Select an approved doctor.")
        user.license_reference = text(data, "reference", 120)
        user.license_until = serializers.DateField().run_validation(data.get("until"))
        flow.require(user.license_until >= timezone.localdate(), "Licence has expired.")
    elif op in ("license", "affiliation", "reject"):
        flow.require(user.role == R.DOCTOR and user.state in ("pending", "legacy"), "No pending professional review.")
        if op == "reject":
            require_role(actor, [R.ADMIN, R.MINISTRY])
            user.state, user.is_active = "rejected", False
        elif op == "license":
            require_role(actor, [R.MINISTRY])
            user.license_reference = text(data, "reference", 120)
            if not user.license_number:
                user.license_number = text(data, "license_number", 80)
            user.license_until = serializers.DateField().run_validation(data.get("until"))
            flow.require(user.license_until >= timezone.localdate(), "Licence has expired.")
        else:
            require_role(actor, [R.ADMIN])
            user.affiliation_reference = text(data, "reference", 120)
        if op != "reject" and user.license_reference and user.affiliation_reference:
            if user.state == "legacy":
                user.state = "active"
            else:
                invite(user, actor)
    elif op == "suspend":
        require_role(actor, [R.ADMIN, R.SUPER])
        flow.require(user.is_active, "Only active accounts can be suspended.")
        user.state, user.is_active = "suspended", False
        user.session_version += 1
    elif op == "restore":
        require_role(actor, [R.SUPER])
        flow.require(user.state == "suspended", "Account is not suspended.")
        user.state, user.is_active = "active", True
    elif op == "resend":
        require_role(actor, [R.ADMIN, R.SUPER])
        flow.require(user.state == "invited", "No invitation pending.")
        invite(user, actor)
    elif op == "role":
        require_role(actor, [R.SUPER])
        flow.require(user.role in (R.OFFICER, R.CENTER, R.COORDINATOR, R.ADMIN) and user.is_active, "Use a new invitation for this role.")
        user.role = serializers.ChoiceField(choices=[R.OFFICER, R.CENTER, R.COORDINATOR, R.ADMIN]).run_validation(data.get("role"))
        invite(user, actor)
    else:
        raise ValidationError("Unknown operation.")
    user.save()
    flow.audit(actor, "account_" + op, user)
    flow.notify(user, "account_update")
    return Response({"detail": "Account updated."})


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.PROFILE})
@api_view(["POST"])
def picture(request):
    try:
        raw = base64.b64decode(text(request.data, "image", 1400000), validate=True)
        image = Image.open(io.BytesIO(raw), formats=["PNG", "JPEG"])
        if image.width * image.height > 8000000:
            raise ValueError()
        image.thumbnail((160, 160))
        output = io.BytesIO()
        image.convert("RGB").save(output, format="JPEG")
    except (binascii.Error, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValidationError("Select a smaller JPEG or PNG image.") from exc
    request.user.avatar = "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode()
    request.user.save(update_fields=["avatar"])
    flow.audit(request.user, "profile_picture", request.user)
    return Response(user_info(request.user))
