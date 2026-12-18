"use client";

import { addDays, differenceInCalendarDays, format, isAfter, isBefore, parseISO } from "date-fns";
import { ArrowRight, CalendarClock, Check, Coffee, FileSpreadsheet, Flame, PenLine, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BackupBanner } from "@/components/account";
import { BudgetRow, SkipBadge } from "@/components/attendance";
import { EventRow, isDeadline } from "@/components/events";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Card, EmptyState, SectionTitle } from "@/components/ui";
import { toggleOccurrenceSkip } from "@/lib/actions";
import { breakOn, effectiveEndDate, examPeriodStart, inExamPeriod, isSkipped, occurrencesOn, teachingWeekOf, visible, type Occurrence } from "@/lib/schedule";
import { ExamImport } from "@/components/ExamImport";
import { useEventEditor } from "@/components/EventEditor";
import { ClassSheet, ExtraClassModal, StatusBadge, WhereLabel } from "@/components/classes";
import { allStats, byRisk } from "@/lib/attendance";
import { useNow } from "@/lib/hooks";
import { firstName } from "@/lib/profile";
import { pct, semesterProgress } from "@/lib/progress";
import { ProgressRing } from "@/components/ProgressRing";
import { StudyToday } from "@/components/study";
import { clearAll, useData } from "@/lib/store";
import type { AppData } from "@/lib/types";
import { cn, fmtRange, minutesOf, plural, tint, toISODate } from "@/lib/utils";

