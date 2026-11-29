import { useEffect, useState } from "react";
import { invitationsApi, type Invitation, type InvitationStatus } from "../api/assessments";
import { filterByStatus, STATUS_FILTERS } from "../api/invitationFilters";
import { InvitationRow } from "../components/InvitationRow";
import { useI18n } from "../i18n";

export function InvitationsPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<InvitationStatus | "">("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Invitation[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void invitationsApi.list({ status, page }).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) return setError(true);
      setError(false);
      // Server already filters by ?status=; filterByStatus is a defensive no-op pass
      // that also lets the UI work if the backend ever returns an unfiltered page.
      setItems(filterByStatus(res.data.results, status));
      setHasNext(res.data.next !== null);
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
          items.map((inv) => (
            <InvitationRow key={inv.id} invitation={inv} showAssessment onResent={updateItem} />
          ))}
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
