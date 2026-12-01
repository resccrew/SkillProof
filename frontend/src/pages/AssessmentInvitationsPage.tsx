import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import {
  assessmentsApi,
  fieldErrors,
  invitationsApi,
  unwrap,
  DEFAULT_EXPIRES_IN_DAYS,
  type Invitation,
} from "../api/assessments";
import { hrSessionsApi } from "../api/hrSessions";
import { validateExpiresInDays } from "../api/validation";
import { FieldError } from "../components/FieldError";
import { InvitationRow } from "../components/InvitationRow";
import { useI18n } from "../i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AssessmentInvitationsPage() {
  const { t } = useI18n();
  const id = Number(useParams().id);
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<Invitation[]>([]);
  const [sessionByEmail, setSessionByEmail] = useState<Record<string, number>>({});
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(DEFAULT_EXPIRES_IN_DAYS);
  const [emailError, setEmailError] = useState(false);
  const [expiresError, setExpiresError] = useState(false);
  const [server, setServer] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<Invitation | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    const [a, inv, sess] = await Promise.all([
      assessmentsApi.get(id),
      invitationsApi.listForAssessment(id),
      hrSessionsApi.listForAssessment(id),
    ]);
    if (!a.ok || !inv.ok) return setLoadError(true);
    setTitle(a.data.title);
    setItems(unwrap(inv.data));
    if (sess.ok) {
      const map: Record<string, number> = {};
      for (const s of sess.data) map[s.candidate.email.toLowerCase()] = s.id;
      setSessionByEmail(map);
    }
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
    const expiresBad = Object.keys(validateExpiresInDays(expiresInDays)).length > 0;
    setExpiresError(expiresBad);
    if (bad || expiresBad) return;
    const payload = {
      email: email.trim(),
      ...(name.trim() ? { name: name.trim() } : {}),
      expires_in_days: expiresInDays,
    };
    const res = await invitationsApi.create(id, payload);
    if (!res.ok) return setServer(fieldErrors(res));
    setCreated(res.data);
    setEmail("");
    setName("");
    setItems([res.data, ...items]);
  }

  function updateItem(updated: Invitation) {
    setItems((cur) => cur.map((it) => (it.id === updated.id ? updated : it)));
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
            <div className="field">
              <label className="field-label">{t("invite.expiresInDays")}</label>
              <input
                className="input input-num"
                type="number"
                min={1}
                max={30}
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
              />
              <FieldError local={expiresError ? "val.expiresInDays" : undefined} server={server.expires_in_days} />
            </div>
          </div>
          <FieldError server={server.detail ?? server.non_field_errors} />
          {created && created.email_sent !== undefined && (
            <span className={created.email_sent ? "muted" : "field-error"}>
              {t(created.email_sent ? "invite.emailSent" : "invite.emailNotSent")}
            </span>
          )}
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
          <InvitationRow
            key={inv.id}
            invitation={inv}
            sessionId={sessionByEmail[inv.candidate.email.toLowerCase()] ?? null}
            onResent={updateItem}
          />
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
