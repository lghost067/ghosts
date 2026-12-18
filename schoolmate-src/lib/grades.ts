import type { ClassBand, Coursework, CourseworkPart, GradeBand, Grades, GradeTerm, GradingPreset, GradingSystem, PartKind, Result, Semester, Target, TermFlag, Unit } from "./types";

/*
 * Grades: one engine for every grading system. A system is just a few settings:
 * - what gets averaged ("mark": a mean mark out of 100, or "points": a GPA),
 * - grade bands (from which mark each grade starts, and its points),
 * - classes on the final average (First Class from 70, or from a GPA),
 * - the pass mark and the usual coursework split (CATs 30, exam 70; assignments/practicals if they count).
 * Presets are ready-made settings. Changing any of them makes the system "custom".
 */

export const PRESETS: Record<Exclude<GradingPreset, "custom">, GradingSystem> = {
  mean: {
    preset: "mean",
    basis: "mark",
    scaleMax: 100,
    bands: [
      { grade: "A", min: 70, points: null },
      { grade: "B", min: 60, points: null },
      { grade: "C", min: 50, points: null },
      { grade: "D", min: 40, points: null },
      { grade: "E", min: 0, points: null },
    ],
    classes: [
      { label: "First Class Honours", min: 70 },
      { label: "Second Class Honours (Upper Division)", min: 60 },
      { label: "Second Class Honours (Lower Division)", min: 50 },
      { label: "Pass", min: 40 },
    ],
    passMark: 40,
    catOutOf: 30,
    assignmentWeight: null,
    practicalWeight: null,
    capSupp: true,
    retake: "replace",
    termFlags: [],
  },
  gpa4: {
    preset: "gpa4",
    basis: "points",
    scaleMax: 4,
    // Example cut-offs: unis differ, so the setup screen asks people to check theirs.
    bands: [
      { grade: "A", min: 75, points: 4 },
      { grade: "A-", min: 70, points: 3.7 },
      { grade: "B+", min: 65, points: 3.3 },
      { grade: "B", min: 60, points: 3 },
      { grade: "B-", min: 55, points: 2.7 },
      { grade: "C+", min: 50, points: 2.3 },
      { grade: "C", min: 45, points: 2 },
      { grade: "C-", min: 40, points: 1.7 },
      { grade: "D+", min: 35, points: 1.3 },
      { grade: "D", min: 30, points: 1 },
      { grade: "F", min: 0, points: 0 },
    ],
    // Classes on a GPA differ a lot between unis: no guesses, people add theirs.
    classes: [],
    passMark: 40,
    catOutOf: 30,
    assignmentWeight: null,
    practicalWeight: null,
    capSupp: false,
    retake: "replace",
    termFlags: [],
  },
};

export const PRESET_INFO: Record<GradingPreset, { title: string; blurb: string }> = {
  mean: { title: "Mean mark", blurb: "Most public unis. A from 70, B 60, C 50, D 40. First Class from a 70 average." },
  gpa4: { title: "GPA out of 4", blurb: "Letter grades with points (A = 4.0, B+ = 3.3…), like many private unis." },
  custom: { title: "Something else", blurb: "Your own grades, points and classes: GPA out of 5, Distinction/Credit/Pass…" },
};

export const EMPTY_GRADES: Grades = { system: null, target: null, terms: [] };

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v: unknown) => (typeof v === "string" ? v : "");

export function sortBands(bands: GradeBand[]): GradeBand[] {
  return [...bands].sort((a, b) => b.min - a.min);
}
export function sortClasses(classes: ClassBand[]): ClassBand[] {
  return [...classes].sort((a, b) => b.min - a.min);
}

