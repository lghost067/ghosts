/** Checks the grade maths: npm run test:grades */
import { average, blankResult, classOf, courseworkSoFar, examOutOf, finalMark, gradeOf, matchPreset, nextClass, normalizeGrades, PRESETS, currentTerm, currentRows } from "../lib/grades";
import type { Coursework, CourseworkPart, GradingSystem, Result } from "../lib/types";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-6;
const r = (patch: Partial<Result>) => blankResult(Math.random().toString(36), patch);

const mean = PRESETS.mean;
const gpa = PRESETS.gpa4;

console.log("Mean mark (most public unis)");
ok(finalMark(r({ mark: 68 }), mean) === 68, "a typed mark is the final mark");
const part = (weight: number, ...marks: [number, number][]): CourseworkPart => ({ weight, marks: marks.map(([score, outOf]) => ({ score, outOf })) });
const cw = (cats: CourseworkPart | null, assignments: CourseworkPart | null = null, practicals: CourseworkPart | null = null): Coursework => ({ cats, assignments, practicals });
ok(finalMark(r({ coursework: cw(part(30, [24, 30])), exam: 50 }), mean) === 74, "CAT 24/30 + exam 50/70 = 74");
ok(finalMark(r({ coursework: cw(part(30, [24, 30])) }), mean) === null, "CAT alone isn't a final mark yet");
ok(gradeOf(r({ mark: 70 }), mean)?.grade === "A", "70 is an A (cut-offs are inclusive)");
ok(gradeOf(r({ mark: 69.9 }), mean)?.grade === "B", "69.9 is a B");
ok(gradeOf(r({ mark: 12 }), mean)?.grade === "E", "12 is an E");
ok(finalMark(r({ mark: 65, supp: true }), mean) === 40, "a supp is capped at the pass mark");
ok(finalMark(r({ mark: 30, supp: true }), mean) === 30, "a failed supp keeps its mark");
const a = average([r({ mark: 70 }), r({ mark: 60 }), r({ mark: 50 }), r({})], mean);
ok(near(a.value, 60) && a.graded === 3 && a.pending === 1, "mean of 70, 60, 50 = 60; the unit without a mark waits");
ok(classOf(60, mean)?.label === "Second Class Honours (Upper Division)", "60 → Second Class Upper");
ok(classOf(69.99, mean)?.label === "Second Class Honours (Upper Division)", "69.99 is still Upper");
ok(classOf(39, mean) === null, "below 40: no class");
const nx = nextClass(67.4, mean);
ok(nx?.cls.label === "First Class Honours" && near(nx.gap, 2.6), "67.4 is 2.6 below First Class");
ok(nextClass(75, mean) === null, "nothing above First Class");
ok(gradeOf(r({ grade: "B" }), mean)?.grade === "B" && gradeOf(r({ grade: "B" }), mean)?.mark === null, "a grade picked without a mark");
ok(average([r({ grade: "B" })], mean).value === null, "a mean mark can't use a grade without a mark");

console.log("\nCoursework");
const twoCats = cw(part(30, [20, 30], [25, 30]));
ok(courseworkSoFar(twoCats)?.score === 22.5, "two CATs 20/30 and 25/30 are averaged: 22.5/30");
ok(finalMark(r({ coursework: twoCats, exam: 50 }), mean) === 72.5, "… + exam 50/70 = 72.5");
ok(near(courseworkSoFar(cw(part(30, [15, 20], [24, 30])))!.score, 23.25), "CATs out of different totals: 15/20 and 24/30 → 23.25/30");
const withAssign = cw(part(20, [15, 20]), part(10, [0, 10]));
ok(examOutOf(withAssign) === 70, "CATs 20 + assignments 10 → exam out of 70");
ok(finalMark(r({ coursework: withAssign, exam: 50 }), mean) === 65, "an assignment of 0 counts as done, got nothing: 15 + 0 + 50 = 65");
ok(finalMark(r({ coursework: cw(part(20, [15, 20]), part(10)), exam: 50 }), mean) === null, "an assignment that counts but isn't in yet: no final mark");
ok(courseworkSoFar(cw(part(20, [15, 20]), part(10)))?.complete === false, "… and the coursework says it's incomplete");
ok(finalMark(r({ coursework: cw(part(20, [15, 20]), null), exam: 50 }), mean) === 65, "assignments N/A: not counted at all (15 + 50, exam out of 80)");
const prac = cw(part(15, [12, 15]), part(5, [5, 5]), part(20, [18, 20]));
ok(examOutOf(prac) === 60 && finalMark(r({ coursework: prac, exam: 45 }), mean) === 80, "CATs 15 + assignments 5 + practicals 20 + exam 45/60 = 80");
ok(finalMark(r({ coursework: cw(part(60, [30, 60]), part(40, [40, 40])) }), mean) === 70, "all coursework, no exam: 30 + 40 = 70");
const half = cw(part(30, [24, 30]), part(10, [8, 10]), part(10, [5, 10]));
ok(examOutOf(half) === 50 && finalMark(r({ coursework: half, exam: 49, examOf: 70 }), mean) === 24 + 8 + 5 + 35, "exam worth 50 but marked out of 70: 49/70 → 35 (total 72)");
ok(finalMark(r({ coursework: half, exam: 45 }), mean) === 82, "no \"out of\" set: the exam is out of its worth (45/50)");
const legacy = normalizeGrades({ system: mean, terms: [{ id: "t", name: "x", results: [{ id: "a", cat: 24, exam: 50 }] }] });
ok(legacy.terms[0].results[0].coursework?.cats?.marks[0].score === 24 && finalMark(legacy.terms[0].results[0], mean) === 74, "a result saved with the old single CAT box still reads 74");

