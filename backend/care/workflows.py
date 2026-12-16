from datetime import timedelta
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from . import models as m


def audit(actor, event, obj):
    m.Audit.objects.create(actor=actor, event=event, target=f"{obj._meta.model_name}:{obj.pk}")


def require(condition, message):
    if not condition:
        raise ValidationError({"detail": message})


def clinician(user, hospital_id):
    if user.role != m.Role.DOCTOR or user.hospital_id != hospital_id:
        raise PermissionDenied("Approval requires a clinician at the responsible hospital.")


def scheduler(user, hospital_id):
    if user.role not in (m.Role.DOCTOR, m.Role.COORDINATOR, m.Role.ADMIN) or user.hospital_id != hospital_id:
        raise PermissionDenied("Scheduling requires staff access at the responsible hospital.")


def notify(user, event):
    if user:
        note = m.Notification.objects.create(recipient=user, event=event)
        if user.contact_verified and user.alerts.get(user.contact_verified):
            m.Delivery.objects.create(notification=note,channel=user.contact_verified)


def history(appointment, actor, event=None):
    m.AppointmentHistory.objects.create(
        appointment=appointment, actor=actor, status=event or appointment.status,
        start=appointment.start, end=appointment.end,
    )
    audit(actor, event or appointment.status, appointment)


def resources_fit(hospital, procedure):
    resources = m.Resource.objects.filter(hospital=hospital, quantity__gt=0, maintenance=False)
    available = set(resources.filter(kind="equipment").values_list("equipment_id", flat=True))
    return (
        set(procedure.equipment.values_list("id", flat=True)) <= available
        and resources.filter(kind="anesthesia").exists()
        and resources.filter(kind="beds").exists()
        and (not procedure.needs_icu or resources.filter(kind="icu").exists())
    )


def match(wait):
    procedure = wait.procedure
    hospitals = m.Hospital.objects.filter(active=True, specialties=procedure.specialty).order_by("name")
    results = []
    for hospital in hospitals:
        surgeons = m.Doctor.objects.filter(profession="surgeon", user__hospital=hospital, user__is_active=True, specialty=procedure.specialty, available=True)
        rooms = m.Room.objects.filter(hospital=hospital, available=True)
        from .security import surgical_provider
        valid = [d.pk for d in surgeons.select_related("user__hospital") if surgical_provider(d.user)]
        surgeons = surgeons.filter(pk__in=valid)
        if valid and rooms.exists() and resources_fit(hospital, procedure):
            slots = m.Slot.objects.filter(
                open=True, cancellation__appointment__hospital=hospital,
                cancellation__appointment__start__gt=timezone.now(),
                cancellation__appointment__waiting__procedure__specialty=procedure.specialty,
                cancellation__appointment__room__available=True,
                cancellation__appointment__surgeon__in=surgeons,
            ).order_by("cancellation__appointment__start")
            date = slots.values_list("cancellation__appointment__start", flat=True).first()
            results.append({"id": hospital.pk, "name": hospital.name, "province": hospital.province,
                            "same_district": hospital.district == wait.patient.district, "next_slot": date})
    return sorted(results, key=lambda r: (not r["same_district"], r["next_slot"] is None, r["next_slot"]))


