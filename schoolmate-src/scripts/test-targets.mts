/** Checks the target planner: npm run test:grades runs it too. */
import { blankResult, PRESETS } from "../lib/grades";
import { ceilMark, planTarget, targetLabel } from "../lib/targets";
import type { Coursework, Grades, GradingSystem, Result, Semester, Target, Unit } from "../lib/types";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const near = (a: number | null | undefined, b: number, d = 1e-6) => a != null && Math.abs(a - b) < d;
const mean = PRESETS.mean;
const gpa = PRESETS.gpa4;
const sem: Semester = { name: "Y1S1", startDate: "2026-09-07", endDate: "2027-01-29", teachingWeeks: 13 };
const unit = (id: string, code = id.toUpperCase()): Unit => ({ id, code, name: code, lecturer: "", color: "#fff", classesPerWeek: 1 });
const cw = (score: number, outOf = 30): Coursework => ({ cats: { weight: outOf, marks: [{ score, outOf }] }, assignments: null, practicals: null });
const res = (unitId: string, p: Partial<Result>) => blankResult(`r-${unitId}`, { unitId, code: unitId.toUpperCase(), ...p });
const plan = (s: GradingSystem, units: Unit[], results: Result[], target: Target, past: Result[] = []) => {
  const g: Grades = {
    system: s,
    target,
    terms: [...(past.length ? [{ id: "past", name: "old", results: past }] : []), { id: "now", name: "Y1S1", semesterStart: sem.startDate, results }],
  };
  return planTarget(g, s, sem, units, target);
};
const T = (value: number, scope: Target["scope"] = "semester"): Target => ({ value, scope });

console.log("Mean mark");
let p = plan(mean, [unit("a"), unit("b"), unit("c"), unit("d")], [res("a", { mark: 72 }), res("b", { mark: 66 })], T(70));
ok(p.state === "plan" && near(p.level, 71) && p.units.length === 2 && p.units.every((u) => near(u.need, 71)), "72 and 66 in, 2 units left, First Class → 71 in each");

p = plan(mean, [unit("a"), unit("b")], [res("a", { coursework: cw(25) }), res("b", { coursework: cw(10) })], T(60));
ok(p.units[0].examNeed !== null && near(p.units[0].examNeed, 35) && near(p.units[1].examNeed!, 50), "coursework 25/30 and 10/30, Upper → exams 35/70 and 50/70 (both reach 60)");

p = plan(mean, [unit("a"), unit("b")], [res("a", { coursework: cw(5) }), res("b", { coursework: cw(30) })], T(80));
const [a, b] = p.units;
ok(a.atMax && near(a.need, 75) && near(b.need, 85) && near(b.examNeed!, 55), "a unit that can't reach the level is capped (75), the other covers it (85: exam 55/70)");

p = plan(mean, [unit("a"), unit("b")], [res("a", { coursework: cw(28) }), res("b", { coursework: cw(28) })], T(25));
ok(p.state === "secured", "coursework alone already beats the target: secured");

p = plan(mean, [unit("a"), unit("b"), unit("c")], [res("a", { mark: 30 }), res("b", { mark: 30 })], T(70));
ok(p.state === "out-of-reach" && near(p.best, 160 / 3), "30 and 30 in: First Class is out of reach (best 53.3)");

p = plan(mean, [unit("a"), unit("b")], [res("a", { mark: 80, credits: 4 }), res("b", { credits: 1 })], T(70));
ok(near(p.units[0].need, 30), "credits: 80 on 4 credits, 1-credit unit left → it needs 30");

p = plan(mean, [unit("a"), unit("b")], [res("a", { mark: 72 }), res("b", { mark: 64 })], T(70));
ok(p.state === "missed" && near(p.now, 68), "everything in, 68 < 70: missed");
p = plan(mean, [unit("a"), unit("b")], [res("a", { mark: 72 }), res("b", { mark: 70 })], T(70));
ok(p.state === "made", "everything in, 71: made");

