/**
 * Timetable parser.
 *
 * Every source (PDF, DOCX, pasted text) is first turned into a Grid: rows of cells.
 * The grid parser then handles the three common timetable shapes:
 *   1. List rows      — "Mon | 8:00-10:00 | CSC 3101 | LH 2"
 *   2. Day-major grid — days down the side, time slots across the top
 *   3. Time-major grid — times down the side, days across the top
 * plus "MONDAY" section headings followed by rows, and multi-line cells.
 * It is a best guess on purpose: the review screen lets you fix anything before saving.
 */
import type { ClassMode, DayIndex, SlotKind, Unit } from "./types";
import { cellText, tableToGrid, type Table, type TableCell } from "./table";
import { uid } from "./utils";

export type Grid = string[][];

/** Marks a column covered by a merged (colspan) cell to its left. */
export const SPAN = "\u0000span";

export interface ParsedRow {
  id: string;
  include: boolean;
  day: DayIndex | null;
  start: string;
  end: string;
  code: string;
  unitId: string | null; // matched existing unit
  name: string; // best guess, used when creating a new unit
  venue: string;
  kind: SlotKind;
  mode: ClassMode;
  link: string;
  lecturer: string;
  endGuessed: boolean;
  /** "Group A", "Ladies"… when the timetable splits a class by group ("" = everyone). */
  group: string;
  /** Teaching weeks the class runs in, as printed ("1-6, 8-12"); "" = every week. */
  weeks: string;
  source: string;
}

interface TimeRange {
  start: string;
  end: string;
  /** The timetable only gave a start time, so the end is our default class length. */
  guessed?: boolean;
}

/** Length given to classes whose timetable entry only shows a start time. */
export const DEFAULT_CLASS_MINUTES = 180;

/* ------------------------------------------------------------------ days */

const DAY_PATTERNS: [RegExp, DayIndex][] = [
  [/\bmon(?:day)?\b/i, 0],
  [/\btue(?:s(?:day)?)?\b/i, 1],
  [/\bwed(?:nesday|s)?\b/i, 2],
  [/\bthu(?:r(?:s(?:day)?)?)?\b/i, 3],
  [/\bfri(?:day)?\b/i, 4],
  [/\bsat(?:urday)?\b/i, 5],
  [/\bsun(?:day)?\b/i, 6],
];
const DAY_WORD = /\b(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday|s)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\.?/gi;

export function findDay(text: string): DayIndex | null {
  let best: { idx: number; day: DayIndex } | null = null;
  for (const [re, day] of DAY_PATTERNS) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.idx)) best = { idx: m.index, day };
  }
  return best ? best.day : null;
}

/** A cell that is (almost) only a day name, e.g. "MONDAY" or "Tue." */
function isDayOnly(text: string) {
  const rest = text.replace(DAY_WORD, "").replace(/[\s.,:;|/-]/g, "");
  return findDay(text) !== null && rest.length <= 2;
}

/* ------------------------------------------------------------------ times */

const MER = "(a\\.?m\\.?|p\\.?m\\.?)";
const SEP = "\\s*(?:-|–|—|to|until|till)\\s*";
const RANGE_4DIGIT = new RegExp(`(?<![\\d:.])([01]?\\d|2[0-3])([0-5]\\d)\\s*(?:hrs?)?${SEP}([01]?\\d|2[0-3])([0-5]\\d)\\s*(?:hrs?)?(?![\\d])`, "i");
const RANGE = new RegExp(
  `(?<![\\d:.])(\\d{1,2})(?:[:.h](\\d{2}))?\\s*${MER}?${SEP}(\\d{1,2})(?:[:.h](\\d{2}))?\\s*${MER}?(?![\\d])`,
  "i"
);
const SINGLE = new RegExp(`(?<![\\d:.])(\\d{1,2})(?:[:.](\\d{2}))\\s*${MER}?(?![\\d])|(?<![\\d:.])(\\d{1,2})\\s*${MER}(?![\\w])`, "i");

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (h: number, m: number) => `${pad(h)}:${pad(m)}`;

function isPm(mer?: string) {
  return !!mer && /^p/i.test(mer);
}

function to24(h: number, mer?: string) {
  if (!mer) return h;
  if (isPm(mer)) return h === 12 ? 12 : h + 12;
  return h === 12 ? 0 : h;
}

/** Classes rarely start before 7am, so a bare "2:00" almost certainly means 2pm. */
function guessDaytime(h: number) {
  return h >= 1 && h <= 6 ? h + 12 : h;
}

export function findTimeRange(text: string): (TimeRange & { match: string }) | null {
  const m4 = RANGE_4DIGIT.exec(text);
  if (m4) {
    const sh = Number(m4[1]);
    const eh = Number(m4[3]);
    if (sh <= 23 && eh <= 23) {
      return { start: hhmm(sh, Number(m4[2])), end: hhmm(eh, Number(m4[4])), match: m4[0] };
    }
  }
  const m = RANGE.exec(text);
  if (!m) return null;
  const [, sh, sm, smer, eh, em, emer] = m;
  // Need minutes or am/pm somewhere, otherwise "1-14" could be anything (weeks, pages…).
  if (!sm && !em && !smer && !emer) return null;
  let s = Number(sh);
  let e = Number(eh);
  if (s > 23 || e > 23) return null;
  let start: number;
  let end: number;
  if (emer && !smer) {
    end = to24(e, emer);
    // "2-4pm" → both pm; "11-1pm" → 11am to 1pm
    const s12 = s % 12;
    const e12 = e % 12;
    start = isPm(emer) && s12 <= e12 && s !== 12 ? to24(s, emer) : to24(s, isPm(emer) && s === 12 ? "pm" : "am");
  } else {
    start = smer ? to24(s, smer) : guessDaytime(s);
    end = emer ? to24(e, emer) : guessDaytime(e);
  }
  if (end <= start && !emer) end = e + 12 <= 23 ? e + 12 : end;
  s = start;
  e = end;
  return { start: hhmm(s, Number(sm || 0)), end: hhmm(e, Number(em || 0)), match: m[0] };
}

function findSingleTime(text: string): string | null {
  const m = SINGLE.exec(text);
  if (!m) return null;
  if (m[1] !== undefined) {
    const h = m[3] ? to24(Number(m[1]), m[3]) : guessDaytime(Number(m[1]));
    return h <= 23 ? hhmm(h, Number(m[2] || 0)) : null;
  }
  const h = to24(Number(m[4]), m[5]);
  return h <= 23 ? hhmm(h, 0) : null;
}

export function addMinutes(t: string, mins: number) {
  const [h, m] = t.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return hhmm(Math.floor(total / 60), total % 60);
}

/* ------------------------------------------------------------------ units */

const NOT_UNIT_PREFIX = new Set(
  "LH LT LR LAB LABS RM ROOM HALL BLK BLOCK TR CR SR PG BLDG BUILDING WING FLOOR LEVEL YEAR YR SEM SEMESTER WEEK WK GRP GROUP NO TEL PAGE PG FROM TO AND THE VENUE CLASS STAGE GATE".split(
    " "
  )
);
const CODE_RE = /\b([A-Za-z]{2,5})\s?[-_/]?\s?(\d{3,4}[A-Za-z]?)\b/g;

