import type { SessionStatus } from "../api/session";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";

export function CandidateEnd({ status }: { status: SessionStatus }) {
  const { t } = useI18n();
  const [titleKey, subKey]: [MessageKey, MessageKey] =
    status === "expired"
      ? ["candidate.end.expiredTitle", "candidate.end.expiredSub"]
      : ["candidate.end.title", "candidate.end.sub"];

  return (
    <div className="candidate-end col gap-12">
      <span className="dot-mint" style={{ margin: "0 auto" }} />
      <h1 className="page-title">{t(titleKey)}</h1>
      <span className="page-sub">{t(subKey)}</span>
    </div>
  );
}
