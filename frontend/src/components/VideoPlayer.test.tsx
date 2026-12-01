import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hrSessionsApi } from "../api/hrSessions";
import { I18nProvider } from "../i18n";
import { VideoPlayer } from "./VideoPlayer";

function renderPlayer(props: { answerId: number; durationSeconds?: number; sizeBytes?: number }) {
  return render(
    <I18nProvider>
      <VideoPlayer {...props} />
    </I18nProvider>,
  );
}

describe("VideoPlayer", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("fetches the signed video URL and renders a video element with metadata", async () => {
    vi.spyOn(hrSessionsApi, "getAnswerVideoUrl").mockResolvedValue({
      ok: true,
      data: { url: "https://storage.local/v/42.webm?sig=abc", expires_in: 600 },
    });

    const { container } = renderPlayer({ answerId: 42, durationSeconds: 75, sizeBytes: 2 * 1024 * 1024 });

    await waitFor(() => {
      const video = container.querySelector("video");
      expect(video).not.toBeNull();
      expect(video?.getAttribute("src")).toBe("https://storage.local/v/42.webm?sig=abc");
    });

    expect(screen.getByText(/01:15/)).toBeInTheDocument();
    expect(screen.getByText(/2\.00 MB/)).toBeInTheDocument();
  });

  it("shows an error state and retries when Refresh link is clicked", async () => {
    const spy = vi
      .spyOn(hrSessionsApi, "getAnswerVideoUrl")
      .mockResolvedValueOnce({ ok: false, status: 500, error: {} })
      .mockResolvedValueOnce({
        ok: true,
        data: { url: "https://storage.local/v/99.webm?sig=ok", expires_in: 600 },
      });

    const { container } = renderPlayer({ answerId: 99 });

    await waitFor(() => {
      expect(screen.getByRole("button")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => {
      const video = container.querySelector("video");
      expect(video?.getAttribute("src")).toBe("https://storage.local/v/99.webm?sig=ok");
    });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
