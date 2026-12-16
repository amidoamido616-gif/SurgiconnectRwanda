"""Encrypted logical snapshot and non-destructive recovery to a new file."""
import os
import sqlite3
import subprocess
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Create a small encrypted database snapshot, or recover it to a new offline file."

    def add_arguments(self, parser):
        parser.add_argument("output", type=Path)
        parser.add_argument("--recover", type=Path)

    def handle(self, output, recover, **options):
        key = os.getenv("BACKUP_KEY")
        if not key or key == settings.ACCOUNT_KEY:
            raise CommandError("Provide an independent Fernet BACKUP_KEY.")
        if output.exists():
            raise CommandError("Choose a new output file. Existing files are never replaced.")
        cipher = Fernet(key)
        if recover:
            try:
                content = cipher.decrypt(recover.read_bytes())
            except InvalidToken as exc:
                raise CommandError("Backup authentication failed.") from exc
        else:
            db = settings.DATABASES["default"]
            if db["ENGINE"].endswith("sqlite3"):
                with tempfile.TemporaryDirectory() as temp:
                    snapshot = Path(temp) / "copy.sqlite3"
                    source = sqlite3.connect(Path(db["NAME"]).as_uri()+"?mode=ro", uri=True)
                    target = sqlite3.connect(snapshot)
                    try:
                        source.backup(target)
                        if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                            raise CommandError("Snapshot failed integrity check.")
                    finally:
                        target.close()
                        source.close()
                    content = snapshot.read_bytes()
            else:
                env = dict(os.environ, PGPASSWORD=db["PASSWORD"], PGSSLMODE=db["OPTIONS"]["sslmode"])
                content = subprocess.run(["pg_dump", "--format=custom", "--no-password",
                    "--host", db["HOST"], "--port", str(db["PORT"]), "--username", db["USER"], db["NAME"]],
                    env=env, check=True, stdout=subprocess.PIPE).stdout
            content = cipher.encrypt(content)
        with os.fdopen(os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
            stream.write(content)
        self.stdout.write("Offline database file created. Live database unchanged.")
