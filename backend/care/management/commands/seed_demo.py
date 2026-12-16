from datetime import date, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from care import models as m
from care import workflows as flow


class Command(BaseCommand):
    help = "Create fictional data for the local prototype."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEMO:
            raise CommandError("Demo mode is required.")
        if m.User.objects.filter(username="demo-ministry").exists():
            m.User.objects.get_or_create(username="demo-super_admin", defaults={"role":m.Role.SUPER})
            base = m.User.objects.get(username="demo-doctor")
            m.User.objects.get_or_create(username="demo-referral_officer", defaults={"role":m.Role.OFFICER,"hospital":base.hospital})
            m.User.objects.get_or_create(username="demo-center", defaults={"role":m.Role.CENTER,"hospital":base.hospital})
            self.stdout.write("Demo data is already available.")
            return
        specs = [
            m.Specialty.objects.create(name=name, description=description, public=True)
            for name, description in [
                ("General Surgery", "Coordination for general surgical procedures."),
                ("Orthopaedics", "Referral and scheduling for orthopaedic care."),
                ("Paediatric Surgery", "Specialist care coordination for children."),
                ("Ophthalmology", "Appointment and campaign coordination for eye surgery."),
            ]
        ]
        procedure = m.Procedure.objects.create(name="Demonstration general procedure", specialty=specs[0])
        hospitals = []
        for name, province, district in [
            ("Kigali Demonstration Hospital", "Kigali", "Gasabo"),
            ("Southern Hills Demo Hospital", "Southern", "Huye"),
            ("Eastern Lakes Demo Hospital", "Eastern", "Kayonza"),
        ]:
            hospital = m.Hospital.objects.create(name=name, province=province, district=district,
                                                description="Fictional facility for surgical coordination demonstrations.", public=True)
            hospital.specialties.set(specs)
            hospitals.append(hospital)
        users = {}
        for role in m.Role.values:
            users[role] = m.User.objects.create_user(username=f"demo-{role}", email=f"{role}@example.invalid",
                                                   role=role, hospital=None if role in (m.Role.MINISTRY, m.Role.SUPER) else hospitals[0])
        now = timezone.now()
        import uuid
        m.User.objects.filter(role=m.Role.PATIENT).update(patient_code=uuid.uuid4())
        for index, hospital in enumerate(hospitals):
            clinician = users[m.Role.DOCTOR] if index == 0 else m.User.objects.create_user(
                username=f"demo-surgeon-{index}", role=m.Role.DOCTOR, hospital=hospital)
            doctor = m.Doctor.objects.create(user=clinician, specialty=specs[0], profession="surgeon")
            room = m.Room.objects.create(name="Theatre A", hospital=hospital)
            for kind in ("anesthesia", "beds", "icu"):
                m.Resource.objects.create(hospital=hospital, kind=kind, quantity=index+2)
            m.Department.objects.create(hospital=hospital, name="Surgery")
            for entry in range(1, 9):
                patient = m.Patient.objects.create(
                    user=users[m.Role.PATIENT] if (index, entry) == (0, 1) else None,
                    identification_number=f"DEMO-{index+1}{entry:03}", full_name=f"Fictional Patient {index+1}-{entry:02}",
                    date_of_birth=date(1990, 2, 13), gender="Unspecified", district=hospital.district,
                    hospital=hospital, assigned_doctor=doctor,
                )
                waiting = m.Waiting.objects.create(patient=patient, procedure=procedure, hospital=hospital, ready=True,
                                                  priority=(m.Priority.HIGH if entry == 1 else m.Priority.ROUTINE),
                                                  priority_approved_by=clinician, status=m.Status.WAITING)
                m.Waiting.objects.filter(pk=waiting.pk).update(created_at=now-timedelta(days=14*entry+index))
                if entry in (2, 3, 4, 5):
                    start = now - timedelta(days=30*entry) if entry in (3, 4) else now+timedelta(days=entry+index)
                    status = m.Status.COMPLETED if entry in (3, 4) else m.Status.CONFIRMED
                    appointment = m.Appointment.objects.create(waiting=waiting, hospital=hospital, room=room, surgeon=doctor,
                                                                start=start, end=start+timedelta(hours=2), status=status)
                    waiting.status = status
                    waiting.save(update_fields=["status"])
                    flow.history(appointment, clinician)
                    if (index, entry) == (0, 2):
                        flow.update_appointment(appointment, clinician, "cancel", {"reason": "Demonstration schedule change"})
        candidate = m.Waiting.objects.get(patient__user=users[m.Role.PATIENT])
        slot = m.Slot.objects.first()
        m.Replacement.objects.get_or_create(slot=slot, waiting=candidate)
        m.Campaign.objects.create(name="Demonstration surgery access campaign", specialty=specs[0],
                                  starts=timezone.localdate(), ends=timezone.localdate()+timedelta(days=45),
                                  capacity=12).hospitals.set(hospitals)
        self.stdout.write(self.style.SUCCESS("Fictional demo accounts and records created."))
