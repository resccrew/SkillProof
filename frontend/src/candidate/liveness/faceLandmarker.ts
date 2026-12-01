// Lazy wrapper around @mediapipe/tasks-vision FaceLandmarker plus JPEG
// snapshot capture/upload helpers. Kept isolated from the pure detectors so
// unit tests never need WebGL, WASM, or a camera.
import { sessionApi, uploadBlobWithRetry } from "../../api/session";
import type { FaceLandmarkerLikeResult } from "./faceResult";

export const DEFAULT_FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
export const DEFAULT_MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";

export function getFaceModelUrl(): string {
  const configured = import.meta.env.VITE_FACE_MODEL_URL as string | undefined;
  return configured && configured.trim() ? configured.trim() : DEFAULT_FACE_MODEL_URL;
}

export function getMediapipeWasmUrl(): string {
  const configured = import.meta.env.VITE_MEDIAPIPE_WASM_URL as string | undefined;
  return configured && configured.trim() ? configured.trim() : DEFAULT_MEDIAPIPE_WASM_URL;
}

export type FaceLandmarkerInstance = {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceLandmarkerLikeResult;
  close(): void;
};

export type LoadLandmarkerResult =
  | { ok: true; landmarker: FaceLandmarkerInstance }
  | { ok: false; error: string };

export async function loadFaceLandmarker(): Promise<LoadLandmarkerResult> {
  try {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(getMediapipeWasmUrl());
    const modelAssetPath = getFaceModelUrl();

    const createWithDelegate = async (delegate: "GPU" | "CPU") =>
      vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: "VIDEO",
        outputFaceBlendshapes: true,
        numFaces: 2,
      });

    let landmarker: FaceLandmarkerInstance;
    try {
      landmarker = await createWithDelegate("GPU");
    } catch {
      landmarker = await createWithDelegate("CPU");
    }
    return { ok: true, landmarker };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "model_load_failed" };
  }
}

const MAX_SNAPSHOT_WIDTH = 640;

export async function captureVideoSnapshot(video: HTMLVideoElement): Promise<Blob | null> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const scale = vw > MAX_SNAPSHOT_WIDTH ? MAX_SNAPSHOT_WIDTH / vw : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.8);
  });
}

export async function captureAndUploadSnapshot(
  sessionToken: string,
  kind: "start" | "video",
  video: HTMLVideoElement,
): Promise<string | null> {
  const blob = await captureVideoSnapshot(video);
  if (!blob) return null;
  const presign = await sessionApi.presignLivenessScreenshot(sessionToken, { kind });
  if (!presign.ok) return null;
  const uploaded = await uploadBlobWithRetry(presign.data.upload_url, blob, presign.data.headers, { maxRetries: 2 });
  return uploaded.ok ? presign.data.key : null;
}
