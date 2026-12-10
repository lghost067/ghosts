/**
 * Timetable import tests: runs the fixture timetables through the same extraction + parsing code
 * the app uses, and checks every class. Usage:
 *   npm run test:import                 # all fixtures in test/fixtures
 *   npm run test:import -- my-file.pdf  # also print what a file of your own produces (no checks)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import mammoth from "mammoth";
import { DOMParser } from "linkedom";
import { extractDocxHtml, extractPdfDocument, type Extracted } from "../lib/extract";
import { dedupeRows, parseGrid, parseTables, type ParsedRow } from "../lib/parser";
import type { OpCodes } from "../lib/table";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures");

type Expect = {
  day: number;
  start: string;
  end: string;
  code: string;
  name?: string;
  lecturer?: string;
  venue?: string;
  group?: string;
  weeks?: string;
  kind?: string;
};
const messy: Expect[] = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8"));
const v = (day: number, start: string, end: string, code: string, venue: string, name?: string): Expect => ({ day, start, end, code, venue, name });
const CASES: { file: string; expect: Expect[] }[] = [
  { file: "messy-grid.pdf", expect: messy },
  { file: "messy-grid-nobold.pdf", expect: messy },
  { file: "messy-grid.docx", expect: messy },
  { file: "day-major.pdf", expect: messy },
  { file: "list.pdf", expect: messy },
  { file: "list-borderless.pdf", expect: messy },
  {
    // One class = 3 stacked boxes in a day's band (code / name + venue / lecturer), "8.15" times,
    // lecturers as initials printed under the venue, classes without a unit code.
    file: "stacked-day-major.pdf",
    expect: [
      { day: 0, start: "08:15", end: "10:15", code: "ICS 1101", name: "Computing Fundamentals", lecturer: "K Wanjala", venue: "QTB F1 02" },
      { day: 0, start: "12:15", end: "14:15", code: "ICS 1103", name: "Differential Calculus", lecturer: "L Achieng", venue: "QTB-B -B 02" },
      { day: 0, start: "14:15", end: "16:15", code: "ICS 1102", name: "Introduction to Programming", lecturer: "B Kariuki", venue: "QTBB B 03" },
      { day: 1, start: "10:15", end: "12:15", code: "HED 2101", name: "Philosophical Anthropology", lecturer: "N Mwende", venue: "XYZ HALL" },
      { day: 1, start: "12:15", end: "13:15", code: "ICS 1105", name: "Fundamentals of Economics", lecturer: "T Odera", venue: "QTB-B F2-01" },
      { day: 1, start: "14:15", end: "15:15", code: "MAISHA 1", lecturer: "S Njeri", venue: "Language Lab" },
      { day: 2, start: "10:15", end: "12:15", code: "ICS 1102", name: "Introduction to Programming", lecturer: "B Kariuki", venue: "QTB B F5 02" },
      { day: 2, start: "12:15", end: "13:15", code: "HED 1102", name: "Communication Skills 1", lecturer: "C Kibet", venue: "QTB B B 03" },
      { day: 2, start: "14:15", end: "15:15", code: "HED 2101", name: "Philosophical Anthropology", lecturer: "N Mwende", venue: "QTB B F5 01" },
      { day: 2, start: "16:15", end: "17:15", code: "ICS 1104", name: "Discrete Mathematics", lecturer: "D Auma", venue: "ABC 1" },
      { day: 3, start: "08:15", end: "10:15", code: "HED 1102", name: "Communication Skills 1", lecturer: "C Kibet", venue: "QTB B F1 04" },
      { day: 3, start: "10:15", end: "11:15", code: "ICS 1103", name: "Differential Calculus", lecturer: "L Achieng", venue: "QTB F5 01" },
      { day: 3, start: "12:15", end: "13:15", code: "MAISHA 1", lecturer: "F Kamau/G Wairimu", venue: "QTB B F5 05" },
      { day: 3, start: "14:15", end: "16:15", code: "ICS 1104", name: "Discrete Mathematics", lecturer: "D Auma", venue: "QTB B F1 02" },
      { day: 4, start: "08:15", end: "10:15", code: "ICS 1101", name: "Computing Fundamentals", lecturer: "K Wanjala", venue: "QTB-B F1-04" },
      { day: 4, start: "11:15", end: "13:15", code: "ICS 1105", name: "Fundamentals of Economics", lecturer: "T Odera", venue: "ABC 2" },
    ],
  },
  {
    file: "basic-time-major.pdf",
    expect: [
      v(0, "08:00", "10:00", "CSC 3101", "LH 2"),
      v(0, "12:00", "14:00", "CSC 3102", "SC 104"),
      v(1, "08:00", "10:00", "CSC 3104", "LT 1"),
      v(1, "14:00", "16:00", "CSC 3108", "Hall B"),
      v(2, "10:00", "12:00", "CSC 3101", "Lab 3"),
      v(2, "14:00", "16:00", "CSC 3106", "LH 5"),
      v(3, "10:00", "12:00", "CSC 3102", "Lab 1"),
      v(3, "14:00", "16:00", "MAT 3103", "Room 12"),
      v(4, "08:00", "10:00", "CSC 3104", "Net Lab"),
      v(4, "12:00", "14:00", "CSC 3108", "LH 2"),
    ],
  },
  {
    file: "basic-day-major.docx",
    expect: [
      v(0, "08:00", "10:00", "SCS 2201", "LH 4", "Data Structures"),
      v(0, "14:00", "16:00", "SMA 2230", "Room 12", "Statistics"),
      v(1, "10:00", "12:00", "BIT 2104", "Computer Lab 2", "Web Dev"),
      v(2, "08:00", "10:00", "SCS 2203", "LT 1", "Discrete Maths"),
      v(2, "14:00", "16:00", "SCS 2201", "LH 4"),
      v(4, "10:00", "12:00", "SCS 2205", "Lab 5", "OOP"),
    ],
  },
];

// Any fixture with a "<file>.expected.json" next to it is checked too (made with --save, then verified by hand).
for (const f of readdirSync(dir)) {
  if (!f.endsWith(".expected.json")) continue;
  CASES.push({ file: f.replace(/\.expected\.json$/, ""), expect: JSON.parse(readFileSync(join(dir, f), "utf8")) });
}

async function extract(path: string): Promise<Extracted> {
  const data = new Uint8Array(readFileSync(path));
  if (path.toLowerCase().endsWith(".docx")) {
    const { value } = await mammoth.convertToHtml({ buffer: Buffer.from(data) });
    return extractDocxHtml(new DOMParser().parseFromString(`<html><body>${value}</body></html>`, "text/html") as unknown as Document);
  }
  const task = pdfjs.getDocument({ data, fontExtraProperties: true });
  try {
    return await extractPdfDocument((await task.promise) as never, pdfjs.OPS as unknown as OpCodes);
  } finally {
    await task.destroy();
  }
}

async function readAll(path: string): Promise<ParsedRow[]> {
  const out = await extract(path);
  return dedupeRows([...parseTables(out.tables, []), ...parseGrid(out.grid, [])]);
}
const read = async (path: string) => (await readAll(path)).filter((r) => r.include);

const show = (rows: ParsedRow[]) =>
  console.table(rows.map((r) => ({ day: r.day, start: r.start, end: r.end, code: r.code, name: r.name, lecturer: r.lecturer, venue: r.venue, mode: r.mode, kind: r.kind, group: r.group, weeks: r.weeks })));

let failed = 0;
for (const c of CASES) {
  const rows = await read(join(dir, c.file));
  const problems: string[] = [];
  for (const e of c.expect) {
    const got = rows.find((r) => r.code === e.code && r.day === e.day && r.start === e.start && (e.group === undefined || r.group === e.group));
    if (!got) {
      problems.push(`missing ${e.code} day ${e.day} ${e.start}`);
      continue;
    }
    for (const k of ["end", "name", "lecturer", "venue", "group", "weeks", "kind"] as const) {
      if (e[k] !== undefined && got[k] !== e[k]) problems.push(`${e.code}: ${k} "${got[k]}" ≠ "${e[k]}"`);
    }
  }
  const extra = rows.filter((r) => !c.expect.some((e) => r.code === e.code && r.day === e.day && r.start === e.start && (e.group === undefined || r.group === e.group)));
  for (const r of extra) problems.push(`unexpected class ${r.code} day ${r.day} ${r.start} ("${r.name}")`);
  if (problems.length) {
    failed++;
    console.log(`✗ ${c.file}`);
    problems.forEach((p) => console.log(`    ${p}`));
    show(rows);
  } else console.log(`✓ ${c.file} — ${c.expect.length}/${c.expect.length} classes exactly right`);
}

// Sports/clubs are offered in the review, but unticked.
{
  const sports = (await readAll(join(dir, "stacked-day-major.pdf"))).find((r) => /sports/i.test(r.name));
  if (!sports || sports.include) {
    failed++;
    console.log("✗ stacked-day-major.pdf: SPORTS/CLUBS should be listed but unticked");
  } else console.log("✓ stacked-day-major.pdf — SPORTS/CLUBS listed, unticked");
}

// --save fixture.pdf: write its expected answers from the current output (check them by hand!).
const args = process.argv.slice(2);
if (args[0] === "--save") {
  for (const f of args.slice(1)) {
    const rows = await read(f);
    const expect = rows.map(({ day, start, end, code, name, lecturer, venue, group, weeks, kind }) => ({ day: day!, start, end, code, name, lecturer, venue, group, weeks, kind }));
    const out = join(dir, `${basename(f)}.expected.json`);
    if (!existsSync(join(dir, basename(f)))) throw new Error(`${basename(f)} must be in test/fixtures`);
    writeFileSync(out, JSON.stringify(expect, null, 2) + "\n");
    console.log(`saved ${expect.length} classes → ${basename(out)}`);
  }
  process.exit(0);
}

for (const extra of args) {
  console.log(`\n${basename(extra)} (no expectations, just showing the result):`);
  show(await read(extra));
}

if (failed) {
  console.log(`\n${failed} fixture(s) failed`);
  process.exit(1);
}
console.log("\nAll timetable fixtures read correctly.");
