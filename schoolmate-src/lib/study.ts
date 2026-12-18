/**
 * The study planner: a weekly study timetable that fits around your classes.
 *
 * - `draftPlan` makes a first plan from your preferences: blocks in the free time around the regular
 *   timetable (with breathing room after classes), spread over the week, each unit getting its share.
 *   About a quarter of the blocks are "Flex": the app picks their unit every week.
 * - `studyBetween` turns the weekly plan into real study sessions on dates, like `occurrencesBetween`
 *   does for classes: a moved or extra class that lands on a block pushes it to the nearest free time
 *   that day ("shifted"), Flex blocks go to the unit with the next CAT or exam (within 2 weeks; the
 *   closer, the more), otherwise to whoever has the least study that week, and breaks pause the plan.
 * - `weekSummary` and `studyStreak` are the stats: hours planned vs done, per unit, and the 🔥 streak.
 *
 * No DOM here, so the test script runs it in Node.
 */
import { addDays, differenceInCalendarDays, parseISO } from "date-fns";
import { breakOn, effectiveEndDate, happens, occurrencesBetween, type Occurrence } from "./schedule";
import type { AppData, DayIndex, SchoolEvent, Study, StudyActivity, StudyBlock, StudyChange, StudyDone, StudyPrefs, StudyTime, StudyWindow } from "./types";
import { minutesOf, toISODate, uid, weekStart } from "./utils";

export const EMPTY_STUDY: Study = { prefs: null, blocks: [], activities: [], changes: [], done: [] };

/** How many days ahead a CAT or exam starts pulling Flex blocks. */
export const BOOST_DAYS = 14;

export const DEFAULT_WINDOWS: (StudyWindow | null)[] = [
  { start: "08:00", end: "21:00" },
  { start: "08:00", end: "21:00" },
  { start: "08:00", end: "21:00" },
  { start: "08:00", end: "21:00" },
  { start: "08:00", end: "21:00" },
  { start: "09:00", end: "17:00" },
  null,
];

export function defaultPrefs(unitCount = 5): StudyPrefs {
  return {
    hoursPerWeek: Math.min(20, Math.max(4, unitCount * 2)),
    blockMins: 60,
    gapMins: 30,
    maxPerDay: 3,
    windows: DEFAULT_WINDOWS.map((w) => (w ? { ...w } : null)),
    when: "any",
    flex: true,
    pauseOnBreaks: true,
  };
}

