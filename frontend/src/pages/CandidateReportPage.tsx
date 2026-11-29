import { WireNote } from "../components/WireNote";
import { useI18n } from "../i18n";

// Wireframe of the HR report (score, grade, risk, AI analysis) — real data in Sprint 5.
export function CandidateReportPage() {
  const { t } = useI18n();
  const stats = [
    { label: t("report.score"), value: "78 / 100" },
    { label: t("report.grade"), value: "Mid" },
    { label: t("report.risk"), value: "Niskie" },
    { label: "Liveness", value: "OK" },
  ];
  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <h1 className="page-title">{t("report.title")}</h1>
          <span className="page-sub">Anna Kowalska · Frontend Developer (React)</span>
        </div>
      </div>
      <WireNote />
      <div className="stats-strip">
        {stats.map((s) => (
          <div key={s.label} className="stats-cell">
            <span className="stats-label">{s.label}</span>
            <span className="stats-value">{s.value}</span>
          </div>
        ))}
      </div>
      <div className="panel">
        <div className="panel-head">{t("report.analysis")}</div>
        <div className="panel-body">
          Kandydatka dobrze zna podstawy React i hooki. Odpowiedzi otwarte są rzeczowe; brak
          sygnałów tekstu generowanego przez AI. Do weryfikacji: doświadczenie z testami e2e.
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">Odpowiedź wideo</div>
        <div className="panel-body muted">Odtwarzacz wideo (Sprint 4).</div>
      </div>
    </div>
  );
}
