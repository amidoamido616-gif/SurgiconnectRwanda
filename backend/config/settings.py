import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEMO = os.environ.get("DEMO_MODE") == "1"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or ("fictional-demo-only-local-key-2026" if DEMO else None)
if not SECRET_KEY:
    raise RuntimeError("Set DJANGO_SECRET_KEY before starting the server.")
DEBUG = False
ALLOWED_HOSTS = os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1,testserver").split(",")
INSTALLED_APPS = [
    "django.contrib.auth", "django.contrib.contenttypes", "django.contrib.sessions",
    "rest_framework", "rest_framework_simplejwt.token_blacklist", "drf_spectacular", "care",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware", "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware", "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware", "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "care.middleware.PrivateAPI",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
DATABASES = {"default": {
    "ENGINE": "django.db.backends.postgresql",
    "NAME": os.environ.get("POSTGRES_DB", "surgiconnect"),
    "USER": os.environ.get("POSTGRES_USER", "surgiconnect"),
    "PASSWORD": os.environ.get("POSTGRES_PASSWORD", ""),
    "HOST": os.environ.get("POSTGRES_HOST", "localhost"),
    "PORT": os.environ.get("POSTGRES_PORT", "5432"),
    "OPTIONS": {"sslmode": os.environ.get("POSTGRES_SSLMODE", "prefer" if DEMO else "verify-full")},
}}
if DEMO and os.environ.get("USE_SQLITE") == "1":
    DATABASES["default"] = {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / ("identity-demo.sqlite3" if os.getenv("IDENTITY_PREVIEW") == "1" else "demo.sqlite3")}
if DEMO and os.getenv("ASSESSMENT_LOCAL") == "1" and os.getenv("USE_SQLITE") == "1":
    DATABASES["default"]["NAME"] = BASE_DIR / "assessment.sqlite3"

AUTH_USER_MODEL = "care.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{validator}"}
    for validator in ["UserAttributeSimilarityValidator", "MinimumLengthValidator", "CommonPasswordValidator", "NumericPasswordValidator"]
]
TIME_ZONE = "Africa/Kigali"
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
SECURE_SSL_REDIRECT = not DEMO
SECURE_HSTS_SECONDS = 31536000 if not DEMO else 0
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEMO
SECURE_REFERRER_POLICY = "same-origin"
if os.environ.get("TRUST_TLS_PROXY") == "1":
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["care.security.AccountAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "care.pagination.Page",
    "DEFAULT_THROTTLE_RATES": {"auth": "12/min"},
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=10), "REFRESH_TOKEN_LIFETIME": timedelta(hours=8),
    "ROTATE_REFRESH_TOKENS": True, "BLACKLIST_AFTER_ROTATION": True,
}
SPECTACULAR_SETTINGS = {"TITLE": "SurgiConnect Rwanda API", "VERSION": "0.1.0", "SERVE_INCLUDE_SCHEMA": False}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend" if DEMO else "django.core.mail.backends.smtp.EmailBackend"
EMAIL_HOST = os.environ.get("EMAIL_HOST", "localhost")
EMAIL_PORT = int(os.environ.get("EMAIL_PORT", "587"))
EMAIL_HOST_USER = os.environ.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = os.environ.get("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = not DEMO
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "portal@surgiconnect.example")
PORTAL_URL = os.environ.get("PORTAL_URL", "http://localhost:5173" if DEMO else "").rstrip("/")
if not DEMO and not PORTAL_URL.startswith("https://"):
    raise RuntimeError("Set PORTAL_URL to the HTTPS frontend origin.")
if DEMO and os.getenv("LOCAL_MAIL_PREVIEW") == "1":
    EMAIL_BACKEND = "django.core.mail.backends.filebased.EmailBackend"
    import tempfile
    EMAIL_FILE_PATH = Path(tempfile.gettempdir()) / "surgiconnect-training-mail"
PASSWORD_RESET_TIMEOUT = 1800

OFFER_MINUTES = max(1, int(os.getenv("OFFER_MINUTES", "60")))

ACCOUNT_KEY = os.environ.get("ACCOUNT_ENCRYPTION_KEY")
if not ACCOUNT_KEY and not DEMO:
    raise RuntimeError("Provide a dedicated Fernet ACCOUNT_ENCRYPTION_KEY.")

SMS_URL = os.getenv("SMS_GATEWAY_URL", "")
SMS_TOKEN = os.getenv("SMS_GATEWAY_TOKEN", "")
EMAIL_TIMEOUT = 10


SPECTACULAR_SETTINGS.update({
    "VERSION":"1.0.0",
    "DESCRIPTION":"Surgical coordination API. Use synthetic data for assessment. Paths use /api/v1/. The /api/ compatibility alias accepts the same operations.",
    "PREPROCESSING_HOOKS":["care.contracts.canonical"],
    "POSTPROCESSING_HOOKS":["drf_spectacular.hooks.postprocess_schema_enums","care.contracts.enrich"],

})
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/$"]
