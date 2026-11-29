import { useI18n } from "../i18n";

export function WireNote() {
  const { t } = useI18n();
  return <div className="wire-note">{t("wireframe")}</div>;
}
