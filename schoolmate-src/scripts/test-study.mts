/** Checks the study planner engine: npm run test:study. */
import { blockMins, defaultPrefs, draftPlan, EMPTY_STUDY, isStudy, keepOnReset, logsBetween, normalizeStudy, studyBetween, studyOn, studyStreak, templateClashes, weekSummary } from "../lib/study";
import type { AppData, DayIndex, SchoolEvent, Slot, StudyBlock, StudyPrefs, Unit } from "../lib/types";
import { minutesOf } from "../lib/utils";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};

const unit = (id: string): Unit => ({ id, code: id.toUpperCase(), name: id, lecturer: "", color: "#fff", classesPerWeek: 1 });
const U = ["a", "b", "c", "d", "e"].map(unit);
let n = 0;
const slot = (unitId: string, day: DayIndex, start: string, end: string): Slot => ({
  id: `s${n++}`, unitId, day, start, end, venue: "", kind: "Lecture", mode: "physical", link: "",
});
const timetable = [
  slot("a", 0, "08:00", "10:00"), slot("b", 0, "11:00", "13:00"),
  slot("c", 1, "08:00", "10:00"), slot("d", 1, "14:00", "16:00"),
  slot("a", 2, "10:00", "12:00"), slot("e", 2, "14:00", "17:00"),
  slot("b", 3, "09:00", "11:00"), slot("c", 3, "14:00", "16:00"),
  slot("d", 4, "08:00", "10:00"), slot("e", 4, "11:00", "13:00"),
];
// Semester: Mon 4 Jan 2027 → Fri 30 Apr 2027.
const base = (p: Partial<AppData> = {}): AppData => ({
  version: 1, isSample: false,
  semester: { name: "S", startDate: "2027-01-04", endDate: "2027-04-30", teachingWeeks: 14 },
  units: U, timetable, exceptions: [], extras: [], breaks: [], absences: [], events: [],
  settings: { threshold: 80, countMode: "weeks", theme: "dark" }, profile: null,
  grades: { system: null, terms: [] }, study: EMPTY_STUDY, ...p,
});
let ids = 0;
const mk = () => `b${ids++}`;
const iv = (x: { start: string; end: string }): [number, number] => [minutesOf(x.start), minutesOf(x.end)];
const over = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
const withPlan = (d: AppData, prefs: StudyPrefs = defaultPrefs(5)): AppData => ({ ...d, study: { ...d.study, prefs, blocks: draftPlan(d, prefs, mk).blocks } });
const ev = (type: SchoolEvent["type"], unitId: string, date: string, p: Partial<SchoolEvent> = {}): SchoolEvent => ({
  id: `e-${unitId}-${date}`, type, title: `${type} ${unitId}`, unitId, date, time: "09:00", venue: "", priority: "high", status: "todo", notes: "",
  ...(type === "cat" ? { catMode: "sitting" as const } : {}), ...p,
});

console.log("Draft");
const prefs = defaultPrefs(5);
ok(prefs.hoursPerWeek === 10 && prefs.blockMins === 60 && prefs.windows[6] === null, "defaults: 5 units → 10h a week, 1h blocks, Sundays off");
let d = withPlan(base(), prefs);
const study = d.study.blocks.filter((b) => b.kind !== "activity");
ok(study.length === 10, `10h of 1h blocks → 10 blocks (got ${study.length})`);
ok(study.every((b) => blockMins(b) === 60), "every block is 1h");
ok(study.every((b) => timetable.filter((s) => s.day === b.day).every((s) => !over(iv(b), [minutesOf(s.start) - 30, minutesOf(s.end) + 30]))), "no block within 30 min of a class");
ok(study.every((b) => !study.some((x) => x !== b && x.day === b.day && over(iv(x), iv(b)))), "blocks don't overlap each other");
ok(study.every((b) => b.day !== 6 && prefs.windows[b.day] && b.start >= prefs.windows[b.day]!.start && b.end <= prefs.windows[b.day]!.end), "inside the study hours of each day, none on Sunday");
const perDay = [0, 1, 2, 3, 4, 5].map((day) => study.filter((b) => b.day === day).length);
ok(Math.max(...perDay) - Math.min(...perDay) <= 1 && Math.max(...perDay) <= 3, `spread over Mon–Sat (${perDay.join(" ")}), at most 3h a day`);
const flex = study.filter((b) => b.kind === "flex");
ok(flex.length === 3, `a quarter are Flex: 3 of 10 (got ${flex.length})`);
const fixed = U.map((u) => study.filter((b) => b.kind === "unit" && b.unitId === u.id).length);
ok(fixed.every((c) => c >= 1) && Math.max(...fixed) - Math.min(...fixed) <= 1, `every unit gets its share of the fixed blocks (${fixed.join(" ")})`);
ok(new Set(study.filter((b) => b.kind === "unit").map((b) => `${b.day}:${b.unitId}`)).size === study.filter((b) => b.kind === "unit").length, "no unit twice on one day");

