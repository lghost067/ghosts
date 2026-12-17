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
  /** Section ("EDCI 203-A-AB5" → "A"). Merged into the room text ("A: ART 001 · B: ART 101"). */
  section?: string;
}

export interface ExamTimetable {
  exams: ParsedExam[];
  courses: string[]; // in the order they appear
}

/* ---------------- small text helpers */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
type Span = { start: string; end: string };

/** "MONDAY 18TH JANUARY, 2027", "18 Jan 2027", "January 18, 2027", "18/01/2027", "19.01.2027", "2027-01-18". */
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
  // The day can't run into more digits: "DECEMBER 2026" is not "December 20".
  m = new RegExp(`\\b(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?\\s*(?:of\\s+)?${mon},?\\s*(20\\d\\d)?`).exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 31) return `${m[3] ? +m[3] : fallbackYear}-${pad(MONTHS.indexOf(m[2]) + 1)}-${pad(+m[1])}`;
  m = new RegExp(`\\b${mon}\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?,?\\s*(20\\d\\d)?`).exec(t);
  if (m && +m[2] >= 1 && +m[2] <= 31) return `${m[3] ? +m[3] : fallbackYear}-${pad(MONTHS.indexOf(m[1]) + 1)}-${pad(+m[2])}`;
  return null;
}

/** How many separate time ranges a text holds (a legend like "Session 1: … Session 2: …" has several). */
function countRanges(text: string) {
  let n = 0;
  let rest = text;
  for (let r = findTimeRange(rest); r && n < 10; r = findTimeRange(rest)) {
    n++;
    rest = rest.replace(r.match, " ");
  }
  return n;
}

