import { bandFor, countedResults, courseworkMax, courseworkSoFar, currentRows, currentTerm, examMarkedOutOf, examOutOf, examPoints, scoreOf } from "./grades";
import type { Grades, GradingSystem, Result, Semester, Target, Unit } from "./types";

/*
 * Targets: "I want First Class this semester" → what each unit still to be graded needs.
 *
 * The need is shared out evenly: every unit left aims for the same level (a mark, or grade points),
 * except that a unit can't go below what its coursework already guarantees, nor above what it can
 * still reach. Those get pinned, and the rest of the units share what's left. Found by searching
 * for the lowest level that reaches the target.
 */

/** A unit that can still change: its final mark is somewhere between `floor` and `max`. */
export interface PlanUnit {
  key: string;
  code: string;
  name: string;
  unitId: string | null;
  weight: number;
  floor: number;
  max: number;
  /** Coursework so far (null = nothing typed in for this unit yet). */
  coursework: { score: number; outOf: number; complete: boolean } | null;
  /** The exam's share of the 100, if it isn't in yet (null = the exam is in, or there's no exam). */
  examShare: number | null;
  /** What the exam paper is marked out of (70 even when it's worth 50). */
  examOf: number | null;
}

export interface UnitNeed extends PlanUnit {
  /** The final mark this unit should get. */
  need: number;
  /** The exam mark that gets it there (out of `examOf`, the paper), once some coursework is in. */
  examNeed: number | null;
  /** Some coursework isn't out yet: the exam need counts it as 0, so it drops once it's in. */
  assumesZero: boolean;
  /** Even full marks can't reach the level the others aim for: it's at its max. */
  atMax: boolean;
  /** The coursework already guarantees what's needed: anything in the exam will do. */
  covered: boolean;
}

export type PlanState =
  /** Nothing left to grade: the target was made, or missed. */
  | "made"
  | "missed"
  /** Even 0 in everything left reaches the target. */
  | "secured"
  /** Even full marks in everything left can't. */
  | "out-of-reach"
  /** The units left need `units[].need`. */
  | "plan";

export interface TargetPlan {
  state: PlanState;
  /** The average now (graded units only). */
  now: number | null;
  /** Best average still possible (full marks in everything left). */
  best: number | null;
  /** The level the units aim for: a mark, or grade points. */
  level: number | null;
  units: UnitNeed[];
  /** Whether the plan is for this semester (else overall). */
  scope: Target["scope"];
}

/** The score (mark or grade points) a final mark gives. */
function scoreAt(mark: number, s: GradingSystem): number {
  return s.basis === "mark" ? mark : (bandFor(mark, s)?.points ?? 0);
}

/** The lowest final mark in [floor, max] whose score reaches `level`; the max if none does. */
function markFor(level: number, u: PlanUnit, s: GradingSystem): number {
  if (s.basis === "mark") return Math.min(u.max, Math.max(u.floor, level));
  if (scoreAt(u.floor, s) >= level - 1e-9) return u.floor;
  const mins = s.bands.filter((b) => (b.points ?? 0) >= level - 1e-9 && b.min >= u.floor).map((b) => b.min);
  const m = mins.length ? Math.min(...mins) : Infinity;
  return m <= u.max ? m : u.max;
}

/** What one unit's result can still become. null = it's graded (or a grade without marks). */
function planUnit(key: string, r: Result | null, unit: Unit | null, s: GradingSystem): Omit<PlanUnit, "weight"> | null {
  const base = { key, code: unit?.code ?? r?.code ?? "", name: unit?.name ?? r?.name ?? "", unitId: unit?.id ?? r?.unitId ?? null };
  if (r && scoreOf(r, s) !== null) return null;
  if (r && r.grade && r.mark === null && !r.coursework) return null;
  let floor = 0;
  let max = 100;
  let coursework: PlanUnit["coursework"] = null;
  let examShare: number | null = null;
  let examOf: number | null = null;
  if (r?.coursework) {
    coursework = courseworkSoFar(r.coursework);
    const share = examOutOf(r.coursework);
    const examIn = examPoints(r) ?? 0;
    // Marks not out yet count as 0 now, and at most full marks.
    floor = (coursework?.score ?? 0) + (share > 0 ? examIn : 0);
    max = courseworkMax(r.coursework) + (share > 0 ? (r.exam === null ? share : examIn) : 0);
    examShare = share > 0 && r.exam === null ? share : null;
    examOf = examShare !== null ? examMarkedOutOf(r) : null;
  } else if (r && r.exam !== null) {
    floor = examPoints(r) ?? 0;
  }
  if (r?.supp && s.capSupp) {
    floor = Math.min(floor, s.passMark);
    max = Math.min(max, s.passMark);
  }
  return { ...base, floor, max: Math.max(floor, max), coursework, examShare, examOf };
}

/** The graded results and the units left, for this semester or overall. */
export function targetInputs(g: Grades, s: GradingSystem, semester: Semester | null, units: Unit[], scope: Target["scope"]) {
  const term = currentTerm(g, semester, units);
  const counted = countedResults(g, s);
  const countedIds = new Set(counted.map((r) => r.id));
  const inScope = scope === "semester" ? (term?.results ?? []).filter((r) => countedIds.has(r.id)) : counted;
  const graded = inScope.filter((r) => scoreOf(r, s) !== null);
  // Units left: this semester's units without a final mark, plus (overall) any other result still waiting.
  const left: { key: string; r: Result | null; unit: Unit | null }[] = [];
  const seen = new Set<string>();
  if (semester) {
    for (const row of currentRows(term, units)) {
      if (row.result && !countedIds.has(row.result.id)) continue;
      left.push({ key: row.result?.id ?? `unit:${row.unit!.id}`, r: row.result, unit: row.unit });
      if (row.result) seen.add(row.result.id);
    }
  }
  if (scope === "overall") for (const r of counted) if (!seen.has(r.id)) left.push({ key: r.id, r, unit: null });
  return { graded, left };
}

