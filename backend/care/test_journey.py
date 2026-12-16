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
        workflows.referral_review(m.Referral.objects.get(),self.other,True)
        record=self.read(self.patient,f"?waiting={self.wait.pk}")
        self.assertEqual(record["stages"][4]["status"],"completed")
        self.assertEqual(record["hospital"],target.name)

    @patch("care.enrollment.sms")
    def test_sms_signup(self,send):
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
        path="/api/v1/auth/register/"
        self.assertEqual(self.api.post(path,dict(data,village="invalid"),format="json").status_code,400)
        response=self.api.post(path,data,format="json")
        self.assertEqual(response.status_code,200,response.data)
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
