"""Loopback-only training deployment with its own persistent SQLite database."""
import os
from pathlib import Path


def main():
    os.environ.update(DEMO_MODE="1", USE_SQLITE="1", ASSESSMENT_LOCAL="1",
                      LOCAL_MAIL_PREVIEW="1", ALLOWED_HOSTS="localhost,127.0.0.1",
                      DJANGO_SETTINGS_MODULE="config.settings")
    from django.core.management import call_command
    from config.wsgi import application
    from django.conf import settings
    from waitress import serve

    if Path(settings.DATABASES["default"]["NAME"]).name != "assessment.sqlite3":
        raise RuntimeError("Expected the separate training database.")
    call_command("migrate", interactive=False, verbosity=0)
    call_command("seed_demo")
    print("Assessment API running at http://127.0.0.1:8081/api/v1/docs/",flush=True)
    serve(application, host="127.0.0.1", port=8081, threads=4, max_request_body_size=2500000)


if __name__ == "__main__":
    main()
