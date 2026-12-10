"use client";

import { CalendarDays, CalendarRange, ListTodo, Plus } from "lucide-react";
import { useState } from "react";
import { AgendaView } from "@/components/AgendaView";
import { useEventEditor } from "@/components/EventEditor";
import { MonthView } from "@/components/MonthView";
import { PageHeader } from "@/components/PageHeader";
import { Button, Segmented } from "@/components/ui";
import { WeekView } from "@/components/WeekView";
import { useNow } from "@/lib/hooks";
import { useData } from "@/lib/store";
import type { CatMode, EventType } from "@/lib/types";
import { cn } from "@/lib/utils";

type View = "week" | "month" | "agenda";
type Filter = "all" | EventType;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "assignment", label: "Assignments" },
  { value: "cat", label: "CATs" },
  { value: "exam", label: "Exams" },
];

export default function CalendarPage() {
  const data = useData()!;
  const now = useNow();
  const openEditor = useEventEditor();
  // This page only renders in the browser (after local data loads), so reading the URL here is safe.
  const [view, setView] = useState<View>(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    return v === "month" || v === "agenda" ? v : "week";
  });
  const [filter, setFilter] = useState<Filter>("all");
  const [showDone, setShowDone] = useState(false);

  const changeView = (v: View) => {
    setView(v);
    const url = new URL(window.location.href);
    url.searchParams.set("view", v);
    window.history.replaceState(window.history.state, "", url);
  };

  const [catKind, setCatKind] = useState<"all" | CatMode>("all");
  const events = data.events.filter(
    (e) => (filter === "all" || e.type === filter) && (filter !== "cat" || catKind === "all" || (e.catMode ?? "sitting") === catKind)
  );
  const counts = (f: Filter) => data.events.filter((e) => e.status !== "done" && (f === "all" || e.type === f)).length;

  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle="Your week, your deadlines, your doom (organised)."
        actions={
          <>
            <Segmented
              value={view}
              onChange={changeView}
              options={[
                { value: "week", label: <><CalendarRange size={14} /> Week</> },
                { value: "month", label: <><CalendarDays size={14} /> Month</> },
                { value: "agenda", label: <><ListTodo size={14} /> Agenda</> },
              ]}
            />
            <div className="hidden md:block">
              <Button variant="primary" onClick={() => openEditor()}>
                <Plus size={15} /> Add
              </Button>
            </div>
          </>
        }
      />

      {view !== "week" && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition",
                filter === f.value ? "border-transparent bg-fg text-bg" : "border-line-strong text-muted hover:text-fg"
              )}
            >
              {f.label}
              <span className={cn("text-[11px] tabular-nums", filter === f.value ? "opacity-70" : "text-faint")}>{counts(f.value)}</span>
            </button>
          ))}
          {filter === "cat" && (
            <Segmented
              value={catKind}
              onChange={setCatKind}
              options={[
                { value: "all", label: "All CATs" },
                { value: "sitting", label: "Sit-in" },
                { value: "takehome", label: "Take-home" },
              ]}
            />
          )}
          {view === "agenda" && (
            <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="accent-[var(--accent)]" />
              Show completed
            </label>
          )}
        </div>
      )}

      {view === "week" && <WeekView data={data} now={now} />}
      {view === "month" && <MonthView data={data} now={now} events={events} />}
      {view === "agenda" && <AgendaView data={data} now={now} events={events} showDone={showDone} />}
    </>
  );
}
