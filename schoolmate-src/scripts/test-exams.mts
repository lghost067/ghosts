/**
 * Exam timetable reader tests: npm run test:exams
 * Fixtures are made up (scripts/make-exam-fixtures.py). Never commit real exam timetables.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import mammoth from "mammoth";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { DOMParser } from "linkedom";
import { extractDocxHtml, extractPdfDocument, type Extracted } from "../lib/extract";
import type { OpCodes } from "../lib/table";
import { extractedToGrids, guessCourse, matchUnit, parseExamTimetable, splitSubject, splitSubjects, type ParsedExam } from "../lib/exams";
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

/** Any fixture as grids: Excel directly; PDF and Word through the same extractor the app uses. */
async function grids(file: string): Promise<SheetGrid[]> {
  const data = new Uint8Array(readFileSync(join(DIR, file)));
  if (/\.xlsx?$/.test(file)) return readSpreadsheet(data);
  let out: Extracted;
  if (file.endsWith(".docx")) {
    const html = (await mammoth.convertToHtml({ buffer: Buffer.from(data) })).value;
    out = extractDocxHtml(new DOMParser().parseFromString(`<html><body>${html}</body></html>`, "text/html") as unknown as Document);
  } else {
    const task = pdfjs.getDocument({ data, fontExtraProperties: true });
    try {
      out = await extractPdfDocument((await task.promise) as never, pdfjs.OPS as unknown as OpCodes);
    } finally {
      await task.destroy();
    }
  }
  return extractedToGrids(out);
}

