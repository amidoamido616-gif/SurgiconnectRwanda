from drf_spectacular.utils import extend_schema, inline_serializer, OpenApiParameter
from rest_framework import serializers
from statistics import median
import csv
from datetime import date
from io import BytesIO

from django.conf import settings
from django.utils.text import slugify
from django.db.models import Count
from django.db.models.functions import TruncMonth
from django.http import HttpResponse
from django.utils import timezone
from openpyxl import Workbook
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import models as m


@extend_schema(responses=inline_serializer(name="PublicDirectory",fields={
    "demo":serializers.BooleanField(), "hospitals":serializers.ListField(child=serializers.DictField()),
    "counts":serializers.DictField()}))
@api_view(["GET"])
@permission_classes([AllowAny])
def directory(request):
    if settings.DEMO:
        return Response({"hospitals": [], "counts": {}, "demo": True})
    now = timezone.now()
    releases = m.FacilityRelease.objects.filter(
        published_at__lte=now, expires_at__gt=now, hospital__active=True, hospital__public=True,
        latitude__range=(-2.85, -1), longitude__range=(28.8, 30.91)
    ).exclude(approval_reference="").select_related("hospital","hospital__registryentry").prefetch_related(
        "verified_services", "hospital__specialties").order_by("hospital__name")
    hospitals = []
    for release in releases:
        h = release.hospital
        if h.updated_at > release.published_at:
            continue
        offered = {s.pk for s in h.specialties.all()}
        services = sorted(s.name for s in release.verified_services.all()
                          if s.public and s.pk in offered and s.updated_at <= release.published_at)
        if services:
            registry = getattr(h,"registryentry",None)
            if registry and registry.status != "approved":
                continue
            hospitals.append(dict(id=h.pk, slug=f"{slugify(h.name)}-{h.pk}", verified=release.published_at,
                                  sector=registry.sector if registry else "", cell=registry.cell if registry else "", name=h.name, province=h.province, district=h.district,
                                  services=services, category=release.category, photo=release.photo,
                                  availability=release.availability, address=release.address, phone=release.phone,
                                  email=release.email, website=release.website, hours=release.hours,
                                  referral=release.referral, insurance=release.insurance, accessibility=release.accessibility,
                                  lat=release.latitude, lng=release.longitude))
    counts = m.NationalRelease.objects.filter(published_at__lte=now).exclude(
        approval_reference="").order_by("-published_at", "-pk").values(
            "hospitals", "completed", "districts", "specialties", "patients", "referrals", "published_at").first()
    return Response({"hospitals": hospitals, "counts": counts or {}, "demo": False})


def count(qs, field):
    return [{"name": row[field] or "Unspecified", "value": row["value"]}
            for row in qs.values(field).annotate(value=Count("pk")).order_by(field)]


def filtered(qs, params, mapping):
    for key, field in mapping.items():
        value = params.get(key)
        if not value:
            continue
        try:
            if key in ("hospital", "specialty"):
                value = int(value)
            if key in ("from", "to"):
                value = date.fromisoformat(value)
            qs = qs.filter(**{field: value})
        except ValueError as exc:
            raise ValidationError({key: "Invalid report filter."}) from exc
    return qs


@extend_schema(parameters=[OpenApiParameter(k,str) for k in ("from","to","province","district","specialty","hospital","status","export")],
               responses=inline_serializer(name="AggregateReport", fields={"metrics":serializers.DictField(),"charts":serializers.DictField()}))
