"use client";

import { addDays, addWeeks, format, isSameDay, parseISO } from "date-fns";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { effectiveEndDate, inExamPeriod, isSkipped, occurrencesBetween, breakOn, teachingWeekOf, visible, type Occurrence } from "@/lib/schedule";
import type { AppData, DayIndex } from "@/lib/types";
import { DAYS, DAYS_SHORT, cn, dayIndexOf, fmtRange, fmtTime, minutesOf, tint, toISODate, weekStart } from "@/lib/utils";
import { ClassSheet, ExtraClassModal, StatusBadge, WhereLabel } from "./classes";
import { useEventEditor } from "./EventEditor";
import { eventLabel } from "./events";
import { Badge, Button } from "./ui";

const HOUR_PX = 56;

export function WeekView({ data, now }: { data: AppData; now: Date }) {
  const [anchor, setAnchor] = useState(() => weekStart(now));
  const [mobileDay, setMobileDay] = useState<DayIndex>(() => dayIndexOf(now));
  const [selected, setSelected] = useState<Occurrence | null>(null);
  const [addingExtra, setAddingExtra] = useState<string | null>(null);
  const openEditor = useEventEditor();

  const sem = data.semester;
  const semEnd = effectiveEndDate(data);
  const inTeaching = (iso: string) => !!sem && iso >= sem.startDate && !!semEnd && iso <= semEnd && !inExamPeriod(data, iso);

  const weekIso = [0, 1, 2, 3, 4, 5, 6].map((d) => toISODate(addDays(anchor, d)));
  // Same teaching-week numbers the "runs in weeks" feature uses (breaks that push the semester back pause it).
  const labelDay = weekIso.find((iso) => inTeaching(iso) && !breakOn(data, iso));
  const weekNo = labelDay ? teachingWeekOf(data, labelDay) : null;
  const examDays = weekIso.filter((iso) => inExamPeriod(data, iso));
  const occ = occurrencesBetween(data, weekIso[0], weekIso[6]);
  const weekendUsed = data.timetable.some((s) => s.day >= 5) || occ.some((o) => dayIndexOf(parseISO(o.date)) >= 5);
  const days = (weekendUsed ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]) as DayIndex[];
  const onDay = (d: DayIndex) => occ.filter((o) => o.date === weekIso[d]);

  const starts = [...data.timetable.map((s) => s.start), ...occ.map((o) => o.start)].map(minutesOf);
  const ends = [...data.timetable.map((s) => s.end), ...occ.map((o) => o.end)].map(minutesOf);
  const minH = Math.min(8, ...starts.map((m) => Math.floor(m / 60)));
  const maxH = Math.max(17, ...ends.map((m) => Math.ceil(m / 60)));
  const hours = Array.from({ length: maxH - minH }, (_, i) => minH + i);

  const eventsOn = (iso: string) => data.events.filter((e) => e.date === iso);
  const unitOf = (id: string) => data.units.find((u) => u.id === id);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const breaksThisWeek = data.breaks.filter((b) => b.start <= weekIso[6] && b.end >= weekIso[0]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setAnchor(addWeeks(anchor, -1))} aria-label="Previous week">
            <ChevronLeft size={18} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setAnchor(addWeeks(anchor, 1))} aria-label="Next week">
            <ChevronRight size={18} />
          </Button>
          <div className="ml-1">
            <p className="text-sm font-semibold">
              {format(anchor, "d MMM")} – {format(addDays(anchor, 6), "d MMM yyyy")}
            </p>
            {sem && (
              <p className="text-xs text-faint">
                {[
                  weekNo !== null
                    ? `Teaching week ${weekNo} of ${sem.teachingWeeks}`
                    : examDays.length
                      ? "📝 Exam period"
                      : breaksThisWeek.length
                        ? ""
                        : "Outside teaching weeks",
                  weekNo !== null && examDays.length ? "📝 Exams start" : "",
                  breaksThisWeek.length ? `🏖️ ${breaksThisWeek.map((b) => b.name).join(", ")}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {!isSameDay(anchor, weekStart(now)) && (
            <Button variant="outline" size="sm" onClick={() => setAnchor(weekStart(now))}>
              This week
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setAddingExtra(weekIso[Math.min(mobileDay, 6)])} disabled={!data.units.length}>
            <Plus size={14} /> Extra class
          </Button>
        </div>
      </div>

      {/* Mobile: one day at a time */}
      <div className="md:hidden">
        <div className="mb-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const count = onDay(d).filter((o) => visible(o) && o.status !== "cancelled" && o.status !== "replaced").length;
            const brk = breakOn(data, weekIso[d]);
            return (
              <button
                key={d}
                type="button"
                onClick={() => setMobileDay(d)}
                className={cn(
                  "flex flex-col items-center rounded-lg py-1.5 text-xs transition",
                  mobileDay === d ? "bg-surface-3 text-fg" : "text-muted",
                  weekIso[d] === toISODate(now) && mobileDay !== d && "text-accent",
                  (brk || examDays.includes(weekIso[d])) && "opacity-60"
                )}
              >
                <span className="font-medium">{DAYS_SHORT[d]}</span>
                <span className="text-[15px] font-semibold tabular-nums">{format(parseISO(weekIso[d]), "d")}</span>
                <span className="mt-0.5 flex h-1 gap-0.5">
                  {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
                    <span key={i} className="h-1 w-1 rounded-full bg-current opacity-60" />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        {(() => {
          const iso = weekIso[mobileDay];
          const list = onDay(mobileDay);
          const brk = breakOn(data, iso);
          const evs = eventsOn(iso);
          const shown = list.filter(visible);
          return (
            <div className="space-y-2">
              {brk && <p className="rounded-lg border border-dashed border-line-strong px-3 py-2 text-center text-[13px] text-muted">🏖️ {brk.name}: no regular classes</p>}
              {examDays.includes(iso) && (
                <p className="rounded-lg border border-dashed border-line-strong px-3 py-2 text-center text-[13px] text-muted">📝 Exam period: no regular classes</p>
              )}
              {evs.map((e) => (
                <button key={e.id} type="button" onClick={() => openEditor(e)} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2 text-left text-xs">
                  <Badge className="bg-warn/12 text-warn">{eventLabel(e)}</Badge>
                  <span className="truncate font-medium">{e.title}</span>
                  {e.time && <span className="ml-auto text-faint">{fmtTime(e.time)}</span>}
                </button>
              ))}
              {!brk && !inTeaching(iso) && shown.length > 0 && <p className="px-1 text-xs text-faint">Outside teaching weeks.</p>}
              {shown.length === 0 && !brk && !examDays.includes(iso) && <p className="rounded-lg border border-line px-3 py-8 text-center text-sm text-muted">No classes on {DAYS[mobileDay]} 😌</p>}
              {shown.map((o) => {
                const unit = unitOf(o.unitId);
                if (!unit) return null;
                const skipped = isSkipped(data, o);
                const off = o.status === "cancelled" || o.status === "replaced";
                return (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => setSelected(o)}
                    className={cn("flex w-full gap-3 rounded-lg border border-line p-3 text-left", (skipped || off) && "opacity-55")}
                    style={{ background: tint(unit.color, 0.07) }}
                  >
                    <div className="w-1 rounded-full" style={{ background: unit.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-muted">
                        {fmtRange(o.start, o.end)} <StatusBadge o={o} />
                        {skipped && <Badge className="bg-bad/12 text-bad">Skipped</Badge>}
                      </p>
                      <p className={cn("text-sm font-medium", (skipped || o.status === "cancelled") && "line-through")}>
                        <span className="font-mono text-xs" style={{ color: unit.color }}>
                          {unit.code}
                        </span>{" "}
                        {unit.name}
                      </p>
                      <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-faint">
                        {o.kind} · <WhereLabel o={o} />
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* Desktop: time-blocking grid */}
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
        <div className="grid border-b border-line" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => {
            const iso = weekIso[d];
            const today = iso === toISODate(now);
            const brk = breakOn(data, iso);
            return (
              <div key={d} className={cn("min-h-[64px] border-l border-line px-2 py-2", today && "bg-accent/[0.05]")}>
                <div className="flex items-baseline gap-1.5">
                  <span className={cn("text-xs font-medium text-muted", today && "text-accent")}>{DAYS_SHORT[d]}</span>
                  <span className={cn("text-lg font-semibold tabular-nums", today && "text-accent")}>{format(parseISO(iso), "d")}</span>
                </div>
                <div className="mt-1 space-y-1">
                  {brk && <p className="truncate text-[10.5px] font-medium text-faint">🏖️ {brk.name}</p>}
                  {examDays.includes(iso) && <p className="truncate text-[10.5px] font-medium text-faint">📝 Exams</p>}
                  {eventsOn(iso).map((e) => {
                    const u = e.unitId ? unitOf(e.unitId) : undefined;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => openEditor(e)}
                        className={cn("block w-full truncate rounded px-1.5 py-0.5 text-left text-[10.5px] font-medium", e.status === "done" && "line-through opacity-50")}
                        style={{ background: tint(u?.color ?? "#888", 0.16), color: u?.color ?? "var(--muted)" }}
                        title={e.title}
                      >
                        {eventLabel(e)} · {e.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <div className="scrollbar-thin relative max-h-[70vh] overflow-y-auto">
          <div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
            <div className="relative">
              {hours.map((h) => (
                <div key={h} className="relative text-right" style={{ height: HOUR_PX }}>
                  <span className="absolute top-1 right-2 text-[10.5px] text-faint tabular-nums">{fmtTime(`${h}:00`)}</span>
                </div>
              ))}
            </div>
            {days.map((d) => {
              const iso = weekIso[d];
              const today = iso === toISODate(now);
              const brk = breakOn(data, iso);
              const muted = brk || !inTeaching(iso);
              return (
                <div
                  key={d}
                  className={cn(
                    "relative border-l border-line",
                    today && "bg-accent/[0.03]",
                    muted && "bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--line)_8px_9px)]"
                  )}
                >
                  {hours.map((h) => (
                    <div key={h} className="border-t border-line first:border-t-0" style={{ height: HOUR_PX }} />
                  ))}
                  {onDay(d)
                    .filter(visible)
                    .map((o) => {
                      const unit = unitOf(o.unitId);
                      if (!unit) return null;
                      const top = ((minutesOf(o.start) - minH * 60) / 60) * HOUR_PX;
                      const height = Math.max(24, ((minutesOf(o.end) - minutesOf(o.start)) / 60) * HOUR_PX - 3);
                      const skipped = isSkipped(data, o);
                      const off = o.status === "cancelled" || o.status === "replaced";
                      return (
                        <button
                          key={o.key}
                          type="button"
                          onClick={() => setSelected(o)}
                          className={cn(
                            "absolute inset-x-1 overflow-hidden rounded-md border-l-[3px] px-2 py-1.5 text-left transition hover:brightness-125",
                            (skipped || off) && "opacity-45",
                            o.status === "extra" && "border-dashed",
                            !inTeaching(iso) && o.status === "regular" && "opacity-40"
                          )}
                          style={{ top: top + 1, height, background: tint(unit.color, 0.14), borderColor: unit.color }}
                        >
                          <p className={cn("flex items-center gap-1 truncate text-[12px] leading-tight font-semibold", (skipped || o.status === "cancelled") && "line-through")} style={{ color: unit.color }}>
                            {unit.code} <span className="font-normal opacity-80">{o.kind !== "Lecture" ? o.kind : ""}</span>
                            {o.mode === "online" && <span className="font-normal no-underline">💻</span>}
                          </p>
                          {height > 40 && <p className="truncate text-[11.5px] leading-tight font-medium text-fg">{unit.name}</p>}
                          {height > 60 && (
                            <p className="mt-0.5 truncate text-[10.5px] text-muted">
                              {o.mode === "online" ? "Online" : o.venue} · {fmtTime(o.start)}
                            </p>
                          )}
                          {height > 76 && o.status !== "regular" && (
                            <span className="mt-0.5 inline-block">
                              <StatusBadge o={o} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  {today && nowMins >= minH * 60 && nowMins <= maxH * 60 && (
                    <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMins - minH * 60) / 60) * HOUR_PX }}>
                      <span className="-ml-1 h-2 w-2 rounded-full bg-bad" />
                      <span className="h-px flex-1 bg-bad" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {selected && (
        <ClassSheet
          data={data}
          now={now}
          o={occurrencesBetween(data, selected.date, selected.date).find((x) => x.key === selected.key) ?? selected}
          onClose={() => setSelected(null)}
        />
      )}
      {addingExtra && <ExtraClassModal data={data} date={addingExtra} onClose={() => setAddingExtra(null)} />}
    </div>
  );
}
