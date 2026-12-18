/** Checks that a sit-in CAT or exam takes its unit's class slot (issue #7): npm run test:attendance. */
import { unitStats } from "../lib/attendance";
import { occurrencesBetween, occurrencesOn } from "../lib/schedule";
import type { Absence, AppData, CountMode, ExtraClass, SchoolEvent } from "../lib/types";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};

// 13 teaching weeks from Mon 4 Jan 2027, two units with 2 classes a week: 26 classes each → 5 skips at 80%.
const units = [
  { id: "a", code: "SCS 113", name: "Comp Org", lecturer: "", color: "#fff", classesPerWeek: 2 },
  { id: "b", code: "SCS 111", name: "Discrete", lecturer: "", color: "#fff", classesPerWeek: 2 },
];
const slot = (id: string, unitId: string, day: 0 | 1 | 2 | 3 | 4, start: string, end: string) => ({ id, unitId, day, start, end, venue: "", kind: "Lecture" as const, mode: "physical" as const, link: "" });
const timetable = [slot("a1", "a", 0, "08:00", "10:00"), slot("a2", "a", 2, "14:00", "16:00"), slot("b1", "b", 0, "08:00", "10:00"), slot("b2", "b", 3, "11:00", "13:00")];
const ev = (p: Partial<SchoolEvent>): SchoolEvent => ({ id: "e" + Math.random(), type: "cat", catMode: "sitting", title: "CAT 1", unitId: "a", date: "2027-01-18", time: "08:00", venue: "", priority: "high", status: "todo", notes: "", ...p });
const data = (events: SchoolEvent[], p: Partial<AppData> = {}, countMode: CountMode = "calendar"): AppData => ({
  version: 1, isSample: false,
  semester: { name: "S", startDate: "2027-01-04", endDate: "2027-04-02", teachingWeeks: 13 },
  units, timetable, exceptions: [], extras: [], breaks: [], absences: [], events,
  settings: { threshold: 80, countMode, theme: "dark" }, profile: null, grades: { system: null, terms: [] },
  study: { prefs: null, blocks: [], activities: [], changes: [], done: [] }, ...p,
});
const now = new Date("2027-02-01T12:00");
const stats = (d: AppData, unit = "a") => unitStats(d, units.find((u) => u.id === unit)!, now);
const statusOf = (d: AppData, date: string, slotId: string) => occurrencesOn(d, date).find((o) => o.slotId === slotId)?.status;

for (const mode of ["calendar", "weeks"] as CountMode[]) {
  console.log(`\n${mode === "calendar" ? "Exact dates" : "Classes a week × weeks"}`);
  const base = stats(data([], {}, mode));
  ok(base.total === 26 && base.maxSkips === 5, `no CATs: 26 classes, 5 skips allowed`);
  const one = data([ev({})], {}, mode);
  ok(statusOf(one, "2027-01-18", "a1") === "replaced" && stats(one).total === 25, "a CAT at 8am in SCS 113's Monday 8–10 class: that class is replaced, 25 classes");
  ok(stats(one).maxSkips === 5 && stats(data([ev({}), ev({ date: "2027-01-25" })], {}, mode)).maxSkips === 4, "25 classes still allow 5 skips; a second CAT (24 classes) brings it to 4");
  ok(statusOf(one, "2027-01-18", "b1") === "regular" && stats(one, "b").total === 26, "SCS 111's class at the same time isn't touched (another unit's CAT)");
  const moved = data([ev({ date: "2027-01-20", time: "09:00" })], { exceptions: [{ id: "x", slotId: "a1", date: "2027-01-18", cancelled: false, moveTo: { date: "2027-01-20", start: "08:00", end: "10:00" }, note: "" }] }, mode);
  ok(occurrencesOn(moved, "2027-01-20").find((o) => o.slotId === "a1")?.status === "replaced" && stats(moved).total === 25, "a class moved onto a CAT's time is replaced on its new date (counted once)");
  const extra: ExtraClass = { id: "x1", unitId: "a", date: "2027-01-22", start: "10:00", end: "12:00", venue: "", kind: "Lecture", mode: "physical", link: "", note: "" };
  ok(stats(data([], { extras: [extra] }, mode)).total === 27 && stats(data([ev({ date: "2027-01-22", time: "10:30" })], { extras: [extra] }, mode)).total === 26, "an extra class adds one (27), unless a CAT takes it over (26)");
  const cancelled = data([ev({})], { exceptions: [{ id: "c", slotId: "a1", date: "2027-01-18", cancelled: true, note: "" }] }, mode);
  ok(statusOf(cancelled, "2027-01-18", "a1") === "cancelled" && stats(cancelled).total === 25, "a cancelled class with a CAT on: still cancelled, taken off once (25)");
}

console.log("\nWhich CATs and exams take a slot");
const st = (e: Partial<SchoolEvent>) => statusOf(data([ev(e)]), e.date ?? "2027-01-18", "a1");
ok(st({ type: "exam", title: "Mid-sem" }) === "replaced", "an exam does too");
ok(st({ status: "done" }) === "replaced", "a CAT already ticked done still took the slot");
ok(st({ catMode: "takehome" }) === "regular", "a take-home CAT doesn't (you do it at home)");
ok(st({ type: "assignment" }) === "regular", "an assignment doesn't");
ok(st({ time: "" }) === "regular", "a CAT with no time doesn't (can't tell when it is)");
ok(st({ time: "09:30" }) === "replaced", "starting in the middle of the class (9:30) does");
ok(st({ time: "10:00" }) === "regular", "starting when the class ends (10:00) doesn't");
ok(st({ time: "07:30" }) === "regular", "starting before the class with no end time (7:30) doesn't");
ok(st({ time: "07:30", endTime: "08:30" }) === "replaced", "7:30–8:30 overlaps the 8–10 class, so it does");
ok(st({ time: "06:00", endTime: "08:00" }) === "regular", "6–8am, ending as the class starts, doesn't");
ok(st({ date: "2027-01-19" }) === undefined && statusOf(data([ev({ date: "2027-01-19" })]), "2027-01-18", "a1") === "regular", "a different day doesn't");

console.log("\nSkips");
const skip: Absence = { id: "s1", unitId: "a", date: "2027-01-18", slotId: "a1", occKey: "a1@2027-01-18", createdAt: 1 };
const other: Absence = { id: "s2", unitId: "a", date: "2027-01-11", slotId: "a1", occKey: "a1@2027-01-11", createdAt: 2 };
ok(stats(data([], { absences: [skip, other] })).skips === 2, "two skips logged");
ok(stats(data([ev({})], { absences: [skip, other] })).skips === 1, "a CAT then put on one of those classes: that skip stops counting (1)");
const old: Absence = { id: "s3", unitId: "a", date: "2027-01-18", slotId: "a1", createdAt: 3 };
ok(stats(data([ev({})], { absences: [old] })).skips === 0, "…also for skips from before occurrence keys (slot + date)");
const held = stats(data([ev({ date: "2027-01-25" })]));
ok(held.held === 8, `held by Mon 1 Feb noon: 9 classes (5 Mondays incl. this morning, 4 Wednesdays) minus the one the CAT took = ${held.held}`);
ok(occurrencesBetween(data([ev({})])).find((o) => o.status === "replaced")?.replacedBy?.title === "CAT 1", "the replaced class knows which CAT took it");

console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
