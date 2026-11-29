import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { assessmentsApi, type Assessment } from "../api/assessments";
import { StatusPill } from "../components/StatusPill";
import { useI18n } from "../i18n";

const PAGE_SIZE_HINT = 20; // DRF default PAGE_SIZE on the backend; only used to compute page count.
const SEARCH_DEBOUNCE_MS = 300;

export function AssessmentListPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Assessment[]>([]);
  const [count, setCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await assessmentsApi.list({ search: debounced, page });
    setLoading(false);
    if (!res.ok) {
      setError(true);
      return;
    }
    setError(false);
    setItems(res.data.results);
    setCount(res.data.count);
    setHasNext(res.data.next !== null);
  }, [debounced, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function duplicate(a: Assessment) {
    const res = await assessmentsApi.duplicate(a.id);
    if (!res.ok) return setError(true);
    void load();
  }

  async function remove(a: Assessment) {
    if (!window.confirm(`${t("assessments.confirmDelete")} „${a.title}”?`)) return;
    const res = await assessmentsApi.remove(a.id);
    if (!res.ok) return setError(true);
    if (items.length === 1 && page > 1) setPage(page - 1);
    else void load();
  }

  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE_HINT));

  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <h1 className="page-title">{t("assessments.title")}</h1>
          <span className="page-sub">{t("assessments.sub")}</span>
        </div>
        <Link to="/assessments/new" className="btn btn-mint">
          {t("assessments.new")}
        </Link>
      </div>
      <div className="search-field-inner">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("assessments.search")}
          aria-label={t("assessments.search")}
        />
        {search && (
          <button className="clear-btn" aria-label={t("common.clear")} onClick={() => setSearch("")}>
            ×
          </button>
        )}
      </div>
      {error && <div className="form-error">{t("common.loadError")}</div>}
      <div className="panel">
        {loading && <div className="panel-body muted">{t("common.loading")}</div>}
        {!loading && items.length === 0 && <div className="panel-body muted">{t("assessments.empty")}</div>}
        {!loading &&
          items.map((a) => (
            <div key={a.id} className="job-row">
              <div className="job-row-main">
                <Link to={`/assessments/${a.id}/edit`} className="job-row-title">
                  {a.title}
                </Link>
                <span className="job-row-meta">
                  {a.sections_count} {t("assessments.sections")} · {a.time_limit_minutes} min
                </span>
              </div>
              <div className="job-row-side">
                <StatusPill status={a.status} />
                <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/assessments/${a.id}/invitations`)}>
                  {t("assessments.invite")}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => void duplicate(a)}>
                  {t("assessments.duplicate")}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => void remove(a)}>
                  {t("common.delete")}
                </button>
              </div>
            </div>
          ))}
      </div>
      {(page > 1 || hasNext) && (
        <div className="row gap-10">
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t("common.prev")}
          </button>
          <span className="muted">
            {page} / {pages}
          </span>
          <button className="btn btn-ghost btn-sm" disabled={!hasNext} onClick={() => setPage(page + 1)}>
            {t("common.next")}
          </button>
        </div>
      )}
    </div>
  );
}
