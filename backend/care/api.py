from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, OperationalError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import filters, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from . import models as m, workflows as flow


STAFF = (m.Role.ADMIN, m.Role.COORDINATOR, m.Role.DOCTOR)


def serializer(model, fields, readonly=(), labels=None):
    attributes = {"Meta": type("Meta", (), {"model": model, "fields": fields, "read_only_fields": readonly})}
    for field, source in (labels or {}).items():
        attributes[field] = serializers.CharField(source=source, read_only=True)
    return type(model.__name__ + "Serializer", (serializers.ModelSerializer,), attributes)


class Scoped(viewsets.ModelViewSet):
    staff_scope = "hospital_id"
    patient_scope = None
    writers = ()
    readable = (*STAFF, m.Role.MINISTRY)
    global_catalog = False
    allow_delete = False
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    ordering = ["-id"]
    ordering_fields = ["id", "created_at"]
    search_fields = ()
    exact_filters = ()

    def handle_exception(self, exc):
        if isinstance(exc, OperationalError):
            return Response({"detail": "Database temporarily unavailable. Try again later."}, status=503)
        return super().handle_exception(exc)

    def get_queryset(self):
        user = self.request.user
        qs = self.queryset.all()
        if not user.is_authenticated:
            return qs.none()
        if user.role == m.Role.PATIENT:
            qs = qs.filter(**{self.patient_scope: user.pk}) if self.patient_scope else qs.none()
        elif user.role not in self.readable:
            qs = qs.none()
        elif user.role != m.Role.MINISTRY and not self.global_catalog:
            qs = qs.filter(**{self.staff_scope: user.hospital_id}) if user.hospital_id else qs.none()
        if user.role == m.Role.DOCTOR:
            if qs.model == m.Patient:
                qs = qs.filter(assigned_doctor__user=user)
            elif qs.model == m.Waiting:
                qs = qs.filter(Q(patient__assigned_doctor__user=user) | Q(referral__clinician=user, referral__status="approved")).distinct()
            elif qs.model == m.Appointment:
                qs = qs.filter(Q(surgeon__user=user) | Q(waiting__patient__assigned_doctor__user=user))
            elif qs.model == m.Replacement:
                qs = qs.filter(waiting__patient__assigned_doctor__user=user)
        for field in self.exact_filters:
            value = self.request.query_params.get(field)
            if value:
                try:
                    qs = qs.filter(**{field: value})
                except (DjangoValidationError, ValueError) as exc:
                    raise ValidationError({field: "Invalid filter."}) from exc
        return qs

    def retrieve(self, request, *args, **kwargs):
        obj = self.get_object()
        if isinstance(obj, (m.Patient, m.Waiting, m.Appointment, m.Referral, m.Replacement)):
            flow.audit(request.user, "clinical_read", obj)
        return Response(self.get_serializer(obj).data)

    def check_writer(self):
        if self.request.user.role not in self.writers:
            raise PermissionDenied()

    def create(self, request, *args, **kwargs):
        self.check_writer()
        return super().create(request, *args, **kwargs)

    def update(self, request, *args, **kwargs):
        self.check_writer()
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        self.check_writer()
        if not self.allow_delete:
            raise PermissionDenied("This record is retained for audit history.")
        try:
            with transaction.atomic():
                obj = self.get_object()
                # Django would silently remove many-to-many links on deletion.
                if isinstance(obj, m.Equipment) and obj.procedure_set.exists():
                    raise ValidationError({"detail": "This equipment is required by a procedure."})
                if isinstance(obj, m.Specialty) and (obj.hospital_set.exists() or m.FacilityRelease.objects.filter(verified_services=obj).exists()):
                    raise ValidationError({"detail": "This specialty is listed by a hospital."})
                flow.audit(request.user, "deleted", obj)
                obj.delete()
        except IntegrityError as exc:
            raise ValidationError({"detail": "This record is referenced and cannot be removed."}) from exc
        return Response(status=204)

    def prepare(self, data, instance):
        hospital = data.get("hospital")
        if not self.global_catalog and self.request.user.role != m.Role.MINISTRY and hospital and hospital.pk != self.request.user.hospital_id:
            raise PermissionDenied("This hospital is outside your scope.")
        if instance and hospital and getattr(instance, "hospital_id", hospital.pk) != hospital.pk:
            raise ValidationError({"hospital": "An existing record cannot be moved through this endpoint."})
        return {}

    def save_record(self, form, event):
        try:
            with transaction.atomic():
                obj = form.save(**self.prepare(form.validated_data, form.instance))
                flow.audit(self.request.user, event, obj)
        except IntegrityError as exc:
            raise ValidationError({"detail": "The record duplicates or conflicts with an existing record."}) from exc

    def perform_create(self, form):
        self.save_record(form, "created")

    def perform_update(self, form):
        self.save_record(form, "updated")


