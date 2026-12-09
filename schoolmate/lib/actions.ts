"use client";

import type { Absence, SchoolEvent, Slot, Unit } from "./types";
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

/** Toggle "skipped" for one specific class occurrence (slot on a date). */
export function toggleSlotSkip(slot: Slot, date: Date) {
  const iso = toISODate(date);
  const existing = getData().absences.find((a) => a.slotId === slot.id && a.date === iso);
  if (existing) removeAbsence(existing.id);
  else logSkip(slot.unitId, iso, slot.id);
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
    absences: d.absences.map((a) => (a.slotId === id ? { ...a, slotId: undefined } : a)),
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
