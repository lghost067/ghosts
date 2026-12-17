export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Monday … 6 = Sunday

export type CountMode = "weeks" | "calendar";
export type ThemeMode = "dark" | "light";

export interface Semester {
  name: string;
  startDate: string; // yyyy-MM-dd
  endDate: string; // yyyy-MM-dd
  teachingWeeks: number;
}

export interface Unit {
  id: string;
  code: string;
  name: string;
  lecturer: string;
  color: string; // hex
  classesPerWeek: number;
}

export type SlotKind = "Lecture" | "Lab" | "Tutorial" | "Practical";
export type ClassMode = "physical" | "online";

/** A regular weekly class. */
export interface Slot {
  id: string;
  unitId: string;
  day: DayIndex;
  start: string; // HH:mm
  end: string; // HH:mm
  venue: string;
  kind: SlotKind;
  mode: ClassMode;
  link: string; // meeting link for online classes
  /** Teaching weeks it runs in (1 = first week of the semester). Missing/empty = every week. */
  weeks?: number[];
}

/**
 * A one-off change to a single occurrence of a regular class (identified by slot + its usual date).
 * Any field left undefined keeps the regular value.
 */
export interface ClassException {
  id: string;
  slotId: string;
  date: string; // the class's usual date, yyyy-MM-dd
  cancelled: boolean;
  moveTo?: { date: string; start: string; end: string };
  venue?: string;
  mode?: ClassMode;
  link?: string;
  note: string;
}

/** An impromptu / make-up class on one specific date. */
export interface ExtraClass {
  id: string;
  unitId: string;
  date: string;
  start: string;
  end: string;
  venue: string;
  kind: SlotKind;
  mode: ClassMode;
  link: string;
  note: string;
}

/**
 * What a break does to the semester:
 * - "moved": the uni already moved the end date to make up for it (the end date entered includes it).
 *   No classes are lost and the teaching-week count pauses.
 * - "extend": the app pushes the end date back by the break's length. No classes lost, the week count pauses.
 * - "lost": the classes are never made up. Each unit's total goes down; the week count keeps going.
 */
export type BreakEffect = "moved" | "extend" | "lost";

/** Christmas break, strikes… No regular classes happen between start and end (inclusive). */
export interface Break {
  id: string;
  name: string;
  start: string; // yyyy-MM-dd
  end: string; // yyyy-MM-dd
  effect: BreakEffect;
  /** Kept in step with `effect` (true only for "extend") for older app versions, which only know this flag. */
  extendSemester: boolean;
}

export interface Absence {
  id: string;
  unitId: string;
  date: string; // yyyy-MM-dd (the day the class actually happened)
  slotId?: string;
  /** Which class occurrence was skipped (see Occurrence.key). Older skips use slotId + date instead. */
  occKey?: string;
  createdAt: number;
}

export type EventType = "assignment" | "cat" | "exam";
export type Priority = "low" | "medium" | "high";
export type EventStatus = "todo" | "in_progress" | "done";

export type CatMode = "sitting" | "takehome";

export interface SchoolEvent {
  id: string;
  type: EventType;
  /** CATs only: sat in a venue, or done at home and handed in by the due date. */
  catMode?: CatMode;
  /** Take-home CATs: when it's handed out (optional). `date` is the due date. */
  releaseDate?: string;
  title: string;
  unitId: string | null;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm or ""
  /** Sit-in exams/CATs: when it ends (HH:mm). Missing or "" = not set. */
  endTime?: string;
  venue: string;
  priority: Priority;
  status: EventStatus;
  notes: string;
}

export interface Settings {
  threshold: number; // e.g. 80 (percent attendance required)
  countMode: CountMode;
  theme: ThemeMode;
}

export type TermSystem = "semesters" | "trimesters" | "years";

/** Optional "about you" details. Everything in it is optional, and no account is needed. */
export interface Profile {
  name: string;
  university: string;
  course: string;
  /** 1 = first year. null = not set. */
  yearOfStudy: number | null;
  /** When the course started: yyyy-MM ("" = not set). */
  courseStart: string;
  /** How long the course is, counted in `termSystem` units (years can be x.5). null = not set. */
  courseLength: number | null;
  /** What the uni counts in: public unis mostly use semesters, many private ones trimesters. */
  termSystem: TermSystem;
}

export interface AppData {
  version: 1;
  isSample: boolean;
  semester: Semester | null;
  units: Unit[];
  timetable: Slot[];
  exceptions: ClassException[];
  extras: ExtraClass[];
  breaks: Break[];
  absences: Absence[];
  events: SchoolEvent[];
  settings: Settings;
  /** null = no profile (the default: profiles are optional). */
  profile: Profile | null;
}