export function normCode(code: string) {
  return code.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

export function prettyCode(prefix: string, num: string) {
  return `${prefix.toUpperCase()} ${num.toUpperCase()}`;
}

/** Quick check used by the PDF extractor: does this text contain something shaped like a unit code? */
export function hasUnitCode(text: string, minPrefix = 2) {
  for (const m of text.matchAll(CODE_RE)) {
    if (m[1].length >= minPrefix && m[1] === m[1].toUpperCase() && !NOT_UNIT_PREFIX.has(m[1].toUpperCase())) return true;
  }
  return false;
}

interface UnitHit {
  code: string;
  unitId: string | null;
  name: string;
  match: string;
}

function findUnits(text: string, units: Unit[]): UnitHit[] {
  const hits: UnitHit[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(CODE_RE)) {
    const prefix = m[1].toUpperCase();
    if (NOT_UNIT_PREFIX.has(prefix)) continue;
    // "(SW101)" in brackets is a room, not a unit (unless it's one of your units).
    const before = text.slice(0, m.index).trimEnd();
    const after = text.slice((m.index ?? 0) + m[0].length).trimStart();
    if (before.endsWith("(") && after.startsWith(")") && !units.some((u) => normCode(u.code) === normCode(prettyCode(m[1], m[2])))) continue;
    // Lowercase prefixes are only trusted when they match a known unit.
    const code = prettyCode(m[1], m[2]);
    const known = units.find((u) => normCode(u.code) === normCode(code));
    if (!known && m[1] !== m[1].toUpperCase()) continue;
    if (seen.has(normCode(code))) continue;
    seen.add(normCode(code));
    hits.push({ code: known?.code ?? code, unitId: known?.id ?? null, name: known?.name ?? "", match: m[0] });
  }
  // Timetables that only print unit names, no codes. Never match headings ("BSc. Software Engineering 2.2").
  const lower = text.toLowerCase();
  const heading = /\b(?:b\.?\s?sc|bachelor|diploma|degree|programme|timetable|department|faculty|school\s+of|university|college|semester|year\s*\d)\b/i.test(text);
  for (const u of heading ? [] : units) {
    if (u.name.length >= 4 && lower.includes(u.name.toLowerCase()) && !hits.some((h) => h.unitId === u.id)) {
      hits.push({ code: u.code, unitId: u.id, name: u.name, match: u.name });
    }
  }
  return hits;
}

/* ------------------------------------------------------------------ venue / kind */

const VENUE_RE =
  /(?:\b[A-Z][A-Za-z]+ )?\b(?:LH|LT|LR|RM|Room|Hall|Lab|Laboratory|Theatre|Theater|Block|Blk|Auditorium|Studio|Complex|Venue)\b[\s:#-]*(?:[A-Z0-9][\w-]*)?(?:\s\d+\w*)?/i;

const ONLINE_RE = /\b(?:online|virtual|zoom|ms teams|microsoft teams|teams|google meet|g-?meet|webex|e-?learning|elearning)\b|meet\.google\.com|zoom\.us/i;
const URL_RE = /https?:\/\/[^\s|,;)]+/i;

function kindOf(text: string): SlotKind {
  if (/\b(?:lab|laboratory)\b/i.test(text) && !/\b(?:computer|networking|science)\s+lab\b/i.test(text)) return "Lab";
  if (/\btut(?:orial)?s?\b/i.test(text)) return "Tutorial";
  if (/\bprac(?:tical)?s?\b/i.test(text)) return "Practical";
  return "Lecture";
}

function clean(s: string) {
  return s
    .replace(/[()[\]{}]/g, " ")
    .replace(/\s*[|,;/·•]\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:.\-–]+|[\s:.\-–]+$/g, "")
    .trim();
}

function strip(text: string, parts: string[]) {
  let out = text;
  for (const p of parts) if (p) out = out.split(p).join(" ");
  return out;
}

const TITLES = "Dr|Prof|Professor|Mr|Mrs|Ms|Miss|Madam|Mdm|Eng|Tech|Rev|Fr|Sr|Pastor|Bishop|Imam|Sheikh|Mx|Hon";
const LECTURER_RE = new RegExp(
  `\\b(?:(?:${TITLES})\\.?\\s+){1,2}(?:[A-Z]\\.\\s*)*[A-Z](?:[a-z'’-]+|\\b)(?:\\s+(?:[A-Z]\\.\\s*)*[A-Z][a-z'’-]+){0,2}(?:\\s+[A-Z]\\.(?=\\s|$))?`
);
const NOT_A_NAME = /^(?:Lab|Laboratory|Hall|Room|Computer|Complex|Theatre|Block|Online|Zoom|Lecture|Tutorial|Practical|Science|Main|Networking|Maths|Venue)$/;

/** "Dr. Wanjiru Kamau" from a timetable cell (titles keep it from grabbing random capitalised words). */
export function findLecturer(text: string): string {
  const m = LECTURER_RE.exec(text);
  if (!m) return "";
  const words = m[0].split(/\s+/);
  const keep: string[] = [words[0]];
  for (const w of words.slice(1)) {
    if (NOT_A_NAME.test(w)) break;
    keep.push(w);
  }
  return keep.length > 1 ? keep.join(" ") : "";
}

/** "—", "-", "N/A", "TBA" in a venue column mean "no venue". */
const noPlaceholder = (v: string) => (/^(?:[-–—_.\s]*|n\/?a|none|tba|tbd|nil)$/i.test(v.trim()) ? "" : v);

const KIND_WORDS = /\b(?:lecture|lec|lab|tutorial|tut|practical|prac|class|session)s?\b\.?/gi;

/* ------------------------------------------------------------------ text → grid */

export function splitLine(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((c) => c.trim());
  if (line.includes("|")) return line.split("|").map((c) => c.trim()).filter(Boolean);
  if (/\S\s{2,}\S/.test(line)) return line.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
  if ((line.match(/,/g) || []).length >= 2) return line.split(",").map((c) => c.trim()).filter(Boolean);
  return [line.trim()];
}

export function textToGrid(text: string): Grid {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim())
    .map(splitLine);
}

/* ------------------------------------------------------------------ grid → rows */

interface Header {
  rowIndex: number;
  days: Map<number, DayIndex>;
  times: Map<number, TimeRange & { colEnd: string }>;
  venueCol: number;
  lecturerCol: number;
  nameCol: number;
}

function detectHeader(grid: Grid): Header | null {
  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const row = grid[r];
    const days = new Map<number, DayIndex>();
    const starts = new Map<number, TimeRange | string>();
    let venueCol = -1;
    let lecturerCol = -1;
    let nameCol = -1;
    row.forEach((cell, i) => {
      if (cell === SPAN) return;
      if (isDayOnly(cell)) days.set(i, findDay(cell)!);
      const range = findTimeRange(cell);
      if (range && cell.length < 30) starts.set(i, range);
      else {
        const single = cell.length < 14 ? findSingleTime(cell) : null;
        if (single) starts.set(i, single);
      }
      if (/^(?:venue|room|location|hall|place|lecture\s*hall)s?$/i.test(cell.trim())) venueCol = i;
      if (/lecturer|instructor|tutor|teacher|facilitator/i.test(cell)) lecturerCol = i;
      if (/^(?:unit|course|subject|module)?\s*(?:name|title)$/i.test(cell.trim())) nameCol = i;
    });
    if (days.size >= 2 || starts.size >= 2 || venueCol >= 0) {
      // Header times that only give a start ("8:00 | 9:00 | 10:00"): a class in one column gets the
      // default length; a merged cell spanning columns runs until the column after its last one.
      const cols = [...starts.keys()].sort((a, b) => a - b);
      const times = new Map<number, TimeRange & { colEnd: string }>();
      cols.forEach((c, k) => {
        const v = starts.get(c)!;
        if (typeof v !== "string") times.set(c, { ...v, colEnd: v.end });
        else {
          const next = starts.get(cols[k + 1]);
          const nextStart = next ? (typeof next === "string" ? next : next.start) : null;
          const colEnd = nextStart && nextStart > v ? nextStart : addMinutes(v, 60);
          times.set(c, { start: v, end: addMinutes(v, DEFAULT_CLASS_MINUTES), guessed: true, colEnd });
        }
      });
      return { rowIndex: r, days: days.size >= 2 ? days : new Map(), times: times.size >= 2 ? times : new Map(), venueCol, lecturerCol, nameCol };
    }
  }
  return null;
}

