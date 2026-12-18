/**
 * Runs test/fixtures/grades/mock-3rd-year.json (a made-up 3rd year, with the answers the app must give)
 * through the engine the way she'd type it in: 2 CATs (averaged, worth 20) and an assignment (10) per
 * unit, exam /70, credits, a capped supp, and a CAT that isn't out yet left empty.
 */
import { readFileSync } from "node:fs";
import { average, blankResult, classOf, countedResults, courseworkSoFar, finalMark, formatScore, gradeOf, PRESETS } from "../lib/grades";
import { progressSeries, progressInsights } from "../lib/gradeProgress";
import { ceilMark, examNeedsByGrade, planTarget } from "../lib/targets";
import type { Grades, GradingSystem, GradeTerm, Result, Semester, Unit } from "../lib/types";

type MUnit = { code: string; name: string; credit_units: number; cat1: number | null; cat2: number | null; assignment: number | null; exam: number | null; pending?: string[]; supplementary?: { supp_exam_out_of_100: number } };
type Mock = {
  semesters: { term: string; status: string; units: MUnit[] }[];
  expected: {
    per_unit: Record<string, { total: number; final_mark: number; grade: string }>;
    per_semester: Record<string, { credit_units: number; weighted_mean: number; simple_mean: number; change_from_previous: number | null; classification_if_final: string }>;
    cumulative_after_each_semester: Record<string, { credit_units: number; weighted_mean: number }>;
    current_standing: { cumulative_weighted_mean: number; current_classification: string; best_unit: { code: string; mark: number }; worst_unit: { code: string; mark: number }; grade_counts: Record<string, number>; trend: string };
    targets: { assumed_degree_total_credit_units: number; required_mean_in_remaining_units: Record<string, number>; Y3S1_exam_targets_out_of_70: Record<string, { coursework_so_far: number; exam_needed_for_B_60: number; exam_needed_for_A_70: number }> };
  };
};
const mock: Mock = JSON.parse(readFileSync(new URL("../test/fixtures/grades/mock-3rd-year.json", import.meta.url), "utf8"));
const e = mock.expected;

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

// Kilimani's scheme in the app: the mean mark preset, labels as the uni words them, usual split CATs 20 + assignment 10.
const s: GradingSystem = {
  ...PRESETS.mean,
  preset: "custom",
  classes: [
    { label: "First Class Honours", min: 70 },
    { label: "Second Class Honours (Upper)", min: 60 },
    { label: "Second Class Honours (Lower)", min: 50 },
    { label: "Pass", min: 40 },
  ],
  catOutOf: 20,
  assignmentWeight: 10,
};

/** As typed in: a missed mark is 0; one listed as pending is left empty (not out yet). */
const toResult = (u: MUnit, i: number, unitId: string | null): Result => {
  const mark = (v: number | null, key: string) => (v === null ? (u.pending?.includes(key) ? null : 0) : v);
  const supp = u.supplementary;
  return blankResult(`${u.code}-${i}`, {
    unitId,
    code: u.code,
    name: u.name,
    credits: u.credit_units,
    // A supp: the final mark is the supp's mark, capped at the pass mark (the "Supp / retake" tick).
    ...(supp
      ? { mark: supp.supp_exam_out_of_100, supp: true }
      : {
          coursework: {
            cats: { weight: 20, marks: [{ score: mark(u.cat1, "cat1"), outOf: 10 }, { score: mark(u.cat2, "cat2"), outOf: 10 }] },
            assignments: { weight: 10, marks: [{ score: mark(u.assignment, "assignment"), outOf: 10 }] },
            practicals: null,
          },
          exam: u.exam,
        }),
  });
};

const current = mock.semesters.find((t) => t.status === "in_progress")!;
const sem: Semester = { name: current.term, startDate: "2026-09-07", endDate: "2027-01-29", teachingWeeks: 13 };
const units: Unit[] = current.units.map((u, i) => ({ id: `u${i}`, code: u.code, name: u.name, lecturer: "", color: "#fff", classesPerWeek: 1 }));
const terms: GradeTerm[] = mock.semesters.map((t) =>
  t === current
    ? { id: t.term, name: t.term, semesterStart: sem.startDate, results: t.units.map((u, i) => toResult(u, i, `u${i}`)) }
    : { id: t.term, name: t.term, goal: 65, results: t.units.map((u, i) => toResult(u, i, null)) }
);
const g: Grades = { system: s, target: null, terms };

