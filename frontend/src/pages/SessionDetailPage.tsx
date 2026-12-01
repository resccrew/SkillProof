import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { hrSessionsApi, type HrSessionDetail } from "../api/hrSessions";
import { resolveUploadUrl } from "../api/session";
import { RiskPill } from "../components/RiskPill";
import { VideoPlayer } from "../components/VideoPlayer";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";

const FRAUD_LABELS: Record<string, MessageKey> = {
  tab_hidden: "fraud.tab_hidden",
  window_blur: "fraud.window_blur",
  fullscreen_exit: "fraud.fullscreen_exit",
  paste: "fraud.paste",
  copy: "fraud.copy",
  contextmenu: "fraud.contextmenu",
  typing_burst: "fraud.typing_burst",
  fast_typing: "fraud.fast_typing",
  no_face: "fraud.no_face",
  multiple_faces: "fraud.multiple_faces",
  liveness_failed: "fraud.liveness_failed",
};

const LIVENESS_KIND_LABELS: Record<string, MessageKey> = {
  start: "session.livenessKind.start",
  challenge: "session.livenessKind.challenge",
  video_section: "session.livenessKind.video_section",
};

const CHALLENGE_STEP_LABELS: Record<string, MessageKey> = {
  blink: "candidate.liveness.step.blink",
  turn_left: "candidate.liveness.step.turn_left",
  turn_right: "candidate.liveness.step.turn_right",
  open_mouth: "candidate.liveness.step.open_mouth",
};

const QUESTION_TYPE_LABELS: Record<string, MessageKey> = {
  single: "q.type.single",
  multiple: "q.type.multiple",
  open: "q.type.open",
  video: "q.type.video",
};

