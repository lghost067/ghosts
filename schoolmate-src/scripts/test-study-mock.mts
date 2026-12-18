/**
 * Checks the study planner against a mock student (test/fixtures/study/mock-kevin.json): every expected session,
 * Flex pick, weekly total, the streak and the drafts. npm run test:study runs it too.
 *
 * The mock is in its own format; `mockToData` turns it into the app's data. Units marked current: false are
 * past units (not in the app). Ticks without a block (studied with no block) become done entries of their own.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseISO } from "date-fns";
import { defaultPrefs, draftPlan, EMPTY_STUDY, studyBetween, studyStreak, weekSummary, type StudyOcc } from "../lib/study";
import { normalize } from "../lib/store";
import type { AppData, DayIndex, SchoolEvent, StudyBlock, StudyPrefs } from "../lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
// Options: --seed out.json writes the mock's semester (no study plan) for the browser run to start from;
// --data saved.json checks what the browser run saved instead (its blocks matched to the mock's by day and time).
const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const file = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? new URL("../test/fixtures/study/mock-kevin.json", import.meta.url).pathname;
const mock = JSON.parse(readFileSync(file, "utf8"));
const COLORS = ["#818cf8", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa"];

export function mockToData(m: any, prefsOver: Partial<StudyPrefs> = {}): AppData {
  const units = m.units.filter((u: any) => u.current !== false).map((u: any, i: number) => ({ id: u.id, code: u.code, name: u.name, lecturer: "", color: COLORS[i % 6], classesPerWeek: 1 }));
  const windows = Array.from({ length: 7 }, (_, d) => m.studySettings.windows[d] ?? null);
  const activities: { id: string; name: string; emoji: string; color: string }[] = [];
  const actId = (label: string) => {
    let a = activities.find((x) => x.name === label);
    if (!a) activities.push((a = { id: `act-${activities.length}`, name: label, emoji: "", color: "#a1a1aa" }));
    return a.id;
  };
  const blocks: StudyBlock[] = m.blocks.map((b: any) => ({
    id: b.id, day: b.day as DayIndex, start: b.start, end: b.end, kind: b.kind, note: "",
    ...(b.kind === "unit" ? { unitId: b.unitId } : {}),
    ...(b.kind === "activity" ? { activityId: actId(b.label) } : {}),
  }));
  const prefs: StudyPrefs = { ...defaultPrefs(units.length), gapMins: m.studySettings.gapMins, windows, pauseOnBreaks: m.semester.pauseOnBreaks, ...prefsOver };
  const ch = m.classChanges;
  return {
    version: 1, isSample: false,
    semester: { name: m.semester.name, startDate: m.semester.startDate, endDate: m.semester.endDate, teachingWeeks: 14 },
    units,
    timetable: m.timetable.map((c: any) => ({ id: c.id, unitId: c.unitId, day: c.day, start: c.start, end: c.end, venue: "", kind: /lab/i.test(c.label) ? "Lab" : /tutorial/i.test(c.label) ? "Tutorial" : "Lecture", mode: "physical", link: "" })),
    exceptions: ch.filter((c: any) => c.type !== "extra").map((c: any) => ({
      id: c.id, slotId: c.classId, date: c.fromDate ?? c.date, cancelled: c.type === "cancelled", note: c.note ?? "",
      ...(c.type === "moved" ? { moveTo: { date: c.date, start: c.start, end: c.end } } : {}),
    })),
    extras: ch.filter((c: any) => c.type === "extra").map((c: any) => ({ id: c.id, unitId: c.unitId, date: c.date, start: c.start, end: c.end, venue: "", kind: "Lecture", mode: "physical", link: "", note: c.note ?? "" })),
    breaks: m.semester.breaks.map((b: any, i: number) => ({ id: `br${i}`, name: b.name, start: b.startDate, end: b.endDate, effect: "moved", extendSemester: false })),
    absences: [],
    events: m.tests.map((t: any): SchoolEvent => ({
      id: t.id, type: t.type, title: t.title, unitId: t.unitId, date: t.date, time: t.time, venue: "", priority: "high", status: t.done ? "done" : "todo", notes: "",
      ...(t.type === "cat" ? { catMode: t.takeHome ? "takehome" : "sitting", ...(t.releaseDate ? { releaseDate: t.releaseDate } : {}) } : {}),
    })),
    settings: { threshold: 80, countMode: "weeks", theme: "dark" }, profile: null, grades: { system: null, terms: [] },
    study: {
      ...EMPTY_STUDY, prefs, blocks, activities,
      changes: m.overrides.map((o: any, i: number) => ({ id: `ch${i}`, blockId: o.blockId, date: o.date, ...(o.action === "skip" ? { skipped: true } : { unitId: o.unitId }) })),
      done: m.ticks.map((t: any, i: number) => ({ key: t.blockId ? `${t.blockId}@${t.date}` : `manual${i}@${t.date}`, date: t.date, unitId: t.unitId, mins: t.minutes, at: 0 })),
    },
  };
}

if (opt("--seed")) {
  const d = mockToData(mock);
  writeFileSync(opt("--seed")!, JSON.stringify({ ...d, study: EMPTY_STUDY }));
  process.exit(0);
}

/** What the browser run saved, with its block ids renamed to the mock's (same day, times and kind). */
function savedData(path: string): AppData {
  const d = normalize(JSON.parse(readFileSync(path, "utf8")));
  const rename = new Map<string, string>();
  for (const b of d.study.blocks) {
    const m = mock.blocks.find((x: any) => x.day === b.day && x.start === b.start && x.end === b.end && x.kind === b.kind);
    if (m) rename.set(b.id, m.id);
  }
  const id = (x: string) => rename.get(x) ?? x;
  return {
    ...d,
    study: {
      ...d.study,
      blocks: d.study.blocks.map((b) => ({ ...b, id: id(b.id) })),
      changes: d.study.changes.map((c) => ({ ...c, blockId: id(c.blockId) })),
      done: d.study.done.map((x) => ({ ...x, key: `${id(x.key.split("@")[0])}@${x.key.split("@")[1]}` })),
    },
  };
}

