import { describe, expect, it } from "vitest";
import { computeYaw, HeadTurnTracker, type Point } from "./headTurn";

function landmarksWithNose(noseX: number, leftX = 0.2, rightX = 0.8): Point[] {
  const arr: Point[] = Array.from({ length: 455 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  arr[1] = { x: noseX, y: 0.5, z: 0 };
  arr[234] = { x: leftX, y: 0.5, z: 0 };
  arr[454] = { x: rightX, y: 0.5, z: 0 };
  return arr;
}

describe("computeYaw", () => {
  it("is 0 when the nose sits exactly between the cheeks", () => {
    expect(computeYaw(landmarksWithNose(0.5))).toBe(0);
  });

  it("is positive when the nose shifts toward the right cheek", () => {
    expect(computeYaw(landmarksWithNose(0.7))!).toBeGreaterThan(0);
  });

  it("is negative when the nose shifts toward the left cheek", () => {
    expect(computeYaw(landmarksWithNose(0.3))!).toBeLessThan(0);
  });

  it("returns null when landmarks are missing", () => {
    expect(computeYaw([])).toBeNull();
  });

  it("returns 0 when the cheek landmarks collapse to the same point", () => {
    expect(computeYaw(landmarksWithNose(0.5, 0.5, 0.5))).toBe(0);
  });
});

describe("HeadTurnTracker", () => {
  it("stays quiet while centered", () => {
    const t = new HeadTurnTracker();
    expect(t.update(0.05)).toBeNull();
    expect(t.count).toBe(0);
  });

  it("completes a right turn on return to center", () => {
    const t = new HeadTurnTracker();
    t.update(0.6);
    const result = t.update(0.05);
    expect(result).toBe("turn_right");
    expect(t.count).toBe(1);
  });

  it("completes a left turn on return to center", () => {
    const t = new HeadTurnTracker();
    t.update(-0.6);
    const result = t.update(0.05);
    expect(result).toBe("turn_left");
    expect(t.count).toBe(1);
  });

  it("does not complete while still mid-turn", () => {
    const t = new HeadTurnTracker();
    t.update(0.6);
    expect(t.update(0.5)).toBeNull();
    expect(t.count).toBe(0);
  });

  it("ignores null yaw frames (no face)", () => {
    const t = new HeadTurnTracker();
    expect(t.update(null)).toBeNull();
    expect(t.count).toBe(0);
  });

  it("counts repeated turns", () => {
    const t = new HeadTurnTracker();
    t.update(0.6);
    t.update(0.05);
    t.update(-0.6);
    t.update(0.05);
    expect(t.count).toBe(2);
  });
});
