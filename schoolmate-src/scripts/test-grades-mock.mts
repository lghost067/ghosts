/**
 * Runs test/fixtures/grades/mock-grades.json (made-up students, with the answers the app must give)
 * through the grade engine, the way a student would type it in: CATs + assignment as a sum, credits,
 * letter grades, a retake ticked as "supp / retake".
 */
import { readFileSync } from "node:fs";
import { average, blankResult, classOf, countedResults, failedResults, formatScore, gradeOf, termFlagsFor } from "../lib/grades";
import type { Grades, GradingSystem, Result } from "../lib/types";

type Band = { grade: string; min: number; max: number; fail?: boolean };
type Scheme = {
  components?: { cat1: { max: number }; cat2: { max: number }; assignment: { max: number }; exam: { max: number } };
  grade_bands?: Band[];
  classification_by_weighted_mean?: { class: string; min: number }[];
  scale_max?: number;
  grade_points?: Record<string, number>;
  deans_list_min_gpa?: number;
  probation_below_gpa?: number;
};
type MockUnit = { code: string; name: string; credit_units: number; cat1: number | null; cat2: number | null; assignment: number | null; exam: number };
type Course = { code: string; name: string; credits: number; grade: string; is_retake?: boolean };
type TermTotals = { credits: number; quality_points: number; gpa: number };
type Cumulative = { credits: number; quality_points: number; cgpa: number };
type Expected = {
  unit_totals: Record<string, number>;
  unit_grades: Record<string, string>;
  simple_mean: number;
  weighted_mean: number;
  classification: string;
  fails: string[];
  supplementary_required?: boolean;
  cumulative?: Cumulative;
  cumulative_replace_original?: Cumulative;
  cumulative_average_both?: Cumulative;
  deans_list: string[];
  probation: string[];
} & Record<string, TermTotals>;
type Student = { id: string; university_id: string; _edge_cases?: string; units?: MockUnit[]; semesters?: { term: string; courses: Course[] }[]; expected: Expected };
type Mock = {
  universities: { id: string; system: string; grading_scheme: Scheme }[];
  students: Student[];
};
const mock: Mock = JSON.parse(readFileSync(new URL("../test/fixtures/grades/mock-grades.json", import.meta.url), "utf8"));

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** The university's scheme, set up in the app's grading system editor. */
function systemFor(uniId: string, retake: "replace" | "both" = "replace"): GradingSystem {
  const u = mock.universities.find((x) => x.id === uniId)!;
  const g = u.grading_scheme;
  if (u.system === "marks") {
    const c = g.components!;
    return {
      preset: "custom",
      basis: "mark",
      scaleMax: 100,
      bands: g.grade_bands!.map((b) => ({ grade: b.grade, min: b.min, points: null })),
      classes: g.classification_by_weighted_mean!.map((x) => ({ label: x.class, min: x.min })),
      passMark: Math.min(...g.grade_bands!.filter((b) => !b.fail).map((b) => b.min)),
      // The scheme: CAT 1 /10 and CAT 2 /10 (worth 20 together), an assignment /10, exam /70.
      catOutOf: c.cat1.max + c.cat2.max,
      assignmentWeight: c.assignment.max,
      practicalWeight: null,
      capSupp: true,
      retake,
      termFlags: [],
    };
  }
  return {
    preset: "custom",
    basis: "points",
    scaleMax: g.scale_max!,
    // Letter-only school: marks don't matter, so cut-offs are placeholders in points order.
    bands: Object.entries(g.grade_points as Record<string, number>).map(([grade, points], i, all) => ({ grade, min: (all.length - 1 - i) * 5, points })),
    classes: [],
    passMark: 0,
    catOutOf: 30,
    assignmentWeight: null,
    practicalWeight: null,
    capSupp: false,
    retake,
    termFlags: [
      { label: "Dean's List", op: "atLeast", value: g.deans_list_min_gpa! },
      { label: "Probation", op: "below", value: g.probation_below_gpa! },
    ],
  };
}

const zero = (v: number | null) => v ?? 0; // a missed CAT is typed in as 0: done, got nothing

