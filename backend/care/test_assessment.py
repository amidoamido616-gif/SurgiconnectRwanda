from unittest.mock import patch
from django.db import OperationalError
from django.test import TestCase
from rest_framework.test import APIClient
from .models import User, Role, Equipment, Audit, Specialty, Procedure, Hospital


class AssessmentTests(TestCase):
    def setUp(self):
        self.api = APIClient()

    def test_readiness_uses_database(self):
        with self.assertNumQueries(1):
            self.assertEqual(self.api.get("/api/v1/health/").status_code, 200)
        with patch("care.contracts.Hospital.objects.exists", side_effect=OperationalError("private")):
            response = self.api.get("/api/v1/health/")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private", response.content)

    def test_schema_matches_contract(self):
        root = "/api/v1/"
        response = self.api.get(root+"openapi.json")
        self.assertEqual(response.status_code, 200)
        paths = response.data["paths"]
        self.assertIn(root+"care/", paths)
        self.assertEqual(set(paths[root+"audit/"]), {"get"})
        self.assertNotIn("delete", paths[root+"patients/{id}/"])
        self.assertEqual(paths[root+"auth/login/"]["post"]["security"], [])
        self.assertEqual(paths[root+"equipment/"]["post"]["security"], [{"bearerAuth":[]}])
        self.assertContains(self.api.get(root+"docs/"), "swagger-ui-bundle.js")
        self.assertEqual(self.api.get(root+"docs/swagger-ui.css").status_code, 200)

    def test_catalogue_lifecycle(self):
        root = "/api/v1/equipment/"
        user=User.objects.create_user(username="catalogue-reviewer",role=Role.MINISTRY)
        self.api.force_authenticate(user)
        payload = {"name":"Synthetic monitor"}
        result = self.api.post(root,payload)
        self.assertEqual(result.status_code,201)
        route = root+str(result.data["id"])+"/"
        self.assertEqual(self.api.post(root,payload).status_code,400)
        self.assertEqual(self.api.get(route).data["name"],payload["name"])
        self.assertEqual(self.api.put(route,{}).status_code,400)
        self.assertEqual(self.api.put(route,{"name":"Replaced"}).status_code,200)
        self.assertEqual(self.api.patch(route,{"name":"Changed"}).status_code,200)
        self.assertEqual(Equipment.objects.get().name,"Changed")
        self.assertEqual(self.api.delete(route).status_code,204)
        self.assertEqual(self.api.get(route).status_code,404)
        self.assertEqual(Audit.objects.filter(actor=user,event="deleted").count(),1)

    def test_linked_catalogue_records_are_preserved(self):
        user = User.objects.create_user(username="reviewer", role=Role.MINISTRY)
        self.api.force_authenticate(user)
        specialty = Specialty.objects.create(name="Example")
        hospital = Hospital.objects.create(name="Example hospital", province="Kigali", district="Gasabo")
        hospital.specialties.add(specialty)
        self.assertEqual(self.api.delete(f"/api/v1/specialties/{specialty.pk}/").status_code, 400)
        procedure = Procedure.objects.create(name="Test procedure", specialty=specialty)
        item = Equipment.objects.create(name="Test device")
        procedure.equipment.add(item)
        self.assertEqual(self.api.delete(f"/api/v1/equipment/{item.pk}/").status_code, 400)
        self.assertTrue(procedure.equipment.filter(pk=item.pk).exists())
        self.assertTrue(hospital.specialties.filter(pk=specialty.pk).exists())
        self.assertFalse(Audit.objects.filter(event="deleted").exists())

    def test_six_crud_modules_and_permissions(self):
        hospital = Hospital.objects.create(name="Training A", province="Kigali", district="Gasabo")
        other = Hospital.objects.create(name="Training B", province="Kigali", district="Gasabo")
        specialty = Specialty.objects.create(name="Training specialty")
        ministry = User.objects.create_user(username="national", role=Role.MINISTRY)
        admin = User.objects.create_user(username="local", role=Role.ADMIN, hospital=hospital)
        outside = User.objects.create_user(username="external", role=Role.ADMIN, hospital=other)
        patient = User.objects.create_user(username="viewer", role=Role.PATIENT)
        for module, owner, data in [
            ("specialties", ministry, {"name":"Synthetic service"}),
            ("procedures", ministry, {"name":"Synthetic procedure","specialty":specialty.pk}),
            ("equipment", ministry, {"name":"Synthetic item"}),
            ("rooms", admin, {"hospital":hospital.pk,"name":"Room A"}),
            ("departments", admin, {"hospital":hospital.pk,"name":"Ward A"}),
            ("resources", admin, {"hospital":hospital.pk,"kind":"beds","quantity":2}),
        ]:
            with self.subTest(module=module):
                base = f"/api/v1/{module}/"
                self.api.force_authenticate(patient)
                self.assertEqual(self.api.post(base, data).status_code, 403)
                self.api.force_authenticate(owner)
                created = self.api.post(base, data)
                self.assertEqual(created.status_code, 201, created.data)
                path = base + str(created.data["id"]) + "/"
                self.assertEqual(self.api.get(path).status_code, 200)
                change = {"quantity":3} if module == "resources" else {"name":"Updated"}
                self.assertEqual(self.api.put(path, data).status_code, 200)
                self.assertEqual(self.api.patch(path, change).status_code, 200)
                self.assertEqual(self.api.get(path).data.get(next(iter(change))), next(iter(change.values())))
                self.api.force_authenticate(outside)
                if owner == admin:
                    self.assertEqual(self.api.get(path).status_code, 404)
                self.assertIn(self.api.delete(path).status_code, (403,404))
                self.api.force_authenticate(owner)
                self.assertEqual(self.api.delete(path).status_code, 204)
                self.assertEqual(self.api.get(path).status_code, 404)

    def test_scoped_support_permissions(self):
        from .models import SupportTicket
        manager = User.objects.create_user(username="support-manager", role=Role.SUPER)
        staff = User.objects.create_user(username="support-staff", role=Role.MINISTRY)
        ticket = SupportTicket.objects.create(topic="feedback", message="Example")
        path = f"/api/v1/support/{ticket.pk}/"
        body = {"operation":"support_access", "id":staff.pk, "support_access":"resolve"}
        self.api.force_authenticate(staff)
        self.assertEqual(self.api.post("/api/v1/identity/", body).status_code, 403)
        for level in ("view","resolve","none"):
            self.api.force_authenticate(manager)
            self.assertEqual(self.api.post("/api/v1/identity/", dict(body,support_access=level)).status_code,200)
            page = self.api.get("/api/v1/identity/?role=ministry")
            self.assertEqual(page.data["results"][0]["support_access"], level)
            self.api.force_authenticate(User.objects.get(pk=staff.pk))
            if level == "none":
                self.assertEqual(self.api.get(path).status_code,404)
            else:
                self.assertEqual(self.api.get(path).data["can_resolve"], level=="resolve")
                self.assertEqual(self.api.post(path+"resolve/").status_code,200 if level=="resolve" else 403)

    def test_database_unavailable_during_list(self):
        user = User.objects.create_user(username="availability", role=Role.MINISTRY)
        self.api.force_authenticate(user)
        with patch("care.api.Equipment.get_queryset", side_effect=OperationalError("private database message")):
            response = self.api.get("/api/v1/equipment/")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private database message", response.content)
