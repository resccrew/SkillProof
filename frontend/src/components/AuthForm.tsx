import { useState, type FormEvent, type ReactNode } from "react";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";
import { LangSwitch } from "./LangSwitch";

export type FieldDef = { name: string; label: MessageKey; type?: string; required?: boolean };

type Props = {
  title: MessageKey;
  submit: MessageKey;
  fields: FieldDef[];
  onSubmit: (values: Record<string, string>) => Promise<string | null>;
  footer: ReactNode;
};

/** Shared login/register card. onSubmit resolves to an error message or null on success. */
export function AuthForm({ title, submit, fields, onSubmit, footer }: Props) {
  const { t } = useI18n();
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await onSubmit(values));
    setBusy(false);
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={handleSubmit}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="logo-row">
            <span className="dot-mint" />
            <span className="logo-text">{t("app.name")}</span>
          </div>
          <LangSwitch />
        </div>
        <div className="col gap-4">
          <h1 className="page-title">{t(title)}</h1>
          <span className="page-sub">{t("auth.login.sub")}</span>
        </div>
        {error && <div className="form-error">{error}</div>}
        {fields.map((f) => (
          <label key={f.name} className="field">
            <span className="field-label">{t(f.label)}</span>
            <input
              className="input"
              name={f.name}
              type={f.type ?? "text"}
              required={f.required}
              value={values[f.name] ?? ""}
              onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
            />
          </label>
        ))}
        <button className="btn btn-mint btn-lg" disabled={busy}>
          {t(submit)}
        </button>
        <div className="muted" style={{ textAlign: "center" }}>{footer}</div>
      </form>
    </div>
  );
}

/** Flattens a DRF error body into one human-readable line. */
export function formatApiError(error: Record<string, unknown>, fallback: string): string {
  const messages = Object.values(error).flatMap((v) => (Array.isArray(v) ? v : [v]));
  const text = messages.filter((m) => typeof m === "string").join(" ");
  return text || fallback;
}
