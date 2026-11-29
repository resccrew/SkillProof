import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { assessmentsApi, fieldErrors, invitationsApi, unwrap, type Invitation } from "../api/assessments";
import { FieldError } from "../components/FieldError";
import { InvitationRow } from "../components/InvitationRow";
import { useI18n } from "../i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AssessmentInvitationsPage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [emailError, setEmailError] = useState(false);
  const [server, setServer] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<Invitation | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    const [a, inv] = await Promise.all([assessmentsApi.get(id), invitationsApi.listForAssessment(id)]);
    if (!a.ok || !inv.ok) return setLoadError(true);
    setTitle(a.data.title);
    setItems(unwrap(inv.data));
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setServer({});
    setCreated(null);
    const bad = !EMAIL_RE.test(email.trim());
    setEmailError(bad);
    if (bad) return;
    const payload = name.trim() ? { email: email.trim(), name: name.trim() } : { email: email.trim() };
    const res = await invitationsApi.create(id, payload);
    if (!res.ok) return setServer(fieldErrors(res));
    setCreated(res.data);
    setEmail("");
    setName("");
    setItems([res.data, ...items]);
  }

  if (loadError) return <div className="form-error">{t("common.loadError")}</div>;

  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <span className="eyebrow">{title}</span>
          <h1 className="page-title">{t("invite.title")}</h1>
          <span className="page-sub">{t("invite.sub")}</span>
        </div>
      </div>
      <form className="panel" onSubmit={(e) => void submit(e)} noValidate>
        <div className="panel-body">
          <div className="row gap-16 wrap">
            <div className="field grow">
              <label className="field-label">{t("auth.email")}</label>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <FieldError local={emailError ? "val.email" : undefined} server={server.email} />
            </div>
            <div className="field grow">
              <label className="field-label">{t("invite.name")}</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
              <FieldError server={server.name} />
            </div>
          </div>
          <FieldError server={server.detail ?? server.non_field_errors} />
          <div>
            <button className="btn btn-mint" type="submit">
              {t("invite.send")}
            </button>
          </div>
          {created && (
            <div className="col gap-6">
              <span className="field-label">{t("invite.link")}</span>
              <CopyLink url={created.url} />
            </div>
          )}
        </div>
      </form>
      <div className="panel">
        {items.length === 0 && <div className="panel-body muted">{t("invite.empty")}</div>}
        {items.map((inv) => (
          <InvitationRow key={inv.id} invitation={inv} />
        ))}
      </div>
    </div>
  );
}

export function CopyLink({ url }: { url: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="row gap-8">
      <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()}>
        {copied ? t("invite.copied") : t("invite.copy")}
      </button>
    </div>
  );
}
