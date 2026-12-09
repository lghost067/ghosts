"use client";

import { BookOpenCheck, ClipboardList, FileText, MapPin } from "lucide-react";
import { differenceInMinutes, format, parseISO } from "date-fns";
import { toggleEventDone } from "@/lib/actions";
import type { AppData, EventType, SchoolEvent } from "@/lib/types";
import { EVENT_LABEL, cn, daysUntil, fmtTime, tint } from "@/lib/utils";
import { useEventEditor } from "./EventEditor";
import { Badge, Checkbox } from "./ui";

export const EVENT_ICON: Record<EventType, typeof FileText> = {
  assignment: FileText,
  cat: ClipboardList,
  exam: BookOpenCheck,
};

export function dueAt(ev: SchoolEvent) {
  return parseISO(`${ev.date}T${ev.time || "23:59"}`);
}

export function countdown(ev: SchoolEvent, now: Date): { text: string; tone: "bad" | "warn" | "accent" | "muted" | "ok" } {
  const verb = ev.type === "assignment" ? "Due" : "";
  if (ev.status === "done") return { text: ev.type === "assignment" ? "Submitted" : "Done", tone: "ok" };
  const d = daysUntil(ev.date, now);
  const mins = differenceInMinutes(dueAt(ev), now);
  if (mins < 0) {
    if (d === 0) return { text: ev.type === "assignment" ? "Overdue" : "Earlier today", tone: "bad" };
    return { text: ev.type === "assignment" ? `Overdue by ${-d}d` : `${-d}d ago`, tone: ev.type === "assignment" ? "bad" : "muted" };
  }
  if (d === 0) {
    if (mins < 180) return { text: `${verb ? "Due " : ""}in ${mins < 60 ? `${mins}m` : `${Math.round(mins / 60)}h`}`, tone: "bad" };
    return { text: verb ? "Due today" : "Today", tone: "bad" };
  }
  if (d === 1) return { text: verb ? "Due tomorrow" : "Tomorrow", tone: "warn" };
  const text = `${verb ? "Due in" : "In"} ${d} days`;
  if (d <= 3) return { text, tone: "warn" };
  if (d <= 7) return { text, tone: "accent" };
  return { text, tone: "muted" };
}

const TONE: Record<string, string> = {
  bad: "bg-bad/12 text-bad",
  warn: "bg-warn/12 text-warn",
  accent: "bg-accent/12 text-accent",
  muted: "bg-surface-3 text-muted",
  ok: "bg-ok/12 text-ok",
};

export function CountdownBadge({ ev, now }: { ev: SchoolEvent; now: Date }) {
  const c = countdown(ev, now);
  return <Badge className={TONE[c.tone]}>{c.text}</Badge>;
}

export function TypeBadge({ type }: { type: EventType }) {
  const Icon = EVENT_ICON[type];
  return (
    <Badge className={cn("bg-surface-3 text-muted", type === "exam" && "bg-bad/10 text-bad", type === "cat" && "bg-warn/10 text-warn")}>
      <Icon size={11} />
      {EVENT_LABEL[type]}
    </Badge>
  );
}

export function EventRow({ ev, data, now, showDate = true }: { ev: SchoolEvent; data: AppData; now: Date; showDate?: boolean }) {
  const openEditor = useEventEditor();
  const unit = data.units.find((u) => u.id === ev.unitId);
  const color = unit?.color ?? "#71717a";
  const done = ev.status === "done";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openEditor(ev)}
      onKeyDown={(e) => e.key === "Enter" && openEditor(ev)}
      className="group flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2.5 transition hover:bg-surface-2"
    >
      <div className="pt-0.5">
        <Checkbox checked={done} onChange={() => toggleEventDone(ev.id)} color={color} label={`Mark ${ev.title} ${done ? "not done" : "done"}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className={cn("text-sm font-medium", done && "text-faint line-through")}>{ev.title}</p>
          {ev.priority === "high" && !done && <span className="text-[10px] font-semibold tracking-wide text-bad uppercase">High</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
          {unit && (
            <span className="rounded px-1.5 py-px font-mono text-[11px]" style={{ background: tint(color, 0.14), color }}>
              {unit.code}
            </span>
          )}
          <TypeBadge type={ev.type} />
          {showDate && (
            <span className="tabular-nums">
              {format(parseISO(ev.date), "EEE d MMM")}
              {ev.time && ` · ${fmtTime(ev.time)}`}
            </span>
          )}
          {!showDate && ev.time && <span className="tabular-nums">{fmtTime(ev.time)}</span>}
          {ev.venue && (
            <span className="flex items-center gap-1">
              <MapPin size={11} />
              {ev.venue}
            </span>
          )}
        </div>
      </div>
      <CountdownBadge ev={ev} now={now} />
    </div>
  );
}
