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

/** One grade: from which mark it starts, and (GPA systems) its points. */
export interface GradeBand {
  grade: string;
  min: number;
  points: number | null;
}

/** A degree class / honours level on the final average (a mean mark or a GPA). */
export interface ClassBand {
  label: string;
  min: number;
}

export type GradingPreset = "mean" | "gpa4" | "custom";

/** A per-semester label like "Dean's List" (GPA at least 3.5) or "Probation" (below 2.0). */
export interface TermFlag {
  label: string;
  op: "atLeast" | "below";
  value: number;
}

export interface GradingSystem {
  preset: GradingPreset;
  /** What gets averaged: marks out of 100 (mean mark) or grade points (GPA). */
  basis: "mark" | "points";
  /** Top of the GPA scale (4 or 5). 100 for marks. */
  scaleMax: number;
  /** Highest first. */
  bands: GradeBand[];
  /** Highest first. Can be empty. */
  classes: ClassBand[];
  passMark: number;
  /** The usual split for a new unit: CATs are worth this many marks… */
  catOutOf: number;
  /** …assignments and practicals this many (null = they don't count), and the exam the rest. */
  assignmentWeight: number | null;
  practicalWeight: number | null;
  /** A supplementary exam's mark is capped at the pass mark. */
  capSupp: boolean;
  /** A passed supp/retake replaces the earlier attempt in the overall average, or both attempts count. */
  retake: "replace" | "both";
  /** Labels each semester's average can earn (Dean's List, probation…). */
  termFlags: TermFlag[];
}

export type PartKind = "cats" | "assignments" | "practicals";

/** One CAT, assignment or practical: a score out of something. 0 counts (done, got nothing); null = not out yet. */
export interface ScoreMark {
  score: number | null;
  outOf: number;
}

/** CATs, assignments or practicals for one unit: worth `weight` marks of the 100, from the average of its marks. */
export interface CourseworkPart {
  weight: number;
  marks: ScoreMark[];
}

/** null = doesn't count for this unit (N/A). */
export type Coursework = Record<PartKind, CourseworkPart | null>;

/** One unit's result. Code and name are copied in so it survives the unit being deleted (new semester). */
export interface Result {
  id: string;
  /** The current semester's unit it belongs to (null for typed-in past units). */
  unitId: string | null;
  code: string;
  name: string;
  /** Credit hours / credit factor. null = counts the same as the others. */
  credits: number | null;
  /** Final mark out of 100, if typed in directly. */
  mark: number | null;
  /** Coursework, when the final mark isn't typed in: the mark is the coursework plus the exam. */
  coursework: Coursework | null;
  /** The exam mark, out of `examOf`. The exam is worth what's left after the coursework (CATs 30 → 70). */
  exam: number | null;
  /** What the exam paper is marked out of (null = the same as its worth). Scaled to its worth. */
  examOf: number | null;
  /** A grade picked instead of a mark ("" = none). Used only when there's no mark. */
  grade: string;
  /** A supplementary exam or a retake. */
  supp: boolean;
}

/** A semester's (or trimester's) results. */
export interface GradeTerm {
  id: string;
  name: string;
  /** Links the term to the semester set up in the app (its start date). Missing for typed-in past terms. */
  semesterStart?: string;
  /** The target that semester (a mean mark or GPA), for "did you hit it". null/missing = none. */
  goal?: number | null;
  results: Result[];
}

/** "First Class this semester": the average (mean mark or GPA) to reach. */
export interface Target {
  value: number;
  scope: "semester" | "overall";
}

export interface Grades {
  system: GradingSystem | null;
  /** null = no target set. */
  target?: Target | null;
  /** Credits (or units) in the whole degree, so an overall target counts the semesters still to come. */
  degreeCredits?: number | null;
  /** Oldest first. */
  terms: GradeTerm[];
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
  /** Marks and the grading system. Like the profile, they outlive a semester. */
  grades: Grades;
  /** The study planner: a weekly study timetable that fits around your classes. */
  study: Study;
}

/* ---------------- study planner */

/** "My own stuff" on the plan: Gym, Work, Church… The draft plans around them. */
export interface StudyActivity {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

/**
 * What a block is for:
 * - "unit": studying one unit, every week.
 * - "flex": the app picks the unit each week (the next CAT or exam within 2 weeks; otherwise whoever is behind).
 * - "activity": one of your own activities (not counted as study).
 */
export type StudyBlockKind = "unit" | "flex" | "activity";

/** One block of the weekly study timetable (repeats every week, like a class). */
export interface StudyBlock {
  id: string;
  day: DayIndex;
  start: string; // HH:mm
  end: string; // HH:mm
  kind: StudyBlockKind;
  unitId?: string;
  activityId?: string;
  /** What to cover, e.g. "Past papers" (optional). */
  note: string;
}

/** When you can study on one day. null in `StudyPrefs.windows` = no studying that day. */
export interface StudyWindow {
  start: string;
  end: string;
}

export type StudyTime = "any" | "morning" | "afternoon" | "evening";

/** What the draft is made from. */
export interface StudyPrefs {
  hoursPerWeek: number;
  /** How long one block is (minutes). */
  blockMins: number;
  /** Breathing room before and after classes (minutes). */
  gapMins: number;
  /** At most this many hours of study in one day. */
  maxPerDay: number;
  /** Monday first, 7 entries. */
  windows: (StudyWindow | null)[];
  when: StudyTime;
  /** Make about a quarter of the blocks Flex (they follow your CATs and exams). */
  flex: boolean;
  /** No study blocks during breaks (holidays, strikes). */
  pauseOnBreaks: boolean;
}

/** A change to one block on one date: skip it, or study another unit that day. */
export interface StudyChange {
  id: string;
  blockId: string;
  date: string; // yyyy-MM-dd
  skipped?: boolean;
  /** Study this unit instead (for that date only). */
  unitId?: string;
}

/**
 * A block ticked off, or a session logged by hand (study without a block). Unit and minutes are copied in, so stats
 * survive the plan being edited. `mins` can be less than the block (stopped early) or more.
 */
export interface StudyDone {
  /** `blockId@date` for a ticked block; `log:<id>` for a logged session. */
  key: string;
  date: string;
  unitId: string | null;
  mins: number;
  at: number;
}

export interface Study {
  /** null = no plan made yet. */
  prefs: StudyPrefs | null;
  blocks: StudyBlock[];
  activities: StudyActivity[];
  changes: StudyChange[];
  done: StudyDone[];
}
