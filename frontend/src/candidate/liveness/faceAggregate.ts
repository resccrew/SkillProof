// Aggregates per-frame face counts into the metrics the backend wants
// (docs/API.md "Liveness": metrics.no_face_ratio, metrics.max_faces) and emits
// edge-triggered no_face/multiple_faces fraud events (same convention as
// FraudTracker: fire once on the transition, not on every frame).

export type FaceFrameEvent = { type: "no_face" | "multiple_faces" };

export class FaceAggregator {
  private frames = 0;
  private noFaceFrames = 0;
  private maxFaces = 0;
  private wasVisible = true;
  private wasMultiple = false;

  /** Call once per analyzed video frame with the detected face count. */
  addFrame(faceCount: number): FaceFrameEvent | null {
    this.frames += 1;
    if (faceCount === 0) this.noFaceFrames += 1;
    this.maxFaces = Math.max(this.maxFaces, faceCount);

    let event: FaceFrameEvent | null = null;
    if (faceCount === 0 && this.wasVisible) event = { type: "no_face" };
    else if (faceCount > 1 && !this.wasMultiple) event = { type: "multiple_faces" };

    this.wasVisible = faceCount > 0;
    this.wasMultiple = faceCount > 1;
    return event;
  }

  get noFaceRatio(): number {
    return this.frames === 0 ? 0 : this.noFaceFrames / this.frames;
  }

  get maxFacesSeen(): number {
    return this.maxFaces;
  }

  get frameCount(): number {
    return this.frames;
  }
}