function normalizeSystem(raw: unknown): GradingSystem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<GradingSystem>;
  const basis = r.basis === "points" ? "points" : "mark";
  const bands = (Array.isArray(r.bands) ? r.bands : [])
    .map((b) => ({ grade: str(b?.grade), min: num(b?.min) ?? 0, points: num(b?.points) }))
    .filter((b) => b.grade);
  if (!bands.length) return null;
  return {
    ...(r as object),
    preset: r.preset === "mean" || r.preset === "gpa4" ? r.preset : "custom",
    basis,
    scaleMax: num(r.scaleMax) ?? (basis === "points" ? 4 : 100),
    bands: sortBands(bands),
    classes: sortClasses((Array.isArray(r.classes) ? r.classes : []).map((c) => ({ label: str(c?.label), min: num(c?.min) ?? 0 })).filter((c) => c.label)),
    passMark: num(r.passMark) ?? 40,
    catOutOf: Math.min(100, Math.max(0, num(r.catOutOf) ?? 30)),
    assignmentWeight: weightOrNull(r.assignmentWeight),
    practicalWeight: weightOrNull(r.practicalWeight),
    capSupp: !!r.capSupp,
    retake: r.retake === "both" ? "both" : "replace",
    termFlags: (Array.isArray(r.termFlags) ? r.termFlags : [])
      .map((f) => ({ label: str(f?.label), op: f?.op === "below" ? ("below" as const) : ("atLeast" as const), value: num(f?.value) ?? 0 }))
      .filter((f) => f.label),
  };
}

const weightOrNull = (v: unknown) => {
  const x = num(v);
  return x === null ? null : Math.min(100, Math.max(0, x));
};

export const PART_KINDS: PartKind[] = ["cats", "assignments", "practicals"];

function normalizePart(raw: unknown): CourseworkPart | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<CourseworkPart>;
  return {
    weight: weightOrNull(p.weight) ?? 0,
    marks: (Array.isArray(p.marks) ? p.marks : [])
      .map((m) => ({ score: num(m?.score), outOf: num(m?.outOf) }))
      .filter((m): m is { score: number | null; outOf: number } => m.outOf !== null && m.outOf > 0),
  };
}

function normalizeCoursework(raw: unknown): Coursework | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Partial<Record<PartKind, unknown>>;
  return { cats: normalizePart(c.cats), assignments: normalizePart(c.assignments), practicals: normalizePart(c.practicals) };
}

function normalizeResult(raw: unknown, s: GradingSystem | null): Result | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Result> & { cat?: unknown };
  if (!r.id) return null;
  let coursework = normalizeCoursework(r.coursework);
  // Results saved before coursework parts had one CAT total, out of the system's CAT weight.
  const oldCat = num(r.cat);
  if (!coursework && oldCat !== null) {
    const w = s?.catOutOf ?? 30;
    coursework = { cats: { weight: w, marks: [{ score: oldCat, outOf: w }] }, assignments: null, practicals: null };
  }
  return {
    ...(r as object),
    id: str(r.id),
    unitId: r.unitId ? str(r.unitId) : null,
    code: str(r.code),
    name: str(r.name),
    credits: num(r.credits),
    mark: num(r.mark),
    coursework,
    exam: num(r.exam),
    examOf: (num(r.examOf) ?? 0) > 0 ? num(r.examOf) : null,
    grade: str(r.grade),
    supp: !!r.supp,
  };
}

function normalizeTarget(raw: unknown): Target | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Partial<Target>;
  const value = num(t.value);
  return value === null || value < 0 ? null : { value, scope: t.scope === "overall" ? "overall" : "semester" };
}

export function normalizeGrades(raw: unknown): Grades {
  if (!raw || typeof raw !== "object") return EMPTY_GRADES;
  const r = raw as Partial<Grades>;
  const system = normalizeSystem(r.system);
  return {
    ...(r as object),
    system,
    target: normalizeTarget(r.target),
    degreeCredits: (num(r.degreeCredits) ?? 0) > 0 ? num(r.degreeCredits) : null,
    terms: (Array.isArray(r.terms) ? r.terms : [])
      .filter((t): t is GradeTerm => !!t && typeof t === "object" && !!t.id)
      .map((t) => ({
        ...t,
        name: str(t.name),
        semesterStart: t.semesterStart ? str(t.semesterStart) : undefined,
        goal: num(t.goal),
        results: (Array.isArray(t.results) ? t.results : []).map((x) => normalizeResult(x, system)).filter((x): x is Result => !!x),
      })),
  };
}

