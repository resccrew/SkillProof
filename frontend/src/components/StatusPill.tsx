import type { AssessmentStatus, InvitationStatus } from "../api/assessments";
import { useI18n } from "../i18n";

export function StatusPill({ status }: { status: AssessmentStatus | InvitationStatus }) {
  const { t } = useI18n();
  return (
    <span className={`status-pill status-${status}`}>
      <span className="dot" />
      {t(`status.${status}`)}
    </span>
  );
}
