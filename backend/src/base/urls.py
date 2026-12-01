from django.contrib import admin
from django.urls import include, path

from .views import health

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health, name="health"),
    path("api/auth/", include("users.urls")),
    path("api/", include("assessments.urls")),
    path("api/", include("candidate_sessions.urls")),
    path("api/", include("storage.urls")),
]
