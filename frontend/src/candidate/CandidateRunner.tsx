import { useEffect, useRef, useState } from "react";
import { sessionApi, type FraudEventInput, type SessionState, type SessionStatus } from "../api/session";
import { useI18n } from "../i18n";
import { CandidateEnd } from "./CandidateEnd";
import { debounce } from "./debounce";
import { attachUnloadFlush, EventBatcher, scheduleFlush } from "./eventBatcher";
import { FraudTracker } from "./fraudTracker";
import { deadlineFrom, formatClock, progressPercent, secondsUntil } from "./timer";
import { TypingTracker } from "./typingTracker";

const EVENT_FLUSH_MS = 5000;
const HEARTBEAT_MS = 15000;
const AUTOSAVE_DEBOUNCE_MS = 800;

export function CandidateRunner({ sessionToken, initial }: { sessionToken: string; initial: SessionState }) {
  const { t } = useI18n();
  const [session, setSession] = useState(initial);
  const [deadline, setDeadline] = useState(() => deadlineFrom(initial.current?.time_left_seconds ?? 0));
  const [remaining, setRemaining] = useState(initial.current?.time_left_seconds ?? 0);
  const [answerText, setAnswerText] = useState(initial.saved_answer?.text ?? "");
  const [answerVariants, setAnswerVariants] = useState<number[]>(initial.saved_answer?.variant_ids ?? []);
  const [saveError, setSaveError] = useState(false);
  const [finished, setFinished] = useState<SessionStatus | null>(
    initial.status !== "in_progress" ? initial.status : null,
  );

  const batcherRef = useRef(new EventBatcher());
  const fraudRef = useRef(new FraudTracker());
  const typingRef = useRef(new TypingTracker());
  const advancingRef = useRef(false);
  const saveRef = useRef(
    debounce((questionId: number, payload: { text?: string; variant_ids?: number[] }) => {
      void sessionApi.saveAnswer(sessionToken, questionId, payload).then((res) => setSaveError(!res.ok));
    }, AUTOSAVE_DEBOUNCE_MS),
  );

  // Ask for fullscreen once the test actually starts.
  useEffect(() => {
    if (finished) return;
    void document.documentElement.requestFullscreen?.().catch(() => {});
  }, [finished]);

  // Anti-fraud listeners: fullscreen exit, tab/window switch, blocked paste/copy/contextmenu.
  useEffect(() => {
    if (finished) return;
    const batcher = batcherRef.current;
    const tracker = fraudRef.current;

    function onFullscreenChange() {
      const event = tracker.setFullscreen(document.fullscreenElement != null);
      if (event) batcher.push(event);
    }
    function onVisibilityChange() {
      const event = tracker.onVisibilityChange(document.hidden);
      if (event) batcher.push(event);
    }
    function onBlur() {
      batcher.push(tracker.onBlur());
    }
    function onPaste(e: ClipboardEvent) {
      e.preventDefault();
      batcher.push(tracker.onPaste());
    }
    function onCopy(e: ClipboardEvent) {
      e.preventDefault();
      batcher.push(tracker.onCopy());
    }
    function onContextMenu(e: MouseEvent) {
      e.preventDefault();
      batcher.push(tracker.onContextMenu());
    }

    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onBlur);
    document.addEventListener("paste", onPaste);
    document.addEventListener("copy", onCopy);
    document.addEventListener("contextmenu", onContextMenu);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("contextmenu", onContextMenu);
    };
  }, [finished]);

  // Flush queued anti-fraud events every 5s and right before unload.
  useEffect(() => {
    function flush() {
      if (batcherRef.current.isEmpty()) return;
      const batch = batcherRef.current.takeBatch() as FraudEventInput[];
      void sessionApi.sendEvents(sessionToken, batch);
    }
    const stop = scheduleFlush(flush, EVENT_FLUSH_MS);
    const unloadCleanup = attachUnloadFlush(flush);
    return () => {
      stop();
      unloadCleanup();
    };
  }, [sessionToken]);

  // Heartbeat keeps the session alive and re-syncs the server clock.
  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => {
      void sessionApi.heartbeat(sessionToken).then((res) => {
        if (!res.ok) return;
        if (res.data.status !== "in_progress") return setFinished(res.data.status);
        setRemaining(res.data.time_left_seconds);
        setDeadline(deadlineFrom(res.data.time_left_seconds));
      });
    }, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [sessionToken, finished]);

  // Per-second countdown; auto-advances once the server-driven deadline passes.
  useEffect(() => {
    if (finished || !session.current?.question) return;
    const id = setInterval(() => {
      const left = secondsUntil(deadline);
      setRemaining(left);
      if (left <= 0) void advance();
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline, finished, session.current?.question?.id]);

  // Reset per-question state (typing analysis, answer draft) when the question changes.
  useEffect(() => {
    typingRef.current.reset((session.saved_answer?.text ?? "").length);
    setAnswerText(session.saved_answer?.text ?? "");
    setAnswerVariants(session.saved_answer?.variant_ids ?? []);
    setSaveError(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.current?.question?.id]);

  async function advance() {
    if (advancingRef.current) return;
    advancingRef.current = true;
    saveRef.current.flush();
    const res = await sessionApi.advance(sessionToken);
    advancingRef.current = false;
    if (!res.ok) return;
    const next = res.data;
    if (next.status !== "in_progress" || !next.current?.question) {
      const submitted = await sessionApi.submit(sessionToken);
      setFinished(submitted.ok ? submitted.data.status : "submitted");
      return;
    }
    setSession(next);
    setRemaining(next.current.time_left_seconds);
    setDeadline(deadlineFrom(next.current.time_left_seconds));
  }

  function selectSingle(variantId: number) {
    const questionId = session.current?.question?.id;
    if (!questionId) return;
    setAnswerVariants([variantId]);
    saveRef.current.call(questionId, { variant_ids: [variantId] });
  }

  function toggleMultiple(variantId: number) {
    const questionId = session.current?.question?.id;
    if (!questionId) return;
    const next = answerVariants.includes(variantId)
      ? answerVariants.filter((id) => id !== variantId)
      : [...answerVariants, variantId];
    setAnswerVariants(next);
    saveRef.current.call(questionId, { variant_ids: next });
  }

  function onOpenChange(value: string) {
    const questionId = session.current?.question?.id;
    setAnswerText(value);
    const signal = typingRef.current.onTextChange(value);
    if (signal) batcherRef.current.push({ type: signal.type, ts: new Date().toISOString(), payload: signal.payload });
    if (!questionId) return;
    saveRef.current.call(questionId, { text: value });
  }

  function onOpenKeydown() {
    const signal = typingRef.current.onKeydown(performance.now());
    if (signal) batcherRef.current.push({ type: signal.type, ts: new Date().toISOString(), payload: signal.payload });
  }

  if (finished) return <CandidateEnd status={finished} />;

  const question = session.current?.question;
  if (!question) return <span className="muted">{t("common.loading")}</span>;

  return (
    <div className="col gap-20">
      <div className="runner-head">
        <span className="eyebrow">{session.assessment_title}</span>
        <span className={`runner-timer${remaining <= 30 ? " is-low" : ""}`}>{formatClock(remaining)}</span>
      </div>
      <div className="progress-track">
        <span
          className="progress-fill"
          style={{ width: `${progressPercent(session.progress.answered, session.progress.total)}%` }}
        />
      </div>
      <span className="muted">
        {t("candidate.runner.question")} {session.progress.answered + 1} {t("candidate.runner.of")} {session.progress.total}
      </span>
      <div className="panel">
        <div className="panel-body">
          <p>{question.text}</p>
          {question.type === "single" &&
            question.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`variant-option${answerVariants[0] === v.id ? " is-on" : ""}`}
                onClick={() => selectSingle(v.id)}
              >
                {v.text}
              </button>
            ))}
          {question.type === "multiple" &&
            question.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`variant-option${answerVariants.includes(v.id) ? " is-on" : ""}`}
                onClick={() => toggleMultiple(v.id)}
              >
                {v.text}
              </button>
            ))}
          {question.type === "open" && (
            <textarea
              className="input textarea"
              value={answerText}
              placeholder={t("candidate.runner.openPlaceholder")}
              onChange={(e) => onOpenChange(e.target.value)}
              onKeyDown={onOpenKeydown}
            />
          )}
          {saveError && <span className="field-error">{t("candidate.runner.saveError")}</span>}
        </div>
      </div>
      <button className="btn btn-mint btn-lg" onClick={() => void advance()}>
        {t("candidate.runner.next")}
      </button>
      <span className="field-hint">{t("candidate.runner.fullscreenHint")}</span>
    </div>
  );
}