/** "(11-1)", "(11:00-1:00)", "11.00am - 1.00pm" in a room/subject cell: a time that overrides the session's. */
function noteTime(text: string): Span | null {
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
function boldRule(text: string): Span | null {
  if (!/\bbold\b/i.test(text)) return null;
  const r = findTimeRange(text.replace(/\b(and|to)\b/gi, "-"));
  return r ? { start: r.start, end: r.end } : null;
}

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const sessionKey = (k: string) => ROMAN[k.toLowerCase()] ?? k.toLowerCase();

/** "Session 1: 8.30 a.m. - 10.30 a.m.  Session 2: 11.00 a.m. - 1.00 p.m." → {1: …, 2: …}. */
function sessionLegend(text: string, into: Map<string, Span>) {
  const hits = [...text.matchAll(/\b(?:session|paper|slot)\s*(\d+|i{1,3}|iv|v|vi)\b/gi)];
  hits.forEach((m, i) => {
    const after = text.slice((m.index ?? 0) + m[0].length, hits[i + 1]?.index ?? text.length);
    const r = findTimeRange(after);
    if (r && !into.has(sessionKey(m[1]))) into.set(sessionKey(m[1]), { start: r.start, end: r.end });
  });
}

/** Notes that apply to the whole file, wherever they are (often outside the table, above it). */
interface Context {
  year: number;
  bold: Span | null;
  sessions: Map<string, Span>;
}

/** A time cell: a range, or a session name explained in the legend ("Session 2", "2", "II"). */
function timeOf(text: string, ctx: Context): Span | null {
  if (countRanges(text) === 1) {
    const r = findTimeRange(text)!;
    return { start: r.start, end: r.end };
  }
  const m = /^(?:session|paper|slot)?\s*(\d+|i{1,3}|iv|v|vi)$/i.exec(clean(text));
  return m ? (ctx.sessions.get(sessionKey(m[1])) ?? null) : null;
}

const CODE = /\b([A-Z]{2,5})\s?-?(\d{3,5}[A-Z]?)\b/g;
/** A code typed in lowercase ("Sco 207 Web Development") only counts at the very start, or "Room 101" would be one. */
const LEADING_CODE = /^([A-Za-z]{2,5})\s?-?(\d{3,5}[A-Za-z]?)\b/;
const hasCode = (s: string) => new RegExp(CODE.source).test(s) || LEADING_CODE.test(s.trim());

/** "SMA110/SMA102/SST102 Discrete Maths" → codes + name. (One subject; see splitSubjects for cells with several.) */
export function splitSubject(text: string): { codes: string[]; name: string } {
  const first = splitSubjects(text)[0];
  return first ? { codes: first.codes, name: first.name } : { codes: [], name: clean(text) };
}

export interface SubjectPart {
  codes: string[];
  name: string;
  venue: string;
  course: string;
  section: string;
}

/** Subject-combination tags inside class codes ("PHYS 161-BIO-B-AB5"): not classes. */
const COMBO_TAGS = new Set(["BIO", "COMP", "GEO", "GEOG", "HSC", "CHEM", "CHE", "ICHE", "PHYS", "PHY", "EPHY", "AGRI", "MATH", "MAT", "IND", "BENG", "ASTA", "SINGLE", "ODD", "EVEN"]);

/**
 * Some timetables put no names next to codes, only who sits the paper: "EDCI 203-A-AB5 (80)" is unit
 * EDCI 203, section A, class AB5, 80 students; "RELI 381-AB1/CB1/CB15" is three classes. Returns null for
 * ordinary names ("SCS 111 Discrete Structures"): only text starting with "-" (or "SECTION-" / "CLASS-")
 * counts, and only uppercase codes.
 */
function classSuffix(seg: string): { classes: string[]; section: string } | null {
  const bare = seg.replace(/\([^()]*\)/g, " ");
  if (!/^\s*[-–—]/.test(bare) && !/^\s*[A-Z]{1,5}\d{0,3}[A-Z]?(?:\/[A-Z0-9]+)*\s*[-–—]/.test(bare)) return null;
  const head = bare.split(/,/)[0];
  if (/[a-z]{2}/.test(head)) return null;
  const classes: string[] = [];
  const sections: string[] = [];
  for (const token of head.split(/[\s\-–—]+/).filter(Boolean)) {
    for (const part of token.split(/[/&]/).filter(Boolean)) {
      if (/^[A-Z]$/.test(part)) sections.push(part);
      else if (COMBO_TAGS.has(part) || /^\d+$/.test(part)) continue;
      else if (/^[A-Z]{1,6}\d{0,3}[A-Z]?$/.test(part)) classes.push(part);
      else return null; // a word that isn't code-like: this is a name, not a class list
    }
  }
  return { classes: [...new Set(classes)], section: sections.join("/") };
}

/**
 * Everything examined in one cell. Codes right next to each other are one exam listed under several
 * codes ("SMA110/SMA102 Discrete Maths"); codes each followed by their own name are separate exams
 * ("DIT 102 Programming I / DIT 106 Office Tools"). Also picks up a course label before a code
 * ("BBIT 1.1: BIT 1101 …") and, when asked, a room in brackets or after a dash ("… (Hall A)", "… – Hall A").
 */
export function splitSubjects(text: string, withVenue = false): SubjectPart[] {
  // One exam per line, but a line without a code continues the previous one (a long name wrapping in a PDF).
  // Also: a code split over two lines ("BCOM" / "221/BCOM 220-A") joins back up.
  const items: string[] = [];
  for (const line of text.split(/\n|;\s+/)) {
    const l = clean(line);
    if (!l) continue;
    const prev = items[items.length - 1];
    if (prev !== undefined && (!hasCode(l) || (/\b[A-Z]{2,5}$/.test(prev) && /^\d{3,5}\b/.test(l)))) items[items.length - 1] += ` ${l}`;
    else items.push(l);
  }
  const out: SubjectPart[] = [];
  for (const item of items) {
    const groups: { codes: string[]; start: number; end: number }[] = [];
    const found = [...item.matchAll(CODE)];
    const lead = LEADING_CODE.exec(item);
    if (lead && !found.some((m) => m.index === 0)) found.unshift(Object.assign([lead[0], lead[1].toUpperCase(), lead[2].toUpperCase()], { index: 0 }) as unknown as RegExpExecArray);
    for (const m of found) {
      const start = m.index ?? 0;
      const last = groups[groups.length - 1];
      if (last && /^[\s/&,+]*$/.test(item.slice(last.end, start))) {
        last.codes.push(`${m[1]} ${m[2]}`);
        last.end = start + m[0].length;
      } else groups.push({ codes: [`${m[1]} ${m[2]}`], start, end: start + m[0].length });
    }
    let course = /^(.{1,30}?):\s*$/.exec(item.slice(0, groups[0]?.start ?? 0))?.[1] ?? "";
    groups.forEach((g, i) => {
      let seg = item.slice(g.end, groups[i + 1]?.start ?? item.length);
      const suffix = classSuffix(seg);
      if (suffix) {
        // "UNIT-SECTION-CLASS (count)": one part per class (no name; the code is the name).
        const codes = [...new Set(g.codes)];
        const classes = suffix.classes.length ? suffix.classes : [clean(course)];
        for (const c of classes) out.push({ codes, name: "", venue: "", course: c, section: suffix.section });
        course = "";
        return;
      }
      let nextCourse = "";
      const label = /\s*\b([A-Za-z][\w .()-]{0,24}?):\s*$/.exec(seg);
      if (label && i < groups.length - 1) {
        nextCourse = label[1];
        seg = seg.slice(0, label.index);
      }
      seg = seg.replace(/^[\s:;,.\-–—/&]+/, "").replace(/[\s/;,&+]+$/, "");
      let venue = "";
      if (withVenue) {
        const br = /\s*\(([^()]+)\)\s*$/.exec(seg);
        const dash = /\s+[–—-]\s+([^–—-]+)$/.exec(seg);
        const at = /\s+@\s*(.+)$/.exec(seg);
        const v = br && !/^\s*[\d\s:.\-apm]+\s*$/i.test(br[1]) ? br : (dash ?? at);
        if (v) {
          venue = clean(v[1]);
          seg = seg.slice(0, v.index);
        }
      }
      // Drop "(11-1)" time notes and number-only brackets like "(341)" (an old code) from names.
      const name = clean(seg.replace(/\([^()]*\d[^()]*-[^()]*\)|\(\s*\d+\s*\)/g, " "));
      out.push({ codes: [...new Set(g.codes)], name, venue, course: clean(course), section: "" });
      course = nextCourse;
    });
  }
  return out;
}

/** Room without time notes and capacity counts: "PF3L8 (11-1)(70)" → "PF3L8". */
function cleanRoom(text: string) {
  // Balanced brackets first, then broken ones the file cut off: "ADB 102 (10", "11-1)".
  return clean(text.replace(/\([^()]*\)/g, " ").replace(/\([^()]*$/, " ").replace(/^[^()]*\)/, " "));
}

const cellText = (c: SheetCell | null | undefined) => (c ? clean(c.text) : "");
const rawText = (c: SheetCell | null | undefined) => c?.text ?? "";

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

/* ---------------- layout 1: day blocks (a day heading, sessions side by side, one row per course) */

interface Block {
  col: number; // first column of the session
  start: string;
  end: string;
  course?: number;
  subject?: number;
  room?: number;
  lastCourse: string;
}

function parseDayBlocks(grid: SheetGrid, ctx: Context): ParsedExam[] {
  const out: ParsedExam[] = [];
  let date: string | null = null;
  let blocks: Block[] = [];

  for (const row of grid.rows) {
    const filled = row.map((c, i) => ({ c, i, t: cellText(c) })).filter((x) => x.t);
    if (!filled.length) continue;
    const joined = filled.map((x) => x.t).join(" ");
    const hasSubject = filled.some((x) => hasCode(x.t));

    // Session row: two or more time ranges in different cells, or one labelled MORNING/AFTERNOON.
    // (Not a legend that lists several sessions in one cell, and not the bold-print note.)
    const timed = filled.filter((x) => !boldRule(x.t) && countRanges(x.t) === 1).map((x) => ({ ...x, r: findTimeRange(x.t)! }));
    if (timed.length && !hasSubject && (timed.length >= 2 || /morning|afternoon|evening|mid-?day/i.test(joined))) {
      blocks = timed.map((x) => ({ col: x.i, start: x.r.start, end: x.r.end, lastCourse: "" }));
      continue;
    }

    // Day heading: a date, and nothing that looks like an exam.
    const d = !hasSubject ? parseDateText(joined, ctx.year) : null;
    if (d && filled.length <= 3) {
      date = d;
      blocks = blocks.map((b) => ({ ...b, lastCourse: "" }));
      continue;
    }

    // Header row: COURSE / SUBJECT / ROOM per session block.
    const roles = filled.map((x) => ({ ...x, role: roleOf(x.t) })).filter((x) => x.role);
    if (roles.length >= 2 && !hasSubject && blocks.length) {
      for (const b of blocks) b.course = b.subject = b.room = undefined;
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
      const subject = rawText(subjectCell);
      const course = b.course !== undefined ? cellText(row[b.course]) : "";
      if (course) b.lastCourse = course;
      if (!subject.trim()) continue;
      const roomText = b.room !== undefined ? cellText(row[b.room]) : "";
      const note = noteTime(roomText) ?? noteTime(subject);
      const time = note ?? (subjectCell?.bold && ctx.bold ? ctx.bold : null);
      let parts = splitSubjects(subject, b.room === undefined);
      // A real exam with no unit code ("Entrepreneurship Dev Skill"): only in a proper course row, never a note.
      if (!parts.length && (course || b.lastCourse) && /[a-z]{3}/i.test(subject) && !boldRule(subject) && !roleOf(subject))
        parts = [{ codes: [], name: clean(subject.replace(/\([^()]*\)/g, " ")), venue: "", course: "", section: "" }];
      for (const part of parts) {
        out.push({
          date,
          start: time?.start ?? b.start,
          end: time?.end ?? b.end,
          course: part.course || course || b.lastCourse,
          codes: part.codes,
          name: part.name,
          room: b.room !== undefined ? cleanRoom(roomText) : part.venue,
          timeFrom: note ? "note" : time ? "bold" : "session",
          section: part.section,
        });
      }
    }
  }
  return out;
}

/* ---------------- layout 2: days down the side, sessions across the top */

/*
 * Also "rooms down the side": a day heading ("MONDAY 11/01/2027"), then ROOM | sessions, one row per room.
 * The first column is then a room, not a date; the header can repeat after a page break mid-day.
 */
function parseSessionGrid(grid: SheetGrid, ctx: Context): ParsedExam[] {
  const out: ParsedExam[] = [];
  let cols: { col: number; span: Span }[] | null = null;
  let dateCol = 0;
  let date: string | null = null; // from the first column (days down the side)
  let heading: string | null = null; // from a day heading above the header (rooms down the side)
  for (const row of grid.rows) {
    const filled = row.map((c, i) => ({ i, t: cellText(c) })).filter((x) => x.t);
    if (!filled.length) continue;
    const hasSubject = filled.some((x) => hasCode(x.t));
    // Header: two or more session columns ("8:00 - 10:00 AM", "Morning (9:00am - 12:00pm)", "Session 2").
    const sessions = filled.map((x) => ({ col: x.i, span: timeOf(x.t, ctx) })).filter((x) => x.span) as { col: number; span: Span }[];
    if (sessions.length >= 2 && !hasSubject) {
      cols = sessions;
      dateCol = filled.find((x) => !sessions.some((s) => s.col === x.i))?.i ?? 0;
      date = null; // a repeated header keeps the day heading
      continue;
    }
    // Day heading: just a date ("MONDAY 11/01/2027").
    const headingDate = !hasSubject && filled.length <= 2 ? parseDateText(filled.map((x) => x.t).join(" "), ctx.year) : null;
    if (headingDate) {
      heading = headingDate;
      date = null;
      continue;
    }
    if (!cols) continue;
    const label = cellText(row[dateCol]);
    const d = parseDateText(label, ctx.year);
    if (d) date = d; // a merged date cell carries down
    const day = date ?? heading;
    if (!day) continue;
    const room = !d && heading ? cleanRoom(label) : ""; // rooms down the side
    for (const s of cols) {
      for (const part of splitSubjects(rawText(row[s.col]), true)) {
        out.push({
          date: day,
          start: s.span.start,
          end: s.span.end,
          course: part.course,
          codes: part.codes,
          name: part.name,
          room: part.venue || room,
          timeFrom: "session",
          section: part.section,
        });
      }
    }
  }
  return out;
}

/* ---------------- layout 3: a list (Date | Time | Unit | Venue …), one exam per row */

function parseList(grid: SheetGrid, ctx: Context): ParsedExam[] {
  const out: ParsedExam[] = [];
  let cols: Partial<Record<Role | "name", number>> | null = null;
  let lastDate: string | null = null;
  let lastTime: Span | null = null;
  for (const row of grid.rows) {
    const filled = row.map((c, i) => ({ i, t: cellText(c) })).filter((x) => x.t);
    if (!filled.length) continue;
    const roles = filled.map((x) => ({ ...x, role: roleOf(x.t) }));
    if (roles.filter((x) => x.role).length >= 3 && roles.some((x) => x.role === "date") && !filled.some((x) => hasCode(x.t))) {
      cols = {};
      for (const x of roles) {
        if (!x.role) continue;
        // A second "unit" column is usually the title ("Unit Code" | "Unit Title").
        if (x.role === "subject" && cols.subject !== undefined) cols.name ??= x.i;
        else cols[x.role] ??= x.i;
      }
      continue; // a header repeated on the next page changes nothing: dates and times carry on
    }
    if (!cols || cols.subject === undefined) continue;
    const dateText = cols.date !== undefined ? cellText(row[cols.date]) : "";
    const date: string | null = (dateText && parseDateText(dateText, ctx.year)) || lastDate;
    const timeText = cols.time !== undefined ? cellText(row[cols.time]) : "";
    const time: Span | null = (timeText && (timeOf(timeText, ctx) ?? noteTime(timeText))) || lastTime;
    if (date) lastDate = date;
    if (time) lastTime = time;
    if (!date) continue;
    const subject = rawText(row[cols.subject]) + (cols.name !== undefined ? ` ${rawText(row[cols.name])}` : "");
    const course = cols.course !== undefined ? cellText(row[cols.course]) : "";
    const room = cols.room !== undefined ? cleanRoom(cellText(row[cols.room])) : "";
    for (const part of splitSubjects(subject, cols.room === undefined)) {
      out.push({
        date,
        start: time?.start ?? "",
        end: time?.end ?? "",
        course: part.course || course,
        codes: part.codes,
        name: part.name,
        room: room || part.venue,
        timeFrom: "column",
        section: part.section,
      });
    }
  }
  return out;
}

/* ---------------- entry point */

/** "8:30 AM→10:30AM" → "8:30 AM - 10:30AM", so the time reader understands it. */
function withDashes(grids: SheetGrid[]): SheetGrid[] {
  const fix = (t: string) => t.replace(/\s*(?:→|⟶|->|–>|=>)\s*/g, " - ");
  return grids.map((g) => ({ ...g, rows: g.rows.map((r) => r.map((c) => (c ? { ...c, text: fix(c.text) } : c))) }));
}

export function parseExamTimetable(input: SheetGrid[], year = new Date().getFullYear()): ExamTimetable {
  const grids = withDashes(input);
  // File-wide notes first: they're often outside the table (above it, or in the PDF's loose text).
  const ctx: Context = { year, bold: null, sessions: new Map() };
  for (const g of grids)
    for (const row of g.rows)
      for (const c of row) {
        if (!c) continue;
        ctx.bold ??= boldRule(c.text);
        sessionLegend(c.text, ctx.sessions);
      }

  const exams: ParsedExam[] = [];
  for (const g of grids) {
    // Try each layout; keep the one that finds the most (ties: the order below).
    const tries = [parseDayBlocks(g, ctx), parseSessionGrid(g, ctx), parseList(g, ctx)];
    exams.push(...tries.reduce((best, t) => (t.length > best.length ? t : best), [] as ParsedExam[]));
  }
  // One course typed two ways ("Bach of Arts(E) Y4 S1" / "Bach of Arts (E)Y4 S1") is one course: use the first spelling.
  const spelling = new Map<string, string>();
  for (const e of exams) {
    const key = e.course.toLowerCase().replace(/[\s.]/g, "");
    if (!spelling.has(key)) spelling.set(key, e.course);
    e.course = spelling.get(key)!;
  }
  // One exam for one course can be listed several times: twice by mistake, or split over rooms and
  // sections. Keep one, with all its rooms ("A: ART 001, ART 002 · B: ART 101").
  const merged = new Map<string, { exam: ParsedExam; rooms: { section: string; room: string }[] }>();
  for (const e of exams) {
    const k = [e.course, e.date, e.start, e.end, e.codes.join("+") || e.name.toLowerCase()].join("|");
    const m = merged.get(k);
    if (m) m.rooms.push({ section: e.section ?? "", room: e.room });
    else merged.set(k, { exam: e, rooms: [{ section: e.section ?? "", room: e.room }] });
  }
  const unique = [...merged.values()].map(({ exam, rooms }) => {
    const bySection = new Map<string, string[]>();
    for (const r of rooms) {
      const list = bySection.get(r.section) ?? [];
      if (r.room && !list.includes(r.room)) list.push(r.room);
      bySection.set(r.section, list);
    }
    const room = [...bySection.entries()]
      .filter(([, list]) => list.length)
      .map(([section, list]) => (section ? `${section}: ${list.join(", ")}` : list.join(", ")))
      .join(" · ");
    const out: ParsedExam = { ...exam, room };
    delete out.section;
    return out;
  });
  unique.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const courses = [...new Set(unique.map((e) => e.course).filter(Boolean))];
  return { exams: unique, courses };
}

/* ---------------- matching to your units */

const STOP = new Set(["and", "of", "for", "the", "to", "in", "a", "an", "with", "on"]);
const NUMERALS: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", one: "1", two: "2", three: "3" };

/** A name as words plus numbers ("Calculus II" → words [calculus], numbers [2]). */
function nameParts(s: string) {
  const tokens = s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const numbers = tokens.filter((t) => /^\d+$/.test(t) || t in NUMERALS).map((t) => NUMERALS[t] ?? String(Number(t)));
  const words = tokens.filter((t) => !/^\d+$/.test(t) && !(t in NUMERALS) && t.length > 1 && !STOP.has(t));
  return { words, numbers: numbers.sort().join(",") };
}

/**
 * How well two unit names match, 0–1 (0 = not the same unit). Used only when the codes differ.
 * - Numbers must agree: "Calculus I" is not "Calculus II" ("1" and "I" are the same number).
 * - Every word of the shorter name must be in the longer one. Words match when one starts with the
 *   other (4+ letters), so "Intro" = "Introduction" and "Maths found" ~ "Math foundation".
 * - At least half the longer name must match, so a vague "Programming" doesn't take
 *   "Object Oriented Programming".
 */
function nameScore(a: string, b: string) {
  const pa = nameParts(a);
  const pb = nameParts(b);
  if (!pa.words.length || !pb.words.length || pa.numbers !== pb.numbers) return 0;
  const same = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)));
  const [short, long] = pa.words.length <= pb.words.length ? [pa.words, pb.words] : [pb.words, pa.words];
  if (!short.every((w) => long.some((y) => same(w, y)))) return 0;
  const covered = long.filter((y) => short.some((w) => same(w, y))).length / long.length;
  return covered >= 0.5 ? covered : 0;
}

