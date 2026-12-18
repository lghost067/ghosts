"use client";

import { Check, Target as TargetIcon } from "lucide-react";
import { useState } from "react";
import { setTarget } from "@/lib/actions";
import { bandFor, formatScore } from "@/lib/grades";
import { ceilMark, LATER, planTarget, targetLabel, type TargetPlan, type UnitNeed } from "@/lib/targets";
import { useData } from "@/lib/store";
import type { AppData, GradingSystem, Target } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, Button, Card, Field, Input, Modal, Segmented } from "./ui";

/** The plan for the target set, or null (no target / no grading system). */
export function targetPlanFor(data: AppData): TargetPlan | null {
  const s = data.grades.system;
  const t = data.grades.target;
  if (!s || !t) return null;
  return planTarget(data.grades, s, data.semester, data.units, t);
}

const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "Exam 47/70", "62 total", "B (60+)" — what one unit needs, short enough for a row. */
export function needText(u: UnitNeed, s: GradingSystem): string {
  const grade = s.basis === "points" ? bandFor(u.need, s)?.grade : null;
  if (u.covered) return "covered ✓";
  if (u.key === LATER) return grade ? `${grade} · ${ceilMark(u.need)}+ average` : `${ceilMark(u.need)} average`;
  if (u.examNeed !== null && u.examShare !== null)
    return `exam ${ceilMark(u.examNeed)}/${fmtNum(u.examOf ?? u.examShare)}${u.assumesZero ? "*" : ""}${grade ? ` (${grade})` : ""}`;
  return grade ? `${grade} · ${ceilMark(u.need)}+` : `${ceilMark(u.need)} total`;
}