const evening = withPlan(base(), { ...prefs, when: "evening" }).study.blocks;
ok(evening.filter((b) => b.start >= "17:00").length >= 5, `"evening" puts most blocks after 5pm (${evening.filter((b) => b.start >= "17:00").length} of ${evening.length})`);

const gym: StudyBlock = { id: "gym", day: 1, start: "17:00", end: "19:00", kind: "activity", activityId: "g", note: "" };
d = withPlan(base({ study: { ...EMPTY_STUDY, activities: [{ id: "g", name: "Gym", emoji: "🏋️", color: "#999" }], blocks: [gym] } }), { ...prefs, when: "evening" });
ok(d.study.blocks.includes(gym), "redoing the draft keeps your own activity blocks");
ok(d.study.blocks.filter((b) => b.day === 1 && b !== gym).every((b) => !over(iv(b), [17 * 60 - 15, 19 * 60 + 15])), "…and plans around them");

const tight = draftPlan(base(), { ...prefs, hoursPerWeek: 40, maxPerDay: 2 }, mk);
ok(tight.wanted === 40 && tight.placed === 12, `40h wanted but 2h a day max over 6 days: ${tight.placed} placed of ${tight.wanted}`);
ok(draftPlan(base({ units: [] }), prefs, mk).blocks.length === 0, "no units: nothing to plan");
const one = draftPlan(base({ units: [U[0]] }), { ...prefs, hoursPerWeek: 4 }, mk).blocks;
ok(one.every((b) => b.kind === "unit"), "one unit: no Flex blocks (nothing to pick between)");

console.log("\nOn real dates");
d = withPlan(base(), prefs);
const week1 = studyBetween(d, "2027-01-04", "2027-01-10");
ok(week1.length === 10 && week1.every((o) => o.status === "planned"), "week 1: all 10 sessions planned");
ok(studyBetween(d, "2027-01-01", "2027-01-03").length === 0 && studyBetween(d, "2027-05-03", "2027-05-09").length === 0, "nothing before the semester starts or after it ends");

// A class moved onto a study block pushes it to the nearest free time; a block put on a regular class is a clash.
const mon = week1.find((o) => o.date === "2027-01-04")!;
d = { ...d, extras: [{ id: "x1", unitId: "c", date: "2027-01-04", start: mon.start, end: mon.end, venue: "", kind: "Lecture", mode: "physical", link: "", note: "" }] };
let o = studyOn(d, "2027-01-04").find((x) => x.blockId === mon.blockId)!;
ok(o.status === "shifted" && o.start !== mon.start && o.clashes.length === 1, `an extra class on a block: shifted ${mon.start} → ${o.start}`);
ok(!studyOn(d, "2027-01-04").some((x) => x !== o && over(iv(x), iv(o))) && !over(iv(o), [minutesOf(mon.start) - 30, minutesOf(mon.end) + 30]), "…to free time, clear of the class and the other blocks");
ok(studyOn(d, "2027-01-11").find((x) => x.blockId === mon.blockId)!.status === "planned", "…the next week it's back at its usual time");
const onClass: StudyBlock = { id: "bad", day: 0, start: "08:30", end: "09:30", kind: "unit", unitId: "a", note: "" };
const d2 = { ...d, study: { ...d.study, blocks: [...d.study.blocks, onClass] } };
ok(studyOn(d2, "2027-01-11").find((x) => x.blockId === "bad")!.status === "clash", "a block put on a regular class: clash (not moved)");
ok(templateClashes(d2, onClass).classes.length === 1, "…and the weekly plan shows the clash");

