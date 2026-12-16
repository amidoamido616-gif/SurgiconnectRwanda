from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView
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


endpoints = [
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
    path("auth/reset/", auth_api.request_reset),
    path("auth/reset/complete/", auth_api.complete_reset),
    path("schema/", SpectacularAPIView.as_view()),
    path("", include(router.urls)),
]

urlpatterns = [path("api/v1/", include(endpoints)), path("api/", include(endpoints))]