export const hhmm = (mins: number) => {
  const m = Math.max(0, Math.min(24 * 60, Math.round(mins)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export const blockMins = (b: { start: string; end: string }) => Math.max(0, minutesOf(b.end) - minutesOf(b.start));

/* ------------------------------------------------------------------ loading old / odd data */

const isTime = (v: unknown): v is string => typeof v === "string" && /^\d{2}:\d{2}$/.test(v);
const numOr = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

function normalizePrefs(raw: unknown): StudyPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<StudyPrefs>;
  const d = defaultPrefs();
  const windows = Array.isArray(r.windows) && r.windows.length === 7
    ? r.windows.map((w) => (w && isTime(w.start) && isTime(w.end) && w.start < w.end ? { start: w.start, end: w.end } : null))
    : d.windows;
  const when: StudyTime[] = ["any", "morning", "afternoon", "evening"];
  return {
    ...(r as object),
    hoursPerWeek: Math.max(0, numOr(r.hoursPerWeek, d.hoursPerWeek)),
    blockMins: Math.max(15, numOr(r.blockMins, d.blockMins)),
    gapMins: Math.max(0, numOr(r.gapMins, d.gapMins)),
    maxPerDay: Math.max(0.5, numOr(r.maxPerDay, d.maxPerDay)),
    windows,
    when: when.includes(r.when as StudyTime) ? (r.when as StudyTime) : "any",
    flex: r.flex !== false,
    pauseOnBreaks: r.pauseOnBreaks !== false,
  };
}

/** "Erase everything" / the sample reset: your preferences, own activities and their blocks stay. */
export function keepOnReset(s: Study): Study {
  const ids = new Set(s.activities.map((a) => a.id));
  return { ...EMPTY_STUDY, prefs: s.prefs, activities: s.activities, blocks: s.blocks.filter((b) => b.kind === "activity" && !!b.activityId && ids.has(b.activityId)) };
}

export function normalizeStudy(raw: unknown): Study {
  if (!raw || typeof raw !== "object") return EMPTY_STUDY;
  const r = raw as Partial<Study>;
  const arr = <T,>(v: T[] | undefined) => (Array.isArray(v) ? v.filter((x) => !!x && typeof x === "object") : []);
  return {
    ...(r as object),
    prefs: normalizePrefs(r.prefs),
    blocks: arr(r.blocks)
      .filter((b) => !!b.id && isTime(b.start) && isTime(b.end) && b.start < b.end && Number.isInteger(b.day) && b.day >= 0 && b.day <= 6)
      .map((b) => ({ ...b, kind: b.kind === "activity" || b.kind === "flex" ? b.kind : "unit", note: b.note ?? "" })),
    activities: arr(r.activities)
      .filter((a) => !!a.id)
      .map((a) => ({ ...a, name: a.name ?? "", emoji: a.emoji ?? "", color: a.color ?? "#a1a1aa" })),
    changes: arr(r.changes).filter((c) => !!c.blockId && !!c.date),
    done: arr(r.done).filter((x) => !!x.key && !!x.date),
  };
}

/* ------------------------------------------------------------------ the draft */

type Iv = [number, number];
const overlaps = (a: Iv, b: Iv) => a[0] < b[1] && b[0] < a[1];

/** Where in the day each "when" option likes to put study (minutes). */
const CENTRE: Record<Exclude<StudyTime, "any">, number> = { morning: 9 * 60, afternoon: 14 * 60, evening: 19 * 60 };

export interface Draft {
  blocks: StudyBlock[];
  /** Blocks wanted from the hours per week, and how many fit. */
  wanted: number;
  placed: number;
}

/**
 * A first plan. Keeps your own activity blocks where they are and plans around them, replaces the
 * unit and Flex blocks. Uses the regular weekly timetable (one-off changes are handled week by week
 * by `studyBetween`).
 */
export function draftPlan(data: AppData, prefs: StudyPrefs, makeId: () => string = uid): Draft {
  const units = data.units;
  const unitIds = new Set(units.map((u) => u.id));
  const slots = data.timetable.filter((s) => unitIds.has(s.unitId));
  const activityIds = new Set(data.study.activities.map((a) => a.id));
  const keep = data.study.blocks.filter((b) => b.kind === "activity" && b.activityId && activityIds.has(b.activityId));
  const len = Math.max(15, prefs.blockMins);
  const wanted = units.length ? Math.round((prefs.hoursPerWeek * 60) / len) : 0;
  const perDayMax = Math.max(1, Math.floor((prefs.maxPerDay * 60) / len));
  const gap = prefs.gapMins;
  const own = Math.min(gap, 15);

  const classes = (d: number): Iv[] => slots.filter((s) => s.day === d).map((s) => [minutesOf(s.start), minutesOf(s.end)]);
  const busy: Iv[][] = Array.from({ length: 7 }, (_, d) => [
    ...classes(d).map(([a, b]) => [a - gap, b + gap] as Iv),
    ...keep.filter((b) => b.day === d).map((b) => [minutesOf(b.start) - own, minutesOf(b.end) + own] as Iv),
  ]);
  const classMins = Array.from({ length: 7 }, (_, d) => classes(d).reduce((n, [a, b]) => n + b - a, 0));
  const load = Array(7).fill(0) as number[];

  const timeScore = (d: number, start: number) => {
    let s = 0;
    if (prefs.when === "any") {
      const cls = classes(d);
      if (cls.length) {
        // On campus anyway: study close to your classes.
        const dist = Math.min(...cls.map(([a, b]) => Math.min(Math.abs(start - b), Math.abs(start + len - a))));
        s -= Math.min(dist, 6 * 60) / 60;
      } else s -= Math.abs(start - 10 * 60) / 60;
    } else s -= Math.abs(start - CENTRE[prefs.when]) / 60;
    if (start + len > 21 * 60) s -= 1; // late nights only when there's nothing else
    if (start % 30 === 0) s += 0.3; // tidy times
    return s;
  };

  const placed: { day: DayIndex; start: number }[] = [];
  for (let i = 0; i < wanted; i++) {
    let best: { day: DayIndex; start: number; score: number } | null = null;
    for (let d = 0; d < 7; d++) {
      const w = prefs.windows[d];
      if (!w || load[d] >= perDayMax) continue;
      const lo = minutesOf(w.start);
      const hi = minutesOf(w.end);
      for (let st = lo; st + len <= hi; st += 15) {
        const iv: Iv = [st, st + len];
        if (busy[d].some((b) => overlaps(iv, b))) continue;
        // Spreading over the week matters most, then a lighter class day, then the time of day.
        const score = -load[d] * 100 - classMins[d] / 600 + timeScore(d, st);
        if (!best || score > best.score + 1e-9) best = { day: d as DayIndex, start: st, score };
      }
    }
    if (!best) break;
    placed.push({ day: best.day, start: best.start });
    load[best.day]++;
    busy[best.day].push([best.start - 15, best.start + len + 15]); // a short break between study blocks
  }
  placed.sort((a, b) => a.day - b.day || a.start - b.start);

  // Which blocks are Flex: about a quarter, spread through the week, leaving every unit a fixed block if possible.
  const n = placed.length;
  let flexCount = prefs.flex && units.length >= 2 ? Math.max(1, Math.round(n / 4)) : 0;
  flexCount = Math.min(flexCount, Math.max(0, n - units.length));
  const flexAt = new Set(Array.from({ length: flexCount }, (_, k) => Math.min(n - 1, Math.floor(((k + 0.5) * n) / flexCount))));

  const count = new Map(units.map((u) => [u.id, 0]));
  const onDay = new Map<number, Set<string>>();
  const hadClass = (unitId: string, d: number, before: number) =>
    slots.some((s) => s.unitId === unitId && ((s.day === d && minutesOf(s.end) <= before) || s.day === (d + 6) % 7));
  const blocks: StudyBlock[] = placed.map((p, i) => {
    const base = { id: makeId(), day: p.day, start: hhmm(p.start), end: hhmm(p.start + len), note: "" };
    if (flexAt.has(i)) return { ...base, kind: "flex" as const };
    const today = onDay.get(p.day) ?? new Set<string>();
    let pick = units[0];
    let pickScore = Infinity;
    for (const u of units) {
      // Fewest blocks first; not twice on one day; review a unit soon after its class.
      const score = count.get(u.id)! * 10 + (today.has(u.id) ? 5 : 0) - (hadClass(u.id, p.day, p.start) ? 1 : 0);
      if (score < pickScore) {
        pick = u;
        pickScore = score;
      }
    }
    count.set(pick.id, count.get(pick.id)! + 1);
    today.add(pick.id);
    onDay.set(p.day, today);
    return { ...base, kind: "unit" as const, unitId: pick.id };
  });

  return { blocks: [...keep, ...blocks], wanted, placed: n };
}

/* ------------------------------------------------------------------ the plan on real dates */

export type StudyStatus = "planned" | "shifted" | "clash" | "skipped";

export type FlexReason =
  | { type: "test"; event: SchoolEvent; days: number }
  | { type: "catchup" };

export interface StudyOcc {
  /** `blockId@date`, the key a tick is saved under. */
  key: string;
  blockId: string;
  block: StudyBlock;
  date: string;
  start: string;
  end: string;
  /** The block's usual start (differs when shifted around a moved/extra class). */
  usualStart: string;
  kind: StudyBlock["kind"];
  /** The unit studied (Flex resolved, a swap for that date applied). null for activities / Flex with no units. */
  unitId: string | null;
  activityId: string | null;
  status: StudyStatus;
  /** Why a Flex block got its unit this week. */
  reason: FlexReason | null;
  /** The unit was swapped for this date. */
  swapped: boolean;
  /** Classes it clashes with (status "clash"), or that pushed it (status "shifted"). */
  clashes: Occurrence[];
  change: StudyChange | null;
  done: boolean;
  /** Minutes studied, when ticked (the whole block unless changed). */
  doneMins: number | null;
}

/** A study session that counts for the stats (not your own activities, not skipped). */
export const isStudy = (o: StudyOcc) => o.kind !== "activity" && o.status !== "skipped";

/** The CATs and exams a Flex block on `date` (ending at `end`) could get ready for. */
function testsAhead(data: AppData, date: string, end: string) {
  const unitIds = new Set(data.units.map((u) => u.id));
  return data.events.filter(
    (e) =>
      (e.type === "cat" || e.type === "exam") &&
      e.status !== "done" &&
      !!e.unitId &&
      unitIds.has(e.unitId) &&
      (e.date > date || (e.date === date && !!e.time && e.time >= end)) &&
      differenceInCalendarDays(parseISO(e.date), parseISO(date)) <= BOOST_DAYS &&
      // A take-home CAT you haven't been given yet can't be worked on.
      !(e.type === "cat" && e.catMode === "takehome" && e.releaseDate && e.releaseDate > date)
  );
}

const weekCache = new WeakMap<AppData, Map<string, StudyOcc[]>>();

function weekOccs(data: AppData, monday: Date): StudyOcc[] {
  const mondayIso = toISODate(monday);
  let cache = weekCache.get(data);
  if (!cache) weekCache.set(data, (cache = new Map()));
  const hit = cache.get(mondayIso);
  if (hit) return hit;

  const { study, semester: sem } = data;
  const out: StudyOcc[] = [];
  const end = effectiveEndDate(data);
  if (!sem || !end || !study.blocks.length) {
    cache.set(mondayIso, out);
    return out;
  }
  const prefs = study.prefs ?? defaultPrefs(data.units.length);
  const days = Array.from({ length: 7 }, (_, d) => toISODate(addDays(monday, d)));
  // A class taken over by a CAT or exam: the CAT is there instead, so the time is still taken.
  const classes = occurrencesBetween(data, days[0], days[6]).filter((o) => happens(o) || o.status === "replaced");
  const unitIds = new Set(data.units.map((u) => u.id));
  const changeBy = new Map(study.changes.map((c) => [`${c.blockId}@${c.date}`, c]));
  const doneBy = new Map(study.done.map((x) => [x.key, x]));

  for (let d = 0; d < 7; d++) {
    const iso = days[d];
    if (iso < sem.startDate || iso > end) continue;
    if (prefs.pauseOnBreaks && breakOn(data, iso)) continue;
    const todays = classes.filter((o) => o.date === iso);
    const blocks = study.blocks.filter((b) => b.day === d).sort((a, b) => a.start.localeCompare(b.start));
    const taken: Iv[] = []; // where this day's sessions ended up
    for (const b of blocks) {
      const key = `${b.id}@${iso}`;
      const change = changeBy.get(key) ?? null;
      const swap = change?.unitId && unitIds.has(change.unitId) ? change.unitId : null;
      const ownUnit = b.kind === "unit" && b.unitId && unitIds.has(b.unitId) ? b.unitId : null;
      const occ: StudyOcc = {
        key,
        blockId: b.id,
        block: b,
        date: iso,
        start: b.start,
        end: b.end,
        usualStart: b.start,
        // A unit block whose unit was deleted behaves like Flex.
        kind: b.kind === "unit" && !ownUnit ? "flex" : b.kind,
        unitId: swap ?? ownUnit,
        activityId: b.kind === "activity" ? (b.activityId ?? null) : null,
        status: change?.skipped ? "skipped" : "planned",
        reason: null,
        swapped: !!swap,
        clashes: [],
        change,
        done: doneBy.has(key),
        doneMins: doneBy.get(key)?.mins ?? null,
      };
      const iv: Iv = [minutesOf(b.start), minutesOf(b.end)];
      const hits = todays.filter((o) => overlaps(iv, [minutesOf(o.start), minutesOf(o.end)]));
      if (hits.length && occ.status !== "skipped") {
        occ.clashes = hits;
        // Only a one-off (moved or extra) class pushes a block. A block you put on top of a regular class is a clash to fix.
        const oneOff = hits.every((o) => o.status === "moved" || o.status === "extra");
        const moved = oneOff && b.kind !== "activity" ? shiftAround(b, d, prefs, todays, blocks, taken) : null;
        if (moved) {
          occ.start = hhmm(moved[0]);
          occ.end = hhmm(moved[1]);
          occ.status = "shifted";
        } else occ.status = "clash";
      }
      taken.push([minutesOf(occ.start), minutesOf(occ.end)]);
      out.push(occ);
    }
  }

  resolveFlex(data, out);
  out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  cache.set(mondayIso, out);
  return out;
}

/** The nearest free time that day (same length), keeping clear of classes and the day's other blocks. */
function shiftAround(b: StudyBlock, day: number, prefs: StudyPrefs, classes: Occurrence[], dayBlocks: StudyBlock[], taken: Iv[]): Iv | null {
  const len = blockMins(b);
  const usual = minutesOf(b.start);
  const w = prefs.windows[day] ?? { start: "07:00", end: "22:00" };
  const lo = Math.min(minutesOf(w.start), usual);
  const hi = Math.max(minutesOf(w.end), minutesOf(b.end));
  const gap = prefs.gapMins;
  const busy: Iv[] = [
    ...classes.map((o) => [minutesOf(o.start) - gap, minutesOf(o.end) + gap] as Iv),
    ...dayBlocks.filter((x) => x.id !== b.id).map((x) => [minutesOf(x.start), minutesOf(x.end)] as Iv),
    ...taken,
  ];
  const starts: number[] = [];
  for (let st = lo; st + len <= hi; st += 15) starts.push(st);
  starts.sort((x, y) => Math.abs(x - usual) - Math.abs(y - usual) || x - y);
  const st = starts.find((s) => !busy.some((iv) => overlaps([s, s + len], iv)));
  return st === undefined ? null : [st, st + len];
}

/**
 * Flex blocks get their unit, week by week: the CAT or exam coming up (closer and exams pull harder, and
 * a unit that already got Flex time this week pulls less), else the unit with the least study that week.
 */
function resolveFlex(data: AppData, occs: StudyOcc[]) {
  if (!data.units.length) return;
  const mins = new Map(data.units.map((u) => [u.id, 0]));
  const flexGot = new Map(data.units.map((u) => [u.id, 0]));
  for (const o of occs) if (isStudy(o) && o.unitId) mins.set(o.unitId, (mins.get(o.unitId) ?? 0) + blockMins(o));
  const doneMins = new Map<string, number>();
  for (const x of data.study.done) if (x.unitId) doneMins.set(x.unitId, (doneMins.get(x.unitId) ?? 0) + x.mins);

  const flex = occs.filter((o) => o.kind === "flex" && !o.swapped).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  for (const o of flex) {
    let pick: string | null = null;
    let reason: FlexReason | null = null;
    let best = 0;
    for (const e of testsAhead(data, o.date, o.end)) {
      const days = differenceInCalendarDays(parseISO(e.date), parseISO(o.date));
      const pull = ((e.type === "exam" ? 1.5 : 1) * (BOOST_DAYS + 1 - days)) / (1 + flexGot.get(e.unitId!)!);
      if (pull > best) {
        best = pull;
        pick = e.unitId!;
        reason = { type: "test", event: e, days };
      }
    }
    if (!pick) {
      const sorted = [...data.units].sort(
        (a, b) => mins.get(a.id)! - mins.get(b.id)! || (doneMins.get(a.id) ?? 0) - (doneMins.get(b.id) ?? 0)
      );
      pick = sorted[0].id;
      reason = { type: "catchup" };
    }
    o.unitId = pick;
    o.reason = reason;
    flexGot.set(pick, flexGot.get(pick)! + 1);
    if (o.status !== "skipped") mins.set(pick, mins.get(pick)! + blockMins(o));
  }
}

/** Study sessions (and your own activities) with a date between `from` and `to` (inclusive). */
export function studyBetween(data: AppData, from: string, to: string): StudyOcc[] {
  if (!data.semester || !data.study.blocks.length || from > to) return [];
  const out: StudyOcc[] = [];
  for (let w = weekStart(parseISO(from)); toISODate(w) <= to; w = addDays(w, 7)) {
    for (const o of weekOccs(data, w)) if (o.date >= from && o.date <= to) out.push(o);
  }
  return out;
}

export function studyOn(data: AppData, iso: string) {
  return studyBetween(data, iso, iso);
}

/* ------------------------------------------------------------------ the weekly plan itself (edit mode) */

/** Regular classes and other blocks a block overlaps in the weekly plan. */
export function templateClashes(data: AppData, b: Pick<StudyBlock, "id" | "day" | "start" | "end">) {
  const iv: Iv = [minutesOf(b.start), minutesOf(b.end)];
  const unitIds = new Set(data.units.map((u) => u.id));
  return {
    classes: data.timetable.filter((s) => unitIds.has(s.unitId) && s.day === b.day && overlaps(iv, [minutesOf(s.start), minutesOf(s.end)])),
    blocks: data.study.blocks.filter((x) => x.id !== b.id && x.day === b.day && overlaps(iv, [minutesOf(x.start), minutesOf(x.end)])),
  };
}

/** Planned study per week (unit + Flex blocks, not your own activities), in minutes. */
export function weeklyMinutes(blocks: StudyBlock[]) {
  return blocks.filter((b) => b.kind !== "activity").reduce((n, b) => n + blockMins(b), 0);
}

/* ------------------------------------------------------------------ stats */

export interface UnitWeek {
  unitId: string;
  planned: number;
  done: number;
}

export interface WeekSummary {
  from: string;
  to: string;
  /** Minutes. */
  planned: number;
  done: number;
  byUnit: UnitWeek[];
}

/** This week (Mon–Sun) so far and ahead: minutes planned vs ticked off, per unit. */
export function weekSummary(data: AppData, now: Date): WeekSummary {
  const from = toISODate(weekStart(now));
  const to = toISODate(addDays(weekStart(now), 6));
  const occs = studyBetween(data, from, to).filter(isStudy);
  const done = data.study.done.filter((x) => x.date >= from && x.date <= to);
  const byUnit = new Map<string, UnitWeek>();
  const row = (id: string) => byUnit.get(id) ?? byUnit.set(id, { unitId: id, planned: 0, done: 0 }).get(id)!;
  for (const o of occs) if (o.unitId) row(o.unitId).planned += blockMins(o);
  for (const x of done) if (x.unitId) row(x.unitId).done += x.mins;
  const order = new Map(data.units.map((u, i) => [u.id, i]));
  return {
    from,
    to,
    planned: occs.reduce((n, o) => n + blockMins(o), 0),
    done: done.reduce((n, x) => n + x.mins, 0),
    byUnit: [...byUnit.values()].filter((r) => order.has(r.unitId)).sort((a, b) => order.get(a.unitId)! - order.get(b.unitId)!),
  };
}

/**
 * Days in a row with at least one block ticked off. Days with nothing planned (and nothing done) don't
 * break it, and today doesn't either until it's over.
 */
export function studyStreak(data: AppData, now: Date): number {
  const sem = data.semester;
  if (!sem) return 0;
  const today = toISODate(now);
  const first = sem.startDate < today ? sem.startDate : today;
  const doneOn = new Map<string, number>();
  for (const x of data.study.done) doneOn.set(x.date, (doneOn.get(x.date) ?? 0) + 1);
  const planned = new Set(studyBetween(data, first, today).filter(isStudy).map((o) => o.date));
  let streak = 0;
  for (let d = parseISO(today); toISODate(d) >= first; d = addDays(d, -1)) {
    const iso = toISODate(d);
    if (doneOn.get(iso)) streak++;
    else if (planned.has(iso) && iso < today) break;
  }
  return streak;
}

/** A session logged by hand (not a ticked block). */
export const isLog = (x: StudyDone) => x.key.startsWith("log:");

/** Sessions logged by hand with a date between `from` and `to`. */
export function logsBetween(data: AppData, from: string, to: string) {
  return data.study.done.filter((x) => isLog(x) && x.date >= from && x.date <= to).sort((a, b) => a.at - b.at);
}

/** "1h 30m", "45m", "2h". */
export function fmtMins(mins: number) {
  const m = Math.round(mins);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m`;
}

/** A block's label pieces: what it's for (unit code + name, Flex, or the activity). */
export function activityOf(data: AppData, id: string | null | undefined): StudyActivity | undefined {
  return id ? data.study.activities.find((a) => a.id === id) : undefined;
}

export type { StudyDone };
