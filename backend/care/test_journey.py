from datetime import timedelta
from unittest.mock import patch
from django.core.cache import cache
from django.core.management import call_command
from django.core import mail
from django.test import TestCase,override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from . import models as m, workflows
from .enrollment import profile, geography


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class JourneyTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo")
        cls.admin=m.User.objects.get(role=m.Role.ADMIN)
        cls.patient=m.User.objects.get(username="demo-patient")
        cls.doctor=m.User.objects.get(username="demo-doctor")
        cls.other=m.User.objects.get(username="demo-surgeon-1")
        cls.wait=m.Waiting.objects.get(patient__user=cls.patient)

    def setUp(self):
        self.api=APIClient()
        cache.clear()

    def post(self,actor,operation,status=200,**body):
        self.api.force_authenticate(actor)
        response=self.api.post("/api/v1/care/",dict(operation=operation,waiting=self.wait.pk,**body),format="json")
        self.assertEqual(response.status_code,status,response.data)
        return response.data

    def read(self,user,query="",status=200):
        self.api.force_authenticate(user)
        response=self.api.get("/api/v1/care/"+query)
        self.assertEqual(response.status_code,status,response.data)
        return response.data

    def test_timeline(self):
        key=f"?waiting={self.wait.pk}"
        before=self.read(self.patient,key)
        self.assertEqual(len(before["stages"]),10)
        self.assertEqual(before["stages"][1]["status"],"upcoming")
        self.api.force_authenticate(self.doctor)
        res=self.api.post("/api/v1/care/",dict(operation="progress",stage="assessment",text="Private update",status="completed",waiting=self.wait.pk))
        self.assertEqual(res.status_code,200,res.data)
        self.assertNotIn("Private update",m.CareEvent.objects.get().content)
        self.assertEqual(self.read(self.patient,key)["stages"][1]["status"],"completed")
        self.read(self.other,key,403)
        self.read(self.admin,key,403)
        self.read(m.User.objects.get(role=m.Role.MINISTRY),key,403)
        self.post(self.patient,"progress",403,text="invalid")
        self.post(self.doctor,"document",400,image="not-an-image",text="invalid")
        self.assertTrue(m.Notification.objects.filter(recipient=self.patient,event="progress").exists())

    def test_delegation(self):
        other=m.User.objects.create_user("caregiver")
        self.post(self.patient,"grant",username=other.username,expires=str(timezone.localdate()+timedelta(days=1)))
        grant=m.ProxyGrant.objects.get()
        query=f"?proxy={grant.pk}"
        self.read(other,query,403)
        self.post(self.admin,"authorize",id=grant.pk,reference="Test")
        self.post(self.doctor,"message",text="not shared")
        self.post(self.doctor,"instruction",text="shared")
        result=self.read(other,query)
        self.assertEqual([r["text"] for r in result["cases"][0]["activity"]],["shared"])
        self.post(self.patient,"revoke",id=grant.pk)
        self.read(other,query,403)

    def test_identity_code(self):
        token=self.post(self.patient,"pass")["token"]
        self.post(self.other,"check",403,token=token)
        self.post(self.admin,"check",token=token)
        self.post(self.admin,"check",400,token=token)

    def test_notification_delivery(self):
        self.patient.contact_verified="email"
        self.patient.alerts={"email":True}
        self.patient.save()
        self.post(self.patient,"complaint",text="Synthetic content")
        self.post(self.admin,"response",text="Private reply",id=m.CareEvent.objects.get().pk)
        call_command("deliver_alerts")
        self.assertEqual(len(mail.outbox),1)
        self.assertNotIn("Private reply",mail.outbox[0].body)
        self.assertEqual(self.read(self.patient)["support"][0]["text"],"Private reply")
        self.assertTrue(m.Delivery.objects.get().sent)

    def test_referral_and_matching(self):
        target=self.other.hospital
        release=m.FacilityRelease.objects.create(hospital=target,approval_reference="test",latitude=-2,longitude=29,
            category="Sample",availability="Test",published_at=timezone.now(),expires_at=timezone.now()+timedelta(days=1))
        release.verified_services.add(self.wait.procedure.specialty)
        path=f"?matches=1&waiting={self.wait.pk}"
        self.assertEqual(len(self.read(self.patient,path)),1)
        m.Room.objects.filter(hospital=target).update(available=False)
        self.assertEqual(self.read(self.patient,path),[])
        m.Room.objects.filter(hospital=target).update(available=True)
        self.api.force_authenticate(self.doctor)
        response=self.api.post("/api/v1/referrals/",dict(waiting=self.wait.pk,destination=target.pk))
        self.assertEqual(response.status_code,201,response.data)
        self.assertEqual(len(self.read(self.patient)["agenda"]["referrals"]), 1)
        workflows.referral_review(m.Referral.objects.get(),self.other,True)
        self.assertEqual(self.read(self.patient)["agenda"]["referrals"], [])
        self.assertEqual(self.api.get("/api/v1/referrals/?status=pending").data["count"], 0)
        self.assertEqual(self.api.get("/api/v1/referrals/?status=approved").data["count"], 1)
        record=self.read(self.patient,f"?waiting={self.wait.pk}")
        self.assertEqual(record["stages"][4]["status"],"completed")
        self.assertEqual(record["hospital"],target.name)

    def signup_data(self):
        node=geography()
        data=dict(role="patient",intake="full",first_name="Example",last_name="Patient",username="example",
            phone="0781234567",birth="2001-01-01",gender="Other",identification="SAMPLE",id_type="Passport",
            channel="sms",insurance="Uninsured",emergency_name="Sample",emergency_phone="0781234567",
            relationship="Family",terms=True,privacy=True,hospital=self.admin.hospital_id)
        for key in ["province","district","sector","cell","village"]:
            value=next(iter(node))
            data[key]=value
            if key!="village":
                node=node[value]
        return data

    @patch("care.enrollment.sms")
    def test_training_signup(self, send):
        data = self.signup_data()
        path="/api/v1/auth/register/"
        quick = dict(data, username="local-training", training_signup=True, password="Synthetic#874-Only")
        with override_settings(DEMO=False):
            protected = self.api.post(path, dict(quick, username="protected"), format="json")
            self.assertIn("challenge", protected.data)
            self.assertFalse(m.User.objects.get(username="protected").is_active)
        send.reset_mock()
        result = self.api.post(path, quick, format="json")
        self.assertIn("patient_code", result.data)
        account = m.User.objects.get(username="local-training")
        self.assertTrue(account.is_active and account.check_password(quick["password"]))
        self.assertFalse(account.contact_verified)
        send.assert_not_called()
        login = self.api.post("/api/v1/auth/login/", {"username":account.username, "password":quick["password"], "workspace":"patient"})
        self.assertEqual(login.status_code, 200)
        resume = dict(role="patient", intake="resume_patient", username="protected", phone=quick["phone"], password=quick["password"])
        self.assertEqual(self.api.post(path, dict(resume, phone="0782222222"), format="json").status_code,400)
        with override_settings(DEMO=False):
            self.assertIn("challenge", self.api.post(path, resume, format="json").data)
        resumed = self.api.post(path, resume, format="json")
        self.assertIn("patient_code", resumed.data)
        send.assert_not_called()

    @patch("care.enrollment.sms")
    def test_sms_signup(self,send):
        data = self.signup_data()
        path="/api/v1/auth/register/"
        self.assertEqual(self.api.post(path,dict(data,village="invalid"),format="json").status_code,400)
        response=self.api.post(path,data,format="json")
        self.assertEqual(response.status_code,200,response.data)
        original = response.data["challenge"]
        repeat = self.api.post(path, data, format="json")
        self.assertEqual(repeat.data["challenge"], original)
        self.assertEqual(send.call_count, 1)
        for change in ({"phone": "0787654321"}, {"email": "other@example.org"}, {"channel": "email"}):
            self.assertEqual(self.api.post(path, dict(data, **change), format="json").status_code, 400)
        self.assertEqual(send.call_count, 1)
        m.User.objects.filter(username="example").update(otp_until=timezone.now()-timedelta(minutes=1))
        response = self.api.post(path, data, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.data["challenge"], original)
        self.assertEqual(send.call_count, 2)
        self.assertEqual(m.User.objects.filter(username="example").count(), 1)
        code=send.call_args.args[1].split()[2].rstrip(".")
        result=self.api.post("/api/v1/auth/verify/",dict(challenge=response.data["challenge"],code=code,password="Example-Only#384"))
        self.assertEqual(result.status_code,200,result.data)
        user=m.User.objects.get(username="example")
        self.assertTrue(user.patient_code)
        self.assertEqual(profile(user)["village"],data["village"])
        self.assertNotIn("SAMPLE",user.enrollment)
        res=self.api.post("/api/v1/auth/reset/",{"username":"example"})
        code=send.call_args.args[1].split()[2].rstrip(".")
        payload={"challenge":res.data["challenge"],"code":code}
        recovered=self.api.post("/api/v1/auth/recovery-code/",payload)
        self.assertIn("token",recovered.data)
        self.assertEqual(self.api.post("/api/v1/auth/recovery-code/",payload).status_code,400)

    def test_assisted_non_login_identity(self):
        self.api.force_authenticate(self.admin)
        res=self.api.post("/api/v1/auth/register/",dict(role="patient",first_name="Example",last_name="Person",
            reference="Test",channel="in_person"))
        self.assertEqual(res.status_code,200,res.data)
        person=m.User.objects.get(state="assisted")
        self.assertFalse(person.is_active)
        self.assertFalse(person.has_usable_password())
        self.assertIsNotNone(person.patient_code)

    def test_resume_logout(self):
        self.patient.set_password("Training#839")
        self.patient.save()
        res=self.api.post("/api/v1/auth/login/",dict(username=self.patient.username,password="Training#839",remember=True),format="json")
        self.assertEqual(res.data["refresh"],"cookie")
        self.assertTrue(res.cookies["sc_session"]["httponly"])
        path="/api/v1/auth/resume/"
        self.assertEqual(self.api.post(path,{}).status_code,401)
        result=self.api.post(path,{},HTTP_X_SURGICONNECT="resume")
        self.assertEqual(result.status_code,200,result.data)
        self.api.credentials(HTTP_AUTHORIZATION="Bearer "+result.data["access"])
        self.assertEqual(self.api.post("/api/v1/auth/logout/",{"refresh":"cookie"}).status_code,204)
        self.api.credentials()
        self.assertEqual(self.api.post(path,{},HTTP_X_SURGICONNECT="resume").status_code,401)

    def test_private_patient_agenda(self):
        future = timezone.now() + timedelta(days=3)
        self.post(self.doctor, "follow_up", due=future.isoformat(), text="Private reminder")
        agenda = self.read(self.patient)["agenda"]
        self.assertEqual(agenda["follow_ups"][0]["waiting_id"], self.wait.pk)
        self.assertNotIn("Private reminder", str(agenda))
        unrelated = m.User.objects.create_user("unrelated", role=m.Role.PATIENT)
        self.assertFalse(self.read(unrelated)["agenda"]["follow_ups"])
        self.assertIsNone(self.read(self.doctor)["agenda"])
        self.read(unrelated, "?waiting=" + str(self.wait.pk), 403)

    def test_missing_profession_cannot_qualify_as_surgeon_in_live_mode(self):
        from .security import surgical_provider
        from .enrollment import encode
        self.doctor.state = "active"
        self.doctor.license_reference = "example"
        self.doctor.affiliation_reference = "example"
        self.doctor.license_until = timezone.localdate() + timedelta(days=1)
        self.doctor.enrollment = ""
        with override_settings(DEMO=False):
            self.assertFalse(surgical_provider(self.doctor))
        self.doctor.enrollment = encode({"profession":"doctor"})
        self.assertFalse(surgical_provider(self.doctor))
        self.doctor.enrollment = encode({"profession":"surgeon"})
        self.assertTrue(surgical_provider(self.doctor))

    def test_general_doctor_can_receive_a_case_but_not_self_promote(self):
        from .enrollment import encode
        from .security import surgical_provider
        account = m.User.objects.create_user(username="clinical", hospital=self.admin.hospital,
            role=m.Role.DOCTOR, state="active", license_reference="example", affiliation_reference="example",
            license_until=timezone.localdate()+timedelta(days=3), enrollment=encode({"profession":"doctor"}))
        self.api.force_authenticate(self.admin)
        result = self.api.post("/api/v1/doctors/", {"user":account.pk, "profession":"surgeon",
            "specialty":self.wait.procedure.specialty_id, "available":True})
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["profession"], "doctor")
        self.assertFalse(surgical_provider(account))
        self.read(account, f"?waiting={self.wait.pk}", 403)
        self.api.force_authenticate(self.admin)
        assignment = self.api.post("/api/v1/identity/", {"operation":"patient",
            "username":account.username,"record":self.wait.patient_id})
        self.assertEqual(assignment.status_code, 200, assignment.data)
        self.read(account, f"?waiting={self.wait.pk}")
        self.read(self.doctor, f"?waiting={self.wait.pk}", 403)

    def test_returning_patient(self):
        account = m.User.objects.create_user("returning-user", "returning@example.org", "Synthetic#4873", role=m.Role.PATIENT, state="active")
        for identifier in ("returning-user","RETURNING@example.org","Returning-User"):
            result = self.api.post("/api/v1/auth/login/", {"username":identifier,"password":"Synthetic#4873"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.data["user"]["id"], account.pk)
        account.is_active = False
        account.save()
        self.assertEqual(self.api.post("/api/v1/auth/login/", {"username":account.email,"password":"Synthetic#4873"}).status_code,401)

    def test_withdraw_and_cancel_without_deleting_history(self):
        self.post(self.patient, "booking_request", text="Synthetic request")
        request = m.CareEvent.objects.get(kind="booking_request")
        self.post(self.doctor, "withdraw_booking", 403, id=request.pk)
        self.post(self.patient, "withdraw_booking", id=request.pk)
        self.post(self.patient, "withdraw_booking", 400, id=request.pk)
        self.assertTrue(m.Notification.objects.filter(recipient=self.doctor, event="withdraw_booking").exists())
        self.post(self.doctor, "follow_up", text="Example reminder", due=(timezone.now()+timedelta(days=2)).isoformat())
        reminder = m.CareEvent.objects.get(kind="follow_up")
        self.post(self.patient, "cancel_follow_up", 403, id=reminder.pk)
        self.post(self.doctor, "cancel_follow_up", id=reminder.pk)
        self.assertFalse(self.read(self.patient)["agenda"]["follow_ups"])
        self.assertEqual(m.CareEvent.objects.filter(status="cancelled").count(), 2)
        self.assertTrue(m.Notification.objects.filter(recipient=self.patient, event="follow_up_cancelled").exists())
        m.CareEvent.objects.filter(pk=reminder.pk).update(due=timezone.now()-timedelta(hours=1))
        call_command("deliver_alerts")
        self.assertFalse(m.Notification.objects.filter(event="follow_up_due").exists())

    def test_local_description_and_status_filters(self):
        self.api.force_authenticate(self.admin)
        root = "/api/v1/hospitals/"
        own = root + str(self.admin.hospital_id) + "/"
        self.assertEqual(self.api.patch(own, {"description":"Updated"}).status_code,200)
        self.assertEqual(self.api.patch(own, {"active":False}).status_code,403)
        self.assertEqual(self.api.patch(root+str(self.other.hospital_id)+"/", {"description":"denied"}).status_code,404)
        self.assertEqual(self.api.get(root+"?active=0").data["count"],0)
        self.assertGreater(self.api.get("/api/v1/rooms/?available=1").data["count"],0)
        self.assertEqual(self.api.get("/api/v1/rooms/?available=0").data["count"],0)
