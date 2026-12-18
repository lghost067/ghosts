/** Checks the progress graph's numbers: npm run test:grades runs it too. */
import { blankResult, PRESETS } from "../lib/grades";
import { progressDomain, progressSeries, shortTermName } from "../lib/gradeProgress";
import type { Grades, GradingSystem, Result, Semester, Unit } from "../lib/types";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const near = (a: number | null | undefined, b: number) => a != null && Math.abs(a - b) < 0.005;
const mean = PRESETS.mean;
const sem: Semester = { name: "Year 1 Semester 2", startDate: "2027-01-11", endDate: "2027-05-01", teachingWeeks: 13 };
const unit = (id: string): Unit => ({ id, code: id.toUpperCase(), name: id, lecturer: "", color: "#fff", classesPerWeek: 1 });
const r = (id: string, p: Partial<Result>) => blankResult(id, { code: id.toUpperCase(), ...p });

console.log("Mean mark");
let g: Grades = {
  system: mean,
  terms: [
    // This semester was made first (a mark typed in), then a past semester added: the past one still comes first.
    { id: "now", name: "Year 1 Semester 2", semesterStart: sem.startDate, goal: 70, results: [r("a", { unitId: "a", mark: 72 })] },
    { id: "y1s1", name: "Year 1 Semester 1", goal: 60, results: [r("x", { mark: 64 }), r("y", { mark: 58 })] },
  ],
};
let pts = progressSeries(g, mean, sem, [unit("a"), unit("b")]);
ok(pts.map((p) => p.short).join(",") === "Y1 S1,Y1 S2", "typed-in past semesters come before the app's semesters");
ok(near(pts[0].value, 61) && near(pts[0].overall, 61) && pts[0].hit === true, "Y1 S1: 61, target 60 hit");
ok(near(pts[1].value, 72) && near(pts[1].overall, (64 + 58 + 72) / 3) && pts[1].partial && pts[1].hit === null, "Y1 S2: 72 so far (a unit left), overall 64.7, target still in progress");
g = { ...g, terms: [{ ...g.terms[0], results: [...g.terms[0].results, r("b", { unitId: "b", mark: 60 })] }, g.terms[1]] };
pts = progressSeries(g, mean, sem, [unit("a"), unit("b")]);
ok(!pts[1].partial && near(pts[1].value, 66) && pts[1].hit === false, "all in: 66, target 70 missed");
ok(progressSeries({ ...g, terms: [{ id: "e", name: "Empty", results: [] }, ...g.terms] }, mean, sem, [unit("a"), unit("b")]).length === 2, "semesters without marks aren't plotted");
const d = progressDomain(pts, mean);
ok(d.lo === 50 && d.hi === 80 && d.step === 10, `y axis fits the data with air: ${d.lo}–${d.hi} by ${d.step}`);

console.log("\nThe mock: Daniel (GPA, a retake)");
const gpa: GradingSystem = { ...PRESETS.gpa4, bands: [...PRESETS.gpa4.bands] };
const c = (code: string, credits: number, grade: string, supp = false) => blankResult(code + grade + supp, { code, credits, grade, supp });
const dan: Grades = {
  system: gpa,
  terms: [
    { id: "f", name: "Fall 2026", goal: 2.0, results: [c("CSC 1101", 3, "C+"), c("MTH 1101", 3, "F"), c("CSC 1102", 3, "C"), c("COM 1100", 2, "B"), c("PHY 1101", 4, "D+")] },
    { id: "s", name: "Spring 2027", goal: 2.0, results: [c("MTH 1101", 3, "C-", true), c("CSC 1201", 3, "B-"), c("CSC 1202", 3, "C+"), c("MTH 1201", 3, "D"), c("STA 1201", 3, "B")] },
  ],
};
pts = progressSeries(dan, gpa, null, []);
ok(near(pts[0].value, 1.607) && near(pts[0].overall, 1.607), "Fall: GPA 1.61, overall 1.61");
ok(near(pts[1].value, 2.14) && near(pts[1].overall, 56.2 / 27), "Spring: GPA 2.14, overall 2.08 (the retake replaced the F)");
ok(pts[0].hit === false && pts[1].hit === true, "target 2.0: missed in Fall, hit in Spring");
ok(pts.map((p) => p.short).join(",") === "Fall 26,Spring 27", "short names: Fall 26, Spring 27");
const dd = progressDomain(pts, gpa);
ok(dd.lo === 1 && dd.hi === 2.5 && dd.step === 0.5, `GPA axis: ${dd.lo}–${dd.hi} by ${dd.step}`);

console.log("\nShort names");
for (const [n, want] of [["Year 1 Semester 1", "Y1 S1"], ["Y2S2", "Y2 S2"], ["Yr 3 Trimester 1", "Y3 S1"], ["BBIT 1.1", "BBIT 1.1"]] as const)
  ok(shortTermName(n) === want, `${n} → ${shortTermName(n)}`);

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll progress checks passed.");
process.exit(failed ? 1 : 0);
