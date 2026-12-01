import { useCallback, useEffect, useState } from "react";
import { hrSessionsApi } from "../api/hrSessions";
import { resolveUploadUrl } from "../api/session";
import { formatBytes, formatDuration } from "../candidate/liveness/evaluate";
import { useI18n } from "../i18n";

export function VideoPlayer({
  answerId,
  durationSeconds,
  sizeBytes,
}: {
  answerId: number;
  durationSeconds?: number;
  sizeBytes?: number;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    const res = await hrSessionsApi.getAnswerVideoUrl(answerId);
    setLoading(false);
    if (!res.ok) {
      setError(true);
      setUrl(null);
      return;
    }
    setUrl(resolveUploadUrl(res.data.url));
  }, [answerId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="col gap-8">
      {loading && <span className="muted">{t("video.loading")}</span>}
      {error && (
        <div className="col gap-8">
          <div className="form-error">{t("video.error")}</div>
          <div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
              {t("video.refresh")}
            </button>
          </div>
        </div>
      )}
      {!loading && !error && url && (
        <video className="hr-video-player" controls playsInline preload="metadata" src={url} />
      )}
      <div className="row gap-8 wrap" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="row gap-8 wrap">
          {durationSeconds != null && (
            <span className="chip">
              {t("video.duration")}: {formatDuration(durationSeconds)}
            </span>
          )}
          {sizeBytes != null && (
            <span className="chip">
              {t("video.size")}: {formatBytes(sizeBytes)}
            </span>
          )}
        </div>
        {!loading && !error && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
            {t("video.refresh")}
          </button>
        )}
      </div>
    </div>
  );
}