console.log("Units");
for (const t of mock.semesters.filter((x) => x !== current))
  for (const u of t.units) {
    const r = terms.find((x) => x.id === t.term)!.results.find((x) => x.code === u.code)!;
    const want = e.per_unit[u.code];
    const raw = u.supplementary ? (u.cat1! + u.cat2! + u.assignment! + u.exam!) : finalMark({ ...r, supp: false }, s);
    const got = gradeOf(r, s)!;
    ok(raw === want.total && got.mark === want.final_mark && got.grade === want.grade, `${u.code}: ${raw}${raw !== got.mark ? ` → ${got.mark}` : ""} ${got.grade}`);
  }

console.log("\nSemesters");
const pts = progressSeries(g, s, sem, units);
const done = pts.filter((p) => !p.partial);
for (const [i, p] of done.entries()) {
  const want = e.per_semester[p.name];
  const cum = e.cumulative_after_each_semester[p.name];
  const simple = average(terms.find((t) => t.id === p.termId)!.results.map((r) => ({ ...r, credits: null })), s).value!;
  const change = i ? p.value - done[i - 1].value : null;
  ok(
    r2(p.value) === want.weighted_mean && r2(simple) === want.simple_mean && r2(p.overall) === cum.weighted_mean && classOf(p.value, s)?.label === want.classification_if_final,
    `${p.name}: ${r2(p.value)} (simple ${r2(simple)}), overall ${r2(p.overall)}, ${classOf(p.value, s)?.label}`
  );
  // The file subtracts the rounded means (57.69 − 52.53 = 5.16); exactly it's 5.154. Allow that rounding.
  ok(change === null ? want.change_from_previous === null : Math.abs(change - want.change_from_previous!) < 0.011, `${p.name}: change ${change === null ? "—" : r2(change)}`);
}
ok(pts.length === done.length, "Y3S1 isn't plotted yet (no exams sat)");

console.log("\nWhere she stands");
const ins = progressInsights(g, s, pts);
const overall = average(countedResults(g, s), s).value!;
ok(r2(overall) === e.current_standing.cumulative_weighted_mean && classOf(overall, s)?.label === e.current_standing.current_classification, `overall ${r2(overall)} (shown ${formatScore(overall, s)}): ${classOf(overall, s)?.label}`);
ok(ins.best?.code === e.current_standing.best_unit.code && ins.best?.score === e.current_standing.best_unit.mark, `best: ${ins.best?.code} ${ins.best?.score}`);
ok(ins.worst?.code === e.current_standing.worst_unit.code && ins.worst?.score === e.current_standing.worst_unit.mark, `lowest: ${ins.worst?.code} ${ins.worst?.score}`);
ok(JSON.stringify(ins.gradeCounts) === JSON.stringify(e.current_standing.grade_counts), `grades: ${JSON.stringify(ins.gradeCounts)}`);
ok(ins.trend === "up" && e.current_standing.trend.includes("improving"), `trend: ${ins.trend}`);

console.log("\nY3S1 exams: what each grade needs (out of 70)");
for (const [i, u] of current.units.entries()) {
  const want = e.targets.Y3S1_exam_targets_out_of_70[u.code];
  const r = terms.find((t) => t === terms[terms.length - 1])!.results[i];
  const cw = courseworkSoFar(r.coursework)!;
  const ladder = examNeedsByGrade(r, s)!;
  const at = (grade: string) => ladder.find((x) => x.grade === grade)?.need;
  ok(r2(cw.score) === want.coursework_so_far && at("B") === want.exam_needed_for_B_60 && at("A") === want.exam_needed_for_A_70, `${u.code}: coursework ${r2(cw.score)}/30${cw.complete ? "" : " (CAT 2 not out: 0 for now)"}, B ${at("B")}, A ${at("A")}`);
}

console.log("\nDegree targets (128 credits)");
for (const [label, want] of Object.entries(e.targets.required_mean_in_remaining_units)) {
  const min = Number(label.match(/\((\d+)\)\s*$/)![1]);
  const plan = planTarget({ ...g, degreeCredits: e.targets.assumed_degree_total_credit_units }, s, sem, units, { value: min, scope: "overall" });
  ok(plan.state === "plan" && r2(plan.level!) === want, `${label}: ${r2(plan.level!)} across what's left (aim for ${ceilMark(plan.level!)})`);
}
const noDegree = planTarget(g, s, sem, units, { value: 60, scope: "overall" });
ok(r2(noDegree.level!) === r2((60 * 76 - 3692) / 14), `without the degree's size: Upper needs ${r2(noDegree.level!)} this semester alone`);

console.log(failed ? `\n${failed} check(s) failed.` : "\nThe whole 3rd-year mock reads exactly as expected.");
process.exit(failed ? 1 : 0);
