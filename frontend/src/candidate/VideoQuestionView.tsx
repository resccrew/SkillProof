import { useEffect, useRef, useState } from "react";
import {
  sessionApi,
  uploadBlobWithRetry,
  type FraudEventInput,
  type SessionQuestion,
} from "../api/session";
import { useI18n } from "../i18n";
import { BlinkDetector } from "./liveness/blink";
import { evaluateLivenessMetrics, selectWebmMimeType } from "./liveness/evaluate";
import { FaceAggregator } from "./liveness/faceAggregate";
import {
  captureAndUploadSnapshot,
  type FaceLandmarkerInstance,
} from "./liveness/faceLandmarker";
import { extractFaceResult } from "./liveness/faceResult";
import { HeadTurnTracker } from "./liveness/headTurn";
import { formatClock } from "./timer";

type VideoPhase = "prep" | "recording" | "uploading" | "uploaded" | "error" | "no_camera" | "unsupported";

const PREP_SECONDS = 10;

export function VideoQuestionView({
  sessionToken,
  question,
  remainingSeconds,
  stream,
  cameraDenied,
  landmarker,
  modelError,
  onRetryCamera,
  onFraudEvent,
  onBusyChange,
  onRecordingStart,
}: {
  sessionToken: string;
  question: SessionQuestion;
  remainingSeconds: number;
  stream: MediaStream | null;
  cameraDenied: boolean;
  landmarker: FaceLandmarkerInstance | null;
  modelError: boolean;
  onRetryCamera: () => void;
  onFraudEvent: (event: FraudEventInput) => void;
  onBusyChange: (busy: boolean) => void;
  /** Called when recording begins, so the runner can start the server clock. */
  onRecordingStart?: () => void;
}) {
  const { t } = useI18n();
  const initialPrep = remainingSeconds > 15 ? PREP_SECONDS : Math.max(0, Math.min(5, remainingSeconds - 3));
  const [phase, setPhase] = useState<VideoPhase>(() => {
    if (typeof MediaRecorder === "undefined") return "unsupported";
    if (cameraDenied || !stream) return "no_camera";
    return initialPrep > 0 ? "prep" : "recording";
  });
  const [prepLeft, setPrepLeft] = useState(initialPrep);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [faceWarning, setFaceWarning] = useState<"no_face" | "multiple_faces" | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartMsRef = useRef<number>(0);
  const recordedBlobRef = useRef<{ blob: Blob; durationSeconds: number } | null>(null);
  const snapshotKeyRef = useRef<string | null>(null);
  const livenessSentRef = useRef(false);
  const blinkRef = useRef(new BlinkDetector());
  const headRef = useRef(new HeadTurnTracker());
  const aggRef = useRef(new FaceAggregator());

  useEffect(() => {
    onBusyChange(phase === "recording" || phase === "uploading");
  }, [phase, onBusyChange]);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => {});
    }
  }, [stream, phase]);

  // Recover from no_camera if the candidate grants permission via Retry.
  useEffect(() => {
    if (phase === "no_camera" && stream && !cameraDenied) {
      setPrepLeft(PREP_SECONDS);
      setPhase("prep");
    }
  }, [phase, stream, cameraDenied]);

  // Preparation countdown before recording starts automatically.
  useEffect(() => {
    if (phase !== "prep") return;
    if (prepLeft <= 0) {
      startRecording();
      return;
    }
    const id = setInterval(() => {
      setPrepLeft((cur) => {
        if (cur <= 1) {
          clearInterval(id);
          startRecording();
          return 0;
        }
        return cur - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, prepLeft]);

  // Auto-stop recording when the server-driven question timer hits 1 s so upload
  // and confirm complete within the 15 s grace window.
  useEffect(() => {
    if (phase === "recording" && remainingSeconds <= 1) {
      stopRecording();
    }
  }, [phase, remainingSeconds]);

  // Visible elapsed recording timer.
  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => {
      setElapsedSeconds(Math.max(1, Math.round((Date.now() - recordStartMsRef.current) / 1000)));
    }, 500);
    return () => clearInterval(id);
  }, [phase]);

  // Capture one "video" snapshot 2 seconds into recording.
  useEffect(() => {
    if (phase !== "recording" || !stream) return;
    const id = setTimeout(() => {
      if (videoRef.current && !snapshotKeyRef.current) {
        void captureAndUploadSnapshot(sessionToken, "video", videoRef.current).then((key) => {
          if (key) snapshotKeyRef.current = key;
        });
      }
    }, 2000);
    return () => clearTimeout(id);
  }, [phase, stream, sessionToken]);

  // Passive MediaPipe liveness tracking during video recording.
  useEffect(() => {
    if (phase !== "recording" || !landmarker || !stream) return;
    let lastTs = 0;
    const id = setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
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
      if (faceEvt) onFraudEvent({ type: faceEvt.type, ts: new Date().toISOString() });

      if (res.faceCount === 0) setFaceWarning("no_face");
      else if (res.faceCount > 1) setFaceWarning("multiple_faces");
      else setFaceWarning(null);

      if (res.faceCount === 1) {
        blinkRef.current.update({ eyeBlinkLeft: res.eyeBlinkLeft, eyeBlinkRight: res.eyeBlinkRight });
        headRef.current.update(res.yaw);
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase, landmarker, stream, onFraudEvent]);

  // Stop MediaRecorder cleanly if the component unmounts mid-recording.
  useEffect(
    () => () => {
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
    },
    [],
  );

  async function submitVideoSectionLiveness() {
    if (livenessSentRef.current) return;
    livenessSentRef.current = true;
    const metrics = {
      no_face_ratio: aggRef.current.noFaceRatio,
      max_faces: aggRef.current.maxFacesSeen,
      blinks: blinkRef.current.count,
      head_turns: headRef.current.count,
    };
    const passed = landmarker ? evaluateLivenessMetrics(metrics) : false;
    await sessionApi.submitLiveness(sessionToken, {
      kind: "video_section",
      passed,
      metrics,
      screenshot_keys: snapshotKeyRef.current ? [snapshotKeyRef.current] : [],
    });
  }

  async function uploadAndConfirm(blob: Blob, durationSeconds: number) {
    setPhase("uploading");
    const presign = await sessionApi.presignVideo(sessionToken, {
      question_id: question.id,
      content_type: "video/webm",
      size: blob.size,
    });
    if (!presign.ok) {
      setPhase("error");
      return;
    }
    const uploaded = await uploadBlobWithRetry(presign.data.upload_url, blob, presign.data.headers, {
      maxRetries: 3,
    });
    if (!uploaded.ok) {
      setPhase("error");
      return;
    }
    const confirmed = await sessionApi.confirmVideo(sessionToken, presign.data.answer_id, {
      duration_seconds: Math.max(1, durationSeconds),
    });
    if (!confirmed.ok) {
      setPhase("error");
      return;
    }
    setPhase("uploaded");
  }

  function startRecording() {
    if (!stream) {
      setPhase("no_camera");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setPhase("unsupported");
      return;
    }
    const mimeType = selectWebmMimeType((m) => MediaRecorder.isTypeSupported(m));
    chunksRef.current = [];
    recordStartMsRef.current = Date.now();
    setElapsedSeconds(0);
    onRecordingStart?.();

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType });
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const durationSeconds = Math.max(1, Math.round((Date.now() - recordStartMsRef.current) / 1000));
      const blob = new Blob(chunksRef.current, { type: "video/webm" });
      recordedBlobRef.current = { blob, durationSeconds };
      void submitVideoSectionLiveness();
      void uploadAndConfirm(blob, durationSeconds);
    };

    recorderRef.current = recorder;
    recorder.start(1000);
    setPhase("recording");
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.stop();
    }
  }

  function retryUpload() {
    if (!recordedBlobRef.current) return;
    void uploadAndConfirm(recordedBlobRef.current.blob, recordedBlobRef.current.durationSeconds);
  }

  return (
    <div className="col gap-16">
      {phase === "unsupported" && <div className="form-error">{t("candidate.video.unsupported")}</div>}

      {phase === "no_camera" && (
        <div className="col gap-12">
          <div className="form-error">{t("candidate.liveness.cameraDenied")}</div>
          <div>
            <button type="button" className="btn btn-primary" onClick={onRetryCamera}>
              {t("candidate.video.retryCamera")}
            </button>
          </div>
        </div>
      )}

      {phase !== "unsupported" && phase !== "no_camera" && (
        <div className="video-stage">
          <video ref={videoRef} autoPlay muted playsInline />
          {phase === "recording" && (
            <span className="video-stage-badge">
              <span className="rec-dot" />
              {t("candidate.video.recording")} · {formatClock(elapsedSeconds)}
            </span>
          )}
        </div>
      )}

      {modelError && <div className="form-warning">{t("candidate.liveness.modelError")}</div>}
      {faceWarning === "no_face" && <div className="form-warning">{t("candidate.liveness.noFace")}</div>}
      {faceWarning === "multiple_faces" && <div className="form-error">{t("candidate.liveness.multipleFaces")}</div>}

      {phase === "prep" && (
        <div className="col gap-10">
          <div className="row gap-12" style={{ alignItems: "center" }}>
            <span className="field-label">{t("candidate.video.prepTitle")}:</span>
            <span className="prep-countdown">{prepLeft}s</span>
          </div>
          <span className="field-hint">{t("candidate.video.prepHint")}</span>
          <div>
            <button type="button" className="btn btn-primary" onClick={startRecording}>
              {t("candidate.video.startNow")}
            </button>
          </div>
        </div>
      )}

      {phase === "recording" && (
        <div>
          <button type="button" className="btn btn-primary" onClick={stopRecording}>
            {t("candidate.video.stop")}
          </button>
        </div>
      )}

      {phase === "uploading" && <span className="muted">{t("candidate.video.uploading")}</span>}
      {phase === "uploaded" && <span className="field-hint">{t("candidate.video.uploaded")}</span>}

      {phase === "error" && (
        <div className="col gap-10">
          <div className="form-error">{t("candidate.video.uploadError")}</div>
          <div>
            <button type="button" className="btn btn-primary" onClick={retryUpload}>
              {t("candidate.video.retryUpload")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
