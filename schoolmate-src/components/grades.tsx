"use client";

import { Award, Calculator, ChevronRight, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { addTerm, removeAllGrades, removeResult, removeTerm, renameTerm, saveResult, setGradingSystem } from "@/lib/actions";
import {
  average,
  countedResults,
  failedResults,
  parseSum,
  replacedIds,
  termFlagsFor,
  blankResult,
  classOf,
  currentRows,
  currentTerm,
  formatScore,
  gradeOf,
  nextClass,
  PRESET_INFO,
  PRESETS,
  scaleLabel,
} from "@/lib/grades";
import { useData } from "@/lib/store";
import type { ClassBand, GradeBand, GradeTerm, GradingPreset, GradingSystem, Result, TermFlag, Unit } from "@/lib/types";
import { cn, plural, tint, uid } from "@/lib/utils";
import { ProgressRing } from "./ProgressRing";
import { Badge, Button, Card, Checkbox, Field, Input, Modal, SectionTitle, Segmented, Select } from "./ui";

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
  const past = data.grades.terms.filter((t) => t.id !== term?.id);
  return (
    <div className="space-y-5">
      <Summary s={s} />
      {data.semester && <CurrentTermCard s={s} term={term} units={data.units} name={data.semester.name} replaced={replaced} />}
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
  return `${grades}${s.bands.length > 4 ? "…" : ""} · ${s.basis === "mark" ? "mean mark" : `GPA /${s.scaleMax}`} · CAT ${s.catOutOf} + exam ${100 - s.catOutOf}`;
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

function CurrentTermCard({ s, term, units, name, replaced }: { s: GradingSystem; term: GradeTerm | null; units: Unit[]; name: string; replaced: Set<string> }) {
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
      {adding && <TermNameModal title="Add a past semester" onSave={(n) => addTerm(n)} onClose={() => setAdding(false)} />}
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
          title="Edit semester"
          initial={term.name}
          onSave={(n) => renameTerm(term.id, n)}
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
  onClick: () => void;
}) {
  const g = result ? gradeOf(result, s) : null;
  const pass = g?.mark != null ? g.mark >= s.passMark : g ? (g.points ?? 1) > 0 : true;
  const partial = result && !g && result.cat !== null ? `CAT ${fmt(result.cat)}/${s.catOutOf}` : null;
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
          <span className="text-xs text-faint">{partial ?? "Add mark"}</span>
        )}
      </button>
    </li>
  );
}

/* ------------------------------------------------------------------ edit one result */

type Mode = "mark" | "catexam" | "grade";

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
  const initialMode: Mode = result.cat !== null || result.exam !== null ? "catexam" : result.mark === null && result.grade ? "grade" : "mark";
  const [mode, setMode] = useState<Mode>(initialMode);
  const str = (n: number | null) => (n === null ? "" : String(n));
  const [f, setF] = useState({
    code: result.code,
    name: result.name,
    mark: str(result.mark),
    cat: str(result.cat),
    exam: str(result.exam),
    grade: result.grade || s.bands[0]?.grade || "",
    credits: str(result.credits),
    supp: result.supp,
  });
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  const examOutOf = 100 - s.catOutOf;

  const mark = parse(f.mark);
  // "8+9+9": several CATs and an assignment, added up.
  const cat = parseSum(f.cat);
  const exam = parseSum(f.exam);
  const credits = parse(f.credits);
  const bad = (v: number | null, max: number) => v !== null && (!Number.isFinite(v) || v < 0 || v > max);
  const errors = {
    mark: mode === "mark" && bad(mark, 100) ? "0 to 100" : "",
    cat: mode === "catexam" && bad(cat, s.catOutOf) ? `0 to ${s.catOutOf}` : "",
    exam: mode === "catexam" && bad(exam, examOutOf) ? `0 to ${examOutOf}` : "",
    credits: bad(credits, 60) || credits === 0 ? "1 to 60" : "",
    name: !fixedName && !f.code.trim() && !f.name.trim() ? "add a code or a name" : "",
  };
  const ok = !Object.values(errors).some(Boolean);

  const next: Result = {
    ...result,
    code: fixedName ? result.code : f.code.trim().toUpperCase(),
    name: fixedName ? result.name : f.name.trim(),
    mark: mode === "mark" ? mark : null,
    cat: mode === "catexam" ? cat : null,
    exam: mode === "catexam" ? exam : null,
    grade: mode === "grade" ? f.grade : "",
    credits,
    supp: f.supp,
  };
  const preview = ok ? gradeOf(next, s) : null;
  const capped = ok && next.supp && s.capSupp && preview?.mark !== null && (mode === "mark" ? (mark ?? 0) : (cat ?? 0) + (exam ?? 0)) > s.passMark;

  const save = () => {
    if (!ok) return;
    onSave(next);
    onClose();
  };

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
              { value: "catexam", label: "CAT + exam" },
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
          <div className="grid grid-cols-2 gap-3">
            <Field label={`CAT (out of ${s.catOutOf})`} hint={errors.cat && <span className="text-bad">{errors.cat}</span>}>
              <Input autoFocus={!!fixedName} inputMode="text" value={f.cat} onChange={(e) => set({ cat: e.target.value })} placeholder={`e.g. ${Math.round(s.catOutOf * 0.8)}`} />
            </Field>
            <Field label={`Exam (out of ${examOutOf})`} hint={errors.exam && <span className="text-bad">{errors.exam}</span>}>
              <Input inputMode="text" value={f.exam} onChange={(e) => set({ exam: e.target.value })} placeholder="not yet" />
            </Field>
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
          ) : mode === "catexam" && cat !== null && exam === null ? (
            `CAT ${Number.isFinite(cat) ? fmt(cat) : "?"}/${s.catOutOf} so far. Add the exam mark when it’s out.`
          ) : mode === "catexam" ? (
            "Several CATs or an assignment? Add them up with +, like 8+9+9 (a missed one is 0)."
          ) : null}
        </p>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function TermNameModal({
  title,
  initial = "",
  onSave,
  onDelete,
  onClose,
}: {
  title: string;
  initial?: string;
  onSave: (name: string) => void;
  onDelete?: () => boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  const save = () => {
    onSave(name.trim() || "Semester");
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
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Name">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Year 1 Semester 1" maxLength={60} />
        </Field>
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
  const flagErr = flags.some((f) => !f.label.trim() || !inRange(f.value, classMax));
  const ok = bands.length > 0 && !bandErr && !dupGrade && !classErr && !flagErr && inRange(passMark, 100) && inRange(catOutOf, 100);

  const draft = (): GradingSystem => ({
    preset: "custom",
    basis,
    scaleMax: basis === "points" ? scaleMax : 100,
    bands: bands.map((b) => ({ grade: b.grade.trim(), min: n(b.min)!, points: basis === "points" ? n(b.points) : null })),
    classes: classes.map((c) => ({ label: c.label.trim(), min: n(c.min)! })),
    passMark: n(passMark)!,
    catOutOf: n(catOutOf)!,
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

        <div className="grid grid-cols-2 gap-3">
          <Field label="Pass mark">
            <Input inputMode="decimal" value={passMark} className={cn(!inRange(passMark, 100) && "border-bad/70")} onChange={(e) => setPassMark(e.target.value)} />
          </Field>
          <Field label="CAT is out of" hint={inRange(catOutOf, 100) ? `exam out of ${100 - (n(catOutOf) ?? 0)}` : undefined}>
            <Input inputMode="decimal" value={catOutOf} className={cn(!inRange(catOutOf, 100) && "border-bad/70")} onChange={(e) => setCatOutOf(e.target.value)} />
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
