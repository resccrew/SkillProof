import { describe, expect, it } from "vitest";
import { applyOrder, reorderIds } from "./reorder";

describe("reorderIds", () => {
  it("swaps an item with its predecessor when moving up", () => {
    expect(reorderIds([10, 20, 30], 1, "up")).toEqual([20, 10, 30]);
  });

  it("swaps an item with its successor when moving down", () => {
    expect(reorderIds([10, 20, 30], 1, "down")).toEqual([10, 30, 20]);
  });

  it("returns the same array instance (no-op) when moving the first item up", () => {
    const ids = [10, 20, 30];
    expect(reorderIds(ids, 0, "up")).toBe(ids);
  });

  it("returns the same array instance (no-op) when moving the last item down", () => {
    const ids = [10, 20, 30];
    expect(reorderIds(ids, ids.length - 1, "down")).toBe(ids);
  });

  it("does not mutate the input array", () => {
    const ids = [10, 20, 30];
    reorderIds(ids, 0, "down");
    expect(ids).toEqual([10, 20, 30]);
  });

  it("is a no-op for a single-element list in either direction", () => {
    expect(reorderIds([1], 0, "up")).toEqual([1]);
    expect(reorderIds([1], 0, "down")).toEqual([1]);
  });
});

describe("applyOrder", () => {
  type Item = { id: number; order: number; title: string };
  const items: Item[] = [
    { id: 1, order: 1, title: "a" },
    { id: 2, order: 2, title: "b" },
    { id: 3, order: 3, title: "c" },
  ];

  it("renumbers order to 1-based positions matching the given id sequence", () => {
    expect(applyOrder(items, [2, 1, 3])).toEqual([
      { id: 2, order: 1, title: "b" },
      { id: 1, order: 2, title: "a" },
      { id: 3, order: 3, title: "c" },
    ]);
  });

  it("keeps the same order when ids are unchanged", () => {
    expect(applyOrder(items, [1, 2, 3])).toEqual(items);
  });

  it("throws if asked to place an id that is not in the list", () => {
    expect(() => applyOrder(items, [1, 2, 999])).toThrow(/unknown id 999/);
  });
});
