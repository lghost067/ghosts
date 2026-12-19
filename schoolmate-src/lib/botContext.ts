/**
 * What the Schoolmate bot sees when the student turns on "Let Schoolmate see my timetable, skips and deadlines":
 * a short plain-text summary (no lecturer names, venues, links or notes). Off by default.
 * No DOM here, so it can be tested in Node.
 */
import { addDays, format, parseISO } from "date-fns";
import { allStats } from "./attendance";
import { average, classOf, currentTerm, finalMark } from "./grades";
import { breakOn, effectiveEndDate, happens, hasStarted, inExamPeriod, occurrencesBetween, occurrencesOn, teachingWeekOf, visible } from "./schedule";
import { fmtMins, isStudy, studyOn, studyStreak, weekSummary } from "./study";
import type { AppData, SchoolEvent } from "./types";
import { plural, toISODate } from "./utils";

const day = (iso: string) => format(parseISO(iso), "EEE d MMM");

function eventLine(data: AppData, e: SchoolEvent) {
  const unit = data.units.find((u) => u.id === e.unitId);
  const kind = e.type === "cat" ? (e.catMode === "takehome" ? "take-home CAT" : "CAT") : e.type;
  const when = `${day(e.date)}${e.time ? ` ${e.time}${e.endTime ? `–${e.endTime}` : ""}` : ""}`;
  return `- ${when}: ${kind}${unit ? ` for ${unit.code} ${unit.name}` : ""}: "${e.title}"${e.status === "done" ? " (done)" : e.status === "in_progress" ? " (in progress)" : ""}`;
}

export function botContext(data: AppData, now: Date): string {
  const today = toISODate(now);
  const out: string[] = [`My Schoolmate data (${format(now, "EEEE d MMMM yyyy, HH:mm")}):`];
  const sem = data.semester;
  if (!sem) return [...out, "- No semester set up yet."].join("\n");

  const end = effectiveEndDate(data)!;
  const brk = breakOn(data, today);
  const where =
    today < sem.startDate
      ? `starts ${day(sem.startDate)}`
      : today > end
        ? "is over"
        : brk
          ? `is on a break (${brk.name}, until ${day(brk.end)})`
          : inExamPeriod(data, today)
            ? "is in the exam period"
            : `is in teaching week ${teachingWeekOf(data, today)} of ${sem.teachingWeeks}`;
  out.push(`Semester "${sem.name}" (${day(sem.startDate)} – ${day(end)}) ${where}.`);

  // Classes still to come (not started yet, not cancelled or taken by a CAT).
  const ahead = today <= end ? occurrencesBetween(data, today, end).filter((o) => happens(o) && !hasStarted(o, now)) : [];
  const leftFor = (unitId: string, before = "9999") => ahead.filter((o) => o.unitId === unitId && o.date < before).length;

  if (data.units.length) {
    out.push(`\nAttendance (${data.settings.threshold}% rule):`);
    for (const s of allStats(data, now)) {
      out.push(
        `- ${s.unit.code} ${s.unit.name}: ${s.skips} of ${s.maxSkips} skips used, ${s.remaining < 0 ? `${-s.remaining} over the limit` : `${s.remaining} left`} (${s.total} classes in the semester, ${leftFor(s.unit.id)} still to come)`
      );
    }
  }

  const breaks = data.breaks.filter((b) => b.end >= today).sort((a, b) => a.start.localeCompare(b.start));
  if (breaks.length) {
    out.push("\nBreaks:", ...breaks.map((b) => `- ${b.name}: ${day(b.start)} – ${day(b.end)}${b.start <= today ? " (on now)" : ""}`));
    const next = breaks.find((b) => b.start > today);
    if (next) {
      const per = data.units.map((u) => `${u.code} ${leftFor(u.id, next.start)}`).join(", ");
      out.push(`Classes left before ${next.name} (starts ${day(next.start)}): ${ahead.filter((o) => o.date < next.start).length} (${per}).`);
    }
  }

  const classes = occurrencesOn(data, today).filter(visible);
  if (classes.length) {
    out.push("\nToday's classes:");
    for (const o of classes) {
      const u = data.units.find((x) => x.id === o.unitId);
      const note = o.status === "cancelled" ? " (cancelled)" : o.status === "replaced" ? " (a CAT/exam takes its slot)" : o.mode === "online" ? " (online)" : "";
      out.push(`- ${o.start}–${o.end} ${u?.code ?? ""} ${o.kind}${note}`);
    }
  }

  const soon = toISODate(addDays(now, 14));
  const events = [...data.events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const overdue = events.filter((e) => e.type === "assignment" || e.catMode === "takehome").filter((e) => e.status !== "done" && e.date < today);
  const next = events.filter((e) => e.date >= today && e.date <= soon);
  const later = events.filter((e) => e.type === "exam" && e.date > soon && e.status !== "done").slice(0, 6);
  if (overdue.length) out.push("\nOverdue:", ...overdue.map((e) => eventLine(data, e)));
  out.push("\nDeadlines, CATs and exams in the next 14 days:", ...(next.length ? next.map((e) => eventLine(data, e)) : ["- none"]));
  if (later.length) out.push("\nLater exams:", ...later.map((e) => eventLine(data, e)));

  if (data.study.blocks.length) {
    const w = weekSummary(data, now);
    out.push(`\nStudy plan this week: ${fmtMins(w.done)} done of ${fmtMins(w.planned)} planned, streak ${studyStreak(data, now)} days.`);
    for (const r of w.byUnit) {
      const u = data.units.find((x) => x.id === r.unitId)!;
      out.push(`- ${u.code}: ${fmtMins(r.done)} of ${fmtMins(r.planned)}`);
    }
    const todays = studyOn(data, today).filter(isStudy);
    if (todays.length) {
      out.push("Study blocks today:");
      for (const o of todays) out.push(`- ${o.start}–${o.end} ${data.units.find((u) => u.id === o.unitId)?.code ?? "study"}${o.done ? " (done)" : ""}`);
    }
  }

  const sys = data.grades.system;
  const term = sys ? currentTerm(data.grades, sem, data.units) : null;
  if (sys && term && term.results.length) {
    const marked = term.results.map((r) => ({ r, m: finalMark(r, sys) })).filter((x) => x.m !== null);
    const avg = average(term.results, sys);
    out.push(`\nGrades this semester (${sys.basis === "points" ? `GPA out of ${sys.scaleMax}` : "mean mark"}):`);
    for (const { r, m } of marked) out.push(`- ${r.code}: ${Math.round(m! * 10) / 10}`);
    if (avg.value !== null) {
      const cls = classOf(avg.value, sys);
      out.push(`Average so far: ${Math.round(avg.value * 100) / 100}${cls ? ` (${cls.label})` : ""}, ${plural(avg.pending, "unit")} without a final mark.`);
    }
    const t = data.grades.target;
    if (t) out.push(`Target: ${t.value} (${t.scope === "semester" ? "this semester" : "overall"}).`);
  }
  return out.join("\n");
}
