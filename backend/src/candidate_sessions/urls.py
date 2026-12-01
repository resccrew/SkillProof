from django.urls import path

from . import views

urlpatterns = [
    path("invite/<str:token>/start/", views.start_session, name="session-start"),
    path("session/", views.SessionStateView.as_view(), name="session-state"),
    path(
        "session/answers/<int:question_id>/",
        views.AnswerView.as_view(),
        name="session-answer",
    ),
    path("session/advance/", views.AdvanceView.as_view(), name="session-advance"),
    path("session/heartbeat/", views.HeartbeatView.as_view(), name="session-heartbeat"),
    path("session/submit/", views.SubmitView.as_view(), name="session-submit"),
    path("session/events/", views.EventsView.as_view(), name="session-events"),
    path("session/videos/start/", views.VideoStartView.as_view(), name="session-video-start"),
    path("session/videos/presign/", views.VideoPresignView.as_view(), name="session-video-presign"),
    path(
        "session/videos/<int:answer_id>/confirm/",
        views.VideoConfirmView.as_view(),
        name="session-video-confirm",
    ),
    path(
        "session/liveness/challenge/",
        views.LivenessChallengeView.as_view(),
        name="session-liveness-challenge",
    ),
    path(
        "session/liveness/screenshot/presign/",
        views.LivenessScreenshotPresignView.as_view(),
        name="session-liveness-screenshot-presign",
    ),
    path("session/liveness/", views.LivenessCheckView.as_view(), name="session-liveness"),
    path(
        "assessments/<int:pk>/sessions/",
        views.AssessmentSessionListView.as_view(),
        name="assessment-session-list",
    ),
    path("sessions/<int:pk>/", views.SessionDetailView.as_view(), name="session-detail"),
    path(
        "answers/<int:pk>/video-url/", views.AnswerVideoUrlView.as_view(), name="answer-video-url"
    ),
]
