/** Checks what the Schoolmate bot is told when sharing is on (lib/botContext.ts): npm run test:bot. */
import { botContext } from "../lib/botContext";
import { BOT_INSTRUCTIONS } from "../lib/botGuide";
import { modelHistory } from "../lib/botHistory";
import { EMPTY_GRADES, PRESETS } from "../lib/grades";
import type { AppData } from "../lib/types";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};

const units = [
  { id: "a", code: "SCS 113", name: "Comp Org & Arch", lecturer: "Dr. Wanjiru Kamau", color: "#fff", classesPerWeek: 2 },
  { id: "b", code: "SCS 111", name: "Discrete Structures", lecturer: "Mr. Otieno Ouma", color: "#fff", classesPerWeek: 1 },
];
const slot = (id: string, unitId: string, day: 0 | 2, start: string, end: string, venue: string, mode: "physical" | "online" = "physical") => ({ id, unitId, day, start, end, venue, kind: "Lecture" as const, mode, link: mode === "online" ? "https://meet.example.com/abc-secret" : "" });
const data: AppData = {
  version: 1, isSample: false,
  semester: { name: "Y1 S2", startDate: "2027-01-04", endDate: "2027-04-02", teachingWeeks: 13 },
  units,
  timetable: [slot("a1", "a", 0, "08:00", "10:00", "Science Complex 104"), slot("a2", "a", 2, "14:00", "16:00", "LH 5"), slot("b1", "b", 0, "11:00", "13:00", "", "online")],
  exceptions: [], extras: [], breaks: [{ id: "br", name: "Mid-sem break", start: "2027-02-01", end: "2027-02-07", effect: "moved", extendSemester: false }],
  absences: [{ id: "s", unitId: "b", date: "2027-01-11", slotId: "b1", occKey: "b1@2027-01-11", createdAt: 1 }],
  events: [
    { id: "e1", type: "cat", catMode: "sitting", title: "CAT 1", unitId: "a", date: "2027-01-18", time: "08:00", endTime: "09:30", venue: "Main Hall", priority: "high", status: "todo", notes: "bring calculator, my ID number is 1234" },
    { id: "e2", type: "assignment", title: "Lab report", unitId: "b", date: "2027-01-15", time: "23:59", venue: "", priority: "high", status: "todo", notes: "" },
    { id: "e3", type: "exam", title: "SCS 113 Final", unitId: "a", date: "2027-03-30", time: "09:00", venue: "Exam Hall", priority: "high", status: "todo", notes: "" },
  ],
  settings: { threshold: 80, countMode: "calendar", theme: "dark" },
  profile: { name: "Kevin Mwangi", university: "Some Uni", course: "BSc CS", yearOfStudy: 1, courseStart: "2026-09", courseLength: 8, termSystem: "semesters" },
  grades: { ...EMPTY_GRADES, system: PRESETS.mean, target: { value: 70, scope: "semester" }, terms: [{ id: "t", name: "Y1 S2", semesterStart: "2027-01-04", results: [
    { id: "r1", unitId: "a", code: "SCS 113", name: "Comp Org & Arch", credits: null, mark: 72, coursework: null, exam: null, examOf: null, grade: "", supp: false },
    { id: "r2", unitId: "b", code: "SCS 111", name: "Discrete Structures", credits: null, mark: null, coursework: null, exam: null, examOf: null, grade: "", supp: false },
  ] }] },
  study: { prefs: null, blocks: [], activities: [], changes: [], done: [] },
};
const t = botContext(data, new Date("2027-01-18T09:00"));
console.log(t + "\n");

