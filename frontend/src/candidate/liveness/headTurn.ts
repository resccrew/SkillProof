// Head yaw/turn detection from MediaPipe Face Landmarker landmarks (see
// docs/API.md "Liveness": "head turn from landmark yaw"). Pure geometry +
// state machine; convention: yaw > 0 is labeled "turn_right", yaw < 0 is
// "turn_left" (consistent heuristic, not an anatomical claim).

export type Point = { x: number; y: number; z: number };
export type TurnDirection = "turn_left" | "turn_right";

const NOSE_TIP = 1;
const LEFT_CHEEK = 234;
const RIGHT_CHEEK = 454;

const TURN_THRESHOLD = 0.35;
const RETURN_THRESHOLD = 0.15;

/** Yaw in roughly [-1, 1]: nose offset from the cheek midpoint, normalized by half face width. */
export function computeYaw(landmarks: Point[]): number | null {
  const nose = landmarks[NOSE_TIP];
  const left = landmarks[LEFT_CHEEK];
  const right = landmarks[RIGHT_CHEEK];
  if (!nose || !left || !right) return null;
  const halfWidth = (right.x - left.x) / 2;
  if (halfWidth === 0) return 0;
  const center = (left.x + right.x) / 2;
  return (nose.x - center) / halfWidth;
}

export class HeadTurnTracker {
  private state: "center" | TurnDirection = "center";
  private turns = 0;

  /** Call once per frame with the current yaw. Returns the completed direction, if any. */
  update(yaw: number | null): TurnDirection | null {
    if (yaw === null) return null;
    if (this.state === "center") {
      if (yaw > TURN_THRESHOLD) this.state = "turn_right";
      else if (yaw < -TURN_THRESHOLD) this.state = "turn_left";
      return null;
    }
    if (Math.abs(yaw) < RETURN_THRESHOLD) {
      const completed = this.state;
      this.state = "center";
      this.turns += 1;
      return completed;
    }
    return null;
  }

  get count(): number {
    return this.turns;
  }
}