// Breaks pause the plan (if you want).
const brk = { id: "br", name: "Strike", start: "2027-01-18", end: "2027-01-24", effect: "moved" as const, extendSemester: false };
ok(studyBetween({ ...d, breaks: [brk] }, "2027-01-18", "2027-01-24").length === 0, "a break pauses the plan");
ok(studyBetween({ ...d, breaks: [brk], study: { ...d.study, prefs: { ...prefs, pauseOnBreaks: false } } }, "2027-01-18", "2027-01-24").length === 10, "…unless you turn that off");

console.log("\nFlex blocks");
d = withPlan(base(), prefs);
const flexOf = (data: AppData, from: string, to: string) => studyBetween(data, from, to).filter((x) => x.kind === "flex");
let f = flexOf(d, "2027-01-04", "2027-01-10");
ok(f.every((x) => x.reason?.type === "catchup"), "no CATs or exams: Flex goes to catching up");
const mins = new Map<string, number>();
for (const x of studyBetween(d, "2027-01-04", "2027-01-10").filter(isStudy)) mins.set(x.unitId!, (mins.get(x.unitId!) ?? 0) + blockMins(x));
ok(Math.max(...mins.values()) - Math.min(...mins.values()) <= 60, `…evening out the week (${[...mins.values()].map((m) => m / 60).join(" ")} h)`);

d = withPlan(base({ events: [ev("cat", "c", "2027-01-15")] }), prefs);
f = flexOf(d, "2027-01-04", "2027-01-17");
ok(f.filter((x) => x.date < "2027-01-15").every((x) => x.unitId === "c" && x.reason?.type === "test"), "a CAT on Fri 15 Jan: every Flex block before it goes to that unit");
ok(f.filter((x) => x.date >= "2027-01-15" && x.reason?.type === "test").length === 0, "…and the boost stops after the CAT");
ok(flexOf(withPlan(base({ events: [ev("cat", "c", "2027-02-26")] }), prefs), "2027-01-04", "2027-01-10").every((x) => x.reason?.type === "catchup"), "a CAT more than 2 weeks away doesn't pull yet");
ok(flexOf(withPlan(base({ events: [ev("cat", "c", "2027-01-15", { status: "done" })] }), prefs), "2027-01-04", "2027-01-10").every((x) => x.reason?.type === "catchup"), "a CAT marked done doesn't pull");
ok(flexOf(withPlan(base({ events: [ev("cat", "c", "2027-01-15", { catMode: "takehome", releaseDate: "2027-01-13" })] }), prefs), "2027-01-04", "2027-01-10").every((x) => x.reason?.type === "catchup"), "a take-home CAT doesn't pull before it's handed out");

d = withPlan(base({ events: [ev("cat", "a", "2027-01-12"), ev("exam", "b", "2027-01-12")] }), { ...prefs, hoursPerWeek: 16 });
f = flexOf(d, "2027-01-04", "2027-01-10");
const toA = f.filter((x) => x.unitId === "a").length;
const toB = f.filter((x) => x.unitId === "b").length;
ok(toA + toB === f.length && toB >= toA && toA >= 1, `a CAT and an exam on the same day: shared, the exam gets more (exam ${toB}, CAT ${toA})`);
const r = f.find((x) => x.reason?.type === "test")!.reason;
ok(r?.type === "test" && r.days > 0, "the reason says which test and how many days");

console.log("\nOne-off changes and ticks");
d = withPlan(base(), prefs);
const s0 = studyOn(d, "2027-01-05")[0];
d = { ...d, study: { ...d.study, changes: [{ id: "c1", blockId: s0.blockId, date: "2027-01-05", skipped: true }] } };
o = studyOn(d, "2027-01-05").find((x) => x.blockId === s0.blockId)!;
ok(o.status === "skipped" && !isStudy(o), "skipping one session: skipped, not counted");
ok(studyOn(d, "2027-01-12").find((x) => x.blockId === s0.blockId)!.status === "planned", "…the next week it's on again");
d = { ...d, study: { ...d.study, changes: [{ id: "c1", blockId: s0.blockId, date: "2027-01-05", unitId: "e" }] } };
o = studyOn(d, "2027-01-05").find((x) => x.blockId === s0.blockId)!;
ok(o.unitId === "e" && o.swapped, "swapping the unit for one date");

