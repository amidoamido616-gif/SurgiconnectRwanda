from datetime import timedelta

from django.test import TestCase, override_settings
from django.utils import timezone

from .models import FacilityRelease, Hospital, Specialty, NationalRelease


@override_settings(DEMO=False)
class PublicationTests(TestCase):
    def setUp(self):
        self.hospital = Hospital.objects.create(name="Test", province="Kigali", district="Gasabo", public=True)
        self.service = Specialty.objects.create(name="General Surgery", public=True)
        self.hospital.specialties.add(self.service)
        now = timezone.now()
        self.release = FacilityRelease.objects.create(
            hospital=self.hospital, approval_reference="test", latitude=-1.94, longitude=30.06,
            category="Test", availability="Test", published_at=now, expires_at=now + timedelta(days=1))

    def directory(self):
        response = self.client.get("/api/public/", secure=True)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_approval_required(self):
        self.assertEqual(self.directory()["hospitals"], [])
        self.release.verified_services.add(self.service)
        self.assertEqual(self.directory()["hospitals"][0]["services"], ["General Surgery"])
        self.release.expires_at = timezone.now()
        self.release.save()
        self.assertEqual(self.directory()["hospitals"], [])

    def test_changes_invalidate_publication(self):
        self.release.verified_services.add(self.service)
        self.hospital.name = "Changed"
        self.hospital.save()
        self.assertEqual(self.directory()["hospitals"], [])

    def test_statistics(self):
        entry = NationalRelease.objects.create(approval_reference="test", completed=0)
        self.assertEqual(self.directory()["counts"], {})
        entry.published_at = timezone.now()
        entry.save()
        self.assertEqual(self.directory()["counts"]["completed"], 0)
        self.assertIsNone(self.directory()["counts"]["patients"])

    @override_settings(DEMO=True)
    def test_training_data_hidden(self):
        self.release.verified_services.add(self.service)
        self.assertEqual(self.directory(), {"demo": True, "hospitals": [], "counts": {}})


    def test_reviewed_import(self):
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from django.core.management import call_command
        from django.core.management.base import CommandError
        with TemporaryDirectory() as folder:
            file = Path(folder) / "review.json"
            facility = dict(id=self.hospital.pk, name=self.hospital.name, province="Kigali",
                            district="Gasabo", category="Test", availability="Test", lat=-1.94,
                            lng=30.06, services=[self.service.name], expires_at=self.release.expires_at.isoformat())
            payload = dict(approval_reference="test", facilities=[facility], counts={"patients": 0})
            file.write_text(json.dumps(payload))
            call_command("public_release", str(file))
            self.assertFalse(self.directory()["hospitals"])
            call_command("public_release", str(file), publish=True)
            self.assertEqual(len(self.directory()["hospitals"]), 1)
            payload.update(withdraw=[self.hospital.pk], facilities=[], counts={"patients": -1})
            file.write_text(json.dumps(payload))
            with self.assertRaises(CommandError):
                call_command("public_release", str(file), publish=True)
            self.assertEqual(len(self.directory()["hospitals"]), 1)

from django.core.management import call_command
from rest_framework.test import APIClient
from rest_framework.exceptions import ValidationError
from . import models as m, workflows as flow


class CoordinationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo")
        cls.patient = m.User.objects.get(username="demo-patient")
        cls.doctor = m.User.objects.get(username="demo-doctor")
        cls.center = m.User.objects.get(username="demo-center")
        cls.target = m.Doctor.objects.exclude(user=cls.doctor).first().user
        cls.offer = m.Replacement.objects.get(waiting__patient__user=cls.patient)

    def setUp(self):
        self.api = APIClient()

    def test_expiry_preserves_priority(self):
        item = flow.replacement(self.offer, self.doctor, "offer")
        initial = (item.waiting.created_at,item.waiting.priority,item.waiting.status)
        m.Replacement.objects.filter(pk=item.pk).update(expires_at=timezone.now())
        with self.assertRaises(ValidationError):
            flow.replacement(item, self.patient, "accept")
        flow.expire_offers()
        item.refresh_from_db()
        self.assertEqual(item.status, "expired")
        self.assertEqual(initial,(item.waiting.created_at,item.waiting.priority,item.waiting.status))
        self.assertTrue(item.slot.open)

    def test_accept_once(self):
        item = flow.replacement(self.offer,self.doctor,"offer")
        flow.replacement(item,self.patient,"accept")
        with self.assertRaises(ValidationError):
            flow.replacement(item,self.patient,"accept")
        self.assertEqual(m.Appointment.objects.filter(waiting=item.waiting,status="confirmed").count(),1)

    def test_decline(self):
        item = flow.replacement(self.offer,self.doctor,"offer")
        flow.replacement(item,self.patient,"decline")
        item.refresh_from_db()
        self.assertEqual(item.waiting.status,"waiting")
        self.assertTrue(item.slot.open)

    def test_referrer_scope(self):
        self.api.force_authenticate(self.center)
        data = {"patient_reference":"LOCAL-TEST","destination":self.target.hospital_id,"assessment":"Training"}
        route="/api/v1/assessments/"
        r=self.api.post(route,data)
        self.assertEqual(r.status_code,201,r.data)
        self.assertEqual(self.api.post(route,data).status_code,400)
        path=route+str(r.data["id"])+"/review/"
        review={"status":"accepted","response":"Training"}
        self.assertEqual(self.api.post(path,review).status_code,403)
        self.api.force_authenticate(self.doctor)
        self.assertEqual(self.api.post(path,review).status_code,404)
        self.api.force_authenticate(self.target)
        self.assertEqual(self.api.post(path,review).status_code,200)
        self.assertEqual(self.api.post(path,review).status_code,400)
        self.api.force_authenticate(self.patient)
        self.assertEqual(self.api.get(route).data["count"],0)

    def test_support_private(self):
        path="/api/v1/support/"
        self.assertEqual(self.api.get(path).status_code,401)
        r=self.api.post(path,{"message":"Training","topic":"feedback"})
        self.assertEqual(r.status_code,201,r.data)
        self.assertEqual(list(r.data),["reference"])
        self.api.force_authenticate(self.patient)
        self.assertEqual(self.api.get(path).data["count"],0)


    def test_role_boundaries(self):
        self.api.force_authenticate(self.center)
        self.assertEqual(self.api.get("/api/v1/reports/").status_code,403)
        self.assertEqual(self.api.get("/api/v1/patients/").data["count"],0)
        self.api.force_authenticate(self.doctor)
        foreign = m.Patient.objects.filter(hospital=self.target.hospital).first()
        self.assertEqual(self.api.get(f"/api/v1/patients/{foreign.pk}/").status_code,404)
        self.api.force_authenticate(m.User.objects.get(role="ministry"))
        self.assertEqual(self.api.get("/api/v1/patients/").data["count"],0)
        self.assertNotIn("patient_name",self.api.get("/api/v1/waiting/").data["results"][0])
        report=self.api.get("/api/v1/reports/?district=Gasabo")
        self.assertEqual(report.status_code,200)
        self.assertEqual(report.data["metrics"]["Districts represented"],1)
        self.assertNotIn("Cancellation reasons",report.data["charts"])

    def test_slot_hold_and_resource_recheck(self):
        self.api.force_authenticate(self.doctor)
        self.assertEqual(self.api.get("/api/v1/slots/").data["count"],1)
        item=flow.replacement(self.offer,self.doctor,"offer")
        self.assertEqual(self.api.get("/api/v1/slots/").data["count"],0)
        m.Room.objects.filter(hospital=self.doctor.hospital).update(available=False)
        with self.assertRaises(ValidationError):
            flow.replacement(item,self.patient,"accept")
        self.assertFalse(m.Appointment.objects.filter(waiting=item.waiting).exists())

    def test_registry_idempotence(self):
        from pathlib import Path
        path=str(Path(__file__).resolve().parents[1]/"registry"/"ministry.csv")
        for _ in range(2):
            call_command("import_registry",path,source="https://www.moh.gov.rw/affiliates-teaching-hospitals/hospitals")
        self.assertTrue(m.RegistryEntry.objects.exists())
        self.assertFalse(m.RegistryEntry.objects.exclude(status="pending").exists())
        self.assertFalse(m.RegistryEntry.objects.filter(hospital__isnull=False).exists())


    def test_system_health_permissions(self):
        self.api.force_authenticate(self.patient)
        self.assertEqual(self.api.get("/api/v1/system-health/").status_code,403)
        self.api.force_authenticate(m.User.objects.get(role="ministry"))
        result=self.api.get("/api/v1/system-health/")
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.data["indicators"]["Database connection"],"Available")