export function TargetCard({ s, plan }: { s: GradingSystem; plan: TargetPlan | null }) {
  const data = useData()!;
  const [editing, setEditing] = useState(false);
  const t = data.grades.target ?? null;

  if (!t || !plan) {
    return (
      <>
        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <TargetIcon size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Set a target</p>
            <p className="text-xs text-muted">See the exam mark each unit needs to hit {s.classes[0]?.label ?? "your goal"}.</p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setEditing(true)}>
            Set
          </Button>
        </Card>
        {editing && <TargetModal s={s} initial={null} onClose={() => setEditing(false)} />}
      </>
    );
  }

  const label = targetLabel(t, s);
  const where = plan.scope === "semester" ? "this semester" : "overall";
  const show = (v: number) => formatScore(v, s);
  const fallback = plan.best !== null ? s.classes.find((c) => c.min <= plan.best! + 1e-9 && c.min < t.value) : null;
  const left = plan.units.length;

  let headline: string;
  let detail: string | null = null;
  let tone = "text-fg";
  switch (plan.state) {
    case "made":
      headline = "You made it 🎉";
      detail = plan.now !== null ? `${s.basis === "mark" ? "Mean" : "GPA"} ${show(plan.now)} ${where}.` : null;
      tone = "text-ok";
      break;
    case "missed":
      headline = "Missed it this time";
      detail = plan.now !== null ? `${s.basis === "mark" ? "Mean" : "GPA"} ${show(plan.now)}, ${show(t.value - plan.now)} short.` : null;
      tone = "text-warn";
      break;
    case "secured":
      headline = "Locked in 🎉";
      detail = `Even 0 in what’s left keeps you there. (Don’t test that 😭)`;
      tone = "text-ok";
      break;
    case "out-of-reach":
      headline = `Out of reach ${where}`;
      detail = `Full marks in all ${left} unit${left === 1 ? "" : "s"} left gets you ${show(plan.best!)}.`;
      tone = "text-bad";
      break;
    default:
      headline =
        s.basis === "mark" && plan.level !== null && plan.units.every((u) => !u.atMax && !u.covered)
          ? plan.units.some((u) => u.key === LATER)
            ? `Aim for ${ceilMark(plan.level)} in every unit from here on`
            : `Aim for ${ceilMark(plan.level)} in each unit left`
          : `What the ${left} unit${left === 1 ? "" : "s"} left need`;
      detail = plan.units.some((u) => u.atMax) ? "Some units can’t get there even with full marks, so the others pick up the slack." : null;
  }

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
          <TargetIcon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium tracking-wide text-muted uppercase">
            Target · {where}
          </p>
          <p className="text-[15px] leading-snug font-semibold tracking-tight">{label}</p>
          <p className={cn("mt-1 text-sm font-medium", tone)}>{headline}</p>
          {detail && <p className="mt-0.5 text-xs text-muted">{detail}</p>}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Change
        </Button>
      </div>
      {(plan.state === "plan" || plan.state === "out-of-reach") && left > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {plan.units.map((u) => (
            <li key={u.key} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {u.key === LATER ? (
                  <span className="text-muted">
                    Later semesters{" "}
                    <span className="text-faint">
                      · {fmtNum(u.weight)} {data.grades.terms.some((t) => t.results.some((r) => r.credits)) ? "credits" : "units"}
                    </span>
                  </span>
                ) : (
                  <>
                    <span className="mr-1.5 font-mono text-[12px] text-faint">{u.code}</span>
                    {u.name !== u.code && u.name}
                  </>
                )}
              </span>
              {u.atMax && plan.state === "plan" && <Badge className="bg-warn/12 text-warn">max</Badge>}
              <span className={cn("shrink-0 font-medium tabular-nums", u.covered ? "text-ok" : "text-fg")}>{needText(u, s)}</span>
            </li>
          ))}
        </ul>
      )}
      {(plan.state === "plan" || plan.state === "out-of-reach") && plan.units.some((u) => u.assumesZero) && (
        <p className="mt-1 text-xs text-faint">* counts coursework that isn’t out yet as 0, so it drops once that’s in.</p>
      )}
      {plan.state === "out-of-reach" && fallback && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setTarget({ ...t, value: fallback.min })}>
          Aim for {fallback.label} instead
        </Button>
      )}
      {editing && <TargetModal s={s} initial={t} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function TargetModal({ s, initial, onClose }: { s: GradingSystem; initial: Target | null; onClose: () => void }) {
  const data = useData()!;
  const hasSemester = !!data.semester;
  const [scope, setScope] = useState<Target["scope"]>(initial?.scope ?? (hasSemester ? "semester" : "overall"));
  const top = s.basis === "mark" ? 100 : s.scaleMax;
  const isClass = (v: number) => s.classes.some((c) => Math.abs(c.min - v) < 1e-9);
  const [value, setValue] = useState(initial ? String(initial.value) : String(s.classes[0]?.min ?? (s.basis === "mark" ? 70 : 3.5)));
  const [custom, setCustom] = useState(initial ? !isClass(initial.value) : !s.classes.length);
  const v = Number(value.replace(",", "."));
  const [degree, setDegree] = useState(data.grades.degreeCredits ? String(data.grades.degreeCredits) : "");
  const d = degree.trim() === "" ? null : Number(degree.replace(",", "."));
  const degreeOk = d === null || (Number.isFinite(d) && d > 0 && d <= 1000);
  const ok = value.trim() !== "" && Number.isFinite(v) && v > 0 && v <= top && degreeOk;

  const save = () => {
    if (!ok) return;
    setTarget({ value: v, scope }, scope === "overall" ? d : undefined);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Your target"
      footer={
        <>
          {initial && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                setTarget(null);
                onClose();
              }}
            >
              Remove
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
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">For</span>
          <Segmented<Target["scope"]>
            value={scope}
            onChange={setScope}
            options={[
              ...(hasSemester ? [{ value: "semester" as const, label: "This semester" }] : []),
              { value: "overall" as const, label: "Overall (all semesters)" },
            ]}
          />
        </div>
        <div className="grid gap-2">
          {s.classes.map((c) => {
            const on = !custom && Math.abs(Number(value) - c.min) < 1e-9;
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setCustom(false);
                  setValue(String(c.min));
                }}
                className={cn(
                  "flex items-center gap-3 rounded-xl border p-3 text-left transition",
                  on ? "border-accent/60 bg-accent/[0.07]" : "border-line hover:border-line-strong"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{c.label}</span>
                  <span className="block text-xs text-muted">
                    {s.basis === "mark" ? `mean ${c.min}+` : `GPA ${formatScore(c.min, s)}+`}
                  </span>
                </span>
                {on && <Check size={16} className="text-accent" />}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCustom(true)}
            className={cn("rounded-xl border p-3 text-left text-sm font-medium transition", custom ? "border-accent/60 bg-accent/[0.07]" : "border-line hover:border-line-strong")}
          >
            {s.basis === "mark" ? "A mean mark of my choice" : "A GPA of my choice"}
          </button>
        </div>
        {custom && (
          <Field label={s.basis === "mark" ? "Mean mark" : `GPA (out of ${top})`} hint={!ok && value.trim() ? <span className="text-bad">{`above 0, up to ${top}`}</span> : undefined}>
            <Input autoFocus inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={s.basis === "mark" ? "e.g. 65" : "e.g. 3.5"} />
          </Field>
        )}
        {scope === "overall" && (
          <Field
            label={data.grades.terms.some((t) => t.results.some((r) => r.credits)) ? "Credits in your whole degree" : "Units in your whole degree"}
            hint={!degreeOk ? <span className="text-bad">a number above 0</span> : "optional"}
          >
            <Input inputMode="decimal" value={degree} onChange={(e) => setDegree(e.target.value)} placeholder="e.g. 51" />
            <span className="mt-1.5 block text-xs text-faint">So the semesters still to come share the need too, not just this one.</span>
          </Field>
        )}
        <p className="text-xs leading-relaxed text-faint">
          Schoolmate shares what’s needed evenly across the units you haven’t got a final mark for, using the coursework you’ve already typed in.
        </p>
      </div>
    </Modal>
  );
}
