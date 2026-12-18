/**
 * The schedule engine: turns the weekly timetable + one-off changes + extra classes + breaks
 * into the list of classes that actually happen on real dates ("occurrences").
 *
 * Everything that shows or counts classes (Today, the week view, the 80% maths) goes through here,
 * so a moved, cancelled or extra class, or a strike, is reflected everywhere at once.
 */
import { addDays, differenceInCalendarDays, isAfter, parseISO } from "date-fns";
import type { Absence, AppData, Break, ClassException, ClassMode, SchoolEvent, SlotKind } from "./types";
import { dayIndexOf, minutesOf, toISODate, weekStart } from "./utils";

/**
 * "exams": a regular class after the last teaching week (the rest of the semester is exam time).
 * "replaced": a sit-in CAT or exam of the same unit is on at that time (it takes the class's slot), so the class
 * doesn't count, like a cancelled one. Shown faded with "CAT instead".
 */
export type OccurrenceStatus = "regular" | "changed" | "moved" | "extra" | "cancelled" | "break" | "offweek" | "exams" | "replaced";

export interface Occurrence {
  /** Stable id of this class occurrence: `slotId@usualDate` for timetable classes, `extra:id` for extras. */
  key: string;
  slotId: string | null;
  extraId: string | null;
  exceptionId: string | null;
  unitId: string;
  date: string; // when it actually happens
  start: string;
  end: string;
  venue: string;
  mode: ClassMode;
  link: string;
  kind: SlotKind;
  status: OccurrenceStatus;
  usualDate: string | null; // its regular date (differs from `date` when moved)
  usualStart: string | null;
  breakName: string | null;
  note: string;
  /** The CAT or exam that takes this class's place (status "replaced"). */
  replacedBy?: SchoolEvent;
}

/** True if the class takes place (counts towards attendance). */
export const happens = (o: Occurrence) =>
  o.status !== "cancelled" && o.status !== "break" && o.status !== "offweek" && o.status !== "exams" && o.status !== "replaced";

/** CATs sat in a venue and exams take a class's slot; take-home CATs and assignments don't. */
const sitIn = (e: SchoolEvent) => e.type === "exam" || (e.type === "cat" && e.catMode !== "takehome");

/**
 * A sit-in CAT or exam of the same unit on at the class's time: it starts during the class or, with an end time,
 * overlaps it. A CAT or exam with no time can't be placed, so it replaces nothing.
 */
export function replacingTest(data: AppData, o: Pick<Occurrence, "unitId" | "date" | "start" | "end">): SchoolEvent | undefined {
  const cs = minutesOf(o.start);
  const ce = minutesOf(o.end);
  return data.events.find((e) => {
    if (!sitIn(e) || e.unitId !== o.unitId || e.date !== o.date || !e.time) return false;
    const s = minutesOf(e.time);
    const end = e.endTime ? minutesOf(e.endTime) : null;
    return end !== null && end > s ? s < ce && cs < end : s >= cs && s < ce;
  });
}

/** Shown in lists? Break days and off-weeks are hidden (the day/week header says why). */
export const visible = (o: Occurrence) => o.status !== "break" && o.status !== "offweek" && o.status !== "exams";

/** Is every weekday (Mon–Fri) of the week starting `monday` inside a break that pauses the week count? */
function weekFullyPaused(data: AppData, monday: Date) {
  for (let i = 0; i < 5; i++) {
    const iso = toISODate(addDays(monday, i));
    if (!data.breaks.some((b) => b.effect !== "lost" && b.start <= iso && iso <= b.end)) return false;
  }
  return true;
}

// Week numbers per Monday, cached per version of the data (the schedule engine asks for every day).
const weekCache = new WeakMap<AppData, Map<string, number>>();

/**
 * Teaching week number of a date: week 1 is the week (Mon–Sun) the semester starts in, and the number
 * only changes on Mondays. A week with at least one teaching day counts; weeks entirely inside a break
 * that pauses the count (one the uni made room for, or that pushes the end back) are skipped, so the
 * week after a 6-week strike is still the next week. Breaks whose classes are lost don't pause it.
 */
export function teachingWeekOf(data: AppData, iso: string): number | null {
  const sem = data.semester;
  if (!sem || iso < sem.startDate) return null;
  const target = toISODate(weekStart(parseISO(iso)));
  let cache = weekCache.get(data);
  if (!cache) weekCache.set(data, (cache = new Map()));
  const hit = cache.get(target);
  if (hit !== undefined) return hit;
  let week = 0;
  for (let w = weekStart(parseISO(sem.startDate)); toISODate(w) <= target; w = addDays(w, 7)) {
    if (!weekFullyPaused(data, w)) week++;
  }
  week = Math.max(1, week);
  cache.set(target, week);
  return week;
}

