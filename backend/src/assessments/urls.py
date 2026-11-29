from django.urls import path

from . import views

urlpatterns = [
    path("assessments/", views.AssessmentListCreateView.as_view(), name="assessment-list"),
    path("assessments/<int:pk>/", views.AssessmentDetailView.as_view(), name="assessment-detail"),
    path(
        "assessments/<int:pk>/duplicate/",
        views.duplicate_assessment,
        name="assessment-duplicate",
    ),
    path(
        "assessments/<int:pk>/sections/",
        views.SectionListCreateView.as_view(),
        name="section-list",
    ),
    path(
        "assessments/<int:pk>/sections/reorder/",
        views.reorder_sections,
        name="section-reorder",
    ),
    path(
        "assessments/<int:pk>/invitations/",
        views.AssessmentInvitationListCreateView.as_view(),
        name="assessment-invitation-list",
    ),
    path("sections/<int:pk>/", views.SectionDetailView.as_view(), name="section-detail"),
    path(
        "sections/<int:pk>/questions/",
        views.QuestionListCreateView.as_view(),
        name="question-list",
    ),
    path(
        "sections/<int:pk>/questions/reorder/",
        views.reorder_questions,
        name="question-reorder",
    ),
    path("questions/<int:pk>/", views.QuestionDetailView.as_view(), name="question-detail"),
    path("invitations/", views.InvitationListView.as_view(), name="invitation-list"),
    path("invitations/<int:pk>/resend/", views.resend_invitation, name="invitation-resend"),
    path("invite/<str:token>/", views.public_invitation, name="public-invite"),
]
