"use client";

import { format, isSameYear, parseISO } from "date-fns";
import { CalendarX2 } from "lucide-react";
import type { AppData, SchoolEvent } from "@/lib/types";
import { daysUntil, toISODate } from "@/lib/utils";
import { EventRow, isDeadline } from "./events";
import { Card, EmptyState } from "./ui";

export function AgendaView({ data, now, events, showDone }: { data: AppData; now: Date; events: SchoolEvent[]; showDone: boolean }) {
  const today = toISODate(now);
  const visible = events.filter((e) => showDone || e.status !== "done");
  const overdue = visible.filter((e) => e.date < today && e.status !== "done" && isDeadline(e));
  const past = visible.filter((e) => e.date < today && !overdue.includes(e));
  const upcoming = visible.filter((e) => e.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const groups = new Map<string, SchoolEvent[]>();
  for (const e of upcoming) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);

  if (!overdue.length && !upcoming.length && !past.length) {
    return (
      <Card>
        <EmptyState icon={<CalendarX2 size={18} />} title="Nothing here" body="Add assignments, CATs and exams with the + button." />
      </Card>
    );
  }

  const heading = (iso: string) => {
    const d = daysUntil(iso, now);
    const date = parseISO(iso);
    const label = format(date, isSameYear(date, now) ? "EEEE d MMMM" : "EEEE d MMMM yyyy");
    if (d === 0) return { main: "Today", sub: label };
    if (d === 1) return { main: "Tomorrow", sub: label };
    return { main: label, sub: d < 14 ? `in ${d} days` : `in ${Math.round(d / 7)} weeks` };
  };

  return (
    <div className="space-y-5">
      {overdue.length > 0 && (
        <Section title="Overdue" sub="Still not submitted 😬" tone="text-bad">
          {overdue.map((e) => (
            <EventRow key={e.id} ev={e} data={data} now={now} />
          ))}
        </Section>
      )}
      {[...groups.entries()].map(([iso, evs]) => {
        const h = heading(iso);
        return (
          <Section key={iso} title={h.main} sub={h.sub}>
            {evs.map((e) => (
              <EventRow key={e.id} ev={e} data={data} now={now} showDate={false} />
            ))}
          </Section>
        );
      })}
      {showDone && past.length > 0 && (
        <Section title="Past" sub="Done and dusted">
          {past
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e) => (
              <EventRow key={e.id} ev={e} data={data} now={now} />
            ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, sub, tone, children }: { title: string; sub?: string; tone?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-baseline gap-2 px-1">
        <h3 className={`text-sm font-semibold ${tone ?? ""}`}>{title}</h3>
        {sub && <span className="text-xs text-faint">{sub}</span>}
      </div>
      <Card className="divide-y divide-line px-2 py-1">{children}</Card>
    </section>
  );
}