const BARE_KEYWORD = /^(?:lab|laboratory|hall|room|rm|venue|theatre|theater|block|blk|studio|complex)$/i;

function venueIn(text: string): string | null {
  const m = VENUE_RE.exec(text);
  if (!m) return null;
  const v = clean(m[0]);
  return v && !BARE_KEYWORD.test(v) ? m[0] : null;
}

/**
 * "CSC 3102\nSC 104": an unknown 2-letter "code" on a later line of a cell that already has a unit
 * is almost always a room, not a second class.
 */
function pruneVenueCodes(cell: string, hits: UnitHit[]) {
  if (hits.length < 2) return hits;
  const firstAt = cell.indexOf(hits[0].match);
  return hits.filter((h, k) => {
    if (k === 0 || h.unitId) return true;
    const at = cell.indexOf(h.match);
    const onLaterLine = cell.lastIndexOf("\n", at) > firstAt;
    if (!onLaterLine) return true;
    // A code alone on its own line under a class ("ADB202") is a room, whatever its length.
    const lineStart = cell.lastIndexOf("\n", at) + 1;
    const lineEnd = cell.indexOf("\n", at) === -1 ? cell.length : cell.indexOf("\n", at);
    const alone = cell.slice(lineStart, lineEnd).trim() === h.match.trim();
    return !(alone || h.code.split(" ")[0].length <= 2);
  });
}

function looksLikeVenue(text: string) {
  return !!venueIn(text) || (/\d/.test(text) && text.length <= 24);
}

