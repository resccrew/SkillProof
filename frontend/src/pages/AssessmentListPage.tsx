import { Link } from "react-router-dom";
import { WireNote } from "../components/WireNote";
import { useI18n } from "../i18n";

// Wireframe: static sample rows until the assessments API lands in Sprint 2.
const SAMPLE = [
  { id: 1, title: "Frontend Developer (React)", questions: 18, candidates: 7, status: "Aktywny" },
  { id: 2, title: "Księgowa — poziom mid", questions: 12, candidates: 3, status: "Szkic" },
  { id: 3, title: "Specjalista ds. obsługi klienta", questions: 10, candidates: 14, status: "Aktywny" },
];

export function AssessmentListPage() {
  const { t } = useI18n();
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
      <WireNote />
      <div className="search-field-inner">
        <input placeholder={t("assessments.search")} />
      </div>
      <div className="panel">
        {SAMPLE.map((a) => (
          <div key={a.id} className="job-row">
            <div className="job-row-main">
              <span className="job-row-title">{a.title}</span>
              <span className="job-row-meta">
                {a.questions} pytań · {a.candidates} kandydatów
              </span>
            </div>
            <div className="job-row-side">
              <span className="job-row-status">{a.status}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
