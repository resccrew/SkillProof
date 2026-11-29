from django.conf import settings
from django.core.mail import send_mail


def send_invitation_email(invitation) -> bool:
    """Send the invitation link to the candidate. Returns whether delivery succeeded."""
    url = f"{settings.FRONTEND_URL.rstrip('/')}/t/{invitation.token}"
    subject = f"Zaproszenie do testu: {invitation.assessment.title}"
    greeting = invitation.candidate.name or invitation.candidate.email
    message = (
        f"Dzień dobry {greeting},\n\n"
        f'Zostałeś/aś zaproszony/a do wykonania testu "{invitation.assessment.title}".\n'
        f"Link do testu: {url}\n"
        f"Zaproszenie wygasa: {invitation.expires_at:%Y-%m-%d %H:%M}.\n"
    )
    sent = send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [invitation.candidate.email],
        fail_silently=True,
    )
    return bool(sent)
