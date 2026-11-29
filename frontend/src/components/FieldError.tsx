// Shows a client-side validation message (i18n key) or a raw backend field error.
import type { MessageKey } from "../i18n/pl";
import { useI18n } from "../i18n";

export function FieldError({ local, server }: { local?: MessageKey; server?: string }) {
  const { t } = useI18n();
  const text = local ? t(local) : server;
  if (!text) return null;
  return <span className="field-error">{text}</span>;
}