class Hospitals(Scoped):
    def get_queryset(self):
        if getattr(self.request.user, "role", None)==m.Role.SUPER:
            return self.queryset.all()
        if getattr(self.request.user, "role", None) in (m.Role.CENTER,m.Role.OFFICER):
            return self.queryset.filter(active=True).exclude(pk=self.request.user.hospital_id)
        return super().get_queryset()

    queryset = m.Hospital.objects.all()
    serializer_class = serializer(m.Hospital, ["id", "name", "province", "district", "description", "public", "active", "specialties"])
    staff_scope = "id"
    writers = (m.Role.MINISTRY, m.Role.ADMIN)
    readable = (*STAFF,m.Role.MINISTRY,m.Role.SUPER)
    search_fields = ("name", "district", "province")
    exact_filters = ("province", "active")

    def prepare(self, data, instance):
        if self.request.user.role != m.Role.MINISTRY:
            if instance is None or set(data) - {"description"}:
                raise PermissionDenied("Only the Ministry can register hospitals or change publication status and identity.")
        return {}


class Catalog(Scoped):
    global_catalog = True
    writers = (m.Role.MINISTRY,)
    search_fields = ("name",)
    allow_delete = True


class Specialties(Catalog):
    exact_filters = ("public",)
    queryset = m.Specialty.objects.all()
    serializer_class = serializer(m.Specialty, ["id", "name", "description", "public"])


class Procedures(Catalog):
    queryset = m.Procedure.objects.select_related("specialty")
    serializer_class = serializer(m.Procedure, ["id", "name", "specialty", "specialty_name", "equipment", "needs_icu"],
                                  labels={"specialty_name": "specialty.name"})


class Equipment(Catalog):
    queryset = m.Equipment.objects.all()
    serializer_class = serializer(m.Equipment, ["id", "name"])


class Departments(Scoped):
    search_fields = ("name",)
    queryset = m.Department.objects.all()
    serializer_class = serializer(m.Department, ["id", "hospital", "name"])
    writers = (m.Role.ADMIN,)
    allow_delete = True


class Rooms(Scoped):
    exact_filters = ("available",)
    queryset = m.Room.objects.all()
    serializer_class = serializer(m.Room, ["id", "hospital", "name", "available"])
    writers = (m.Role.ADMIN,)
    search_fields = ("name",)
    allow_delete = True


class Resources(Scoped):
    search_fields = ("kind", "equipment__name")
    exact_filters = ("maintenance",)
    queryset = m.Resource.objects.select_related("equipment")
    serializer_class = serializer(m.Resource, ["id", "hospital", "kind", "equipment", "equipment_name", "quantity", "maintenance"],
                                  labels={"equipment_name": "equipment.name"})
    writers = (m.Role.ADMIN,)
    allow_delete = True

    def prepare(self, data, instance):
        super().prepare(data, instance)
        kind = data.get("kind", instance.kind if instance else None)
        equipment = data.get("equipment", instance.equipment if instance else None)
        flow.require((kind == "equipment") == bool(equipment), "Select equipment only for equipment resources.")
        return {}


