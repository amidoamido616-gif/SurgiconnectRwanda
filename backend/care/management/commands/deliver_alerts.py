import time
from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from care import models as m, workflows
from care.api import MESSAGES
from care.enrollment import sms, profile
from care.security import eligible


class Command(BaseCommand):
    help = "Deliver generic opted-in alerts and create due follow-up reminders."

    def add_arguments(self, parser):
        parser.add_argument("--watch", action="store_true")

    def handle(self, **options):
        while True:
            self.dispatch()
            if not options.get("watch"):
                return
            time.sleep(30)

    def dispatch(self):
        m.IdentityPass.objects.filter(expires__lte=timezone.now()).delete()
        m.User.objects.filter(otp_until__lte=timezone.now()).exclude(otp_digest="").update(otp_digest="")
        with transaction.atomic():
            for event in m.CareEvent.objects.select_for_update().filter(
                    kind="follow_up", status="sent", reminded=False, due__lte=timezone.now())[:200]:
                workflows.notify(event.patient.user, "follow_up_due")
                event.reminded=True
                event.save(update_fields=["reminded"])
        for _ in range(200):
            with transaction.atomic():
                pending=m.Delivery.objects.filter(sent=False,attempts__lt=4).order_by("attempts","pk")
                job=pending.select_for_update().first()
                if not job:
                    break
                user=job.notification.recipient
                if not eligible(user) or user.contact_verified!=job.channel or not user.alerts.get(job.channel):
                    job.delete()
                    continue
                message=MESSAGES.get(user.language,MESSAGES["en"])
                try:
                    if job.channel=="email":
                        send_mail("SurgiConnect",message,settings.DEFAULT_FROM_EMAIL,[user.email])
                    else:
                        sms(profile(user)["phone"],message)
                    job.sent=True
                except (OSError,APIException):
                    self.stderr.write("Delivery failed for job %s" % job.pk)
                job.attempts+=1
                job.save()
                if not job.sent:
                    break
