from threading import Lock
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularJSONAPIView
from care import contracts
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from care.security import AccountRefresh
from care import journey, enrollment, identity, extensions, api, auth_api, reports

router = DefaultRouter()
for prefix, view in [
    ("system-health", extensions.SystemHealth),
    ("registry", extensions.Registry), ("assessments", extensions.Assessment), ("support", extensions.Support),
    ("hospitals", api.Hospitals), ("specialties", api.Specialties), ("procedures", api.Procedures),
    ("equipment", api.Equipment), ("departments", api.Departments), ("rooms", api.Rooms), ("resources", api.Resources),
    ("doctors", api.Doctors), ("accounts", api.Accounts), ("patients", api.Patients), ("waiting", api.Waiting),
    ("appointments", api.Appointments), ("slots", api.Slots), ("replacements", api.Replacements),
    ("referrals", api.Referrals), ("campaigns", api.Campaigns), ("notifications", api.Notifications), ("audit", api.AuditLog),
]:
    router.register(prefix, view, basename=prefix)


class Refresh(TokenRefreshView):
    serializer_class = AccountRefresh
    throttle_classes = [auth_api.AuthThrottle]


# Schema generation temporarily modifies view metadata shared across threads.
_schema_lock = Lock()


class SerializedSchema:
    schema = None

    def get(self, request, *args, **kwargs):
        with _schema_lock:
            return super().get(request, *args, **kwargs)


class Schema(SerializedSchema, SpectacularAPIView):
    pass


class JsonSchema(SerializedSchema, SpectacularJSONAPIView):
    pass


endpoints = [
    path("health/", contracts.readiness),
    path("care/", journey.care),
    path("preferences/", journey.preferences),
    path("locations/", enrollment.locations),
    path("auth/resume/", auth_api.resume),
    path("auth/register/", identity.register),
    path("auth/facilities/", identity.facilities),
    path("auth/verify/", identity.verify),
    path("auth/picture/", identity.picture),
    path("identity/", identity.manage),
    path("public/", reports.directory),
    path("reports/", reports.report),
    path("auth/login/", auth_api.login),
    path("auth/demo/", auth_api.demo_login),
    path("auth/logout/", auth_api.logout),
    path("auth/profile/", auth_api.profile),
    path("auth/refresh/", Refresh.as_view()),
    path("auth/recovery-code/", auth_api.recovery_code),
    path("auth/reset/", auth_api.request_reset),
    path("auth/reset/complete/", auth_api.complete_reset),
    path("schema/", Schema.as_view()),
    path("", include(router.urls)),
]

urlpatterns = [
    path("api/v1/docs/<str:asset>", contracts.swagger_asset),
    path("api/v1/openapi.json", JsonSchema.as_view(), name="openapi"),
    path("api/v1/docs/", contracts.swagger),
    path("api/docs/", contracts.swagger),
    path("api/openapi.json", JsonSchema.as_view()),
    path("api/v1/", include(endpoints)), path("api/", include(endpoints)),
]
