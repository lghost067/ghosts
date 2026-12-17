"use client";

import { absenceKey, type Occurrence } from "./schedule";
import type { Absence, Break, ClassException, ExtraClass, Profile, SchoolEvent, Slot, Unit } from "./types";
import { EMPTY_PROFILE } from "./profile";
import { getData, setData, update } from "./store";
import { toISODate, uid } from "./utils";

/* ---------------- attendance */

export function logSkip(unitId: string, date: Date | string = new Date(), slotId?: string) {
  const iso = typeof date === "string" ? date : toISODate(date);
  const a: Absence = { id: uid(), unitId, date: iso, slotId, createdAt: Date.now() };
  update((d) => ({ absences: [...d.absences, a] }));
}

/** Removes the most recently logged skip for a unit. */
export function undoSkip(unitId: string) {
  update((d) => {
    const mine = d.absences.filter((a) => a.unitId === unitId);
    if (!mine.length) return {};
    const last = mine.reduce((x, y) => (y.createdAt > x.createdAt ? y : x));
    return { absences: d.absences.filter((a) => a.id !== last.id) };
  });
}

export function removeAbsence(id: string) {
  update((d) => ({ absences: d.absences.filter((a) => a.id !== id) }));
}

/** Toggle "skipped" for one specific class (a timetable class on a date, a moved class or an extra). */
export function toggleOccurrenceSkip(o: Occurrence) {
  const existing = getData().absences.find((a) => absenceKey(a) === o.key);
  if (existing) return removeAbsence(existing.id);
  const a: Absence = { id: uid(), unitId: o.unitId, date: o.date, slotId: o.slotId ?? undefined, occKey: o.key, createdAt: Date.now() };
  update((d) => ({ absences: [...d.absences, a] }));
}

/* ---------------- one-off changes */

/** Create or update the one-off change for a timetable class on its usual date. */
export function saveException(slotId: string, usualDate: string, patch: Partial<Omit<ClassException, "id" | "slotId" | "date">>) {
  update((d) => {
    const existing = d.exceptions.find((e) => e.slotId === slotId && e.date === usualDate);
    const next: ClassException = existing
      ? { ...existing, ...patch }
      : { id: uid(), slotId, date: usualDate, cancelled: false, note: "", ...patch };
    const key = `${slotId}@${usualDate}`;
    // Nothing actually different from the regular class any more? Drop the change entirely.
    const empty = !next.cancelled && !next.moveTo && next.venue === undefined && next.mode === undefined && next.link === undefined;
    const others = d.exceptions.filter((e) => e.id !== existing?.id);
    return {
      exceptions: empty ? others : existing ? d.exceptions.map((e) => (e.id === existing.id ? next : e)) : [...d.exceptions, next],
      // A cancelled class can't be skipped.
      absences: next.cancelled ? d.absences.filter((a) => absenceKey(a) !== key) : d.absences,
    };
  });
}

/** Put a class back to its regular time, place and mode. */
export function clearException(id: string) {
  update((d) => ({ exceptions: d.exceptions.filter((e) => e.id !== id) }));
}

/* ---------------- extra classes */

export function saveExtra(x: ExtraClass) {
  update((d) => ({ extras: d.extras.some((e) => e.id === x.id) ? d.extras.map((e) => (e.id === x.id ? x : e)) : [...d.extras, x] }));
}

export function deleteExtra(id: string) {
  update((d) => ({ extras: d.extras.filter((e) => e.id !== id), absences: d.absences.filter((a) => a.occKey !== `extra:${id}`) }));
}

/* ---------------- breaks */

export function saveBreak(input: Break) {
  const b = { ...input, extendSemester: input.effect === "extend" };
  update((d) => ({ breaks: d.breaks.some((x) => x.id === b.id) ? d.breaks.map((x) => (x.id === b.id ? b : x)) : [...d.breaks, b] }));
}

export function deleteBreak(id: string) {
  update((d) => ({ breaks: d.breaks.filter((b) => b.id !== id) }));
}

/* ---------------- units */

export function saveUnit(unit: Unit) {
  update((d) => ({
    units: d.units.some((u) => u.id === unit.id) ? d.units.map((u) => (u.id === unit.id ? unit : u)) : [...d.units, unit],
  }));
}

export function deleteUnit(id: string) {
  update((d) => ({
    units: d.units.filter((u) => u.id !== id),
    timetable: d.timetable.filter((s) => s.unitId !== id),
    exceptions: d.exceptions.filter((e) => d.timetable.some((s) => s.id === e.slotId && s.unitId !== id)),
    extras: d.extras.filter((x) => x.unitId !== id),
    absences: d.absences.filter((a) => a.unitId !== id),
    events: d.events.map((e) => (e.unitId === id ? { ...e, unitId: null } : e)),
  }));
}

/* ---------------- timetable */

export function saveSlot(slot: Slot) {
  update((d) => ({
    timetable: d.timetable.some((s) => s.id === slot.id) ? d.timetable.map((s) => (s.id === slot.id ? slot : s)) : [...d.timetable, slot],
  }));
}

export function deleteSlot(id: string) {
  update((d) => ({
    timetable: d.timetable.filter((s) => s.id !== id),
    exceptions: d.exceptions.filter((e) => e.slotId !== id),
    absences: d.absences.map((a) => (a.slotId === id ? { ...a, slotId: undefined, occKey: undefined } : a)),
  }));
}

/* ---------------- events */

export function saveEvent(ev: SchoolEvent) {
  update((d) => ({
    events: d.events.some((e) => e.id === ev.id) ? d.events.map((e) => (e.id === ev.id ? ev : e)) : [...d.events, ev],
  }));
}

export function deleteEvent(id: string) {
  update((d) => ({ events: d.events.filter((e) => e.id !== id) }));
}

export function toggleEventDone(id: string) {
  update((d) => ({
    events: d.events.map((e) => (e.id === id ? { ...e, status: e.status === "done" ? "todo" : "done" } : e)),
  }));
}

export { setData, update };

/* ---------------- profile (optional, no account needed) */

export function createProfile() {
  update((d) => ({ profile: d.profile ?? { ...EMPTY_PROFILE } }));
}

export function updateProfile(patch: Partial<Profile>) {
  update((d) => ({ profile: { ...(d.profile ?? EMPTY_PROFILE), ...patch } }));
}

export function removeProfile() {
  update(() => ({ profile: null }));
}

/* ---------------- exams from an exam timetable */

export interface ImportedExam {
  unitId: string | null;
  title: string;
  date: string;
  time: string;
  endTime: string;
  venue: string;
}

/**
 * Saves exams picked from an exam timetable. If you already have an exam for that unit this semester,
 * it's updated (a new draft of the timetable moves exams around) instead of added twice.
 */
export function importExams(list: ImportedExam[]) {
  let added = 0;
  let updated = 0;
  update((d) => {
    const events = [...d.events];
    const from = d.semester?.startDate ?? "";
    for (const x of list) {
      const i = x.unitId ? events.findIndex((e) => e.type === "exam" && e.unitId === x.unitId && e.date >= from) : -1;
      const fields = { date: x.date, time: x.time, endTime: x.endTime || undefined, venue: x.venue };
      if (i >= 0) {
        events[i] = { ...events[i], ...fields };
        updated++;
      } else {
        events.push({ id: uid(), type: "exam", title: x.title, unitId: x.unitId, priority: "high", status: "todo", notes: "", ...fields });
        added++;
      }
    }
    return { events };
  });
  return { added, updated };
}