p = plan(mean, [unit("a"), unit("b")], [res("a", { mark: 60 }), res("b", { supp: true })], T(50));
ok(p.units[0].max === 40 && near(p.units[0].need, 40, 1e-6), "a supp is capped at the pass mark: 60 + a supp (40 at most) just makes 50");
p = plan(mean, [unit("a"), unit("b")], [res("a", { mark: 60 }), res("b", { supp: true })], T(55));
ok(p.state === "out-of-reach" && near(p.best, 50), "… and 55 is out of reach");

p = plan(mean, [unit("a")], [], T(70, "overall"), [blankResult("p1", { code: "OLD 1", mark: 80 }), blankResult("p2", { code: "OLD 2", mark: 60 })]);
ok(near(p.units[0].need, 70) && near(p.now, 70), "overall: past semesters count (80, 60 + this unit 70 → 70)");
p = plan(mean, [unit("a")], [], T(70, "semester"), [blankResult("p1", { code: "OLD 1", mark: 40 })]);
ok(near(p.units[0].need, 70), "this semester: past semesters don't count");

const assign: Coursework = { cats: { weight: 20, marks: [{ score: 15, outOf: 20 }] }, assignments: { weight: 10, marks: [] }, practicals: null };
p = plan(mean, [unit("a")], [res("a", { coursework: assign })], T(60));
ok(near(p.units[0].examNeed, 45) && p.units[0].assumesZero && near(p.units[0].max, 95), "an assignment still to come: exam 45/70 for now (the assignment as 0), flagged; at most 95");

const fifty: Coursework = { cats: { weight: 30, marks: [{ score: 15, outOf: 30 }] }, assignments: { weight: 10, marks: [{ score: 10, outOf: 10 }] }, practicals: { weight: 10, marks: [{ score: 10, outOf: 10 }] } };
p = plan(mean, [unit("a")], [res("a", { coursework: fifty, examOf: 70 })], T(80));
ok(near(p.units[0].examNeed, 63), "exam worth 50, paper out of 70: coursework 35/50, First Class 80 → 45 of 50 = 63/70 on the paper");

console.log("\nGPA");
p = plan(gpa, [unit("a"), unit("b")], [res("a", { grade: "A" }), res("b", {})], T(3.5));
ok(near(p.units[0].need, 60), "A in, GPA 3.5 → the other unit needs a B (3.0, from 60)");
p = plan(gpa, [unit("a"), unit("b")], [res("a", { grade: "A" }), res("b", { coursework: cw(20) })], T(3.5));
ok(near(p.units[0].examNeed, 40), "… with coursework 20/30: exam 40/70");

console.log("\nThe mock: Brian before his CSC 113 exam");
const brian: Result[] = [
  res("csc111", { mark: 45, credits: 3 }),
  res("csc112", { mark: 59, credits: 4 }),
  res("csc113", {
    credits: 3,
    coursework: { cats: { weight: 20, marks: [{ score: 4, outOf: 10 }, { score: 0, outOf: 10 }] }, assignments: { weight: 10, marks: [{ score: 5, outOf: 10 }] }, practicals: null },
  }),
  res("sph114", { mark: 50, credits: 3 }),
  res("hcs115", { mark: 60, credits: 2 }),
];
const bu = ["csc111", "csc112", "csc113", "sph114", "hcs115"].map((id) => unit(id));
p = plan(mean, bu, brian, T(50));
ok(p.state === "plan" && ceilMark(p.units[0].examNeed!) === 28, `Second Class Lower: CSC 113 exam ≥ ${ceilMark(p.units[0].examNeed!)}/70 (he got 28 → 50.13 ✓)`);
p = plan(mean, bu, brian, T(60));
ok(p.state === "out-of-reach" && near(p.best, (641 + 79 * 3) / 15), `Upper: out of reach, best ${p.best?.toFixed(2)}`);
ok(targetLabel(T(50), mean) === "Second Class Honours (Lower Division)" && targetLabel(T(65), mean) === "a mean of 65", "target labels");

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll target checks passed.");
process.exit(failed ? 1 : 0);
