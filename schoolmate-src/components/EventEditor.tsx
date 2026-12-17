"use client";

import { ClipboardList, House, Trash2 } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { deleteEvent, saveEvent } from "@/lib/actions";
import { useData } from "@/lib/store";
import type { CatMode, EventType, SchoolEvent } from "@/lib/types";
import { EVENT_LABEL, cn, toISODate, uid } from "@/lib/utils";
import { Button, Field, Input, Modal, Segmented, Select, Textarea } from "./ui";

type Open = (ev?: Partial<SchoolEvent>) => void;
const Ctx = createContext<Open>(() => {});

/** Global "quick add / edit event" modal, opened from anywhere with useEventEditor(). */
export function EventEditorProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<SchoolEvent | null>(null);
  const [isNew, setIsNew] = useState(true);

  const open = useCallback<Open>((ev) => {
    setIsNew(!ev?.id);
    setDraft({
      id: uid(),
      type: "assignment",
      title: "",
      unitId: null,
      date: toISODate(new Date(Date.now() + 7 * 864e5)),
      time: "23:59",
      venue: "",
      priority: "medium",
      status: "todo",
      notes: "",
      ...ev,
    });
  }, []);

  return (
    <Ctx.Provider value={open}>
      {children}
      {draft && <EventForm draft={draft} isNew={isNew} onChange={setDraft} onClose={() => setDraft(null)} />}
    </Ctx.Provider>
  );
}

export function useEventEditor() {
  return useContext(Ctx);
}

const TYPES: { value: EventType; hint: string }[] = [
  { value: "assignment", hint: "Due" },
  { value: "cat", hint: "Sitting" },
  { value: "exam", hint: "Sitting" },
];

function EventForm({ draft, isNew, onChange, onClose }: { draft: SchoolEvent; isNew: boolean; onChange: (e: SchoolEvent) => void; onClose: () => void }) {
  const data = useData();
  const set = <K extends keyof SchoolEvent>(k: K, v: SchoolEvent[K]) => onChange({ ...draft, [k]: v });
  const takehome = draft.type === "cat" && draft.catMode === "takehome";
  const canSave = draft.title.trim() && draft.date && !(takehome && draft.releaseDate && draft.releaseDate > draft.date);

  const submit = () => {
    if (!canSave) return;
    saveEvent({ ...draft, title: draft.title.trim() });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Add deadline or exam" : "Edit " + (takehome ? "take-home CAT" : EVENT_LABEL[draft.type])}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                deleteEvent(draft.id);
                onClose();
              }}
            >
              <Trash2 size={15} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!canSave}>
            {isNew ? "Add" : "Save"}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface-2 p-1">
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() =>
                onChange({
                  ...draft,
                  type: t.value,
                  catMode: t.value === "cat" ? (draft.catMode ?? "sitting") : undefined,
                  time: draft.time || (t.value === "assignment" ? "23:59" : "09:00"),
                })
              }
              className={cn(
                "rounded-lg py-2 text-sm font-medium transition",
                draft.type === t.value ? "bg-surface-3 text-fg shadow-sm" : "text-muted hover:text-fg"
              )}
            >
              {EVENT_LABEL[t.value]}
            </button>
          ))}
        </div>

        {draft.type === "cat" && (
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Kind of CAT</span>
            <Segmented<CatMode>
              value={draft.catMode ?? "sitting"}
              onChange={(m) =>
                onChange({
                  ...draft,
                  catMode: m,
                  time: m === "takehome" && draft.time === "09:00" ? "23:59" : m === "sitting" && draft.time === "23:59" ? "09:00" : draft.time,
                  venue: m === "takehome" ? "" : draft.venue,
                  releaseDate: m === "takehome" ? draft.releaseDate : undefined,
                })
              }
              options={[
                { value: "sitting", label: <><ClipboardList size={14} /> Sit-in</> },
                { value: "takehome", label: <><House size={14} /> Take-home</> },
              ]}
            />
            <p className="mt-1.5 text-xs text-faint">
              {takehome ? "Done at home and handed in by the due date." : "Done in a venue at a set time."}
            </p>
          </div>
        )}

        <Field label="Title">
          <Input autoFocus value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder={draft.type === "assignment" ? "e.g. Lab report 3" : draft.type === "cat" ? "e.g. CAT 2 — Chapters 4–6" : "e.g. Final exam"} />
        </Field>

        <Field label="Unit">
          <Select value={draft.unitId ?? ""} onChange={(e) => set("unitId", e.target.value || null)}>
            <option value="">No unit</option>
            {data?.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={draft.type === "assignment" || takehome ? "Due date" : "Date"}>
            <Input type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} required />
          </Field>
          <Field label={draft.type === "assignment" || takehome ? "Due time" : "Time"} hint="optional">
            <Input type="time" value={draft.time} onChange={(e) => set("time", e.target.value)} />
          </Field>
        </div>

        {takehome && (
          <Field label="Handed out on" hint="optional">
            <Input type="date" value={draft.releaseDate ?? ""} onChange={(e) => set("releaseDate", e.target.value || undefined)} />
          </Field>
        )}

        {draft.type !== "assignment" && !takehome && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
            <Field label="Ends" hint="optional">
              <Input type="time" value={draft.endTime ?? ""} onChange={(e) => set("endTime", e.target.value || undefined)} />
            </Field>
            <Field label="Venue" hint="optional">
              <Input value={draft.venue} onChange={(e) => set("venue", e.target.value)} placeholder="e.g. Main Exam Hall" />
            </Field>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Priority">
            <Select value={draft.priority} onChange={(e) => set("priority", e.target.value as SchoolEvent["priority"])}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
          </Field>
          <Field label="Status">
            <Select value={draft.status} onChange={(e) => set("status", e.target.value as SchoolEvent["status"])}>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">{draft.type === "assignment" || takehome ? "Submitted" : "Done"}</option>
            </Select>
          </Field>
        </div>

        <Field label="Notes" hint="optional">
          <Textarea rows={2} value={draft.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Topics, submission link, group members…" />
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
