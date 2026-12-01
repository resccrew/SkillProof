import { useEffect, useRef, useState } from "react";
import {
  sessionApi,
  type FraudEventInput,
  type LivenessChallengeResponse,
} from "../api/session";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";
import { BlinkDetector } from "./liveness/blink";
import { ChallengeTracker, type ChallengeStep } from "./liveness/challenge";
import { FaceAggregator } from "./liveness/faceAggregate";
import {
  captureAndUploadSnapshot,
  type FaceLandmarkerInstance,
} from "./liveness/faceLandmarker";
import { extractFaceResult } from "./liveness/faceResult";
import { HeadTurnTracker } from "./liveness/headTurn";
import { MouthOpenDetector } from "./liveness/mouth";
import { formatClock } from "./timer";

type ChallengePhase = "loading" | "active" | "passed" | "failed";

const STEP_LABELS: Record<ChallengeStep, MessageKey> = {
  blink: "candidate.liveness.step.blink",
  turn_left: "candidate.liveness.step.turn_left",
  turn_right: "candidate.liveness.step.turn_right",
  open_mouth: "candidate.liveness.step.open_mouth",
};

export function LivenessChallenge({
  sessionToken,
  stream,
  cameraDenied,
  landmarker,
  modelError,
  onFraudEvent,
  onComplete,
}: {
  sessionToken: string;
  stream: MediaStream | null;
  cameraDenied: boolean;
  landmarker: FaceLandmarkerInstance | null;
  modelError: boolean;
  onFraudEvent: (event: FraudEventInput) => void;
  onComplete: () => void;
}) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<ChallengePhase>("loading");
  const [challenge, setChallenge] = useState<LivenessChallengeResponse | null>(null);
  const [stepsDone, setStepsDone] = useState<ChallengeStep[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [faceWarning, setFaceWarning] = useState<"no_face" | "multiple_faces" | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const submittedRef = useRef(false);
  const trackerRef = useRef<ChallengeTracker | null>(null);
  const blinkRef = useRef(new BlinkDetector());
  const headRef = useRef(new HeadTurnTracker());
  const mouthRef = useRef(new MouthOpenDetector());
  const aggRef = useRef(new FaceAggregator());

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => {});
    }
  }, [stream]);

  // Request a server-issued random challenge on mount.
  useEffect(() => {
    let cancelled = false;
    void sessionApi.requestLivenessChallenge(sessionToken).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setPhase("failed");
        return;
      }
      setChallenge(res.data);
      setSecondsLeft(res.data.expires_in);
      trackerRef.current = new ChallengeTracker(res.data.steps);
      setPhase("active");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  async function finalize(passed: boolean, activeChallenge: LivenessChallengeResponse | null) {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setPhase(passed ? "passed" : "failed");

    const screenshotKeys: string[] = [];
    if (videoRef.current && stream) {
      const key = await captureAndUploadSnapshot(sessionToken, "video", videoRef.current);
      if (key) screenshotKeys.push(key);
    }

    const metrics = {
      no_face_ratio: aggRef.current.noFaceRatio,
      max_faces: aggRef.current.maxFacesSeen,
      blinks: blinkRef.current.count,
      head_turns: headRef.current.count,
    };

    if (activeChallenge) {
      await sessionApi.submitLiveness(sessionToken, {
        kind: "challenge",
        passed,
        metrics,
        challenge_id: activeChallenge.challenge_id,
        steps_done: trackerRef.current?.stepsDone ?? [],
        screenshot_keys: screenshotKeys,
      });
    }

    if (!passed) {
      onFraudEvent({
        type: "liveness_failed",
        ts: new Date().toISOString(),
        payload: {
          reason: cameraDenied ? "camera_denied" : modelError ? "model_error" : "timeout_or_incomplete",
        },
      });
    }
  }

  // Countdown timer for the challenge expiry window.
  useEffect(() => {
    if (phase !== "active" || !challenge) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void finalize(false, challenge);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, challenge]);

  // Run MediaPipe face landmarker loop while challenge is active.
  useEffect(() => {
    if (phase !== "active" || !challenge || !landmarker || !stream) return;
    let lastTs = 0;

    const id = setInterval(() => {
      const video = videoRef.current;
      const tracker = trackerRef.current;
      if (!video || !tracker || video.readyState < 2) return;

      const now = Math.max(lastTs + 1, Math.round(performance.now()));
      lastTs = now;

      let raw;
      try {
        raw = landmarker.detectForVideo(video, now);
      } catch {
        return;
      }

      const res = extractFaceResult(raw);
      const faceEvt = aggRef.current.addFrame(res.faceCount);
      if (faceEvt) {
        onFraudEvent({ type: faceEvt.type, ts: new Date().toISOString() });
      }
      if (res.faceCount === 0) setFaceWarning("no_face");
      else if (res.faceCount > 1) setFaceWarning("multiple_faces");
      else setFaceWarning(null);

      if (res.faceCount !== 1) return;

      let advanced = false;
      if (blinkRef.current.update({ eyeBlinkLeft: res.eyeBlinkLeft, eyeBlinkRight: res.eyeBlinkRight })) {
        advanced = tracker.onDetected("blink") || advanced;
      }
      const turn = headRef.current.update(res.yaw);
      if (turn) {
        advanced = tracker.onDetected(turn) || advanced;
      }
      if (mouthRef.current.update({ jawOpen: res.jawOpen })) {
        advanced = tracker.onDetected("open_mouth") || advanced;
      }

      if (advanced) {
        setStepsDone(tracker.stepsDone);
        if (tracker.isComplete) {
          void finalize(true, challenge);
        }
      }
    }, 150);

    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, challenge, landmarker, stream]);

  const unavailable = cameraDenied || modelError;

  return (
    <div className="panel">
      <div className="panel-body">
        <div className="runner-head">
          <div className="col gap-4">
            <h2 className="page-title">{t("candidate.liveness.challengeTitle")}</h2>
            <span className="page-sub">{t("candidate.liveness.challengeSub")}</span>
          </div>
          {phase === "active" && (
            <span className={`runner-timer${secondsLeft <= 15 ? " is-low" : ""}`}>
              {formatClock(secondsLeft)}
            </span>
          )}
        </div>

        <div className="video-stage">
          <video ref={videoRef} autoPlay muted playsInline />
        </div>

        {cameraDenied && <div className="form-error">{t("candidate.liveness.cameraDenied")}</div>}
        {modelError && !cameraDenied && <div className="form-warning">{t("candidate.liveness.modelError")}</div>}
        {!unavailable && !landmarker && phase === "active" && (
          <span className="muted">{t("candidate.liveness.loadingModel")}</span>
        )}
        {faceWarning === "no_face" && <div className="form-warning">{t("candidate.liveness.noFace")}</div>}
        {faceWarning === "multiple_faces" && (
          <div className="form-error">{t("candidate.liveness.multipleFaces")}</div>
        )}

        {phase === "loading" && <span className="muted">{t("candidate.liveness.challengeLoading")}</span>}

        {challenge && (
          <div className="challenge-steps">
            {challenge.steps.map((step, idx) => {
              const isDone = idx < stepsDone.length;
              const isActive = phase === "active" && idx === stepsDone.length;
              return (
                <div
                  key={`${step}-${idx}`}
                  className={`challenge-step${isDone ? " is-done" : isActive ? " is-active" : ""}`}
                >
                  <span>{isDone ? "✓" : `${idx + 1}.`}</span>
                  <span>{t(STEP_LABELS[step])}</span>
                </div>
              );
            })}
          </div>
        )}

        {phase === "passed" && (
          <div className="col gap-12">
            <span className="field-hint">{t("candidate.liveness.challengePassed")}</span>
            <button type="button" className="btn btn-mint btn-lg" onClick={onComplete}>
              {t("candidate.liveness.challengeContinue")}
            </button>
          </div>
        )}

        {(phase === "failed" || (phase === "active" && unavailable)) && (
          <div className="col gap-12">
            <div className="form-warning">{t("candidate.liveness.challengeFailed")}</div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                void finalize(false, challenge).then(onComplete);
              }}
            >
              {t("candidate.liveness.challengeSkip")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