/**
 * Which of your units an exam is for: the same code first, then a clearly matching name.
 * If two of your units match a name equally well, neither is picked: you choose in the review.
 */
export function matchUnit(exam: Pick<ParsedExam, "codes" | "name">, units: Unit[]): Unit | null {
  const codes = new Set(exam.codes.map(normCode));
  const byCode = units.find((u) => u.code && codes.has(normCode(u.code)));
  if (byCode) return byCode;
  const scored = units.map((u) => ({ u, s: nameScore(exam.name, u.name) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s);
  if (!scored.length || (scored[1] && scored[1].s === scored[0].s)) return null;
  return scored[0].u;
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

/**
 * What the PDF/Word extractor found, as grids: the tables stacked into one grid (a PDF table split over
 * pages is one table; the day or column headings above carry over), plus the loose text outside tables
 * (where notes like "units in bold print are 11:00–1:00" often sit). A cell's lines are joined with new
 * lines; it's bold if all its text is bold.
 */
export function extractedToGrids(out: { tables: Table[]; text?: string }): SheetGrid[] {
  const stacked: SheetGrid = { name: "Tables", rows: [], merges: [] };
  let offset = 0;
  for (const t of out.tables) {
    for (const c of t.cells) {
      const lines = c.lines.filter((l) => l.text.trim());
      if (!lines.length) continue;
      setCell(stacked, offset + c.r0, c.c0, { text: lines.map((l) => l.text.trim()).join("\n"), bold: lines.every((l) => l.bold) });
      if (c.r1 > c.r0 || c.c1 > c.c0) stacked.merges.push({ r0: offset + c.r0, r1: offset + c.r1, c0: c.c0, c1: c.c1 });
    }
    offset += t.rows;
  }
  // Loose text, one line per row (the extractor's dump; skip its "[row 1, col 2] …" lines for tables).
  const loose: SheetGrid = { name: "Text", rows: [], merges: [] };
  (out.text ?? "")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("[row "))
    .forEach((l, r) => setCell(loose, r, 0, { text: l, bold: false }));
  return [stacked, loose];
}
