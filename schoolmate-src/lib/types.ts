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

export interface Slot {
  id: string;
  unitId: string;
  day: DayIndex;
  start: string; // HH:mm
  end: string; // HH:mm
  venue: string;
  kind: SlotKind;
}

export interface Absence {
  id: string;
  unitId: string;
  date: string; // yyyy-MM-dd
  slotId?: string;
  createdAt: number;
}

export type EventType = "assignment" | "cat" | "exam";
export type Priority = "low" | "medium" | "high";
export type EventStatus = "todo" | "in_progress" | "done";

export interface SchoolEvent {
  id: string;
  type: EventType;
  title: string;
  unitId: string | null;
  date: string; // yyyy-MM-dd
  time: string; // HH:mm or ""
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

export interface AppData {
  version: 1;
  isSample: boolean;
  semester: Semester | null;
  units: Unit[];
  timetable: Slot[];
  absences: Absence[];
  events: SchoolEvent[];
  settings: Settings;
}
