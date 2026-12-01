import { describe, expect, it } from "vitest";
import { FaceAggregator } from "./faceAggregate";

describe("FaceAggregator", () => {
  it("starts with a zero no-face ratio and no faces seen", () => {
    const agg = new FaceAggregator();
    expect(agg.noFaceRatio).toBe(0);
    expect(agg.maxFacesSeen).toBe(0);
    expect(agg.frameCount).toBe(0);
  });

  it("computes the no-face ratio across frames", () => {
    const agg = new FaceAggregator();
    agg.addFrame(1);
    agg.addFrame(0);
    agg.addFrame(0);
    agg.addFrame(1);
    expect(agg.noFaceRatio).toBe(0.5);
    expect(agg.frameCount).toBe(4);
  });

  it("tracks the maximum face count seen", () => {
    const agg = new FaceAggregator();
    agg.addFrame(1);
    agg.addFrame(2);
    agg.addFrame(1);
    expect(agg.maxFacesSeen).toBe(2);
  });

  it("fires no_face once on the visible->absent transition", () => {
    const agg = new FaceAggregator();
    expect(agg.addFrame(1)).toBeNull();
    expect(agg.addFrame(0)).toEqual({ type: "no_face" });
    expect(agg.addFrame(0)).toBeNull();
  });

  it("fires no_face again after the face reappears and disappears once more", () => {
    const agg = new FaceAggregator();
    agg.addFrame(0);
    agg.addFrame(1);
    expect(agg.addFrame(0)).toEqual({ type: "no_face" });
  });

  it("fires multiple_faces once on the single->multiple transition", () => {
    const agg = new FaceAggregator();
    expect(agg.addFrame(1)).toBeNull();
    expect(agg.addFrame(2)).toEqual({ type: "multiple_faces" });
    expect(agg.addFrame(3)).toBeNull();
  });

  it("fires multiple_faces even right after a no_face frame", () => {
    const agg = new FaceAggregator();
    agg.addFrame(0);
    expect(agg.addFrame(2)).toEqual({ type: "multiple_faces" });
  });

  it("clears the multiple_faces flag once back to a single face", () => {
    const agg = new FaceAggregator();
    agg.addFrame(2);
    agg.addFrame(1);
    expect(agg.addFrame(2)).toEqual({ type: "multiple_faces" });
  });
});
