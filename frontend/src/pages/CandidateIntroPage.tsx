import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { invitationsApi, type PublicInvite } from "../api/assessments";
import { sessionApi, type SessionState } from "../api/session";
import { CandidateRunner } from "../candidate/CandidateRunner";
import { CandidateStart } from "../candidate/CandidateStart";
import { clearSessionToken, loadSessionToken, saveSessionToken } from "../candidate/sessionStore";
import { LangSwitch } from "../components/LangSwitch";
import { useI18n } from "../i18n";

// Public page opened from the invitation link (/t/:token). See docs/API.md
// "Frontend flow" for the welcome -> form -> device check -> rules -> runner steps.
type State =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error" }
  | { kind: "flow"; invite: PublicInvite }
  | { kind: "running"; sessionToken: string; session: SessionState };

export function CandidateIntroPage() {
  const { t } = useI18n();
  const { token = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const existingToken = loadSessionToken(token);
      if (existingToken) {
        const res = await sessionApi.getState(existingToken);
        if (cancelled) return;
        if (res.ok) return setState({ kind: "running", sessionToken: existingToken, session: res.data });
        clearSessionToken(token);
      }
      const res = await invitationsApi.publicGet(token);
      if (cancelled) return;
      if (res.ok) return setState({ kind: "flow", invite: res.data });
      setState({ kind: res.status === 404 ? "notFound" : "error" });
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  function handleStarted(sessionToken: string, session: SessionState) {
    saveSessionToken(token, sessionToken);
    setState({ kind: "running", sessionToken, session });
  }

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
      {state.kind === "flow" && <CandidateStart invite={state.invite} inviteToken={token} onStarted={handleStarted} />}
      {state.kind === "running" && <CandidateRunner sessionToken={state.sessionToken} initial={state.session} />}
    </div>
  );
}