@api_view(["GET"])
def report(request):
    actor = request.user
    if actor.role not in (m.Role.MINISTRY, m.Role.ADMIN):
        raise PermissionDenied()
    params = request.query_params
    if params.get("from") and params.get("to") and params["from"] > params["to"]:
        raise ValidationError({"detail": "The start date must be before the end date."})
    if params.get("status") and params["status"] not in m.Status.values:
        raise ValidationError({"status": "Invalid status."})
    wait = m.Waiting.objects.all()
    appt = m.Appointment.objects.all()
    hospitals = m.Hospital.objects.filter(active=True)
    patients = m.Patient.objects.all()
    if actor.role == m.Role.ADMIN:
        wait = wait.filter(hospital_id=actor.hospital_id)
        appt = appt.filter(hospital_id=actor.hospital_id)
        hospitals = hospitals.filter(pk=actor.hospital_id)
        patients = patients.filter(hospital_id=actor.hospital_id)
    location = {"hospital": "hospital_id", "province": "hospital__province", "district":"hospital__district"}
    wait = filtered(wait, params, {**location, "specialty": "procedure__specialty_id", "status": "status",
                                   "from": "created_at__date__gte", "to": "created_at__date__lte"})
    appt = filtered(appt, params, {**location, "specialty": "waiting__procedure__specialty_id", "status": "status",
                                   "from": "start__date__gte", "to": "start__date__lte"})
    hospitals = filtered(hospitals, params, {"hospital": "id", "province": "province", "district":"district", "specialty": "specialties__id"})
    patients = filtered(patients, params, {**location, "from": "created_at__date__gte", "to": "created_at__date__lte"})
    if params.get("specialty") or params.get("status"):
        patients = patients.filter(pk__in=wait.values("patient_id"))
    waiting = wait.filter(status__in=[m.Status.WAITING, m.Status.PENDING, m.Status.REFERRED])
    today = timezone.localdate()
    durations = [(today - timezone.localdate(created)).days for created in waiting.values_list("created_at", flat=True)]
    cancelled = m.Cancellation.objects.filter(appointment__in=appt)
    slots = m.Slot.objects.filter(cancellation__in=cancelled)
    referrals = m.Referral.objects.filter(waiting__in=wait, status="pending")
    completed = appt.filter(status=m.Status.COMPLETED)
    scheduled = appt.filter(status__in=m.ACTIVE)
    month_stats = appt.annotate(month=TruncMonth("start")).values("month").annotate(
        scheduled=Count("pk", filter=m.Q(status__in=m.ACTIVE)),
        completed=Count("pk", filter=m.Q(status=m.Status.COMPLETED)),
        cancelled=Count("pk", filter=m.Q(status=m.Status.CANCELLED)),
    ).order_by("month")
    waiting_month = {}
    for created in waiting.values_list("created_at", flat=True):
        month = timezone.localdate(created).strftime("%Y-%m")
        waiting_month.setdefault(month, []).append((today - timezone.localdate(created)).days)
    by_specialty = {}
    for specialty, created in waiting.values_list("procedure__specialty__name", "created_at"):
        by_specialty.setdefault(specialty, []).append((today-timezone.localdate(created)).days)
    active_holds = m.Replacement.objects.filter(status="offered", expires_at__gt=timezone.now()).values("slot_id")
    complaints=m.CareEvent.objects.filter(hospital__in=hospitals,kind="complaint")
    surveys=m.CareEvent.objects.filter(hospital__in=hospitals,kind="survey")
    metrics = {
        "Open complaints":complaints.filter(status="open").count(),
        "Closed complaints":complaints.filter(status="closed").count(),
        "Patient satisfaction (out of 5)":surveys.aggregate(n=m.models.Avg("rating"))["n"] if surveys.count()>=5 else None,
        "Verified doctors":m.User.objects.filter(role=m.Role.DOCTOR,is_active=True,hospital__in=hospitals,license_until__gte=today).exclude(affiliation_reference="").exclude(license_reference="").count(),
        "Available theatres":m.Room.objects.filter(available=True,hospital__in=hospitals).count(),
        "Resources under maintenance":m.Resource.objects.filter(maintenance=True,hospital__in=hospitals).count(),
        "Beds recorded":m.Resource.objects.filter(kind="beds",maintenance=False,hospital__in=hospitals).aggregate(n=m.models.Sum("quantity"))["n"],
        "Median waiting (days)": median(durations) if durations else None,
        "Districts represented": hospitals.values("district").distinct().count(),
        "Scheduled today": scheduled.filter(start__date=today).count(),
        "Held slots": slots.filter(pk__in=active_holds,open=True).count(),
        "Registered patients": patients.count(), "Waiting requests": len(durations), "Scheduled surgeries": scheduled.count(),
        "Completed surgeries": completed.count(), "Cancelled surgeries": cancelled.count(),
        "Unassigned future slots": slots.filter(open=True, cancellation__appointment__start__gt=timezone.now()).exclude(pk__in=active_holds).count(),
        "Participating hospitals": hospitals.count(),
        "Average waiting (days)": round(sum(durations) / len(durations), 1) if durations else None,
        "Reassigned slots": slots.filter(appointment__isnull=False).count(), "Pending referrals": referrals.count(),
    }
    resource_rows = m.Resource.objects.filter(hospital__in=hospitals, maintenance=False).values("kind").annotate(
        value=m.models.Sum("quantity")).order_by("kind")
    charts = {
        "Patients waiting by province": count(waiting, "hospital__province"),
        "Surgeries by hospital": count(appt, "hospital__name"),
        "Monthly surgery performance": [{"name": row["month"].strftime("%Y-%m"), "value": row["completed"],
                                          **{key: row[key] for key in ("scheduled", "completed", "cancelled")}} for row in month_stats],
        "Median waiting days by specialty": [{"name":name,"value":median(days)} for name,days in sorted(by_specialty.items())],
        "Waiting requests by district": count(waiting, "hospital__district"),
        "Pending referrals by source district": count(referrals,"source__district"),
        "Waiting time by registration month": [{"name": month, "value": round(sum(days)/len(days), 1)} for month, days in sorted(waiting_month.items())],
        "Reported resources (not live availability)": [{"name": row["kind"], "value": row["value"]} for row in resource_rows],
        "Released slot utilization": [{"name": "Reassigned", "value": metrics["Reassigned slots"]},
                                     {"name": "Unassigned", "value": metrics["Unassigned future slots"]},
                                     {"name":"Reserved", "value":metrics["Held slots"]},
                                     {"name": "Expired", "value": slots.filter(open=True, cancellation__appointment__start__lte=timezone.now()).count()}],
    }
    report_type = params.get("export")
    if not report_type:
        return Response({"metrics": metrics, "charts": charts})
    rows = [["Report", "Indicator", "Value", "Scheduled", "Cancelled"]]
    rows += [["KPIs", name, value, "", ""] for name, value in metrics.items()]
    rows += [[chart, row["name"], row["value"], row.get("scheduled", ""), row.get("cancelled", "")] for chart, entries in charts.items() for row in entries]
    from .workflows import audit
    audit(actor, f"report_export_{report_type[:12]}", actor)
    return export(rows, report_type)


