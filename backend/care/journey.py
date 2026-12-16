from . import contracts as docs
import base64
import hashlib
import io
import secrets
from datetime import timedelta
from statistics import median
from PIL import Image
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers as s
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from . import models as m, workflows as flow
from .enrollment import profile
from .identity import text, require_role
from .security import seal, unseal, eligible

R = m.Role
STAGES = ["registration", "assessment", "submitted", "review", "accepted", "preoperative",
          "scheduled", "surgery", "recovery", "follow_up"]


def pk(data, key):
    return s.IntegerField(min_value=1).run_validation(data.get(key))


def accessible(actor):
    qs = m.Waiting.objects.select_related("patient__user", "hospital", "procedure__specialty")
    if actor.role == R.PATIENT:
        return qs.filter(patient__user=actor)
    if actor.role == R.DOCTOR and actor.hospital_id:
        return qs.filter(hospital=actor.hospital).filter(
            Q(patient__assigned_doctor__user=actor) |
            Q(referral__clinician=actor, referral__status="approved") |
            Q(appointment__surgeon__user=actor, appointment__status__in=m.ACTIVE)
        ).distinct()
    return qs.none()


def case(actor, data):
    item = accessible(actor).filter(pk=pk(data, "waiting")).first()
    if not item:
        raise PermissionDenied()
    return item


def assigned_team(wait):
    ids = set(wait.referral_set.filter(status="approved").values_list("clinician_id", flat=True))
    if wait.patient.assigned_doctor_id:
        ids.add(wait.patient.assigned_doctor.user_id)
    ids.update(wait.appointment_set.filter(status__in=m.ACTIVE).values_list("surgeon__user_id", flat=True))
    team = m.User.objects.filter(pk__in=ids, hospital=wait.hospital, is_active=True, role=R.DOCTOR)
    return [member for member in team.select_related("hospital") if eligible(member)]


def evidence(wait):
    events = []
    def add(stage, when, state="completed", hospital=None):
        events.append(dict(stage=stage, at=when, status=state, hospital=hospital or wait.hospital.name))
    patient = wait.patient
    add("registration", patient.created_at, hospital=patient.hospital.name)
    for item in wait.priorityhistory_set.all():
        add("assessment", item.created_at)
    for ref in wait.referral_set.select_related("source","destination"):
        add("submitted", ref.created_at, hospital=ref.source.name)
        if ref.status in ("approved", "rejected"):
            add("review", ref.updated_at, hospital=ref.destination.name)
            add("accepted", ref.updated_at, "completed" if ref.status=="approved" else "rejected", ref.destination.name)
        elif ref.clinician_id:
            add("review", ref.updated_at, "current", ref.destination.name)
    for appointment in wait.appointment_set.select_related("hospital").prefetch_related("appointmenthistory_set"):
        add("scheduled", appointment.created_at, hospital=appointment.hospital.name)
        history = list(appointment.appointmenthistory_set.all())
        for entry in history or [appointment]:
            if entry.status in ("cancelled", "completed", "in_progress"):
                add("scheduled" if entry.status=="cancelled" else "surgery",
                    entry.created_at if history else appointment.updated_at,
                    "current" if entry.status=="in_progress" else entry.status, appointment.hospital.name)
    if wait.status == "cancelled":
        add("assessment", wait.updated_at, "cancelled")
    return events


def timeline(wait, proxy=False, actor=None):
    events = evidence(wait)
    entries = wait.careevent_set.exclude(kind__in=["complaint","response","survey"]).order_by("-pk")
    if proxy:
        entries = entries.filter(kind__in=["progress","instruction","follow_up"])
    activity = []
    for entry in entries.select_related("hospital").defer("attachment"):
        if entry.stage:
            events.append(dict(stage=entry.stage, at=entry.created_at, status=entry.status, hospital=entry.hospital.name))
        if len(activity)>=100:
            continue
        activity.append(dict(id=entry.pk, kind=entry.kind, at=entry.created_at, text=unseal(entry.content),
                             due=entry.due, document=entry.kind=='document', status=entry.status,
                             own=bool(actor and entry.actor_id == actor.pk), sender=entry.actor_id == wait.patient.user_id and "Patient" or "Care team"))
    latest = {e["stage"]:e for e in sorted(events,key=lambda e:e["at"])}
    stages = [latest.get(name, {"stage":name, "status":"upcoming"}) for name in STAGES]
    current = max(events,key=lambda event:event["at"])
    return dict(id=wait.pk, name=wait.procedure.name, hospital=wait.hospital.name, status=wait.status,
                priority=wait.get_priority_display(), stages=stages, latest=current, activity=activity,
                appointments=list(wait.appointment_set.filter(status__in=m.ACTIVE).order_by("start").values("start","status")))


