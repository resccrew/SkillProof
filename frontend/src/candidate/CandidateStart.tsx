import { useEffect, useRef, useState, type FormEvent } from "react";
import { sessionApi, type SessionState } from "../api/session";
import type { PublicInvite } from "../api/assessments";
import { StatusPill } from "../components/StatusPill";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RULES: MessageKey[] = ["candidate.rule.time", "candidate.rule.fullscreen", "candidate.rule.paste", "candidate.rule.video"];

type Step = "welcome" | "form" | "device" | "rules";
type DeviceState = "idle" | "checking" | "ok" | "error" | "unsupported" | "skipped";

export function CandidateStart({
  invite,
  inviteToken,
  onStarted,
}: {
  invite: PublicInvite;
  inviteToken: string;
  onStarted: (sessionToken: string, session: SessionState) => void;
}) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>("welcome");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [formTouched, setFormTouched] = useState(false);
  const [deviceState, setDeviceState] = useState<DeviceState>("idle");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const nameBad = formTouched && !name.trim();
  const emailBad = formTouched && !EMAIL_RE.test(email.trim());
  const consentBad = formTouched && !consent;

  function submitForm(e: FormEvent) {
    e.preventDefault();
    setFormTouched(true);
    if (!name.trim() || !EMAIL_RE.test(email.trim()) || !consent) return;
    setStep("device");
  }

  async function checkDevice() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setDeviceState("unsupported");
      return;
    }
    setDeviceState("checking");
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setDeviceState("ok");
    } catch {
      setDeviceState("error");
    }
  }

  function skipDevice() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setDeviceState("skipped");
  }

  async function start() {
    setStarting(true);
    setStartError(false);
    const res = await sessionApi.start(inviteToken, { name: name.trim(), email: email.trim(), consent });
    setStarting(false);
    if (!res.ok) return setStartError(true);
    onStarted(res.data.session_token, res.data.session);
  }

  if (step === "welcome") {
    return (
      <div className="col gap-20">
        <div className="col gap-4">
          <span className="eyebrow">{invite.assessment_title}</span>
          <h1 className="page-title">{t("candidate.title")}</h1>
          <span className="page-sub">{t("candidate.sub")}</span>
        </div>
        <div className="row gap-10">
          <span className="chip">
            {t("candidate.timeLimit")}: {invite.time_limit_minutes} min
          </span>
          <StatusPill status={invite.status} />
        </div>
        <button className="btn btn-mint btn-lg" onClick={() => setStep("form")}>
          {t("candidate.welcomeCta")}
        </button>
      </div>
    );
  }

  if (step === "form") {
    return (
      <form className="col gap-20" onSubmit={submitForm} noValidate>
        <div className="col gap-4">
          <h1 className="page-title">{t("candidate.step.form")}</h1>
        </div>
        <div className="field">
          <label className="field-label">{t("candidate.form.name")}</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          {nameBad && <span className="field-error">{t("val.required")}</span>}
        </div>
        <div className="field">
          <label className="field-label">{t("candidate.form.email")}</label>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          {emailBad && <span className="field-error">{t("val.email")}</span>}
        </div>
        <label className="row gap-10">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>{t("candidate.form.consent")}</span>
        </label>
        {consentBad && <span className="field-error">{t("candidate.form.consentRequired")}</span>}
        <button className="btn btn-mint btn-lg" type="submit">
          {t("candidate.form.continue")}
        </button>
      </form>
    );
  }

  if (step === "device") {
    return (
      <div className="col gap-20">
        <div className="col gap-4">
          <h1 className="page-title">{t("candidate.device.title")}</h1>
          <span className="page-sub">{t("candidate.device.sub")}</span>
        </div>
        <video ref={videoRef} className="device-preview" autoPlay muted playsInline />
        {deviceState === "ok" && <span className="field-hint">{t("candidate.device.ok")}</span>}
        {deviceState === "error" && <div className="form-error">{t("candidate.device.error")}</div>}
        {deviceState === "unsupported" && <div className="form-error">{t("candidate.device.unsupported")}</div>}
        {deviceState === "skipped" && <div className="form-warning">{t("candidate.device.skipWarning")}</div>}
        <div className="row gap-10">
          <button
            type="button"
            className="btn btn-primary"
            disabled={deviceState === "checking" || deviceState === "ok"}
            onClick={() => void checkDevice()}
          >
            {deviceState === "checking"
              ? t("candidate.device.checking")
              : deviceState === "error"
                ? t("candidate.device.retry")
                : t("candidate.device.check")}
          </button>
          {deviceState !== "ok" && (
            <button type="button" className="btn btn-ghost" onClick={skipDevice}>
              {t("candidate.device.skip")}
            </button>
          )}
        </div>
        <button
          className="btn btn-mint btn-lg"
          disabled={deviceState === "idle" || deviceState === "checking" || deviceState === "error" || deviceState === "unsupported"}
          onClick={() => setStep("rules")}
        >
          {t("candidate.device.continue")}
        </button>
      </div>
    );
  }

  return (
    <div className="col gap-20">
      <h1 className="page-title">{t("candidate.rules.title")}</h1>
      <div className="panel">
        <div className="panel-body">
          {RULES.map((r) => (
            <div key={r} className="row gap-10">
              <span className="dot-mint" />
              <span>{t(r)}</span>
            </div>
          ))}
        </div>
      </div>
      {startError && <div className="form-error">{t("candidate.startError")}</div>}
      <button className="btn btn-mint btn-lg" disabled={starting} onClick={() => void start()}>
        {starting ? t("candidate.starting") : t("candidate.rules.start")}
      </button>
    </div>
  );
}