/** "1-6, 8-12" / "3,5,7,9,11" / "Wk 1–10" / "odd" → week numbers. Blank or "all" → undefined (every week). */
export function parseWeeks(text: string, maxWeek = 20): number[] | undefined {
  const t = text.toLowerCase().replace(/weeks?|wks?\.?/g, " ").trim();
  if (!t || /^(?:all|every|each|-|–|—)$/.test(t)) return undefined;
  if (/^odd$/.test(t)) return Array.from({ length: Math.ceil(maxWeek / 2) }, (_, i) => i * 2 + 1);
  if (/^even$/.test(t)) return Array.from({ length: Math.floor(maxWeek / 2) }, (_, i) => i * 2 + 2);
  const out = new Set<number>();
  for (const part of t.split(/[,;&]|\band\b/)) {
    const m = /^\s*(\d{1,2})\s*(?:(?:-|–|—|to)\s*(\d{1,2}))?\s*$/.exec(part);
    if (!m) {
      if (part.trim()) return undefined; // something we don't understand: don't guess
      continue;
    }
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let w = Math.min(a, b); w <= Math.max(a, b) && w <= 52; w++) if (w >= 1) out.add(w);
  }
  return out.size ? [...out].sort((x, y) => x - y) : undefined;
}

/** [1,2,3,4,5,6,8,9,10] → "1-6, 8-10". */
export function formatWeeks(weeks?: number[]): string {
  if (!weeks?.length) return "";
  const parts: string[] = [];
  let a = weeks[0];
  let prev = a;
  for (const w of [...weeks.slice(1), Infinity]) {
    if (w === prev + 1) {
      prev = w;
      continue;
    }
    parts.push(a === prev ? `${a}` : `${a}-${prev}`);
    a = prev = w;
  }
  return parts.join(", ");
}

export function breakLength(b: Break) {
  return Math.max(0, differenceInCalendarDays(parseISO(b.end), parseISO(b.start)) + 1);
}

/** Semester end after breaks that push it back. */
export function effectiveEndDate(data: AppData): string | null {
  if (!data.semester) return null;
  const extra = data.breaks.filter((b) => b.effect === "extend").reduce((n, b) => n + breakLength(b), 0);
  return toISODate(addDays(parseISO(data.semester.endDate), extra));
}

export function breakOn(data: AppData, iso: string): Break | undefined {
  return data.breaks.find((b) => b.start <= iso && iso <= b.end);
}

/**
 * After the last teaching week, up to the semester's end date: exam time. Semesters officially end after
 * the final exams, so the dates can be longer than the teaching weeks. No regular classes happen then.
 */
/** The first day of the exam period (the Monday after the last teaching week), or null if there's none. */
export function examPeriodStart(data: AppData): string | null {
  const sem = data.semester;
  const end = effectiveEndDate(data);
  if (!sem || !end) return null;
  for (let d = parseISO(sem.startDate); toISODate(d) <= end; d = addDays(d, 1)) {
    const iso = toISODate(d);
    if (inExamPeriod(data, iso)) return iso;
  }
  return null;
}

export function inExamPeriod(data: AppData, iso: string) {
  const sem = data.semester;
  const end = effectiveEndDate(data);
  if (!sem || !end || iso < sem.startDate || iso > end || breakOn(data, iso)) return false;
  const week = teachingWeekOf(data, iso);
  return week !== null && week > sem.teachingWeeks;
}

export function occurrenceKey(slotId: string, usualDate: string) {
  return `${slotId}@${usualDate}`;
}

/** Which occurrence an absence belongs to (older absences only had slotId + date). */
export function absenceKey(a: Absence): string | null {
  return a.occKey ?? (a.slotId ? occurrenceKey(a.slotId, a.date) : null);
}

const MIN = "0000-01-01";
const MAX = "9999-12-31";

/**
 * All class occurrences with an actual date between `from` and `to` (inclusive, yyyy-MM-dd).
 * Cancelled classes and classes lost to a break are included (status "cancelled" / "break")
 * so the UI can show them; filter with `happens()` to count.
 */