console.log("\nCredits");
const w = average([r({ mark: 80, credits: 4 }), r({ mark: 40, credits: 1 })], mean);
ok(near(w.value, 72), "80 (4 credits) and 40 (1 credit) → 72");
const mixed = average([r({ mark: 80, credits: 3 }), r({ mark: 50, credits: 3 }), r({ mark: 20 })], mean);
ok(near(mixed.value, 50), "a unit without credits counts as the typical unit");

console.log("\nGPA out of 4");
ok(gradeOf(r({ mark: 72 }), gpa)?.points === 3.7, "72 → A- → 3.7");
ok(near(average([r({ grade: "A" }), r({ grade: "B+" })], gpa).value, 3.65), "A and B+ → 3.65");
ok(near(average([r({ grade: "A", credits: 3 }), r({ grade: "C", credits: 1 })], gpa).value, 3.5), "A (3 credits) and C (1 credit) → 3.5");
ok(classOf(3.9, gpa) === null, "no classes until you add your uni's");

console.log("\nCustom systems");
const knecLike: GradingSystem = {
  ...mean,
  preset: "custom",
  bands: [
    { grade: "Distinction", min: 75, points: null },
    { grade: "Credit", min: 60, points: null },
    { grade: "Pass", min: 50, points: null },
    { grade: "Fail", min: 0, points: null },
  ],
  classes: [
    { label: "Distinction", min: 75 },
    { label: "Credit", min: 60 },
    { label: "Pass", min: 50 },
  ],
  passMark: 50,
};
ok(gradeOf(r({ mark: 61 }), knecLike)?.grade === "Credit", "Distinction/Credit/Pass bands work");
const gpa5: GradingSystem = { ...gpa, preset: "custom", scaleMax: 5, bands: [{ grade: "A", min: 70, points: 5 }, { grade: "B", min: 60, points: 4 }, { grade: "F", min: 0, points: 0 }] };
ok(near(average([r({ mark: 75 }), r({ mark: 65 })], gpa5).value, 4.5), "GPA out of 5");
ok(matchPreset({ ...mean, preset: "custom" }).preset === "mean", "unchanged settings are still the preset");
ok(matchPreset({ ...mean, passMark: 50 }).preset === "custom", "any change makes it custom");

console.log("\nSaved data");
const g = normalizeGrades({ system: { ...mean, bands: [...mean.bands].reverse() }, terms: [{ id: "t", name: "Y1S1", results: [{ id: "x", code: "SCS 111", mark: "68" }] }] });
ok(g.system?.bands[0].grade === "A", "bands are sorted highest first");
ok(g.terms[0].results[0].mark === 68 && g.terms[0].results[0].coursework === null, "missing fields get defaults; numbers parse");
ok(normalizeGrades(undefined).system === null && normalizeGrades("junk").terms.length === 0, "no grades → empty");
ok(normalizeGrades({ system: { bands: [] } }).system === null, "a system without grades is dropped");

console.log("\nThis semester");
const units = [{ id: "u1", code: "SCS 111", name: "Discrete", lecturer: "", color: "#fff", classesPerWeek: 2 }];
const sem = { name: "Y1S1", startDate: "2026-09-01", endDate: "2027-01-29", teachingWeeks: 13 };
const grades = { system: mean, terms: [{ id: "t1", name: "old", semesterStart: "2026-08-25", results: [r({ unitId: "u1", mark: 70 }), r({ unitId: "gone", code: "X 1", mark: 50 })] }] };
ok(currentTerm(grades, sem, units)?.id === "t1", "found by its units after the start date was edited");
ok(currentTerm({ ...grades, terms: [{ ...grades.terms[0], semesterStart: undefined }] }, sem, units) === null, "a typed-in past term is never this semester");
const rows = currentRows(grades.terms[0], units);
ok(rows.length === 2 && rows[1].unit === null && rows[1].result?.code === "X 1", "a deleted unit's result is kept and listed");

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll grade checks passed.");
process.exit(failed ? 1 : 0);