export function SessionDetailPage() {
  const { lang, t } = useI18n();
  const id = Number(useParams().id);
  const [session, setSession] = useState<HrSessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const locale = lang === "pl" ? "pl-PL" : "en-GB";
  const formatTs = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(locale) : "—");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void hrSessionsApi.getDetail(id).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) return setError(true);
      setError(false);
      setSession(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) return <span className="muted">{t("common.loading")}</span>;
  if (error || !session) return <div className="form-error">{t("common.loadError")}</div>;

  const livenessItems = session.liveness ?? [];

  return (
    <div className="col gap-20">
      <div>
        <Link className="btn btn-ghost btn-sm" to="/invitations">
          {t("session.backToCandidates")}
        </Link>
      </div>

      <div className="page-head">
        <div className="col gap-4">
          <span className="eyebrow">{t("session.title")}</span>
          <h1 className="page-title">{session.candidate.name || session.candidate.email}</h1>
          {session.candidate.name && <span className="page-sub">{session.candidate.email}</span>}
        </div>
        <div className="row gap-10 wrap">
          <span className="status-pill">
            <span className="dot" />
            {t(`sessionStatus.${session.status}` as MessageKey)}
          </span>
          <RiskPill risk={session.risk_level} />
        </div>
      </div>

      <div className="session-meta-grid">
        <div className="session-meta-card">
          <span className="field-label">{t("session.startedAt")}</span>
          <span>{formatTs(session.started_at)}</span>
        </div>
        <div className="session-meta-card">
          <span className="field-label">{t("session.submittedAt")}</span>
          <span>{formatTs(session.submitted_at)}</span>
        </div>
        <div className="session-meta-card">
          <span className="field-label">{t("session.closedScore")}</span>
          <span>
            {session.closed_points} / {session.closed_max_points} {t("q.pointsShort")}
          </span>
        </div>
        <div className="session-meta-card">
          <span className="field-label">{t("session.riskScore")}</span>
          <span>{session.risk_score}</span>
        </div>
      </div>

      {/* Answers + VideoPlayer */}
      <div className="col gap-10">
        <h2>{t("session.answersTitle")}</h2>
        <div className="panel">
          {session.answers.length === 0 && <div className="panel-body muted">{t("session.noAnswers")}</div>}
          {session.answers.map((ans) => {
            const answerId = ans.id ?? ans.answer_id;
            const hasVideo = Boolean(ans.video && answerId != null);
            const typeKey = QUESTION_TYPE_LABELS[ans.type];
            return (
              <div
                key={`${ans.question_id}-${answerId ?? "q"}`}
                className={`session-answer-row${hasVideo ? " has-video" : ""}`}
              >
                <div className="col gap-8">
                  <div className="row gap-8 wrap" style={{ alignItems: "center" }}>
                    <span className="chip">{typeKey ? t(typeKey) : ans.type}</span>
                    <span className="muted">
                      {ans.points_awarded != null ? `${ans.points_awarded} / ` : ""}
                      {ans.max_points} {t("q.pointsShort")}
                    </span>
                  </div>
                  <strong>{ans.question_text}</strong>
                  {ans.text && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{ans.text}</p>}
                  {!ans.text && ans.variant_ids.length > 0 && (
                    <span className="muted">
                      {t("session.variantsSelected")}: {(ans.variant_texts?.length ? ans.variant_texts : ans.variant_ids).join(", ")}
                    </span>
                  )}
                  {!ans.text && ans.variant_ids.length === 0 && !hasVideo && (
                    <span className="muted">{t("session.answerEmpty")}</span>
                  )}
                </div>
                {hasVideo && answerId != null && ans.video && (
                  <VideoPlayer
                    answerId={answerId}
                    durationSeconds={ans.video.duration_seconds}
                    sizeBytes={ans.video.size}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Liveness checks + screenshots */}
      <div className="col gap-10">
        <h2>{t("session.livenessTitle")}</h2>
        <div className="panel">
          {livenessItems.length === 0 && <div className="panel-body muted">{t("session.livenessEmpty")}</div>}
          {livenessItems.map((item) => {
            const kindKey = LIVENESS_KIND_LABELS[item.kind];
            const noFacePct =
              item.metrics?.no_face_ratio != null ? `${Math.round(item.metrics.no_face_ratio * 100)}%` : "—";
            return (
              <div key={item.id} className="session-answer-row">
                <div className="col gap-10">
                  <div className="row gap-10 wrap" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <div className="row gap-8 wrap" style={{ alignItems: "center" }}>
                      <strong>{kindKey ? t(kindKey) : item.kind}</strong>
                      <span className={`status-pill ${item.passed ? "risk-low" : "risk-high"}`}>
                        <span className="dot" />
                        {item.passed ? t("session.livenessPassed") : t("session.livenessFailed")}
                      </span>
                    </div>
                    <span className="muted">{formatTs(item.created_at)}</span>
                  </div>

                  <div className="liveness-metrics-row">
                    <span className="chip">
                      {t("session.metrics.noFaceRatio")}: {noFacePct}
                    </span>
                    <span className="chip">
                      {t("session.metrics.maxFaces")}: {item.metrics?.max_faces ?? "—"}
                    </span>
                    <span className="chip">
                      {t("session.metrics.blinks")}: {item.metrics?.blinks ?? "—"}
                    </span>
                    <span className="chip">
                      {t("session.metrics.headTurns")}: {item.metrics?.head_turns ?? "—"}
                    </span>
                  </div>

                  {item.challenge_steps && item.challenge_steps.length > 0 && (
                    <div className="row gap-8 wrap">
                      {item.challenge_steps.map((s, idx) => {
                        const stepKey = CHALLENGE_STEP_LABELS[s];
                        return (
                          <span key={`${s}-${idx}`} className="chip">
                            {idx + 1}. {stepKey ? t(stepKey) : s}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {item.screenshot_urls && item.screenshot_urls.length > 0 && (
                    <div className="col gap-6">
                      <span className="field-label">{t("session.screenshots")}</span>
                      <div className="liveness-shots">
                        {item.screenshot_urls.map((rawUrl, idx) => {
                          const src = resolveUploadUrl(rawUrl);
                          return (
                            <a key={`${src}-${idx}`} href={src} target="_blank" rel="noreferrer">
                              <img
                                className="liveness-shot"
                                src={src}
                                alt={`${item.kind} #${idx + 1}`}
                                loading="lazy"
                              />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fraud log */}
      <div className="col gap-10">
        <h2>{t("session.fraudTitle")}</h2>
        <div className="panel">
          {session.events.length === 0 && <div className="panel-body muted">{t("session.fraudEmpty")}</div>}
          {session.events.map((ev, idx) => {
            const labelKey = FRAUD_LABELS[ev.type];
            const payloadEntries = ev.payload ? Object.entries(ev.payload) : [];
            return (
              <div key={`${ev.type}-${ev.ts}-${idx}`} className="fraud-row">
                <div className="col gap-4">
                  <strong>{labelKey ? t(labelKey) : ev.type}</strong>
                  <span className="muted">{formatTs(ev.ts)}</span>
                  {payloadEntries.length > 0 && (
                    <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                      {JSON.stringify(ev.payload)}
                    </span>
                  )}
                </div>
                <span className="chip">
                  {t("session.fraudWeight")}: +{ev.weight}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
