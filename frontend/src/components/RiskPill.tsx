import type { RiskLevel } from "../api/session";
import { useI18n } from "../i18n";

export function RiskPill({ risk }: { risk?: RiskLevel | null }) {
  const { t } = useI18n();
  if (!risk) return null;
  return (
    <span className={`status-pill risk-${risk}`}>
      <span className="dot" />
      {t(`risk.${risk}`)}
    </span>
  );
}
