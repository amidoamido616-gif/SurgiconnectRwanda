import base64
import hashlib
from cryptography.fernet import Fernet
from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Role, User


def cipher():
    key = settings.ACCOUNT_KEY or base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
    return Fernet(key)


def seal(value):
    return "enc:" + cipher().encrypt(value.encode()).decode()


def unseal(value):
    return cipher().decrypt(value[4:].encode()).decode() if value.startswith("enc:") else value


def eligible(user):
    if not user or not user.is_active or user.state not in ("active", "legacy"):
        return False
    if user.role not in (Role.PATIENT, Role.MINISTRY, Role.SUPER):
        if not user.hospital_id or not user.hospital.active:
            return False
    if user.role == Role.DOCTOR and (user.state != "legacy" or not settings.DEMO):
        return bool(user.license_reference and user.affiliation_reference and user.license_until
                    and user.license_until >= timezone.localdate())
    return user.role in Role.values


def surgical_provider(user):
    from .enrollment import profile
    if not eligible(user) or user.role != Role.DOCTOR:
        return False
    profession = profile(user).get("profession")
    return profession == "surgeon" or (settings.DEMO and not profession and user.state == "legacy")


def check_session(user, token):
    if not eligible(user) or token.get("version") != user.session_version or token.get("end",float("inf")) <= timezone.now().timestamp():
        raise AuthenticationFailed("This session has ended. Sign in again.")


class AccountAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        check_session(user, validated_token)
        return user


class AccountRefresh(TokenRefreshSerializer):
    def validate(self, attrs):
        refresh = RefreshToken(attrs["refresh"])
        check_session(User.objects.filter(pk=refresh["user_id"]).first(), refresh)
        return super().validate(attrs)
