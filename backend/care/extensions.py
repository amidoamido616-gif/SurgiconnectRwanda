from django.db import IntegrityError, transaction, connection
from django.conf import settings
from drf_spectacular.utils import extend_schema, inline_serializer
from django.utils import timezone
from rest_framework import filters, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from . import models as m, workflows as flow
from .api import serializer, triage_doctor


class StatusFilter:
    def filter_queryset(self, queryset):
        status = self.request.query_params.get("status")
        if status and self.action == "list":
            queryset = queryset.filter(status=status)
        return super().filter_queryset(queryset)


class Registry(StatusFilter, viewsets.ReadOnlyModelViewSet):
    @action(detail=True,methods=["get"])
    def application(self, request, pk=None):
        from .security import unseal
        import json
        item=self.get_object()
        flow.audit(request.user,"facility_application_read",item)
        return Response(json.loads(unseal(item.application)) if item.application else {"source":item.source})

    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    ordering_fields = ["id"]
    search_fields = ["name","district","sector","code"]
    serializer_class = serializer(m.RegistryEntry, ["id","name","category","province","district","sector","cell","status","source","code","hospital","reviewed_at"])
    def get_queryset(self):
        if getattr(self.request.user,"role",None) != m.Role.MINISTRY:
            return m.RegistryEntry.objects.none()
        return m.RegistryEntry.objects.order_by("status","name")

    @action(detail=True,methods=["post"])
    @transaction.atomic
    def verify(self,request,pk=None):
        row = self.get_queryset().select_for_update().get(pk=self.get_object().pk)
        flow.require(row.status=="pending","Already reviewed.")
        decision = serializers.ChoiceField(choices=["approve","reject"]).run_validation(request.data.get("decision"))
        if decision=="approve":
            code = serializers.RegexField(r"^[A-Za-z0-9-]+$",max_length=80).run_validation(request.data.get("code")).upper()
            try:
                hospital, _ = m.Hospital.objects.get_or_create(name=row.name,defaults={"province":row.province,"district":row.district,"active":False})
                flow.require((hospital.province,hospital.district)==(row.province,row.district),"Resolve location mismatch.")
                row.code, row.hospital = code,hospital
                row.status="approved"
                row.save()
            except IntegrityError as exc:
                raise ValidationError("Facility code or hospital already linked.") from exc
        else:
            row.status="rejected"
        row.reviewed_at=timezone.now()
        row.reviewer=request.user
        row.save()
        flow.audit(request.user,"facility_"+decision,row)
        return Response(self.get_serializer(row).data)


class Assessment(StatusFilter, viewsets.ReadOnlyModelViewSet):
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    ordering_fields = ["id"]
    search_fields = ["patient_reference","destination__name","source__name"]
    serializer_class = serializer(m.AssessmentReferral,
        ["id","reference","source_name","destination","destination_name","patient_reference","assessment","response","status","updated_at"],
        labels={"source_name":"source.name","destination_name":"destination.name"})

    def get_queryset(self):
        user=self.request.user
        qs=m.AssessmentReferral.objects.select_related("source","destination").order_by("-updated_at")
        if not getattr(user,"hospital_id",None):
            return qs.none()
        if user.role in (m.Role.CENTER,m.Role.OFFICER):
            return qs.filter(source_id=user.hospital_id)
        if user.role==m.Role.DOCTOR:
            return qs.filter(destination_id=user.hospital_id, clinician=user)
        return qs.none()

    @transaction.atomic
    def create(self,request):
        user=request.user
        if user.role not in (m.Role.CENTER,m.Role.OFFICER) or not user.hospital_id or not user.hospital.active:
            raise PermissionDenied()
        target=serializers.PrimaryKeyRelatedField(queryset=m.Hospital.objects.filter(active=True).exclude(pk=user.hospital_id)).run_validation(request.data.get("destination"))
        ref=serializers.CharField(max_length=80).run_validation(request.data.get("patient_reference"))
        note=serializers.CharField(max_length=1600).run_validation(request.data.get("assessment"))
        try:
            item=m.AssessmentReferral.objects.create(source=user.hospital,requester=user,destination=target,
                patient_reference=ref,assessment=note,clinician=triage_doctor(target))
        except IntegrityError as exc:
            raise ValidationError("An assessment is pending for this reference.") from exc
        flow.audit(user,"assessment_requested",item)
        flow.notify(item.clinician,"referral")
        return Response(self.get_serializer(item).data,status=201)

    @action(detail=True,methods=["post"])
    @transaction.atomic
    def review(self,request,pk=None):
        item=self.get_queryset().select_for_update().get(pk=self.get_object().pk)
        flow.clinician(request.user,item.destination_id)
        flow.require(item.status=="pending","Assessment already reviewed.")
        item.status=serializers.ChoiceField(choices=["accepted","rejected"]).run_validation(request.data.get("status"))
        item.response=serializers.CharField(max_length=800).run_validation(request.data.get("response"))
        item.clinician=request.user
        item.save()
        flow.audit(request.user,"assessment_"+item.status,item)
        flow.notify(item.requester,"referral")
        return Response(self.get_serializer(item).data)


