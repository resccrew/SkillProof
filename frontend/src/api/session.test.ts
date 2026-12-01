import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveUploadUrl, sessionApi, uploadBlobWithRetry } from "./session";

describe("resolveUploadUrl", () => {
  it("keeps absolute http(s) URLs unchanged", () => {
    expect(resolveUploadUrl("https://minio.local/bucket/v.webm?sig=1", "http://localhost:8000/api")).toBe(
      "https://minio.local/bucket/v.webm?sig=1",
    );
  });

  it("resolves root-relative LocalStorage upload URLs against API origin", () => {
    expect(resolveUploadUrl("/api/storage/upload/tok/", "http://localhost:8000/api")).toBe(
      "http://localhost:8000/api/storage/upload/tok/",
    );
  });

  it("adds leading slash when relative path omits one", () => {
    expect(resolveUploadUrl("api/storage/upload/tok/", "http://localhost:8000/api")).toBe(
      "http://localhost:8000/api/storage/upload/tok/",
    );
  });
});

describe("uploadBlobWithRetry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries failed PUTs and succeeds on a later attempt", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const blob = new Blob(["webm"], { type: "video/webm" });
    const res = await uploadBlobWithRetry(
      "https://storage.example/upload/1",
      blob,
      { "X-Test": "1" },
      { maxRetries: 3, sleep: () => Promise.resolve() },
    );

    expect(res).toEqual({ ok: true, status: 200, attempts: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe("PUT");
    expect((init.headers as Headers).get("Content-Type")).toBe("video/webm");
    expect((init.headers as Headers).get("X-Test")).toBe("1");
  });

  it("treats network exceptions as retryable failures", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    const blob = new Blob(["x"], { type: "image/jpeg" });
    const res = await uploadBlobWithRetry(
      "https://storage.example/upload/2",
      blob,
      {},
      { maxRetries: 2, sleep: () => Promise.resolve() },
    );

    expect(res).toEqual({ ok: false, status: 0, attempts: 3 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("sessionApi.startVideo", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs the question id with the session token to /session/videos/start/", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "in_progress", current: { time_left_seconds: 20 } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await sessionApi.startVideo("tok", { question_id: 9 });

    expect(res.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/session/videos/start/");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ question_id: 9 });
    expect((init.headers as Headers).get("X-Session-Token")).toBe("tok");
  });
});