def excel_safe(value):
    return "'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value


def export(rows, kind):
    if kind == "csv":
        result = HttpResponse(content_type="text/csv; charset=utf-8")
        csv.writer(result).writerows([[excel_safe(value) for value in row] for row in rows])
    elif kind == "xlsx":
        buffer = BytesIO()
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Surgical operations"
        for row in rows:
            sheet.append([excel_safe(value) for value in row])
        for key, width in zip("ABCDE", (40, 48, 15, 15, 15)):
            sheet.column_dimensions[key].width = width
        workbook.save(buffer)
        result = HttpResponse(buffer.getvalue(), content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    elif kind == "pdf":
        buffer = BytesIO()
        document = canvas.Canvas(buffer, pagesize=A4)
        document.setTitle("SurgiConnect Rwanda | Surgical Operations")
        y = 0
        for group, name, value, scheduled, cancelled in rows[1:]:
            if y < 62:
                if y:
                    document.showPage()
                document.setFillColorRGB(.03,.18,.29)
                document.rect(0,754,A4[0],88,fill=1,stroke=0)
                document.setFillColorRGB(.8,.98,.94)
                document.setFont("Helvetica-Bold", 11)
                document.drawString(38,810,"SURGICONNECT RWANDA")
                document.setFillColorRGB(1,1,1)
                document.setFont("Helvetica-Bold", 19)
                document.drawString(38,776,"Surgical operations")
                document.setFont("Helvetica", 9)
                document.drawRightString(554,778,"Training data" if settings.DEMO else "Restricted report")
                document.setFillColorRGB(.03,.43,.44)
                document.drawString(38,728,"INDICATOR")
                document.drawRightString(554,728,"VALUE  /  SCHEDULED  /  CANCELLED")
                document.drawString(38,30,timezone.localtime().strftime("Generated %d %b %Y  %H:%M CAT"))
                document.drawRightString(554,30,f"Page {document.getPageNumber()}")
                y = 704
            document.setStrokeColorRGB(.88,.91,.94)
            document.line(38,y-7,554,y-7)
            document.setFillColorRGB(.03,.18,.29)
            label = f"{group} / {name}"
            size = min(9, 355 / max(1,document.stringWidth(label,"Helvetica",1)))
            document.setFont("Helvetica",size)
            document.drawString(38,y,label)
            document.setFont("Helvetica-Bold",9)
            display = "Unavailable" if value is None else str(value)
            document.drawRightString(554,y,display if scheduled == "" else f"{display} / {scheduled} / {cancelled}")
            y -= 23
        document.save()
        result = HttpResponse(buffer.getvalue(), content_type="application/pdf")
    else:
        raise ValidationError({"export": "Choose csv, xlsx, or pdf."})
    result["Content-Disposition"] = f'attachment; filename="surgiconnect-report.{kind}"'
    return result
