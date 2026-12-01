from django.urls import path

from . import views

urlpatterns = [
    path("storage/upload/<path:signed>/", views.upload_view, name="storage-upload"),
    path("storage/download/<path:signed>/", views.download_view, name="storage-download"),
]
