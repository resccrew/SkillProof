import type { Invitation } from "../api/assessments";
import { useI18n } from "../i18n";
import { StatusPill } from "./StatusPill";

export function InvitationRow({ invitation, showAssessment = false }: { invitation: Invitation; showAssessment?: boolean }) {
  const { lang, t } = useI18n();
  const { candidate } = invitation;
  const expires = new Date(invitation.expires_at).toLocaleDateString(lang === "pl" ? "pl-PL" : "en-GB");
  return (
    <div className="job-row">
      <div className="job-row-main">
        <span className="job-row-title">{candidate.name || candidate.email}</span>
        <span className="job-row-meta">
          {candidate.name && `${candidate.email} · `}
          {showAssessment && invitation.assessment_title && `${invitation.assessment_title} · `}
          {t("invite.expires")} {expires}
        </span>
      </div>
      <div className="job-row-side">
        <StatusPill status={invitation.status} />
      </div>
    </div>
  );
}
