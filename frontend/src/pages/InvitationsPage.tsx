import { useEffect, useState } from "react";
import { invitationsApi, type Invitation, type InvitationStatus } from "../api/assessments";
import { hrSessionsApi } from "../api/hrSessions";
import { filterByStatus, STATUS_FILTERS } from "../api/invitationFilters";
import { InvitationRow } from "../components/InvitationRow";
import { useI18n } from "../i18n";

export function InvitationsPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<InvitationStatus | "">("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Invitation[]>([]);
  const [sessionIds, setSessionIds] = useState<Record<string, number>>({});
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void invitationsApi.list({ status, page }).then(async (res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) return setError(true);
      setError(false);
      // Server already filters by ?status=; filterByStatus is a defensive no-op pass
      // that also lets the UI work if the backend ever returns an unfiltered page.
      const rows = filterByStatus(res.data.results, status);
      setItems(rows);
      setHasNext(res.data.next !== null);

      // Resolve session IDs from /assessments/{id}/sessions/ when invitations omit session_id.
      const missingAssessmentIds = Array.from(
        new Set(
          rows
            .filter((r) => r.session_status && r.session_id == null && r.assessment_id != null)
            .map((r) => r.assessment_id as number),
        ),
      );
      if (missingAssessmentIds.length === 0) {
        setSessionIds({});
        return;
      }
      const lookups = await Promise.all(
        missingAssessmentIds.map(async (aid) => ({ aid, res: await hrSessionsApi.listForAssessment(aid) })),
      );
      if (cancelled) return;
      const map: Record<string, number> = {};
      for (const { aid, res: sRes } of lookups) {
        if (!sRes.ok) continue;
        for (const s of sRes.data) {
          map[`${aid}:${s.candidate.email.toLowerCase()}`] = s.id;
        }
      }
      setSessionIds(map);
    });
    return () => {
      cancelled = true;
    };
  }, [status, page]);

  function updateItem(updated: Invitation) {
    setItems((cur) => cur.map((it) => (it.id === updated.id ? updated : it)));
  }

  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <h1 className="page-title">{t("candidates.title")}</h1>
          <span className="page-sub">{t("candidates.sub")}</span>
        </div>
      </div>
      <div className="row gap-8 wrap" role="group" aria-label={t("candidates.filter")}>
        {STATUS_FILTERS.map((f) => (
          <button
            key={f || "all"}
            className={status === f ? "chip is-on" : "chip"}
            onClick={() => {
              setStatus(f);
              setPage(1);
            }}
          >
            {f ? t(`status.${f}`) : t("candidates.all")}
          </button>
        ))}
      </div>
      {error && <div className="form-error">{t("common.loadError")}</div>}
      <div className="panel">
        {loading && <div className="panel-body muted">{t("common.loading")}</div>}
        {!loading && items.length === 0 && <div className="panel-body muted">{t("invite.empty")}</div>}
        {!loading &&
          items.map((inv) => {
            const fallbackSid =
              inv.assessment_id != null
                ? sessionIds[`${inv.assessment_id}:${inv.candidate.email.toLowerCase()}`] ?? null
                : null;
            return (
              <InvitationRow
                key={inv.id}
                invitation={inv}
                showAssessment
                sessionId={fallbackSid}
                onResent={updateItem}
              />
            );
          })}
      </div>
      {(page > 1 || hasNext) && (
        <div className="row gap-10">
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("common.prev")}
          </button>
          <span className="muted">{page}</span>
          <button className="btn btn-ghost btn-sm" disabled={!hasNext} onClick={() => setPage(page + 1)}>
            {t("common.next")}
          </button>
        </div>
      )}
    </div>
  );
}
