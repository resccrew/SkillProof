from django.contrib import admin

from .models import Answer, CandidateSession, FraudEvent

admin.site.register([CandidateSession, Answer, FraudEvent])
