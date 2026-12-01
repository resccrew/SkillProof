// Pure helpers for evaluating liveness metrics, picking a MediaRecorder MIME
// type, and formatting video metadata in HR views.
import type { LivenessMetrics } from "../../api/session";

const DEFAULT_MAX_NO_FACE_RATIO = 0.4;

export function evaluateLivenessMetrics(
  metrics: LivenessMetrics,
  maxNoFaceRatio = DEFAULT_MAX_NO_FACE_RATIO,
): boolean {
  return metrics.max_faces === 1 && metrics.no_face_ratio <= maxNoFaceRatio;
}

const PREFERRED_WEBM_MIMES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function selectWebmMimeType(isTypeSupported: (mime: string) => boolean): string {
  for (const mime of PREFERRED_WEBM_MIMES) {
    if (isTypeSupported(mime)) return mime;
  }
  return "video/webm";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
