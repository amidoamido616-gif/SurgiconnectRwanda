from . import contracts as docs
from drf_spectacular.utils import extend_schema, inline_serializer
import time
import uuid

import pyotp
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.utils.html import format_html
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken, TokenError

from .security import seal, unseal, eligible
from . import models as m, workflows as flow


class AuthThrottle(ScopedRateThrottle):
    def allow_request(self, request, view):
        view.throttle_scope = "auth"
        return super().allow_request(request, view)


def user_info(user):
    from .enrollment import profile as enrollment_info
    info = enrollment_info(user)
    return {"patient_code":user.patient_code, "profession":info.get("profession"), "full_name": user.get_full_name() or user.username, "avatar": user.avatar,
            "verification": "Training · unverified" if settings.DEMO and user.patient_code and not user.contact_verified else "Verified" if user.state == "active" else "Existing account",
            "id": user.pk, "username": user.username, "role": user.role, "hospital": user.hospital_id, "language": user.language}


def send_account_link(user, purpose):
    token = signing.dumps({"id": user.pk, "proof": default_token_generator.make_token(user)}, salt=purpose)
    if not settings.DEMO or settings.EMAIL_BACKEND.endswith(("locmem.EmailBackend", "filebased.EmailBackend")):
        link = f"{settings.PORTAL_URL}/#reset/{purpose}/{token}"
        label = "Activate account" if purpose == "activation" else "Reset password"
        html = format_html(
            '<div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;color:#082F49">'
            '<h1 style="padding:20px;background:#082F49;color:white;font-size:22px">SurgiConnect Rwanda</h1>'
            '<h2>{}</h2><p>Use the secure link below to continue. Keep this email private.</p>'
            '<p><a style="display:inline-block;padding:14px;background:#087580;color:white;border-radius:8px" href="{}">{}</a></p>'
            '<p>If you did not request access, contact your institution through its usual channels.</p></div>',
            label, link, label)
        send_mail("SurgiConnect Rwanda | " + label,
                  f"{label} using your private link: {link}\nDo not forward this email.",
                  settings.DEFAULT_FROM_EMAIL, [user.email], html_message=html)
    return token



profile_schema = inline_serializer(name="AccountProfile",fields={
    "id":serializers.IntegerField(), "username":serializers.CharField(), "language":serializers.CharField(),
    "hospital":serializers.IntegerField(allow_null=True), "role":serializers.CharField()})
tokens_schema = inline_serializer(name="LoginResult",fields={
    "user":profile_schema, "access":serializers.CharField(), "refresh":serializers.CharField()})
message_schema = inline_serializer(name="AccountResponse",fields={"detail":serializers.CharField(required=False),
    "secret":serializers.CharField(required=False)})

def login_name(value):
    identifier = serializers.CharField(max_length=254).run_validation(value)
    if m.User.objects.filter(username=identifier).exists():
        return identifier
    from django.db.models import Q
    query = Q(username__iexact=identifier)
    if "@" in identifier:
        query |= Q(email__iexact=identifier)
    names = list(m.User.objects.filter(query).values_list("username", flat=True)[:2])
    return names[0] if len(names) == 1 else identifier


@extend_schema(request=inline_serializer(name="LoginInput",fields={"username":serializers.CharField(required=True), "password":serializers.CharField(required=True), "otp":serializers.CharField(required=False)}), responses=tokens_schema)
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def login(request):
    username = login_name(request.data.get("username"))
    password = serializers.CharField(max_length=256, trim_whitespace=False).run_validation(request.data.get("password"))
    user = authenticate(request, username=username, password=password)
    if not eligible(user):
        m.Audit.objects.create(event="login_failed", target="session", actor=m.User.objects.filter(username=username).first())
        raise AuthenticationFailed("The username or password is incorrect.")
    if request.data.get("workspace") and request.data["workspace"] != user.role:
        from rest_framework.exceptions import PermissionDenied
        raise PermissionDenied("Use the sign-in page for your assigned role.")
    if user.role != m.Role.PATIENT:
        otp = str(request.data.get("otp", ""))
        with transaction.atomic():
            user = m.User.objects.select_for_update().get(pk=user.pk)
            if not user.is_active or not user.check_password(password):
                raise AuthenticationFailed("The username or password is incorrect.")
            step = int(time.time()) // 30
            totp = pyotp.TOTP(unseal(user.totp_secret)) if user.totp_secret else None
            if not totp or not otp.isascii() or not otp.isdigit() or len(otp) != 6 or not totp.verify(otp) or step <= user.totp_last_step:
                flow.audit(user, "mfa_failed", user)
                return Response({"detail": "Enter a current, unused authenticator code."}, status=401)
            user.totp_last_step = step
            user.save(update_fields=["totp_last_step"])
    token = RefreshToken.for_user(user)
    token["version"] = user.session_version
    token["end"] = token["exp"]
    flow.audit(user, "login", user)
    response = Response({"access": str(token.access_token), "refresh": str(token), "user": user_info(user)})
    if request.data.get("remember") in (True, "on"):
        remember(response, token)
    else:
        response.delete_cookie("sc_session", path="/api/v1/auth/")
    return response