class Doctors(Scoped):
    exact_filters = ("available",)
    queryset = m.Doctor.objects.select_related("user", "specialty")
    serializer_class = serializer(m.Doctor, ["id", "user", "username", "specialty", "specialty_name", "available", "profession"], ["profession"],
                                  labels={"username": "user.username", "specialty_name": "specialty.name"})
    staff_scope = "user__hospital_id"
    writers = (m.Role.ADMIN,)
    search_fields = ("user__username", "specialty__name")

    def prepare(self, data, instance):
        user = data.get("user", instance.user if instance else None)
        from .security import eligible, surgical_provider
        from .enrollment import profile
        flow.require(eligible(user) and user.hospital_id == self.request.user.hospital_id and user.role == m.Role.DOCTOR,
                     "Select an approved doctor or surgeon at your hospital.")
        profession = "surgeon" if surgical_provider(user) else profile(user).get("profession")
        flow.require(profession in ("doctor", "surgeon"), "The professional designation must be verified first.")
        flow.require(instance is None or user.pk == instance.user_id, "The linked surgeon account cannot be replaced.")
        return {"profession": profession}


class AccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = m.User
        fields = ["id", "username", "first_name", "last_name", "email", "role", "hospital", "language", "is_active"]
        read_only_fields = fields


class Accounts(Scoped):
    queryset = m.User.objects.all()
    serializer_class = AccountSerializer
    readable = writers = (m.Role.MINISTRY, m.Role.ADMIN)
    search_fields = ("username", "first_name", "last_name")

    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.role == m.Role.ADMIN:
            return qs.filter(role__in=[m.Role.DOCTOR, m.Role.CENTER, m.Role.OFFICER, m.Role.COORDINATOR])
        return qs.exclude(role=m.Role.SUPER)


class Patients(Scoped):
    queryset = m.Patient.objects.all()
    serializer_class = serializer(m.Patient, ["id", "user", "identification_number", "full_name", "date_of_birth", "gender",
                                              "phone", "district", "hospital", "assigned_doctor", "created_at"])
    readable = STAFF
    writers = (m.Role.DOCTOR,)
    patient_scope = "user_id"
    search_fields = ("full_name", "identification_number", "district")

    def prepare(self, data, instance):
        super().prepare(data, instance)
        doctor = data.get("assigned_doctor", instance.assigned_doctor if instance else None)
        if not instance:
            own_profile = m.Doctor.objects.filter(user=self.request.user).first()
            flow.require(own_profile is not None, "Ask your hospital to set up your clinician profile.")
            if doctor and doctor != own_profile:
                raise PermissionDenied("Only your hospital administrator can reassign patients.")
            doctor = own_profile
        elif doctor != instance.assigned_doctor:
            raise PermissionDenied("Use the hospital administrator assignment workflow.")
        account = data.get("user", instance.user if instance else None)
        if not instance and account:
            raise PermissionDenied("Only an authorized administrator may link a verified patient.")
        permitted = self.request.user.hospital_id
        birth = data.get("date_of_birth")
        flow.require(not birth or birth <= timezone.localdate(), "Date of birth cannot be in the future.")
        flow.require(not doctor or doctor.user.hospital_id == permitted, "Assign a clinician at your hospital.")
        flow.require(not account or (account.role == m.Role.PATIENT and account.hospital_id == permitted),
                     "Select a linked patient account at your hospital.")
        if instance:
            flow.require(account == instance.user, "A linked patient account cannot be changed.")
        return {"assigned_doctor": doctor}


