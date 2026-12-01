import { useCallback, useEffect, useRef, useState } from "react";
import { sessionApi, type FraudEventInput, type SessionState, type SessionStatus } from "../api/session";
import { useI18n } from "../i18n";
import { CandidateEnd } from "./CandidateEnd";
import { debounce } from "./debounce";
import { attachUnloadFlush, EventBatcher, scheduleFlush } from "./eventBatcher";
import { FraudTracker } from "./fraudTracker";
import { LivenessChallenge } from "./LivenessChallenge";
import { BlinkDetector } from "./liveness/blink";
import { evaluateLivenessMetrics } from "./liveness/evaluate";
import { FaceAggregator } from "./liveness/faceAggregate";
import {
  captureAndUploadSnapshot,
  loadFaceLandmarker,
  type FaceLandmarkerInstance,
} from "./liveness/faceLandmarker";
import { extractFaceResult } from "./liveness/faceResult";
import { HeadTurnTracker } from "./liveness/headTurn";
import { deadlineFrom, formatClock, progressPercent, secondsUntil } from "./timer";
import { TypingTracker } from "./typingTracker";
import { VideoQuestionView } from "./VideoQuestionView";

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

  // Sprint 4: camera stream, MediaPipe FaceLandmarker, pre-video challenge & video busy state.
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [landmarker, setLandmarker] = useState<FaceLandmarkerInstance | null>(null);
  const [modelError, setModelError] = useState(false);
  const [challengedSections, setChallengedSections] = useState<Record<number, boolean>>({});
  const [videoBusy, setVideoBusy] = useState(false);
  // The video question clock stays frozen (server and client) until recording starts.
  const videoClockStartedRef = useRef<number | null>(null);

  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const startLivenessDoneRef = useRef(false);
  const passiveAggRef = useRef(new FaceAggregator());

  const batcherRef = useRef(new EventBatcher());
  const fraudRef = useRef(new FraudTracker());
  const typingRef = useRef(new TypingTracker());
  const advancingRef = useRef(false);
  const saveRef = useRef(
    debounce((questionId: number, payload: { text?: string; variant_ids?: number[] }) => {
      void sessionApi.saveAnswer(sessionToken, questionId, payload).then((res) => setSaveError(!res.ok));
    }, AUTOSAVE_DEBOUNCE_MS),
  );

  const pushFraudEvent = useCallback((event: FraudEventInput) => {
    batcherRef.current.push(event);
  }, []);

  const acquireCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraDenied(true);
      return;
    }
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = next;
      setStream(next);
      setCameraDenied(false);
    } catch {
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        streamRef.current = videoOnly;
        setStream(videoOnly);
        setCameraDenied(false);
      } catch {
        setStream(null);
        setCameraDenied(true);
      }
    }
  }, []);

  // Acquire camera + load MediaPipe FaceLandmarker when the runner starts.
  useEffect(() => {
    if (finished) return;
    let cancelled = false;
    let loadedInstance: FaceLandmarkerInstance | null = null;

    void acquireCamera();
    void loadFaceLandmarker().then((res) => {
      if (cancelled) {
        if (res.ok) res.landmarker.close();
        return;
      }
      if (res.ok) {
        loadedInstance = res.landmarker;
        setLandmarker(res.landmarker);
        setModelError(false);
      } else {
        setModelError(true);
      }
    });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setStream(null);
      loadedInstance?.close();
    };
  }, [finished, acquireCamera]);

  // Attach shared camera stream to the hidden background video element.
  useEffect(() => {
    if (bgVideoRef.current && stream) {
      bgVideoRef.current.srcObject = stream;
      void bgVideoRef.current.play().catch(() => {});
    }
  }, [stream]);

  // Run one-shot liveness check at test start (kind: "start") + upload start snapshot.
  useEffect(() => {
    if (finished || startLivenessDoneRef.current) return;

    if (cameraDenied || modelError) {
      startLivenessDoneRef.current = true;
      void sessionApi.submitLiveness(sessionToken, {
        kind: "start",
        passed: false,
        metrics: { no_face_ratio: 1, max_faces: 0, blinks: 0, head_turns: 0 },
        screenshot_keys: [],
      });
      return;
    }

    if (!stream || !landmarker) return;
    startLivenessDoneRef.current = true;

    let cancelled = false;
    const agg = new FaceAggregator();
    const blink = new BlinkDetector();
    const head = new HeadTurnTracker();
    let samples = 0;
    let lastTs = 0;

    const id = setInterval(() => {
      if (cancelled) return;
      const video = bgVideoRef.current;
      if (video && video.readyState >= 2) {
        const now = Math.max(lastTs + 1, Math.round(performance.now()));
        lastTs = now;
        try {
          const raw = landmarker.detectForVideo(video, now);
          const res = extractFaceResult(raw);
          const evt = agg.addFrame(res.faceCount);
          if (evt) pushFraudEvent({ type: evt.type, ts: new Date().toISOString() });
          if (res.faceCount === 1) {
            blink.update({ eyeBlinkLeft: res.eyeBlinkLeft, eyeBlinkRight: res.eyeBlinkRight });
            head.update(res.yaw);
          }
        } catch {
          // ignore transient detection errors
        }
      }
      samples += 1;
      if (samples >= 8) {
        clearInterval(id);
        void (async () => {
          const keys: string[] = [];
          if (bgVideoRef.current) {
            const key = await captureAndUploadSnapshot(sessionToken, "start", bgVideoRef.current);
            if (key) keys.push(key);
          }
          const metrics = {
            no_face_ratio: agg.noFaceRatio,
            max_faces: agg.maxFacesSeen,
            blinks: blink.count,
            head_turns: head.count,
          };
          await sessionApi.submitLiveness(sessionToken, {
            kind: "start",
            passed: evaluateLivenessMetrics(metrics),
            metrics,
            screenshot_keys: keys,
          });
        })();
      }
    }, 250);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [finished, stream, landmarker, cameraDenied, modelError, sessionToken, pushFraudEvent]);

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

  const currentSection = session.sections.find((s) => s.id === session.current?.section_id);
  const question = session.current?.question ?? null;
  const isVideoQuestion = Boolean(question && (question.type === "video" || currentSection?.kind === "video"));
  const needsChallenge = Boolean(
    isVideoQuestion && session.current?.section_id != null && !challengedSections[session.current.section_id],
  );

  // Passive face-presence monitoring during written questions (1 fps).
  useEffect(() => {
    if (finished || isVideoQuestion || needsChallenge || !stream || !landmarker) return;
    let lastTs = 0;
    const id = setInterval(() => {
      const video = bgVideoRef.current;
      if (!video || video.readyState < 2) return;
      const now = Math.max(lastTs + 1, Math.round(performance.now()));
      lastTs = now;
      try {
        const raw = landmarker.detectForVideo(video, now);
        const res = extractFaceResult(raw);
        const evt = passiveAggRef.current.addFrame(res.faceCount);
        if (evt) pushFraudEvent({ type: evt.type, ts: new Date().toISOString() });
      } catch {
        // ignore transient detection errors
      }
    }, 1000);
    return () => clearInterval(id);
  }, [finished, isVideoQuestion, needsChallenge, stream, landmarker, pushFraudEvent]);

  // Per-second countdown; auto-advances once the server-driven deadline passes
  // (deferred while a video answer is still stopping/uploading).
  useEffect(() => {
    if (finished || !session.current?.question) return;
    const id = setInterval(() => {
      const qid = session.current?.question?.id ?? null;
      if (isVideoQuestion && videoClockStartedRef.current !== qid) return;
      const left = secondsUntil(deadline);
      setRemaining(left);
      if (left <= 0 && !videoBusy) void advance();
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline, finished, session.current?.question?.id, videoBusy, isVideoQuestion]);

  // Reset per-question state (typing analysis, answer draft) when the question changes.
  useEffect(() => {
    typingRef.current.reset((session.saved_answer?.text ?? "").length);
    setAnswerText(session.saved_answer?.text ?? "");
    setAnswerVariants(session.saved_answer?.variant_ids ?? []);
    setSaveError(false);
    setVideoBusy(false);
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

  async function startVideoClock(questionId: number) {
    const res = await sessionApi.startVideo(sessionToken, { question_id: questionId });
    if (!res.ok || !res.data.current) return;
    videoClockStartedRef.current = questionId;
    setRemaining(res.data.current.time_left_seconds);
    setDeadline(deadlineFrom(res.data.current.time_left_seconds));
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

  if (!question) return <span className="muted">{t("common.loading")}</span>;

  const sectionId = session.current?.section_id;

  return (
    <div className="col gap-20">
      <video ref={bgVideoRef} className="liveness-hidden-video" autoPlay muted playsInline />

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

      {needsChallenge && sectionId != null ? (
        <LivenessChallenge
          sessionToken={sessionToken}
          stream={stream}
          cameraDenied={cameraDenied}
          landmarker={landmarker}
          modelError={modelError}
          onFraudEvent={pushFraudEvent}
          onComplete={() => setChallengedSections((prev) => ({ ...prev, [sectionId]: true }))}
        />
      ) : (
        <>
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
              {isVideoQuestion && (
                <VideoQuestionView
                  key={question.id}
                  sessionToken={sessionToken}
                  question={question}
                  remainingSeconds={remaining}
                  stream={stream}
                  cameraDenied={cameraDenied}
                  landmarker={landmarker}
                  modelError={modelError}
                  onRetryCamera={() => void acquireCamera()}
                  onFraudEvent={pushFraudEvent}
                  onBusyChange={setVideoBusy}
                  onRecordingStart={() => void startVideoClock(question.id)}
                />
              )}
              {saveError && <span className="field-error">{t("candidate.runner.saveError")}</span>}
            </div>
          </div>
          <button
            className="btn btn-mint btn-lg"
            disabled={videoBusy}
            onClick={() => void advance()}
          >
            {t("candidate.runner.next")}
          </button>
        </>
      )}
      <span className="field-hint">{t("candidate.runner.fullscreenHint")}</span>
    </div>
  );
}