function greeting(now: Date) {
  const h = now.getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function TodayPage() {
  const data = useData()!;
  const now = useNow();
  const stats = allStats(data, now);
  const risky = byRisk(stats);
  const semester = data.semester;

  let weekLabel = "";
  if (semester) {
    const start = parseISO(semester.startDate);
    const end = parseISO(effectiveEndDate(data)!);
    const todayIso = toISODate(now);
    const brk = breakOn(data, todayIso);
    if (isBefore(now, start)) weekLabel = `Starts in ${plural(differenceInCalendarDays(start, now), "day")}`;
    else if (isAfter(now, addDays(end, 1))) weekLabel = "Semester over";
    else if (brk) weekLabel = `🏖️ ${brk.name}`;
    else {
      // Same teaching-week numbers as the calendar and "runs in weeks".
      const week = teachingWeekOf(data, todayIso) ?? 1;
      // After the last teaching week, the rest of the semester is exams (never "Week 12 of 11").
      weekLabel = week > semester.teachingWeeks ? "Exam period" : `Week ${Math.max(1, week)} of ${semester.teachingWeeks}`;
    }
  }

  return (
    <>
      {data.isSample && <SampleBanner />}
      <BackupBanner />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <PageHeader
            title={`${greeting(now)}${firstName(data.profile) ? `, ${firstName(data.profile)}` : ""} 👋`}
            subtitle={
              <>
                {format(now, "EEEE, d MMMM")}
                {weekLabel && <span className="text-faint"> · {weekLabel}</span>}
              </>
            }
          />
        </div>
        <SemesterRing data={data} now={now} />
      </div>

      <ExamPrompt data={data} now={now} />

      {!semester || data.units.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Sparkles size={18} />}
            title="Let’s set up your semester"
            body="Add your semester dates, units and timetable — or import your timetable PDF — and Schoolmate will do the attendance maths for you."
            action={
              <Link href="/setup">
                <Button variant="primary">
                  Start setup <ArrowRight size={15} />
                </Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
          <div className="space-y-5 lg:col-span-3">
            <TodaysClasses data={data} now={now} />
            <StudyToday data={data} now={now} />
            <UpcomingDeadlines data={data} now={now} />
          </div>
          <div className="space-y-5 lg:col-span-2">
            <Card className="p-4">
              <SectionTitle
                icon={<Flame size={14} />}
                action={
                  <Link href="/attendance" className="text-xs text-muted hover:text-fg">
                    All units →
                  </Link>
                }
              >
                Skip budget
              </SectionTitle>
              <p className="mt-1 mb-4 text-xs text-faint">Closest to dropping below {data.settings.threshold}% first</p>
              <div className="space-y-4">
                {risky.map((s) => (
                  <BudgetRow key={s.unit.id} s={s} />
                ))}
              </div>
            </Card>
            {risky[0] && risky[0].remaining <= 1 && (
              <Card className="border-bad/25 bg-bad/[0.04] p-4">
                <p className="text-[13px] font-medium">Heads up 🚨</p>
                <p className="mt-1 text-[13px] text-muted">
                  <span className="font-medium text-fg">{risky[0].unit.name}</span> is on thin ice. <SkipBadge s={risky[0]} className="ml-0.5" />
                </p>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** How far through the semester we are (by calendar days). Everyone with a semester gets it: no profile needed. */
function SemesterRing({ data, now }: { data: AppData; now: Date }) {
  const p = semesterProgress(data, now);
  if (!p) return null;
  const label =
    p.state === "before"
      ? `The semester starts in ${plural(p.daysToStart, "day")}`
      : p.state === "after"
        ? "The semester is over"
        : `${pct(p.value)} of the semester done, ${plural(p.daysLeft, "day")} left`;
  return (
    <div className="mb-5 flex shrink-0 flex-col items-center gap-1 md:mb-7">
      <ProgressRing value={p.value} size={60} stroke={5} label={label}>
        {p.state === "after" ? <span className="text-lg">🎉</span> : <span className="text-[15px] font-semibold tabular-nums">{pct(p.value, p.state)}</span>}
      </ProgressRing>
      <span className="text-[10px] font-medium tracking-wide whitespace-nowrap text-faint uppercase" aria-hidden>
        {p.state === "before" ? "starts soon" : p.state === "after" ? "all done" : "of semester"}
      </span>
    </div>
  );
}

/**
 * From 2 weeks before the exam period until it ends, if you have no exams yet: import the exam
 * timetable (it picks out your units) or add exams by hand.
 */
function ExamPrompt({ data, now }: { data: AppData; now: Date }) {
  const openEditor = useEventEditor();
  const [importing, setImporting] = useState(false);
  const sem = data.semester;
  const key = sem ? `schoolmate:exam-prompt:${sem.startDate}` : "";
  const [hidden, setHidden] = useState(() => {
    try {
      return !!key && localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  const start = examPeriodStart(data);
  const end = effectiveEndDate(data);
  const today = toISODate(now);
  const show =
    !!sem &&
    !!start &&
    !!end &&
    !data.isSample &&
    !hidden &&
    today <= end &&
    differenceInCalendarDays(parseISO(start), now) <= 14 &&
    !data.events.some((e) => e.type === "exam" && e.date >= sem.startDate);

  return (
    <>
      {show && (
        <Card className="mb-5 border-accent/30 bg-accent/[0.05] p-4">
          <p className="text-sm font-medium">📝 {today >= start ? "It’s exam period" : `Exams start ${format(parseISO(start), "EEE d MMM")}`}</p>
          <p className="mt-1 text-[13px] text-muted">Got the exam timetable? Import it and we’ll pick out your units. Or add your exams by hand.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={() => setImporting(true)}>
              <FileSpreadsheet size={14} /> Import exam timetable
            </Button>
            <Button size="sm" variant="outline" onClick={() => openEditor({ type: "exam", time: "09:00" })}>
              <PenLine size={14} /> Add by hand
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                try {
                  localStorage.setItem(key, "1");
                } catch {
                  /* storage blocked */
                }
                setHidden(true);
              }}
            >
              Not now
            </Button>
          </div>
        </Card>
      )}
      <ExamImport open={importing} onClose={() => setImporting(false)} />
    </>
  );
}

function SampleBanner() {
  return (
    <div className="mb-5 flex flex-col gap-3 rounded-xl border border-accent/25 bg-accent/[0.06] p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-[13px] text-muted">
        <span className="font-medium text-fg">You’re looking at sample data.</span> Poke around, then clear it and add your real semester.
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (confirm("Clear all sample data and start fresh?")) clearAll();
          }}
        >
          <Trash2 size={14} /> Clear sample data
        </Button>
      </div>
    </div>
  );
}

function TodaysClasses({ data, now }: { data: AppData; now: Date }) {
  const iso = toISODate(now);
  const [open, setOpen] = useState<Occurrence | null>(null);
  const [adding, setAdding] = useState(false);
  const all = occurrencesOn(data, iso);
  const list = all.filter(visible);
  const brk = breakOn(data, iso);
  const sem = data.semester!;
  const semEnd = effectiveEndDate(data)!;
  const inSemester = iso >= sem.startDate && iso <= semEnd;
  const exams = inExamPeriod(data, iso);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const statsById = new Map(allStats(data, now).map((s) => [s.unit.id, s]));
  const backOn = brk ? format(addDays(parseISO(brk.end), 1), "EEE d MMM") : "";

  return (
    <Card className="p-4">
      <SectionTitle
        icon={<CalendarClock size={14} />}
        action={
          <div className="flex items-center gap-3">
            <button type="button" className="text-xs text-muted hover:text-fg" onClick={() => setAdding(true)}>
              + Extra class
            </button>
            <Link href="/calendar" className="text-xs text-muted hover:text-fg">
              Timetable →
            </Link>
          </div>
        }
      >
        Today’s classes
      </SectionTitle>
      {brk && (
        <div className="mt-3 rounded-lg border border-dashed border-line-strong px-3 py-3 text-center">
          <p className="text-sm font-medium">🏖️ {brk.name}</p>
          <p className="text-xs text-muted">No regular classes. Back on {backOn}.</p>
        </div>
      )}
      {list.length === 0 && !brk ? (
        <EmptyState
          icon={<Coffee size={18} />}
          title={exams ? "Exam period" : inSemester ? "No classes today" : "Outside teaching weeks"}
          body={exams ? "Teaching weeks are over. Good luck with your exams 🍀" : inSemester ? "Free day. Maybe knock out a deadline?" : "Enjoy the break."}
        />
      ) : (
        <ul className="mt-3 space-y-2">
          {list.map((o) => {
            const unit = data.units.find((u) => u.id === o.unitId);
            if (!unit) return null;
            // Cancelled, or a CAT/exam takes its slot: nothing to attend or skip.
            const off = o.status === "cancelled" || o.status === "replaced";
            const skipped = isSkipped(data, o);
            const live = !off && nowMins >= minutesOf(o.start) && nowMins < minutesOf(o.end);
            const over = !off && nowMins >= minutesOf(o.end);
            const s = statsById.get(unit.id)!;
            return (
              <li
                key={o.key}
                role="button"
                tabIndex={0}
                onClick={() => setOpen(o)}
                onKeyDown={(e) => e.key === "Enter" && setOpen(o)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3 transition hover:bg-surface-2",
                  (skipped || off) && "opacity-60",
                  live && !skipped && "border-accent/40 bg-accent/[0.04]"
                )}
              >
                <div className="w-1 self-stretch rounded-full" style={{ background: unit.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium tabular-nums text-muted">{fmtRange(o.start, o.end)}</span>
                    {live && !skipped && <Badge className="bg-accent/15 text-accent">● Now</Badge>}
                    {over && !skipped && o.status === "regular" && <Badge className="bg-surface-3 text-faint">Done</Badge>}
                    <StatusBadge o={o} />
                    {skipped && <Badge className="bg-bad/12 text-bad">Skipped</Badge>}
                  </div>
                  <p className={cn("mt-0.5 truncate text-sm font-medium", (skipped || o.status === "cancelled") && "line-through")}>
                    <span className="font-mono text-xs" style={{ color: unit.color }}>
                      {unit.code}
                    </span>{" "}
                    {unit.name}
                    <span className="text-faint"> · {o.kind}</span>
                  </p>
                  <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-faint">
                    <WhereLabel o={o} /> <span className="truncate">· {unit.lecturer}</span>
                  </p>
                  {o.note && <p className="mt-0.5 truncate text-xs text-warn">📝 {o.note}</p>}
                </div>
                {!off && (
                  <div className="flex flex-col items-end gap-1.5">
                    <Button
                      size="sm"
                      variant={skipped ? "outline" : "secondary"}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleOccurrenceSkip(o);
                      }}
                      className={cn(!skipped && "hover:bg-bad/15 hover:text-bad")}
                      title={skipped ? "Undo — I attended" : "Mark this class as skipped"}
                      style={!skipped ? undefined : { borderColor: tint(unit.color, 0.4) }}
                    >
                      {skipped ? (
                        <>
                          <Check size={14} /> I went
                        </>
                      ) : (
                        <>
                          <X size={14} /> Skip
                        </>
                      )}
                    </Button>
                    <span className={cn("text-[10.5px] tabular-nums", s.remaining <= 0 ? "text-bad" : s.remaining === 1 ? "text-warn" : "text-faint")}>
                      {s.remaining < 0 ? `${-s.remaining} over` : `${s.remaining} left`}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <ClassSheet data={data} now={now} o={occurrencesOn(data, open.date).find((x) => x.key === open.key) ?? open} onClose={() => setOpen(null)} />
      )}
      {adding && <ExtraClassModal data={data} date={iso} onClose={() => setAdding(false)} />}
    </Card>
  );
}

function UpcomingDeadlines({ data, now }: { data: AppData; now: Date }) {
  const todayIso = toISODate(now);
  const weekIso = toISODate(addDays(now, 7));
  const overdue = data.events.filter((e) => isDeadline(e) && e.status !== "done" && e.date < todayIso);
  const upcoming = data.events
    .filter((e) => e.date >= todayIso && e.date <= weekIso)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const nextExam = data.events
    .filter((e) => e.type === "exam" && e.date > weekIso && e.status !== "done")
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const list = [...overdue, ...upcoming];

  return (
    <Card className="p-4">
      <SectionTitle
        icon={<Flame size={14} />}
        action={
          <Link href="/calendar?view=agenda" className="text-xs text-muted hover:text-fg">
            Agenda →
          </Link>
        }
      >
        Next 7 days
      </SectionTitle>
      {list.length === 0 ? (
        <EmptyState icon={<Sparkles size={18} />} title="Nothing due this week" body="Either you're on top of things or you forgot to add them 👀" />
      ) : (
        <div className="-mx-2 mt-2 divide-y divide-line">
          {list.map((ev) => (
            <EventRow key={ev.id} ev={ev} data={data} now={now} />
          ))}
        </div>
      )}
      {nextExam && (
        <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
          Next exam: <span className="font-medium text-fg">{nextExam.title}</span> — {format(parseISO(nextExam.date), "EEE d MMM")} (
          {differenceInCalendarDays(parseISO(nextExam.date), now)} days)
        </p>
      )}
    </Card>
  );
}