for (const st of mock.students) {
  console.log(`\n${st.id} (${st.university_id})${st._edge_cases ? ` — ${st._edge_cases}` : ""}`);
  const e = st.expected;
  if (st.units) {
    const s = systemFor(st.university_id);
    const results: Result[] = st.units.map((u, i) => {
      // Typed in like a student would: two marks under CATs (averaged, worth 20), one under Assignments (worth 10).
      const c = mock.universities.find((x) => x.id === st.university_id)!.grading_scheme.components!;
      const coursework = {
        cats: { weight: c.cat1.max + c.cat2.max, marks: [{ score: zero(u.cat1), outOf: c.cat1.max }, { score: zero(u.cat2), outOf: c.cat2.max }] },
        assignments: { weight: c.assignment.max, marks: [{ score: zero(u.assignment), outOf: c.assignment.max }] },
        practicals: null,
      };
      return blankResult(`r${i}`, { code: u.code, name: u.name, credits: u.credit_units, coursework, exam: u.exam });
    });
    for (const r of results) {
      const g = gradeOf(r, s)!;
      ok(g.mark === e.unit_totals[r.code] && g.grade === e.unit_grades[r.code], `${r.code}: ${g.mark} ${g.grade} (expected ${e.unit_totals[r.code]} ${e.unit_grades[r.code]})`);
    }
    const simple = average(results.map((r) => ({ ...r, credits: null })), s).value!;
    const weighted = average(results, s).value!;
    ok(round(simple, 2) === e.simple_mean, `simple mean ${round(simple, 2)} (expected ${e.simple_mean})`);
    ok(round(weighted, 2) === e.weighted_mean, `weighted mean ${round(weighted, 2)} (expected ${e.weighted_mean})`);
    ok(formatScore(weighted, s) === e.weighted_mean.toFixed(1), `shown in the app as ${formatScore(weighted, s)}`);
    ok(classOf(weighted, s)?.label === e.classification, `class: ${classOf(weighted, s)?.label} (expected ${e.classification})`);
    const grades: Grades = { system: s, terms: [{ id: "t", name: "Y1S1", results }] };
    const fails = failedResults(grades, s).map((r) => r.code);
    ok(JSON.stringify(fails) === JSON.stringify(e.fails), `below the pass mark: [${fails}] (expected [${e.fails}])`);
    if (e.supplementary_required) {
      // Brian sits the CSC 113 supp and scores 55: capped at the pass mark, replaces the 37.
      const supp = blankResult("supp", { code: "CSC 113", name: "Computer Organisation & Architecture", credits: 3, mark: 55, supp: true });
      const after: Grades = { system: s, terms: [{ id: "t", name: "Y1S1", results: [...results, supp] }] };
      ok(gradeOf(supp, s)?.mark === 40, "supp of 55 is recorded as 40 (the pass mark)");
      ok(failedResults(after, s).length === 0, "after passing the supp, no fails left");
      const counted = countedResults(after, s);
      ok(counted.length === 5 && !counted.some((r) => r.id === "r2"), "the supp replaces the failed 37 in the average");
    }
    continue;
  }
  for (const policy of ["replace", "both"] as const) {
    const s = systemFor(st.university_id, policy);
    const terms = st.semesters!.map((t, ti) => ({
      id: `t${ti}`,
      name: t.term,
      results: t.courses.map((c, i) => blankResult(`${ti}-${i}`, { code: c.code, name: c.name, credits: c.credits, grade: c.grade, supp: !!c.is_retake })),
    }));
    const g: Grades = { system: s, terms };
    if (policy === "replace") {
      for (const t of terms) {
        const a = average(t.results, s).value!;
        const want = e[t.name];
        const credits = t.results.reduce((x, r) => x + (r.credits ?? 0), 0);
        const qp = t.results.reduce((x, r) => x + (gradeOf(r, s)!.points ?? 0) * (r.credits ?? 0), 0);
        ok(credits === want.credits && round(qp, 1) === want.quality_points, `${t.name}: ${credits} credits, ${round(qp, 1)} quality points`);
        ok(formatScore(a, s) === want.gpa.toFixed(2), `${t.name}: GPA ${formatScore(a, s)} (expected ${want.gpa.toFixed(2)})`);
      }
      const flagged = (label: string) => terms.filter((t) => termFlagsFor(average(t.results, s).value!, s).some((f) => f.label === label)).map((t) => t.name);
      ok(JSON.stringify(flagged("Dean's List")) === JSON.stringify(e.deans_list), `Dean's List: [${flagged("Dean's List")}] (expected [${e.deans_list}])`);
      ok(JSON.stringify(flagged("Probation")) === JSON.stringify(e.probation), `Probation: [${flagged("Probation")}] (expected [${e.probation}])`);
    }
    const want = (e.cumulative ?? (policy === "replace" ? e.cumulative_replace_original : e.cumulative_average_both))!;
    const counted = countedResults(g, s);
    const cg = average(counted, s).value!;
    const credits = counted.reduce((x, r) => x + (r.credits ?? 0), 0);
    ok(credits === want.credits && formatScore(cg, s) === want.cgpa.toFixed(2), `CGPA (retake ${policy === "replace" ? "replaces the first try" : "both count"}): ${formatScore(cg, s)} over ${credits} credits (expected ${want.cgpa.toFixed(2)} over ${want.credits})`);
    if (e.cumulative) break; // no retakes: the policy doesn't matter
  }
}

console.log(failed ? `\n${failed} check(s) failed.` : "\nThe whole mock reads exactly as expected.");
process.exit(failed ? 1 : 0);
