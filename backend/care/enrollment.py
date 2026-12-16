from . import contracts as docs
import json
import re
import tempfile
import uuid
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen, Request
from django.conf import settings
from django.utils import timezone
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError, APIException
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from .security import seal, unseal
from .models import Role

LEVELS = ("province", "district", "sector", "cell", "village")


@lru_cache
def geography():
    return json.loads(Path(__file__).with_name("registry-addresses.json").read_text())


@docs.extend_schema(methods=["GET"], responses={200:docs.array({"type":"string"})})
@api_view(["GET"])
@permission_classes([AllowAny])
def locations(request):
    node = geography()
    for key in LEVELS[:-1]:
        if not request.query_params.get(key):
            break
        node = node.get(request.query_params[key], {})
    return Response(sorted(node))


def phone(number):
    number = re.sub(r"[ ()-]", "", str(number or ""))
    if number.startswith("07"):
        number = "+250" + number[1:]
    return s.RegexField(r"^\+[1-9]\d{7,14}$").run_validation(number)


def sms(number, message):
    if settings.DEMO:
        directory = Path(tempfile.gettempdir()) / "surgiconnect-training-mail"
        directory.mkdir(exist_ok=True, mode=0o700)
        (directory / (str(uuid.uuid4()) + ".sms")).write_text(message, encoding="utf8")
        return
    if not settings.SMS_URL.startswith("https://") or not settings.SMS_TOKEN:
        raise APIException("SMS delivery is unavailable. Choose email or contact your hospital.")
    req = Request(settings.SMS_URL, json.dumps({"to": number, "message": message}).encode(),
                  {"Content-Type": "application/json", "Authorization": "Bearer " + settings.SMS_TOKEN})
    with urlopen(req, timeout=8) as result:
        if result.status not in (200, 201, 202, 204):
            raise APIException("SMS delivery failed.")


def fields(data, keys):
    result = {}
    for key in keys.split():
        try:
            result[key] = s.CharField(max_length=240).run_validation(data.get(key))
        except ValidationError as error:
            raise ValidationError({key: error.detail}) from error
    return result


def profile(user):
    return json.loads(unseal(user.enrollment)) if user.enrollment else {}


def encode(data):
    return seal(json.dumps(data, ensure_ascii=False))


def intake(data, role):
    if role == "facility":
        details = fields(data, "facility_id contact_email specialties equipment authorized_staff")
        details["contact_email"] = s.EmailField().run_validation(details["contact_email"])
        for k in ("beds", "theatres"):
            details[k] = s.IntegerField(min_value=0, max_value=100000).run_validation(data.get(k))
    elif role == Role.DOCTOR:
        details = fields(data, "specialization credentials")
        details["profession"] = s.ChoiceField(choices=["doctor","surgeon"]).run_validation(data.get("profession"))
    else:
        details = fields(data, "gender id_type identification insurance emergency_name relationship")
        details["emergency_phone"] = phone(data.get("emergency_phone"))
        if details["id_type"] == "National ID" and not re.fullmatch(r"[0-9]{16}", details["identification"]):
            raise ValidationError("Enter a 16-digit national ID.")
        if details["id_type"] not in ("National ID", "Passport", "Alternative ID"):
            raise ValidationError("Choose an identification type.")
        birth = s.DateField().run_validation(data.get("birth"))
        if birth > timezone.localdate():
            raise ValidationError("Date of birth cannot be in the future.")
        details["birth"] = birth.isoformat()
        for key in ("membership", "address"):
            details[key] = s.CharField(max_length=240, allow_blank=True).run_validation(data.get(key, ""))
        if details["insurance"] != "Uninsured" and not details["membership"]:
            raise ValidationError("Enter your insurance membership number.")
        node = geography()
        for key in LEVELS:
            item = s.CharField(max_length=100).run_validation(data.get(key))
            if item not in node:
                raise ValidationError({"address": "Select a valid location hierarchy."})
            details[key] = item
            if key != "village":
                node = node[item]
        if not all(data.get(k) in (True, "on") for k in ("terms", "privacy")):
            raise ValidationError("Review the terms and privacy notice.")
        details["acknowledged_at"] = timezone.now().isoformat()
        details["channel"] = s.ChoiceField(choices=["email", "sms"]).run_validation(data.get("channel"))
    details["phone"] = phone(data.get("phone"))
    return encode(details)
