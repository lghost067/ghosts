"use client";

import { addDays, format, parseISO } from "date-fns";
import { Palmtree, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteBreak, saveBreak } from "@/lib/actions";
import { breakLength, effectiveEndDate, occurrencesBetween } from "@/lib/schedule";
import { useData } from "@/lib/store";
import type { Break, BreakEffect } from "@/lib/types";
import { cn, plural, toISODate, uid } from "@/lib/utils";
import { Button, Card, EmptyState, Field, Input, Modal } from "../ui";

const fmt = (iso: string) => format(parseISO(iso), "EEE d MMM yyyy");

/** Christmas, strikes, reading weeks… Days with no regular classes. */
export function BreaksEditor() {
  const data = useData()!;
  const [editing, setEditing] = useState<Break | null>(null);
  const sem = data.semester;
  const effEnd = effectiveEndDate(data);
  const sorted = [...data.breaks].sort((a, b) => a.start.localeCompare(b.start));

  const add = () => {
    const start = toISODate(new Date());
    // Most breaks (Christmas, a strike the uni makes up for) are already built into the semester's dates.
    setEditing({ id: uid(), name: "", start, end: toISODate(addDays(new Date(), 13)), effect: "moved", extendSemester: false });
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <Palmtree size={17} className="text-accent" /> Breaks
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">Holidays, strikes… classes on these days don’t count.</p>
        </div>
        <Button variant="outline" size="sm" onClick={add}>
          <Plus size={14} /> Add break
        </Button>
      </div>

      {sorted.length === 0 ? (
        <EmptyState icon={<Palmtree size={18} />} title="No breaks yet" body="Add one when the uni announces a holiday or a strike." />
      ) : (
        <ul className="space-y-2">
          {sorted.map((b) => {
            const missed = occurrencesBetween(data, b.start, b.end).filter((o) => o.status === "break").length;
            return (
              <li key={b.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5">
                <span className="text-lg">🏖️</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{b.name}</p>
                  <p className="text-xs text-muted">
                    {fmt(b.start)} → {fmt(b.end)} · {plural(breakLength(b), "day")}
                  </p>
                  <p className="text-xs text-faint">{effectSummary(b, missed)}</p>
                </div>
                <Button variant="ghost" size="icon-sm" onClick={() => setEditing(b)} aria-label={`Edit ${b.name}`}>
                  <Pencil size={14} />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {sem && effEnd && effEnd !== sem.endDate && (
        <p className="mt-4 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">
          Semester now ends <span className="font-medium text-fg">{fmt(effEnd)}</span> (was {fmt(sem.endDate)}).
        </p>
      )}

      {editing && <BreakModal b={editing} isNew={!data.breaks.some((x) => x.id === editing.id)} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function BreakModal({ b, isNew, onClose }: { b: Break; isNew: boolean; onClose: () => void }) {
  const [d, setD] = useState(b);
  const ok = d.name.trim() && d.start && d.end && d.end >= d.start;
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Add a break" : "Edit break"}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                deleteBreak(b.id);
                onClose();
              }}
            >
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => {
              saveBreak({ ...d, name: d.name.trim() });
              onClose();
            }}
          >
            {isNew ? "Add break" : "Save"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Name">
          <Input autoFocus value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Christmas break, Lecturers’ strike" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First day off">
            <Input type="date" value={d.start} onChange={(e) => setD({ ...d, start: e.target.value })} />
          </Field>
          <Field label="Last day off">
            <Input type="date" value={d.end} onChange={(e) => setD({ ...d, end: e.target.value })} />
          </Field>
        </div>
        {d.end < d.start && <p className="-mt-2 text-xs text-bad">The last day can’t be before the first day.</p>}
        {ok && <p className="-mt-2 text-xs text-faint">{plural(breakLength(d), "day")} off. Classes resume {format(addDays(parseISO(d.end), 1), "EEE d MMM")}.</p>}
        <EffectPicker value={d.effect} days={breakLength(d)} onChange={(effect) => setD({ ...d, effect })} />
      </div>
    </Modal>
  );
}

/** One line under each break in the list: what it does to the semester. */
function effectSummary(b: Break, missed: number) {
  const classes = plural(missed, "class", "classes");
  if (b.effect === "lost") return `${classes} lost · week count keeps going`;
  if (b.effect === "extend") return `End date pushed back ${plural(breakLength(b), "day")} · week count pauses`;
  return `Uni moved the end date · week count pauses`;
}

const EFFECTS: { value: BreakEffect; title: string; body: (days: string) => string }[] = [
  {
    value: "moved",
    title: "My uni already moved the end date",
    body: () => "The end date you entered already makes up for this break. No classes are lost, and the week count pauses.",
  },
  {
    value: "extend",
    title: "Push the end date back for me",
    body: (days) => `Adds ${days} to the end date. No classes are lost, and the week count pauses.`,
  },
  {
    value: "lost",
    title: "These classes are lost",
    body: () => "The uni won’t make them up. Each unit’s total classes (and skips allowed) goes down, and the week count keeps going.",
  },
];

/** What happens to the semester: a 3-way choice instead of the old "push the end back" checkbox. */
function EffectPicker({ value, days, onChange }: { value: BreakEffect; days: number; onChange: (v: BreakEffect) => void }) {
  return (
    <div role="radiogroup" aria-label="What happens to the semester?">
      <p className="mb-1.5 text-[13px] font-medium text-muted">What happens to the semester?</p>
      <div className="grid gap-2">
        {EFFECTS.map((o) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-left transition",
                on ? "border-accent/60 bg-accent/[0.07]" : "border-line bg-surface-2 hover:border-line-strong"
              )}
            >
              <span
                className={cn("mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-accent" : "border-line-strong")}
                aria-hidden
              >
                {on && <span className="h-2 w-2 rounded-full bg-accent" />}
              </span>
              <span className="text-[13px]">
                <span className="font-medium">{o.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{o.body(plural(days, "day"))}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
