from datetime import timedelta

from django.conf import settings
from django.db.models import Prefetch
from django.utils import timezone

from assessments.models import Question, Section

from .models import (
    EVENT_WEIGHTS,
    HEARTBEAT_TIMEOUT_SECONDS,
    Answer,
    CandidateSession,
    risk_level_for,
)

CLOSED_TYPES = (Question.Type.SINGLE, Question.Type.MULTIPLE)


def is_video_question(question):
    return question.type == Question.Type.VIDEO or question.section.kind == Section.Kind.VIDEO


def flattened_questions(assessment):
    """All questions of an assessment, in the order a candidate goes through them."""
    sections = assessment.sections.order_by("order", "id").prefetch_related(
        Prefetch(
            "questions",
            queryset=Question.objects.order_by("order", "id").prefetch_related("variants"),
        )
    )
    questions = []
    for section in sections:
        questions.extend(section.questions.all())
    return questions


def effective_time_limit_seconds(question):
    if question.time_limit_seconds:
        return question.time_limit_seconds
    section = question.section
    if section.time_limit_minutes:
        count = Question.objects.filter(section=section).count()
        return (section.time_limit_minutes * 60) // max(count, 1)
    return None


def time_left_seconds(session):
    if session.current_question is None:
        return None
    limit = effective_time_limit_seconds(session.current_question)
    if limit is None:
        return None
    if is_video_question(session.current_question):
        if session.recording_started_at is None:
            return limit
        elapsed = (timezone.now() - session.recording_started_at).total_seconds()
        return max(0, int(limit - elapsed))
    if session.question_started_at is None:
        return None
    elapsed = (timezone.now() - session.question_started_at).total_seconds()
    return max(0, int(limit - elapsed))


def video_confirm_deadline(session, question):
    if session.recording_started_at is None:
        return None
    limit = effective_time_limit_seconds(question)
    if limit is None:
        return None
    return session.recording_started_at + timedelta(
        seconds=limit + settings.VIDEO_UPLOAD_GRACE_SECONDS
    )


def has_pending_video_upload_in_grace(session, now=None):
    question = session.current_question
    if question is None or not is_video_question(question):
        return False
    try:
        answer = session.answers.get(question=question)
    except Answer.DoesNotExist:
        return False
    if not answer.video_upload_key or answer.video_key:
        return False
    grace_end = video_confirm_deadline(session, question)
    if grace_end is None:
        return True
    now = now or timezone.now()
    return now < grace_end


def _next_question(session):
    assessment = session.invitation.assessment
    questions = flattened_questions(assessment)
    if session.current_question is None:
        return questions[0] if questions else None
    ids = [q.id for q in questions]
    try:
        index = ids.index(session.current_question_id)
    except ValueError:
        return None
    if index + 1 < len(questions):
        return questions[index + 1]
    return None


def _lock_current_answer(session):
    if session.current_question is None:
        return
    answer, _ = Answer.objects.get_or_create(session=session, question=session.current_question)
    if not answer.locked:
        answer.locked = True
        answer.locked_at = timezone.now()
        answer.save(update_fields=["locked", "locked_at"])


def grade_closed_answers(session):
    assessment = session.invitation.assessment
    answers_by_question = {a.question_id: a for a in session.answers.all()}
    closed_points = 0
    closed_max_points = 0
    for question in flattened_questions(assessment):
        if question.type not in CLOSED_TYPES:
            continue
        closed_max_points += question.points
        answer = answers_by_question.get(question.id)
        correct_ids = {v.id for v in question.variants.all() if v.is_correct}
        if answer is None:
            continue
        selected_ids = set(answer.variant_ids or [])
        is_correct = selected_ids == correct_ids
        answer.is_correct = is_correct
        answer.points_awarded = question.points if is_correct else 0
        answer.save(update_fields=["is_correct", "points_awarded"])
        closed_points += answer.points_awarded
    return closed_points, closed_max_points


