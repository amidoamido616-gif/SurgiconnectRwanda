import re
from datetime import timedelta
from unittest.mock import patch

import pyotp
from django.core import mail
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .models import User, Role, Patient, Audit, RegistryEntry
from .security import unseal

BASE = "/api/v1/"
PASSWORD = "Demo-only-Never-use-784#"


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class AccountTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo")
        cls.admin = User.objects.get(role=Role.ADMIN)
        cls.ministry = User.objects.get(role=Role.MINISTRY)
        cls.supervisor = User.objects.get(role=Role.SUPER)
        cls.patient = User.objects.get(username="demo-patient")
        cls.doctor = User.objects.get(username="demo-doctor")

    def setUp(self):
        cache.clear()
        self.api = APIClient()
        self.data = dict(username="fictional", first_name="Sample", last_name="Person",
                         email="test@example.org", hospital=self.admin.hospital_id, role="patient")

    def post(self, path, body, status=200):
        response = self.api.post(BASE + path + "/", body, format="json")
        self.assertEqual(response.status_code, status, response.data)
        return response.data

    def start(self):
        result = self.post("auth/register", self.data)
        return dict(challenge=result["challenge"], code=re.search(r"code is (\d{6})", mail.outbox[-1].body)[1])

    def test_patient_session_and_revocation(self):
        payload = self.start()
        self.post("auth/verify", dict(payload, code="bad"), 400)
        self.post("auth/verify", dict(payload, password=PASSWORD))
        self.post("auth/verify", payload, 400)
        login = self.post("auth/login", dict(username="fictional", password=PASSWORD))
        self.assertEqual(login["user"]["full_name"], "Sample Person")
        self.api.credentials(HTTP_AUTHORIZATION="Bearer " + login["access"])
        self.assertEqual(self.api.get(BASE+"patients/").data["count"], 0)
        self.assertEqual(self.api.get(BASE+"identity/").status_code, 403)
        self.post("auth/logout", {"refresh":login["refresh"]}, 204)
        self.assertEqual(self.api.get(BASE+"auth/profile/").status_code, 401)
        self.api.credentials()
        self.post("auth/refresh", {"refresh":login["refresh"]}, 401)

    def test_otp_lock(self):
        body = self.start()
        for _ in range(5):
            self.post("auth/verify", dict(body, code="wrong"), 400)
        self.post("auth/verify", dict(body, password=PASSWORD), 400)
        self.assertFalse(User.objects.get(username="fictional").is_active)

    def test_doctor_dual_review_and_mfa(self):
        self.data.update(role="doctor", license_number="TEST-1")
        body = self.start()
        self.assertEqual(self.post("auth/verify", body)["state"], "pending")
        user = User.objects.get(username="fictional")
        self.api.force_authenticate(self.admin)
        decision = dict(operation="license", id=user.pk, reference="TEST", until=str(timezone.localdate()+timedelta(days=5)))
        self.post("identity", decision, 403)
        self.post("identity", dict(decision, operation="affiliation"))
        self.assertEqual(len(mail.outbox), 1)
        self.api.force_authenticate(self.ministry)
        self.post("identity", decision)
        self.api.force_authenticate(None)
        token = mail.outbox[-1].body.split("#reset/activation/")[1].split()[0]
        payload = dict(purpose="activation", token=token)
        secret = self.post("auth/reset/complete", dict(payload, enroll=True))["secret"]
        self.post("auth/reset/complete", dict(payload, password=PASSWORD, otp=pyotp.TOTP(secret).now()))
        user.refresh_from_db()
        self.assertNotEqual(secret, user.totp_secret)
        self.assertEqual(secret, unseal(user.totp_secret))
        login = dict(username=user.username, password=PASSWORD)
        self.post("auth/login", login, 401)
        with patch("care.auth_api.time.time", return_value=(user.totp_last_step+1)*30):
            login["otp"] = pyotp.TOTP(secret).at((user.totp_last_step+1)*30)
            self.post("auth/login", login)
            self.post("auth/login", login, 401)
        self.assertTrue(Audit.objects.filter(actor=user,event="login").exists())

    def test_scoped_staff_and_invites(self):
        self.post("auth/register", dict(self.data, role="super_admin"), 400)
        self.api.force_authenticate(self.admin)
        self.post("accounts", self.data, 405)
        self.post("identity", dict(self.data,operation="invite",role="ministry"),400)
        self.post("identity", dict(self.data,operation="invite",role="referral_officer",hospital=9999),201)
        self.assertEqual(User.objects.get(username="fictional").hospital_id,self.admin.hospital_id)
        other = User.objects.get(username="demo-surgeon-1")
        self.post("identity",dict(operation="suspend",id=other.pk),403)
        self.assertEqual(self.api.get(BASE+"identity/?view=audit").status_code,403)
        self.api.force_authenticate(self.supervisor)
        result = self.api.get(BASE+"identity/?search=fictional")
        self.assertEqual(result.data["count"],1)
        self.assertEqual(result.data["summary"]["invited"],1)
        self.assertTrue(self.api.get(BASE+"identity/?view=audit").data["count"])

    def test_doctor_requires_patient_assignment(self):
        self.api.force_authenticate(self.doctor)
        record = Patient.objects.get(user=self.patient)
        route = BASE + f"patients/{record.pk}/"
        self.assertEqual(self.api.get(route).status_code,200)
        record.assigned_doctor = None
        record.save()
        self.assertEqual(self.api.get(route).status_code,404)
        self.assertFalse(any(row["patient"] == record.pk for row in self.api.get(BASE+"waiting/").data["results"]))
        self.api.force_authenticate(self.patient)
        self.assertEqual(self.api.get(BASE+"patients/").data["count"],1)

    def test_hospital_review(self):
        self.post("auth/register",dict(role="facility", name="Training Hospital", category="Test",province="Kigali",
                   district="Gasabo",sector="Example",cell="Test",source="https://example.org"),201)
        entry=RegistryEntry.objects.get(name="Training Hospital")
        self.assertIsNone(entry.hospital_id)
        self.api.force_authenticate(self.ministry)
        self.post(f"registry/{entry.pk}/verify",dict(decision="approve",code="TEST1"))
        entry.refresh_from_db()
        self.assertEqual(entry.status,"approved")
        self.assertFalse(entry.hospital.active)

    def test_suspension_revokes_both_tokens(self):
        session = self.post("auth/demo", {"role":"patient"})
        self.api.force_authenticate(self.supervisor)
        self.post("identity",dict(operation="suspend",id=self.patient.pk))
        self.post("identity",dict(operation="restore",id=self.patient.pk))
        self.api.force_authenticate(None)
        self.post("auth/refresh",dict(refresh=session["refresh"]),401)
        self.api.credentials(HTTP_AUTHORIZATION="Bearer "+session["access"])
        self.assertEqual(self.api.get(BASE+"auth/profile/").status_code,401)

    def test_assisted_registration_and_recovery(self):
        self.api.force_authenticate(self.admin)
        self.data["hospital"] = 99999
        proof = self.start()
        self.api.force_authenticate(None)
        self.post("auth/verify", dict(proof, password=PASSWORD))
        user = User.objects.get(username="fictional")
        self.assertEqual(user.hospital_id, self.admin.hospital_id)
        session = self.post("auth/login", dict(username=user.username,password=PASSWORD))
        self.post("auth/reset", dict(username=user.username))
        token = mail.outbox[-1].body.split("#reset/password/")[1].split()[0]
        payload = dict(token=token,purpose="password",password=PASSWORD+"new")
        self.post("auth/reset/complete", payload)
        self.post("auth/reset/complete", payload,400)
        self.api.credentials(HTTP_AUTHORIZATION="Bearer "+session["access"])
        self.assertEqual(self.api.get(BASE+"auth/profile/").status_code,401)

    def test_officer_can_refer_but_cannot_review(self):
        self.api.force_authenticate(User.objects.get(role=Role.OFFICER))
        other = User.objects.get(username="demo-surgeon-1")
        entry = self.post("assessments",dict(destination=other.hospital_id,patient_reference="example",assessment="Synthetic"),201)
        self.post(f"assessments/{entry['id']}/review",dict(status="accepted",response="OK"),403)
        self.assertEqual(self.api.get(BASE+"patients/").data["count"],0)

    def test_signed_in_session_rotation(self):
        session = self.post("auth/demo",dict(role="super_admin"))
        result = self.post("auth/refresh",dict(refresh=session["refresh"]))
        self.post("auth/refresh",dict(refresh=session["refresh"]),401)
        self.api.credentials(HTTP_AUTHORIZATION="Bearer "+result["access"])
        self.assertEqual(self.api.get(BASE+"identity/").status_code,200)
        self.assertEqual(self.api.get(BASE+"patients/").data["count"],0)

    def test_doctor_expiry_and_assignment(self):
        self.api.force_authenticate(self.admin)
        person = Patient.objects.get(user=self.patient)
        self.post("identity",dict(operation="patient",record=person.pk,username=self.doctor.username))
        self.doctor.state="active"
        self.doctor.license_reference="TEST"
        self.doctor.affiliation_reference="TEST"
        self.doctor.license_until=timezone.localdate()-timedelta(days=1)
        self.doctor.save()
        self.api.force_authenticate(None)
        self.post("auth/demo",dict(role="doctor"),401)

    def test_suspended_demo_dashboard_requires_restore(self):
        self.api.force_authenticate(self.supervisor)
        self.post("identity", dict(operation="suspend", id=self.patient.pk))
        self.api.force_authenticate(None)
        error = self.post("auth/demo", dict(role="patient"), 401)
        self.assertIn("suspended", str(error["detail"]))
        self.api.force_authenticate(self.supervisor)
        self.post("identity", dict(operation="restore", id=self.patient.pk))
        self.api.force_authenticate(None)
        self.post("auth/demo", dict(role="patient"))

    def test_invitation_may_not_enable_suspended_account(self):
        self.api.force_authenticate(self.supervisor)
        self.post("identity",dict(operation="suspend",id=self.admin.pk))
        self.post("identity",dict(operation="resend",id=self.admin.pk),400)
        self.post("identity",dict(operation="role",role="center",id=self.admin.pk),400)
        self.api.force_authenticate(self.ministry)
        self.post("identity",dict(operation="restore",id=self.admin.pk),403)
