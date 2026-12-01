import { describe, expect, it } from "vitest";
import { evaluateLivenessMetrics, formatBytes, formatDuration, selectWebmMimeType } from "./evaluate";

describe("evaluateLivenessMetrics", () => {
  it("passes when exactly one face was seen and no_face_ratio is within threshold", () => {
    expect(evaluateLivenessMetrics({ no_face_ratio: 0.1, max_faces: 1, blinks: 2, head_turns: 1 })).toBe(true);
    expect(evaluateLivenessMetrics({ no_face_ratio: 0.4, max_faces: 1, blinks: 0, head_turns: 0 })).toBe(true);
  });

  it("fails when no face was ever detected", () => {
    expect(evaluateLivenessMetrics({ no_face_ratio: 1, max_faces: 0, blinks: 0, head_turns: 0 })).toBe(false);
  });

  it("fails when multiple faces were detected", () => {
    expect(evaluateLivenessMetrics({ no_face_ratio: 0, max_faces: 2, blinks: 1, head_turns: 0 })).toBe(false);
  });

  it("fails when no_face_ratio exceeds the threshold", () => {
    expect(evaluateLivenessMetrics({ no_face_ratio: 0.5, max_faces: 1, blinks: 1, head_turns: 0 })).toBe(false);
  });
});

describe("selectWebmMimeType", () => {
  it("picks the first supported WebM codec in priority order", () => {
    expect(selectWebmMimeType((m) => m === "video/webm;codecs=vp8,opus")).toBe("video/webm;codecs=vp8,opus");
    expect(selectWebmMimeType(() => true)).toBe("video/webm;codecs=vp9,opus");
  });

  it("falls back to video/webm when none report supported", () => {
    expect(selectWebmMimeType(() => false)).toBe("video/webm");
  });
});

describe("formatBytes and formatDuration", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.00 MB");
  });

  it("formats durations as mm:ss", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(65)).toBe("01:05");
    expect(formatDuration(-5)).toBe("00:00");
  });
});