export function parseGrid(grid: Grid, units: Unit[]): ParsedRow[] {
  const header = detectHeader(grid);
  const lecturers = units.map((u) => u.lecturer).filter(Boolean);
  const out: ParsedRow[] = [];
  let currentDay: DayIndex | null = null;
  let currentTime: TimeRange | null = null;
  let lastRowEntries = new Map<number, ParsedRow>();

  // Time-major grids label rows with a start time only ("8:00"); each runs until the next label.
  const rowStarts = new Map<number, string>();
  if (header?.days.size) {
    grid.forEach((row, r) => {
      if (r === header.rowIndex) return;
      const first = row.find((c) => c && c !== SPAN) ?? "";
      if (!findTimeRange(first) && first.length < 14) {
        const t = findSingleTime(first);
        if (t) rowStarts.set(r, t);
      }
    });
  }
  const rowLabelTime = (r: number): TimeRange | null => {
    const start = rowStarts.get(r);
    if (!start) return null;
    // Row labels can't tell how many rows a class spans, so use the default class length.
    return { start, end: addMinutes(start, DEFAULT_CLASS_MINUTES), guessed: true };
  };

  grid.forEach((rawRow, r) => {
    if (header && r === header.rowIndex) return;
    const row = rawRow.map((c) => (c === SPAN ? c : c.trim()));
    const texts = row.filter((c) => c && c !== SPAN);
    if (!texts.length) return;

    const unitCells = row
      // Never read unit codes out of the Venue or Lecturer columns ("ADB202" is a room).
      .map((cell, i) => ({
        i,
        cell,
        hits: cell === SPAN || i === header?.venueCol || i === header?.lecturerCol ? [] : pruneVenueCodes(cell, findUnits(cell, units)),
      }))
      .filter((c) => c.hits.length);

    const rowDayCell = row.findIndex((c) => c !== SPAN && findDay(c) !== null && (isDayOnly(c) || !findUnits(c, units).length));
    const rowDay = rowDayCell >= 0 ? findDay(row[rowDayCell]) : null;
    const rowTimeCell = row.findIndex((c) => c !== SPAN && !!findTimeRange(c));
    const singleCell = row.find((c) => c !== SPAN && c.length < 14 && !!findSingleTime(c));
    const rowTime: TimeRange | null =
      rowTimeCell >= 0
        ? findTimeRange(row[rowTimeCell])
        : (rowLabelTime(r) ??
          (singleCell ? { start: findSingleTime(singleCell)!, end: addMinutes(findSingleTime(singleCell)!, DEFAULT_CLASS_MINUTES), guessed: true } : null));

    if (!unitCells.length) {
      if (rowDay !== null) currentDay = rowDay;
      if (rowTime && header?.days.size) currentTime = rowTime;
      // Continuation line of a multi-line cell (e.g. venue printed under the unit code).
      if (rowDay === null && !rowTime) {
        row.forEach((cell, i) => {
          const entry = lastRowEntries.get(i);
          if (entry && cell && cell !== SPAN && !entry.venue && cell.length <= 40 && !lecturers.some((l) => cell.includes(l))) {
            entry.venue = clean(cell);
          }
        });
      }
      return;
    }

    if (rowDay !== null) currentDay = rowDay;
    if (rowTime && header?.days.size) currentTime = rowTime;
    const entries = new Map<number, ParsedRow>();
    const listLike = unitCells.length === 1;

    for (const { i, cell, hits } of unitCells) {
      const cellDay = findDay(strip(cell, hits.map((h) => h.match)));
      const day = cellDay ?? header?.days.get(i) ?? rowDay ?? currentDay;

      let time: TimeRange | null = findTimeRange(cell);
      if (!time && header?.times.has(i)) {
        const first = header.times.get(i)!;
        let last = first;
        let spans = false;
        for (let j = i + 1; row[j] === SPAN; j++) {
          spans = true;
          if (header.times.has(j)) last = header.times.get(j)!;
        }
        time = spans ? { start: first.start, end: last.colEnd } : { start: first.start, end: first.end, guessed: first.guessed };
      }
      time = time ?? rowTime ?? (header?.days.size ? currentTime : null);

      // Lecturer: from the cell, a "Lecturer" column, or (in list rows) another cell.
      const lecturerCell = header && header.lecturerCol >= 0 && row[header.lecturerCol] && row[header.lecturerCol] !== SPAN ? clean(row[header.lecturerCol]) : "";
      const lecturer = findLecturer(cell) || lecturerCell || (listLike ? texts.map(findLecturer).find(Boolean) ?? "" : "");

      // Leftover text in the unit's own cell (after removing code, name, day, time, lecturer).
      const timeMatch = findTimeRange(cell)?.match ?? "";
      const baseLeft = strip(cell, [timeMatch, ...lecturers, lecturer]).replace(DAY_WORD, " ");

      for (const hit of hits) {
        let left = strip(baseLeft, hits.map((h) => h.match));
        if (hit.name) left = strip(left, [hit.name]);
        let venue = "";
        let name = hit.name;

        const lines = left.split("\n").map(clean).filter(Boolean);
        if (lines.length > 1) {
          // Multi-line cell: the line that looks like a room is the venue, the rest is the name.
          const v = lines.find(looksLikeVenue) ?? lines[lines.length - 1];
          venue = v;
          if (!name) name = clean(lines.filter((l) => l !== v).join(" ").replace(KIND_WORDS, " "));
        } else {
          const paren = /\(([^)]+)\)/.exec(left);
          const venueMatch = venueIn(left);
          if (paren && looksLikeVenue(paren[1])) {
            venue = clean(paren[1]);
            left = left.replace(paren[0], " ");
          } else if (venueMatch) {
            venue = clean(venueMatch);
            left = left.replace(venueMatch, " ");
          }
          if (!name) name = clean(left.replace(KIND_WORDS, " "));
          else if (!venue && looksLikeVenue(clean(left))) venue = clean(left);
        }
        if (header && header.nameCol >= 0 && header.nameCol !== i && row[header.nameCol] && row[header.nameCol] !== SPAN && !hit.name) {
          name = clean(row[header.nameCol]);
        }

        // Venue from its own column, or from the remaining cells of a list-style row.
        if (!venue && header && header.venueCol >= 0 && row[header.venueCol] && row[header.venueCol] !== SPAN) {
          venue = clean(row[header.venueCol]);
        }
        if (!venue && listLike) {
          const others = row.filter(
            (c, k) =>
              k !== i &&
              c &&
              c !== SPAN &&
              k !== header?.lecturerCol &&
              k !== header?.nameCol &&
              !isDayOnly(c) &&
              !findTimeRange(c) &&
              !(c.length < 14 && findSingleTime(c)) &&
              !lecturers.some((l) => c.includes(l)) &&
              !(lecturer && c.includes(lecturer)) &&
              !/^(?:dr|prof|mr|mrs|ms|miss)\b\.?/i.test(c) &&
              c.length <= 40
          );
          const pick = others.find(looksLikeVenue) ?? others[others.length - 1];
          if (pick) venue = clean(pick);
        }

        const rowText = texts.join(" ");
        const link = URL_RE.exec(cell)?.[0] ?? URL_RE.exec(rowText)?.[0] ?? "";
        venue = noPlaceholder(venue);
        const online =
          !!link ||
          ONLINE_RE.test(cell) ||
          ONLINE_RE.test(venue) ||
          (listLike && row.some((c, k) => k !== i && c !== SPAN && c.length <= 40 && ONLINE_RE.test(c)));
        if (online) venue = "";

        const entry: ParsedRow = {
          id: uid(),
          include: day !== null && !!time,
          day,
          start: time?.start ?? "08:00",
          end: time?.end ?? addMinutes("08:00", DEFAULT_CLASS_MINUTES),
          endGuessed: !time || !!time.guessed,
          lecturer,
          group: "",
          weeks: "",
          code: hit.code,
          unitId: hit.unitId,
          name: name || hit.code,
          venue,
          kind: kindOf(cell),
          mode: online ? "online" : "physical",
          link,
          source: texts.join(" | "),
        };
        out.push(entry);
        entries.set(i, entry);
      }
    }
    lastRowEntries = entries;
  });

  // Drop duplicates (same unit, day and start).
  const seen = new Set<string>();
  return out
    .filter((e) => {
      const key = `${normCode(e.code)}|${e.day}|${e.start}|${e.group}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (a.day ?? 9) - (b.day ?? 9) || a.start.localeCompare(b.start));
}

export function parseText(text: string, units: Unit[]) {
  return parseGrid(textToGrid(text), units);
}

/* ================================================================== table-aware reading
 *
 * Used when the real table structure is known (PDF borders or Word tables): every class box is
 * one cell with its lines in order, so we can read each line by its role instead of guessing.
 */

const SUBJECT_WORDS = new Set(
  (
    "science sciences studies skills systems system engineering methods method computing programming introduction fundamentals foundations analysis " +
    "design management communication development mathematics maths math statistics networks network structures structure theory principles " +
    "applications application technology data information business economics law physics chemistry biology electronics architecture organization " +
    "organisation methodology discrete calculus algebra research project practical lab tutorial lecture seminar security databases database " +
    "software hardware web mobile graphics intelligence learning operating computer computers digital logic ethics english french kiswahili " +
    "entrepreneurship accounting finance marketing history geography literature education health human resource resources environmental " +
    "audit practice writing values knowledge innovation professionals concepts languages automata formal interaction administration " +
    "requirements numerical linear probability seminar attachment industrial programme program commerce leadership integrity foundations " +
    "and of for to in the & i ii iii iv"
  ).split(" ")
);

/** A word shaped like a name: capitalised, not a subject/room word, no "-tion"/"-ology"-style ending. */
const nameWord = (w: string) =>
  /^(?:[A-Z][a-z'’-]+|[A-Z]\.?)$/.test(w) &&
  !SUBJECT_WORDS.has(w.toLowerCase()) &&
  !NOT_A_NAME.test(w) &&
  !/(?:tion|sion|ment|ics|ity|ing|ence|ance|ogy|ism|ship|ness|ure|ical|ive|ies)$/.test(w);

/** "Erick Sika", "R Ombasa", "Kamau J.", "R Mutura/P Mumo"; with allowSingle also a bare surname ("Wanjala"). */
function personLike(text: string, allowSingle = false): boolean {
  const t = text.trim();
  if (/[/&,]/.test(t)) {
    const parts = t.split(/\s*[/&,]\s*/).filter(Boolean);
    return parts.length > 1 && parts.every((p) => personLike(p) || !!findLecturer(p));
  }
  if (!t || t.length > 40 || /\d/.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 4 || words.length < (allowSingle ? 1 : 2)) return false;
  if (words.length === 1 && (words[0].length < 3 || /\.$/.test(words[0]))) return false;
  return words.every(nameWord);
}

/** Who teaches when there's no name yet: "Tutorial Fellow", "Graduate Assistant", "TBA"… */
const STAFF_ROLE = /^(?:tutorial\s+fellow|graduate\s+assistant|teaching\s+assistant|lab(?:oratory)?\s+technician|technician|demonstrator|part[-\s]?time\s+lecturer|visiting\s+lecturer|tba|tbc|to\s+be\s+(?:announced|confirmed))$/i;

/** "Mr. Kirui / Ms. Faith Jepchumba", "Dr. A & Mr. B": several lecturers on one line, kept whole. */
function lecturerFromLine(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (/[/&]/.test(t)) {
    const parts = t.split(/\s*[/&]\s*/).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => !!findLecturer(p) || personLike(p))) return t;
  }
  return findLecturer(t) || t;
}

/* ---- groups: "GRP A: …", "OOP II - Grp A", "BIT A Ladies" ---- */
const GROUP_PREFIX = /^\s*(?:GRP|GROUP)\.?\s*([A-Z0-9]{1,2})\s*[:\-–—.)]\s*/i;
const GROUP_SUFFIX = /\s*(?:[-–—,(]\s*)?\b(?:GRP|GROUP)\.?\s*([A-Z0-9]{1,2})\b\)?\s*$/i;
const GENDER_GROUP = /\b(?:[A-Z]{2,5}\s+[A-Z]\s+)?(Ladies|Gents|Men|Women|Boys|Girls)\b/;
const groupLabel = (g: string) => (/^[A-Z0-9]{1,2}$/i.test(g) ? `Group ${g.toUpperCase()}` : g.charAt(0).toUpperCase() + g.slice(1).toLowerCase());

/** Clean a unit name but keep brackets and commas ("Programming II (Java)", "Leadership, Ethics…"). */
function cleanName(text: string) {
  return text
    .replace(/\(\s*(?:evening|morning|afternoon|weekend|day|night)(?:\s+(?:class|session))?\s*\)/gi, " ")
    .replace(KIND_WORDS, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,)])/g, "$1")
    .replace(/^[\s:.\-–,]+|[\s:.\-–,(]+$/g, "")
    .trim();
}

/** Room-ish text: "ADB202", "PF2L6", "LAB 4", "ADB LAB", "LH 2", "Hall B", "Venue: …". */
function roomLike(text: string) {
  const t = text.trim();
  if (!t || t.length > 28) return false;
  if (/^venue\s*[:-]/i.test(t)) return true;
  if (/^[A-Z]{1,6}\s?-?\d[A-Z0-9-]*$/.test(t)) return true; // ADB202, PF2L6, LH2
  if (/^(?:[A-Z]{2,6}\s+)?(?:LAB|LABS|HALL|ROOM|RM|LH|LT|LR|THEATRE|AUDITORIUM)(?:\s*[A-Z0-9-]{1,5})?$/i.test(t) && /[A-Z]{2}/.test(t)) return true;
  return !!venueIn(t) && clean(t).split(" ").length <= 4;
}

const CODE_START = /^[^A-Za-z0-9]*([A-Za-z]{2,5})\s?[-_/]?\s?(\d{3,4}[A-Za-z]?)\b\s*([:\-–—.)]?)\s*(.*)$/;

interface CodeLine {
  code: string;
  unitId: string | null;
  knownName: string;
  rest: string;
  strong: boolean;
  bare: boolean;
}

function codeAtStart(text: string, units: Unit[]): CodeLine | null {
  const m = CODE_START.exec(text);
  if (!m) return null;
  // "(SW101)" is a room in brackets, not a unit.
  if (/^\s*\(/.test(text) && /^\s*\([^)]*\)\s*$/.test(text.slice(0, text.indexOf(m[2]) + m[2].length + 2)) && !units.some((u) => normCode(u.code) === normCode(prettyCode(m[1], m[2])))) return null;
  if (NOT_UNIT_PREFIX.has(m[1].toUpperCase())) return null;
  const code = prettyCode(m[1], m[2]);
  const known = units.find((u) => normCode(u.code) === normCode(code));
  if (!known && m[1] !== m[1].toUpperCase()) return null;
  const rest = m[4].trim();
  return {
    code: known?.code ?? code,
    unitId: known?.id ?? null,
    knownName: known?.name ?? "",
    rest,
    // "SCS113: Comp Org", a known unit, or a code followed by words.
    strong: !!known || /[:\-–—]/.test(m[3]) || /[A-Za-z]{3,}/.test(rest),
    bare: !rest,
  };
}

export interface CellClass {
  code: string;
  unitId: string | null;
  name: string;
  lecturer: string;
  venue: string;
  mode: ClassMode;
  link: string;
  kind: SlotKind;
  time: TimeRange | null;
  day: DayIndex | null;
  group: string;
}

const isTimeOrDayLine = (t: string) => {
  const r = findTimeRange(t);
  return (r && clean(t.replace(r.match, "")).length <= 3) || isDayOnly(t) || (t.length < 14 && !!findSingleTime(t) && !/[a-z]{3,}/i.test(t.replace(/\b[ap]\.?m\.?\b/gi, "")));
};

/** Read one table cell (a class box) into its class(es). */
export function readCell(lines: { text: string; bold: boolean }[], units: Unit[]): CellClass[] {
  // Pull group labels off the lines first: "GRP A: SEN 2203" → group A; "BIT A Ladies Language Lab" → Ladies.
  const lineGroup: string[] = [];
  const L = lines
    .map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), bold: l.bold }))
    .filter((l) => l.text)
    .map((l, i) => {
      let text = l.text;
      const gp = GROUP_PREFIX.exec(text);
      if (gp) {
        lineGroup[i] = groupLabel(gp[1]);
        text = text.slice(gp[0].length);
      }
      const gg = GENDER_GROUP.exec(text);
      if (gg) {
        lineGroup[i] = lineGroup[i] ?? groupLabel(gg[1]);
        text = clean(text.replace(gg[0], " ")) || "";
      }
      return { text, bold: l.bold, grouped: !!gp };
    });
  const Lf = L.filter((l) => l.text);
  if (!Lf.length) return [];
  const boldUseful = Lf.some((l) => l.bold) && !Lf.every((l) => l.bold);
  const whole = Lf.map((l) => l.text).join("\n");
  const nameLike = (t?: string) => !!t && /[a-z]{3,}/.test(t) && !personLike(t) && !roomLike(t) && !codeAtStart(t, units) && !findLecturer(t);

  const starts: (CodeLine & { i: number; group: string })[] = [];
  L.forEach((l, i) => {
    if (!l.text) return;
    const c = codeAtStart(l.text, units);
    if (!c) return;
    // A code line further down is a venue ("ADB202" under a class), unless it starts a second class:
    // it carries a group label, or the next line reads like a unit name.
    const nextText = L.slice(i + 1).find((x) => x.text)?.text;
    const startsClass = l.grouped || !!c.unitId || nameLike(nextText) || (!c.bare && c.strong && !(boldUseful && l.bold));
    if (i > 0 && !startsClass) return;
    starts.push({ ...c, i, group: lineGroup[i] ?? "" });
  });

  // Codes not at the start of a line, or timetables that only print unit names: inline reading.
  if (!starts.length) {
    const hits = findUnits(whole.replace(/\n/g, " "), units).filter((h) => !roomLike(h.match) || !!h.unitId);
    return hits.map((h) => ({ ...inlineClass(whole.replace(/\n/g, " "), h, hits, units), group: lineGroup.find(Boolean) ?? "" }));
  }

  return starts.map((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1].i : L.length;
    const body = L.slice(s.i + 1, end).filter((l) => l.text && !isTimeOrDayLine(l.text));
    const blockText = L.slice(s.i, end).map((l) => l.text).join(" ");
    const blockGroup = s.group || lineGroup.slice(s.i, end).find(Boolean) || "";
    // A one-line box carries everything on that line; in a multi-line box the first line is just code + name.
    const first = body.length ? nameLineOnly(s.rest) : splitInline(s.rest);

    let venueIdx = -1;
    for (let j = body.length - 1; j >= 0; j--) {
      const l = body[j];
      if ((boldUseful && l.bold) || roomLike(l.text) || ONLINE_RE.test(l.text) || URL_RE.test(l.text)) {
        venueIdx = j;
        break;
      }
    }
    let lectIdx = body.findIndex((l, j) => j !== venueIdx && (!!findLecturer(l.text) || STAFF_ROLE.test(l.text)));
    if (lectIdx < 0) {
      // No title ("Erick Sika", "R Ombasa"): a person-looking line just above or just below the venue,
      // or the last line.
      const cands = venueIdx >= 0 ? [venueIdx + 1, venueIdx - 1] : [body.length - 1];
      // When the code line carries no name ("HED 2101" alone), the first line below it is the name.
      const firstPossible = s.rest || s.knownName ? 0 : 1;
      lectIdx = cands.find((j) => j >= firstPossible && j < body.length && personLike(body[j].text)) ?? -1;
      // A bare surname ("Wanjala") right above the venue, after at least one name line.
      if (lectIdx < 0 && venueIdx >= 1 && venueIdx - 1 >= Math.max(firstPossible, 1) && personLike(body[venueIdx - 1].text, true)) lectIdx = venueIdx - 1;
    }
    // Lecturer printed last with no recognisable room after it: the line just above is the venue
    // ("Computing Fundamentals / STM F1 02 / R Ombasa").
    if (venueIdx < 0 && lectIdx >= 1 && lectIdx === body.length - 1 && weakVenue(body[lectIdx - 1].text)) venueIdx = lectIdx - 1;
    const nameEnd = Math.min(lectIdx >= 0 ? lectIdx : Infinity, venueIdx >= 0 ? venueIdx : Infinity, body.length);
    const nameParts = [s.knownName || first.name, ...(s.knownName ? [] : body.slice(0, nameEnd).map((l) => l.text))];
    // "Economics STM-B" + "F2-01": a block code stuck to the end of the name belongs to the venue.
    let venuePrefix = "";
    if (!s.knownName && venueIdx >= 0 && nameParts.length) {
      const last = nameParts[nameParts.length - 1];
      const venueLine = body[venueIdx].text.trim();
      // "Economics STM-B" + "F2-01", or "Gents STM" + "B F5 05" (the room name was wrapped).
      const m = /(?:^|\s)([A-Z]{2,6}-[A-Z0-9]{1,3})$/.exec(last) ?? (/^[A-Z]\s/.test(venueLine) ? /(?:^|\s)([A-Z]{2,6})$/.exec(last) : null);
      if (m) {
        nameParts[nameParts.length - 1] = last.slice(0, m.index);
        venuePrefix = m[1] + " ";
      }
    }
    const lecturer = noPlaceholder(lectIdx >= 0 ? lecturerFromLine(body[lectIdx].text) : first.lecturer);
    // "Mr. Rotich SW101": a room printed on the lecturer's line.
    let inlineRoom = "";
    if (venueIdx < 0 && lectIdx >= 0) {
      const restOfLine = clean(body[lectIdx].text.replace(lecturer, " "));
      if (restOfLine && (roomLike(restOfLine) || weakVenue(restOfLine))) inlineRoom = restOfLine;
    }
    let venue = noPlaceholder(venueIdx >= 0 ? venuePrefix + clean(body[venueIdx].text.replace(/^venue\s*[:-]\s*/i, "")) : inlineRoom || first.venue);
    const link = URL_RE.exec(blockText)?.[0] ?? "";
    const online = !!link || ONLINE_RE.test(venue) || ONLINE_RE.test(blockText);
    if (online) venue = "";
    return {
      code: s.code,
      unitId: s.unitId,
      name: cleanName(nameParts.join(" ").replace(GROUP_SUFFIX, "")) || s.code,
      lecturer,
      venue,
      mode: online ? "online" : "physical",
      link,
      // Class type from the unit's own lines, not the room ("LAB 4" is a place, not a lab class).
      kind: kindOf([s.rest, ...body.filter((_, j) => j !== venueIdx && j !== lectIdx).map((l) => l.text)].join(" ")),
      time: findTimeRange(blockText),
      day: findDay(L.slice(s.i, end).filter((l) => isDayOnly(l.text)).map((l) => l.text).join(" ")),
      group: blockGroup || (GROUP_SUFFIX.exec(nameParts.join(" "))?.[1] ? groupLabel(GROUP_SUFFIX.exec(nameParts.join(" "))![1]) : ""),
    };
  });
}

function nameLineOnly(text: string): { name: string; lecturer: string; venue: string } {
  let rest = text;
  const tr = findTimeRange(rest);
  if (tr) rest = rest.replace(tr.match, " ");
  const lecturer = findLecturer(rest);
  if (lecturer) rest = rest.replace(lecturer, " ");
  return { name: clean(rest), lecturer, venue: "" };
}

const NOT_A_CLASS = /\b(?:lunch|break|tea|recess|free|chapel|devotion|prayers?|no\s+class(?:es)?|reserved|cats?|make-?ups?|exams?|examinations?|revision|assembly)\b/i;
const OPTIONAL_ACTIVITY = /\b(?:sports?|clubs?|games|societ(?:y|ies)|co-?curricular)\b/i;

/** A class box with no unit code: make a stand-in code from its name ("Maisha Program 1" → "MAISHA 1"). */
function codelessClass(lines: { text: string; bold: boolean }[]): { cls: CellClass; include: boolean } | null {
  const L = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text && !isTimeOrDayLine(l.text));
  if (!L.length) return null;
  const all = L.map((l) => l.text).join(" ");
  if (NOT_A_CLASS.test(all) || !/[A-Za-z]{3,}/.test(all)) return null;
  const fake = [{ text: "XXX 000: placeholder", bold: false }, ...L];
  const k = readCell(fake, [])[0];
  const name = clean(k.name.replace(/^placeholder\s*/i, "")) || clean(L[0].text);
  const words = name.split(/[\s/]+/).filter(Boolean);
  const num = /\b(\d+|I{1,3}|IV)\b/.exec(name)?.[1];
  const code = `${words[0].replace(/[^A-Za-z]/g, "").slice(0, 8).toUpperCase()}${num ? ` ${num}` : ""}`;
  // "SPORTS CLUBS" → "Sports Clubs" (all-caps notes read like shouting in the app).
  const tidy = /[a-z]/.test(name) ? name : name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return { cls: { ...k, code, unitId: null, name: tidy }, include: !OPTIONAL_ACTIVITY.test(all) };
}

/** "STM F1 02", "OVB SHABA", "F2-01": room-ish enough when its position says it's the venue. */
function weakVenue(text: string) {
  const t = text.trim();
  if (!t || t.length > 32 || personLike(t)) return false;
  if (roomLike(t) || ONLINE_RE.test(t) || /\d/.test(t)) return true;
  const letters = t.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && letters.replace(/[^A-Z]/g, "").length / letters.length >= 0.7;
}

/** "Data Structures (LH 4) Dr. X" → name / venue / lecturer, all on one line. */
function splitInline(text: string): { name: string; lecturer: string; venue: string } {
  let rest = text;
  const tr = findTimeRange(rest);
  if (tr) rest = rest.replace(tr.match, " ");
  const lecturer = findLecturer(rest);
  if (lecturer) rest = rest.replace(lecturer, " ");
  let venue = "";
  const paren = /\(([^)]+)\)/.exec(rest);
  if (paren && looksLikeVenue(paren[1])) {
    venue = clean(paren[1]);
    rest = rest.replace(paren[0], " ");
  } else {
    const v = venueIn(rest);
    if (v) {
      venue = clean(v);
      rest = rest.replace(v, " ");
    } else {
      const tail = /\s([A-Z]{1,6}\s?-?\d[A-Z0-9-]*)\s*$/.exec(rest);
      if (tail) {
        venue = tail[1];
        rest = rest.slice(0, tail.index);
      }
    }
  }
  return { name: clean(rest.replace(DAY_WORD, " ")), lecturer, venue };
}

function inlineClass(text: string, hit: UnitHit, hits: UnitHit[], units: Unit[]): CellClass {
  void units;
  const parts = splitInline(strip(text, hits.map((h) => h.match)));
  const link = URL_RE.exec(text)?.[0] ?? "";
  const online = !!link || ONLINE_RE.test(text);
  return {
    code: hit.code,
    unitId: hit.unitId,
    name: hit.name || clean(parts.name.replace(KIND_WORDS, " ")) || hit.code,
    lecturer: parts.lecturer,
    venue: online ? "" : parts.venue,
    mode: online ? "online" : "physical",
    link,
    kind: kindOf(parts.venue ? strip(text, [parts.venue]) : text),
    time: findTimeRange(text),
    day: null,
    group: "",
  };
}

/** Read a rebuilt table. Returns null when it doesn't look like a timetable we understand. */
export function parseTable(table: Table, units: Unit[]): ParsedRow[] | null {
  const at = (r: number, c: number) => table.cells.find((x) => x.r0 <= r && r <= x.r1 && x.c0 <= c && c <= x.c1);
  const textAt = (r: number, c: number) => {
    const cell = at(r, c);
    return cell ? cellText(cell).replace(/\n/g, " ").trim() : "";
  };
  type Slot = { start: string; end: string | null };
  const timeOf = (t: string): Slot | null => {
    const r = findTimeRange(t);
    if (r && t.length < 40) return { start: r.start, end: r.end };
    // In a time column/row, bare hours are times too: "8–9", "1–2", "12–1 pm".
    const b = /^\s*(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)?\s*$/i.exec(t);
    if (b) {
      const s0 = Number(b[1]);
      const e0 = Number(b[2]);
      if (s0 <= 24 && e0 <= 24) {
        const pm = !!b[3] && /^p/i.test(b[3]);
        let e = b[3] ? (pm ? (e0 === 12 ? 12 : e0 + 12) : e0 === 12 ? 0 : e0) : guessDaytime(e0);
        const st = pm && s0 % 12 <= e0 % 12 && s0 !== 12 ? s0 + 12 : b[3] ? s0 : guessDaytime(s0);
        if (st === 12 && e < 12) e += 12;
        if (e <= st) e += 12;
        if (st <= 23 && e <= 24) return { start: hhmm(st, 0), end: hhmm(Math.min(e, 23), e > 23 ? 59 : 0) };
      }
    }
    const s = t.length < 16 ? findSingleTime(t) : null;
    return s ? { start: s, end: null } : null;
  };
  /** Labels down a column / across a row only go forwards in time: fix "1–2" read too early. */
  const monotonic = (labels: Map<number, Slot>) => {
    let prev = -1;
    for (const k of [...labels.keys()].sort((a, b) => a - b)) {
      const v = labels.get(k)!;
      let st = Number(v.start.slice(0, 2));
      let en = v.end ? Number(v.end.slice(0, 2)) : null;
      while (st < prev && st + 12 <= 23) {
        st += 12;
        if (en !== null) en += 12;
      }
      if (st !== Number(v.start.slice(0, 2))) labels.set(k, { start: hhmm(st, Number(v.start.slice(3))), end: en === null ? null : hhmm(Math.min(en, 23), Number(v.end!.slice(3))) });
      prev = st;
    }
  };

  // Find the header row (days or times across) and header column (times or days down).
  for (let hr = 0; hr < Math.min(4, table.rows - 1); hr++) {
    for (let hc = 0; hc < Math.min(3, table.cols - 1); hc++) {
      const colDay = new Map<number, DayIndex>();
      const colTime = new Map<number, Slot>();
      for (let c = hc + 1; c < table.cols; c++) {
        const t = textAt(hr, c);
        if (isDayOnly(t)) colDay.set(c, findDay(t)!);
        else {
          const s = timeOf(t);
          if (s) colTime.set(c, s);
        }
      }
      const rowDay = new Map<number, DayIndex>();
      const rowTime = new Map<number, Slot>();
      for (let r = hr + 1; r < table.rows; r++) {
        const t = textAt(r, hc);
        if (isDayOnly(t)) rowDay.set(r, findDay(t)!);
        else {
          const s = timeOf(t);
          if (s) rowTime.set(r, s);
        }
      }
      monotonic(rowTime);
      monotonic(colTime);
      const timeMajor = colDay.size >= 2 && rowTime.size >= 2;
      const dayMajor = rowDay.size >= 2 && colTime.size >= 2;
      if (!timeMajor && !dayMajor) continue;

      // Start of a span = its first label; end = last label's end, else the next label's start.
      const span = (labels: Map<number, Slot>, a: number, b: number): (TimeRange & { guessed?: boolean }) | null => {
        let first: Slot | undefined;
        for (let i = a; i <= b && !first; i++) first = labels.get(i);
        if (!first) return null;
        let last: Slot | undefined;
        let lastIdx = b;
        for (let i = b; i >= a && !last; i--) {
          last = labels.get(i);
          lastIdx = i;
        }
        if (last?.end) return { start: first.start, end: last.end };
        const next = [...labels.entries()].filter(([i]) => i > lastIdx).sort((p, q) => p[0] - q[0])[0];
        if (next) return { start: first.start, end: next[1].start };
        return { start: first.start, end: addMinutes(last!.start, DEFAULT_CLASS_MINUTES), guessed: true };
      };

      // Some timetables split one class over boxes stacked inside a day's band of rows (code on top,
      // name + venue in the middle, lecturer below). Boxes in the same day band whose time spans
      // overlap are one class: merge them, top to bottom, before reading.
      const content = table.cells
        .filter((c) => c.r0 > hr && c.c0 > hc && c.lines.length)
        .sort((a, b) => (timeMajor ? a.c0 - b.c0 || a.r0 - b.r0 : a.r0 - b.r0 || a.c0 - b.c0));
      const bandOf = (c: TableCell) => (timeMajor ? at(hr, c.c0) : at(c.r0, hc));
      const groups: { band: TableCell | undefined; r0: number; r1: number; c0: number; c1: number; cells: TableCell[] }[] = [];
      for (const c of content) {
        const band = bandOf(c);
        const g = groups.find(
          (x) => x.band === band && (timeMajor ? c.r0 <= x.r1 && c.r1 >= x.r0 : c.c0 <= x.c1 && c.c1 >= x.c0)
        );
        if (g) {
          g.cells.push(c);
          g.r0 = Math.min(g.r0, c.r0);
          g.r1 = Math.max(g.r1, c.r1);
          g.c0 = Math.min(g.c0, c.c0);
          g.c1 = Math.max(g.c1, c.c1);
        } else groups.push({ band, r0: c.r0, r1: c.r1, c0: c.c0, c1: c.c1, cells: [c] });
      }

      const out: ParsedRow[] = [];
      for (const g of groups) {
        const ordered = [...g.cells].sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
        const lines = ordered.flatMap((c) => c.lines);
        const source = ordered.map((c) => cellText(c).replace(/\n/g, " | ")).join(" | ");
        const day = timeMajor ? colDay.get(g.c0) ?? null : rowDay.get(g.r0) ?? null;
        const slot = timeMajor ? span(rowTime, g.r0, g.r1) : span(colTime, g.c0, g.c1);
        let classes = readCell(lines, units);
        let include = true;
        if (!classes.length) {
          // No unit code at all ("Maisha Program 1", "SPORTS/CLUBS"): still a class, or a lunch-type note.
          const k = codelessClass(lines);
          if (!k) continue;
          classes = [k.cls];
          include = k.include;
        }
        for (const k of classes) {
          const time = k.time ?? slot;
          out.push({
            id: uid(),
            include: include && (k.day ?? day) !== null && !!time,
            day: k.day ?? day,
            start: time?.start ?? "08:00",
            end: time?.end ?? addMinutes("08:00", DEFAULT_CLASS_MINUTES),
            endGuessed: !time || !!(time as { guessed?: boolean }).guessed,
            code: k.code,
            unitId: k.unitId,
            name: k.name,
            venue: k.venue,
            kind: k.kind,
            mode: k.mode,
            link: k.link,
            lecturer: k.lecturer,
            group: k.group,
            weeks: "",
            source,
          });
        }
      }
      return out;
    }
  }

  // A list ("Day | Time | Unit code | Unit name | Lecturer | Venue"): read row by row by column role.
  for (let hr = 0; hr < Math.min(4, table.rows - 1); hr++) {
    const roles = new Map<number, string>();
    for (let c = 0; c < table.cols; c++) {
      const t = textAt(hr, c).toLowerCase();
      if (/^day/.test(t)) roles.set(c, "day");
      else if (/^(?:start|from|begins?)/.test(t)) roles.set(c, "start");
      else if (/^(?:end|finish|until|to$)/.test(t)) roles.set(c, "end");
      else if (/^(?:time|period|hours?)/.test(t)) roles.set(c, "time");
      else if (/^weeks?|week\s*(?:no|numbers?)/.test(t)) roles.set(c, "weeks");
      else if (/venue|room|location|hall|class\s*room/.test(t)) roles.set(c, "venue");
      else if (/lecturer|instructor|tutor|teacher|facilitator|staff/.test(t)) roles.set(c, "lecturer");
      else if (/activity|type|session|class\s*type|mode/.test(t)) roles.set(c, "activity");
      else if (/(?:unit|course|subject|module)?\s*(?:name|title)/.test(t) && !/code/.test(t)) roles.set(c, "name");
      else if (/code|unit|course|subject|module/.test(t)) roles.set(c, "unit");
    }
    const has = (role: string) => [...roles.values()].includes(role);
    if (!has("day") || !(has("time") || has("start")) || !(has("unit") || has("name"))) continue;
    const col = (role: string) => [...roles.entries()].find(([, v]) => v === role)?.[0] ?? -1;
    const out: ParsedRow[] = [];
    let carryDay: DayIndex | null = null;
    for (let r = hr + 1; r < table.rows; r++) {
      const day: DayIndex | null = findDay(textAt(r, col("day"))) ?? carryDay;
      carryDay = day;
      let time: (TimeRange & { guessed?: boolean }) | null = null;
      if (has("start")) {
        const st = findSingleTime(textAt(r, col("start"))) ?? findTimeRange(textAt(r, col("start")))?.start ?? null;
        const en = col("end") >= 0 ? findSingleTime(textAt(r, col("end"))) ?? findTimeRange(textAt(r, col("end")))?.end ?? null : null;
        if (st) time = en && en > st ? { start: st, end: en } : { start: st, end: addMinutes(st, DEFAULT_CLASS_MINUTES), guessed: true };
      } else {
        const tt = textAt(r, col("time"));
        const tr = findTimeRange(tt);
        const single = !tr ? findSingleTime(tt) : null;
        time = tr ?? (single ? { start: single, end: addMinutes(single, DEFAULT_CLASS_MINUTES), guessed: true } : null);
      }
      const unitCell = col("unit") >= 0 ? at(r, col("unit")) : col("name") >= 0 ? at(r, col("name")) : undefined;
      if (!unitCell) continue;
      const nameCol = col("name") >= 0 && col("name") !== col("unit") ? textAt(r, col("name")) : "";
      const activity = col("activity") >= 0 ? textAt(r, col("activity")) : "";
      const classes = readCell(unitCell.lines.map((l) => ({ ...l, bold: false })), units);
      for (const k of classes) {
        const venueText = col("venue") >= 0 ? textAt(r, col("venue")) : "";
        const venueClean = noPlaceholder(venueText);
        const online = !!k.link || k.mode === "online" || ONLINE_RE.test(venueClean);
        const groupMatch = GROUP_SUFFIX.exec(activity) ?? GROUP_SUFFIX.exec(nameCol);
        out.push({
          id: uid(),
          include: day !== null && !!time,
          day,
          start: time?.start ?? "08:00",
          end: time?.end ?? addMinutes("08:00", DEFAULT_CLASS_MINUTES),
          endGuessed: !time || !!time.guessed,
          code: k.code,
          unitId: k.unitId,
          name: k.unitId ? k.name : cleanName((nameCol || k.name).replace(GROUP_SUFFIX, "")),
          venue: online ? "" : venueClean || k.venue,
          kind: kindOf(`${activity} ${cellText(unitCell)} ${nameCol}`),
          mode: online ? "online" : "physical",
          link: k.link || (URL_RE.exec(venueText)?.[0] ?? ""),
          lecturer: noPlaceholder((col("lecturer") >= 0 ? textAt(r, col("lecturer")) : "") || k.lecturer),
          group: groupMatch ? groupLabel(groupMatch[1]) : k.group,
          weeks: col("weeks") >= 0 ? textAt(r, col("weeks")).replace(/\s+/g, " ").trim() : "",
          source: Array.from({ length: table.cols }, (_, c) => textAt(r, c)).join(" | "),
        });
      }
    }
    return out;
  }
  return null;
}

/** Read every rebuilt table; tables we don't recognise fall back to the line-based reader. */
export function parseTables(tables: Table[], units: Unit[]): ParsedRow[] {
  const rows: ParsedRow[] = [];
  for (const t of tables) rows.push(...(parseTable(t, units) ?? parseGrid(tableToGrid(t, SPAN), units)));
  return dedupeRows(rows);
}

/** Drop duplicates (same unit, day and start) and sort by day and time. */
export function dedupeRows(rows: ParsedRow[]): ParsedRow[] {
  const seen = new Set<string>();
  return rows
    .filter((e) => {
      const key = `${normCode(e.code)}|${e.day}|${e.start}|${e.group}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (a.day ?? 9) - (b.day ?? 9) || a.start.localeCompare(b.start));
}