export function occurrencesBetween(data: AppData, from = MIN, to = MAX): Occurrence[] {
  const out: Occurrence[] = [];
  const sem = data.semester;
  const excBy = new Map<string, ClassException>();
  for (const e of data.exceptions) excBy.set(occurrenceKey(e.slotId, e.date), e);
  const slotById = new Map(data.timetable.map((s) => [s.id, s]));

  // 1. Regular weekly classes on their usual dates (within the semester, extended by breaks).
  if (sem && data.timetable.length) {
    const semEnd = effectiveEndDate(data)!;
    const lo = from > sem.startDate ? from : sem.startDate;
    const hi = to < semEnd ? to : semEnd;
    if (lo <= hi) {
      const last = parseISO(hi);
      for (let d = parseISO(lo); !isAfter(d, last); d = addDays(d, 1)) {
        const iso = toISODate(d);
        const dow = dayIndexOf(d);
        const brk = breakOn(data, iso);
        const weekNo = teachingWeekOf(data, iso);
        for (const slot of data.timetable) {
          if (slot.day !== dow) continue;
          const key = occurrenceKey(slot.id, iso);
          const exc = excBy.get(key);
          if (exc?.moveTo) continue; // shows up on its new date below
          // A pasted meeting link or a note alone doesn't make a class "changed".
          const changed = !!exc && (exc.venue !== undefined || exc.mode !== undefined);
          let status: OccurrenceStatus = "regular";
          if (exc?.cancelled) status = "cancelled";
          else if (changed) status = "changed";
          else if (brk) status = "break"; // a venue/online change you made overrides the break
          else if (weekNo !== null && weekNo > sem.teachingWeeks) status = "exams";
          else if (slot.weeks?.length && weekNo !== null && !slot.weeks.includes(weekNo)) status = "offweek";
          out.push({
            key,
            slotId: slot.id,
            extraId: null,
            exceptionId: exc?.id ?? null,
            unitId: slot.unitId,
            date: iso,
            start: slot.start,
            end: slot.end,
            venue: exc?.venue ?? slot.venue,
            mode: exc?.mode ?? slot.mode,
            link: exc?.link ?? slot.link,
            kind: slot.kind,
            status,
            usualDate: iso,
            usualStart: slot.start,
            breakName: status === "break" ? brk!.name : null,
            note: exc?.note ?? "",
          });
        }
      }
    }
  }

  // 2. Moved classes, on their new date.
  for (const exc of data.exceptions) {
    if (!exc.moveTo || exc.moveTo.date < from || exc.moveTo.date > to) continue;
    const slot = slotById.get(exc.slotId);
    if (!slot) continue;
    out.push({
      key: occurrenceKey(slot.id, exc.date),
      slotId: slot.id,
      extraId: null,
      exceptionId: exc.id,
      unitId: slot.unitId,
      date: exc.moveTo.date,
      start: exc.moveTo.start,
      end: exc.moveTo.end,
      venue: exc.venue ?? slot.venue,
      mode: exc.mode ?? slot.mode,
      link: exc.link ?? slot.link,
      kind: slot.kind,
      status: exc.cancelled ? "cancelled" : "moved",
      usualDate: exc.date,
      usualStart: slot.start,
      breakName: null,
      note: exc.note,
    });
  }

  // 3. Extra / make-up classes (these happen even during a break).
  for (const x of data.extras) {
    if (x.date < from || x.date > to) continue;
    out.push({
      key: `extra:${x.id}`,
      slotId: null,
      extraId: x.id,
      exceptionId: null,
      unitId: x.unitId,
      date: x.date,
      start: x.start,
      end: x.end,
      venue: x.venue,
      mode: x.mode,
      link: x.link,
      kind: x.kind,
      status: "extra",
      usualDate: null,
      usualStart: null,
      breakName: null,
      note: x.note,
    });
  }

  // 4. A CAT or exam in the class's own slot replaces it (a cancelled class stays cancelled).
  if (data.events.some(sitIn)) {
    for (const o of out) {
      if (o.status !== "regular" && o.status !== "changed" && o.status !== "moved" && o.status !== "extra") continue;
      const e = replacingTest(data, o);
      if (e) {
        o.status = "replaced";
        o.replacedBy = e;
      }
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

export function occurrencesOn(data: AppData, iso: string) {
  return occurrencesBetween(data, iso, iso);
}

/** Has this class already started (so it can be attended or skipped)? */
export function hasStarted(o: Occurrence, now: Date) {
  const today = toISODate(now);
  if (o.date !== today) return o.date < today;
  const [h, m] = o.start.split(":").map(Number);
  return h * 60 + m <= now.getHours() * 60 + now.getMinutes();
}

export function isSkipped(data: AppData, o: Occurrence) {
  return data.absences.some((a) => absenceKey(a) === o.key);
}
