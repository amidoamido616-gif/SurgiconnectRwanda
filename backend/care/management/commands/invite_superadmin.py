from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from rest_framework.exceptions import APIException

from care.identity import new_user, invite
from care.models import User, Role


class Command(BaseCommand):
    help = "Bootstrap the first Super Administrator by private email invitation."

    def add_arguments(self, parser):
        for name in ("username", "email", "first_name", "last_name"):
            parser.add_argument(name)

    @transaction.atomic
    def handle(self, *args, **options):
        accounts = User.objects.filter(role=Role.SUPER)
        if accounts.filter(is_active=True).exists():
            raise CommandError("Use User management to invite additional administrators.")
        try:
            user = accounts.filter(state="invited", username=options["username"],
                                   email__iexact=options["email"]).first()
            if not user and accounts.exists():
                raise CommandError("An invitation already exists. Verify the original recipient.")
            invite(user or new_user(options, Role.SUPER, None, "invited"), None)
        except APIException as exc:
            raise CommandError(str(exc.detail)) from exc
        self.stdout.write("Invitation sent. The recipient must enrol MFA.")