def finalize_session(session, final_status):
    _lock_current_answer(session)
    closed_points, closed_max_points = grade_closed_answers(session)
    session.current_question = None
    session.recording_started_at = None
    session.status = final_status
    session.submitted_at = timezone.now()
    session.closed_points = closed_points
    session.closed_max_points = closed_max_points
    session.save(
        update_fields=[
            "current_question",
            "recording_started_at",
            "status",
            "submitted_at",
            "closed_points",
            "closed_max_points",
        ]
    )
    invitation = session.invitation
    invitation.status = final_status
    invitation.save(update_fields=["status"])


def advance_question(session):
    """Lock the current question and move to the next one, finalizing if none is left."""
    _lock_current_answer(session)
    nxt = _next_question(session)
    if nxt is None:
        finalize_session(session, CandidateSession.Status.SUBMITTED)
        return
    session.current_question = nxt
    session.question_started_at = timezone.now()
    session.recording_started_at = None
    session.save(update_fields=["current_question", "question_started_at", "recording_started_at"])


def sync_session(session):
    """Resolve timers/heartbeat before handling any candidate action. Mutates and saves session."""
    if session.status in (CandidateSession.Status.SUBMITTED, CandidateSession.Status.EXPIRED):
        return session

    assessment = session.invitation.assessment
    now = timezone.now()

    if assessment.time_limit_minutes and session.started_at:
        overall_limit = assessment.time_limit_minutes * 60
        if (now - session.started_at).total_seconds() >= overall_limit:
            finalize_session(session, CandidateSession.Status.EXPIRED)
            return session

    if session.status == CandidateSession.Status.INTERRUPTED:
        session.status = CandidateSession.Status.IN_PROGRESS
        session.save(update_fields=["status"])

    if (
        session.last_heartbeat_at
        and (now - session.last_heartbeat_at).total_seconds() >= HEARTBEAT_TIMEOUT_SECONDS
    ):
        session.status = CandidateSession.Status.INTERRUPTED
        session.save(update_fields=["status"])
        return session

    guard = 0
    while session.current_question is not None and time_left_seconds(session) == 0:
        if has_pending_video_upload_in_grace(session, now=now):
            break
        advance_question(session)
        guard += 1
        if guard > 1000 or session.status != CandidateSession.Status.IN_PROGRESS:
            break
    return session


def recompute_risk(session):
    weight_total = sum(e.weight for e in session.events.all())
    session.risk_score = weight_total
    session.risk_level = risk_level_for(weight_total)
    session.save(update_fields=["risk_score", "risk_level"])
    return session


def event_weight(event_type):
    return EVENT_WEIGHTS[event_type]


def section_summaries(assessment):
    result = []
    for section in assessment.sections.order_by("order", "id"):
        result.append(
            {
                "id": section.id,
                "title": section.title,
                "kind": section.kind,
                "question_count": section.questions.count(),
            }
        )
    return result


def question_payload(question):
    return {
        "id": question.id,
        "text": question.text,
        "type": question.type,
        "points": question.points,
        "time_limit_seconds": question.time_limit_seconds,
        "variants": [{"id": v.id, "text": v.text} for v in question.variants.all()],
    }


def saved_answer_payload(session):
    if session.current_question is None:
        return None
    try:
        answer = session.answers.get(question=session.current_question)
    except Answer.DoesNotExist:
        return None
    if answer.question.type in (Question.Type.SINGLE, Question.Type.MULTIPLE):
        return {"variant_ids": answer.variant_ids}
    if is_video_question(answer.question):
        if not answer.video_key:
            return None
        return {
            "video": {
                "duration_seconds": answer.video_duration,
                "size": answer.video_size,
            }
        }
    return {"text": answer.text}


def progress_payload(session):
    assessment = session.invitation.assessment
    total = len(flattened_questions(assessment))
    answered = session.answers.filter(locked=True).count()
    return {"answered": answered, "total": total}


def session_state(session):
    assessment = session.invitation.assessment
    current = {"section_id": None, "question": None, "time_left_seconds": None}
    if session.current_question is not None:
        current["section_id"] = session.current_question.section_id
        current["question"] = question_payload(session.current_question)
        current["time_left_seconds"] = time_left_seconds(session)
    return {
        "id": session.id,
        "status": session.status,
        "assessment_title": assessment.title,
        "sections": section_summaries(assessment),
        "progress": progress_payload(session),
        "current": current,
        "saved_answer": saved_answer_payload(session),
    }
