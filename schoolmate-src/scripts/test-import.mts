/**
 * Timetable import tests: runs the fixture timetables through the same extraction + parsing code
 * the app uses, and checks every class. Usage:
 *   npm run test:import                 # all fixtures in test/fixtures
 *   npm run test:import -- my-file.pdf  # also print what a file of your own produces (no checks)
 */
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import mammoth from "mammoth";
import { DOMParser } from "linkedom";
import { extractDocxHtml, extractPdfDocument, type Extracted } from "../lib/extract";
import { dedupeRows, parseGrid, parseTables, type ParsedRow } from "../lib/parser";
import type { OpCodes } from "../lib/table";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures");

type Expect = { day: number; start: string; end: string; code: string; name?: string; lecturer?: string; venue?: string };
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

async function read(path: string): Promise<ParsedRow[]> {
  const out = await extract(path);
  return dedupeRows([...parseTables(out.tables, []), ...parseGrid(out.grid, [])]).filter((r) => r.include);
}

const show = (rows: ParsedRow[]) =>
  console.table(rows.map((r) => ({ day: r.day, start: r.start, end: r.end, code: r.code, name: r.name, lecturer: r.lecturer, venue: r.venue, mode: r.mode })));

let failed = 0;
for (const c of CASES) {
  const rows = await read(join(dir, c.file));
  const problems: string[] = [];
  for (const e of c.expect) {
    const got = rows.find((r) => r.code === e.code && r.day === e.day && r.start === e.start);
    if (!got) {
      problems.push(`missing ${e.code} day ${e.day} ${e.start}`);
      continue;
    }
    for (const k of ["end", "name", "lecturer", "venue"] as const) {
      if (e[k] !== undefined && got[k] !== e[k]) problems.push(`${e.code}: ${k} "${got[k]}" ≠ "${e[k]}"`);
    }
  }
  const extra = rows.filter((r) => !c.expect.some((e) => r.code === e.code && r.day === e.day && r.start === e.start));
  for (const r of extra) problems.push(`unexpected class ${r.code} day ${r.day} ${r.start} ("${r.name}")`);
  if (problems.length) {
    failed++;
    console.log(`✗ ${c.file}`);
    problems.forEach((p) => console.log(`    ${p}`));
    show(rows);
  } else console.log(`✓ ${c.file} — ${c.expect.length}/${c.expect.length} classes exactly right`);
}

for (const extra of process.argv.slice(2)) {
  console.log(`\n${basename(extra)} (no expectations, just showing the result):`);
  show(await read(extra));
}

if (failed) {
  console.log(`\n${failed} fixture(s) failed`);
  process.exit(1);
}
console.log("\nAll timetable fixtures read correctly.");
