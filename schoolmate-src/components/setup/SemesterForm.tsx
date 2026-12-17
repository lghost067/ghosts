"use client";

import { addWeeks, differenceInCalendarWeeks, parseISO } from "date-fns";
import { effectiveEndDate, teachingWeekOf } from "@/lib/schedule";
import { Check, Wand2 } from "lucide-react";
import { useState } from "react";
import { update, useData } from "@/lib/store";
import type { Semester } from "@/lib/types";
import { toISODate, weekStart } from "@/lib/utils";
import { Button, Card, Field, Input } from "../ui";

export function SemesterForm({ onSaved }: { onSaved?: () => void }) {
  const data = useData()!;
  const [draft, setDraft] = useState<Semester>(
    () =>
      data.semester ?? {
        name: "",
        startDate: toISODate(weekStart(new Date())),
        endDate: toISODate(addWeeks(weekStart(new Date()), 14)),
        teachingWeeks: 14,
      }
  );
  const [saved, setSaved] = useState(false);

  const valid = draft.startDate && draft.endDate && draft.endDate > draft.startDate && draft.teachingWeeks > 0;
  // Weeks with classes between the dates: the same whole-week count the calendar uses
  // (weeks entirely inside a break the uni made room for, or that pushes the end back, don't count).
  const draftData = { ...data, semester: draft };
  const lastDay = valid ? effectiveEndDate(draftData) : null;
  const computedWeeks = valid && lastDay ? teachingWeekOf(draftData, lastDay) : null;
  const spanWeeks = valid ? differenceInCalendarWeeks(parseISO(draft.endDate), parseISO(draft.startDate), { weekStartsOn: 1 }) + 1 : null;
  const breakWeeks = spanWeeks !== null && computedWeeks !== null && spanWeeks !== computedWeeks;
  const set = <K extends keyof Semester>(k: K, v: Semester[K]) => {
    setSaved(false);
    setDraft({ ...draft, [k]: v });
  };

  return (
    <Card className="p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Semester name" className="sm:col-span-2">
          <Input value={draft.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Year 3 · Semester 1" />
        </Field>
        <Field label="Start date">
          <Input type="date" value={draft.startDate} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
        <Field label="End date">
          <Input type="date" value={draft.endDate} onChange={(e) => set("endDate", e.target.value)} />
        </Field>
        <Field
          label="Teaching weeks"
          hint={
            // More teaching weeks than the dates hold: offer the most that fit. Fewer: the rest is exam time.
            computedWeeks && draft.teachingWeeks > computedWeeks ? (
              <button type="button" className="inline-flex items-center gap-1 text-accent hover:underline" onClick={() => set("teachingWeeks", computedWeeks)}>
                <Wand2 size={11} /> {breakWeeks ? `${spanWeeks} weeks − breaks = ${computedWeeks}` : `dates only fit ${computedWeeks} weeks`}
              </button>
            ) : computedWeeks && draft.teachingWeeks < computedWeeks ? (
              `then ${computedWeeks - draft.teachingWeeks} week${computedWeeks - draft.teachingWeeks === 1 ? "" : "s"} of exams`
            ) : (
              "used to count total classes"
            )
          }
        >
          <Input type="number" min={1} max={52} value={draft.teachingWeeks} onChange={(e) => set("teachingWeeks", Math.max(1, Number(e.target.value) || 1))} />
        </Field>
        <div className="flex items-end">
          <p className="text-xs leading-relaxed text-faint">
            Each unit’s total classes = classes per week × {draft.teachingWeeks} weeks. Count only weeks with classes (no exams or holidays). After the last
            one, the rest of the semester is exam time: no classes.
          </p>
        </div>
      </div>
      {draft.endDate && draft.startDate && draft.endDate <= draft.startDate && <p className="mt-3 text-xs text-bad">End date must be after the start date.</p>}
      <div className="mt-5 flex justify-end">
        <Button
          variant="primary"
          disabled={!valid}
          onClick={() => {
            update(() => ({ semester: { ...draft, name: draft.name.trim() || "My semester" } }));
            setSaved(true);
            onSaved?.();
          }}
        >
          {saved ? (
            <>
              <Check size={15} /> Saved
            </>
          ) : (
            "Save semester"
          )}
        </Button>
      </div>
    </Card>
  );
}
