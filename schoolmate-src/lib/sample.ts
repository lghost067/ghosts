import { addDays, addWeeks } from "date-fns";
import type { AppData, Break, ClassException, DayIndex, ExtraClass, SchoolEvent, Settings, Slot, SlotKind, Unit } from "./types";
import { toISODate, uid, weekStart } from "./utils";
import { EMPTY_GRADES } from "./grades";
import { blockMins, defaultPrefs, draftPlan, EMPTY_STUDY, isStudy, studyBetween } from "./study";

export const DEFAULT_SETTINGS: Settings = { threshold: 80, countMode: "weeks", theme: "dark" };

export function emptyData(settings: Settings = DEFAULT_SETTINGS): AppData {
  return {
    version: 1,
    isSample: false,
    semester: null,
    units: [],
    timetable: [],
    exceptions: [],
    extras: [],
    breaks: [],
    absences: [],
    events: [],
    settings,
    profile: null,
    grades: EMPTY_GRADES,
    study: EMPTY_STUDY,
  };
}

/**
 * Realistic demo semester built around "today", so the dashboard always looks alive:
 * a 14-week semester that started 8 weeks ago, with units in green / amber / red skip states.
 */
export function sampleData(now = new Date()): AppData {
  const start = addWeeks(weekStart(now), -8);
  const end = addDays(addWeeks(start, 14), -3); // Friday of week 14

  const mk = (code: string, name: string, lecturer: string, color: string, classesPerWeek: number): Unit => ({
    id: uid(),
    code,
    name,
    lecturer,
    color,
    classesPerWeek,
  });

  const os = mk("CSC 3101", "Operating Systems", "Dr. Wanjiru Kamau", "#818cf8", 2);
  const db = mk("CSC 3102", "Database Systems", "Mr. Otieno Ouma", "#38bdf8", 2);
  const net = mk("CSC 3104", "Computer Networks", "Dr. Achieng Odhiambo", "#fb923c", 2);
  const se = mk("CSC 3106", "Software Engineering", "Prof. Mwangi Njoroge", "#34d399", 1);
  const num = mk("MAT 3103", "Numerical Methods", "Ms. Faith Chebet", "#fb7185", 1);
  const ai = mk("CSC 3108", "Artificial Intelligence", "Dr. Kiprono Langat", "#a78bfa", 2);
  const units = [os, db, net, se, num, ai];

  const slot = (u: Unit, day: DayIndex, s: string, e: string, venue: string, kind: SlotKind = "Lecture"): Slot => ({
    id: uid(),
    unitId: u.id,
    day,
    start: s,
    end: e,
    venue,
    kind,
    mode: venue ? "physical" : "online", // no venue = online class (no made-up meeting links)
    link: "",
  });

  const timetable: Slot[] = [
    slot(os, 0, "08:00", "10:00", "LH 2"),
    slot(db, 0, "11:00", "13:00", "Science Complex 104"),
    slot(net, 1, "08:00", "10:00", "LT 1"),
    slot(ai, 1, "14:00", "16:00", "Hall B"),
    slot(os, 2, "10:00", "12:00", "Computer Lab 3", "Lab"),
    slot(se, 2, "14:00", "17:00", "LH 5"),
    slot(db, 3, "09:00", "11:00", "Computer Lab 1", "Lab"),
    slot(num, 3, "14:00", "16:00", "Maths Room 12"),
    slot(net, 4, "08:00", "10:00", "Networking Lab", "Practical"),
    slot(ai, 4, "11:00", "13:00", "", "Tutorial"),
  ];

  // One-off changes next week, an extra make-up class, and a holiday break that pushes the semester back.
  const nextWeek = addWeeks(weekStart(now), 1);
  const iso = (weekStartDate: Date, day: number) => toISODate(addDays(weekStartDate, day));
  const exceptions: ClassException[] = [
    { id: uid(), slotId: timetable[1].id, date: iso(nextWeek, 0), cancelled: true, note: "Lecturer at a conference" },
    {
      id: uid(),
      slotId: timetable[2].id,
      date: iso(nextWeek, 1),
      cancelled: false,
      moveTo: { date: iso(nextWeek, 2), start: "08:00", end: "10:00" },
      note: "Moved because of graduation rehearsals",
    },
    { id: uid(), slotId: timetable[7].id, date: iso(nextWeek, 3), cancelled: false, mode: "online", note: "" },
  ];
  const extras: ExtraClass[] = [
    {
      id: uid(),
      unitId: se.id,
      date: iso(nextWeek, 3),
      start: "11:00",
      end: "13:00",
      venue: "LH 5",
      kind: "Lecture",
      mode: "physical",
      link: "",
      note: "Make-up lecture",
    },
  ];
  const breaks: Break[] = [
    { id: uid(), name: "Holiday break", start: iso(addWeeks(nextWeek, 1), 0), end: iso(addWeeks(nextWeek, 2), 6), effect: "extend", extendSemester: true },
  ];

  // Spread past skips over earlier weeks: OS safe, Networks amber, Numerical in the danger zone.
  const past = (weeksAgo: number, day: number) => toISODate(addDays(addWeeks(weekStart(now), -weeksAgo), day));
  const absences = [
    { unit: os, date: past(6, 0) },
    { unit: net, date: past(7, 1) },
    { unit: net, date: past(5, 4) },
    { unit: net, date: past(3, 1) },
    { unit: net, date: past(1, 4) },
    { unit: num, date: past(4, 3) },
    { unit: num, date: past(2, 3) },
    { unit: db, date: past(5, 0) },
    { unit: db, date: past(2, 3) },
    { unit: se, date: past(3, 2) },
  ].map((a, i) => ({ id: uid(), unitId: a.unit.id, date: a.date, createdAt: Date.now() - (100 - i) * 1000 }));

  const ev = (
    type: SchoolEvent["type"],
    title: string,
    u: Unit,
    inDays: number,
    time: string,
    extra: Partial<SchoolEvent> = {},
  ): SchoolEvent => {
    let date = addDays(now, inDays);
    // Sit-in CATs and exams don't happen on weekends: nudge them to Monday.
    if (type !== "assignment" && extra.catMode !== "takehome" && (date.getDay() === 0 || date.getDay() === 6)) date = addDays(date, date.getDay() === 6 ? 2 : 1);
    return {
      id: uid(),
      type,
      title,
      unitId: u.id,
      date: toISODate(date),
      time,
      venue: "",
      priority: "medium",
      status: "todo",
      notes: "",
      ...(type === "cat" ? { catMode: "sitting" as const } : {}),
      ...extra,
    };
  };

  const events: SchoolEvent[] = [
    ev("assignment", "Process scheduler simulation (C)", os, 2, "23:59", { priority: "high", status: "in_progress" }),
    ev("cat", "CAT 2 — Subnetting & routing", net, 4, "08:00", { venue: "LT 1", priority: "high" }),
    ev("assignment", "ER diagram + normalisation report", db, 6, "17:00"),
    ev("assignment", "Requirements spec (group)", se, -1, "23:59", { priority: "high" }),
    ev("assignment", "Lab 4: Newton–Raphson in Python", num, -3, "12:00", { status: "done" }),
    ev("cat", "CAT 2 — Search & heuristics (take-home)", ai, 9, "23:59", { catMode: "takehome", releaseDate: toISODate(addDays(now, 2)) }),
    ev("cat", "CAT 1 — Memory management", os, -12, "10:00", { status: "done" }),
    ev("assignment", "Mini-project: A* path planner", ai, 13, "23:59", { priority: "low" }),
    ev("exam", "Operating Systems Final", os, 45, "09:00", { venue: "Main Exam Hall", priority: "high" }),
    ev("exam", "Computer Networks Final", net, 47, "14:00", { venue: "Main Exam Hall", priority: "high" }),
    ev("exam", "Numerical Methods Final", num, 50, "09:00", { venue: "Maths Room 12" }),
    ev("exam", "Database Systems Final", db, 52, "09:00", { venue: "Main Exam Hall" }),
  ];

  const data: AppData = {
    version: 1,
    isSample: true,
    semester: {
      name: "Year 3 · Semester 1",
      startDate: toISODate(start),
      endDate: toISODate(end),
      teachingWeeks: 14,
    },
    units,
    timetable,
    exceptions,
    extras,
    breaks,
    absences,
    events,
    settings: DEFAULT_SETTINGS,
    profile: null,
    grades: EMPTY_GRADES,
    study: EMPTY_STUDY,
  };

  // A drafted study plan, with a gym slot planned around and a few sessions ticked off this week.
  const gym = { id: uid(), name: "Gym", emoji: "🏋️", color: "#a1a1aa" };
  data.study = { ...EMPTY_STUDY, activities: [gym], blocks: [{ id: uid(), day: 1, start: "17:30", end: "19:00", kind: "activity", activityId: gym.id, note: "" }] };
  const prefs = defaultPrefs(units.length);
  data.study = { ...data.study, prefs, blocks: draftPlan(data, prefs).blocks };
  const yesterday = toISODate(addDays(now, -1));
  // (On a copy: the planner caches by data object, and this one still changes.)
  data.study.done = studyBetween({ ...data }, toISODate(addDays(now, -6)), yesterday)
    .filter(isStudy)
    .filter((o, i) => i % 4 !== 2) // a few missed, like real life
    .map((o) => ({ key: o.key, date: o.date, unitId: o.unitId, mins: blockMins(o), at: Date.now() }));
  return data;
}

export const SAMPLE_TIMETABLE_TEXT = `MONDAY
8:00 - 10:00    CSC 3101 Operating Systems      LH 2
11:00 - 13:00   CSC 3102 Database Systems       Science Complex 104

TUESDAY
8:00am-10:00am  CSC 3104 Computer Networks      LT 1
2:00pm-4:00pm   CSC 3108 Artificial Intelligence  Hall B

Wednesday | 10:00-12:00 | CSC 3101 Lab | Computer Lab 3
Wednesday | 14:00-17:00 | CSC 3106 Software Engineering | LH 5

Thu, 0900-1100, CSC 3102 Practical, Computer Lab 1
Thu, 2-4pm, MAT 3103 Numerical Methods, Maths Room 12

Friday  08:00-10:00  CSC 3104 Networking Practical  Networking Lab
Friday  11:00-13:00  CSC 3108 Tutorial  LH 2`;
