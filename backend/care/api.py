from django.core.exceptions import ValidationError as DjangoValidationError
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError, transaction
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
        for field in self.exact_filters:
            value = self.request.query_params.get(field)
            if value:
                try:
                    qs = qs.filter(**{field: value})
                except (DjangoValidationError, ValueError) as exc:
                    raise ValidationError({field: "Invalid filter."}) from exc
        return qs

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
        if getattr(self.request.user, "role", None) == m.Role.CENTER:
            return self.queryset.filter(active=True).exclude(pk=self.request.user.hospital_id)
        return super().get_queryset()

    queryset = m.Hospital.objects.all()
    serializer_class = serializer(m.Hospital, ["id", "name", "province", "district", "description", "public", "active", "specialties"])
    staff_scope = "id"
    writers = (m.Role.MINISTRY, m.Role.ADMIN)
    search_fields = ("name", "district", "province")
    exact_filters = ("province",)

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
    queryset = m.Department.objects.all()
    serializer_class = serializer(m.Department, ["id", "hospital", "name"])
    writers = (m.Role.ADMIN,)
    allow_delete = True


class Rooms(Scoped):
    queryset = m.Room.objects.all()
    serializer_class = serializer(m.Room, ["id", "hospital", "name", "available"])
    writers = (m.Role.ADMIN,)
    search_fields = ("name",)
    allow_delete = True


class Resources(Scoped):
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
    queryset = m.Doctor.objects.select_related("user", "specialty")
    serializer_class = serializer(m.Doctor, ["id", "user", "username", "specialty", "specialty_name", "available"],
                                  labels={"username": "user.username", "specialty_name": "specialty.name"})
    staff_scope = "user__hospital_id"
    writers = (m.Role.ADMIN,)
    search_fields = ("user__username", "specialty__name")

    def prepare(self, data, instance):
        user = data.get("user", instance.user if instance else None)
        flow.require(user and user.hospital_id == self.request.user.hospital_id and user.role == m.Role.DOCTOR,
                     "Select a surgeon account at your hospital.")
        flow.require(instance is None or user.pk == instance.user_id, "The linked surgeon account cannot be replaced.")
        return {}


class AccountSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    enable = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = m.User
        fields = ["id", "username", "first_name", "last_name", "email", "role", "hospital", "language", "is_active", "password", "enable"]
        read_only_fields = ["is_active"]
        extra_kwargs = {"email": {"required": True, "allow_blank": False}}

    def create(self, validated_data):
        enable = validated_data.pop("enable", False)
        password = validated_data.pop("password", None)
        user = m.User(**validated_data, is_active=enable)
        if enable:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save()
        return user

    def update(self, instance, validated_data):
        validated_data.pop("enable", None)
        validated_data.pop("password", None)
        return super().update(instance, validated_data)


class Accounts(Scoped):
    queryset = m.User.objects.all()
    serializer_class = AccountSerializer
    readable = writers = (m.Role.MINISTRY, m.Role.ADMIN)
    search_fields = ("username", "first_name", "last_name")

    def prepare(self, data, instance):
        super().prepare(data, instance)
        actor = self.request.user
        role = data.get("role", instance.role if instance else m.Role.PATIENT)
        hospital = data.get("hospital", instance.hospital if instance else None)
        flow.require(role not in (*STAFF, m.Role.CENTER) or hospital, "Hospital roles require a hospital.")
        if actor.role == m.Role.ADMIN and (role not in (m.Role.DOCTOR, m.Role.COORDINATOR, m.Role.PATIENT)
                or not hospital or hospital.pk != actor.hospital_id
                or instance and instance.role not in (m.Role.DOCTOR, m.Role.COORDINATOR, m.Role.PATIENT)):
            raise PermissionDenied()
        if instance and set(data) & {"password", "enable"}:
            raise ValidationError({"detail": "Use account activation or password reset."})
        if instance and (role != instance.role or hospital != instance.hospital) and (
            m.Doctor.objects.filter(user=instance).exists() or m.Patient.objects.filter(user=instance).exists()
        ):
            raise ValidationError({"detail": "Unlink the clinical profile before changing account scope."})
        if data.get("enable"):
            flow.require(role == m.Role.PATIENT and data.get("password"), "Staff accounts require activation and MFA enrollment.")
            try:
                validate_password(data["password"], m.User(username=data["username"], email=data["email"]))
            except DjangoValidationError as exc:
                raise ValidationError({"password": exc.messages}) from exc
        return {}

    @action(detail=True, methods=["post"])
    def activation(self, request, pk=None):
        self.check_writer()
        account = self.get_object()
        if request.user.role == m.Role.ADMIN and account.role not in (m.Role.DOCTOR, m.Role.COORDINATOR, m.Role.PATIENT):
            raise PermissionDenied()
        flow.require(not account.is_active, "This account is already active.")
        from .auth_api import send_account_link
        send_account_link(account, "activation")
        flow.audit(request.user, "activation_sent", account)
        return Response({"detail": "Activation requested."})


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
        account = data.get("user", instance.user if instance else None)
        permitted = self.request.user.hospital_id
        birth = data.get("date_of_birth")
        flow.require(not birth or birth <= timezone.localdate(), "Date of birth cannot be in the future.")
        flow.require(not doctor or doctor.user.hospital_id == permitted, "Assign a clinician at your hospital.")
        flow.require(not account or (account.role == m.Role.PATIENT and account.hospital_id == permitted),
                     "Select a linked patient account at your hospital.")
        if instance:
            flow.require(account == instance.user, "A linked patient account cannot be changed.")
        return {}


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


class Referrals(Scoped):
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
            return self.queryset.filter(Q(source_id=user.hospital_id) | Q(destination_id=user.hospital_id))
        qs = super().get_queryset()
        return qs.filter(status="approved") if user.is_authenticated and user.role == m.Role.PATIENT else qs

    def prepare(self, data, instance):
        wait = m.Waiting.objects.select_for_update().get(pk=data["waiting"].pk)
        user = self.request.user
        flow.require(wait.hospital_id == user.hospital_id and wait.status in (m.Status.WAITING, m.Status.REFERRED),
                     "Select an approved waiting-list record at your hospital.")
        flow.require(data["destination"].pk != wait.hospital_id and
                     any(item["id"] == data["destination"].pk for item in flow.match(wait)), "Select an eligible receiving hospital.")
        return {"source_id": wait.hospital_id, "requester": user}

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
    queryset = m.Notification.objects.select_related("recipient")
    serializer_class = NotificationSerializer

    def get_queryset(self):
        actor = self.request.user
        return self.queryset.filter(recipient=actor) if actor.is_authenticated else self.queryset.none()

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
