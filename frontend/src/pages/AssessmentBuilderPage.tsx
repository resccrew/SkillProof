import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  assessmentsApi,
  fieldErrors,
  unwrap,
  DEFAULT_GRADE_THRESHOLDS,
  type GradeThresholds,
  type Question,
  type QuestionWrite,
  type Section,
  type SectionKind,
  type SectionWrite,
} from "../api/assessments";
import { applyOrder, reorderIds } from "../api/reorder";
import { canPublish, validateBasics, type Errors } from "../api/validation";
import { FieldError } from "../components/FieldError";
import { QuestionEditor } from "../components/QuestionEditor";
import { StatusPill } from "../components/StatusPill";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n/pl";

const STEPS: MessageKey[] = ["builder.step.basics", "builder.step.sections", "builder.step.questions", "builder.step.review"];

type Basics = {
  title: string;
  description: string;
  time_limit_minutes: number;
  grade_thresholds: GradeThresholds;
};

const EMPTY_BASICS: Basics = {
  title: "",
  description: "",
  time_limit_minutes: 30,
  grade_thresholds: { ...DEFAULT_GRADE_THRESHOLDS },
};

// Which question is being edited: "new" in a section, or an existing question id.
type Editing = { sectionId: number; questionId: number | "new" } | null;

export function AssessmentBuilderPage() {
  const { t } = useI18n();
  const params = useParams();
  const [assessmentId, setAssessmentId] = useState<number | null>(params.id ? Number(params.id) : null);
  const [step, setStep] = useState(0);
  const [basics, setBasics] = useState<Basics>(EMPTY_BASICS);
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [sections, setSections] = useState<Section[]>([]);
  const [questions, setQuestions] = useState<Record<number, Question[]>>({});
  const [errors, setErrors] = useState<Errors>({});
  const [server, setServer] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [newSection, setNewSection] = useState<{ title: string; kind: SectionKind }>({ title: "", kind: "text" });
  const [editing, setEditing] = useState<Editing>(null);
  const [editingSection, setEditingSection] = useState<number | null>(null);

  useEffect(() => {
    if (!params.id) return;
    void (async () => {
      const res = await assessmentsApi.get(Number(params.id));
      if (!res.ok) return setLoadError(true);
      const a = res.data;
      setBasics({
        title: a.title,
        description: a.description,
        time_limit_minutes: a.time_limit_minutes,
        grade_thresholds: a.grade_thresholds,
      });
      setStatus(a.status);
      const sorted = [...a.sections].sort((x, y) => x.order - y.order);
      setSections(sorted);
      const entries = await Promise.all(
        sorted.map(async (s) => {
          const q = await assessmentsApi.listQuestions(s.id);
          return [s.id, q.ok ? unwrap(q.data) : []] as const;
        }),
      );
      setQuestions(Object.fromEntries(entries));
    })();
  }, [params.id]);

  function resetMessages() {
    setErrors({});
    setServer({});
  }

  async function saveBasics() {
    resetMessages();
    const local = validateBasics(basics);
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    setBusy(true);
    const res = assessmentId
      ? await assessmentsApi.update(assessmentId, basics)
      : await assessmentsApi.create({ ...basics, status: "draft" });
    setBusy(false);
    if (!res.ok) return setServer(fieldErrors(res));
    setAssessmentId(res.data.id);
    setStep(1);
  }

  async function addSection() {
    if (!assessmentId) return;
    resetMessages();
    if (!newSection.title.trim()) return setErrors({ sectionTitle: "val.required" });
    const res = await assessmentsApi.createSection(assessmentId, {
      ...newSection,
      title: newSection.title.trim(),
      order: sections.length + 1,
    });
    if (!res.ok) return setServer(fieldErrors(res));
    setSections([...sections, res.data]);
    setQuestions({ ...questions, [res.data.id]: [] });
    setNewSection({ title: "", kind: "text" });
  }

  async function removeSection(s: Section) {
    if (!window.confirm(`${t("builder.confirmDeleteSection")} „${s.title}”?`)) return;
    const res = await assessmentsApi.removeSection(s.id);
    if (!res.ok) return setServer(fieldErrors(res));
    setSections(sections.filter((x) => x.id !== s.id));
  }

  async function moveSection(index: number, direction: "up" | "down") {
    if (!assessmentId) return;
    const ids = reorderIds(sections.map((s) => s.id), index, direction);
    if (ids === sections.map((s) => s.id)) return; // edge of the list, nothing to do
    const res = await assessmentsApi.reorderSections(assessmentId, ids);
    if (!res.ok) return setServer(fieldErrors(res));
    setSections(applyOrder(sections, ids));
  }

  async function saveSection(s: Section, payload: SectionWrite) {
    const res = await assessmentsApi.updateSection(s.id, payload);
    if (!res.ok) return setServer(fieldErrors(res));
    setSections(sections.map((x) => (x.id === s.id ? res.data : x)));
    setEditingSection(null);
  }

  async function saveQuestion(sectionId: number, existing: Question | undefined, payload: QuestionWrite) {
    const res = existing
      ? await assessmentsApi.updateQuestion(existing.id, payload)
      : await assessmentsApi.createQuestion(sectionId, payload);
    if (res.ok) {
      const list = questions[sectionId] ?? [];
      const next = existing ? list.map((q) => (q.id === existing.id ? res.data : q)) : [...list, res.data];
      setQuestions({ ...questions, [sectionId]: next });
      setEditing(null);
    }
    return res;
  }

  async function removeQuestion(sectionId: number, q: Question) {
    if (!window.confirm(t("builder.confirmDeleteQuestion"))) return;
    const res = await assessmentsApi.removeQuestion(q.id);
    if (!res.ok) return setServer(fieldErrors(res));
    setQuestions({ ...questions, [sectionId]: (questions[sectionId] ?? []).filter((x) => x.id !== q.id) });
  }

  async function moveQuestion(sectionId: number, index: number, direction: "up" | "down") {
    const list = questions[sectionId] ?? [];
    const ids = reorderIds(list.map((q) => q.id), index, direction);
    if (ids === list.map((q) => q.id)) return; // edge of the list, nothing to do
    const res = await assessmentsApi.reorderQuestions(sectionId, ids);
    if (!res.ok) return setServer(fieldErrors(res));
    setQuestions({ ...questions, [sectionId]: applyOrder(list, ids) });
  }

  async function publish() {
    if (!assessmentId) return;
    resetMessages();
    setBusy(true);
    const res = await assessmentsApi.update(assessmentId, { status: "published" });
    setBusy(false);
    if (!res.ok) return setServer(fieldErrors(res));
    setStatus(res.data.status);
  }

  const counts = sections.map((s) => (questions[s.id] ?? []).length);
  const totalPoints = Object.values(questions)
    .flat()
    .reduce((sum, q) => sum + q.points, 0);
  const publishable = canPublish(counts);

  function setThreshold(key: keyof GradeThresholds, value: number) {
    setBasics({ ...basics, grade_thresholds: { ...basics.grade_thresholds, [key]: value } });
  }

  if (loadError) return <div className="form-error">{t("common.loadError")}</div>;

  return (
    <div className="col gap-20">
      <div className="page-head">
        <div className="col gap-4">
          <h1 className="page-title">{assessmentId ? basics.title || t("builder.title") : t("builder.title")}</h1>
          <span className="page-sub">{t("builder.sub")}</span>
        </div>
        {assessmentId && <StatusPill status={status} />}
      </div>

      <div className="steps">
        {STEPS.map((s, i) => (
          <span key={s} className="row gap-8">
            <button
              type="button"
              className={i === step ? "pill is-on" : "pill"}
              disabled={i > 0 && !assessmentId}
              onClick={() => setStep(i)}
            >
              {i + 1}. {t(s)}
            </button>
            {i < STEPS.length - 1 && <span className="ob-step-sep" />}
          </span>
        ))}
      </div>

      <FieldError server={server.detail ?? server.non_field_errors} />

      {step === 0 && (
        <div className="panel">
          <div className="panel-body">
            <div className="field">
              <label className="field-label">{t("builder.field.title")}</label>
              <input className="input" value={basics.title} onChange={(e) => setBasics({ ...basics, title: e.target.value })} />
              <FieldError local={errors.title} server={server.title} />
            </div>
            <div className="field">
              <label className="field-label">{t("builder.field.description")}</label>
              <textarea
                className="input textarea"
                value={basics.description}
                onChange={(e) => setBasics({ ...basics, description: e.target.value })}
              />
              <FieldError server={server.description} />
            </div>
            <div className="field">
              <label className="field-label">{t("builder.field.timeLimit")}</label>
              <input
                className="input input-num"
                type="number"
                min={1}
                value={basics.time_limit_minutes}
                onChange={(e) => setBasics({ ...basics, time_limit_minutes: Number(e.target.value) })}
              />
              <FieldError local={errors.time_limit_minutes} server={server.time_limit_minutes} />
            </div>
            <div className="field">
              <label className="field-label">{t("builder.field.thresholds")}</label>
              <span className="field-hint">{t("builder.hint.thresholds")}</span>
              <div className="row gap-16 wrap">
                {(["junior", "middle", "senior"] as const).map((k) => (
                  <label key={k} className="col gap-4">
                    <span className="field-hint">{t(`grade.${k}`)}</span>
                    <input
                      className="input input-num"
                      type="number"
                      min={0}
                      max={100}
                      value={basics.grade_thresholds[k]}
                      onChange={(e) => setThreshold(k, Number(e.target.value))}
                    />
                  </label>
                ))}
              </div>
              <FieldError local={errors.grade_thresholds} server={server.grade_thresholds} />
            </div>
            <div>
              <button className="btn btn-mint" disabled={busy} onClick={() => void saveBasics()}>
                {t("builder.saveNext")}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="col gap-16">
          <div className="panel">
            {sections.length === 0 && <div className="panel-body muted">{t("builder.noSections")}</div>}
            {sections.map((s, i) =>
              editingSection === s.id ? (
                <SectionEditForm
                  key={s.id}
                  section={s}
                  onSave={(payload) => saveSection(s, payload)}
                  onCancel={() => setEditingSection(null)}
                />
              ) : (
                <div key={s.id} className="job-row">
                  <div className="job-row-main">
                    <span className="job-row-title">
                      {i + 1}. {s.title}
                    </span>
                    <span className="job-row-meta">
                      {t(`section.kind.${s.kind}`)} · {counts[i]} {t("builder.questionsCount")}
                      {s.time_limit_minutes ? ` · ${s.time_limit_minutes} min` : ""}
                    </span>
                  </div>
                  <div className="job-row-side">
                    <button
                      className="btn btn-ghost btn-sm"
                      aria-label={t("builder.moveUp")}
                      disabled={i === 0}
                      onClick={() => void moveSection(i, "up")}
                    >
                      ↑
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      aria-label={t("builder.moveDown")}
                      disabled={i === sections.length - 1}
                      onClick={() => void moveSection(i, "down")}
                    >
                      ↓
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditingSection(s.id)}>
                      {t("common.edit")}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void removeSection(s)}>
                      {t("common.delete")}
                    </button>
                  </div>
                </div>
              ),
            )}
          </div>
          <div className="panel">
            <div className="panel-body">
              <div className="row gap-8 wrap">
                <input
                  className="input"
                  placeholder={t("builder.sectionTitle")}
                  value={newSection.title}
                  onChange={(e) => setNewSection({ ...newSection, title: e.target.value })}
                />
                <div className="segmented">
                  {(["text", "video"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={newSection.kind === k ? "is-on" : ""}
                      onClick={() => setNewSection({ ...newSection, kind: k })}
                    >
                      {t(`section.kind.${k}`)}
                    </button>
                  ))}
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => void addSection()}>
                  {t("builder.addSection")}
                </button>
              </div>
              <FieldError local={errors.sectionTitle} server={server.title ?? server.kind} />
            </div>
          </div>
          <div>
            <button className="btn btn-mint" disabled={sections.length === 0} onClick={() => setStep(2)}>
              {t("common.next")}
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="col gap-16">
          {sections.length === 0 && <div className="muted">{t("builder.noSections")}</div>}
          {sections.map((s) => {
            const list = questions[s.id] ?? [];
            return (
              <div key={s.id} className="panel">
                <div className="panel-head">
                  <span>{s.title}</span>
                  <button
                    disabled={editing !== null}
                    onClick={() => setEditing({ sectionId: s.id, questionId: "new" })}
                  >
                    {t("builder.addQuestion")}
                  </button>
                </div>
                {list.length === 0 && <div className="panel-body muted">{t("builder.noQuestions")}</div>}
                {list.map((q, i) =>
                  editing?.questionId === q.id ? (
                    <QuestionEditor
                      key={q.id}
                      initial={q}
                      order={i + 1}
                      onSave={(p) => saveQuestion(s.id, q, p)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div key={q.id} className="job-row">
                      <div className="job-row-main">
                        <span className="job-row-title">
                          {i + 1}. {q.text}
                        </span>
                        <span className="job-row-meta">
                          {t(`q.type.${q.type}`)} · {q.points} {t("q.pointsShort")}
                        </span>
                      </div>
                      <div className="job-row-side">
                        <button
                          className="btn btn-ghost btn-sm"
                          aria-label={t("builder.moveUp")}
                          disabled={i === 0}
                          onClick={() => void moveQuestion(s.id, i, "up")}
                        >
                          ↑
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          aria-label={t("builder.moveDown")}
                          disabled={i === list.length - 1}
                          onClick={() => void moveQuestion(s.id, i, "down")}
                        >
                          ↓
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          disabled={editing !== null}
                          onClick={() => setEditing({ sectionId: s.id, questionId: q.id })}
                        >
                          {t("common.edit")}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => void removeQuestion(s.id, q)}>
                          {t("common.delete")}
                        </button>
                      </div>
                    </div>
                  ),
                )}
                {editing?.sectionId === s.id && editing.questionId === "new" && (
                  <QuestionEditor
                    order={list.length + 1}
                    onSave={(p) => saveQuestion(s.id, undefined, p)}
                    onCancel={() => setEditing(null)}
                  />
                )}
              </div>
            );
          })}
          <div>
            <button className="btn btn-mint" onClick={() => setStep(3)}>
              {t("common.next")}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="panel">
          <div className="panel-body">
            <div className="col gap-4">
              <span className="job-row-title">{basics.title}</span>
              <span className="job-row-meta">
                {basics.time_limit_minutes} min · {sections.length} {t("assessments.sections")} ·{" "}
                {counts.reduce((a, b) => a + b, 0)} {t("builder.questionsCount")} · {totalPoints} {t("q.pointsShort")}
              </span>
              <span className="job-row-meta">
                {t("grade.junior")} ≥ {basics.grade_thresholds.junior}% · {t("grade.middle")} ≥{" "}
                {basics.grade_thresholds.middle}% · {t("grade.senior")} ≥ {basics.grade_thresholds.senior}%
              </span>
            </div>
            {sections.map((s, i) => (
              <span key={s.id} className="muted">
                {i + 1}. {s.title} — {counts[i]} {t("builder.questionsCount")}
              </span>
            ))}
            {!publishable && <div className="form-error">{t("val.publish")}</div>}
            <FieldError server={server.status} />
            <div className="row gap-8">
              {status === "draft" ? (
                <button className="btn btn-mint" disabled={!publishable || busy} onClick={() => void publish()}>
                  {t("builder.publish")}
                </button>
              ) : (
                <span className="muted">{t("builder.published")}</span>
              )}
              {assessmentId && (
                <Link className="btn btn-ghost" to={`/assessments/${assessmentId}/invitations`}>
                  {t("assessments.invite")}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Inline PATCH form for a section's title, kind and time_limit_minutes. */
function SectionEditForm({
  section,
  onSave,
  onCancel,
}: {
  section: Section;
  onSave: (payload: SectionWrite) => Promise<unknown>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(section.title);
  const [kind, setKind] = useState<SectionKind>(section.kind);
  const [timeLimit, setTimeLimit] = useState<number | null>(section.time_limit_minutes);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    await onSave({ title: title.trim(), kind, time_limit_minutes: timeLimit, order: section.order });
    setSaving(false);
  }

  return (
    <div className="editor-card col gap-16">
      <div className="row gap-16 wrap">
        <div className="field grow">
          <label className="field-label">{t("builder.sectionTitle")}</label>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label className="field-label">{t("q.type")}</label>
          <div className="segmented">
            {(["text", "video"] as const).map((k) => (
              <button key={k} type="button" className={kind === k ? "is-on" : ""} onClick={() => setKind(k)}>
                {t(`section.kind.${k}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="field-label">{t("builder.sectionTimeLimit")}</label>
          <input
            className="input input-num"
            type="number"
            min={1}
            value={timeLimit ?? ""}
            onChange={(e) => setTimeLimit(e.target.value === "" ? null : Number(e.target.value))}
          />
        </div>
      </div>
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
