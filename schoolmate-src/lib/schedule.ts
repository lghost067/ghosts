/**
 * The schedule engine: turns the weekly timetable + one-off changes + extra classes + breaks
 * into the list of classes that actually happen on real dates ("occurrences").
 *
 * Everything that shows or counts classes (Today, the week view, the 80% maths) goes through here,
 * so a moved, cancelled or extra class, or a strike, is reflected everywhere at once.
 */
import { addDays, differenceInCalendarDays, isAfter, parseISO } from "date-fns";
import type { Absence, AppData, Break, ClassException, ClassMode, SlotKind } from "./types";
import { dayIndexOf, toISODate } from "./utils";

export type OccurrenceStatus = "regular" | "changed" | "moved" | "extra" | "cancelled" | "break";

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
}

/** True if the class takes place (counts towards attendance). */
export const happens = (o: Occurrence) => o.status !== "cancelled" && o.status !== "break";

export function breakLength(b: Break) {
  return Math.max(0, differenceInCalendarDays(parseISO(b.end), parseISO(b.start)) + 1);
}

/** Semester end after breaks that push it back. */
export function effectiveEndDate(data: AppData): string | null {
  if (!data.semester) return null;
  const extra = data.breaks.filter((b) => b.extendSemester).reduce((n, b) => n + breakLength(b), 0);
  return toISODate(addDays(parseISO(data.semester.endDate), extra));
}

export function breakOn(data: AppData, iso: string): Break | undefined {
  return data.breaks.find((b) => b.start <= iso && iso <= b.end);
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