let failed = 0;
const rows: string[] = [];
const ok = (cond: boolean, what: string) => {
  rows.push(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};

const data = opt("--data") ? savedData(opt("--data")!) : mockToData(mock);
if (opt("--data")) {
  const unmatched = mock.blocks.filter((b: any) => !data.study.blocks.some((x) => x.id === b.id));
  ok(unmatched.length === 0 && data.study.blocks.length === mock.blocks.length, `all ${mock.blocks.length} blocks typed in${unmatched.length ? `, missing ${unmatched.map((b: any) => b.id)}` : ""}`);
}
const range = mock.computeRange;
const got = studyBetween(data, range.startDate, range.endDate);
const exp: any[] = mock.expected.sessions;
const find = (date: string, blockId: string) => got.find((o) => o.date === date && o.blockId === blockId);

console.log(`Sessions ${range.startDate} → ${range.endDate}`);
for (const e of exp) {
  const o = find(e.date, e.blockId);
  if (!o) {
    ok(false, `${e.date} ${e.blockId}: expected ${e.status}, the app has no session`);
    continue;
  }
  const same = o.status === e.status && o.start === e.start && o.end === e.end && (o.unitId ?? null) === (e.unitId ?? null) && !!o.swapped === !!e.swapped;
  const clashIds = (x: StudyOcc) => x.clashes.map((c) => c.slotId && !c.exceptionId ? c.slotId : (c.exceptionId ?? c.extraId)).sort().join(",");
  const want = (e.clashWith ?? e.shiftedBecauseOf ?? []).sort().join(",");
  const why = clashIds(o) === want;
  ok(same && why, `${e.date} ${e.blockId} ${e.kind}: ${o.status} ${o.start}–${o.end} ${o.unitId ?? ""}${o.swapped ? " (swapped)" : ""}${want ? ` because of ${clashIds(o)}` : ""}${same && why ? "" : `  ≠ expected ${e.status} ${e.start}–${e.end} ${e.unitId ?? ""} ${want}`}`);
}
const extra = got.filter((o) => !exp.some((e) => e.date === o.date && e.blockId === o.blockId));
ok(extra.length === 0, `no sessions beyond the expected ones${extra.length ? `: ${extra.map((o) => `${o.date} ${o.blockId}`).join(", ")}` : ""}`);
ok(!got.some((o) => o.date === "2027-01-18" || o.date === "2027-01-19"), "the reading days (break) have no sessions");
rows.forEach((r) => console.log(r));
rows.length = 0;

console.log("\nFlex picks");
for (const f of mock.expected.flexPicks) {
  const o = find(f.date, f.blockId)!;
  const reason = o?.reason?.type === "test" ? `${o.reason.event.id} (${o.reason.days} days)` : o?.reason?.type;
  const wantReason = f.why.winner ?? "catchup";
  const r = o?.reason?.type === "test" ? o.reason.event.id : "catchup";
  ok(o?.unitId === f.unitId && r === wantReason, `${f.date} ${f.blockId} → ${o?.unitId} for ${reason}${o?.unitId === f.unitId && r === wantReason ? "" : `  ≠ expected ${f.unitId} (${wantReason})`}`);
}
rows.forEach((r) => console.log(r));
rows.length = 0;

console.log("\nWeeks");
for (const [monday, w] of Object.entries<any>(mock.expected.weeklyStats)) {
  const s = weekSummary(data, parseISO(`${monday}T12:00`));
  ok(s.planned === w.plannedMins && s.done === w.doneMins, `week of ${monday}: planned ${s.planned} min, done ${s.done} min${s.planned === w.plannedMins && s.done === w.doneMins ? "" : `  ≠ expected ${w.plannedMins} / ${w.doneMins}`}`);
}
const streak = studyStreak(data, parseISO(`${mock.today}T12:00`));
ok(streak === mock.expected.streak.value, `streak on ${mock.today}: ${streak}${streak === mock.expected.streak.value ? "" : `  ≠ expected ${mock.expected.streak.value}`}`);
rows.forEach((r) => console.log(r));
rows.length = 0;

console.log("\nDrafts (around the timetable and the activity blocks)");
for (const sc of mock.draftScenarios) {
  const e = mock.expected.drafts[sc.id];
  const d = mockToData(mock, { hoursPerWeek: sc.hoursPerWeek, blockMins: sc.blockMins, maxPerDay: sc.maxPerDay, flex: sc.flexOn });
  const r = draftPlan(d, d.study.prefs!);
  const study = r.blocks.filter((b) => b.kind !== "activity");
  const perDay = [0, 1, 2, 3, 4, 5, 6].map((day) => study.filter((b) => b.day === day).length);
  const empty = perDay.flatMap((n, day) => (n ? [] : [day]));
  const flex = study.filter((b) => b.kind === "flex").length;
  const good = r.wanted === e.wanted && r.placed === e.placed && flex === e.flexCount && Math.max(...perDay) === e.mostBlocksOnOneDay && empty.join() === e.daysWithNoBlocks.join();
  ok(good, `${sc.id}: wanted ${r.wanted}, placed ${r.placed}, Flex ${flex}, per day ${perDay.join(" ")}, empty days ${empty.join(",")}${good ? "" : `  ≠ expected ${e.wanted}/${e.placed}/${e.flexCount}/${e.mostBlocksOnOneDay}/${e.daysWithNoBlocks.join(",")}`}`);
  for (const b of study) console.log(`    ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][b.day]} ${b.start}–${b.end} ${b.kind === "flex" ? "Flex" : b.unitId}`);
}
rows.forEach((r) => console.log(r));

console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