/* ------------------------------------------------------------------ maths */

/** How much of the 100 the coursework parts that count take. The exam is out of the rest. */
export function courseworkWeight(c: Coursework | null): number {
  if (!c) return 0;
  return PART_KINDS.reduce((sum, k) => sum + (c[k]?.weight ?? 0), 0);
}

export function examOutOf(c: Coursework | null): number {
  return Math.max(0, 100 - courseworkWeight(c));
}

/** What the exam paper is marked out of: as typed in, else the exam's worth. */
export function examMarkedOutOf(r: Pick<Result, "coursework" | "examOf">): number {
  return r.examOf ?? examOutOf(r.coursework);
}

/** The exam's marks towards the 100: 49/70 on an exam worth 50 → 35. null = not in. */
export function examPoints(r: Pick<Result, "coursework" | "exam" | "examOf">): number | null {
  if (r.exam === null) return null;
  const worth = examOutOf(r.coursework);
  const of = examMarkedOutOf(r);
  return of > 0 ? (r.exam / of) * worth : 0;
}

/** A part's marks towards the 100: the average of its marks (as fractions) times its weight. null = no marks yet. */
export function partScore(p: CourseworkPart): number | null {
  if (!p.marks.length) return null;
  // A mark that isn't out yet counts as 0 until it's in (the safe side).
  const avg = p.marks.reduce((sum, m) => sum + (m.score ?? 0) / m.outOf, 0) / p.marks.length;
  return avg * p.weight;
}

/** The most a part can still give: marks not out yet at full marks. A part with no marks at all: its whole worth. */
export function partMax(p: CourseworkPart): number {
  if (!p.marks.length) return p.weight;
  return (p.marks.reduce((sum, m) => sum + (m.score === null ? 1 : m.score / m.outOf), 0) / p.marks.length) * p.weight;
}

/** Marks typed in (not counting ones still to come). */
export const enteredMarks = (p: CourseworkPart) => p.marks.filter((m) => m.score !== null).length;
/** Every mark is in. */
export const partDone = (p: CourseworkPart) => p.marks.length > 0 && p.marks.every((m) => m.score !== null);

/** The most the coursework can still reach. */
export function courseworkMax(c: Coursework | null): number {
  if (!c) return 0;
  return PART_KINDS.reduce((sum, k) => sum + (c[k] && c[k]!.weight > 0 ? partMax(c[k]!) : 0), 0);
}

/** Coursework so far: what's in (out of how much). null = nothing in yet. */
export function courseworkSoFar(c: Coursework | null): { score: number; outOf: number; complete: boolean } | null {
  if (!c) return null;
  let score = 0;
  let outOf = 0;
  let complete = true;
  for (const k of PART_KINDS) {
    const p = c[k];
    if (!p || p.weight <= 0) continue;
    if (!partDone(p)) complete = false;
    if (!enteredMarks(p)) continue;
    score += partScore(p)!;
    outOf += p.weight;
  }
  return outOf > 0 ? { score, outOf, complete } : null;
}

/** A new unit's coursework, from the system's usual split. */
export function defaultCoursework(s: GradingSystem): Coursework {
  const part = (w: number | null): CourseworkPart | null => (w === null ? null : { weight: w, marks: [] });
  return { cats: part(s.catOutOf), assignments: part(s.assignmentWeight), practicals: part(s.practicalWeight) };
}

/**
 * The unit's final mark out of 100: the mark typed in, else coursework + exam, once every part that
 * counts has a mark and the exam is in. Supps can be capped.
 */
