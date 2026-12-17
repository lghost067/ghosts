"use client";

import { BookOpenCheck, ClipboardList, FileSpreadsheet, FileText, House, Inbox } from "lucide-react";
import { useState } from "react";
import { ExamImport } from "../ExamImport";
import { useNow } from "@/lib/hooks";
import { useData } from "@/lib/store";
import type { CatMode, EventType } from "@/lib/types";
import { useEventEditor } from "../EventEditor";
import { EventRow } from "../events";
import { Button, Card, EmptyState } from "../ui";

const ADD: { type: EventType; catMode?: CatMode; label: string; icon: typeof FileText }[] = [
  { type: "assignment", label: "Assignment", icon: FileText },
  { type: "cat", catMode: "sitting", label: "Sit-in CAT", icon: ClipboardList },
  { type: "cat", catMode: "takehome", label: "Take-home CAT", icon: House },
  { type: "exam", label: "Exam", icon: BookOpenCheck },
];

export function EventsEditor() {
  const data = useData()!;
  const now = useNow();
  const openEditor = useEventEditor();
  const sorted = [...data.events].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  const [importing, setImporting] = useState(false);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setImporting(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-accent/30 bg-accent/[0.05] p-4 text-left transition hover:bg-accent/[0.09]"
      >
        <FileSpreadsheet size={20} className="shrink-0 text-accent" />
        <span>
          <span className="block text-sm font-medium">Import exam timetable</span>
          <span className="block text-xs text-muted">Excel, PDF or Word. Picks out the exams for your units.</span>
        </span>
      </button>
      <ExamImport open={importing} onClose={() => setImporting(false)} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {ADD.map(({ type, catMode, label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            onClick={() => openEditor({ type, catMode, time: type === "assignment" || catMode === "takehome" ? "23:59" : "09:00" })}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface p-4 text-sm font-medium transition hover:border-line-strong hover:bg-surface-2 active:scale-[0.98]"
          >
            <Icon size={20} className="text-accent" />+ {label}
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
