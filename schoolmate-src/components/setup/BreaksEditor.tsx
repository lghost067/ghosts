"use client";

import { addDays, format, parseISO } from "date-fns";
import { Palmtree, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteBreak, saveBreak } from "@/lib/actions";
import { breakLength, effectiveEndDate, occurrencesBetween } from "@/lib/schedule";
import { useData } from "@/lib/store";
import type { Break } from "@/lib/types";
import { plural, toISODate, uid } from "@/lib/utils";
import { Button, Card, Checkbox, EmptyState, Field, Input, Modal } from "../ui";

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
    setEditing({ id: uid(), name: "", start, end: toISODate(addDays(new Date(), 13)), extendSemester: true });
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <Palmtree size={17} className="text-accent" /> Breaks
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">Christmas, strikes, reading weeks. No regular classes happen on these days.</p>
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
            const lost = occurrencesBetween(data, b.start, b.end).filter((o) => o.status === "break").length;
            return (
              <li key={b.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5">
                <span className="text-lg">🏖️</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{b.name}</p>
                  <p className="text-xs text-muted">
                    {fmt(b.start)} → {fmt(b.end)} · {plural(breakLength(b), "day")}
                  </p>
                  <p className="text-xs text-faint">
                    {plural(lost, "class", "classes")} off ·{" "}
                    {b.extendSemester ? "semester pushed back to make up for it" : "those classes are just gone (no make-up)"}
                  </p>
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
          Semester now ends <span className="font-medium text-fg">{fmt(effEnd)}</span> instead of {fmt(sem.endDate)} because of breaks.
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
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-2 p-3">
          <span className="pt-0.5">
            <Checkbox checked={d.extendSemester} onChange={() => setD({ ...d, extendSemester: !d.extendSemester })} label="Push the semester end back" />
          </span>
          <span className="text-[13px]">
            <span className="font-medium">Push the semester end date back by this long</span>
            <span className="block text-xs text-muted">
              Tick it if the uni extends the semester to make up the time (usual for Christmas). Untick it if those classes are just lost (common with strikes). Lost classes shrink your total, and your skip budget with it.
            </span>
          </span>
        </label>
      </div>
    </Modal>
  );
}
