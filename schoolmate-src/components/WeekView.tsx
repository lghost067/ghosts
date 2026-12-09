"use client";

import { addDays, addWeeks, differenceInCalendarDays, format, isAfter, isBefore, isSameDay, parseISO } from "date-fns";
import { Check, ChevronLeft, ChevronRight, MapPin, User, X } from "lucide-react";
import { useState } from "react";
import { toggleSlotSkip } from "@/lib/actions";
import type { AppData, DayIndex, Slot } from "@/lib/types";
import { DAYS, DAYS_SHORT, EVENT_LABEL, cn, dayIndexOf, fmtRange, fmtTime, minutesOf, tint, toISODate, weekStart } from "@/lib/utils";
import { useEventEditor } from "./EventEditor";
import { Badge, Button, Modal } from "./ui";

const HOUR_PX = 56;

export function WeekView({ data, now }: { data: AppData; now: Date }) {
  const [anchor, setAnchor] = useState(() => weekStart(now));
  const [mobileDay, setMobileDay] = useState<DayIndex>(() => Math.min(dayIndexOf(now), 6) as DayIndex);
  const [selected, setSelected] = useState<{ slot: Slot; date: Date } | null>(null);
  const openEditor = useEventEditor();

  const sem = data.semester;
  const semStart = sem ? weekStart(parseISO(sem.startDate)) : null;
  const weekNo = semStart ? Math.floor(differenceInCalendarDays(anchor, semStart) / 7) + 1 : null;
  const inTeaching = (d: Date) => !!sem && !isBefore(d, parseISO(sem.startDate)) && !isAfter(d, parseISO(sem.endDate));

  const weekendUsed = data.timetable.some((s) => s.day >= 5);
  const days = (weekendUsed ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]) as DayIndex[];

  const starts = data.timetable.map((s) => minutesOf(s.start));
  const ends = data.timetable.map((s) => minutesOf(s.end));
  const minH = Math.min(8, ...starts.map((m) => Math.floor(m / 60)));
  const maxH = Math.max(17, ...ends.map((m) => Math.ceil(m / 60)));
  const hours = Array.from({ length: maxH - minH }, (_, i) => minH + i);

  const eventsOn = (d: Date) => data.events.filter((e) => e.date === toISODate(d));
  const unitOf = (id: string) => data.units.find((u) => u.id === id);
  const isSkipped = (slot: Slot, d: Date) => data.absences.some((a) => a.slotId === slot.id && a.date === toISODate(d));
  const nowMins = now.getHours() * 60 + now.getMinutes();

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
            {weekNo !== null && sem && (
              <p className="text-xs text-faint">
                {weekNo >= 1 && weekNo <= sem.teachingWeeks ? `Teaching week ${weekNo} of ${sem.teachingWeeks}` : "Outside teaching weeks"}
              </p>
            )}
          </div>
        </div>
        {!isSameDay(anchor, weekStart(now)) && (
          <Button variant="outline" size="sm" onClick={() => setAnchor(weekStart(now))}>
            This week
          </Button>
        )}
      </div>

      {/* Mobile: one day at a time */}
      <div className="md:hidden">
        <div className="mb-3 grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const date = addDays(anchor, d);
            const count = data.timetable.filter((s) => s.day === d).length;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setMobileDay(d)}
                className={cn(
                  "flex flex-col items-center rounded-lg py-1.5 text-xs transition",
                  mobileDay === d ? "bg-surface-3 text-fg" : "text-muted",
                  isSameDay(date, now) && mobileDay !== d && "text-accent"
                )}
              >
                <span className="font-medium">{DAYS_SHORT[d]}</span>
                <span className="text-[15px] font-semibold tabular-nums">{format(date, "d")}</span>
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
          const date = addDays(anchor, mobileDay);
          const slots = data.timetable.filter((s) => s.day === mobileDay).sort((a, b) => a.start.localeCompare(b.start));
          const evs = eventsOn(date);
          return (
            <div className="space-y-2">
              {evs.map((e) => (
                <button key={e.id} type="button" onClick={() => openEditor(e)} className="flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2 text-left text-xs">
                  <Badge className="bg-warn/12 text-warn">{EVENT_LABEL[e.type]}</Badge>
                  <span className="truncate font-medium">{e.title}</span>
                  {e.time && <span className="ml-auto text-faint">{fmtTime(e.time)}</span>}
                </button>
              ))}
              {!inTeaching(date) && slots.length > 0 && <p className="px-1 text-xs text-faint">Outside teaching weeks — showing your regular timetable.</p>}
              {slots.length === 0 && <p className="rounded-lg border border-line px-3 py-8 text-center text-sm text-muted">No classes on {DAYS[mobileDay]} 😌</p>}
              {slots.map((slot) => {
                const unit = unitOf(slot.unitId);
                if (!unit) return null;
                const skipped = isSkipped(slot, date);
                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelected({ slot, date })}
                    className={cn("flex w-full gap-3 rounded-lg border border-line p-3 text-left", skipped && "opacity-50")}
                    style={{ background: tint(unit.color, 0.07) }}
                  >
                    <div className="w-1 rounded-full" style={{ background: unit.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs tabular-nums text-muted">{fmtRange(slot.start, slot.end)}</p>
                      <p className={cn("text-sm font-medium", skipped && "line-through")}>
                        <span className="font-mono text-xs" style={{ color: unit.color }}>
                          {unit.code}
                        </span>{" "}
                        {unit.name}
                      </p>
                      <p className="mt-0.5 text-xs text-faint">
                        {slot.kind} · {slot.venue || "—"} · {unit.lecturer}
                      </p>
                    </div>
                    {skipped && <Badge className="self-start bg-bad/12 text-bad">Skipped</Badge>}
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
            const date = addDays(anchor, d);
            const today = isSameDay(date, now);
            const evs = eventsOn(date);
            return (
              <div key={d} className={cn("min-h-[64px] border-l border-line px-2 py-2", today && "bg-accent/[0.05]")}>
                <div className="flex items-baseline gap-1.5">
                  <span className={cn("text-xs font-medium text-muted", today && "text-accent")}>{DAYS_SHORT[d]}</span>
                  <span className={cn("text-lg font-semibold tabular-nums", today && "text-accent")}>{format(date, "d")}</span>
                </div>
                <div className="mt-1 space-y-1">
                  {evs.map((e) => {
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
                        {EVENT_LABEL[e.type]} · {e.title}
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
              const date = addDays(anchor, d);
              const today = isSameDay(date, now);
              const slots = data.timetable.filter((s) => s.day === d);
              const teaching = inTeaching(date);
              return (
                <div key={d} className={cn("relative border-l border-line", today && "bg-accent/[0.03]", !teaching && "bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--line)_8px_9px)]")}>
                  {hours.map((h) => (
                    <div key={h} className="border-t border-line first:border-t-0" style={{ height: HOUR_PX }} />
                  ))}
                  {slots.map((slot) => {
                    const unit = unitOf(slot.unitId);
                    if (!unit) return null;
                    const top = ((minutesOf(slot.start) - minH * 60) / 60) * HOUR_PX;
                    const height = Math.max(24, ((minutesOf(slot.end) - minutesOf(slot.start)) / 60) * HOUR_PX - 3);
                    const skipped = isSkipped(slot, date);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSelected({ slot, date })}
                        className={cn(
                          "absolute inset-x-1 overflow-hidden rounded-md border-l-[3px] px-2 py-1.5 text-left transition hover:brightness-125",
                          skipped && "opacity-45",
                          !teaching && "opacity-40"
                        )}
                        style={{ top: top + 1, height, background: tint(unit.color, 0.14), borderColor: unit.color }}
                      >
                        <p className={cn("truncate text-[12px] leading-tight font-semibold", skipped && "line-through")} style={{ color: unit.color }}>
                          {unit.code} <span className="font-normal opacity-80">{slot.kind !== "Lecture" ? slot.kind : ""}</span>
                        </p>
                        {height > 40 && <p className="truncate text-[11.5px] leading-tight font-medium text-fg">{unit.name}</p>}
                        {height > 60 && (
                          <p className="mt-0.5 truncate text-[10.5px] text-muted">
                            {slot.venue} · {fmtTime(slot.start)}
                          </p>
                        )}
                        {height > 90 && <p className="truncate text-[10.5px] text-faint">{unit.lecturer}</p>}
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

      {selected && <SlotModal data={data} now={now} slot={selected.slot} date={selected.date} onClose={() => setSelected(null)} />}
    </div>
  );
}

function SlotModal({ data, now, slot, date, onClose }: { data: AppData; now: Date; slot: Slot; date: Date; onClose: () => void }) {
  const unit = data.units.find((u) => u.id === slot.unitId)!;
  const skipped = data.absences.some((a) => a.slotId === slot.id && a.date === toISODate(date));
  const future = isAfter(date, now) && !isSameDay(date, now);
  return (
    <Modal open onClose={onClose} title={`${unit.code} · ${unit.name}`}>
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: unit.color }} />
          <span className="font-medium">
            {format(date, "EEEE d MMM")} · {fmtRange(slot.start, slot.end)}
          </span>
        </div>
        <p className="flex items-center gap-2 text-muted">
          <MapPin size={14} /> {slot.venue || "No venue"} · {slot.kind}
        </p>
        <p className="flex items-center gap-2 text-muted">
          <User size={14} /> {unit.lecturer || "No lecturer"}
        </p>
        <div className="rounded-lg border border-line bg-surface-2 p-3">
          {future ? (
            <p className="text-[13px] text-muted">This class hasn’t happened yet — come back and log it if you miss it.</p>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px]">{skipped ? "You skipped this class." : "Marked as attended."}</p>
              <Button variant={skipped ? "outline" : "danger"} size="sm" onClick={() => toggleSlotSkip(slot, date)}>
                {skipped ? (
                  <>
                    <Check size={14} /> I actually went
                  </>
                ) : (
                  <>
                    <X size={14} /> Mark skipped
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
