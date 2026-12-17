/**
 * Exam timetable reader.
 *
 * Uni exam timetables come out as one block for the whole school. This turns one (Excel, PDF or Word)
 * into a list of exams, then helps pick out yours: by your course ("Bsc (Comp) Y1 S1") and by the
 * units you already have (code first, then name, because codes sometimes differ between timetables).
 *
 * Two layouts:
 * - Day blocks: a day heading ("DAY ONE - MONDAY 18TH JANUARY, 2027"), a row of sessions side by side
 *   ("MORNING - 8:30-10:30 AM | AFTERNOON - 2:00-4:00 PM"), a header row (COURSE / SUBJECT / ROOM …)
 *   and one row per course. Notes like "units in bold print are 11:00 AM–1:00 PM" and "(11-1)" next to
 *   a room move an exam to that time.
 * - Lists: a header row with Date, Time, Unit/Code and Venue columns, one exam per row.
 */
import { findTimeRange, normCode } from "./parser";
import { setCell, type SheetCell, type SheetGrid } from "./sheet";
import type { Table } from "./table";
import type { Unit } from "./types";

export interface ParsedExam {
  date: string; // yyyy-MM-dd
  start: string; // HH:mm
  end: string; // HH:mm ("" if unknown)
  course: string; // "" if the timetable has no course column
  codes: string[]; // ["SMA 110", "SMA 102"]
  name: string; // "Discrete Maths"
  room: string;
  /** Why the time differs from the session's (shown in review): "bold" or "note". */
  timeFrom: "session" | "bold" | "note" | "column";
}

export interface ExamTimetable {
  exams: ParsedExam[];
  courses: string[]; // in the order they appear
}