export function planTarget(g: Grades, s: GradingSystem, semester: Semester | null, units: Unit[], target: Target): TargetPlan {
  const scope = target.scope === "semester" && semester ? "semester" : "overall";
  const { graded, left } = targetInputs(g, s, semester, units, scope);
  const partial = left.map((x) => planUnit(x.key, x.r, x.unit, s)).filter((u): u is Omit<PlanUnit, "weight"> => !!u);
  const resultOf = new Map(left.map((x) => [x.key, x.r]));

  // Credits: units without any count as the typical unit (same rule as the average).
  const credits = [...graded.map((r) => r.credits), ...left.map((x) => x.r?.credits ?? null)].filter((c): c is number => c !== null && c > 0);
  const sorted = [...credits].sort((a, b) => a - b);
  const typical = sorted.length ? (sorted.length % 2 ? sorted[sorted.length >> 1] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 1;
  const w = (c: number | null | undefined) => (c && c > 0 ? c : typical);

  const sumG = graded.reduce((sum, r) => sum + scoreOf(r, s)! * w(r.credits), 0);
  const wG = graded.reduce((sum, r) => sum + w(r.credits), 0);
  const pending: PlanUnit[] = partial.map((u) => ({ ...u, weight: w(resultOf.get(u.key)?.credits) }));
  // Overall, with the degree's size known: the semesters still to come share the need too.
  const known = graded.reduce((sum, r) => sum + w(r.credits), 0) + pending.reduce((sum, u) => sum + u.weight, 0);
  const later = scope === "overall" && g.degreeCredits ? g.degreeCredits - known : 0;
  if (later > 1e-9)
    pending.push({ key: LATER, code: "", name: "Later semesters", unitId: null, weight: later, floor: 0, max: 100, coursework: null, examShare: null, examOf: null });
  const wP = pending.reduce((sum, u) => sum + u.weight, 0);
  const total = wG + wP;
  const now = wG ? sumG / wG : null;
  const goal = target.value * total;
  const eps = 1e-9;

  const totalAt = (level: number) => sumG + pending.reduce((sum, u) => sum + scoreAt(markFor(level, u, s), s) * u.weight, 0);
  const worst = sumG + pending.reduce((sum, u) => sum + scoreAt(u.floor, s) * u.weight, 0);
  const bestSum = sumG + pending.reduce((sum, u) => sum + scoreAt(u.max, s) * u.weight, 0);
  const best = total ? bestSum / total : null;
  const empty: TargetPlan = { state: "plan", now, best, level: null, units: [], scope };

  if (!pending.length) return { ...empty, state: now !== null && now >= target.value - eps ? "made" : "missed" };
  const needs = (level: number | null): UnitNeed[] =>
    pending.map((u) => {
      const need = level === null ? u.floor : markFor(level, u, s);
      const hasCw = !!u.coursework && u.examShare !== null;
      // In the paper's own marks: 45 of the 50 it's worth, on a paper out of 70 → 63/70.
      const examNeed = hasCw ? (Math.max(0, need - u.coursework!.score) / u.examShare!) * (u.examOf ?? u.examShare!) : null;
      return { ...u, need, examNeed, assumesZero: hasCw && !u.coursework!.complete, atMax: level !== null && need >= u.max - eps && scoreAt(u.max, s) < level - eps, covered: need <= u.floor + eps };
    });
  if (worst >= goal - eps) return { ...empty, state: "secured", units: needs(null) };
  if (bestSum < goal - eps) return { ...empty, state: "out-of-reach", units: needs(s.basis === "mark" ? 100 : s.scaleMax) };

  // The lowest level that reaches the target.
  let lo = 0;
  let hi = s.basis === "mark" ? 100 : s.scaleMax;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (totalAt(mid) >= goal - eps) hi = mid;
    else lo = mid;
  }
  return { ...empty, state: "plan", level: hi, units: needs(hi) };
}

/** The pool for the semesters still to come (overall targets with the degree's credits set). */
export const LATER = "later";

/** Marks are whole numbers on results slips: round a need up. */
export const ceilMark = (x: number) => Math.ceil(x - 1e-6);

/** The class a target value matches, if any. */
export function targetLabel(t: Target, s: GradingSystem): string {
  const cls = s.classes.find((c) => Math.abs(c.min - t.value) < 1e-9);
  if (cls) return cls.label;
  return s.basis === "mark" ? `a mean of ${t.value}` : `a GPA of ${t.value.toFixed(2)}`;
}

/**
 * What the exam needs for each grade in one unit, from the coursework so far (marks not out yet as 0),
 * in the paper's own marks. null = the exam is in, or there's no coursework or exam.
 */
export function examNeedsByGrade(r: Result, s: GradingSystem): { grade: string; min: number; need: number; outOf: number }[] | null {
  if (r.exam !== null || !r.coursework) return null;
  const share = examOutOf(r.coursework);
  const cw = courseworkSoFar(r.coursework);
  if (share <= 0 || !cw) return null;
  const outOf = examMarkedOutOf(r);
  return s.bands.filter((b) => b.min > 0).map((b) => ({ grade: b.grade, min: b.min, need: ceilMark(((b.min - cw.score) / share) * outOf), outOf }));
}
