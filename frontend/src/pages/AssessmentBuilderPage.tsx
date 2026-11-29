import { WireNote } from "../components/WireNote";
import { useI18n } from "../i18n";

// Wireframe of the builder: sections -> questions -> answer variants (Sprint 2).
const STEPS = ["Podstawy", "Sekcje i pytania", "Rubryki i progi", "Zaproszenia"];

export function AssessmentBuilderPage() {
  const { t } = useI18n();
  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <h1 className="page-title">{t("builder.title")}</h1>
          <span className="page-sub">{t("builder.sub")}</span>
        </div>
      </div>
      <WireNote />
      <div className="steps">
        {STEPS.map((s, i) => (
          <span key={s} className="row gap-8">
            <span className={i === 1 ? "pill is-on" : "pill"}>{s}</span>
            {i < STEPS.length - 1 && <span className="ob-step-sep" />}
          </span>
        ))}
      </div>
      <div className="panel">
        <div className="panel-head">
          Sekcja 1 · Część pisemna (20 min)
          <button>{t("builder.addQuestion")}</button>
        </div>
        <div className="panel-body">
          <label className="field">
            <span className="field-label">Pytanie 1 · jednokrotny wybór</span>
            <input className="input" defaultValue="Który hook służy do efektów ubocznych w React?" />
          </label>
          <div className="row gap-8">
            {["useState", "useEffect", "useMemo", "useRef"].map((v, i) => (
              <span key={v} className={i === 1 ? "chip is-on" : "chip"}>{v}</span>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Pytanie 2 · otwarte</span>
            <textarea className="input" rows={2} defaultValue="Opisz, jak zoptymalizować duży formularz." />
          </label>
        </div>
      </div>
      <div className="panel">
        <div className="panel-head">Sekcja 2 · Odpowiedź wideo (2 min)</div>
        <div className="panel-body muted">Nagranie po teście liveness.</div>
      </div>
      <div className="row gap-8">
        <button className="btn btn-ghost">{t("builder.addSection")}</button>
      </div>
    </div>
  );
}
