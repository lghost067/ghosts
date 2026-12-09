"use client";

import { BookOpenCheck, ClipboardList, FileText, Inbox } from "lucide-react";
import { useNow } from "@/lib/hooks";
import { useData } from "@/lib/store";
import type { EventType } from "@/lib/types";
import { EVENT_LABEL } from "@/lib/utils";
import { useEventEditor } from "../EventEditor";
import { EventRow } from "../events";
import { Button, Card, EmptyState } from "../ui";

const ADD: { type: EventType; icon: typeof FileText }[] = [
  { type: "assignment", icon: FileText },
  { type: "cat", icon: ClipboardList },
  { type: "exam", icon: BookOpenCheck },
];

export function EventsEditor() {
  const data = useData()!;
  const now = useNow();
  const openEditor = useEventEditor();
  const sorted = [...data.events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {ADD.map(({ type, icon: Icon }) => (
          <button
            key={type}
            type="button"
            onClick={() => openEditor({ type, time: type === "assignment" ? "23:59" : "09:00" })}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-4 text-sm font-medium transition hover:border-line-strong hover:bg-surface-2 active:scale-[0.98]"
          >
            <Icon size={20} className="text-accent" />+ {EVENT_LABEL[type]}
          </button>
        ))}
      </div>
      <Card className="p-2">
        {sorted.length === 0 ? (
          <EmptyState icon={<Inbox size={18} />} title="No deadlines yet" body="Add your assignments, CATs and exams above." />
        ) : (
          <div className="divide-y divide-line">
            {sorted.map((e) => (
              <EventRow key={e.id} ev={e} data={data} now={now} />
            ))}
          </div>
        )}
      </Card>
      {sorted.length > 0 && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => openEditor()}>
            Add another
          </Button>
        </div>
      )}
    </div>
  );
}