def patient_agenda(patient):
    """Only patient-owned cases. Never send clinical text to external notifications."""
    if not patient:
        return {"referrals": [], "follow_ups": [], "documents": 0}
    referrals = m.Referral.objects.filter(waiting__patient=patient, status="pending").order_by("-created_at")
    events = m.CareEvent.objects.filter(patient=patient, waiting__patient=patient)
    reminders = events.filter(kind="follow_up", status="sent", due__gte=timezone.now()).order_by("due")
    return {
        "referrals": list(referrals.values("id", "waiting_id", "destination__name",
                                          "waiting__procedure__name", "created_at")),
        "follow_ups": list(reminders.values("id", "waiting_id", "hospital__name",
                                           "waiting__procedure__name", "due")[:5]),
        "documents": events.filter(kind="document").count(),
    }


def latest_capacity(hospital):
    # Display the oldest resource update so one recent edit cannot imply all data is current.
    times = [qs.order_by("updated_at").values_list("updated_at",flat=True).first()
             for qs in (hospital.resource_set.all(),hospital.room_set.all(),m.Doctor.objects.filter(user__hospital=hospital))]
    return min(times) if all(times) else None


def matches(wait):
    options = []
    info = profile(wait.patient.user) if wait.patient.user_id else {}
    for row in flow.match(wait):
        release = m.FacilityRelease.objects.filter(hospital_id=row["id"], hospital__public=True,
            published_at__lte=timezone.now(), expires_at__gt=timezone.now(), verified_services=wait.procedure.specialty,
            hospital__updated_at__lte=m.F("published_at")).exclude(approval_reference="").select_related("hospital").first()
        if not release or not wait.procedure.specialty.public or wait.procedure.specialty.updated_at > release.published_at:
            continue
        hospital = release.hospital
        if hasattr(hospital,"registryentry") and hospital.registryentry.status!="approved":
            continue
        delays = [(a.start-a.waiting.created_at).days for a in hospital.appointment_set.filter(
            status="completed",waiting__procedure=wait.procedure).select_related("waiting").order_by("-start")[:100]]
        options.append(dict(**row, lat=release.latitude, lng=release.longitude, phone=release.phone,
            verified=release.published_at, services=[wait.procedure.specialty.name], district=hospital.district,
            insurance=release.insurance, covered=info.get("insurance") in release.insurance,
            capacity_checked=latest_capacity(hospital),days=median(delays) if len(delays)>=5 else None))
    return options


def attachment(data):
    try:
        raw = base64.b64decode(text(data,"image",1500000), validate=True)
        image = Image.open(io.BytesIO(raw), formats=["JPEG","PNG"])
        if image.width*image.height > 8000000:
            raise ValueError()
        buf = io.BytesIO()
        image.convert("RGB").save(buf, format="PNG")
        if buf.tell()>5000000:
            raise ValueError()
        return seal(base64.b64encode(buf.getvalue()).decode())
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise ValidationError("Use a PNG or JPEG scan up to 1 MB.") from exc


def grant_list(actor):
    qs = m.ProxyGrant.objects.filter(revoked=False, expires__gte=timezone.localdate())
    if actor.role == R.ADMIN:
        qs = qs.filter(patient__hospital=actor.hospital)
    else:
        qs = qs.filter(Q(patient__user=actor) | Q(caregiver=actor,reviewer__isnull=False))
    return list(qs.values("id","patient__full_name","caregiver__username","caregiver_id","reviewer_id","expires"))


def support(actor):
    events = m.CareEvent.objects.filter(kind__in=["complaint","response"])
    if actor.role==R.ADMIN:
        events=events.filter(hospital=actor.hospital)
    else:
        events=events.filter(patient__user=actor)
    return [dict(id=e.pk,kind=e.kind,at=e.created_at, text=unseal(e.content),parent=e.parent_id,
                 status=e.status) for e in events.order_by("-pk")[:100]]