class WaitingSerializer(serializers.ModelSerializer):
    procedure_name = serializers.CharField(source="procedure.name", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    priority_label = serializers.CharField(source="get_priority_display", read_only=True)
    waiting_days = serializers.SerializerMethodField()

    class Meta:
        model = m.Waiting
        fields = ["id", "reference", "patient", "patient_name", "procedure", "procedure_name", "hospital", "hospital_name",
                  "priority", "priority_label", "ready", "status", "created_at", "waiting_days"]
        read_only_fields = ["status"]

    def get_waiting_days(self, obj) -> int:
        return max(0, (timezone.localdate() - timezone.localdate(obj.created_at)).days)

    def to_representation(self, instance):
        result = super().to_representation(instance)
        if self.context.get("request") and self.context["request"].user.role == m.Role.MINISTRY:
            result.pop("patient", None)
            result.pop("patient_name", None)
        return result


class ReviewSerializer(serializers.Serializer):
    approve = serializers.BooleanField()
    priority = serializers.ChoiceField(choices=m.Priority.choices)
    ready = serializers.BooleanField()
    reason = serializers.CharField(max_length=250)


def clinical_wait(user, wait):
    return (m.Patient.objects.filter(pk=wait.patient_id, assigned_doctor__user=user).exists()
            or m.Referral.objects.filter(waiting=wait, clinician=user, status="approved").exists())


class Waiting(Scoped):
    queryset = m.Waiting.objects.select_related("patient", "procedure", "hospital")
    serializer_class = WaitingSerializer
    writers = (m.Role.DOCTOR,)
    patient_scope = "patient__user_id"
    exact_filters = ("status", "hospital_id")
    ordering_fields = ["id", "created_at", "priority", "status"]
    ordering = ["-priority", "created_at", "id"]

    @property
    def search_fields(self):
        common = ["reference", "procedure__name", "hospital__name"]
        return common + (["patient__full_name"] if self.request.user.role in STAFF else [])

    def prepare(self, data, instance):
        super().prepare(data, instance)
        if instance:
            raise ValidationError({"detail": "Use clinical review to update priority or readiness."})
        if not m.Patient.objects.filter(pk=data["patient"].pk, assigned_doctor__user=self.request.user).exists():
            raise PermissionDenied()
        flow.require(data["patient"].hospital_id == self.request.user.hospital_id, "Select a patient registered at your hospital.")
        return {"priority_approved_by": self.request.user, "ready": False}

    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        content = ReviewSerializer(data=request.data)
        content.is_valid(raise_exception=True)
        with transaction.atomic():
            wait = m.Waiting.objects.select_for_update().get(pk=self.get_object().pk)
            flow.clinician(request.user, wait.hospital_id)
            flow.require(wait.status in (m.Status.PENDING, m.Status.WAITING, m.Status.REFERRED), "This record cannot be reviewed.")
            data = content.validated_data
            if not data["approve"]:
                flow.require(not m.Referral.objects.filter(waiting=wait, status="pending").exists(),
                             "Resolve the pending referral before closing this record.")
            wait.status = (m.Status.REFERRED if wait.status == m.Status.REFERRED else m.Status.WAITING) if data["approve"] else m.Status.CANCELLED
            wait.ready = data["ready"] and data["approve"]
            wait.priority = data["priority"]
            wait.priority_approved_by = request.user
            wait.save()
            m.PriorityHistory.objects.create(waiting=wait, priority=wait.priority, clinician=request.user, reason=data["reason"])
            flow.audit(request.user, "clinical_review", wait)
            flow.notify(wait.patient.user, "clinical_review")
        return Response(self.get_serializer(wait).data)

    @action(detail=True, methods=["get"])
    def matching(self, request, pk=None):
        if request.user.role not in STAFF:
            raise PermissionDenied()
        return Response(flow.match(self.get_object()))

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        wait = self.get_object()
        if request.user.role not in STAFF:
            raise PermissionDenied()
        return Response(list(m.PriorityHistory.objects.filter(waiting=wait).values("priority", "reason", "created_at").order_by("-id")))


class BookingSerializer(serializers.Serializer):
    waiting = serializers.PrimaryKeyRelatedField(queryset=m.Waiting.objects.all(), required=False)
    room = serializers.PrimaryKeyRelatedField(queryset=m.Room.objects.all())
    surgeon = serializers.PrimaryKeyRelatedField(queryset=m.Doctor.objects.all())
    start = serializers.DateTimeField()
    end = serializers.DateTimeField()
    campaign = serializers.PrimaryKeyRelatedField(queryset=m.Campaign.objects.all(), required=False, allow_null=True)


class AppointmentChange(serializers.Serializer):
    operation = serializers.ChoiceField(choices=["confirm", "request_cancellation", "cancel", "start", "complete", "reschedule"])
    reason = serializers.CharField(max_length=150, required=False)
    outcome = serializers.CharField(max_length=250, required=False)


class Appointments(Scoped):
    queryset = m.Appointment.objects.select_related("waiting__procedure", "hospital", "room", "surgeon__user")
    serializer_class = serializer(m.Appointment, ["id", "waiting", "hospital", "hospital_name", "room", "room_name", "surgeon",
                                                  "surgeon_name", "procedure_name", "campaign", "start", "end", "status",
                                                  "outcome", "cancellation_requested"], labels={
        "hospital_name": "hospital.name", "room_name": "room.name", "surgeon_name": "surgeon.user.username",
        "procedure_name": "waiting.procedure.name",
    })
    patient_scope = "waiting__patient__user_id"
    readable = STAFF
    writers = STAFF
    ordering = ["start", "id"]
    ordering_fields = ["id", "start", "status"]
    search_fields = ("waiting__procedure__name", "hospital__name", "room__name")
    exact_filters = ("status",)

    def create(self, request, *args, **kwargs):
        self.check_writer()
        form = BookingSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        flow.require("waiting" in form.validated_data, "A waiting-list record is required.")
        data = form.validated_data
        if request.user.role == m.Role.DOCTOR and not clinical_wait(request.user, data["waiting"]):
            raise PermissionDenied()
        flow.require(data["waiting"].hospital_id == request.user.hospital_id, "Select a waiting-list record at your hospital.")
        try:
            obj = flow.schedule(actor=request.user, **data)
        except IntegrityError as exc:
            raise ValidationError({"detail": "The booking conflicts with another appointment."}) from exc
        return Response(self.get_serializer(obj).data, status=201)

    def update(self, request, *args, **kwargs):
        raise PermissionDenied("Use an appointment workflow action.")

    @action(detail=True, methods=["post"])
    def transition(self, request, pk=None):
        obj = self.get_object()
        form = AppointmentChange(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        operation = data["operation"]
        if operation == "reschedule":
            booking = BookingSerializer(data=request.data)
            booking.is_valid(raise_exception=True)
            data = booking.validated_data
        if operation in ("cancel", "complete"):
            field = "reason" if operation == "cancel" else "outcome"
            flow.require(bool(data.get(field)), f"Provide a {field}.")
        try:
            updated = flow.update_appointment(obj, request.user, operation, data)
        except IntegrityError as exc:
            raise ValidationError({"detail": "The action conflicts with another booking."}) from exc
        return Response(self.get_serializer(updated).data)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        return Response(list(m.AppointmentHistory.objects.filter(appointment=self.get_object())
                             .values("status", "start", "end", "created_at").order_by("-id")))


class Slots(Scoped):
    queryset = m.Slot.objects.select_related("cancellation__appointment")
    serializer_class = serializer(m.Slot, ["id", "cancellation", "appointment", "open", "start", "end"],
                                  labels={"start": "cancellation.appointment.start", "end": "cancellation.appointment.end"})
    staff_scope = "cancellation__appointment__hospital_id"
    readable = STAFF
    exact_filters = ("open",)

    def get_queryset(self):
        holds = m.Replacement.objects.filter(status="offered", expires_at__gt=timezone.now()).values("slot_id")
        return super().get_queryset().filter(open=True, cancellation__appointment__start__gt=timezone.now()).exclude(pk__in=holds)



class Replacements(Scoped):
    queryset = m.Replacement.objects.select_related("waiting__procedure", "slot__cancellation__appointment__hospital")
    serializer_class = serializer(m.Replacement, ["id", "slot", "waiting", "status", "expires_at", "priority_label", "ready", "procedure_name", "hospital_name", "start", "end"],
                                  labels={"priority_label": "waiting.get_priority_display", "ready": "waiting.ready", "procedure_name": "waiting.procedure.name",
                                          "hospital_name": "slot.cancellation.appointment.hospital.name",
                                          "start": "slot.cancellation.appointment.start", "end": "slot.cancellation.appointment.end"})
    staff_scope = "slot__cancellation__appointment__hospital_id"
    patient_scope = "waiting__patient__user_id"
    readable = STAFF
    exact_filters = ("status",)

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.role == m.Role.PATIENT:
            return qs.filter(Q(status="offered", expires_at__gt=timezone.now(), slot__open=True, slot__cancellation__appointment__start__gt=timezone.now())
                             | Q(status__in=["accepted", "declined"]))
        return qs.order_by("-waiting__priority", "waiting__created_at", "pk")

    @action(detail=True, methods=["post"])
    def decision(self, request, pk=None):
        action_name = serializers.ChoiceField(choices=["offer", "reject", "accept", "decline"]).run_validation(request.data.get("operation"))
        try:
            obj = flow.replacement(self.get_object(), request.user, action_name)
        except IntegrityError as exc:
            raise ValidationError({"detail": "Another action already modified this offer."}) from exc
        return Response(self.get_serializer(obj).data)


def triage_doctor(hospital):
    from django.conf import settings
    if not settings.DEMO:
        return None
    doctors = list(m.User.objects.filter(hospital=hospital, role=m.Role.DOCTOR,
                                         is_active=True, doctor__available=True).order_by("pk")[:2])
    return doctors[0] if len(doctors) == 1 else None


class Referrals(Scoped):
    search_fields = ("source__name", "destination__name", "waiting__procedure__name")
    exact_filters = ("status",)
    queryset = m.Referral.objects.select_related("source", "destination", "waiting__procedure")
    serializer_class = serializer(m.Referral, ["id", "waiting", "source", "source_name", "destination", "destination_name",
                                               "status", "created_at", "procedure_name"], ["source", "status"], {
        "source_name": "source.name", "destination_name": "destination.name", "procedure_name": "waiting.procedure.name",
    })
    staff_scope = "source_id"
    patient_scope = "waiting__patient__user_id"
    readable = STAFF
    writers = (m.Role.DOCTOR, m.Role.COORDINATOR)

    def get_queryset(self):
        user = self.request.user
        if user.is_authenticated and user.role in STAFF and user.hospital_id:
            qs = self.queryset.filter(Q(source_id=user.hospital_id) | Q(destination_id=user.hospital_id))
            if user.role == m.Role.DOCTOR:
                qs = qs.filter(Q(waiting__patient__assigned_doctor__user=user) | Q(clinician=user))
            status = self.request.query_params.get("status")
            return qs.filter(status=status) if status else qs
        return super().get_queryset()

    def perform_create(self, form):
        with transaction.atomic():
            super().perform_create(form)
            flow.notify(form.instance.waiting.patient.user, "referral_submitted")
            flow.notify(form.instance.clinician, "referral")

    def prepare(self, data, instance):
        wait = m.Waiting.objects.select_for_update().get(pk=data["waiting"].pk)
        user = self.request.user
        if user.role == m.Role.DOCTOR and not clinical_wait(user, wait):
            raise PermissionDenied()
        flow.require(wait.hospital_id == user.hospital_id and wait.status in (m.Status.WAITING, m.Status.REFERRED),
                     "Select an approved waiting-list record at your hospital.")
        flow.require(data["destination"].pk != wait.hospital_id and
                     any(item["id"] == data["destination"].pk for item in flow.match(wait)), "Select an eligible receiving hospital.")
        return {"source_id": wait.hospital_id, "requester": user,
                "clinician": triage_doctor(data["destination"])}

    def update(self, request, *args, **kwargs):
        raise PermissionDenied("Use referral review.")

    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        approve = serializers.BooleanField().run_validation(request.data.get("approve"))
        obj = flow.referral_review(self.get_object(), request.user, approve)
        return Response(self.get_serializer(obj).data)


class Campaigns(Scoped):
    queryset = m.Campaign.objects.prefetch_related("hospitals")
    serializer_class = serializer(m.Campaign, ["id", "name", "hospitals", "specialty", "starts", "ends", "capacity"])
    staff_scope = "hospitals__id"
    writers = (m.Role.MINISTRY, m.Role.ADMIN)
    search_fields = ("name",)

    def prepare(self, data, instance):
        if instance:
            instance = m.Campaign.objects.select_for_update().get(pk=instance.pk)
        hospitals = data.get("hospitals", list(instance.hospitals.all()) if instance else [])
        actor = self.request.user
        flow.require(bool(hospitals), "Select a participating hospital.")
        if actor.role == m.Role.ADMIN and (any(h.pk != actor.hospital_id for h in hospitals) or
                instance and instance.hospitals.exclude(pk=actor.hospital_id).exists()):
            raise PermissionDenied("Hospital administrators can manage campaigns for their own hospital.")
        starts = data.get("starts", instance.starts if instance else None)
        ends = data.get("ends", instance.ends if instance else None)
        capacity = data.get("capacity", instance.capacity if instance else 0)
        flow.require(starts <= ends and capacity > 0, "Check the campaign dates and capacity.")
        if instance:
            bookings = m.Appointment.objects.filter(campaign=instance).exclude(status=m.Status.CANCELLED)
            flow.require(bookings.count() <= capacity and not bookings.exclude(hospital__in=hospitals).exists() and
                         not bookings.exclude(start__date__gte=starts, end__date__lte=ends).exists() and
                         not bookings.exclude(waiting__procedure__specialty=data.get("specialty", instance.specialty)).exists(),
                         "Existing campaign bookings fall outside the proposed changes.")
        return {}

    @action(detail=True, methods=["get"])
    def performance(self, request, pk=None):
        from django.db.models import Count
        campaign = self.get_object()
        return Response(list(m.Appointment.objects.filter(campaign=campaign).values("status").annotate(total=Count("id"))))


MESSAGES = {
    "en": "You have a new SurgiConnect update. Sign in to the portal to view it.",
    "rw": "Hari amakuru mashya muri SurgiConnect. Injira muri konti yawe kugira ngo uyarebe.",
    "fr": "Vous avez une nouvelle mise à jour sur SurgiConnect. Connectez-vous à votre compte pour la consulter.",
}


class NotificationSerializer(serializers.ModelSerializer):
    message = serializers.SerializerMethodField()

    class Meta:
        model = m.Notification
        fields = ["id", "event", "message", "read", "created_at"]

    def get_message(self, obj) -> str:
        return MESSAGES[obj.recipient.language]


class Notifications(Scoped):
    search_fields = ("event",)
    queryset = m.Notification.objects.select_related("recipient")
    serializer_class = NotificationSerializer

    def get_queryset(self):
        actor = self.request.user
        qs = self.queryset.filter(recipient=actor) if actor.is_authenticated else self.queryset.none()
        if "read" in self.request.query_params:
            qs = qs.filter(read=serializers.BooleanField().run_validation(self.request.query_params["read"]))
        return qs

    @action(detail=True, methods=["post"])
    def mark_unread(self, request, pk=None):
        item = self.get_object()
        item.read = False
        item.save(update_fields=["read", "updated_at"])
        return Response(self.get_serializer(item).data)

    @action(detail=True, methods=["post"])
    def mark_read(self, request, pk=None):
        item = self.get_object()
        item.read = True
        item.save(update_fields=["read", "updated_at"])
        return Response(self.get_serializer(item).data)


class AuditLog(Scoped):
    queryset = m.Audit.objects.all()
    serializer_class = serializer(m.Audit, ["id", "actor", "event", "target", "created_at"])
    readable = (m.Role.MINISTRY,)
    search_fields = ("event", "target")
