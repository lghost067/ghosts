import { differenceInCalendarDays, isBefore, parseISO } from "date-fns";
import { absenceKey, breakOn, happens, hasStarted, occurrencesBetween, type Occurrence } from "./schedule";
import type { AppData, Unit } from "./types";
import { toISODate } from "./utils";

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

export function unitStats(data: AppData, unit: Unit, now: Date, occ: Occurrence[] = occurrencesBetween(data)): UnitStats {
  const { semester, settings } = data;
  const slots = data.timetable.filter((s) => s.unitId === unit.id);
  const mine = occ.filter((o) => o.unitId === unit.id);
  const perWeek = settings.countMode === "calendar" && slots.length ? slots.length : unit.classesPerWeek;
  // A skip logged on a class that a CAT or exam then took over doesn't count (it comes back if the CAT is removed).
  const replaced = new Set(mine.filter((o) => o.status === "replaced").map((o) => o.key));
  const skips = data.absences.filter((a) => a.unitId === unit.id && !replaced.has(absenceKey(a) ?? "")).length;
  const extras = mine.filter((o) => o.status === "extra").length;

  let total = 0;
  let held = 0;
  if (semester) {
    const start = parseISO(semester.startDate);
    const weeks = Math.max(1, semester.teachingWeeks || 1);

    if (settings.countMode === "calendar" && slots.length) {
      // Exact: every class that really happens (breaks, cancellations, moves and extras included).
      total = mine.filter(happens).length;
    } else {
      // Classes/week × teaching weeks, adjusted for one-offs and breaks whose classes are lost.
      // (Breaks the uni made room for, or that push the end back, don't lose classes: the weeks just shift.)
      let lost = 0;
      if (slots.length) {
        lost =
          mine.filter((o) => o.status === "cancelled" && o.slotId).length +
          // Taken over by a CAT or exam of the unit (extra classes taken over just aren't added).
          mine.filter((o) => o.status === "replaced" && o.slotId).length +
          mine.filter((o) => o.status === "break" && breakOn(data, o.date)?.effect === "lost").length +
          // Classes that only run in some weeks ("labs in weeks 3, 5, 7, 9, 11").
          mine.filter((o) => o.status === "offweek").length;
      } else {
        for (const b of data.breaks) {
          if (b.effect !== "lost") continue;
          const lo = b.start > semester.startDate ? b.start : semester.startDate;
          const hi = b.end < semester.endDate ? b.end : semester.endDate;
          if (lo <= hi) lost += perWeek * Math.floor((differenceInCalendarDays(parseISO(hi), parseISO(lo)) + 1) / 7);
        }
      }
      total = Math.max(0, perWeek * weeks - lost + extras);
    }

    // Classes held so far.
    if (slots.length) {
      held = mine.filter((o) => happens(o) && hasStarted(o, now)).length;
    } else if (!isBefore(now, start)) {
      // Break days don't count as weeks of classes.
      const today = toISODate(now);
      let off = 0;
      for (const b of data.breaks) {
        const lo = b.start > semester.startDate ? b.start : semester.startDate;
        const hi = b.end < today ? b.end : today;
        if (lo <= hi) off += differenceInCalendarDays(parseISO(hi), parseISO(lo)) + 1;
      }
      const weeksDone = Math.max(0, Math.floor((differenceInCalendarDays(now, start) + 1 - off) / 7));
      held = weeksDone * perWeek + mine.filter((o) => hasStarted(o, now)).length;
    }
    held = Math.min(held, total);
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
  const occ = occurrencesBetween(data);
  return data.units.map((u) => unitStats(data, u, now, occ));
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
