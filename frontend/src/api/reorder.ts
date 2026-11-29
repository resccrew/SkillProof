// Pure helper for the builder's up/down reorder buttons (sections, questions).
// Kept id-based and framework-free so it is directly unit-testable.

export type ReorderDirection = "up" | "down";

/**
 * Swaps the item at `index` with its neighbour in `direction`.
 * Returns the SAME array instance (no copy) when the move would go out of
 * bounds, so callers can use `result === ids` to detect a no-op at an edge.
 */
export function reorderIds(ids: number[], index: number, direction: ReorderDirection): number[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Re-orders a list of `{id}` items to match the order of `ids`, renumbering `order` 1-based. */
export function applyOrder<T extends { id: number; order: number }>(items: T[], ids: number[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.map((id, i) => {
    const item = byId.get(id);
    if (!item) throw new Error(`applyOrder: unknown id ${id}`);
    return { ...item, order: i + 1 };
  });
}
