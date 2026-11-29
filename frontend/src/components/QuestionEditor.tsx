import { useState } from "react";
import { fieldErrors, type Question, type QuestionType, type QuestionWrite, type RubricItem } from "../api/assessments";
import type { ApiResult } from "../api/client";
import { validateQuestion, type Errors } from "../api/validation";
import { useI18n } from "../i18n";
import { FieldError } from "./FieldError";

type Draft = {
  text: string;
  type: QuestionType;
  points: number;
  time_limit_seconds: number | null;
  variants: { text: string; is_correct: boolean }[];
  rubric: RubricItem[];
};

const TYPES: QuestionType[] = ["single", "multiple", "open", "video"];

function toDraft(q?: Question): Draft {
  if (!q) {
    return {
      text: "",
      type: "single",
      points: 1,
      time_limit_seconds: null,
      variants: [
        { text: "", is_correct: true },
        { text: "", is_correct: false },
      ],
      rubric: [],
    };
  }
  return {
    text: q.text,
    type: q.type,
    points: q.points,
    time_limit_seconds: q.time_limit_seconds ?? null,
    variants: q.variants.map((v) => ({ text: v.text, is_correct: v.is_correct })),
    rubric: q.rubric ?? [],
  };
}

export function QuestionEditor({
  initial,
  order,
  onSave,
  onCancel,
}: {
  initial?: Question;
  order: number;
  onSave: (payload: QuestionWrite) => Promise<ApiResult<Question>>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const [errors, setErrors] = useState<Errors>({});
  const [server, setServer] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const isVideo = d.type === "video";
  const closed = d.type !== "open" && !isVideo;

  function setVariant(i: number, patch: Partial<Draft["variants"][number]>) {
    setD((cur) => ({
      ...cur,
      variants: cur.variants.map((v, j) => {
        if (j === i) return { ...v, ...patch };
        // Single choice: marking one correct unmarks the others.
        if (patch.is_correct && cur.type === "single") return { ...v, is_correct: false };
        return v;
      }),
    }));
  }

  function setRubric(i: number, patch: Partial<RubricItem>) {
    setD((cur) => ({ ...cur, rubric: cur.rubric.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  }

  async function save() {
    const local = validateQuestion(d);
    setErrors(local);
    setServer({});
    if (Object.keys(local).length > 0) return;
    const payload: QuestionWrite = {
      text: d.text.trim(),
      type: d.type,
      points: d.points,
      time_limit_seconds: d.time_limit_seconds,
      order: initial?.order ?? order,
      rubric: isVideo ? [] : closed ? [] : d.rubric,
      variants: isVideo ? [] : closed ? d.variants : [],
    };
    setSaving(true);
    const res = await onSave(payload);
    setSaving(false);
    if (!res.ok) setServer(fieldErrors(res));
  }

  return (
    <div className="editor-card col gap-16">
      <div className="field">
        <label className="field-label">{t("q.text")}</label>
        <textarea className="input textarea" value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
        <FieldError local={errors.text} server={server.text} />
      </div>
      <div className="row gap-16 wrap">
        <div className="field">
          <label className="field-label">{t("q.type")}</label>
          <div className="segmented">
            {TYPES.map((type) => (
              <button key={type} type="button" className={d.type === type ? "is-on" : ""} onClick={() => setD({ ...d, type })}>
                {t(`q.type.${type}`)}
              </button>
            ))}
          </div>
          <FieldError server={server.type} />
        </div>
        <div className="field">
          <label className="field-label">{t("q.points")}</label>
          <input
            className="input input-num"
            type="number"
            min={1}
            value={d.points}
            onChange={(e) => setD({ ...d, points: Number(e.target.value) })}
          />
          <FieldError local={errors.points} server={server.points} />
        </div>
        <div className="field">
          <label className="field-label">{t("q.timeLimit")}</label>
          <input
            className="input input-num"
            type="number"
            min={1}
            value={d.time_limit_seconds ?? ""}
            onChange={(e) => setD({ ...d, time_limit_seconds: e.target.value === "" ? null : Number(e.target.value) })}
          />
          <FieldError local={errors.time_limit_seconds} server={server.time_limit_seconds} />
        </div>
      </div>

      {isVideo && <span className="field-hint">{t("q.hint.video")}</span>}

      {closed && (
        <div className="field">
          <label className="field-label">{t("q.variants")}</label>
          <span className="field-hint">{t(d.type === "single" ? "q.hint.single" : "q.hint.multiple")}</span>
          {d.variants.map((v, i) => (
            <div key={i} className="row gap-8">
              <input
                type={d.type === "single" ? "radio" : "checkbox"}
                name="correct"
                checked={v.is_correct}
                aria-label={t("q.correct")}
                onChange={(e) => setVariant(i, { is_correct: e.target.checked })}
              />
              <input
                className="input"
                value={v.text}
                placeholder={`${t("q.variant")} ${i + 1}`}
                onChange={(e) => setVariant(i, { text: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setD({ ...d, variants: d.variants.filter((_, j) => j !== i) })}
              >
                {t("common.remove")}
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setD({ ...d, variants: [...d.variants, { text: "", is_correct: false }] })}
            >
              {t("q.addVariant")}
            </button>
          </div>
          <FieldError local={errors.variants} server={server.variants} />
        </div>
      )}

      {d.type === "open" && (
        <div className="field">
          <label className="field-label">{t("q.rubric")}</label>
          <span className="field-hint">{t("q.hint.rubric")}</span>
          {d.rubric.map((r, i) => (
            <div key={i} className="row gap-8">
              <input
                className="input"
                value={r.criterion}
                placeholder={t("q.criterion")}
                onChange={(e) => setRubric(i, { criterion: e.target.value })}
              />
              <input
                className="input input-num"
                type="number"
                min={1}
                value={r.max_points}
                aria-label={t("q.maxPoints")}
                onChange={(e) => setRubric(i, { max_points: Number(e.target.value) })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setD({ ...d, rubric: d.rubric.filter((_, j) => j !== i) })}
              >
                {t("common.remove")}
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setD({ ...d, rubric: [...d.rubric, { criterion: "", max_points: 1 }] })}
            >
              {t("q.addCriterion")}
            </button>
          </div>
          <FieldError local={errors.rubric} server={server.rubric} />
        </div>
      )}

      <FieldError server={server.detail ?? server.non_field_errors} />
      <div className="row gap-8">
        <button type="button" className="btn btn-mint btn-sm" disabled={saving} onClick={() => void save()}>
          {t("common.save")}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </div>
  );
}
