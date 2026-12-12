import { addMonths, differenceInCalendarDays, differenceInCalendarMonths, parseISO, startOfDay } from "date-fns";
import { MONTHS_PER } from "./profile";
import { effectiveEndDate } from "./schedule";
import type { AppData, Profile } from "./types";

export type ProgressState = "before" | "during" | "after";

/**
 * How far through the semester today is, by calendar days from the start date to the (effective) end date.
 * Breaks that push the end back make the semester longer, so they're counted.
 */
export function semesterProgress(data: AppData, now = new Date()) {
  const end = effectiveEndDate(data);
  if (!data.semester || !end) return null;
  const today = startOfDay(now);
  const start = parseISO(data.semester.startDate);
  const last = parseISO(end);
  const totalDays = differenceInCalendarDays(last, start) + 1;
  if (totalDays <= 0) return null;
  if (today < start) return { value: 0, state: "before" as ProgressState, daysLeft: totalDays, daysToStart: differenceInCalendarDays(start, today) };
  if (today > last) return { value: 1, state: "after" as ProgressState, daysLeft: 0, daysToStart: 0 };
  // Days already finished (today counts once it's over), so the first day is 0% and the last day just under 100%.
  const done = differenceInCalendarDays(today, start);
  return { value: done / totalDays, state: "during" as ProgressState, daysLeft: totalDays - done, daysToStart: 0 };
}

/**
 * How far through the whole course today is, from the first day of the start month
 * to the end of its last month. null without a start and a length.
 */
export function courseProgress(p: Profile | null, now = new Date()) {
  if (!p?.courseStart || !p.courseLength) return null;
  const [y, m] = p.courseStart.split("-").map(Number);
  const start = new Date(y, m - 1, 1);
  const totalMonths = Math.max(1, Math.round(p.courseLength * MONTHS_PER[p.termSystem]));
  const endExclusive = addMonths(start, totalMonths); // first day after the course
  const today = startOfDay(now);
  const termCount = Math.ceil(p.courseLength);
  const termMonths = MONTHS_PER[p.termSystem];

  if (today < start) {
    return { value: 0, state: "before" as ProgressState, term: 0, termCount, monthsLeft: totalMonths, start, endExclusive, daysToStart: differenceInCalendarDays(start, today) };
  }
  if (today >= endExclusive) {
    return { value: 1, state: "after" as ProgressState, term: termCount, termCount, monthsLeft: 0, start, endExclusive, daysToStart: 0 };
  }
  const value = (today.getTime() - start.getTime()) / (endExclusive.getTime() - start.getTime());
  const monthsIn = differenceInCalendarMonths(today, start);
  return {
    value,
    state: "during" as ProgressState,
    // A rough "which semester/trimester/year am I in", from the calendar.
    term: Math.min(termCount, Math.floor(monthsIn / termMonths) + 1),
    termCount,
    monthsLeft: differenceInCalendarMonths(endExclusive, today),
    start,
    endExclusive,
    daysToStart: 0,
  };
}

/** 43 → "3 years 7 months", 12 → "1 year", 5 → "5 months". */
export function formatMonths(n: number) {
  const y = Math.floor(n / 12);
  const m = n % 12;
  const part = (v: number, w: string) => (v ? `${v} ${w}${v === 1 ? "" : "s"}` : "");
  return [part(y, "year"), part(m, "month")].filter(Boolean).join(" ") || "less than a month";
}

/** "64%". While still going it never rounds up to 100%. */
export function pct(value: number, state: ProgressState = "during") {
  const n = Math.round(value * 100);
  return `${state === "during" ? Math.min(99, n) : n}%`;
}