async function dayBlocks(file: string) {
  console.log(`\n${file}`);
  const t = parseExamTimetable(await grids(file), 2027);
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

async function list(file: string, want: string[], withCourse = false) {
  console.log(`\n${file}`);
  const got = parseExamTimetable(await grids(file), 2027).exams.map((e) => row(e) + (withCourse ? ` | ${e.course}` : ""));
  ok(JSON.stringify(got) === JSON.stringify(want), `${got.length}/${want.length} exams exactly right`);
  if (JSON.stringify(got) !== JSON.stringify(want)) got.forEach((g, i) => console.log(`    got  ${g}\n    want ${want[i]}`));
}

console.log("Helpers");
ok(JSON.stringify(splitSubject("SMA110/SMA102/SST102 Discrete Maths")) === JSON.stringify({ codes: ["SMA 110", "SMA 102", "SST 102"], name: "Discrete Maths" }), "multi-code subject");
ok(splitSubject("ETI 210/SPT202 Elec Circuits I").codes.join(",") === "ETI 210,SPT 202", "codes with and without a space");

await dayBlocks("mock-day-blocks.xls");
await dayBlocks("mock-day-blocks.xlsx");

await list("mock-list.xlsx", [
  "2027-01-18 09:00-12:00 BIT 1101 | Introduction to Computing | Hall A | column",
  "2027-01-18 14:00-17:00 BIT 1102 | Discrete Mathematics | Hall B | column",
  "2027-01-19 09:00-12:00 BCM 1101 | Communication Skills | LR 4 | column",
  "2027-01-20 09:00-12:00 BIT 1205 | Web Design | Lab 2 | column",
]);

await list("mock-list.docx", [
  "2027-01-18 08:00-10:00 BIT 1101 | Introduction to Computing | Hall A | column",
  "2027-01-18 11:00-13:00 BIT 1103 | Computer Applications | Lab 3 | column",
  "2027-01-20 14:00-16:00 BCM 1101 | Communication Skills | LR 4 | column",
]);

console.log("\n---------------- messy mocks");
// 1. The whole-school layout as a 2-page PDF, the bold note outside the table.
await dayBlocks("messy-day-blocks.pdf");

// 2. Days down the side, sessions across; "BBIT 1.1:" labels, several units per cell, rooms in brackets.
await list(
  "messy-days-down.xlsx",
  [
    "2027-01-18 08:00-10:00 BIT 1101 | Intro to Computing | Hall A | session | BBIT 1.1",
    "2027-01-18 08:00-10:00 BIT 2105 | Databases | Hall B | session | BBIT 2.1",
    "2027-01-18 11:00-13:00 BCM 1101 | Communication Skills | LR 4 | session | BBIT 1.1",
    "2027-01-19 11:00-13:00 BIT 1102 | Discrete Maths | Hall A | session | BBIT 1.1",
    "2027-01-19 11:00-13:00 BIT 2101 | Networks | Lab 2 | session | BBIT 2.1",
    "2027-01-19 14:00-16:00 BIT 1104 | Statistics | Hall C | session | BBIT 1.1",
    "2027-01-20 08:00-10:00 BIT 2103 | Systems Analysis | Hall B | session | BBIT 2.1",
    "2027-01-20 14:00-16:00 BIT 1103 | Computer Applications | Lab 3 | session | BBIT 1.1",
  ],
  true
);

// 3. Merged dates, "Session 2" from a legend line, "12.00 noon", two exams in one cell, group rooms.
await list(
  "messy-list.xlsx",
  [
    "2027-01-18 08:30-10:30 DIT 101 | Computer Fundamentals | Grp A: LT1, Grp B: LT2 | column | DIT Y1",
    "2027-01-18 11:00-13:00 DIT 102 | Programming I | Lab 1 | column | DIT Y1",
    "2027-01-18 11:00-13:00 DIT 106 | Office Tools | Lab 1 | column | DIT Y1",
    "2027-01-18 14:00-16:00 DCM 101 | Communication Skills | Main Hall | column | DIT Y1",
    "2027-01-19 09:00-12:00 DIT 103 | Maths for IT | LT3 | column | DIT Y1",
    "2027-01-20 08:30-10:30 DIT 201 | Databases | Lab 1 | column | DIT Y2",
    "2027-01-20 11:00-13:00 DIT 104 | Networking Basics | Lab 2 | column | DIT Y1",
  ],
  true
);

// 4. A list over 2 PDF pages: repeated header, the date carries over the page break.
await list("messy-list-2pages.pdf", [
  "2027-01-18 08:00-10:00 HRM 1101 | Principles of Management | Hall 1 | column",
  "2027-01-18 11:00-13:00 HRM 1102 | Business Mathematics | Hall 2 | column",
  "2027-01-18 14:00-16:00 HRM 1103 | Communication Skills | Hall 1 | column",
  "2027-01-19 08:00-10:00 HRM 1104 | Introduction to Economics | Hall 3 | column",
]);

// 5. Word, days down the side, "Morning (9:00am - 12:00pm)", one exam per line, rooms after a dash.
await list("messy-days-down.docx", [
  "2027-01-18 09:00-12:00 ACC 101 | Financial Accounting | Hall A | session",
  "2027-01-18 09:00-12:00 ECO 101 | Microeconomics | Hall B | session",
  "2027-01-18 14:00-17:00 MKT 101 | Principles of Marketing | LT 2 | session",
  "2027-01-19 14:00-17:00 ACC 102 | Cost Accounting | Hall A | session",
]);

// 6. Quirks from a real whole-school sheet, with made-up data.
await list(
  "messy-quirks.xlsx",
  [
    "2027-01-18 08:30-10:30 BCS 207 | Web Development | QB1L5/6 | session | Bsc (Comp) Y2 S1",
    "2027-01-18 08:30-10:30 HFX 244 | Primary Healthcare | QDB 102 | session | Bsc (Nutrition) Y2 S1",
    "2027-01-18 08:30-10:30 AKX 401 | Second Language Learning | QBF6 | session | Bach of Arts (E)Y4 S1",
    "2027-01-18 14:00-16:00  | Entrepreneurship Skills | QB2L1/2/3 | session | B. Com Y3 S1",
    "2027-01-18 14:00-16:00 AEX 301 | Agric Extension | S TENT | session | Bsc (Agric) Y3 S1",
    "2027-01-18 14:00-16:00 AEX 400 | Literary Theory | QBF6 | session | Bach of Arts (E)Y4 S1",
  ],
  true
);
const room101 = splitSubjects("BIT 1101 Intro to Computing (Room 101)", true);
ok(room101.length === 1 && room101[0].venue === "Room 101", `"(Room 101)" is a room, not a second exam: ${JSON.stringify(room101)}`);

// 7. Rooms down the side, sessions across ("8:30 AM→10:30AM"), class codes instead of course names.
await list(
  "messy-rooms-down.pdf",
  [
    "2027-01-11 08:30-10:30 COSC 103 |  | A: LH 001 · B: LH 002 | session | EB1B",
    "2027-01-11 08:30-10:30 MATH 110 |  | LH 001 | session | CB4A",
    "2027-01-11 08:30-10:30 ENGL 101 |  | SCI 101 | session | AB1",
    "2027-01-11 08:30-10:30 ENGL 101 |  | SCI 101 | session | CB1",
    "2027-01-11 08:30-10:30 ENGL 101 |  | SCI 101 | session | EB1B",
    "2027-01-11 08:30-10:30 PHIL 104 |  | C: HALL A | session | BPLM",
    "2027-01-11 08:30-10:30 PHIL 104 |  | D: HALL A | session | EB1B",
    "2027-01-11 11:30-13:30 STAT 201 |  | LH 001, LH 002 | session | EB1B",
    "2027-01-11 14:30-16:30 EDUC 203 |  | A: LH 001 · B: LH 002 | session | AB5",
    "2027-01-11 14:30-16:30 COMS 101 |  | SCI 101 | session | F4",
    "2027-01-11 14:30-16:30 COMS 101 |  | N: SCI 101 | session | ",
    "2027-01-12 08:30-10:30 CDEV 00100 |  | LH 001 | session | CC5",
    "2027-01-12 11:30-13:30 COSC 210 |  | LH 001, LH 002 | session | EB1B",
    "2027-01-12 11:30-13:30 BCOM 221/BCOM 220 |  | A: LH 002 | session | BPLM",
    "2027-01-12 14:30-16:30 PHYS 161 |  | B: LH 002 | session | EB1B",
  ],
  true
);
{
  const t = parseExamTimetable(await grids("messy-rooms-down.pdf"), 2027);
  const mine = [unit("a", "COSC 103", "Intro to Programming"), unit("b", "STAT 201", "Statistics"), unit("c", "COSC 210", "Databases")];
  ok(guessCourse(t, mine) === "EB1B", `class code guessed from your units: ${guessCourse(t, mine)}`);
}
const upper = splitSubjects("SCS 111 - DISCRETE STRUCTURES");
ok(upper.length === 1 && upper[0].name === "DISCRETE STRUCTURES" && !upper[0].course, `an all-caps name isn't read as class codes: ${JSON.stringify(upper)}`);

console.log("\n---------------- name matching (when the codes differ)");
{
  const mine = [
    unit("calc2", "SMA 200", "Calculus II"),
    unit("oop", "SCS 210", "Object Oriented Programming"),
    unit("prog", "SIT 101", "Programming"),
    unit("math", "SCO 110", "Math foundation"),
    unit("elec", "SCS 112", "Introduction to Electronics"),
    unit("fund", "SCS 100", "Fundamentals of Computing"),
    unit("disc", "SCS 111", "Discrete Structures"),
    unit("prog1", "BIT 100", "Programming I"),
  ];
  const cases: [string, string, string | null][] = [
    // must NOT match
    ["SMA 101", "Calculus I", null],
    ["SMA 300", "Calculus III", null],
    ["SIT 220", "Object Oriented Analysis", null],
    ["SMA 110", "Discrete Maths", null],
    ["SIT 102", "Programming 2", null],
    // must still match
    ["SMA 299", "Calculus II", "calc2"],
    ["SCS 114", "Maths found for Computer", "math"],
    ["SCS 199", "Intro to Electronics", "elec"],
    ["SCS 110", "Fundamentals of Comp", "fund"],
    ["SIT 210", "Object Oriented Programming", "oop"],
    ["BIT 199", "Programming 1", "prog1"],
  ];
  for (const [code, name, want] of cases) {
    const got = matchUnit({ codes: [code], name }, mine)?.id ?? null;
    ok(got === want, `${code} ${name} → ${got ?? "no match"}${want === got ? "" : ` (want ${want ?? "no match"})`}`);
  }
  // Two of your units match equally: tick neither, let you choose.
  const twins = [unit("a", "AAA 100", "Business Statistics"), unit("b", "BBB 100", "Applied Statistics")];
  ok(matchUnit({ codes: ["ZZZ 999"], name: "Statistics" }, twins) === null, "ambiguous (two equal matches) → no match");
}

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll exam timetable checks passed.");
process.exit(failures ? 1 : 0);
