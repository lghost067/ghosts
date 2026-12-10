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
    // Lowercase prefixes are only trusted when they match a known unit.
    const code = prettyCode(m[1], m[2]);
    const known = units.find((u) => normCode(u.code) === normCode(code));
    if (!known && m[1] !== m[1].toUpperCase()) continue;
    if (seen.has(normCode(code))) continue;
    seen.add(normCode(code));
    hits.push({ code: known?.code ?? code, unitId: known?.id ?? null, name: known?.name ?? "", match: m[0] });
  }
  // Timetables that only print unit names, no codes.
  const lower = text.toLowerCase();
  for (const u of units) {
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

const LECTURER_RE = /\b(?:Dr|Prof|Professor|Mr|Mrs|Ms|Miss|Madam|Mdm|Eng)\.?\s+(?:[A-Z]\.\s*)*[A-Z][a-z'’-]+(?:\s+(?:[A-Z]\.\s*)*[A-Z][a-z'’-]+){0,2}/;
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
    return !(onLaterLine && h.code.split(" ")[0].length <= 2);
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
      .map((cell, i) => ({ i, cell, hits: cell === SPAN ? [] : pruneVenueCodes(cell, findUnits(cell, units)) }))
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
      const key = `${normCode(e.code)}|${e.day}|${e.start}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (a.day ?? 9) - (b.day ?? 9) || a.start.localeCompare(b.start));
}

export function parseText(text: string, units: Unit[]) {
  return parseGrid(textToGrid(text), units);
}