def place(wait, room, surgeon, start, end, actor, *, existing=None, campaign=None, slot=None, confirmed=False):
    # Callers acquire the waiting-list lock before taking the patient lock.
    m.Patient.objects.select_for_update().get(pk=wait.patient_id)
    room = m.Room.objects.select_for_update().get(pk=room.pk)
    surgeon = m.Doctor.objects.select_for_update().select_related("user").get(pk=surgeon.pk)
    require(start > timezone.now() and end > start, "Choose a future start and a later end.")
    require(wait.hospital.specialties.filter(pk=wait.procedure.specialty_id).exists(),
            "The hospital no longer supports this specialty.")
    require(wait.hospital.active and wait.ready, "The hospital and patient must be available.")
    require(room.available and room.hospital_id == wait.hospital_id, "Choose an available room at this hospital.")
    from .security import surgical_provider
    require(surgeon.profession == "surgeon" and surgeon.available and surgical_provider(surgeon.user) and surgeon.user.hospital_id == wait.hospital_id
            and surgeon.specialty_id == wait.procedure.specialty_id, "Choose an available surgeon with the required specialty.")
    require(resources_fit(wait.hospital, wait.procedure), "Required surgical resources are unavailable.")
    active = m.Appointment.objects.filter(status__in=m.ACTIVE).exclude(pk=existing.pk if existing else None)
    require(not active.filter(waiting=wait).exists(), "This waiting-list record already has an appointment.")
    require(not active.filter(start__lt=end, end__gt=start).filter(
        Q(room=room) | Q(surgeon=surgeon) | Q(waiting__patient=wait.patient),
    ).exists(), "The room, surgeon, or patient already has an overlapping appointment.")
    require(not m.Replacement.objects.filter(
        status="offered", expires_at__gt=timezone.now(), slot__open=True, slot__cancellation__appointment__start__lt=end,
        slot__cancellation__appointment__end__gt=start,
    ).exclude(slot=slot).filter(
        Q(slot__cancellation__appointment__room=room) | Q(slot__cancellation__appointment__surgeon=surgeon)
        | Q(waiting__patient=wait.patient),
    ).exists(), "An active replacement offer is holding these resources.")
    if campaign:
        campaign = m.Campaign.objects.select_for_update().get(pk=campaign.pk)
        require(campaign.hospitals.filter(pk=wait.hospital_id).exists() and campaign.specialty_id == wait.procedure.specialty_id
                and campaign.starts <= timezone.localdate(start) <= timezone.localdate(end) <= campaign.ends,
                "The appointment does not fit the campaign.")
        used = m.Appointment.objects.filter(campaign=campaign).exclude(status=m.Status.CANCELLED).exclude(pk=existing.pk if existing else None)
        require(used.count() < campaign.capacity, "Campaign capacity has been reached.")
    appointment = existing or m.Appointment(waiting=wait, hospital=wait.hospital)
    appointment.room, appointment.surgeon = room, surgeon
    appointment.start, appointment.end, appointment.campaign = start, end, campaign
    appointment.status = m.Status.CONFIRMED if confirmed else m.Status.SCHEDULED
    appointment.cancellation_requested = False
    appointment.save()
    wait.status = appointment.status
    wait.save(update_fields=["status", "updated_at"])
    history(appointment, actor, "rescheduled" if existing else None)
    notify(wait.patient.user, "rescheduled" if existing else appointment.status)
    return appointment


@transaction.atomic
def schedule(waiting, room, surgeon, start, end, actor, campaign=None):
    wait = m.Waiting.objects.select_for_update().get(pk=waiting.pk)
    scheduler(actor, wait.hospital_id)
    require(wait.status in [m.Status.WAITING, m.Status.REFERRED], "Clinical approval is required before scheduling.")
    require(not m.Referral.objects.filter(waiting=wait, status="pending").exists(), "Resolve the pending referral first.")
    return place(wait, room, surgeon, start, end, actor, campaign=campaign)


@transaction.atomic
def update_appointment(appointment, actor, operation, data):
    wait = m.Waiting.objects.select_for_update().get(pk=appointment.waiting_id)
    appt = m.Appointment.objects.select_for_update().get(pk=appointment.pk)
    if actor.role == m.Role.PATIENT:
        if wait.patient.user_id != actor.pk or operation not in ("confirm", "request_cancellation"):
            raise PermissionDenied()
    else:
        scheduler(actor, appt.hospital_id)
    if operation == "reschedule":
        require(appt.status in [m.Status.SCHEDULED, m.Status.CONFIRMED], "Only upcoming appointments can be rescheduled.")
        return place(wait, data["room"], data["surgeon"], data["start"], data["end"], actor,
                     existing=appt, campaign=data.get("campaign", appt.campaign))
    source, target = {
        "confirm": ([m.Status.SCHEDULED], m.Status.CONFIRMED),
        "request_cancellation": ([m.Status.SCHEDULED, m.Status.CONFIRMED], None),
        "cancel": (m.ACTIVE[:2], m.Status.CANCELLED),
        "start": ([m.Status.CONFIRMED], m.Status.IN_PROGRESS),
        "complete": ([m.Status.IN_PROGRESS], m.Status.COMPLETED),
    }[operation]
    require(appt.status in source, "This action is unavailable in the current status.")
    if operation in ("confirm", "request_cancellation"):
        require(appt.start > timezone.now(), "The appointment has already started.")
    if operation in ("start", "complete"):
        clinician(actor, appt.hospital_id)
        if appt.surgeon.user_id != actor.pk:
            raise PermissionDenied("Only the assigned surgeon may record the operation.")
        require(appt.start <= timezone.now(), "The appointment has not started yet.")
    if target:
        appt.status = target
        wait.status = m.Status.WAITING if operation == "cancel" else target
        wait.save(update_fields=["status", "updated_at"])
    else:
        require(not appt.cancellation_requested, "A cancellation request already exists.")
        appt.cancellation_requested = True
        notify(appt.surgeon.user, "request_cancellation")
    if operation == "complete":
        appt.outcome = data["outcome"]
    appt.save()
    history(appt, actor, None if target else operation)
    if target:
        notify(wait.patient.user, target)
    if operation == "cancel":
        notify(appt.surgeon.user, "cancelled")
        cancellation = m.Cancellation.objects.create(appointment=appt, reason=data["reason"], actor=actor)
        if appt.start > timezone.now():
            slot = m.Slot.objects.create(cancellation=cancellation)
            candidates = m.Waiting.objects.filter(
                hospital=appt.hospital, status__in=[m.Status.WAITING, m.Status.REFERRED],
                procedure=wait.procedure, ready=True,
            ).exclude(patient=wait.patient).exclude(referral__status="pending").order_by("-priority", "created_at", "pk")
            m.Replacement.objects.bulk_create([m.Replacement(slot=slot, waiting=item) for item in candidates])
            notify(appt.surgeon.user, "replacement_review")
    return appt


