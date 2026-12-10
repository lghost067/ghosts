"use client";

import { CalendarRange, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteSlot, saveSlot } from "@/lib/actions";
import { update, useData } from "@/lib/store";
import type { DayIndex, Slot, SlotKind } from "@/lib/types";
import { formatWeeks, parseWeeks } from "@/lib/schedule";
import { DAYS, fmtRange, tint, uid } from "@/lib/utils";
import { extractLink, ModeFields, WhereLabel } from "../classes";
import { Button, Card, EmptyState, Field, Input, Modal, Select } from "../ui";

export function TimetableEditor() {
  const data = useData()!;
  const [editing, setEditing] = useState<Slot | null>(null);
  const unitOf = (id: string) => data.units.find((u) => u.id === id);

  const add = (day: DayIndex = 0) =>
    setEditing({ id: uid(), unitId: data.units[0]?.id ?? "", day, start: "08:00", end: "10:00", venue: "", kind: "Lecture", mode: "physical", link: "" });

  const byDay = DAYS.map((_, d) => data.timetable.filter((s) => s.day === d).sort((a, b) => a.start.localeCompare(b.start)));

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <CalendarRange size={17} className="text-accent" /> Weekly timetable
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">{data.timetable.length} classes a week</p>
        </div>
        <div className="flex gap-2">
          {data.timetable.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (confirm("Remove every class from your timetable? Logged skips are kept.")) {
                  update((d) => ({ timetable: [], exceptions: [], absences: d.absences.map((a) => ({ ...a, slotId: undefined, occKey: undefined })) }));
                }
              }}
            >
              <Trash2 size={14} /> Clear
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => add()} disabled={!data.units.length}>
            <Plus size={14} /> Add class
          </Button>
        </div>
      </div>

      {data.timetable.length === 0 ? (
        <EmptyState
          icon={<CalendarRange size={18} />}
          title="Empty timetable"
          body={data.units.length ? "Import it above, or add classes one by one." : "Import it above. Your units get created from it automatically."}
        />
      ) : (
        <div className="space-y-4">
          {byDay.map((slots, d) =>
            slots.length ? (
              <div key={d}>
                <p className="mb-1.5 text-xs font-medium tracking-wide text-faint uppercase">{DAYS[d]}</p>
                <div className="space-y-1.5">
                  {slots.map((s) => {
                    const u = unitOf(s.unitId);
                    return (
                      <div key={s.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2" style={{ background: tint(u?.color ?? "#888", 0.05) }}>
                        <span className="h-8 w-1 rounded-full" style={{ background: u?.color }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">
                            <span className="font-mono text-xs" style={{ color: u?.color }}>
                              {u?.code}
                            </span>{" "}
                            {u?.name} <span className="text-faint">· {s.kind}</span>
                          </p>
                          <p className="flex items-center gap-1.5 text-xs text-muted">
                            <span className="tabular-nums">{fmtRange(s.start, s.end)}</span>
                            <WhereLabel o={s} />
                            {s.weeks?.length ? <span className="shrink-0 rounded bg-surface-3 px-1.5 text-[11px]">Wks {formatWeeks(s.weeks)}</span> : null}
                          </p>
                        </div>
                        <Button variant="ghost" size="icon-sm" onClick={() => setEditing(s)} aria-label="Edit class">
                          <Pencil size={14} />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null
          )}
        </div>
      )}
      {editing && <SlotModal slot={editing} isNew={!data.timetable.some((s) => s.id === editing.id)} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function SlotModal({ slot, isNew, onClose }: { slot: Slot; isNew: boolean; onClose: () => void }) {
  const data = useData()!;
  const [d, setD] = useState(slot);
  const [weeksText, setWeeksText] = useState(formatWeeks(slot.weeks));
  const set = <K extends keyof Slot>(k: K, v: Slot[K]) => setD({ ...d, [k]: v });
  const ok = d.unitId && d.start && d.end && d.end > d.start && (!weeksText.trim() || !!parseWeeks(weeksText));
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Add class" : "Edit class"}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                deleteSlot(slot.id);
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
              saveSlot({
                ...d,
                venue: d.mode === "physical" ? d.venue.trim() : "",
                link: d.mode === "online" ? (extractLink(d.link) ?? "") : "",
                weeks: parseWeeks(weeksText, data.semester?.teachingWeeks ?? 20),
              });
              onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <Field label="Unit">
          <Select value={d.unitId} onChange={(e) => set("unitId", e.target.value)}>
            {data.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day">
            <Select value={d.day} onChange={(e) => set("day", Number(e.target.value) as DayIndex)}>
              {DAYS.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type">
            <Select value={d.kind} onChange={(e) => set("kind", e.target.value as SlotKind)}>
              {(["Lecture", "Lab", "Tutorial", "Practical"] as SlotKind[]).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
          <Field label="Starts">
            <Input type="time" value={d.start} onChange={(e) => set("start", e.target.value)} />
          </Field>
          <Field label="Ends">
            <Input type="time" value={d.end} onChange={(e) => set("end", e.target.value)} />
          </Field>
        </div>
        {d.end <= d.start && <p className="-mt-2 text-xs text-bad">End time must be after the start time.</p>}
        <Field label="Runs in weeks" hint="blank = every week">
          <Input value={weeksText} onChange={(e) => setWeeksText(e.target.value)} placeholder="e.g. 1-6, 8-12 or 3, 5, 7, 9, 11" />
          {weeksText.trim() && !parseWeeks(weeksText) && <p className="mt-1 text-xs text-bad">Use numbers and ranges, like 1-6, 8-12.</p>}
        </Field>
        <ModeFields mode={d.mode} venue={d.venue} link={d.link} onChange={(p) => setD({ ...d, ...p })} linkLabel="Meeting link (if it’s the same every week)" />
      </div>
    </Modal>
  );
}
