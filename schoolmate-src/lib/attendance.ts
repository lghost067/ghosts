import { addDays, differenceInCalendarDays, isAfter, isBefore, parseISO } from "date-fns";
import type { AppData, Slot, Unit } from "./types";
import { dayIndexOf, minutesOf } from "./utils";

export type SkipLevel = "safe" | "careful" | "danger" | "over";

export interface UnitStats {
  unit: Unit;
  perWeek: number;
  total: number;
  held: number;
  skips: number;
  maxSkips: number;
  remaining: number;
  currentPct: number; // attendance so far
  projectedPct: number; // if you attend every remaining class
  level: SkipLevel;
  label: string;
  /** fraction of the skip budget used, 0..1+ */
  used: number;
}

/** Count how many times a weekly slot occurs between two dates (inclusive). */
function occurrences(slot: Slot, from: Date, to: Date) {
  if (isAfter(from, to)) return 0;
  const offset = (slot.day - dayIndexOf(from) + 7) % 7;
  const first = addDays(from, offset);
  if (isAfter(first, to)) return 0;
  return Math.floor(differenceInCalendarDays(to, first) / 7) + 1;
}

export function maxSkipsFor(total: number, threshold: number) {
  // epsilon avoids float noise like 15 * 0.2 = 3.0000000000000004 or 0.19999…
  return Math.max(0, Math.floor(total * (1 - threshold / 100) + 1e-9));
}

export function levelOf(remaining: number): SkipLevel {
  if (remaining < 0) return "over";
  if (remaining === 0) return "danger";
  if (remaining === 1) return "careful";
  return "safe";
}

export function skipLabel(remaining: number, threshold = 80) {
  if (remaining < 0) return `Over by ${-remaining} — below ${threshold}%`;
  if (remaining === 0) return "0 skips left — DANGER ZONE";
  if (remaining === 1) return "1 skip left — tread carefully";
  return `${remaining} skips left`;
}

export function unitStats(data: AppData, unit: Unit, now: Date): UnitStats {
  const { semester, settings } = data;
  const slots = data.timetable.filter((s) => s.unitId === unit.id);
  const perWeek = settings.countMode === "calendar" && slots.length ? slots.length : unit.classesPerWeek;
  const skips = data.absences.filter((a) => a.unitId === unit.id).length;

  let total = 0;
  let held = 0;
  if (semester) {
    const start = parseISO(semester.startDate);
    const end = parseISO(semester.endDate);
    const weeks = Math.max(1, semester.teachingWeeks || 1);

    if (settings.countMode === "calendar" && slots.length) {
      total = slots.reduce((n, s) => n + occurrences(s, start, end), 0);
    } else {
      total = perWeek * weeks;
    }

    // Classes held so far: real slot occurrences up to now when we know the timetable.
    if (!isBefore(now, start)) {
      const yesterday = addDays(now, -1);
      const upTo = isBefore(yesterday, end) ? yesterday : end;
      if (slots.length) {
        held = slots.reduce((n, s) => n + occurrences(s, start, upTo), 0);
        if (!isAfter(now, end)) {
          const nowMins = now.getHours() * 60 + now.getMinutes();
          held += slots.filter((s) => s.day === dayIndexOf(now) && minutesOf(s.start) <= nowMins).length;
        }
      } else {
        const weeksDone = Math.floor((differenceInCalendarDays(now, start) + 1) / 7);
        held = weeksDone * perWeek;
      }
      held = Math.min(held, total);
    }
  }

  const maxSkips = maxSkipsFor(total, settings.threshold);
  const remaining = maxSkips - skips;
  const attendedSoFar = Math.max(0, held - Math.min(skips, held));
  const currentPct = held > 0 ? (attendedSoFar / held) * 100 : 100;
  const projectedPct = total > 0 ? (Math.max(0, total - skips) / total) * 100 : 100;
  const level = levelOf(remaining);

  return {
    unit,
    perWeek,
    total,
    held,
    skips,
    maxSkips,
    remaining,
    currentPct,
    projectedPct,
    level,
    label: skipLabel(remaining, settings.threshold),
    used: maxSkips > 0 ? skips / maxSkips : skips > 0 ? 2 : 1,
  };
}

export function allStats(data: AppData, now: Date) {
  return data.units.map((u) => unitStats(data, u, now));
}

/** Units closest to dropping below the threshold first. */
export function byRisk(stats: UnitStats[]) {
  return [...stats].sort((a, b) => a.remaining - b.remaining || b.used - a.used);
}

export const LEVEL_STYLES: Record<SkipLevel, { text: string; bg: string; bar: string; ring: string }> = {
  safe: { text: "text-ok", bg: "bg-ok/10", bar: "bg-ok", ring: "ring-ok/25" },
  careful: { text: "text-warn", bg: "bg-warn/10", bar: "bg-warn", ring: "ring-warn/30" },
  danger: { text: "text-bad", bg: "bg-bad/10", bar: "bg-bad", ring: "ring-bad/35" },
  over: { text: "text-bad", bg: "bg-bad/15", bar: "bg-bad", ring: "ring-bad/50" },
};
