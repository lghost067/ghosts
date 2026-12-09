import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from "date-fns";
import type { DayIndex, EventType } from "./types";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** Works on plain http (e.g. phone on LAN) where crypto.randomUUID is unavailable. */
export function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    try {
      return crypto.randomUUID();
    } catch {
      /* insecure context */
    }
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const DAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export const UNIT_COLORS = [
  "#818cf8", // indigo
  "#38bdf8", // sky
  "#34d399", // emerald
  "#fbbf24", // amber
  "#fb7185", // rose
  "#a78bfa", // violet
  "#fb923c", // orange
  "#2dd4bf", // teal
  "#f472b6", // pink
  "#a3e635", // lime
];

export const EVENT_LABEL: Record<EventType, string> = {
  assignment: "Assignment",
  cat: "CAT",
  exam: "Exam",
};

/** JS getDay() (Sun=0) → our Monday-first index. */
export function dayIndexOf(date: Date): DayIndex {
  return ((date.getDay() + 6) % 7) as DayIndex;
}

export function toISODate(date: Date) {
  return format(date, "yyyy-MM-dd");
}

export function fromISODate(iso: string) {
  return parseISO(iso);
}

export function weekStart(date: Date) {
  return startOfWeek(date, { weekStartsOn: 1 });
}

export function dateOfDayInWeek(weekStartDate: Date, day: DayIndex) {
  return addDays(weekStartDate, day);
}

export function minutesOf(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function fmtTime(hhmm: string) {
  if (!hhmm) return "";
  const mins = minutesOf(hhmm);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

export function fmtRange(start: string, end: string) {
  return `${fmtTime(start)} – ${fmtTime(end)}`;
}

export function daysUntil(iso: string, now: Date) {
  return differenceInCalendarDays(parseISO(iso), now);
}

/** Hex colour with alpha, for tinted backgrounds of unit colours. */
export function tint(hex: string, alpha: number) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function plural(n: number, word: string, pluralWord = word + "s") {
  return `${n} ${Math.abs(n) === 1 ? word : pluralWord}`;
}