class Limit(AnonRateThrottle):
    rate="5/hour"


class Support(StatusFilter, viewsets.ReadOnlyModelViewSet):
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    ordering_fields = ["id"]
    search_fields = ["topic","reference"]
    class TicketSerializer(serializers.ModelSerializer):
        can_resolve = serializers.SerializerMethodField()

        class Meta:
            model = m.SupportTicket
            fields = ["id","reference","topic","message","email","status","created_at","can_resolve"]
            read_only_fields = ["status","reference"]

        def get_can_resolve(self, obj) -> bool:
            return obj.status == "new" and self.context["request"].user.has_perm("care.change_supportticket")

    serializer_class = TicketSerializer
    def get_permissions(self):
        return [AllowAny()] if self.action=="create" else super().get_permissions()

    def get_throttles(self):
        return [Limit()] if self.action=="create" else []

    def get_queryset(self):
        if getattr(self.request.user,"role",None)!=m.Role.MINISTRY or not self.request.user.has_perm("care.view_supportticket"):
            return m.SupportTicket.objects.none()
        return m.SupportTicket.objects.order_by("-created_at")

    def create(self,request):
        form=self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        return Response({"reference":form.save().reference},status=201)

    @action(detail=True,methods=["post"])
    @transaction.atomic
    def resolve(self,request,pk=None):
        if not request.user.has_perm("care.change_supportticket"):
            raise PermissionDenied()
        item=self.get_queryset().select_for_update().get(pk=self.get_object().pk)
        flow.require(item.status=="new", "This request has already been resolved.")
        item.status="resolved"
        item.save()
        flow.audit(request.user,"support_resolved",item)
        return Response({"status":item.status})

class SystemHealth(viewsets.ViewSet):
    @extend_schema(responses=inline_serializer(name="SystemHealth",fields={
        "checked_at":serializers.DateTimeField(),"indicators":serializers.DictField()}))
    def list(self,request):
        if request.user.role != m.Role.MINISTRY:
            raise PermissionDenied()
        now=timezone.now()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            database = cursor.fetchone()[0] == 1
        indicators = {
            "Database connection": "Available" if database else "Unavailable",
            "Environment": "Training" if settings.DEMO else "Restricted",
            "Pending facility reviews":m.RegistryEntry.objects.filter(status="pending").count(),
            "Expired publication records":m.FacilityRelease.objects.filter(expires_at__lte=now,published_at__isnull=False).count(),
            "Expired holds awaiting cleanup":m.Replacement.objects.filter(status="offered",expires_at__lte=now).count(),
            "Unresolved support tickets":m.SupportTicket.objects.filter(status="new").count(),
        }
        return Response({"checked_at":now,"indicators":indicators})
