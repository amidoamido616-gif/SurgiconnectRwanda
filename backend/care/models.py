import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import F, Q


class Role(models.TextChoices):
    SUPER = "super_admin", "Super administrator"
    OFFICER = "referral_officer", "Referral officer"
    CENTER = "center", "Referring facility"
    MINISTRY = "ministry", "Ministry administrator"
    ADMIN = "hospital_admin", "Hospital administrator"
    DOCTOR = "doctor", "Surgeon"
    COORDINATOR = "coordinator", "Surgery coordinator"
    PATIENT = "patient", "Patient"


class Status(models.TextChoices):
    WAITING = "waiting", "Waiting"
    PENDING = "pending", "Pending Approval"
    SCHEDULED = "scheduled", "Scheduled"
    CONFIRMED = "confirmed", "Confirmed"
    IN_PROGRESS = "in_progress", "In Progress"
    COMPLETED = "completed", "Completed"
    CANCELLED = "cancelled", "Cancelled"
    REFERRED = "referred", "Referred"


ACTIVE = [Status.SCHEDULED, Status.CONFIRMED, Status.IN_PROGRESS]
PROVINCES = [(name, name) for name in ("Kigali", "Eastern", "Northern", "Southern", "Western")]


class Record(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class User(AbstractUser):
    role = models.CharField(max_length=20, choices=Role, default=Role.PATIENT)
    hospital = models.ForeignKey("Hospital", null=True, blank=True, on_delete=models.PROTECT)
    language = models.CharField(max_length=2, choices=[("en", "English"), ("rw", "Kinyarwanda"), ("fr", "French")], default="en")
    totp_secret = models.TextField(blank=True)
    state = models.CharField(max_length=20, default="legacy", db_index=True)
    session_version = models.PositiveIntegerField(default=0)
    enrollment = models.TextField(blank=True)
    patient_code = models.UUIDField(null=True, unique=True)
    contact_verified = models.CharField(max_length=8, blank=True)
    alerts = models.JSONField(default=dict)
    avatar = models.TextField(blank=True)
    license_number = models.CharField(max_length=80, blank=True)
    license_until = models.DateField(null=True)
    license_reference = models.CharField(max_length=120, blank=True)
    affiliation_reference = models.CharField(max_length=120, blank=True)
    challenge = models.UUIDField(null=True, unique=True)
    otp_digest = models.CharField(max_length=128, blank=True)
    otp_until = models.DateTimeField(null=True)
    otp_attempts = models.PositiveSmallIntegerField(default=0)
    totp_last_step = models.BigIntegerField(default=-1)

    class Meta:
        db_table = "users"


class NationalRelease(Record):
    approval_reference = models.CharField(max_length=160, unique=True)
    published_at = models.DateTimeField(null=True, db_index=True)
    hospitals = models.PositiveIntegerField(null=True)
    completed = models.PositiveIntegerField(null=True)
    districts = models.PositiveIntegerField(null=True)
    specialties = models.PositiveIntegerField(null=True)
    patients = models.PositiveIntegerField(null=True)
    referrals = models.PositiveIntegerField(null=True)


class FacilityRelease(Record):
    hospital = models.OneToOneField("Hospital", on_delete=models.CASCADE)
    approval_reference = models.CharField(max_length=160)
    published_at = models.DateTimeField(null=True)
    expires_at = models.DateTimeField()
    category = models.CharField(max_length=100)
    availability = models.CharField(max_length=120)
    photo = models.SlugField(blank=True)
    address = models.CharField(max_length=240, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    website = models.URLField(blank=True)
    hours = models.CharField(max_length=160, blank=True)
    referral = models.CharField(max_length=600, blank=True)
    insurance = models.JSONField(default=list, blank=True)
    accessibility = models.JSONField(default=list, blank=True)
    latitude = models.FloatField()
    longitude = models.FloatField()
    verified_services = models.ManyToManyField("Specialty")


class Hospital(Record):
    name = models.CharField(max_length=140, unique=True)
    province = models.CharField(max_length=20, choices=PROVINCES)
    district = models.CharField(max_length=70)
    description = models.CharField(max_length=300, blank=True)
    public = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    specialties = models.ManyToManyField("Specialty", blank=True)

    class Meta:
        db_table = "hospitals"

    def __str__(self):
        return self.name


class Specialty(Record):
    name = models.CharField(max_length=100, unique=True)
    description = models.CharField(max_length=240, blank=True)
    public = models.BooleanField(default=False)

    class Meta:
        db_table = "surgical_specialties"

    def __str__(self):
        return self.name


class Department(Record):
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)

    class Meta:
        db_table = "departments"
        constraints = [models.UniqueConstraint(fields=["hospital", "name"], name="unique_department")]


class Equipment(Record):
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = "medical_equipment"


class Procedure(Record):
    specialty = models.ForeignKey(Specialty, on_delete=models.PROTECT)
    name = models.CharField(max_length=120, unique=True)
    equipment = models.ManyToManyField(Equipment, blank=True)
    needs_icu = models.BooleanField(default=False)

    class Meta:
        db_table = "surgical_procedures"


class Doctor(Record):
    profession = models.CharField(max_length=12, choices=[("doctor","Doctor"),("surgeon","Surgeon")], default="doctor", db_index=True)
    user = models.OneToOneField(User, on_delete=models.PROTECT)
    specialty = models.ForeignKey(Specialty, on_delete=models.PROTECT)
    available = models.BooleanField(default=True)

    class Meta:
        db_table = "doctors"


class Room(Record):
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    name = models.CharField(max_length=70)
    available = models.BooleanField(default=True)

    class Meta:
        db_table = "operating_rooms"
        constraints = [models.UniqueConstraint(fields=["hospital", "name"], name="unique_room")]


class Resource(Record):
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    equipment = models.ForeignKey(Equipment, null=True, blank=True, on_delete=models.PROTECT)
    kind = models.CharField(max_length=16, choices=[(x, x) for x in ("equipment", "anesthesia", "beds", "icu")])
    quantity = models.PositiveIntegerField(default=1)
    maintenance = models.BooleanField(default=False)

    class Meta:
        db_table = "hospital_resources"
        constraints = [
            models.CheckConstraint(condition=(Q(kind="equipment", equipment__isnull=False) | ~Q(kind="equipment") & Q(equipment__isnull=True)), name="resource_equipment_type"),
        ]


class Patient(Record):
    user = models.OneToOneField(User, null=True, blank=True, on_delete=models.PROTECT)
    identification_number = models.CharField(max_length=40, unique=True)
    full_name = models.CharField(max_length=150)
    date_of_birth = models.DateField()
    gender = models.CharField(max_length=30)
    phone = models.CharField(max_length=24, blank=True)
    district = models.CharField(max_length=70)
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    assigned_doctor = models.ForeignKey(Doctor, null=True, blank=True, on_delete=models.PROTECT)

    class Meta:
        db_table = "patients"


class Priority(models.IntegerChoices):
    ROUTINE = 1, "Routine"
    HIGH = 2, "High"
    URGENT = 3, "Urgent"


class Waiting(Record):
    reference = models.UUIDField(default=uuid.uuid4, editable=False, unique=True)
    patient = models.ForeignKey(Patient, on_delete=models.PROTECT)
    procedure = models.ForeignKey(Procedure, on_delete=models.PROTECT)
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    priority = models.PositiveSmallIntegerField(choices=Priority, default=Priority.ROUTINE)
    priority_approved_by = models.ForeignKey(User, on_delete=models.PROTECT)
    status = models.CharField(max_length=16, choices=Status, default=Status.PENDING)
    ready = models.BooleanField(default=False)

    class Meta:
        db_table = "waiting_lists"
        indexes = [models.Index(fields=["hospital", "status", "-priority", "created_at"], name="waiting_queue")]
        constraints = [
            models.CheckConstraint(condition=Q(priority__in=Priority.values), name="valid_priority"),
            models.UniqueConstraint(fields=["patient", "procedure"], condition=~Q(status__in=[Status.CANCELLED, Status.COMPLETED]), name="unique_open_wait"),
        ]


class PriorityHistory(Record):
    waiting = models.ForeignKey(Waiting, on_delete=models.PROTECT)
    priority = models.PositiveSmallIntegerField(choices=Priority)
    clinician = models.ForeignKey(User, on_delete=models.PROTECT)
    reason = models.CharField(max_length=250)

    class Meta:
        db_table = "patient_priorities"


class Campaign(Record):
    name = models.CharField(max_length=140)
    hospitals = models.ManyToManyField(Hospital)
    specialty = models.ForeignKey(Specialty, on_delete=models.PROTECT)
    starts = models.DateField()
    ends = models.DateField()
    capacity = models.PositiveIntegerField()

    class Meta:
        db_table = "surgery_campaigns"
        constraints = [models.CheckConstraint(condition=Q(ends__gte=F("starts"), capacity__gt=0), name="valid_campaign")]


class Appointment(Record):
    waiting = models.ForeignKey(Waiting, on_delete=models.PROTECT)
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    room = models.ForeignKey(Room, on_delete=models.PROTECT)
    surgeon = models.ForeignKey(Doctor, on_delete=models.PROTECT)
    campaign = models.ForeignKey(Campaign, on_delete=models.PROTECT, blank=True, null=True)
    start = models.DateTimeField(db_index=True)
    end = models.DateTimeField()
    status = models.CharField(max_length=16, choices=Status, default=Status.SCHEDULED)
    outcome = models.CharField(max_length=250, blank=True)
    cancellation_requested = models.BooleanField(default=False)

    class Meta:
        db_table = "surgery_appointments"
        indexes = [models.Index(fields=["hospital", "status", "start"], name="appointment_schedule")]
        constraints = [
            models.CheckConstraint(condition=Q(end__gt=F("start")), name="appointment_positive_duration"),
            models.UniqueConstraint(fields=["waiting"], condition=Q(status__in=ACTIVE), name="one_active_appointment"),
        ]


class Cancellation(Record):
    appointment = models.OneToOneField(Appointment, on_delete=models.PROTECT)
    reason = models.CharField(max_length=150)
    actor = models.ForeignKey(User, on_delete=models.PROTECT)

    class Meta:
        db_table = "surgery_cancellations"


class Slot(Record):
    cancellation = models.OneToOneField(Cancellation, on_delete=models.PROTECT)
    appointment = models.OneToOneField(Appointment, on_delete=models.PROTECT, related_name="filled_slot", null=True)
    open = models.BooleanField(default=True)

    class Meta:
        db_table = "available_slots"


class Replacement(Record):
    expires_at = models.DateTimeField(null=True, db_index=True)
    slot = models.ForeignKey(Slot, on_delete=models.PROTECT)
    waiting = models.ForeignKey(Waiting, on_delete=models.PROTECT)
    status = models.CharField(max_length=12, default="suggested")
    clinician = models.ForeignKey(User, null=True, on_delete=models.PROTECT)

    class Meta:
        db_table = "replacement_requests"
        constraints = [
            models.UniqueConstraint(fields=["slot", "waiting"], name="unique_slot_candidate"),
            models.UniqueConstraint(fields=["slot"], condition=Q(status="offered"), name="one_active_slot_offer"),
        ]


class Referral(Record):
    waiting = models.ForeignKey(Waiting, on_delete=models.PROTECT)
    source = models.ForeignKey(Hospital, on_delete=models.PROTECT, related_name="outgoing_referrals")
    destination = models.ForeignKey(Hospital, on_delete=models.PROTECT, related_name="incoming_referrals")
    status = models.CharField(max_length=12, default="pending")
    requester = models.ForeignKey(User, related_name="requested_referrals", on_delete=models.PROTECT)
    clinician = models.ForeignKey(User, related_name="reviewed_referrals", null=True, on_delete=models.PROTECT)

    class Meta:
        db_table = "hospital_referrals"
        constraints = [
            models.CheckConstraint(condition=~Q(source=F("destination")), name="referral_different_hospitals"),
            models.UniqueConstraint(fields=["waiting"], condition=Q(status="pending"), name="one_pending_referral"),
        ]


class Notification(Record):
    recipient = models.ForeignKey(User, on_delete=models.PROTECT)
    event = models.CharField(max_length=24)
    read = models.BooleanField(default=False)

    class Meta:
        db_table = "notifications"


class AppointmentHistory(Record):
    appointment = models.ForeignKey(Appointment, on_delete=models.PROTECT)
    actor = models.ForeignKey(User, on_delete=models.PROTECT)
    status = models.CharField(max_length=25)
    start = models.DateTimeField()
    end = models.DateTimeField()

    class Meta:
        db_table = "appointment_history"


class Audit(Record):
    actor = models.ForeignKey(User, null=True, on_delete=models.PROTECT)
    event = models.CharField(max_length=70)
    target = models.CharField(max_length=70)

    class Meta:
        db_table = "audit_logs"


class RegistryEntry(Record):
    source = models.URLField()
    name = models.CharField(max_length=180)
    application = models.TextField(blank=True)
    normalized_name = models.CharField(max_length=180, unique=True)
    category = models.CharField(max_length=140)
    province = models.CharField(max_length=20, choices=PROVINCES)
    district = models.CharField(max_length=80)
    sector = models.CharField(max_length=100)
    cell = models.CharField(max_length=100)
    code = models.CharField(max_length=80, unique=True, null=True)
    hospital = models.OneToOneField(Hospital, null=True, on_delete=models.PROTECT)
    reviewer = models.ForeignKey(User, null=True, on_delete=models.PROTECT)
    reviewed_at = models.DateTimeField(null=True)
    status = models.CharField(max_length=16, default="pending")


class SupportTicket(Record):
    reference = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    topic = models.CharField(max_length=20, choices=[(x,x) for x in ("access", "feedback", "accessibility", "privacy", "complaint")])
    email = models.EmailField(blank=True)
    message = models.CharField(max_length=1200)
    status = models.CharField(max_length=20, default="new")


class AssessmentReferral(Record):
    reference = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    source = models.ForeignKey(Hospital, related_name="assessments_sent", on_delete=models.PROTECT)
    destination = models.ForeignKey(Hospital, related_name="assessments_received", on_delete=models.PROTECT)
    requester = models.ForeignKey(User, on_delete=models.PROTECT)
    patient_reference = models.CharField(max_length=80)
    assessment = models.CharField(max_length=1600)
    response = models.CharField(max_length=800, blank=True)
    status = models.CharField(max_length=20, default="pending")
    clinician = models.ForeignKey(User, related_name="assessment_reviews", null=True, on_delete=models.PROTECT)
    class Meta:
        constraints = [models.UniqueConstraint(fields=["source","patient_reference","destination"], condition=Q(status="pending"), name="one_pending_assessment")]


from django.db.models.signals import post_save, m2m_changed
from django.dispatch import receiver


@receiver(post_save, sender=Hospital)
def revoke_changed_facility(sender, instance, created, **kwargs):
    if not created:
        FacilityRelease.objects.filter(hospital=instance).update(published_at=None)


@receiver(post_save, sender=Specialty)
def revoke_changed_service(sender, instance, created, **kwargs):
    if not created:
        FacilityRelease.objects.filter(verified_services=instance).update(published_at=None)


@receiver(m2m_changed, sender=Hospital.specialties.through)
def revoke_changed_catalog(sender, instance, action, reverse, pk_set, **kwargs):
    if action not in ("pre_add","pre_remove","pre_clear"):
        return
    if reverse:
        qs = Hospital.objects.filter(pk__in=pk_set) if pk_set is not None else Hospital.objects.filter(specialties=instance)
        FacilityRelease.objects.filter(hospital__in=qs).update(published_at=None)
    else:
        FacilityRelease.objects.filter(hospital=instance).update(published_at=None)


class CareEvent(Record):
    patient = models.ForeignKey(Patient, on_delete=models.PROTECT)
    waiting = models.ForeignKey(Waiting, null=True, on_delete=models.PROTECT)
    hospital = models.ForeignKey(Hospital, on_delete=models.PROTECT)
    actor = models.ForeignKey(User, on_delete=models.PROTECT)
    kind = models.CharField(max_length=24)
    stage = models.CharField(max_length=30, blank=True)
    status = models.CharField(max_length=24)
    content = models.TextField(blank=True)
    attachment = models.TextField(blank=True)
    due = models.DateTimeField(null=True)
    reminded = models.BooleanField(default=False)
    parent = models.ForeignKey("self", null=True, on_delete=models.PROTECT)
    rating = models.PositiveSmallIntegerField(null=True)

    class Meta:
        indexes = [models.Index(fields=["patient","-created_at"], name="care_timeline")]


class ProxyGrant(Record):
    patient = models.ForeignKey(Patient, on_delete=models.PROTECT)
    caregiver = models.ForeignKey(User, on_delete=models.PROTECT, related_name="delegations")
    reviewer = models.ForeignKey(User, null=True, on_delete=models.PROTECT, related_name="reviewed_delegations")
    expires = models.DateField()
    evidence = models.TextField(blank=True)
    revoked = models.BooleanField(default=False)


class IdentityPass(Record):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField()


class Delivery(Record):
    notification = models.ForeignKey(Notification, on_delete=models.CASCADE)
    channel = models.CharField(max_length=10)
    sent = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    class Meta:
        constraints = [models.UniqueConstraint(fields=["notification", "channel"],name="one_alert_per_channel")]