def remember(response, token):
    response.set_cookie("sc_session", str(token), max_age=28800, path="/api/v1/auth/",
                        httponly=True, secure=not settings.DEMO, samesite="Strict")
    response.data["refresh"] = "cookie"


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.SESSION})
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def resume(request):
    from .security import AccountRefresh
    if request.headers.get("X-SurgiConnect") != "resume" or request.headers.get("Sec-Fetch-Site","same-origin") != "same-origin":
        raise AuthenticationFailed()
    try:
        data = AccountRefresh().validate({"refresh":request.COOKIES.get("sc_session","")})
        token = RefreshToken(data["refresh"])
    except TokenError as exc:
        raise AuthenticationFailed("Session expired.") from exc
    user = m.User.objects.get(pk=token["user_id"])
    result = Response({"user": user_info(user), "access": data["access"]})
    remember(result, token)
    return result


@extend_schema(request=inline_serializer(name="LogoutInput",fields={"refresh":serializers.CharField(required=True)}), responses={204:None})
@api_view(["POST"])
@throttle_classes([AuthThrottle])
def logout(request):
    try:
        token = RefreshToken(request.data.get("refresh"))
        if str(token["user_id"]) == str(request.user.pk):
            token.blacklist()
    except TokenError:
        pass
    from django.db.models import F
    m.User.objects.filter(pk=request.user.pk).update(session_version=F("session_version")+1)
    flow.audit(request.user, "logout", request.user)
    result = Response(status=204)
    result.delete_cookie("sc_session", path="/api/v1/auth/")
    return result


@extend_schema(request=inline_serializer(name="ProfileInput",fields={"language":serializers.CharField(required=True)}), responses=profile_schema)
@api_view(["GET", "PATCH"])
def profile(request):
    if request.method == "PATCH":
        language = serializers.ChoiceField(choices=["en", "rw", "fr"]).run_validation(request.data.get("language"))
        request.user.language = language
        request.user.save(update_fields=["language"])
    return Response(user_info(request.user))


@extend_schema(request=inline_serializer(name="RequestResetInput",fields={"username":serializers.CharField(required=True)}), responses=message_schema)
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
@transaction.atomic
def request_reset(request):
    username = login_name(request.data.get("username"))
    user = m.User.objects.select_for_update().filter(username=username,is_active=True).first()
    key = uuid.uuid4()
    if user:
        from .identity import deliver, challenge
        if user.contact_verified == "sms" and user.role == m.Role.PATIENT:
            from datetime import timedelta
            if not user.otp_until or user.otp_until <= timezone.now()+timedelta(minutes=9):
                challenge(user)
            key = user.challenge
        elif user.email:
            deliver(lambda: send_account_link(user, "password"))
        flow.audit(None, "password_reset_requested", user)
    return Response({"challenge":key,"detail":"If eligible, check your verified email for a reset link or your phone for a code."})


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.fields("token")})
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
@transaction.atomic
def recovery_code(request):
    from django.contrib.auth.hashers import check_password
    key = serializers.UUIDField().run_validation(request.data.get("challenge"))
    user = m.User.objects.select_for_update().filter(challenge=key,role=m.Role.PATIENT,
        contact_verified="sms",is_active=True,otp_until__gt=timezone.now(),otp_attempts__lt=5).first()
    if not user or not check_password(str(request.data.get("code","")), user.otp_digest):
        if user:
            user.otp_attempts += 1
            user.save(update_fields=["otp_attempts"])
        return Response({"detail":"Invalid or expired reset code."}, status=400)
    user.challenge, user.otp_digest, user.otp_until = None, "", None
    user.save()
    token = signing.dumps({"id":user.pk,"proof":default_token_generator.make_token(user)}, salt="password")
    return Response({"token":token})


