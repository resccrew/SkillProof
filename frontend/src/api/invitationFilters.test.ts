import { describe, expect, it } from "vitest";
import type { Invitation } from "./assessments";
import { filterByStatus, STATUS_FILTERS } from "./invitationFilters";

function inv(id: number, status: Invitation["status"]): Invitation {
  return {
    id,
    candidate: { email: `c${id}@example.com`, name: "" },
    token: `tok${id}`,
    url: `https://example.com/t/tok${id}`,
    status,
    expires_at: "2026-12-31T00:00:00Z",
  };
}

describe("STATUS_FILTERS", () => {
  it("includes the new 'interrupted' status from the contract amendment", () => {
    expect(STATUS_FILTERS).toContain("interrupted");
  });

  it("includes the 'all statuses' option as an empty string first", () => {
    expect(STATUS_FILTERS[0]).toBe("");
  });

  it("has no duplicate entries", () => {
    expect(new Set(STATUS_FILTERS).size).toBe(STATUS_FILTERS.length);
  });
});

describe("filterByStatus", () => {
  const items = [inv(1, "invited"), inv(2, "started"), inv(3, "interrupted"), inv(4, "expired")];

  it("returns every item unchanged when status is '' (all)", () => {
    expect(filterByStatus(items, "")).toBe(items);
  });

  it("keeps only items matching the given status", () => {
    expect(filterByStatus(items, "interrupted")).toEqual([inv(3, "interrupted")]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterByStatus(items, "submitted")).toEqual([]);
  });
});
