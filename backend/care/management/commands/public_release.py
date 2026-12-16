import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from care.models import FacilityRelease, Hospital, NationalRelease


class Command(BaseCommand):
    help = "Import a reviewed public release. Validate without writing unless --publish is specified."

    def add_arguments(self, parser):
        parser.add_argument("file", type=Path)
        parser.add_argument("--publish", action="store_true")

    @transaction.atomic
    def handle(self, file, publish, **options):
        if settings.DEMO and publish:
            raise CommandError("Publishing training data is disabled.")
        try:
            payload = json.loads(file.read_text(encoding="utf-8-sig"))
            reference = payload["approval_reference"].strip()
            if not reference or set(payload) - {"approval_reference", "counts", "facilities", "withdraw"}:
                raise ValueError("Invalid approval reference or unexpected fields.")
            now = timezone.now()
            changed = set()
            for pk in payload.get("withdraw", []):
                FacilityRelease.objects.select_for_update().get(hospital_id=pk).delete()
                changed.add(pk)
            for item in payload.get("facilities", []):
                pk = item["id"]
                h = Hospital.objects.select_for_update().get(pk=pk, public=True, active=True)
                if pk in changed or (h.name, h.province, h.district) != (
                        item["name"], item["province"], item["district"]):
                    raise ValueError("Duplicate or mismatched facility.")
                changed.add(pk)
                services = item["services"]
                if not isinstance(services, list) or not services:
                    raise ValueError("Verified services are required.")
                verified = list(h.specialties.filter(public=True, name__in=services))
                if len(verified) != len(services):
                    raise ValueError("Check service names against public hospital services.")
                expires = parse_datetime(item["expires_at"])
                if not expires or timezone.is_naive(expires) or expires <= now:
                    raise ValueError("Use a future expiry time with UTC offset.")
                if not (-2.85 <= item["lat"] <= -1 and 28.8 <= item["lng"] <= 30.91):
                    raise ValueError("Coordinates outside Rwanda bounding box.")
                public_fields = {}
                for field in ("insurance","accessibility"):
                    values = item.get(field, [])
                    if not isinstance(values,list) or len(values)>100 or any(
                            not isinstance(v,str) or not v.strip() or len(v)>120 for v in values):
                        raise ValueError("Invalid public filter values.")
                    public_fields[field] = sorted(set(values))
                for field in ("address","phone","email","website","hours","referral"):
                    public_fields[field] = item.get(field,"")
                if public_fields["website"] and not public_fields["website"].startswith("https://"):
                    raise ValueError("Use an official HTTPS website.")
                record, _ = FacilityRelease.objects.update_or_create(
                    hospital=h, defaults=dict(approval_reference=reference, published_at=now,
                        expires_at=expires, latitude=item["lat"], longitude=item["lng"],
                        category=item["category"], availability=item["availability"],
                        photo=item.get("photo", ""), **public_fields))
                record.full_clean()
                record.verified_services.set(verified)
            if "counts" in payload:
                counts = payload["counts"]
                fields = {"hospitals", "completed", "districts", "specialties", "patients", "referrals"}
                if set(counts) - fields or any(type(v) is not int or v < 0 for v in counts.values()):
                    raise ValueError("Use only permitted nonnegative integer counts.")
                release = NationalRelease(approval_reference=reference, published_at=now, **counts)
                if len(reference) > 160:
                    raise ValueError("Reference is too long.")
                release.save()
            if not changed and "counts" not in payload:
                raise ValueError("Empty release.")
        except (KeyError, ValueError, TypeError, AttributeError, OSError,
                Hospital.DoesNotExist, FacilityRelease.DoesNotExist) as exc:
            raise CommandError(f"Release rejected: {exc}") from exc
        if not publish:
            transaction.set_rollback(True)
        self.stdout.write("Published" if publish else "Validated. No changes saved.")