export function finalMark(r: Result, s: GradingSystem): number | null {
  let m = r.mark;
  if (m === null && r.coursework) {
    const cw = courseworkSoFar(r.coursework);
    const needExam = examOutOf(r.coursework) > 0;
    const cwDone = !cw || cw.complete;
    const hasAny = !!cw || r.exam !== null;
    if (hasAny && cwDone && (!needExam || r.exam !== null)) m = (cw?.score ?? 0) + (needExam ? (examPoints(r) ?? 0) : 0);
  }
  if (m === null) return null;
  m = Math.min(100, Math.max(0, m));
  if (r.supp && s.capSupp) m = Math.min(m, s.passMark);
  return m;
}

export function bandFor(mark: number, s: GradingSystem): GradeBand | null {
  return s.bands.find((b) => mark >= b.min - 1e-9) ?? s.bands[s.bands.length - 1] ?? null;
}

/** The grade (from the mark, or the letter picked when there's no mark) and its points. */
export function gradeOf(r: Result, s: GradingSystem): { grade: string; points: number | null; mark: number | null } | null {
  const mark = finalMark(r, s);
  if (mark !== null) {
    const b = bandFor(mark, s);
    return b ? { grade: b.grade, points: b.points, mark } : null;
  }
  const picked = r.grade ? s.bands.find((b) => b.grade === r.grade) : null;
  return picked ? { grade: picked.grade, points: picked.points, mark: null } : null;
}

/** The number each graded unit adds to the average: its mark, or its grade points. */
export function scoreOf(r: Result, s: GradingSystem): number | null {
  const g = gradeOf(r, s);
  if (!g) return null;
  return s.basis === "mark" ? g.mark : g.points;
}

export interface Average {
  value: number | null;
  graded: number;
  /** Units with no mark yet. */
  pending: number;
}

/** Credit-weighted average. Units without credits count as 1 each, unless others in the list have credits (then the typical credit). */
export function average(results: Result[], s: GradingSystem): Average {
  const withCredits = results.map((r) => r.credits).filter((c): c is number => c !== null && c > 0);
  const fallback = withCredits.length ? median(withCredits) : 1;
  let sum = 0;
  let weight = 0;
  let graded = 0;
  let pending = 0;
  for (const r of results) {
    const v = scoreOf(r, s);
    if (v === null) {
      pending++;
      continue;
    }
    const w = r.credits && r.credits > 0 ? r.credits : fallback;
    sum += v * w;
    weight += w;
    graded++;
  }
  return { value: weight ? sum / weight : null, graded, pending };
}

