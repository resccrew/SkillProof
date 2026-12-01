// Flattens a raw MediaPipe FaceLandmarkerResult into the plain values the
// rest of the liveness pipeline (blink/mouth/headTurn detectors, the frame
// aggregator) consumes. The shape here is a subset of
// `@mediapipe/tasks-vision`'s FaceLandmarkerResult, kept narrow on purpose so
// this stays testable without the camera or the wasm model.

import { computeYaw, type Point } from "./headTurn";

export type Category = { categoryName: string; score: number };
export type FaceLandmarkerLikeResult = {
  faceLandmarks: Point[][];
  faceBlendshapes: { categories: Category[] }[];
};

export type FaceResult = {
  faceCount: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  jawOpen: number;
  yaw: number | null;
};

function score(categories: Category[] | undefined, name: string): number {
  return categories?.find((c) => c.categoryName === name)?.score ?? 0;
}

export function extractFaceResult(result: FaceLandmarkerLikeResult): FaceResult {
  const categories = result.faceBlendshapes[0]?.categories;
  const landmarks = result.faceLandmarks[0];
  return {
    faceCount: result.faceLandmarks.length,
    eyeBlinkLeft: score(categories, "eyeBlinkLeft"),
    eyeBlinkRight: score(categories, "eyeBlinkRight"),
    jawOpen: score(categories, "jawOpen"),
    yaw: landmarks ? computeYaw(landmarks) : null,
  };
}