@transaction.atomic
def replacement(candidate, actor, operation):
    wait = m.Waiting.objects.select_for_update().get(pk=candidate.waiting_id)
    slot = m.Slot.objects.select_for_update().get(pk=candidate.slot_id)
    item = m.Replacement.objects.select_for_update().get(pk=candidate.pk)
    original = slot.cancellation.appointment
    if operation in ("accept", "decline"):
        if actor.role != m.Role.PATIENT or actor.pk != wait.patient.user_id:
            raise PermissionDenied()
    else:
        clinician(actor, original.hospital_id)
    require(slot.open and original.start > timezone.now(), "The released slot is no longer open.")
    require(item.status == ("suggested" if operation in ("offer", "reject") else "offered"),
            "This replacement action is unavailable.")
    if operation in ("offer", "accept"):
        require(wait.hospital_id == original.hospital_id and wait.ready and wait.status in (m.Status.WAITING, m.Status.REFERRED)
                and wait.procedure_id == original.waiting.procedure_id
                and not m.Referral.objects.filter(waiting=wait, status="pending").exists(),
                "The candidate is no longer eligible for this slot.")
    if operation in ("accept", "decline"):
        require(item.expires_at and item.expires_at > timezone.now(), "This offer has expired. Your waiting status is unchanged.")
    if operation == "offer":
        expire_offers(slot)
        require(not m.Replacement.objects.filter(waiting=wait, status="offered", expires_at__gt=timezone.now()).exists(),
                "There is already an active offer for this patient request.")
        require(wait.patient.user_id, "The patient requires a linked portal account.")
        require(not m.Replacement.objects.filter(slot=slot, status="offered").exists(), "A patient already has an active offer.")
        # Validate with the same locking and resource checks as a booking, then roll back the trial.
        with transaction.atomic():
            place(wait, original.room, original.surgeon, original.start, original.end, actor,
                  slot=slot, campaign=original.campaign)
            transaction.set_rollback(True)
        item.clinician = actor
        item.expires_at = min(original.start, timezone.now() + timedelta(minutes=settings.OFFER_MINUTES))
        item.status = "offered"
        notify(wait.patient.user, "replacement_offer")
    elif operation == "accept":
        slot.appointment = place(wait, original.room, original.surgeon, original.start, original.end, actor,
                                 slot=slot, campaign=original.campaign, confirmed=True)
        require(item.expires_at > timezone.now(), "The offer expired before confirmation.")
        slot.open = False
        slot.save()
        item.status = "accepted"
        m.Replacement.objects.filter(slot=slot, status="suggested").update(status="closed")
    else:
        item.status = "declined" if operation == "decline" else "rejected"
    item.save()
    audit(actor, f"replacement_{operation}", item)
    return item


@transaction.atomic
def referral_review(referral, actor, approve):
    wait = m.Waiting.objects.select_for_update().get(pk=referral.waiting_id)
    item = m.Referral.objects.select_for_update().get(pk=referral.pk)
    clinician(actor, item.destination_id)
    require(item.status == "pending", "This referral has already been reviewed.")
    if approve:
        require(wait.hospital_id == item.source_id and wait.status in (m.Status.WAITING, m.Status.REFERRED),
                "The waiting-list record is no longer transferable.")
        require(any(option["id"] == item.destination_id for option in match(wait)), "Receiving hospital requirements are not met.")
        wait.hospital = item.destination
        wait.status = m.Status.REFERRED
        wait.save(update_fields=["hospital", "status", "updated_at"])
    item.clinician = actor
    item.status = "approved" if approve else "rejected"
    item.save()
    notify(wait.patient.user, "referral_" + item.status)
    if approve:
        notify(wait.patient.user, "hospital_assignment")
    audit(actor, f"referral_{item.status}", item)
    return item


@transaction.atomic
def expire_offers(slot=None):
    pending = m.Replacement.objects.filter(status="offered").filter(
        Q(expires_at__lte=timezone.now()) | Q(expires_at__isnull=True))
    if slot:
        pending = pending.filter(slot=slot)
    for offer in pending.select_for_update().order_by("pk"):
        offer.status = "expired"
        offer.save(update_fields=["status", "updated_at"])
        audit(None, "replacement_timeout", offer)
        notify(offer.clinician, "replacement_review")
