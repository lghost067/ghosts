/**
 * Exam timetable reader tests: npm run test:exams
 * Fixtures are made up (scripts/make-exam-fixtures.py). Never commit real exam timetables.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import mammoth from "mammoth";
import { DOMParser } from "linkedom";
import { extractDocxHtml } from "../lib/extract";
import { guessCourse, matchUnit, parseExamTimetable, splitSubject, tablesToGrids, type ParsedExam } from "../lib/exams";
import { readSpreadsheet, type SheetGrid } from "../lib/sheet";
import type { Unit } from "../lib/types";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures", "exams");
let failures = 0;
const ok = (cond: boolean, msg: string) => {
  if (!cond) failures++;
  console.log(`${cond ? "✓" : "✗"} ${msg}`);
};
const row = (e: ParsedExam) => `${e.date} ${e.start}-${e.end} ${e.codes.join("/")} | ${e.name} | ${e.room} | ${e.timeFrom}`;

const unit = (id: string, code: string, name: string): Unit => ({ id, code, name, lecturer: "", color: "#818cf8", classesPerWeek: 1 });
const MY_UNITS = [
  unit("comm", "UCU 100", "Communication Skills"),
  unit("disc", "SCS 111", "Discrete Structures"),
  unit("org", "SCS 113", "Comp Org & Arch"),
  unit("elec", "SCS 112", "Introduction to Electronics"),
  unit("math", "SCO 110", "Math foundation"), // different code from the exam sheet's SCS 114: matched by name
  unit("prog", "SIT 120", "Programming Methodology"),
];

const COMP_Y1 = [
  "2027-01-18 08:30-10:30 UCU 100 | Communication Skills | QB1L2 | session",
  "2027-01-19 11:00-13:00 SCS 111 | Discrete Structures | QB3L8 | note",
  "2027-01-19 14:00-16:00 SCS 113 | Computer Organization | QB3L1 | session",
  "2027-01-20 11:00-13:00 SCS 112 | Intro to Electronics | QB2L9 | bold",
  "2027-01-20 14:00-16:00 SMA 110/SMA 102 | Discrete Maths | QB2L10/11 | session",
  "2027-01-21 14:00-16:00 SCS 114 | Maths found for Computer | QB3L11 | session",
];

async function dayBlocks(file: string) {
  console.log(`\n${file}`);
  const t = parseExamTimetable(await readSpreadsheet(new Uint8Array(readFileSync(join(DIR, file)))), 2027);
  ok(t.courses.join(" · ") === "Bsc (IT) Y1 S1 · Bsc (Comp) Y1 S1 · Bsc (Comp) Y2 S1 · Bsc (Maths) Y1 S1", `courses: ${t.courses.join(" · ")}`);
  const mine = t.exams.filter((e) => e.course === "Bsc (Comp) Y1 S1").map(row);
  ok(JSON.stringify(mine) === JSON.stringify(COMP_Y1), `Bsc (Comp) Y1 S1: ${mine.length}/${COMP_Y1.length} exams exactly right`);
  if (JSON.stringify(mine) !== JSON.stringify(COMP_Y1)) mine.forEach((m, i) => m !== COMP_Y1[i] && console.log(`    got  ${m}\n    want ${COMP_Y1[i]}`));
  const bold = t.exams.find((e) => e.codes[0] === "SCS 213");
  ok(bold?.start === "11:00" && bold.timeFrom === "bold", "bold unit with no (11-1) note moves to 11:00–13:00");
  ok(t.exams.length === 13, `13 exams in total (got ${t.exams.length})`);
  ok(guessCourse(t, MY_UNITS) === "Bsc (Comp) Y1 S1", `guessed course from your units: ${guessCourse(t, MY_UNITS)}`);
  const matched = Object.fromEntries(t.exams.filter((e) => e.course === "Bsc (Comp) Y1 S1").map((e) => [e.codes[0], matchUnit(e, MY_UNITS)?.id ?? null]));
  ok(
    JSON.stringify(matched) === JSON.stringify({ "UCU 100": "comm", "SCS 111": "disc", "SCS 113": "org", "SCS 112": "elec", "SMA 110": null, "SCS 114": "math" }),
    `units matched (code, then name; "Discrete Maths" ≠ "Discrete Structures"): ${JSON.stringify(matched)}`
  );
}

async function list(file: string, grids: SheetGrid[], want: string[]) {
  console.log(`\n${file}`);
  const got = parseExamTimetable(grids, 2027).exams.map(row);
  ok(JSON.stringify(got) === JSON.stringify(want), `${got.length}/${want.length} exams exactly right`);
  if (JSON.stringify(got) !== JSON.stringify(want)) got.forEach((g, i) => console.log(`    got  ${g}\n    want ${want[i]}`));
}

console.log("Helpers");
ok(JSON.stringify(splitSubject("SMA110/SMA102/SST102 Discrete Maths")) === JSON.stringify({ codes: ["SMA 110", "SMA 102", "SST 102"], name: "Discrete Maths" }), "multi-code subject");
ok(splitSubject("ETI 210/SPT202 Elec Circuits I").codes.join(",") === "ETI 210,SPT 202", "codes with and without a space");

await dayBlocks("mock-day-blocks.xls");
await dayBlocks("mock-day-blocks.xlsx");

await list("mock-list.xlsx", await readSpreadsheet(new Uint8Array(readFileSync(join(DIR, "mock-list.xlsx")))), [
  "2027-01-18 09:00-12:00 BIT 1101 | Introduction to Computing | Hall A | column",
  "2027-01-18 14:00-17:00 BIT 1102 | Discrete Mathematics | Hall B | column",
  "2027-01-19 09:00-12:00 BCM 1101 | Communication Skills | LR 4 | column",
  "2027-01-20 09:00-12:00 BIT 1205 | Web Design | Lab 2 | column",
]);

const html = (await mammoth.convertToHtml({ buffer: readFileSync(join(DIR, "mock-list.docx")) })).value;
const dom = new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html") as unknown as Document;
await list("mock-list.docx", tablesToGrids(extractDocxHtml(dom).tables), [
  "2027-01-18 08:00-10:00 BIT 1101 | Introduction to Computing | Hall A | column",
  "2027-01-18 11:00-13:00 BIT 1103 | Computer Applications | Lab 3 | column",
  "2027-01-20 14:00-16:00 BCM 1101 | Communication Skills | LR 4 | column",
]);

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll exam timetable checks passed.");
process.exit(failures ? 1 : 0);
