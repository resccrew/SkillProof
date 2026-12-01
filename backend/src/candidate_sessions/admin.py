from django.contrib import admin

from .models import Answer, CandidateSession, FraudEvent, LivenessChallenge, LivenessCheck

admin.site.register([CandidateSession, Answer, FraudEvent, LivenessChallenge, LivenessCheck])
