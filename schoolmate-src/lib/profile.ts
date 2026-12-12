import { addMonths, format } from "date-fns";
import type { Profile, TermSystem } from "./types";

export const EMPTY_PROFILE: Profile = {
  name: "",
  university: "",
  course: "",
  yearOfStudy: null,
  courseStart: "",
  courseLength: null,
  termSystem: "semesters",
};

/** Roughly how long one term is. Only used to estimate when a course ends. */
export const MONTHS_PER: Record<TermSystem, number> = { semesters: 6, trimesters: 4, years: 12 };

export const TERM_LABEL: Record<TermSystem, string> = { semesters: "Semesters", trimesters: "Trimesters", years: "Years" };

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Fill defaults for missing fields. Anything that isn't an object means "no profile". */
export function normalizeProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Profile>;
  const termSystem: TermSystem = r.termSystem === "trimesters" || r.termSystem === "years" ? r.termSystem : "semesters";
  const year = Number(r.yearOfStudy);
  const length = Number(r.courseLength);
  return {
    // Keep fields a newer version may add.
    ...(r as object),
    name: str(r.name),
    university: str(r.university),
    course: str(r.course),
    yearOfStudy: Number.isInteger(year) && year >= 1 ? year : null,
    courseStart: /^\d{4}-(0[1-9]|1[0-2])$/.test(str(r.courseStart)) ? str(r.courseStart) : "",
    courseLength: r.courseLength != null && Number.isFinite(length) && length > 0 ? length : null,
    termSystem,
  };
}

/** Round a course length to what the length box accepts: whole terms, or half years. */
export function roundLength(n: number, unit: TermSystem) {
  return unit === "years" ? Math.max(0.5, Math.round(n * 2) / 2) : Math.max(1, Math.round(n));
}

/** 8 semesters → 4 years → 12 trimesters. */
export function convertLength(n: number, from: TermSystem, to: TermSystem) {
  return roundLength((n * MONTHS_PER[from]) / MONTHS_PER[to], to);
}

/** The course's length in years (e.g. 3.5), or null if it isn't set. */
export function courseYears(p: Profile) {
  return p.courseLength ? (p.courseLength * MONTHS_PER[p.termSystem]) / 12 : null;
}

/** The month the course should end in, or null without a start and a length. */
export function courseEnd(p: Profile): Date | null {
  if (!p.courseStart || !p.courseLength) return null;
  const [y, m] = p.courseStart.split("-").map(Number);
  const months = Math.round(p.courseLength * MONTHS_PER[p.termSystem]);
  return addMonths(new Date(y, m - 1, 1), Math.max(0, months - 1));
}

export function formatMonth(d: Date) {
  return format(d, "MMM yyyy");
}

export function firstName(p: Profile | null) {
  return p?.name.trim().split(/\s+/)[0] ?? "";
}

export function initials(p: Profile | null) {
  const parts = (p?.name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** "BSc Computer Science · 2nd year · Kenyatta" style line, skipping what's empty. */
export function profileSummary(p: Profile) {
  return [p.course.trim(), p.yearOfStudy ? `${ordinal(p.yearOfStudy)} year` : "", p.university.trim()].filter(Boolean).join(" · ");
}
