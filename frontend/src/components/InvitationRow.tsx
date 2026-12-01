import { useState } from "react";
import { Link } from "react-router-dom";
import { invitationsApi, type Invitation } from "../api/assessments";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";
import { RiskPill } from "./RiskPill";
import { StatusPill } from "./StatusPill";

export function InvitationRow({
  invitation,
  showAssessment = false,
  sessionId,
  onResent,
}: {
  invitation: Invitation;
  showAssessment?: boolean;
  sessionId?: number | null;
  onResent?: (updated: Invitation) => void;
}) {
  const { lang, t } = useI18n();
  const { candidate } = invitation;
  const expires = new Date(invitation.expires_at).toLocaleDateString(lang === "pl" ? "pl-PL" : "en-GB");
  const [resendState, setResendState] = useState<"idle" | "busy" | "ok" | "error">("idle");
  const resolvedSessionId = invitation.session_id ?? sessionId ?? null;

  async function resend() {
    setResendState("busy");
    const res = await invitationsApi.resend(invitation.id);
    if (!res.ok) return setResendState("error");
    setResendState("ok");
    onResent?.(res.data);
  }

  return (
    <div className="job-row">
      <div className="job-row-main">
        <span className="job-row-title">{candidate.name || candidate.email}</span>
        <span className="job-row-meta">
          {candidate.name && `${candidate.email} · `}
          {showAssessment && invitation.assessment_title && `${invitation.assessment_title} · `}
          {t("invite.expires")} {expires}
        </span>
        {resendState === "ok" && <span className="job-row-meta">{t("invite.resendOk")}</span>}
        {resendState === "error" && <span className="field-error">{t("invite.resendError")}</span>}
      </div>
      <div className="job-row-side">
        {invitation.session_status && (
          <span className="status-pill">
            <span className="dot" />
            {t(`sessionStatus.${invitation.session_status}` as MessageKey)}
          </span>
        )}
        <RiskPill risk={invitation.risk_level} />
        <StatusPill status={invitation.status} />
        {resolvedSessionId != null && (
          <Link className="btn btn-ghost btn-sm" to={`/sessions/${resolvedSessionId}`}>
            {t("candidates.viewSession")}
          </Link>
        )}
        <button className="btn btn-ghost btn-sm" disabled={resendState === "busy"} onClick={() => void resend()}>
          {t("invite.resend")}
        </button>
      </div>
    </div>
  );
}