@docs.extend_schema(methods=["GET"], responses={200:docs.fields("cases:array grants:array support:array stages:array activity:array detail token")})
@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.fields("cases:array grants:array support:array stages:array activity:array detail token")})
@api_view(["GET","POST"])
@transaction.atomic
def care(request):
    actor = request.user
    require_role(actor, [R.PATIENT, R.ADMIN, R.DOCTOR])
    patient = m.Patient.objects.filter(user=actor).first() if actor.role==R.PATIENT else None
    if request.method == "GET":
        params = request.query_params
        if "proxy" in params:
            require_role(actor,[R.PATIENT])
            grant = m.ProxyGrant.objects.filter(pk=pk(params,"proxy"),caregiver=actor, revoked=False,
                    reviewer__isnull=False,expires__gte=timezone.localdate()).first()
            if not grant:
                raise PermissionDenied()
            flow.audit(actor,"proxy_view",grant)
            return Response({"cases":[timeline(w,True) for w in grant.patient.waiting_set.select_related("patient","hospital","procedure")]})
        if "waiting" in params:
            wait = case(actor,params)
            if "document" in params:
                event = wait.careevent_set.filter(pk=pk(params,"document"), kind="document").first()
                if not event:
                    raise PermissionDenied()
                flow.audit(actor,"document_read",event)
                return Response({"image":unseal(event.attachment)})
            if "matches" in params:
                return Response(matches(wait))
            if params.get("open")=="1":
                flow.audit(actor,"timeline_view",wait)
            return Response(timeline(wait, actor=actor))
        info = profile(actor)
        keys = ["gender","identification","birth","phone","village","insurance","emergency_name"]
        return Response(dict(cases=list(accessible(actor).order_by("-id").values("id","patient__full_name","procedure__name","status")),
            agenda=patient_agenda(patient) if actor.role==R.PATIENT else None,
            linked=bool(patient), alerts=actor.alerts, verified=actor.contact_verified, profession=info.get("profession"),
            completed=sum(bool(info.get(k)) for k in keys)+bool(actor.avatar)+bool(actor.get_full_name()),
            fields=len(keys)+2, registered=actor.date_joined, grants=grant_list(actor) if actor.role!=R.DOCTOR else [],
            support=support(actor) if actor.role!=R.DOCTOR else []))
    data = request.data
    op = text(data,"operation",30)
    if op == "pass":
        require_role(actor,[R.PATIENT])
        flow.require(actor.patient_code, "Patient identification is unavailable.")
        token=secrets.token_urlsafe(24)
        m.IdentityPass.objects.filter(user=actor).delete()
        record=m.IdentityPass.objects.create(user=actor,digest=hashlib.sha256(token.encode()).hexdigest(),
            expires=timezone.now()+timedelta(minutes=2))
        flow.audit(actor,"pass_created",record)
        return Response({"token":token,"expires":record.expires})
    if op == "check":
        require_role(actor,[R.ADMIN,R.DOCTOR])
        item=m.IdentityPass.objects.select_for_update().filter(digest=hashlib.sha256(text(data,"token").encode()).hexdigest(),
            expires__gt=timezone.now()).first()
        flow.require(item and eligible(item.user), "Invalid or expired identification code.")
        if item.user.hospital_id!=actor.hospital_id:
            raise PermissionDenied()
        flow.audit(actor,"pass_checked",item.user)
        item.delete()
        return Response({"detail":f"{item.user.get_full_name()} · {item.user.patient_code}"})
    if op=="grant":
        require_role(actor,[R.PATIENT])
        caregiver=m.User.objects.filter(role=R.PATIENT,username=text(data,"username"),is_active=True).exclude(pk=actor.pk).first()
        expires=s.DateField().run_validation(data.get("expires"))
        flow.require(patient and caregiver and expires>=timezone.localdate(),"Check the caregiver and expiry.")
        item=m.ProxyGrant.objects.create(patient=patient,caregiver=caregiver,expires=expires)
    elif op in ("authorize","revoke"):
        item=m.ProxyGrant.objects.select_for_update().filter(pk=pk(data,"id"),revoked=False).first()
        if not item or not (actor.role==R.ADMIN and item.patient.hospital_id==actor.hospital_id or
                            actor.role==R.PATIENT and item.patient.user_id==actor.pk and op=="revoke"):
            raise PermissionDenied()
        if op=="authorize":
            flow.require(not item.reviewer_id and item.expires>=timezone.localdate(),"Request already closed.")
            item.reviewer=actor
            item.evidence=seal(text(data,"reference"))
        else:
            item.revoked=True
        item.save()
        flow.notify(item.caregiver,"care_access")
        flow.notify(item.patient.user,"care_access")
    elif op in ("withdraw_booking", "cancel_follow_up"):
        wait = case(actor, data)
        booking = op == "withdraw_booking"
        require_role(actor, [R.PATIENT if booking else R.DOCTOR])
        item = m.CareEvent.objects.select_for_update().filter(
            pk=pk(data,"id"), waiting=wait, actor=actor, patient=wait.patient,
            kind="booking_request" if booking else "follow_up").first()
        if not item:
            raise PermissionDenied()
        flow.require(item.status == "sent", "This request has already been closed.")
        if booking:
            flow.require(not wait.appointment_set.filter(status__in=m.ACTIVE).exists(),
                         "A booking exists. Use the appointment cancellation request.")
        else:
            flow.require(item.due and item.due > timezone.now() and not item.reminded,
                         "This reminder can no longer be cancelled.")
            flow.notify(wait.patient.user, "follow_up_cancelled")
        item.status = "cancelled"
        item.save(update_fields=["status","updated_at"])
    elif op=="response":
        require_role(actor,[R.ADMIN])
        parent=m.CareEvent.objects.select_for_update().filter(pk=pk(data,"id"),hospital=actor.hospital,
            kind="complaint",status="open").first()
        if not parent:
            raise PermissionDenied()
        parent.status="closed"
        parent.save()
        item=m.CareEvent.objects.create(patient=parent.patient,hospital=actor.hospital,parent=parent,kind=op,
            status="sent",actor=actor,content=seal(text(data,"text",1500)))
        flow.notify(parent.patient.user,"complaint_response")
    elif op in ("complaint","survey"):
        require_role(actor,[R.PATIENT])
        flow.require(patient,"A linked hospital record is required.")
        rating=s.IntegerField(min_value=1,max_value=5).run_validation(data.get("rating")) if op=="survey" else None
        item=m.CareEvent.objects.create(patient=patient,hospital=patient.hospital,actor=actor,kind=op,
            status="open" if not rating else "received",rating=rating,content=seal(text(data,"text",1500)))
        if not rating:
            for admin in patient.hospital.user_set.filter(role=R.ADMIN,is_active=True):
                flow.notify(admin,"complaint_received")
    else:
        wait=case(actor,data)
        clinician=actor.role==R.DOCTOR
        allowed=["message","document"]+(["progress","instruction","follow_up"] if clinician else ["booking_request"])
        if op not in allowed:
            raise PermissionDenied()
        if op=="booking_request":
            flow.require(not wait.appointment_set.filter(status__in=m.ACTIVE).exists(),
                         "An appointment already exists for this case.")
        stage,status,due="","sent",None
        if op=="progress":
            stage=s.ChoiceField(choices=["assessment","preoperative","recovery","follow_up"]).run_validation(data.get("stage"))
            status=s.ChoiceField(choices=["completed","current","postponed","cancelled","awaiting_information"]).run_validation(data.get("status"))
            if stage in ("recovery","follow_up"):
                flow.require(wait.appointment_set.filter(status="completed").exists(),"Record surgery completion first.")
        if op=="follow_up":
            due=s.DateTimeField().run_validation(data.get("due"))
            flow.require(due>timezone.now(),"Choose a future reminder.")
        item=m.CareEvent.objects.create(actor=actor,patient=wait.patient,waiting=wait,hospital=wait.hospital,
            kind=op,stage=stage,status=status,due=due,content=seal(text(data,"text",1500)),
            attachment=attachment(data) if op=="document" else "")
        if clinician:
            flow.notify(wait.patient.user,op)
        else:
            team = assigned_team(wait)
            flow.require(bool(team),"No assigned care team. Contact the hospital.")
            for member in team:
                flow.notify(member,op)
    if op == "withdraw_booking":
        for member in assigned_team(wait):
            flow.notify(member, op)
    flow.audit(actor,"care_"+op,item)
    return Response({"detail":"Saved successfully."})


@docs.extend_schema(methods=["POST"], request=dict, responses={200:docs.MESSAGE})
@api_view(["POST"])
def preferences(request):
    actor=request.user
    enabled=s.BooleanField().run_validation(request.data.get("enabled"))
    flow.require(actor.contact_verified in ("email","sms"),"A verified contact is required.")
    actor.alerts={actor.contact_verified:enabled}
    actor.save(update_fields=["alerts"])
    flow.audit(actor,"preferences",actor)
    return Response({"detail":"Notification preferences updated."})