function median(xs: number[]) {
  const a = [...xs].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

export function classOf(value: number, s: GradingSystem): ClassBand | null {
  return s.classes.find((c) => value >= c.min - 1e-9) ?? null;
}

/** The next class up and how far away it is (in marks or GPA points). */
export function nextClass(value: number, s: GradingSystem): { cls: ClassBand; gap: number } | null {
  const above = s.classes.filter((c) => c.min > value + 1e-9);
  if (!above.length) return null;
  const cls = above[above.length - 1];
  return { cls, gap: cls.min - value };
}

export function formatScore(v: number, s: GradingSystem): string {
  return s.basis === "mark" ? (Math.round(v * 10) / 10).toFixed(1) : (Math.round(v * 100) / 100).toFixed(2);
}

/** "out of 100" / "out of 4.0" style label. */
export function scaleLabel(s: GradingSystem): string {
  return s.basis === "mark" ? "mean mark" : `GPA out of ${s.scaleMax % 1 ? s.scaleMax : s.scaleMax.toFixed(1)}`;
}

/* ------------------------------------------------------------------ terms */

/**
 * The term holding this semester's results: linked by the semester's start date, or (if the start
 * date was edited) by holding results for this semester's units.
 */
export function currentTerm(g: Grades, semester: Semester | null, units: Unit[]): GradeTerm | null {
  if (!semester) return null;
  const ids = new Set(units.map((u) => u.id));
  return (
    g.terms.find((t) => t.semesterStart === semester.startDate) ??
    g.terms.find((t) => t.semesterStart && t.results.some((r) => r.unitId && ids.has(r.unitId))) ??
    null
  );
}

/** This semester's rows: one per current unit (with its result if any), then results for units since deleted. */
export function currentRows(term: GradeTerm | null, units: Unit[]): { unit: Unit | null; result: Result | null }[] {
  const results = term?.results ?? [];
  const rows: { unit: Unit | null; result: Result | null }[] = units.map((u) => ({ unit: u, result: results.find((r) => r.unitId === u.id) ?? null }));
  for (const r of results) if (!r.unitId || !units.some((u) => u.id === r.unitId)) rows.push({ unit: null, result: r });
  return rows;
}

/**
 * Terms oldest first: typed-in past semesters (in the order added), then the semesters set up in the
 * app, by start date.
 */
export function orderedTerms(g: Grades): GradeTerm[] {
  const typed = g.terms.filter((t) => !t.semesterStart);
  const tracked = g.terms.filter((t) => t.semesterStart).sort((a, b) => a.semesterStart!.localeCompare(b.semesterStart!));
  return [...typed, ...tracked];
}

export function allResults(g: Grades): Result[] {
  return orderedTerms(g).flatMap((t) => t.results);
}

const sameUnit = (a: Result, b: Result) => {
  const k = (r: Result) => (r.code ? r.code.toUpperCase().replace(/[^A-Z0-9]/g, "") : r.name.trim().toLowerCase());
  return !!k(a) && k(a) === k(b);
};

/**
 * Ids of results that a later, graded supp/retake of the same unit replaces (only with the "replace"
 * policy). Terms are oldest first; within a term, earlier rows are earlier attempts.
 */
export function replacedIds(g: Grades, s: GradingSystem): Set<string> {
  const out = new Set<string>();
  if (s.retake !== "replace") return out;
  const list = allResults(g);
  list.forEach((r, i) => {
    if (!r.supp || scoreOf(r, s) === null) return;
    for (let j = 0; j < i; j++) if (sameUnit(list[j], r)) out.add(list[j].id);
  });
  return out;
}

/** The results the overall average counts: everything, minus attempts a retake replaced. */
export function countedResults(g: Grades, s: GradingSystem): Result[] {
  const gone = replacedIds(g, s);
  return allResults(g).filter((r) => !gone.has(r.id));
}

/** Units below the pass mark (a fail grade without a mark: 0 points), not yet replaced by a retake. */
export function failedResults(g: Grades, s: GradingSystem): Result[] {
  return countedResults(g, s).filter((r) => {
    const x = gradeOf(r, s);
    if (!x) return false;
    return x.mark !== null ? x.mark < s.passMark : x.points === 0;
  });
}

/** The semester labels (Dean's List, probation…) a term's average earns. */
export function termFlagsFor(value: number, s: GradingSystem): TermFlag[] {
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return s.termFlags.filter((f) => (f.op === "atLeast" ? r(value) >= f.value : r(value) < f.value));
}


export const blankResult = (id: string, patch: Partial<Result> = {}): Result => ({
  id,
  unitId: null,
  code: "",
  name: "",
  credits: null,
  mark: null,
  coursework: null,
  exam: null,
  examOf: null,
  grade: "",
  supp: false,
  ...patch,
});

/** Same settings as a preset? Then it's still that preset. */
export function matchPreset(s: GradingSystem): GradingSystem {
  const strip = (x: GradingSystem) =>
    JSON.stringify([
      x.basis,
      x.scaleMax,
      sortBands(x.bands).map((b) => [b.grade, b.min, b.points]),
      sortClasses(x.classes).map((c) => [c.label, c.min]),
      x.passMark,
      x.catOutOf,
      x.assignmentWeight,
      x.practicalWeight,
      x.capSupp,
      x.retake,
      x.termFlags.map((f) => [f.label, f.op, f.value]),
    ]);
  for (const [k, p] of Object.entries(PRESETS)) if (strip(p) === strip(s)) return { ...s, preset: k as GradingPreset };
  return { ...s, preset: "custom" };
}
