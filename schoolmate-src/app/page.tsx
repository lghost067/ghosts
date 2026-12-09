"use client";

import { addDays, differenceInCalendarDays, format, isAfter, isBefore, parseISO } from "date-fns";
import { ArrowRight, CalendarClock, Check, Coffee, Flame, MapPin, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { BackupBanner } from "@/components/account";
import { BudgetRow, SkipBadge } from "@/components/attendance";
import { EventRow } from "@/components/events";
import { PageHeader } from "@/components/PageHeader";
import { Badge, Button, Card, EmptyState, SectionTitle } from "@/components/ui";
import { toggleSlotSkip } from "@/lib/actions";
import { allStats, byRisk } from "@/lib/attendance";
import { useNow } from "@/lib/hooks";
import { clearAll, useData } from "@/lib/store";
import type { AppData } from "@/lib/types";
import { cn, dayIndexOf, fmtRange, minutesOf, plural, tint, toISODate } from "@/lib/utils";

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
    const end = parseISO(semester.endDate);
    if (isBefore(now, start)) weekLabel = `Starts in ${plural(differenceInCalendarDays(start, now), "day")}`;
    else if (isAfter(now, addDays(end, 1))) weekLabel = "Semester over 🎉";
    else weekLabel = `Week ${Math.min(semester.teachingWeeks, Math.floor(differenceInCalendarDays(now, start) / 7) + 1)} of ${semester.teachingWeeks}`;
  }

  return (
    <>
      {data.isSample && <SampleBanner />}
      <BackupBanner />
      <PageHeader
        title={`${greeting(now)} 👋`}
        subtitle={
          <>
            {format(now, "EEEE, d MMMM")}
            {weekLabel && <span className="text-faint"> · {weekLabel}</span>}
          </>
        }
      />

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
  const today = dayIndexOf(now);
  const iso = toISODate(now);
  const sem = data.semester!;
  const inSemester = !isBefore(now, parseISO(sem.startDate)) && !isAfter(now, addDays(parseISO(sem.endDate), 1));
  const slots = inSemester
    ? data.timetable.filter((s) => s.day === today).sort((a, b) => a.start.localeCompare(b.start))
    : [];
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const statsById = new Map(allStats(data, now).map((s) => [s.unit.id, s]));

  return (
    <Card className="p-4">
      <SectionTitle
        icon={<CalendarClock size={14} />}
        action={
          <Link href="/calendar" className="text-xs text-muted hover:text-fg">
            Timetable →
          </Link>
        }
      >
        Today’s classes
      </SectionTitle>
      {slots.length === 0 ? (
        <EmptyState
          icon={<Coffee size={18} />}
          title={inSemester ? "No classes today" : "Outside teaching weeks"}
          body={inSemester ? "Free day. Maybe knock out a deadline?" : "Enjoy the break."}
        />
      ) : (
        <ul className="mt-3 space-y-2">
          {slots.map((slot) => {
            const unit = data.units.find((u) => u.id === slot.unitId);
            if (!unit) return null;
            const skipped = data.absences.some((a) => a.slotId === slot.id && a.date === iso);
            const live = nowMins >= minutesOf(slot.start) && nowMins < minutesOf(slot.end);
            const over = nowMins >= minutesOf(slot.end);
            const s = statsById.get(unit.id)!;
            return (
              <li
                key={slot.id}
                className={cn(
                  "flex items-center gap-3 rounded-lg border border-line p-3 transition",
                  skipped && "opacity-60",
                  live && !skipped && "border-accent/40 bg-accent/[0.04]"
                )}
              >
                <div className="w-1 self-stretch rounded-full" style={{ background: unit.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium tabular-nums text-muted">{fmtRange(slot.start, slot.end)}</span>
                    {live && !skipped && <Badge className="bg-accent/15 text-accent">● Now</Badge>}
                    {over && !skipped && <Badge className="bg-surface-3 text-faint">Done</Badge>}
                    {skipped && <Badge className="bg-bad/12 text-bad">Skipped</Badge>}
                  </div>
                  <p className={cn("mt-0.5 truncate text-sm font-medium", skipped && "line-through")}>
                    <span className="font-mono text-xs" style={{ color: unit.color }}>
                      {unit.code}
                    </span>{" "}
                    {unit.name}
                    <span className="text-faint"> · {slot.kind}</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-faint">
                    <MapPin size={11} className="shrink-0" /> {slot.venue || "No venue"} · {unit.lecturer}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Button
                    size="sm"
                    variant={skipped ? "outline" : "secondary"}
                    onClick={() => toggleSlotSkip(slot, now)}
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
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function UpcomingDeadlines({ data, now }: { data: AppData; now: Date }) {
  const todayIso = toISODate(now);
  const weekIso = toISODate(addDays(now, 7));
  const overdue = data.events.filter((e) => e.type === "assignment" && e.status !== "done" && e.date < todayIso);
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
