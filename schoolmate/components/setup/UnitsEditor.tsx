"use client";

import { BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteUnit, saveUnit } from "@/lib/actions";
import { useData } from "@/lib/store";
import type { Unit } from "@/lib/types";
import { UNIT_COLORS, cn, tint, uid } from "@/lib/utils";
import { Button, Card, EmptyState, Field, Input, Modal } from "../ui";

export function UnitsEditor() {
  const data = useData()!;
  const [editing, setEditing] = useState<Unit | null>(null);
  const slotsPerUnit = (id: string) => data.timetable.filter((s) => s.unitId === id).length;

  const add = () =>
    setEditing({
      id: uid(),
      code: "",
      name: "",
      lecturer: "",
      color: UNIT_COLORS[data.units.length % UNIT_COLORS.length],
      classesPerWeek: 2,
    });

  return (
    <div className="space-y-3">
      {data.units.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen size={18} />}
            title="No units yet"
            body="Add them here, or import your timetable and Schoolmate will create them for you."
            action={
              <Button variant="primary" onClick={add}>
                <Plus size={15} /> Add unit
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {data.units.map((u) => {
              const n = slotsPerUnit(u.id);
              return (
                <Card key={u.id} className="flex items-center gap-3 p-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-semibold" style={{ background: tint(u.color, 0.15), color: u.color }}>
                    {u.code.replace(/\s.*/, "")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      <span className="font-mono text-xs text-faint">{u.code}</span> {u.name}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {u.lecturer || "No lecturer"} · {u.classesPerWeek}×/week
                      {n > 0 && n !== u.classesPerWeek && (
                        <button type="button" className="ml-1.5 text-warn hover:underline" onClick={() => saveUnit({ ...u, classesPerWeek: n })} title="Use the number of timetable slots">
                          (timetable has {n} — use it)
                        </button>
                      )}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon-sm" onClick={() => setEditing(u)} aria-label={`Edit ${u.code}`}>
                    <Pencil size={14} />
                  </Button>
                </Card>
              );
            })}
          </div>
          <Button variant="outline" onClick={add}>
            <Plus size={15} /> Add unit
          </Button>
        </>
      )}
      {editing && <UnitModal unit={editing} isNew={!data.units.some((u) => u.id === editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function UnitModal({ unit, isNew, onClose }: { unit: Unit; isNew: boolean; onClose: () => void }) {
  const [d, setD] = useState(unit);
  const set = <K extends keyof Unit>(k: K, v: Unit[K]) => setD({ ...d, [k]: v });
  const ok = d.code.trim() && d.name.trim() && d.classesPerWeek > 0;
  const save = () => {
    if (!ok) return;
    saveUnit({ ...d, code: d.code.trim().toUpperCase(), name: d.name.trim(), lecturer: d.lecturer.trim() });
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Add unit" : `Edit ${unit.code}`}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                if (confirm(`Delete ${unit.code}? Its timetable slots and logged skips go too.`)) {
                  deleteUnit(unit.id);
                  onClose();
                }
              }}
            >
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ok} onClick={save}>
            {isNew ? "Add unit" : "Save"}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Code">
            <Input autoFocus value={d.code} onChange={(e) => set("code", e.target.value)} placeholder="CSC 3101" />
          </Field>
          <Field label="Unit name">
            <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Operating Systems" />
          </Field>
        </div>
        <Field label="Lecturer">
          <Input value={d.lecturer} onChange={(e) => set("lecturer", e.target.value)} placeholder="Dr. …" />
        </Field>
        <Field label="Classes per week" hint="lectures + labs + tutorials you must attend">
          <Input type="number" min={1} max={14} value={d.classesPerWeek} onChange={(e) => set("classesPerWeek", Math.max(1, Number(e.target.value) || 1))} />
        </Field>
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Colour</span>
          <div className="flex flex-wrap gap-2">
            {UNIT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set("color", c)}
                className={cn("h-7 w-7 rounded-full transition", d.color === c ? "ring-2 ring-fg ring-offset-2 ring-offset-surface" : "hover:scale-110")}
                style={{ background: c }}
                aria-label={`Colour ${c}`}
              />
            ))}
          </div>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