@extend_schema(request=inline_serializer(name="CompleteResetInput",fields={"purpose":serializers.CharField(required=True), "token":serializers.CharField(required=True), "password":serializers.CharField(required=False), "otp":serializers.CharField(required=False), "enroll":serializers.BooleanField(required=False)}), responses=message_schema)
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def complete_reset(request):
    kind = serializers.ChoiceField(choices=["activation", "password"]).run_validation(request.data.get("purpose"))
    token = serializers.CharField(max_length=512).run_validation(request.data.get("token"))
    try:
        payload = signing.loads(token, salt=kind, max_age=settings.PASSWORD_RESET_TIMEOUT)
    except signing.BadSignature as exc:
        raise ValidationError({"detail": "The account link is invalid or expired."}) from exc
    with transaction.atomic():
        user = m.User.objects.select_for_update().filter(pk=payload["id"]).first()
        if not user or not default_token_generator.check_token(user, payload["proof"]) or (kind == "activation") == user.is_active:
            raise ValidationError({"detail": "The account link is invalid or expired."})
        if kind == "activation" and user.state != "invited":
            raise ValidationError({"detail": "An approved invitation is required."})
        if kind == "activation" and user.role != m.Role.PATIENT:
            secret = signing.dumps({"id": user.pk, "p": payload["proof"]}, salt="totp-enrollment")
            # Derive a separate, stable enrollment key from a signed activation proof.
            import base64
            import hashlib
            totp_key = base64.b32encode(hashlib.sha256(secret.split(":")[0].encode() + settings.SECRET_KEY.encode()).digest()[:20]).decode()
            if request.data.get("enroll") is True:
                return Response({"secret": totp_key, "uri": pyotp.TOTP(totp_key).provisioning_uri(user.username, issuer_name="SurgiConnect Rwanda")})
            flow.require(pyotp.TOTP(totp_key).verify(str(request.data.get("otp", ""))), "Enter the code from your authenticator.")
            user.totp_secret = seal(totp_key)
            user.totp_last_step = int(time.time()) // 30
        password = serializers.CharField(max_length=256, trim_whitespace=False).run_validation(request.data.get("password"))
        try:
            validate_password(password, user)
        except DjangoValidationError as exc:
            raise ValidationError({"password": exc.messages}) from exc
        user.set_password(password)
        user.is_active = True
        if kind == "activation":
            user.state = "active"
            user.contact_verified = "email"
        user.session_version += 1
        user.save()
        for old_token in OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now()):
            try:
                RefreshToken(old_token.token).blacklist()
            except TokenError:
                pass
        flow.audit(user, kind, user)
    return Response({"detail": "Account access updated."})


@extend_schema(request=dict,responses={200:docs.SESSION}, description="Local fictional training only. Always returns 404 outside DEMO_MODE.")
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def demo_login(request):
    if not settings.DEMO:
        from rest_framework.exceptions import NotFound
        raise NotFound()
    role = serializers.ChoiceField(choices=m.Role.values).run_validation(request.data.get("role"))
    user = m.User.objects.filter(username=f"demo-{role}", role=role).first()
    if not user:
        raise AuthenticationFailed("Run the demo seed command before opening a demo account.")
    if user.state == "suspended":
        raise AuthenticationFailed("This demo account is suspended. A super administrator can restore it in User management.")
    if not eligible(user):
        raise AuthenticationFailed("This demo account is unavailable. Check its account status and facility or licence requirements.")
    token = RefreshToken.for_user(user)
    token["version"] = user.session_version
    flow.audit(user, "demo_login", user)
    return Response({"access": str(token.access_token), "refresh": str(token), "user": user_info(user)})
