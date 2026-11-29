import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { invitationsApi, type PublicInvite } from "../api/assessments";
import { LangSwitch } from "../components/LangSwitch";
import { StatusPill } from "../components/StatusPill";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";

// Public page opened from the invitation link (/t/:token). Starting the session comes in Sprint 3.
const RULES: MessageKey[] = ["candidate.rule.time", "candidate.rule.fullscreen", "candidate.rule.paste", "candidate.rule.video"];

type State = { kind: "loading" } | { kind: "notFound" } | { kind: "error" } | { kind: "ok"; invite: PublicInvite };

export function CandidateIntroPage() {
  const { t } = useI18n();
  const { token = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    void invitationsApi.publicGet(token).then((res) => {
      if (res.ok) return setState({ kind: "ok", invite: res.data });
      setState({ kind: res.status === 404 ? "notFound" : "error" });
    });
  }, [token]);

  return (
    <div className="candidate-wrap">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="logo-row">
          <span className="dot-mint" />
          <span className="logo-text">{t("app.name")}</span>
        </div>
        <LangSwitch />
      </div>
      {state.kind === "loading" && <span className="muted">{t("common.loading")}</span>}
      {state.kind === "error" && <div className="form-error">{t("common.loadError")}</div>}
      {state.kind === "notFound" && (
        <div className="col gap-4">
          <h1 className="page-title">{t("candidate.notFound.title")}</h1>
          <span className="page-sub">{t("candidate.notFound.sub")}</span>
        </div>
      )}
      {state.kind === "ok" && (
        <>
          <div className="col gap-4">
            <span className="eyebrow">{state.invite.assessment_title}</span>
            <h1 className="page-title">{t("candidate.title")}</h1>
            <span className="page-sub">{t("candidate.sub")}</span>
          </div>
          <div className="row gap-10">
            <span className="chip">
              {t("candidate.timeLimit")}: {state.invite.time_limit_minutes} min
            </span>
            <StatusPill status={state.invite.status} />
          </div>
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
          <button className="btn btn-mint btn-lg" disabled title={t("candidate.startSoon")}>
            {t("candidate.start")}
          </button>
          <span className="field-hint">{t("candidate.startSoon")}</span>
        </>
      )}
    </div>
  );
}
