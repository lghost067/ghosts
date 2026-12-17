"use client";

import { BookOpenCheck, ClipboardList, FileText, Hourglass, House, MapPin, StickyNote } from "lucide-react";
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

/** Things you hand in by a due date (assignments, take-home CATs) rather than sit at a set time. */
export function isDeadline(ev: SchoolEvent) {
  return ev.type === "assignment" || (ev.type === "cat" && ev.catMode === "takehome");
}

export function eventLabel(ev: SchoolEvent) {
  return ev.type === "cat" && ev.catMode === "takehome" ? "Take-home CAT" : EVENT_LABEL[ev.type];
}

export function countdown(ev: SchoolEvent, now: Date): { text: string; tone: "bad" | "warn" | "accent" | "muted" | "ok" } {
  const deadline = isDeadline(ev);
  const verb = deadline ? "Due" : "";
  if (ev.status === "done") return { text: deadline ? "Submitted" : "Done", tone: "ok" };
  if (ev.releaseDate && ev.releaseDate > format(now, "yyyy-MM-dd")) {
    const r = daysUntil(ev.releaseDate, now);
    return { text: r === 1 ? "Out tomorrow" : `Out in ${r} days`, tone: "muted" };
  }
  const d = daysUntil(ev.date, now);
  const mins = differenceInMinutes(dueAt(ev), now);
  if (mins < 0) {
    if (d === 0) return { text: deadline ? "Overdue" : "Earlier today", tone: "bad" };
    return { text: deadline ? `Overdue by ${-d}d` : `${-d}d ago`, tone: deadline ? "bad" : "muted" };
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

export function TypeBadge({ ev }: { ev: SchoolEvent }) {
  const takehome = ev.type === "cat" && ev.catMode === "takehome";
  const Icon = takehome ? House : EVENT_ICON[ev.type];
  return (
    <Badge className={cn("bg-surface-3 text-muted", ev.type === "exam" && "bg-bad/10 text-bad", ev.type === "cat" && "bg-warn/10 text-warn")}>
      <Icon size={11} />
      {eventLabel(ev)}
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
          <TypeBadge ev={ev} />
          {/* "To do" is the default and "done" already shows (tick, strike-through, "Submitted"). */}
          {ev.status === "in_progress" && (
            <Badge className="bg-accent/12 text-accent">
              <Hourglass size={11} />
              In progress
            </Badge>
          )}
          {showDate && (
            <span className="tabular-nums">
              {isDeadline(ev) ? "Due " : ""}
              {format(parseISO(ev.date), "EEE d MMM")}
              {ev.time && ` · ${fmtTime(ev.time)}${ev.endTime ? `–${fmtTime(ev.endTime)}` : ""}`}
            </span>
          )}
          {!showDate && ev.time && (
            <span className="tabular-nums">
              {fmtTime(ev.time)}
              {ev.endTime ? `–${fmtTime(ev.endTime)}` : ""}
            </span>
          )}
          {ev.venue && (
            <span className="flex items-center gap-1">
              <MapPin size={11} />
              {ev.venue}
            </span>
          )}
        </div>
        {ev.notes.trim() && (
          <p className={cn("mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed", done ? "text-faint" : "text-muted")}>
            <StickyNote size={12} className="mt-[3px] shrink-0" aria-label="Note" />
            <span className="line-clamp-2 break-words whitespace-pre-line">{ev.notes.trim()}</span>
          </p>
        )}
      </div>
      <CountdownBadge ev={ev} now={now} />
    </div>
  );
}
