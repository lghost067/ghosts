import { average, countedResults, currentRows, currentTerm, orderedTerms, scoreOf } from "./grades";
import type { Grades, GradingSystem, Semester, Unit } from "./types";

/** One semester on the progress graph. */
export interface ProgressPoint {
  termId: string;
  name: string;
  /** "Y1 S1" for the axis. */
  short: string;
  /** That semester's mean mark or GPA. */
  value: number;
  /** Overall (cumulative) up to and including this semester. */
  overall: number;
  /** This semester, with units still to be graded: the value is "so far". */
  partial: boolean;
  /** The target that semester, if one was set. */
  goal: number | null;
  /** Hit the goal? null = no goal, or still in progress. */
  hit: boolean | null;
}

/** "Year 1 Semester 2" → "Y1 S2", "Fall 2026" → "Fall 26", else the first word or two. */
export function shortTermName(name: string): string {
  const n = name.trim();
  const ys = n.match(/\by(?:ea)?r?\s*\.?\s*(\d+)\D{0,12}?(?:s(?:em(?:ester)?)?|t(?:ri(?:mester)?)?|term)\s*\.?\s*(\d+)/i);
  if (ys) return `Y${ys[1]} S${ys[2]}`;
  const season = n.match(/^(\w+)\s+(?:20)?(\d{2})$/);
  if (season) return `${season[1].slice(0, 6)} ${season[2]}`;
  return n.length <= 8 ? n : n.slice(0, 7) + "…";
}

/** Each semester with marks, oldest first, with the overall up to it. */
export function progressSeries(g: Grades, s: GradingSystem, semester: Semester | null, units: Unit[]): ProgressPoint[] {
  const terms = orderedTerms(g);
  const current = currentTerm(g, semester, units);
  const out: ProgressPoint[] = [];
  terms.forEach((t, i) => {
    // Retakes replace earlier attempts only once they've happened: count with the semesters up to this one.
    const upTo: Grades = { ...g, terms: terms.slice(0, i + 1) };
    const counted = new Set(countedResults(upTo, s).map((r) => r.id));
    const value = average(t.results.filter((r) => counted.has(r.id)), s).value;
    if (value === null) return;
    const overall = average(countedResults(upTo, s), s).value!;
    const partial =
      t.id === current?.id && currentRows(t, units).some(({ result }) => !result || (scoreOf(result, s) === null && !(result.grade && !result.coursework)));
    const goal = t.goal ?? null;
    out.push({
      termId: t.id,
      name: t.name || "Semester",
      short: shortTermName(t.name || "Semester"),
      value,
      overall,
      partial,
      goal,
      hit: goal === null || partial ? null : value >= goal - 1e-9,
    });
  });
  return out;
}

/** A y-axis range that fits the points and goals with some air, on round numbers. */
export function progressDomain(points: ProgressPoint[], s: GradingSystem): { lo: number; hi: number; step: number } {
  const vals = points.flatMap((p) => [p.value, p.overall, ...(p.goal !== null ? [p.goal] : [])]);
  const mark = s.basis === "mark";
  const top = mark ? 100 : s.scaleMax;
  const pad = mark ? 5 : 0.25;
  const unit = mark ? 10 : 0.5;
  let lo = Math.max(0, Math.floor((Math.min(...vals) - pad) / unit) * unit);
  let hi = Math.min(top, Math.ceil((Math.max(...vals) + pad) / unit) * unit);
  const minSpan = mark ? 30 : 1;
  while (hi - lo < minSpan) {
    if (lo > 0) lo = Math.max(0, lo - unit);
    if (hi - lo < minSpan && hi < top) hi = Math.min(top, hi + unit);
    if (lo === 0 && hi === top) break;
  }
  const span = hi - lo;
  const step = mark ? (span > 60 ? 20 : 10) : span > 2 ? 1 : 0.5;
  return { lo, hi, step };
}