ok(t.includes("teaching week 3 of 13"), "where the semester is: teaching week 3 of 13");
ok(/SCS 111 Discrete Structures: 1 of \d skips used/.test(t) && /SCS 113 Comp Org & Arch: 0 of \d skips used/.test(t), "skips used and left for every unit");
ok(t.includes("08:00–10:00 SCS 113 Lecture (a CAT/exam takes its slot)") && t.includes("SCS 111 Lecture (online)"), "today's classes, with the CAT taking SCS 113's slot and the online class marked");
ok(t.includes('Mon 18 Jan 08:00–09:30: CAT for SCS 113 Comp Org & Arch: "CAT 1"'), "the CAT in the next 14 days, with its time");
ok(/Overdue:\n- Fri 15 Jan 23:59: assignment for SCS 111/.test(t), "an overdue assignment is listed as overdue");
ok(t.includes("Later exams:") && t.includes("SCS 113 Final"), "exams further away are listed too");
// From Mon 18 Jan 9am to the break on Mon 1 Feb: SCS 113 Wed 20, Mon 25, Wed 27 (today's 8am class already started, and a CAT took it) = 3; SCS 111 Mon 18 11am, Mon 25 = 2.
ok(t.includes("Breaks:\n- Mid-sem break: Mon 1 Feb – Sun 7 Feb") && t.includes("Classes left before Mid-sem break (starts Mon 1 Feb): 5 (SCS 113 3, SCS 111 2)."), "breaks, and classes left before the next one (per unit)");
ok(/SCS 113 Comp Org & Arch: .*still to come\)/.test(t), "classes still to come per unit");
ok(t.includes("- SCS 113: 72") && t.includes("Average so far: 72") && t.includes("First Class") && t.includes("1 unit without a final mark") && t.includes("Target: 70"), "grades: marks, average, class, units left and the target");
const leaks = ["Wanjiru", "Otieno", "Science Complex", "LH 5", "Main Hall", "Exam Hall", "meet.example.com", "calculator", "1234", "Kevin", "Mwangi", "Some Uni"];
ok(leaks.every((w) => !t.includes(w)), `nothing private: no lecturer names, venues, meeting links, notes or profile (${leaks.filter((w) => t.includes(w)).join(", ") || "none found"})`);
ok(t.length < 3000, `short enough to send with every question (${t.length} characters)`);
ok(botContext({ ...data, semester: null }, new Date()).includes("No semester set up yet"), "no semester: says so");

console.log("\nInstructions");
ok(BOT_INSTRUCTIONS.includes("CAT instead") && BOT_INSTRUCTIONS.includes("floor(total classes × 0.20)") && BOT_INSTRUCTIONS.includes("Flex blocks"), "the guide covers the skip maths, CAT slots and Flex blocks");
ok(BOT_INSTRUCTIONS.includes("Never invent features") && BOT_INSTRUCTIONS.includes("Don't write their assignments"), "it's told not to invent features or do assignments");

console.log("\nChat memory sent to Gemini");
const u = (text: string) => ({ role: "user" as const, text });
const m = (text: string) => ({ role: "model" as const, text });
const roles = (h: { role: string }[]) => h.map((x) => x.role[0]).join("");
const alternates = (h: { role: string }[]) => h.every((x, i) => x.role === (i % 2 ? "model" : "user"));
// The real case: an answer, then a question that timed out, then the same question 3 times (all failed), then a new one.
const chat = [u("how do skips work"), m("**Skips** are…"), u("classes before the break?"), u("how does schoolmate work?"), u("how does schoolmate work?"), u("how does schoolmate work?")];
ok(roles(modelHistory(chat)) === "um", `failed questions in a row aren't sent: only the answered pair (${roles(modelHistory(chat))})`);
const long = Array.from({ length: 13 }, (_, i) => [u(`q${i}`), m(`a${i}`)]).flat();
const trimmed = modelHistory([m("old answer whose question was trimmed"), ...long]);
ok(trimmed.length === 20 && alternates(trimmed) && trimmed[0].text === "q3", "a long chat keeps the last 10 pairs and always starts with a question");
ok(modelHistory([u("q"), m(""), u("q2"), m("…"), u("q3"), m("ok")]).map((x) => x.text).join(",") === "q3,ok", "a question whose answer came back empty is skipped");
ok(alternates(modelHistory([u("a"), u("b"), m("x"), m("y"), u("c"), m("z")])), "whatever the mess, what's sent alternates question / answer");

console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
