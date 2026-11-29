import { LangSwitch } from "../components/LangSwitch";
import { WireNote } from "../components/WireNote";
import { useI18n } from "../i18n";

// Public page opened from the invitation link (/t/:token). Session API comes in Sprint 3.
const RULES = [
  "Test trwa 30 minut. Czas liczony jest od kliknięcia „Rozpocznij”.",
  "Test odbywa się w trybie pełnoekranowym. Przełączanie kart jest rejestrowane.",
  "Wklejanie tekstu jest wykrywane i odnotowywane w raporcie.",
  "Na końcu nagrasz krótką odpowiedź wideo — potrzebna będzie kamera.",
];

export function CandidateIntroPage() {
  const { t } = useI18n();
  return (
    <div className="candidate-wrap">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="logo-row">
          <span className="dot-mint" />
          <span className="logo-text">{t("app.name")}</span>
        </div>
        <LangSwitch />
      </div>
      <WireNote />
      <div className="col gap-4">
        <span className="eyebrow">Frontend Developer (React)</span>
        <h1 className="page-title">{t("candidate.title")}</h1>
        <span className="page-sub">{t("candidate.sub")}</span>
      </div>
      <div className="panel">
        <div className="panel-body">
          {RULES.map((r) => (
            <div key={r} className="row gap-10">
              <span className="dot-mint" />
              <span>{r}</span>
            </div>
          ))}
        </div>
      </div>
      <button className="btn btn-mint btn-lg">{t("candidate.start")}</button>
    </div>
  );
}
