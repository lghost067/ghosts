"use client";

import { Award, Calculator, ChevronRight, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { addTerm, removeAllGrades, removeResult, removeTerm, renameTerm, saveResult, setGradingSystem } from "@/lib/actions";
import {
  average,
  countedResults,
  failedResults,
  courseworkSoFar,
  defaultCoursework,
  examMarkedOutOf,
  examOutOf,
  PART_KINDS,
  partScore,
  replacedIds,
  termFlagsFor,
  blankResult,
  classOf,
  currentRows,
  currentTerm,
  formatScore,
  gradeOf,
  nextClass,
  orderedTerms,
  PRESET_INFO,
  PRESETS,
  scaleLabel,
} from "@/lib/grades";
import { useData } from "@/lib/store";
import type { ClassBand, Coursework, GradeBand, GradeTerm, GradingPreset, GradingSystem, PartKind, Result, TermFlag, Unit } from "@/lib/types";
import { cn, plural, tint, uid } from "@/lib/utils";
import { ProgressRing } from "./ProgressRing";
import { needText, TargetCard, targetPlanFor } from "./targets";
import { examNeedsByGrade } from "@/lib/targets";
import { ProgressCard } from "./ProgressChart";
import { Badge, Button, Card, Checkbox, Field, Input, Label, Modal, SectionTitle, Segmented, Select } from "./ui";

/** 67 → "67", 67.25 → "67.3" */
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : (Math.round(n * 10) / 10).toFixed(1));

/** Parse a number field: "" → null, junk → NaN (caught by validation). */
const parse = (s: string): number | null => (s.trim() === "" ? null : Number(s.trim().replace(",", ".")));

export function GradesPage() {
  const data = useData()!;
  const s = data.grades.system;
  const [editingSystem, setEditingSystem] = useState(false);
  if (!s) return <PickSystem />;
  const term = currentTerm(data.grades, data.semester, data.units);
  const replaced = replacedIds(data.grades, s);
  const plan = targetPlanFor(data);
  // What each unit left needs for the target, keyed like the plan (result id, or "unit:<id>").
  const needs = new Map((plan?.state === "plan" ? plan.units : []).map((u) => [u.key, needText(u, s)]));
  const past = orderedTerms(data.grades).filter((t) => t.id !== term?.id);
  return (
    <div className="space-y-5">
      <Summary s={s} />
      <TargetCard s={s} plan={plan} />
      <ProgressCard s={s} />
      {data.semester && <CurrentTermCard s={s} term={term} units={data.units} name={data.semester.name} replaced={replaced} needs={needs} />}
      <PastTerms s={s} terms={past} replaced={replaced} />
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => setEditingSystem(true)} className="flex min-w-0 items-center gap-3 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
            <Settings2 size={16} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium">Grading system: {s.preset === "custom" ? "Custom" : PRESET_INFO[s.preset].title}</span>
            <span className="block truncate text-xs text-muted">{systemSummary(s)}</span>
          </span>
        </button>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditingSystem(true)}>
            <Pencil size={13} /> Change
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (confirm("Delete all your marks and your grading system? This can’t be undone.")) removeAllGrades();
            }}
          >
            <Trash2 size={13} /> Remove all
          </Button>
        </div>
      </Card>
      {editingSystem && <SystemModal initial={s} onClose={() => setEditingSystem(false)} />}
    </div>
  );
}

export function systemSummary(s: GradingSystem): string {
  const grades = s.bands
    .slice(0, 4)
    .map((b) => `${b.grade} ${b.min}+`)
    .join(", ");
  return `${grades}${s.bands.length > 4 ? "…" : ""} · ${s.basis === "mark" ? "mean mark" : `GPA /${s.scaleMax}`} · ${splitText(defaultCoursework(s))}`;
}

/* ------------------------------------------------------------------ first run */