/* ---------------- small text helpers */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** "MONDAY 18TH JANUARY, 2027", "18 Jan 2027", "January 18, 2027", "18/01/2027", "2027-01-18". */
export function parseDateText(text: string, fallbackYear: number): string | null {
  const t = text.toLowerCase();
  let m = /\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/.exec(t);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d\d|\d\d)\b/.exec(t); // day first (Kenya, UK)
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${y}-${pad(+m[2])}-${pad(+m[1])}`;
  }
  const mon = `(${MONTHS.join("|")})[a-z]*\\.?`;
  m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${mon},?\\s*(20\\d\\d)?`).exec(t);
  if (m) return `${m[3] ? +m[3] : fallbackYear}-${pad(MONTHS.indexOf(m[2]) + 1)}-${pad(+m[1])}`;
  m = new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(20\\d\\d)?`).exec(t);
  if (m) return `${m[3] ? +m[3] : fallbackYear}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(+m[2])}`;
  return null;
}

/** "(11-1)", "(11:00-1:00)", "11.00am - 1.00pm" in a room/subject cell: a time that overrides the session's. */
function noteTime(text: string): { start: string; end: string } | null {
  const full = findTimeRange(text);
  if (full) return { start: full.start, end: full.end };
  const m = /\(\s*(\d{1,2})(?:[:.](\d\d))?\s*-\s*(\d{1,2})(?:[:.](\d\d))?\s*\)/.exec(text);
  if (!m) return null;
  let s = +m[1];
  let e = +m[3];
  if (s > 23 || e > 23) return null;
  if (s < 7) s += 12; // exams don't start before 7am: "2-4" is 2pm
  if (e <= s) e += 12;
  if (e > 23) return null;
  return { start: `${pad(s)}:${m[2] ?? "00"}`, end: `${pad(e)}:${m[4] ?? "00"}` };
}

/** "UNITS IN BOLD PRINT WILL BE TAKEN BETWEEN 11:00 AM AND 1:00 PM" → 11:00–13:00. */
function boldRule(text: string): { start: string; end: string } | null {
  if (!/\bbold\b/i.test(text)) return null;
  const r = findTimeRange(text.replace(/\b(and|to)\b/gi, "-"));
  return r ? { start: r.start, end: r.end } : null;
}

const CODE = /\b([A-Z]{2,5})\s?-?(\d{3,4}[A-Z]?)\b/g;

/** "SMA110/SMA102/SST102 Discrete Maths" → codes + name. */
export function splitSubject(text: string): { codes: string[]; name: string } {
  const t = clean(text);
  const codes: string[] = [];
  let last = 0;
  for (const m of t.matchAll(CODE)) {
    codes.push(`${m[1]} ${m[2]}`);
    last = (m.index ?? 0) + m[0].length;
  }
  const name = (codes.length ? t.slice(last) : t).replace(/^[\s:;,.\-–—/&]+/, "").trim();
  return { codes: [...new Set(codes)], name };
}

/** Room without time notes and capacity counts: "PF3L8 (11-1)(70)" → "PF3L8". */
function cleanRoom(text: string) {
  return clean(text.replace(/\([^()]*\)/g, " "));
}

const cellText = (c: SheetCell | null | undefined) => (c ? clean(c.text) : "");

/* ---------------- day-block layout */

type Role = "course" | "subject" | "room" | "time" | "date";

function roleOf(text: string): Role | null {
  const t = text.toLowerCase();
  if (/\b(subject|unit|paper|module|course\s*(code|title|unit)|exam(ination)?)\b/.test(t) && !/\binvigilat/.test(t)) return "subject";
  if (/\b(course|programme|program|class|group|year)\b/.test(t)) return "course";
  if (/\b(room|venue|hall|location)\b/.test(t)) return "room";
  if (/\b(time|session)\b/.test(t)) return "time";
  if (/\b(date|day)\b/.test(t)) return "date";
  return null;
}

interface Block {
  col: number; // first column of the session
  start: string;
  end: string;
  course?: number;
  subject?: number;
  room?: number;
  lastCourse: string;
}

function parseDayBlocks(grid: SheetGrid, year: number, out: ParsedExam[]) {
  let date: string | null = null;
  let blocks: Block[] = [];
  let bold: { start: string; end: string } | null = null;

  // A note about bold units can sit anywhere (often above the first day), so look for it first.
  for (const row of grid.rows) for (const c of row) bold ??= c ? boldRule(c.text) : null;

  for (const row of grid.rows) {
    const filled = row.map((c, i) => ({ c, i, t: cellText(c) })).filter((x) => x.t);
    if (!filled.length) continue;
    const joined = filled.map((x) => x.t).join(" ");

    // Session row: two or more time ranges in different cells, or one labelled MORNING/AFTERNOON.
    const timed = filled.map((x) => ({ ...x, r: boldRule(x.t) ? null : findTimeRange(x.t) })).filter((x) => x.r);
    const hasSubject = filled.some((x) => splitSubject(x.t).codes.length);
    if (timed.length && !hasSubject && (timed.length >= 2 || /morning|afternoon|evening|session|mid-?day/i.test(joined))) {
      blocks = timed.map((x) => ({ col: x.i, start: x.r!.start, end: x.r!.end, lastCourse: "" }));
      continue;
    }

    // Day heading: a date, and nothing that looks like an exam.
    const d = !hasSubject ? parseDateText(joined, year) : null;
    if (d && filled.length <= 3) {
      date = d;
      blocks = blocks.map((b) => ({ ...b, lastCourse: "" }));
      continue;
    }

    // Header row: COURSE / SUBJECT / ROOM per session block.
    const roles = filled.map((x) => ({ ...x, role: roleOf(x.t) })).filter((x) => x.role);
    if (roles.length >= 2 && !hasSubject && blocks.length) {
      for (const b of blocks) {
        b.course = b.subject = b.room = undefined;
      }
      for (const x of roles) {
        const b = [...blocks].reverse().find((bl) => bl.col <= x.i) ?? blocks[0];
        if (x.role === "course" && b.course === undefined) b.course = x.i;
        if (x.role === "subject" && b.subject === undefined) b.subject = x.i;
        if (x.role === "room" && b.room === undefined) b.room = x.i;
      }
      continue;
    }

    if (!date || !blocks.length) continue;
    for (const b of blocks) {
      if (b.subject === undefined) continue;
      const subjectCell = row[b.subject];
      const subject = cellText(subjectCell);
      const course = b.course !== undefined ? cellText(row[b.course]) : "";
      if (course) b.lastCourse = course;
      if (!subject) continue;
      const { codes, name } = splitSubject(subject);
      if (!codes.length) continue; // department headings, notes
      const roomText = b.room !== undefined ? cellText(row[b.room]) : "";
      const note = noteTime(roomText) ?? noteTime(subject);
      const time = note ?? (subjectCell?.bold && bold ? bold : null);
      out.push({
        date,
        start: time?.start ?? b.start,
        end: time?.end ?? b.end,
        course: course || b.lastCourse,
        codes,
        name,
        room: cleanRoom(roomText),
        timeFrom: note ? "note" : time ? "bold" : "session",
      });
    }
  }
}

/* ---------------- list layout */

function parseList(grid: SheetGrid, year: number, out: ParsedExam[]) {
  let cols: Partial<Record<Role | "name", number>> | null = null;
  let lastDate: string | null = null;
  let lastTime: { start: string; end: string } | null = null;
  for (const row of grid.rows) {
    const filled = row.map((c, i) => ({ i, t: cellText(c) })).filter((x) => x.t);
    if (!filled.length) continue;
    const roles = filled.map((x) => ({ ...x, role: roleOf(x.t) }));
    if (roles.filter((x) => x.role).length >= 3 && roles.some((x) => x.role === "date") && !filled.some((x) => splitSubject(x.t).codes.length)) {
      cols = {};
      for (const x of roles) {
        if (!x.role) continue;
        // A second "unit" column is usually the title ("Unit Code" | "Unit Title").
        if (x.role === "subject" && cols.subject !== undefined) cols.name ??= x.i;
        else cols[x.role] ??= x.i;
      }
      continue;
    }
    if (!cols || cols.subject === undefined) continue;
    const dateText = cols.date !== undefined ? cellText(row[cols.date]) : "";
    const date: string | null = dateText ? parseDateText(dateText, year) : lastDate;
    const timeText = cols.time !== undefined ? cellText(row[cols.time]) : "";
    const time: { start: string; end: string } | null = timeText ? (findTimeRange(timeText) ?? noteTime(timeText) ?? lastTime) : lastTime;
    if (date) lastDate = date;
    if (time) lastTime = time;
    const subjectText = cellText(row[cols.subject]) + (cols.name !== undefined ? ` ${cellText(row[cols.name])}` : "");
    const { codes, name } = splitSubject(subjectText);
    if (!date || !codes.length) continue;
    out.push({
      date,
      start: time?.start ?? "",
      end: time?.end ?? "",
      course: cols.course !== undefined ? cellText(row[cols.course]) : "",
      codes,
      name,
      room: cols.room !== undefined ? cleanRoom(cellText(row[cols.room])) : "",
      timeFrom: "column",
    });
  }
}

/* ---------------- entry point */

export function parseExamTimetable(grids: SheetGrid[], year = new Date().getFullYear()): ExamTimetable {
  const exams: ParsedExam[] = [];
  for (const g of grids) {
    const before = exams.length;
    parseDayBlocks(g, year, exams);
    if (exams.length === before) parseList(g, year, exams);
  }
  // The same exam can be listed twice (e.g. a combined class): keep one.
  const seen = new Set<string>();
  const unique = exams.filter((e) => {
    const k = [e.course, e.date, e.start, e.codes.join("+"), e.room].join("|");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  unique.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const courses = [...new Set(exams.map((e) => e.course).filter(Boolean))];
  return { exams: unique, courses };
}

/* ---------------- matching to your units */

const STOP = new Set(["and", "of", "for", "the", "to", "in", "i", "ii", "iii", "a", "an", "&"]);
function words(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}
/** "Maths found for Computer" ~ "Math foundation": words match when one starts with the other (4+ letters). */
function nameScore(a: string, b: string) {
  const wa = words(a);
  const wb = words(b);
  if (!wa.length || !wb.length) return 0;
  const hit = (x: string, list: string[]) => list.some((y) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x))));
  const short = wa.length <= wb.length ? wa : wb;
  const long = short === wa ? wb : wa;
  return short.filter((w) => hit(w, long)).length / short.length;
}

/** Which of your units an exam is for: same code first, then a close enough name. */
export function matchUnit(exam: Pick<ParsedExam, "codes" | "name">, units: Unit[]): Unit | null {
  const codes = new Set(exam.codes.map(normCode));
  const byCode = units.find((u) => u.code && codes.has(normCode(u.code)));
  if (byCode) return byCode;
  let best: { u: Unit; s: number } | null = null;
  for (const u of units) {
    const s = nameScore(exam.name, u.name);
    if (s >= 0.6 && (!best || s > best.s)) best = { u, s };
  }
  return best?.u ?? null;
}

/** Your course: the one whose exams cover most of your units (by code; names break ties). */
export function guessCourse(t: ExamTimetable, units: Unit[]): string | null {
  if (!t.courses.length) return null;
  let best: { c: string; code: number; any: number } | null = null;
  for (const c of t.courses) {
    const exams = t.exams.filter((e) => e.course === c);
    const codeHits = new Set<string>();
    const anyHits = new Set<string>();
    for (const e of exams) {
      const u = matchUnit(e, units);
      if (!u) continue;
      anyHits.add(u.id);
      if (e.codes.some((code) => normCode(code) === normCode(u.code))) codeHits.add(u.id);
    }
    const score = { c, code: codeHits.size, any: anyHits.size };
    if (!best || score.code > best.code || (score.code === best.code && score.any > best.any)) best = score;
  }
  return best && best.any > 0 ? best.c : null;
}

/* ---------------- PDF / Word tables → the same grid shape */

/** Tables rebuilt from a PDF or Word file, as grids (a cell's lines joined; bold if all its text is bold). */
export function tablesToGrids(tables: Table[]): SheetGrid[] {
  return tables.map((t, i) => {
    const grid: SheetGrid = { name: `Table ${i + 1}`, rows: [], merges: [] };
    for (const c of t.cells) {
      const lines = c.lines.filter((l) => l.text.trim());
      if (!lines.length) continue;
      setCell(grid, c.r0, c.c0, { text: lines.map((l) => l.text.trim()).join(" "), bold: lines.every((l) => l.bold) });
      if (c.r1 > c.r0 || c.c1 > c.c0) grid.merges.push({ r0: c.r0, r1: c.r1, c0: c.c0, c1: c.c1 });
    }
    return grid;
  });
}
