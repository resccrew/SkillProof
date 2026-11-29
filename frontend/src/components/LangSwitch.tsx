import { useI18n, type Lang } from "../i18n";

const LANGS: Lang[] = ["pl", "en"];

export function LangSwitch() {
  const { lang, setLang } = useI18n();
  return (
    <div className="segmented">
      {LANGS.map((l) => (
        <button key={l} className={l === lang ? "is-on" : ""} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