function PickSystem() {
  const [custom, setCustom] = useState(false);
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Calculator size={18} />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">How does your uni grade?</h2>
            <p className="text-[13px] text-muted">Pick the closest. You can change every cut-off after.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2">
          {(["mean", "gpa4", "custom"] as GradingPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => (p === "custom" ? setCustom(true) : setGradingSystem(PRESETS[p]))}
              className="flex items-center gap-3 rounded-xl border border-line p-3.5 text-left transition hover:border-accent/50 hover:bg-accent/[0.04]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{PRESET_INFO[p].title}</span>
                <span className="block text-[13px] text-muted">{PRESET_INFO[p].blurb}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-faint" />
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-faint">
          Not sure? Your student handbook or the back of your transcript has the grading table. Saved on your device, no account needed. Sign in and it’s backed up too.
        </p>
      </Card>
      {custom && <SystemModal initial={{ ...PRESETS.mean, preset: "custom", classes: [] }} onClose={() => setCustom(false)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ summary */

function Summary({ s }: { s: GradingSystem }) {
  const data = useData()!;
  const avg = average(countedResults(data.grades, s), s);
  const fails = failedResults(data.grades, s);
  const termsWithMarks = data.grades.terms.filter((t) => average(t.results, s).graded > 0).length;
  if (avg.value === null) {
    return (
      <Card className="flex items-center gap-4 p-5">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2xl">📝</span>
        <div>
          <p className="text-[15px] font-semibold tracking-tight">No marks yet</p>
          <p className="text-[13px] text-muted">
            {data.semester ? "Tap a unit below to add its mark, or add a past semester." : "Add a past semester below to start."}
          </p>
        </div>
      </Card>
    );
  }
  const cls = classOf(avg.value, s);
  const next = nextClass(avg.value, s);
  const shown = formatScore(avg.value, s);
  return (
    <Card className="flex items-center gap-4 p-5">
      <ProgressRing value={avg.value / s.scaleMax} size={96} stroke={7} label={`${scaleLabel(s)} ${shown}${cls ? `, ${cls.label}` : ""}`}>
        <span className="text-xl font-semibold tabular-nums">{shown}</span>
        <span className="mt-0.5 text-[10px] font-medium tracking-wide text-faint uppercase">{s.basis === "mark" ? "mean" : "GPA"}</span>
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wide text-muted uppercase">{termsWithMarks > 1 ? "Overall" : "So far"}</p>
        <p className="mt-0.5 text-[15px] leading-snug font-semibold tracking-tight">
          {cls ? cls.label : s.classes.length ? "Below the lowest class" : s.basis === "mark" ? `Mean mark ${shown}` : `GPA ${shown} out of ${s.scaleMax.toFixed(1)}`}
          {cls && s.classes[0] === cls && " 🏆"}
        </p>
        {next && (
          <p className="mt-0.5 text-xs text-muted">
            {s.basis === "mark" ? `${fmt(next.gap)} ${next.gap === 1 ? "mark" : "marks"}` : formatScore(next.gap, s)} below {next.cls.label}
          </p>
        )}
        {fails.length > 0 && (
          <p className="mt-0.5 text-xs text-bad">
            Below the pass mark: {fails.map((r) => r.code || r.name).join(", ")}. {fails.length === 1 ? "It usually needs" : "They usually need"} a supp or retake.
          </p>
        )}
        <p className="mt-0.5 text-xs text-faint">
          {plural(avg.graded, "unit")} graded{termsWithMarks > 1 ? ` across ${termsWithMarks} semesters` : ""}
          {!s.classes.length && " · add your uni’s classes under Grading system"}
        </p>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ terms */

function TermAverage({ s, results }: { s: GradingSystem; results: Result[] }) {
  const a = average(results, s);
  if (a.value === null) return null;
  const flags = termFlagsFor(a.value, s);
  return (
    <span className="flex flex-wrap items-center justify-end gap-1.5 text-xs font-medium tracking-normal text-muted tabular-nums normal-case">
      {flags.map((f) => (
        <Badge key={f.label} className={f.op === "below" ? "bg-bad/12 text-bad" : "bg-ok/12 text-ok"}>
          {f.label}
        </Badge>
      ))}
      {s.basis === "mark" ? "Mean" : "GPA"} {formatScore(a.value, s)}
    </span>
  );
}

function CurrentTermCard({
  s,
  term,
  units,
  name,
  replaced,
  needs,
}: {
  s: GradingSystem;
  term: GradeTerm | null;
  units: Unit[];
  name: string;
  replaced: Set<string>;
  needs: Map<string, string>;
}) {
  const [editing, setEditing] = useState<{ result: Result; unit: Unit | null } | null>(null);
  const rows = currentRows(term, units);
  return (
    <Card className="p-4">
      <SectionTitle icon={<Award size={14} />} action={<TermAverage s={s} results={term?.results ?? []} />}>
        {name || "This semester"}
      </SectionTitle>
      {rows.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">
          No units yet.{" "}
          <Link href="/setup/?step=units" className="text-accent hover:underline">
            Add your units
          </Link>{" "}
          and they show up here.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {rows.map(({ unit, result }) => (
            <ResultRow
              key={unit?.id ?? result!.id}
              s={s}
              code={unit?.code ?? result!.code}
              name={unit?.name ?? result!.name}
              color={unit?.color}
              result={result}
              gone={!unit}
              replaced={!!result && replaced.has(result.id)}
              need={needs.get(result?.id ?? `unit:${unit?.id}`)}
              onClick={() => setEditing({ unit, result: result ?? blankResult(uid(), { unitId: unit!.id, code: unit!.code, name: unit!.name }) })}
            />
          ))}
        </ul>
      )}
      {editing && (
        <ResultModal
          s={s}
          result={editing.result}
          fixedName={editing.unit ? `${editing.unit.code} ${editing.unit.name}` : null}
          isNew={!term?.results.some((r) => r.id === editing.result.id)}
          onSave={(r) => saveResult(term?.id ?? "current", editing.unit ? { ...r, code: editing.unit.code, name: editing.unit.name } : r)}
          onDelete={term ? () => removeResult(term.id, editing.result.id) : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  );
}

function PastTerms({ s, terms, replaced }: { s: GradingSystem; terms: GradeTerm[]; replaced: Set<string> }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3">
      <SectionTitle className="px-1">Past semesters</SectionTitle>
      {terms.length === 0 && (
        <p className="px-1 text-[13px] text-muted">Type in your results from earlier semesters so your overall mean or GPA counts them too.</p>
      )}
      {terms.map((t) => (
        <PastTermCard key={t.id} s={s} term={t} replaced={replaced} />
      ))}
      <Button variant="outline" onClick={() => setAdding(true)}>
        <Plus size={15} /> Add a past semester
      </Button>
      {adding && <TermNameModal s={s} title="Add a past semester" onSave={(n, goal) => addTerm(n, goal)} onClose={() => setAdding(false)} />}
    </div>
  );
}

function PastTermCard({ s, term, replaced }: { s: GradingSystem; term: GradeTerm; replaced: Set<string> }) {
  const [editing, setEditing] = useState<Result | null>(null);
  const [renaming, setRenaming] = useState(false);
  return (
    <Card className="p-4">
      <SectionTitle
        action={
          <span className="flex items-center gap-2">
            <TermAverage s={s} results={term.results} />
            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${term.name}`} onClick={() => setRenaming(true)}>
              <Pencil size={13} />
            </Button>
          </span>
        }
      >
        {term.name || "Semester"}
      </SectionTitle>
      {term.results.length > 0 && (
        <ul className="mt-2 divide-y divide-line">
          {term.results.map((r) => (
            <ResultRow key={r.id} s={s} code={r.code} name={r.name} result={r} replaced={replaced.has(r.id)} onClick={() => setEditing(r)} />
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" className="mt-2 -ml-1 text-accent" onClick={() => setEditing(blankResult(uid()))}>
        <Plus size={14} /> Add unit
      </Button>
      {editing && (
        <ResultModal
          s={s}
          result={editing}
          fixedName={null}
          isNew={!term.results.some((r) => r.id === editing.id)}
          onSave={(r) => saveResult(term.id, r)}
          onDelete={() => removeResult(term.id, editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
      {renaming && (
        <TermNameModal
          s={s}
          title="Edit semester"
          initial={term.name}
          initialGoal={term.goal ?? null}
          onSave={(n, goal) => renameTerm(term.id, n, goal)}
          onDelete={() => {
            if (confirm(`Delete ${term.name || "this semester"} and its ${plural(term.results.length, "result")}?`)) {
              removeTerm(term.id);
              return true;
            }
            return false;
          }}
          onClose={() => setRenaming(false)}
        />
      )}
    </Card>
  );
}

function ResultRow({
  s,
  code,
  name,
  color,
  result,
  gone,
  replaced,
  need,
  onClick,
}: {
  s: GradingSystem;
  code: string;
  name: string;
  color?: string;
  result: Result | null;
  gone?: boolean;
  /** A later supp/retake replaced this attempt in the overall average. */
  replaced?: boolean;
  /** What the target needs from this unit ("exam 47/70"). */
  need?: string;
  onClick: () => void;
}) {
  const g = result ? gradeOf(result, s) : null;
  const pass = g?.mark != null ? g.mark >= s.passMark : g ? (g.points ?? 1) > 0 : true;
  const cw = result && !g ? courseworkSoFar(result.coursework) : null;
  const partial = cw ? `Coursework ${fmt(cw.score)}/${cw.outOf}` : result && !g && result.exam !== null ? `Exam ${fmt(result.exam)}/${fmt(examMarkedOutOf(result))}` : null;
  return (
    <li>
      <button type="button" onClick={onClick} className={cn("flex w-full items-center gap-3 py-2.5 text-left", replaced && "opacity-55")}>
        {color && <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: color }} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            <span className="mr-1.5 font-mono text-[12px] text-faint">{code}</span>
            {name}
          </span>
          {(gone || replaced || result?.supp || result?.credits) && (
            <span className="block text-xs text-faint">
              {[
                gone && "unit deleted, result kept",
                replaced && "replaced by the retake",
                result?.supp && "supp / retake",
                result?.credits && plural(result.credits, "credit"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
        {g ? (
          <span className="flex items-center gap-2">
            {g.mark !== null && <span className="text-sm font-semibold tabular-nums">{fmt(g.mark)}</span>}
            <Badge
              className={cn("min-w-7 justify-center", !pass && "bg-bad/12 text-bad")}
              style={pass ? { background: tint(color ?? "#818cf8", 0.15), color: color ?? "var(--accent)" } : undefined}
            >
              {g.grade}
            </Badge>
          </span>
        ) : (
          <span className="flex flex-col items-end text-xs">
            <span className="text-faint">{partial ?? "Add mark"}</span>
            {need && <span className="font-medium text-accent">🎯 {need}</span>}
          </span>
        )}
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ edit one result */

type Mode = "mark" | "catexam" | "grade";

const PART_LABEL: Record<PartKind, { tab: string; one: string; few: string }> = {
  cats: { tab: "CATs", one: "CAT", few: "CATs" },
  assignments: { tab: "Assignments", one: "Assignment", few: "Assignments" },
  practicals: { tab: "Practicals", one: "Practical", few: "Practicals" },
};

/** "CATs 20 + Assignments 10 + exam 70" */
function splitText(c: Coursework | null): string {
  const parts = PART_KINDS.filter((k) => c?.[k]).map((k) => `${PART_LABEL[k].tab} ${fmt(c![k]!.weight)}`);
  const exam = examOutOf(c);
  return [...parts, ...(exam > 0 ? [`exam ${fmt(exam)}`] : [])].join(" + ") || "no exam";
}

type MarkRow = { key: string; score: string; outOf: string };
type PartDraft = { on: boolean; weight: string; marks: MarkRow[] };
type CwDraft = Record<PartKind, PartDraft>;

function cwDraft(c: Coursework, s: GradingSystem): CwDraft {
  const fallback: Record<PartKind, number> = { cats: s.catOutOf || 30, assignments: s.assignmentWeight ?? 10, practicals: s.practicalWeight ?? 10 };
  const one = (k: PartKind): PartDraft => {
    const p = c[k];
    const weight = p?.weight ?? fallback[k];
    const marks = (p?.marks ?? []).map((m) => ({ key: uid(), score: m.score === null ? "" : String(m.score), outOf: String(m.outOf) }));
    return { on: !!p, weight: String(weight), marks: marks.length ? marks : [{ key: uid(), score: "", outOf: String(weight) }] };
  };
  return { cats: one("cats"), assignments: one("assignments"), practicals: one("practicals") };
}

/** The coursework a draft describes, and what's wrong with it. An empty box is a mark not out yet (0 for now); a 0 counts. */
function readCw(d: CwDraft): { cw: Coursework; errors: Record<PartKind, string>; total: number } {
  const cw = { cats: null, assignments: null, practicals: null } as Coursework;
  const errors = { cats: "", assignments: "", practicals: "" };
  let total = 0;
  for (const k of PART_KINDS) {
    const p = d[k];
    if (!p.on) continue;
    const weight = parse(p.weight);
    if (weight === null || !Number.isFinite(weight) || weight <= 0 || weight > 100) errors[k] = "worth 1 to 100 marks";
    const marks = [];
    for (const m of p.marks) {
      const score = parse(m.score);
      const outOf = parse(m.outOf);
      if (outOf === null || !Number.isFinite(outOf) || outOf <= 0) errors[k] ||= "each mark needs an “out of”";
      else if (score !== null && (!Number.isFinite(score) || score < 0 || score > outOf)) errors[k] ||= `a mark is more than its “out of”`;
      else marks.push({ score, outOf });
    }
    total += weight ?? 0;
    cw[k] = { weight: Number.isFinite(weight) ? (weight ?? 0) : 0, marks };
  }
  return { cw, errors, total };
}

function ResultModal({
  s,
  result,
  fixedName,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  s: GradingSystem;
  result: Result;
  /** Current-semester units keep their unit's code and name. */
  fixedName: string | null;
  isNew: boolean;
  onSave: (r: Result) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const initialMode: Mode = result.coursework || result.exam !== null ? "catexam" : result.mark === null && result.grade ? "grade" : "mark";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [tab, setTab] = useState<PartKind>("cats");
  const str = (n: number | null) => (n === null ? "" : String(n));
  const [f, setF] = useState({
    code: result.code,
    name: result.name,
    mark: str(result.mark),
    exam: str(result.exam),
    examOf: str(result.examOf),
    grade: result.grade || s.bands[0]?.grade || "",
    credits: str(result.credits),
    supp: result.supp,
  });
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const [draft, setDraft] = useState<CwDraft>(() => cwDraft(result.coursework ?? defaultCoursework(s), s));
  const setPart = (k: PartKind, patch: Partial<PartDraft>) => setDraft({ ...draft, [k]: { ...draft[k], ...patch } });

  const { cw, errors: cwErrors, total } = readCw(draft);
  const examMax = Math.max(0, 100 - total);
  const mark = parse(f.mark);
  const exam = parse(f.exam);
  // The paper's "out of" follows the exam's worth until it's changed (some papers are out of 70 whatever they're worth).
  const examOfSet = f.examOf.trim() !== "";
  const examOf = examOfSet ? parse(f.examOf) : examMax;
  const credits = parse(f.credits);
  const bad = (v: number | null, max: number) => v !== null && (!Number.isFinite(v) || v < 0 || v > max);
  const errors = {
    mark: mode === "mark" && bad(mark, 100) ? "0 to 100" : "",
    exam:
      mode === "catexam" && examMax > 0 && (examOf === null || !Number.isFinite(examOf) || examOf <= 0)
        ? "needs an “out of”"
        : mode === "catexam" && bad(exam, examOf ?? examMax)
          ? `0 to ${fmt(examOf ?? examMax)}`
          : "",
    split: mode === "catexam" && total > 100 ? "the coursework is worth more than 100" : "",
    cw: mode === "catexam" ? PART_KINDS.map((k) => cwErrors[k]).find(Boolean) ?? "" : "",
    credits: bad(credits, 60) || credits === 0 ? "1 to 60" : "",
    name: !fixedName && !f.code.trim() && !f.name.trim() ? "add a code or a name" : "",
  };
  const ok = !Object.values(errors).some(Boolean);

  const next: Result = {
    ...result,
    code: fixedName ? result.code : f.code.trim().toUpperCase(),
    name: fixedName ? result.name : f.name.trim(),
    mark: mode === "mark" ? mark : null,
    coursework: mode === "catexam" ? cw : null,
    exam: mode === "catexam" && examMax > 0 ? exam : null,
    // Kept once set, so "out of 70" survives the CATs' worth changing.
    examOf: mode === "catexam" && examMax > 0 && examOfSet ? examOf : null,
    grade: mode === "grade" ? f.grade : "",
    credits,
    supp: f.supp,
  };
  const preview = ok ? gradeOf(next, s) : null;
  const raw = ok ? gradeOf({ ...next, supp: false }, s)?.mark : null;
  const capped = !!preview && next.supp && s.capSupp && raw != null && raw > s.passMark;
  const soFar = mode === "catexam" ? courseworkSoFar(cw) : null;
  // What's not out yet: "CAT 2", "assignments"…
  const stillToCome =
    mode === "catexam"
      ? PART_KINDS.flatMap((k) => {
          const part = cw[k];
          if (!part || part.weight <= 0) return [];
          if (!part.marks.length) return [PART_LABEL[k].few.toLowerCase()];
          return part.marks.flatMap((m, i) => (m.score === null ? [part.marks.length > 1 ? `${PART_LABEL[k].one} ${i + 1}` : PART_LABEL[k].one.toLowerCase()] : []));
        })
      : [];
  const ladder = mode === "catexam" && ok && exam === null ? examNeedsByGrade(next, s) : null;

  const save = () => {
    if (!ok) return;
    onSave(next);
    onClose();
  };

  const p = draft[tab];
  const label = PART_LABEL[tab];
  const pScore = cw[tab] ? partScore(cw[tab]!) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={fixedName ?? (isNew ? "Add a unit’s result" : `Edit ${result.code || result.name}`)}
      footer={
        <>
          {!isNew && onDelete && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                onDelete();
                onClose();
              }}
            >
              <Trash2 size={15} /> {fixedName ? "Clear" : "Delete"}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!fixedName && (
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <Field label="Code">
              <Input autoFocus value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="SCS 111" maxLength={20} />
            </Field>
            <Field label="Unit name" hint={errors.name}>
              <Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Discrete Structures" maxLength={80} />
            </Field>
          </div>
        )}
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">What do you have?</span>
          <Segmented<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: "mark", label: "Final mark" },
              { value: "catexam", label: "Coursework + exam" },
              // A letter alone can't make a mean mark.
              ...(s.basis === "points" || mode === "grade" ? [{ value: "grade" as Mode, label: "Just the grade" }] : []),
            ]}
          />
        </div>
        {mode === "mark" && (
          <Field label="Final mark (out of 100)" hint={errors.mark && <span className="text-bad">{errors.mark}</span>}>
            <Input autoFocus={!!fixedName} inputMode="decimal" value={f.mark} onChange={(e) => set({ mark: e.target.value })} placeholder="e.g. 68" />
          </Field>
        )}
        {mode === "catexam" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-line">
              <div role="tablist" className="grid grid-cols-3 border-b border-line">
                {PART_KINDS.map((k) => {
                  const d = draft[k];
                  const n = cw[k]?.marks.length ?? 0;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={tab === k}
                      onClick={() => setTab(k)}
                      className={cn(
                        "-mb-px flex flex-col items-center border-b-2 px-1 py-2 text-[13px] font-medium transition",
                        tab === k ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
                      )}
                    >
                      {PART_LABEL[k].tab}
                      <span className={cn("text-[11px] font-normal", cwErrors[k] ? "text-bad" : "text-faint")}>
                        {!d.on ? "N/A" : cwErrors[k] ? "check" : n ? `${n} · ${fmt(parse(d.weight) ?? 0)} marks` : `${fmt(parse(d.weight) ?? 0)} marks`}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="space-y-3 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented<"on" | "off">
                    value={p.on ? "on" : "off"}
                    onChange={(v) => setPart(tab, { on: v === "on" })}
                    options={[
                      { value: "on", label: "Counts" },
                      { value: "off", label: "N/A" },
                    ]}
                  />
                  {p.on && (
                    <label className="flex items-center gap-2 text-[13px] text-muted">
                      Worth
                      <span className="w-16">
                        <Input aria-label={`${label.tab} worth`} inputMode="decimal" value={p.weight} onChange={(e) => setPart(tab, { weight: e.target.value })} className="text-center" />
                      </span>
                      of 100
                    </label>
                  )}
                </div>
                {!p.on ? (
                  <p className="text-[13px] text-muted">{label.few} don’t count towards this unit’s final mark.</p>
                ) : (
                  <>
                    <ul className="space-y-2">
                      {p.marks.map((m, i) => (
                        <li key={m.key} className="flex items-center gap-2">
                          <span className="w-[88px] shrink-0 text-[13px] text-muted">
                            {label.one} {i + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            <Input
                              aria-label={`${label.one} ${i + 1} score`}
                              inputMode="decimal"
                              value={m.score}
                              placeholder="mark"
                              onChange={(e) => setPart(tab, { marks: p.marks.map((x, j) => (j === i ? { ...x, score: e.target.value } : x)) })}
                              className="text-center"
                            />
                          </span>
                          <span className="text-faint">/</span>
                          <span className="w-16 shrink-0">
                            <Input
                              aria-label={`${label.one} ${i + 1} out of`}
                              inputMode="decimal"
                              value={m.outOf}
                              onChange={(e) => setPart(tab, { marks: p.marks.map((x, j) => (j === i ? { ...x, outOf: e.target.value } : x)) })}
                              className="text-center"
                            />
                          </span>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${label.one} ${i + 1}`}
                            disabled={p.marks.length === 1 && !m.score}
                            onClick={() =>
                              setPart(tab, { marks: p.marks.length === 1 ? [{ ...m, score: "" }] : p.marks.filter((_, j) => j !== i) })
                            }
                          >
                            <X size={14} />
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-1 text-accent"
                        onClick={() => setPart(tab, { marks: [...p.marks, { key: uid(), score: "", outOf: p.marks[p.marks.length - 1]?.outOf || p.weight }] })}
                      >
                        <Plus size={14} /> Add {tab === "cats" ? "CAT" : label.one.toLowerCase()}
                      </Button>
                      <span className={cn("text-xs", cwErrors[tab] ? "text-bad" : "text-muted")}>
                        {cwErrors[tab] ||
                          (pScore !== null && cw[tab]!.marks.some((m) => m.score !== null)
                            ? cw[tab]!.marks.some((m) => m.score === null)
                              ? `${fmt(pScore)} of ${fmt(cw[tab]!.weight)} so far (empty = not out yet, 0 for now)`
                              : `${cw[tab]!.marks.length > 1 ? "Average" : "That’s"} ${fmt((pScore / (cw[tab]!.weight || 1)) * 100)}% → ${fmt(pScore)} of ${fmt(cw[tab]!.weight)}`
                            : "A 0 counts. Leave it empty if it’s not out yet.")}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
            <div>
              <Label hint={errors.exam ? <span className="text-bad">{errors.exam}</span> : examMax > 0 ? `worth ${fmt(examMax)} of 100` : undefined}>Exam</Label>
              {examMax > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <Input aria-label="Exam score" inputMode="decimal" value={f.exam} onChange={(e) => set({ exam: e.target.value })} placeholder="not yet" className="text-center" />
                  </span>
                  <span className="text-faint">/</span>
                  <span className="w-16 shrink-0">
                    <Input
                      aria-label="Exam out of"
                      inputMode="decimal"
                      value={examOfSet ? f.examOf : fmt(examMax)}
                      onChange={(e) => set({ examOf: e.target.value })}
                      className="text-center"
                    />
                  </span>
                </div>
              ) : (
                <p className="text-[13px] text-muted">No exam: the coursework is the whole 100.</p>
              )}
              <p className={cn("mt-1.5 text-xs", errors.split ? "text-bad" : "text-faint")}>
                {errors.split ||
                  (examMax > 0 && exam !== null && Number.isFinite(exam) && examOf && examOf !== examMax && !errors.exam
                    ? `${fmt(exam)}/${fmt(examOf)} = ${fmt((exam / examOf) * 100)}% → ${fmt((exam / examOf) * examMax)} of ${fmt(examMax)}. `
                    : "") + (errors.split ? "" : splitText(cw))}
              </p>
            </div>
          </div>
        )}
        {mode === "grade" && (
          <Field label="Grade" hint="when your results only show the letter">
            <Select value={f.grade} onChange={(e) => set({ grade: e.target.value })}>
              {s.bands.map((b) => (
                <option key={b.grade} value={b.grade}>
                  {b.grade}
                  {b.points !== null ? ` (${b.points} points)` : ` (${b.min}+)`}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label="Credits" hint={errors.credits ? <span className="text-bad">{errors.credits}</span> : "optional"}>
            <Input inputMode="decimal" value={f.credits} onChange={(e) => set({ credits: e.target.value })} placeholder="same as others" />
          </Field>
          <label className="flex h-9 items-center gap-2 text-[13px] text-muted">
            <Checkbox checked={f.supp} onChange={() => set({ supp: !f.supp })} label="Supplementary exam" />
            Supp / retake
          </label>
        </div>
        <p className="min-h-5 text-[13px] text-muted">
          {preview ? (
            <>
              ={preview.mark !== null && <span className="font-semibold text-fg tabular-nums"> {fmt(preview.mark)}</span>}{" "}
              <Badge className="bg-accent/12 text-accent">{preview.grade}</Badge>
              {s.basis === "points" && preview.points !== null && <span> · {preview.points} points</span>}
              {capped && <span className="text-warn"> · capped at the pass mark ({s.passMark}) for a supp</span>}
            </>
          ) : mode === "catexam" && ok && (soFar || exam !== null) ? (
            <>
              {soFar && `Coursework ${fmt(soFar.score)}/${fmt(soFar.outOf)} so far. `}
              {stillToCome.length > 0 && `Still to come: ${stillToCome.join(", ")} (0 until it’s in). `}
              {exam === null && "Add the exam when it’s out."}
            </>
          ) : null}
        </p>
        {ladder && soFar && (
          <div className="rounded-lg bg-surface-2 px-3 py-2">
            <p className="mb-1.5 text-xs text-muted">
              Exam needed for each grade (out of {fmt(ladder[0]?.outOf ?? 0)}){stillToCome.length ? ", counting what’s not out yet as 0" : ""}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ladder.map((x) => (
                <span
                  key={x.grade}
                  className={cn(
                    "rounded-md border px-2 py-0.5 text-[13px] tabular-nums",
                    x.need > x.outOf ? "border-line text-faint line-through" : x.need <= 0 ? "border-ok/40 text-ok" : "border-line-strong text-fg"
                  )}
                >
                  <span className="font-semibold">{x.grade}</span> {x.need <= 0 ? "✓" : x.need > x.outOf ? "—" : x.need}
                </span>
              ))}
            </div>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function TermNameModal({
  s,
  title,
  initial = "",
  initialGoal = null,
  onSave,
  onDelete,
  onClose,
}: {
  s: GradingSystem;
  title: string;
  initial?: string;
  initialGoal?: number | null;
  onSave: (name: string, goal: number | null) => void;
  onDelete?: () => boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  // The target that semester, for the progress graph: a class, a number of your own, or none.
  const classOfGoal = initialGoal === null ? "" : s.classes.find((c) => Math.abs(c.min - initialGoal) < 1e-9)?.label;
  const [pick, setPick] = useState(initialGoal === null ? "" : (classOfGoal ?? "custom"));
  const [custom, setCustom] = useState(initialGoal !== null && !classOfGoal ? String(initialGoal) : "");
  const top = s.basis === "mark" ? 100 : s.scaleMax;
  const customVal = parse(custom);
  const goal = pick === "" ? null : pick === "custom" ? customVal : (s.classes.find((c) => c.label === pick)?.min ?? null);
  const ok = pick !== "custom" || (customVal !== null && Number.isFinite(customVal) && customVal > 0 && customVal <= top);
  const save = () => {
    if (!ok) return;
    onSave(name.trim() || "Semester", goal);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          {onDelete && (
            <Button variant="danger" className="mr-auto" onClick={() => onDelete() && onClose()}>
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Name">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Year 1 Semester 1" maxLength={60} />
        </Field>
        <Field label="Your target that semester" hint="optional, for the progress graph">
          <Select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">None</option>
            {s.classes.map((c) => (
              <option key={c.label} value={c.label}>
                {c.label} ({s.basis === "mark" ? c.min : formatScore(c.min, s)}+)
              </option>
            ))}
            <option value="custom">{s.basis === "mark" ? "A mean of my choice" : "A GPA of my choice"}</option>
          </Select>
        </Field>
        {pick === "custom" && (
          <Field label={s.basis === "mark" ? "Mean mark" : `GPA (out of ${top})`} hint={!ok && custom.trim() ? <span className="text-bad">{`above 0, up to ${top}`}</span> : undefined}>
            <Input inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={s.basis === "mark" ? "e.g. 65" : "e.g. 3.5"} />
          </Field>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ grading system editor */

type Row<T> = { [K in keyof T]: string } & { key: string };

function SystemModal({ initial, onClose }: { initial: GradingSystem; onClose: () => void }) {
  const toBand = (b: GradeBand): Row<GradeBand> => ({ key: uid(), grade: b.grade, min: String(b.min), points: b.points === null ? "" : String(b.points) });
  const toClass = (c: ClassBand): Row<ClassBand> => ({ key: uid(), label: c.label, min: String(c.min) });
  const [basis, setBasis] = useState(initial.basis);
  const [scaleMax, setScaleMax] = useState(initial.basis === "points" ? initial.scaleMax : 4);
  const [bands, setBands] = useState(initial.bands.map(toBand));
  const [classes, setClasses] = useState(initial.classes.map(toClass));
  const [passMark, setPassMark] = useState(String(initial.passMark));
  const [catOutOf, setCatOutOf] = useState(String(initial.catOutOf));
  const [assignW, setAssignW] = useState(initial.assignmentWeight === null ? "" : String(initial.assignmentWeight));
  const [practW, setPractW] = useState(initial.practicalWeight === null ? "" : String(initial.practicalWeight));
  const [capSupp, setCapSupp] = useState(initial.capSupp);
  const [retake, setRetake] = useState(initial.retake);
  const toFlag = (f: TermFlag): Row<TermFlag> => ({ key: uid(), label: f.label, op: f.op, value: String(f.value) });
  const [flags, setFlags] = useState(initial.termFlags.map(toFlag));

  const load = (p: Exclude<GradingPreset, "custom">) => {
    const x = PRESETS[p];
    setBasis(x.basis);
    setScaleMax(x.basis === "points" ? x.scaleMax : 4);
    setBands(x.bands.map(toBand));
    setClasses(x.classes.map(toClass));
    setPassMark(String(x.passMark));
    setCatOutOf(String(x.catOutOf));
    setAssignW(x.assignmentWeight === null ? "" : String(x.assignmentWeight));
    setPractW(x.practicalWeight === null ? "" : String(x.practicalWeight));
    setCapSupp(x.capSupp);
    setRetake(x.retake);
    setFlags(x.termFlags.map(toFlag));
  };

  const classMax = basis === "mark" ? 100 : scaleMax;
  const n = (v: string) => parse(v);
  const inRange = (v: string, max: number, required = true) => {
    const x = n(v);
    return x === null ? !required : Number.isFinite(x) && x >= 0 && x <= max;
  };
  const bandErr = bands.some((b) => !b.grade.trim() || !inRange(b.min, 100) || (basis === "points" && !inRange(b.points, scaleMax)));
  const dupGrade = new Set(bands.map((b) => b.grade.trim())).size !== bands.length;
  const classErr = classes.some((c) => !c.label.trim() || !inRange(c.min, classMax));
  const splitTotal = (n(catOutOf) ?? 0) + (n(assignW) ?? 0) + (n(practW) ?? 0);
  const splitOk = inRange(catOutOf, 100) && inRange(assignW, 100, false) && inRange(practW, 100, false) && splitTotal <= 100;
  const flagErr = flags.some((f) => !f.label.trim() || !inRange(f.value, classMax));
  const ok = bands.length > 0 && !bandErr && !dupGrade && !classErr && !flagErr && inRange(passMark, 100) && splitOk;

  const draft = (): GradingSystem => ({
    preset: "custom",
    basis,
    scaleMax: basis === "points" ? scaleMax : 100,
    bands: bands.map((b) => ({ grade: b.grade.trim(), min: n(b.min)!, points: basis === "points" ? n(b.points) : null })),
    classes: classes.map((c) => ({ label: c.label.trim(), min: n(c.min)! })),
    passMark: n(passMark)!,
    catOutOf: n(catOutOf)!,
    assignmentWeight: n(assignW),
    practicalWeight: n(practW),
    capSupp,
    retake,
    termFlags: flags.map((f) => ({ label: f.label.trim(), op: f.op === "below" ? "below" : "atLeast", value: n(f.value)! })),
  });

  const save = () => {
    if (!ok) return;
    setGradingSystem(draft());
    onClose();
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Grading system"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Start from</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => load("mean")}>
              Mean mark preset
            </Button>
            <Button variant="outline" size="sm" onClick={() => load("gpa4")}>
              GPA out of 4 preset
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-faint">Then change anything to match your student handbook.</p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Your average is a</span>
            <Segmented<"mark" | "points">
              value={basis}
              onChange={setBasis}
              options={[
                { value: "mark", label: "Mean mark" },
                { value: "points", label: "GPA" },
              ]}
            />
          </div>
          {basis === "points" && (
            <Field label="GPA out of" className="w-28">
              <Select value={scaleMax} onChange={(e) => setScaleMax(Number(e.target.value))}>
                <option value={4}>4.0</option>
                <option value={5}>5.0</option>
              </Select>
            </Field>
          )}
        </div>

        <div>
          <span className="mb-1.5 flex items-baseline justify-between text-[13px] font-medium text-muted">
            Grades
            {dupGrade && <span className="text-xs font-normal text-bad">each grade once</span>}
          </span>
          <div className="space-y-2">
            <div className={cn("grid gap-2 text-[11px] font-medium tracking-wide text-faint uppercase", basis === "points" ? "grid-cols-[1fr_1fr_1fr_28px]" : "grid-cols-[1fr_1fr_28px]")}>
              <span>Grade</span>
              <span>From mark</span>
              {basis === "points" && <span>Points</span>}
              <span />
            </div>
            {bands.map((b, i) => (
              <div key={b.key} className={cn("grid items-center gap-2", basis === "points" ? "grid-cols-[1fr_1fr_1fr_28px]" : "grid-cols-[1fr_1fr_28px]")}>
                <Input aria-label="Grade" value={b.grade} maxLength={12} onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, grade: e.target.value } : x)))} />
                <Input
                  aria-label="From mark"
                  inputMode="decimal"
                  value={b.min}
                  className={cn(!inRange(b.min, 100) && "border-bad/70")}
                  onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))}
                />
                {basis === "points" && (
                  <Input
                    aria-label="Points"
                    inputMode="decimal"
                    value={b.points}
                    className={cn(!inRange(b.points, scaleMax) && "border-bad/70")}
                    onChange={(e) => setBands(bands.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))}
                  />
                )}
                <Button variant="ghost" size="icon-sm" aria-label={`Remove grade ${b.grade}`} onClick={() => setBands(bands.filter((_, j) => j !== i))}>
                  <X size={14} />
                </Button>
              </div>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="mt-1 -ml-1 text-accent" onClick={() => setBands([...bands, { key: uid(), grade: "", min: "", points: "" }])}>
            <Plus size={14} /> Add grade
          </Button>
        </div>

        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Degree classes</span>
          {classes.length === 0 && (
            <p className="mb-2 text-xs text-faint">
              None yet. If your uni gives classes or honours (First Class, Distinction…), add them with the {basis === "mark" ? "mean mark" : "GPA"} each starts at. Your handbook has the cut-offs.
            </p>
          )}
          <div className="space-y-2">
            {classes.map((c, i) => (
              <div key={c.key} className="grid grid-cols-[1fr_88px_28px] items-center gap-2">
                <Input aria-label="Class" value={c.label} maxLength={60} placeholder="e.g. First Class Honours" onChange={(e) => setClasses(classes.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Input
                  aria-label={basis === "mark" ? "From mean mark" : "From GPA"}
                  inputMode="decimal"
                  value={c.min}
                  placeholder={basis === "mark" ? "from" : "from GPA"}
                  className={cn(!inRange(c.min, classMax) && "border-bad/70")}
                  onChange={(e) => setClasses(classes.map((x, j) => (j === i ? { ...x, min: e.target.value } : x)))}
                />
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${c.label || "class"}`} onClick={() => setClasses(classes.filter((_, j) => j !== i))}>
                  <X size={14} />
                </Button>
              </div>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="mt-1 -ml-1 text-accent" onClick={() => setClasses([...classes, { key: uid(), label: "", min: "" }])}>
            <Plus size={14} /> Add class
          </Button>
        </div>

        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Semester labels</span>
          {flags.length === 0 && (
            <p className="mb-2 text-xs text-faint">Optional: labels a semester’s {basis === "mark" ? "mean" : "GPA"} can earn, like Dean’s List or academic probation.</p>
          )}
          <div className="space-y-2">
            {flags.map((f, i) => (
              <div key={f.key} className="grid grid-cols-[1fr_96px_72px_28px] items-center gap-2">
                <Input aria-label="Label" value={f.label} maxLength={40} placeholder="e.g. Dean’s List" onChange={(e) => setFlags(flags.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Select aria-label="When" value={f.op} onChange={(e) => setFlags(flags.map((x, j) => (j === i ? { ...x, op: e.target.value } : x)))}>
                  <option value="atLeast">from</option>
                  <option value="below">below</option>
                </Select>
                <Input
                  aria-label={basis === "mark" ? "Mean mark" : "GPA"}
                  inputMode="decimal"
                  value={f.value}
                  className={cn(!inRange(f.value, classMax) && "border-bad/70")}
                  onChange={(e) => setFlags(flags.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                />
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.label || "label"}`} onClick={() => setFlags(flags.filter((_, j) => j !== i))}>
                  <X size={14} />
                </Button>
              </div>
            ))}
          </div>
          <Button variant="ghost" size="sm" className="mt-1 -ml-1 text-accent" onClick={() => setFlags([...flags, { key: uid(), label: "", op: "atLeast", value: "" }])}>
            <Plus size={14} /> Add label
          </Button>
        </div>

        <div>
          <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[13px] font-medium text-muted">
            Usual split of the 100 marks
            <span className={cn("text-xs font-normal", splitTotal > 100 ? "text-bad" : "text-faint")}>
              {splitTotal > 100 ? "more than 100" : `exam out of ${fmt(100 - splitTotal)}`}
            </span>
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["CATs", catOutOf, setCatOutOf, true],
                ["Assignments", assignW, setAssignW, false],
                ["Practicals", practW, setPractW, false],
              ] as const
            ).map(([lbl, v, setV, req]) => (
              <Field key={lbl} label={<span className="text-xs">{lbl}</span>}>
                <Input inputMode="decimal" value={v} placeholder="N/A" className={cn("text-center", !inRange(v, 100, !req) && "border-bad/70")} onChange={(e) => setV(e.target.value)} />
              </Field>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-faint">What a new unit starts with. Each unit can change it, and several CATs (or assignments) are averaged. Leave a box empty if it doesn’t count.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Pass mark">
            <Input inputMode="decimal" value={passMark} className={cn(!inRange(passMark, 100) && "border-bad/70")} onChange={(e) => setPassMark(e.target.value)} />
          </Field>

        </div>
        <label className="flex items-start gap-2.5 text-[13px] text-muted">
          <span className="pt-0.5">
            <Checkbox checked={capSupp} onChange={() => setCapSupp(!capSupp)} label="Cap supplementary exams at the pass mark" />
          </span>
          <span>
            Cap supps at the pass mark
            <span className="block text-xs text-faint">Many unis record a passed supplementary exam as the pass mark, whatever you scored.</span>
          </span>
        </label>
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">When you retake a unit (tick “Supp / retake” on the new attempt)</span>
          <Segmented<"replace" | "both">
            value={retake}
            onChange={setRetake}
            options={[
              { value: "replace", label: "New mark replaces the old" },
              { value: "both", label: "Both count" },
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ profile card */

/** The profile's grades line: overall mean / GPA and class. */
export function ProfileGradesCard() {
  const data = useData()!;
  const s = data.grades.system;
  const avg = s ? average(countedResults(data.grades, s), s) : null;
  const cls = s && avg?.value != null ? classOf(avg.value, s) : null;
  return (
    <Link href="/grades/" className="block">
      <Card className="flex items-center gap-3 p-4 transition hover:border-line-strong">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
          <Award size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium tracking-wide text-muted uppercase">Grades</span>
          {s && avg?.value != null ? (
            <>
              <span className="block text-[15px] font-semibold tracking-tight">
                {s.basis === "mark" ? "Mean" : "GPA"} {formatScore(avg.value, s)}
              </span>
              {cls && <span className="block truncate text-xs text-muted">{cls.label}</span>}
            </>
          ) : (
            <span className="block text-sm text-muted">Track your marks, mean or GPA and your class</span>
          )}
        </span>
        <ChevronRight size={16} className="shrink-0 text-faint" />
      </Card>
    </Link>
  );
}
