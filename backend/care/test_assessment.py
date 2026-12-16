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
        hospital = Hospital.objects.create(name="Example hospital", code="TEST")
        hospital.specialties.add(specialty)
        self.assertEqual(self.api.delete(f"/api/v1/specialties/{specialty.pk}/").status_code, 400)
        procedure = Procedure.objects.create(name="Test procedure", specialty=specialty)
        item = Equipment.objects.create(name="Test device")
        procedure.equipment.add(item)
        self.assertEqual(self.api.delete(f"/api/v1/equipment/{item.pk}/").status_code, 400)
        self.assertTrue(procedure.equipment.filter(pk=item.pk).exists())
        self.assertTrue(hospital.specialties.filter(pk=specialty.pk).exists())
        self.assertFalse(Audit.objects.filter(event="deleted").exists())
