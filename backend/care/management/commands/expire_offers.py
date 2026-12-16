from django.core.management.base import BaseCommand
from care.workflows import expire_offers


class Command(BaseCommand):
    def handle(self, **options):
        expire_offers()
