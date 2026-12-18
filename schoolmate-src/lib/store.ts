"use client";

import { useSyncExternalStore } from "react";
import type { AppData, Break, BreakEffect } from "./types";
import { DEFAULT_SETTINGS, emptyData, sampleData } from "./sample";
import { normalizeProfile } from "./profile";
import { normalizeGrades } from "./grades";
import { keepOnReset, normalizeStudy } from "./study";

const KEY = "schoolmate:v1";

let state: AppData | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/**
 * Breaks from before the 3-way choice only had `extendSemester` (unticked = classes lost).
 * An older app version only edits that flag, so if it disagrees with `effect`, the flag wins.
 */
function normalizeBreak(b: Break): Break {
  const flag = !!b.extendSemester;
  let effect: BreakEffect = b.effect === "moved" || b.effect === "extend" || b.effect === "lost" ? b.effect : flag ? "extend" : "lost";
  if ((effect === "extend") !== flag) effect = flag ? "extend" : "lost";
  return { ...b, effect, extendSemester: effect === "extend" };
}

/** Fill in anything missing so older or hand-edited backups still load. */
export function normalize(raw: unknown): AppData {
  if (!raw || typeof raw !== "object") throw new Error("Not a Schoolmate backup");
  const r = raw as Partial<AppData>;
  const arr = <T,>(v: T[] | undefined) => (Array.isArray(v) ? v : []);
  if (!("units" in r) && !("semester" in r)) throw new Error("Not a Schoolmate backup");
  return {
    // Keep fields this version doesn't know about, so data from a newer version survives a round trip.
    ...(r as object),
    version: 1,
    isSample: !!r.isSample,
    semester: r.semester ?? null,
    units: arr(r.units).map((u) => ({ ...u, classesPerWeek: Number(u.classesPerWeek) || 1 })),
    // Older data (before one-off changes, breaks and online classes) gets sensible defaults.
    timetable: arr(r.timetable).map((t) => ({
      ...t,
      mode: t.mode ?? "physical",
      link: t.link ?? "",
      weeks: Array.isArray(t.weeks) && t.weeks.length ? t.weeks.filter((w) => Number.isInteger(w) && w > 0) : undefined,
    })),
    exceptions: arr(r.exceptions).map((x) => ({ ...x, cancelled: !!x.cancelled, note: x.note ?? "" })),
    extras: arr(r.extras).map((x) => ({ ...x, mode: x.mode ?? "physical", link: x.link ?? "", note: x.note ?? "", venue: x.venue ?? "" })),
    breaks: arr(r.breaks).map(normalizeBreak),
    absences: arr(r.absences),
    events: arr(r.events).map((e) => ({
      ...e,
      catMode: e.type === "cat" ? (e.catMode ?? "sitting") : undefined,
      venue: e.venue ?? "",
      notes: e.notes ?? "",
      time: e.time ?? "",
      priority: e.priority ?? "medium",
      status: e.status ?? "todo",
    })),
    settings: { ...DEFAULT_SETTINGS, ...(r.settings ?? {}) },
    profile: normalizeProfile(r.profile),
    grades: normalizeGrades(r.grades),
    study: normalizeStudy(r.study),
  };
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch {
    /* corrupted storage: fall through to sample data */
  }
  const fresh = sampleData();
  persist(fresh);
  return fresh;
}

function persist(data: AppData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage full or blocked (private mode) — keep working in memory */
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && e.newValue) {
      try {
        state = normalize(JSON.parse(e.newValue));
        emit();
      } catch {
        /* ignore */
      }
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot() {
  if (!state) state = load();
  return state;
}

/** During SSR / prerender and hydration we render a skeleton: no localStorage, no hydration mismatch. */
function getServerSnapshot() {
  return null;
}

export function useData(): AppData | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function getData(): AppData {
  return getSnapshot();
}

const localChangeListeners = new Set<(d: AppData) => void>();

/** Called after every change made on this device (not changes pulled from the cloud). Used by cloud sync. */
export function onLocalChange(fn: (d: AppData) => void) {
  localChangeListeners.add(fn);
  return () => localChangeListeners.delete(fn);
}

export function setData(next: AppData | ((d: AppData) => AppData), opts: { source?: "local" | "remote" } = {}) {
  const current = getSnapshot();
  state = typeof next === "function" ? next(current) : next;
  persist(state);
  emit();
  if (opts.source !== "remote") localChangeListeners.forEach((fn) => fn(state!));
}

/** Shallow-merge a change into the data. */
export function update(fn: (d: AppData) => Partial<AppData>) {
  setData((d) => ({ ...d, ...fn(d) }));
}

/** The sample semester replaces your semester, not you: settings, profile and grades stay. */
export function resetToSample() {
  const { settings, profile, grades, study } = getSnapshot();
  const sample = sampleData();
  // Your study preferences and own activities stay; the sample's plan is made for its timetable.
  setData({ ...sample, settings, profile, grades, study: { ...sample.study, prefs: study.prefs ?? sample.study.prefs, activities: study.activities } });
}

/** "Erase everything" clears the semester data. Settings, profile, grades and study preferences + own activities stay (each has its own remove button). */
export function clearAll() {
  const { settings, profile, grades, study } = getSnapshot();
  setData({ ...emptyData(settings), profile, grades, study: keepOnReset(study) });
}

/** Wipe this device's copy entirely, profile included (used when signing out of a shared device). */
export function wipeDevice() {
  setData(emptyData(getSnapshot().settings), { source: "remote" });
}

export const STORAGE_KEY = KEY;
