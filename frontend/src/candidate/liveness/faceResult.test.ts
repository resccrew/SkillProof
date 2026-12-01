import { describe, expect, it } from "vitest";
import { extractFaceResult, type FaceLandmarkerLikeResult } from "./faceResult";

function makeLandmarks(noseX: number): FaceLandmarkerLikeResult["faceLandmarks"][number] {
  const arr = Array.from({ length: 455 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  arr[1] = { x: noseX, y: 0.5, z: 0 };
  arr[234] = { x: 0.2, y: 0.5, z: 0 };
  arr[454] = { x: 0.8, y: 0.5, z: 0 };
  return arr;
}

describe("extractFaceResult", () => {
  it("reports zero faces and null yaw when nothing was detected", () => {
    const result = extractFaceResult({ faceLandmarks: [], faceBlendshapes: [] });
    expect(result.faceCount).toBe(0);
    expect(result.yaw).toBeNull();
    expect(result.eyeBlinkLeft).toBe(0);
  });

  it("reports the number of detected faces", () => {
    const result = extractFaceResult({
      faceLandmarks: [makeLandmarks(0.5), makeLandmarks(0.5)],
      faceBlendshapes: [],
    });
    expect(result.faceCount).toBe(2);
  });

  it("pulls blendshape scores by category name from the first face", () => {
    const result = extractFaceResult({
      faceLandmarks: [makeLandmarks(0.5)],
      faceBlendshapes: [
        {
          categories: [
            { categoryName: "eyeBlinkLeft", score: 0.7 },
            { categoryName: "eyeBlinkRight", score: 0.65 },
            { categoryName: "jawOpen", score: 0.1 },
          ],
        },
      ],
    });
    expect(result.eyeBlinkLeft).toBe(0.7);
    expect(result.eyeBlinkRight).toBe(0.65);
    expect(result.jawOpen).toBe(0.1);
  });

  it("defaults missing blendshape categories to 0", () => {
    const result = extractFaceResult({
      faceLandmarks: [makeLandmarks(0.5)],
      faceBlendshapes: [{ categories: [] }],
    });
    expect(result.jawOpen).toBe(0);
  });

  it("computes yaw from the first face's landmarks", () => {
    const result = extractFaceResult({
      faceLandmarks: [makeLandmarks(0.7)],
      faceBlendshapes: [],
    });
    expect(result.yaw).toBeGreaterThan(0);
  });

  it("ignores extra faces' landmarks when computing yaw", () => {
    const result = extractFaceResult({
      faceLandmarks: [makeLandmarks(0.5), makeLandmarks(0.9)],
      faceBlendshapes: [],
    });
    expect(result.yaw).toBe(0);
  });
});
