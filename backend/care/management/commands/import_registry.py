import csv
import unicodedata
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from care.models import RegistryEntry, PROVINCES


class Command(BaseCommand):
    help = "Stage public institution names for review. Does not authorize surgical services."

    def add_arguments(self, parser):
        parser.add_argument("file")
        parser.add_argument("--source", required=True)

    @transaction.atomic
    def handle(self, file, source, **kwargs):
        seen = set()
        if not source.startswith("https://"):
            raise CommandError("Provide the registry source URL.")
        with open(file, encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                key = "".join(c for c in unicodedata.normalize("NFKC", row["name"]).casefold() if c.isalnum())
                if not key or key in seen or row["province"] not in dict(PROVINCES):
                    raise CommandError("Duplicate or invalid row: " + row["name"])
                seen.add(key)
                item = RegistryEntry.objects.select_for_update().filter(normalized_name=key).first()
                if item and item.source != source:
                    raise CommandError("Resolve source conflict for " + item.name)
                if item and all(getattr(item,k)==v for k,v in row.items()):
                    continue
                if item and item.hospital_id:
                    raise CommandError("Resolve changes to approved institution before reimport: " + item.name)
                RegistryEntry.objects.update_or_create(normalized_name=key, defaults={
                    **{k:row[k].strip() for k in ("name","category","province","district","sector","cell")},
                    "source":source,"status":"pending","reviewer":None,"reviewed_at":None})
        self.stdout.write(f"Processed {len(seen)} directory entries.")