d = withPlan(base(), prefs);
const wk = studyBetween(d, "2027-01-04", "2027-01-10").filter(isStudy);
d = { ...d, study: { ...d.study, done: wk.slice(0, 3).map((x) => ({ key: x.key, date: x.date, unitId: x.unitId, mins: 60, at: 0 })) } };
const sum = weekSummary(d, new Date(2027, 0, 8, 12));
ok(sum.planned === 600 && sum.done === 180, `week summary: 10h planned, 3h done (${sum.planned / 60}h, ${sum.done / 60}h)`);
ok(sum.byUnit.reduce((n, u) => n + u.planned, 0) === 600 && sum.byUnit.reduce((n, u) => n + u.done, 0) === 180, "…per unit adds up");
ok(studyOn(d, wk[0].date).find((x) => x.key === wk[0].key)!.done, "a ticked session shows as done");

// Streak: days with a tick in a row; days with nothing planned don't break it; today isn't over yet.
const days = [...new Set(wk.map((x) => x.date))];
const tickDays = (list: string[]) => ({ ...d, study: { ...d.study, done: list.map((date, i) => ({ key: `k${i}`, date, unitId: "a", mins: 60, at: 0 })) } });
ok(studyStreak(tickDays(days.slice(0, 3)), new Date(`${days[3]}T12:00`)) === 3, `ticks on ${days.slice(0, 3).join(", ")}: a 3-day streak, today not done yet`);
ok(studyStreak(tickDays([days[0], days[2]]), new Date(`${days[3]}T12:00`)) === 1, "a planned day with nothing done breaks it");
ok(studyStreak(tickDays(days.slice(0, 6)), new Date("2027-01-11T08:00")) === 6, "Sunday (nothing planned) doesn't break it");

console.log("\nMinutes studied and logged sessions");
const base1 = withPlan(base(), prefs);
const w1 = studyBetween(base1, "2027-01-04", "2027-01-10").filter(isStudy);
const part = { ...base1, study: { ...base1.study, done: [{ key: w1[0].key, date: w1[0].date, unitId: w1[0].unitId, mins: 40, at: 0 }] } };
ok(studyOn(part, w1[0].date).find((x) => x.key === w1[0].key)!.doneMins === 40, "a tick can hold less than the block (40 of 60 min)");
ok(weekSummary(part, new Date(2027, 0, 8, 12)).done === 40, "…and the week counts the 40");
const logged = { ...base1, study: { ...base1.study, done: [
  { key: "log:a", date: "2027-01-09", unitId: "c", mins: 90, at: 1 },
  { key: "log:b", date: "2027-01-24", unitId: null, mins: 30, at: 2 },
] } };
const s2 = weekSummary(logged, new Date(2027, 0, 8, 12));
ok(s2.done === 90 && s2.byUnit.find((u) => u.unitId === "c")!.done === 90 && s2.planned === 600, "a logged session (90 min, Sat) counts as done for its unit, not as planned");
ok(logsBetween(logged, "2027-01-04", "2027-01-10").length === 1 && studyOn(logged, "2027-01-09").every((o) => !o.done), "logged sessions are listed by date and don't tick any block");
ok(weekSummary(logged, new Date(2027, 0, 20, 12)).done === 30, "a logged session with no particular unit still counts in the week");
ok(studyStreak(tickDays([days[0], days[1]]), new Date(`${days[2]}T12:00`)) === 2 && studyStreak({ ...d, study: { ...d.study, done: [{ key: "log:x", date: "2027-01-10", unitId: null, mins: 30, at: 0 }] } }, new Date("2027-01-10T20:00")) === 1, "a logged session counts for the streak (even on a day with nothing planned)");

console.log("\nLoading and resets");
const junk = normalizeStudy({ prefs: { hoursPerWeek: "x", windows: [1, 2] }, blocks: [{ id: "1", day: 9, start: "10:00", end: "11:00" }, { id: "2", day: 1, start: "10:00", end: "11:00" }, null], done: "no" });
ok(junk.prefs?.hoursPerWeek === 10 && junk.prefs.windows.length === 7 && junk.blocks.length === 1 && junk.blocks[0].kind === "unit" && junk.done.length === 0, "odd saved data is cleaned up");
ok(normalizeStudy(undefined) === EMPTY_STUDY, "data from before the planner: an empty planner");
const kept = keepOnReset({ ...d.study, activities: [{ id: "g", name: "Gym", emoji: "", color: "" }], blocks: [...d.study.blocks, gym] });
ok(kept.blocks.length === 1 && kept.blocks[0] === gym && kept.prefs === d.study.prefs && kept.done.length === 0, "erase everything keeps preferences, your activities and their blocks");

console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
