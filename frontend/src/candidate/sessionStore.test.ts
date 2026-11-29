import { afterEach, describe, expect, it } from "vitest";
import { clearSessionToken, loadSessionToken, saveSessionToken } from "./sessionStore";

afterEach(() => sessionStorage.clear());

describe("sessionStore", () => {
  it("returns null when nothing is stored for a token", () => {
    expect(loadSessionToken("tok-1")).toBeNull();
  });

  it("round-trips a saved session token", () => {
    saveSessionToken("tok-1", "sess-abc");
    expect(loadSessionToken("tok-1")).toBe("sess-abc");
  });

  it("keeps different invite tokens isolated", () => {
    saveSessionToken("tok-1", "sess-a");
    saveSessionToken("tok-2", "sess-b");
    expect(loadSessionToken("tok-1")).toBe("sess-a");
    expect(loadSessionToken("tok-2")).toBe("sess-b");
  });

  it("overwrites a previous value for the same token", () => {
    saveSessionToken("tok-1", "sess-a");
    saveSessionToken("tok-1", "sess-c");
    expect(loadSessionToken("tok-1")).toBe("sess-c");
  });

  it("clears a stored token", () => {
    saveSessionToken("tok-1", "sess-a");
    clearSessionToken("tok-1");
    expect(loadSessionToken("tok-1")).toBeNull();
  });
});
