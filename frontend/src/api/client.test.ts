// Exercises the Result-style request() wrapper: success/error shapes, network
// failures, and the auto-refresh-on-401 flow, by stubbing global fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, request, tokens } from "./client";

function jsonResponse(status: number, body: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

describe("tokens", () => {
  afterEach(() => {
    tokens.clear();
  });

  it("stores and clears access/refresh tokens via localStorage", () => {
    expect(tokens.access).toBeNull();
    tokens.set({ access: "a1", refresh: "r1" });
    expect(tokens.access).toBe("a1");
    expect(tokens.refresh).toBe("r1");
    tokens.clear();
    expect(tokens.access).toBeNull();
    expect(tokens.refresh).toBeNull();
  });

  it("only overwrites the keys that are provided", () => {
    tokens.set({ access: "a1", refresh: "r1" });
    tokens.set({ access: "a2" });
    expect(tokens.access).toBe("a2");
    expect(tokens.refresh).toBe("r1");
  });
});

describe("request()", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    tokens.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    tokens.clear();
  });

  it("returns ok:true with the parsed body on a 2xx response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: 1 }));
    const res = await request<{ id: number }>("/ping/");
    expect(res).toEqual({ ok: true, data: { id: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns ok:false with status and error body on a 4xx response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { email: ["invalid"] }));
    const res = await request<unknown>("/x/");
    expect(res).toEqual({ ok: false, status: 400, error: { email: ["invalid"] } });
  });

  it("treats a 204 No Content as ok:true with null data, without parsing a body", async () => {
    const json = vi.fn();
    fetchMock.mockResolvedValueOnce({ status: 204, ok: true, json });
    const res = await request<null>("/x/", { method: "DELETE" });
    expect(res).toEqual({ ok: true, data: null });
    expect(json).not.toHaveBeenCalled();
  });

  it("returns a network-error result when fetch itself rejects", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const res = await request<unknown>("/x/");
    expect(res).toEqual({ ok: false, status: 0, error: { detail: "network" } });
  });

  it("falls back to an empty error object when the error body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce({
      status: 500,
      ok: false,
      json: () => Promise.reject(new Error("not json")),
    });
    const res = await request<unknown>("/x/");
    expect(res).toEqual({ ok: false, status: 500, error: {} });
  });

  it("attaches the stored access token as a Bearer header", async () => {
    tokens.set({ access: "abc123", refresh: "r1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await request("/me/");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer abc123");
  });

  it("on a 401 with a refresh token, refreshes once and retries the original request", async () => {
    tokens.set({ access: "stale", refresh: "r1" });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { detail: "expired" })) // original request
      .mockResolvedValueOnce(jsonResponse(200, { access: "fresh", refresh: "r2" })) // refresh call
      .mockResolvedValueOnce(jsonResponse(200, { ok: true })); // retried request

    const res = await request<{ ok: boolean }>("/protected/");

    expect(res).toEqual({ ok: true, data: { ok: true } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(tokens.access).toBe("fresh");
    const retryInit = fetchMock.mock.calls[2]![1] as RequestInit;
    expect(new Headers(retryInit.headers).get("Authorization")).toBe("Bearer fresh");
  });

  it("clears tokens and gives up when the refresh call itself fails", async () => {
    tokens.set({ access: "stale", refresh: "bad" });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { detail: "expired" }))
      .mockResolvedValueOnce({ status: 401, ok: false, json: () => Promise.resolve({}) });

    const res = await request<unknown>("/protected/");

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(2); // original + failed refresh, no retry
    expect(tokens.access).toBeNull();
    expect(tokens.refresh).toBeNull();
  });

  it("does not attempt a refresh on 401 when there is no refresh token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { detail: "no auth" }));
    const res = await request<unknown>("/protected/");
    expect(res.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("api.login / api.me", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    tokens.clear();
  });

  it("api.login posts credentials to /auth/login/", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { access: "a", refresh: "r" }));
    const res = await api.login("hr@example.com", "secret");
    expect(res).toEqual({ ok: true, data: { access: "a", refresh: "r" } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/auth/login/");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ email: "hr@example.com", password: "secret" });
  });

  it("api.me fetches the current user including the organization field", async () => {
    const user = {
      id: 1,
      email: "hr@example.com",
      first_name: "A",
      last_name: "B",
      company: "Acme",
      role: "hr",
      organization: { id: 9, name: "Acme Org" },
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, user));
    const res = await api.me();
    expect(res).toEqual({ ok: true, data: user });
  });
});
