from django.contrib import admin

from .models import Assessment, Candidate, Invitation, Question, Section

admin.site.register([Assessment, Section, Question, Candidate, Invitation])