/**
 * One name for a unit seen with several ("Maisha Program 1 ICS A Ladies" / "… ICS A Gents"):
 * the words they all start with, otherwise the longest.
 */
export function unitNameFrom(names: string[]): string {
  const list = names.map((n) => n.trim()).filter(Boolean);
  if (!list.length) return "";
  const norm = (n: string) => n.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (list.every((n) => norm(n) === norm(list[0]))) return list.reduce((a, b) => (norm(b) === b.toLowerCase() && b.length <= a.length ? b : a), list[0]);
  // Names that differ only by a group label ("… ICS A Ladies" / "… ICS A Gents"): the shared words.
  const split = list.map((n) => n.split(/\s+/));
  const common: string[] = [];
  for (let i = 0; split.every((w) => i < w.length && w[i].toLowerCase() === split[0][i].toLowerCase()); i++) common.push(split[0][i]);
  while (common.length > 1 && /^(?:[A-Z]{1,4}|[A-Z]\d?)$/.test(common[common.length - 1])) common.pop();
  const prefix = common.join(" ").replace(/[\s(–-]+$/, "");
  if (prefix.length >= 4 && !list.some((n) => norm(n) === norm(prefix))) return prefix;
  // Otherwise the most frequent name, then the longest (the full form over an abbreviation).
  const count = new Map<string, number>();
  list.forEach((n) => count.set(norm(n), (count.get(norm(n)) ?? 0) + 1));
  return [...list].sort((a, b) => (count.get(norm(b)) ?? 0) - (count.get(norm(a)) ?? 0) || b.length - a.length)[0];
}
