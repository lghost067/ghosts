"use client";

import { addDays, addMonths, endOfMonth, format, isSameDay, isSameMonth, parseISO, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { breakOn, effectiveEndDate } from "@/lib/schedule";
import type { AppData, SchoolEvent } from "@/lib/types";
import { DAYS_SHORT, cn, tint, toISODate, weekStart } from "@/lib/utils";
import { useEventEditor } from "./EventEditor";
import { EventRow } from "./events";
import { Button, Card } from "./ui";

export function MonthView({ data, now, events }: { data: AppData; now: Date; events: SchoolEvent[] }) {
  const [month, setMonth] = useState(() => startOfMonth(now));
  const [selected, setSelected] = useState(() => toISODate(now));
  const openEditor = useEventEditor();

  const gridStart = weekStart(month);
  const weeks = Math.ceil((endOfMonth(month).getTime() - gridStart.getTime()) / (7 * 864e5));
  const cells = Array.from({ length: Math.max(5, weeks) * 7 }, (_, i) => addDays(gridStart, i));
  const byDate = new Map<string, SchoolEvent[]>();
  for (const e of events) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const color = (e: SchoolEvent) => data.units.find((u) => u.id === e.unitId)?.color ?? "#888";

  const sem = data.semester;
  const semEnd = effectiveEndDate(data);
  const selectedEvents = (byDate.get(selected) ?? []).sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="mb-4 flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            <ChevronLeft size={18} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            <ChevronRight size={18} />
          </Button>
          <p className="ml-1 text-sm font-semibold">{format(month, "MMMM yyyy")}</p>
          {!isSameMonth(month, now) && (
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => {
                setMonth(startOfMonth(now));
                setSelected(toISODate(now));
              }}
            >
              Today
            </Button>
          )}
        </div>
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="grid grid-cols-7 border-b border-line">
            {DAYS_SHORT.map((d) => (
              <div key={d} className="px-2 py-2 text-center text-[11px] font-medium text-faint">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((date, i) => {
              const iso = toISODate(date);
              const evs = byDate.get(iso) ?? [];
              const inMonth = isSameMonth(date, month);
              const isToday = isSameDay(date, now);
              const isSel = iso === selected;
              const brk = breakOn(data, iso);
              const semEdge = brk
                ? brk.start === iso || date.getDate() === 1 || i === 0
                  ? `🏖️ ${brk.name}`
                  : null
                : sem && (iso === sem.startDate ? "Sem starts" : iso === semEnd ? "Sem ends" : null);
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelected(iso)}
                  onDoubleClick={() => openEditor({ date: iso })}
                  className={cn(
                    "relative flex min-h-[62px] flex-col items-stretch gap-1 border-line p-1 text-left transition sm:min-h-[96px] sm:p-1.5",
                    i % 7 !== 0 && "border-l",
                    i >= 7 && "border-t",
                    !inMonth && "bg-bg/40 text-faint",
                    brk && "bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--line)_8px_9px)]",
                    isSel ? "bg-accent/[0.08] ring-1 ring-accent/40 ring-inset" : "hover:bg-surface-2"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center self-start rounded-full text-xs font-medium tabular-nums",
                      isToday && "bg-accent text-accent-fg"
                    )}
                  >
                    {format(date, "d")}
                  </span>
                  {semEdge && <span className="hidden truncate text-[9.5px] text-faint sm:block">{semEdge}</span>}
                  {/* Phone: dots. Desktop: pills */}
                  <div className="flex flex-wrap gap-0.5 sm:hidden">
                    {evs.slice(0, 4).map((e) => (
                      <span key={e.id} className={cn("h-1.5 w-1.5 rounded-full", e.status === "done" && "opacity-40")} style={{ background: color(e) }} />
                    ))}
                  </div>
                  <div className="hidden space-y-0.5 sm:block">
                    {evs.slice(0, 3).map((e) => (
                      <div
                        key={e.id}
                        className={cn("truncate rounded px-1 py-px text-[10.5px] font-medium", e.status === "done" && "line-through opacity-50")}
                        style={{ background: tint(color(e), 0.16), color: color(e) }}
                      >
                        {e.type === "exam" ? "🎓 " : e.type === "cat" ? (e.catMode === "takehome" ? "🏠 " : "📝 ") : ""}
                        {e.title}
                      </div>
                    ))}
                    {evs.length > 3 && <div className="px-1 text-[10px] text-faint">+{evs.length - 3} more</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-2 text-xs text-faint">Tip: double-click a day to add something on it.</p>
      </div>

      <Card className="h-fit p-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">{format(parseISO(selected), "EEEE d MMMM")}</p>
          <Button size="sm" variant="ghost" onClick={() => openEditor({ date: selected })}>
            <Plus size={14} /> Add
          </Button>
        </div>
        {selectedEvents.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted">Nothing due. Free real estate 🏝️</p>
        ) : (
          <div className="-mx-2 divide-y divide-line">
            {selectedEvents.map((e) => (
              <EventRow key={e.id} ev={e} data={data} now={now} showDate={false} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
