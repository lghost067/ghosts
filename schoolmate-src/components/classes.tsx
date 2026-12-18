"use client";

import { format, parseISO } from "date-fns";
import { ArrowRightLeft, Ban, Check, ExternalLink, Link2, MapPin, MonitorSmartphone, Pencil, RotateCcw, Trash2, User, Video, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { clearException, deleteExtra, saveException, saveExtra, toggleOccurrenceSkip } from "@/lib/actions";
import { formatWeeks, happens, hasStarted, isSkipped, type Occurrence } from "@/lib/schedule";
import type { AppData, ClassMode, ExtraClass, SlotKind } from "@/lib/types";
import { cn, fmtRange, fmtTime, toISODate, uid } from "@/lib/utils";
import { Badge, Button, Field, Input, Modal, Segmented, Select, Textarea } from "./ui";

/* ------------------------------------------------------------------ small pieces */

/** 📍 venue for physical classes, 💻 Online (+ Join link) for online ones. */
export function WhereLabel({ o, className, join = true }: { o: Pick<Occurrence, "mode" | "venue" | "link">; className?: string; join?: boolean }) {
  if (o.mode === "online") {
    return (
      <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
        <Video size={12} className="shrink-0 text-accent" />
        <span className="truncate">Online</span>
        {join && o.link && (
          <a
            href={o.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="ml-1 inline-flex shrink-0 items-center gap-0.5 rounded bg-accent/15 px-1.5 py-px text-[11px] font-medium text-accent hover:bg-accent/25"
          >
            Join <ExternalLink size={10} />
          </a>
        )}
      </span>
    );
  }
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      <MapPin size={12} className="shrink-0" />
      <span className="truncate">{o.venue || "No venue"}</span>
    </span>
  );
}

const STATUS_BADGE: Partial<Record<Occurrence["status"], { label: string; cls: string }>> = {
  moved: { label: "Moved", cls: "bg-warn/12 text-warn" },
  changed: { label: "Changed", cls: "bg-warn/12 text-warn" },
  extra: { label: "Extra", cls: "bg-ok/12 text-ok" },
  cancelled: { label: "Cancelled", cls: "bg-bad/12 text-bad" },
  break: { label: "Break", cls: "bg-surface-3 text-faint" },
  offweek: { label: "Not this week", cls: "bg-surface-3 text-faint" },
  exams: { label: "Exam period", cls: "bg-surface-3 text-faint" },
  replaced: { label: "CAT instead", cls: "bg-warn/12 text-warn" },
};

export function StatusBadge({ o }: { o: Occurrence }) {
  const b = STATUS_BADGE[o.status];
  if (!b) return null;
  const label =
    o.status === "break" && o.breakName ? o.breakName : o.status === "replaced" && o.replacedBy?.type === "exam" ? "Exam instead" : b.label;
  return <Badge className={b.cls}>{label}</Badge>;
}

function ModeFields({
  mode,
  venue,
  link,
  onChange,
  linkLabel = "Meeting link",
  showLink = true,
}: {
  mode: ClassMode;
  venue: string;
  link: string;
  onChange: (p: { mode?: ClassMode; venue?: string; link?: string }) => void;
  linkLabel?: string;
  showLink?: boolean;
}) {
  return (
    <div className="grid gap-3">
      <div>
        <span className="mb-1.5 block text-[13px] font-medium text-muted">Where</span>
        <Segmented<ClassMode>
          value={mode}
          onChange={(m) => onChange({ mode: m })}
          options={[
            { value: "physical", label: <><MapPin size={14} /> Physical</> },
            { value: "online", label: <><Video size={14} /> Online</> },
          ]}
        />
      </div>
      {mode === "physical" ? (
        <Field label="Venue">
          <Input value={venue} onChange={(e) => onChange({ venue: e.target.value })} placeholder="e.g. LH 2" />
        </Field>
      ) : showLink ? (
        <Field label={linkLabel} hint="optional">
          <Input value={link} onChange={(e) => onChange({ link: e.target.value })} placeholder="Paste it if you already have it" />
        </Field>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ class sheet */

type Panel = null | "move" | "where" | "cancel";

/** Details of one class on one date, with attendance and "just this class" changes. */
export function ClassSheet({ data, now, o, onClose }: { data: AppData; now: Date; o: Occurrence; onClose: () => void }) {
  const unit = data.units.find((u) => u.id === o.unitId);
  const [panel, setPanel] = useState<Panel>(null);
  const [editingExtra, setEditingExtra] = useState(false);
  const [move, setMove] = useState({ date: o.date, start: o.start, end: o.end });
  const [where, setWhere] = useState({ mode: o.mode, venue: o.venue });
  const [note, setNote] = useState(o.note);
  if (!unit) return null;

  const skipped = isSkipped(data, o);
  const started = hasStarted(o, now);
  const isRegular = !!o.slotId && !!o.usualDate;
  const slot = o.slotId ? data.timetable.find((s) => s.id === o.slotId) : undefined;
  const extra = o.extraId ? data.extras.find((x) => x.id === o.extraId) : undefined;

  if (editingExtra && extra) return <ExtraClassModal data={data} initial={extra} onClose={onClose} />;

  const saveAndClose = (patch: Parameters<typeof saveException>[2]) => {
    saveException(o.slotId!, o.usualDate!, { ...patch, note });
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={`${unit.code} · ${unit.name}`}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="h-3 w-3 rounded-full" style={{ background: unit.color }} />
          <span className="font-medium">
            {format(parseISO(o.date), "EEEE d MMM")} · {fmtRange(o.start, o.end)}
          </span>
          <StatusBadge o={o} />
        </div>
        {o.status === "moved" && o.usualDate && (
          <p className="text-[13px] text-warn">
            Usually {format(parseISO(o.usualDate), "EEE d MMM")}
            {slot && ` at ${fmtRange(slot.start, slot.end)}`}
          </p>
        )}
        <p className="flex items-center gap-2 text-muted">
          <WhereLabel o={o} join={false} /> <span className="text-faint">· {o.kind}</span>
        </p>
        <p className="flex items-center gap-2 text-muted">
          <User size={14} /> {unit.lecturer || "No lecturer"}
        </p>
        {o.note && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">📝 {o.note}</p>}

        {o.mode === "online" && happens(o) && <MeetingLink o={o} slotLink={slot?.link ?? ""} extra={extra} />}

        {/* Attendance */}
        {happens(o) && (
          <div className="rounded-lg border border-line bg-surface-2 p-3">
            {!started ? (
              <p className="text-[13px] text-muted">Hasn’t happened yet — come back and log it if you miss it.</p>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px]">{skipped ? "You skipped this class." : "Marked as attended."}</p>
                <Button variant={skipped ? "outline" : "danger"} size="sm" onClick={() => toggleOccurrenceSkip(o)}>
                  {skipped ? (
                    <>
                      <Check size={14} /> I actually went
                    </>
                  ) : (
                    <>
                      <X size={14} /> Mark skipped
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
        {o.status === "replaced" && o.replacedBy && (
          <p className="rounded-lg bg-warn/10 px-3 py-2 text-[13px] text-muted">
            📝 <span className="font-medium text-fg">{o.replacedBy.title}</span> ({o.replacedBy.type === "exam" ? "exam" : "CAT"},{" "}
            {o.replacedBy.endTime ? fmtRange(o.replacedBy.time, o.replacedBy.endTime) : fmtTime(o.replacedBy.time)}) takes this class’s slot, so the class doesn’t
            count towards attendance.
          </p>
        )}
        {o.status === "break" && <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">No class: {o.breakName}. It doesn’t count towards attendance.</p>}
        {o.status === "exams" && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">
            No class: teaching weeks are over and it’s exam time. It doesn’t count towards attendance.
          </p>
        )}
        {o.status === "offweek" && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">
            Not this week: it only runs in weeks {formatWeeks(slot?.weeks)}, so it doesn’t count towards attendance.
          </p>
        )}

        {/* Just this class */}
        {isRegular && (
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-xs font-medium tracking-wide text-faint uppercase">Change just this class</p>
            {panel === null && (
              <div className="flex flex-wrap gap-2">
                {o.status !== "cancelled" && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setPanel("move")}>
                      <ArrowRightLeft size={14} /> Move
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setPanel("where")}>
                      <MonitorSmartphone size={14} /> Venue / online
                    </Button>
                    <Button size="sm" variant="outline" className="text-bad" onClick={() => setPanel("cancel")}>
                      <Ban size={14} /> Cancel class
                    </Button>
                  </>
                )}
                {o.exceptionId && o.status !== "regular" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      clearException(o.exceptionId!);
                      onClose();
                    }}
                  >
                    <RotateCcw size={14} /> Back to normal
                  </Button>
                )}
              </div>
            )}

            {panel === "move" && (
              <div className="grid gap-3">
                <Field label="New date">
                  <Input type="date" value={move.date} onChange={(e) => setMove({ ...move, date: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Starts">
                    <Input type="time" value={move.start} onChange={(e) => setMove({ ...move, start: e.target.value })} />
                  </Field>
                  <Field label="Ends">
                    <Input type="time" value={move.end} onChange={(e) => setMove({ ...move, end: e.target.value })} />
                  </Field>
                </div>
                <NoteField value={note} onChange={setNote} />
                <PanelButtons
                  onBack={() => setPanel(null)}
                  disabled={!move.date || move.end <= move.start}
                  label="Move this class"
                  onSave={() =>
                    saveAndClose(
                      move.date === o.usualDate && move.start === slot?.start && move.end === slot?.end
                        ? { moveTo: undefined }
                        : { moveTo: { ...move }, cancelled: false }
                    )
                  }
                />
              </div>
            )}

            {panel === "where" && (
              <div className="grid gap-3">
                <ModeFields mode={where.mode} venue={where.venue} link="" showLink={false} onChange={(p) => setWhere({ ...where, ...p })} />
                <NoteField value={note} onChange={setNote} />
                <PanelButtons
                  onBack={() => setPanel(null)}
                  label="Save for this date"
                  onSave={() => {
                    const venue = where.mode === "physical" ? where.venue.trim() : "";
                    const same = slot && slot.mode === where.mode && slot.venue === venue;
                    saveAndClose(same ? { mode: undefined, venue: undefined } : { mode: where.mode, venue });
                  }}
                />
                <p className="text-xs text-faint">
                  Changed for good?{" "}
                  <Link href="/setup/?step=timetable" className="text-accent hover:underline">
                    Edit the regular timetable
                  </Link>{" "}
                  instead.
                </p>
              </div>
            )}

            {panel === "cancel" && (
              <div className="grid gap-3">
                <p className="text-[13px] text-muted">It won’t count towards your attendance{skipped ? ", and the skip you logged for it is removed" : ""}.</p>
                <NoteField value={note} onChange={setNote} placeholder="Why? e.g. lecturer away" />
                <PanelButtons onBack={() => setPanel(null)} label="Cancel this class" danger onSave={() => saveAndClose({ cancelled: true })} />
              </div>
            )}
          </div>
        )}

        {extra && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <Button size="sm" variant="outline" onClick={() => setEditingExtra(true)}>
              <Pencil size={14} /> Edit extra class
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-bad"
              onClick={() => {
                deleteExtra(extra.id);
                onClose();
              }}
            >
              <Trash2 size={14} /> Delete
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Pull a link out of whatever was pasted (often the lecturer's whole WhatsApp message). */
export function extractLink(text: string): string | null {
  const m = /(https?:\/\/[^\s<>"']+)|((?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"']*)/i.exec(text.trim());
  if (!m) return null;
  const url = (m[1] ?? `https://${m[2]}`).replace(/[.,;:!?)\]]+$/, "");
  try {
    return new URL(url).protocol.startsWith("http") ? url : null;
  } catch {
    return null;
  }
}

/** Optional meeting link for an online class: paste it once (even days before), then join with one tap. */
function MeetingLink({ o, slotLink, extra }: { o: Occurrence; slotLink: string; extra?: ExtraClass }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const store = (link: string) => {
    if (extra) saveExtra({ ...extra, link });
    else if (o.slotId && o.usualDate) saveException(o.slotId, o.usualDate, { link: link === slotLink ? undefined : link || (slotLink ? "" : undefined) });
  };
  const save = () => {
    const url = extractLink(text);
    if (!url) return setError("Couldn’t find a link in that. Paste the full link, e.g. https://meet.google.com/…");
    store(url);
    setText("");
    setError("");
    setEditing(false);
  };

  if (o.link && !editing) {
    let host = o.link;
    try {
      host = new URL(o.link).host.replace(/^www\./, "");
    } catch {
      /* show as is */
    }
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent/30 bg-accent/[0.05] p-3">
        <a
          href={o.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-fg hover:brightness-110"
        >
          <Video size={15} /> Join meeting <ExternalLink size={13} />
        </a>
        <span className="min-w-0 flex-1 truncate text-xs text-muted">{host}</span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Change link"
          onClick={() => {
            setText(o.link);
            setEditing(true);
          }}
        >
          <Pencil size={14} />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Remove link" onClick={() => store("")}>
          <Trash2 size={14} />
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-dashed border-line-strong p-3">
      <p className="flex items-center gap-1.5 text-[13px] font-medium">
        <Link2 size={14} /> Meeting link <span className="font-normal text-faint">(optional)</span>
      </p>
      <p className="mt-0.5 text-xs text-muted">Lecturer sent the link early? Paste it here and join from this class with one tap.</p>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the link (or the whole message)" aria-label="Meeting link" />
        <Button type="submit" size="md" variant="primary" disabled={!text.trim()}>
          Save
        </Button>
      </form>
      {error && <p className="mt-1.5 text-xs text-bad">{error}</p>}
      {editing && (
        <button type="button" className="mt-1.5 text-xs text-muted hover:text-fg" onClick={() => setEditing(false)}>
          Cancel
        </button>
      )}
    </div>
  );
}

function NoteField({ value, onChange, placeholder = "e.g. lecturer announced on WhatsApp" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Field label="Note" hint="optional">
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </Field>
  );
}

function PanelButtons({ onBack, onSave, label, disabled, danger }: { onBack: () => void; onSave: () => void; label: string; disabled?: boolean; danger?: boolean }) {
  return (
    <div className="flex justify-end gap-2">
      <Button size="sm" variant="ghost" onClick={onBack}>
        Back
      </Button>
      <Button size="sm" variant={danger ? "danger" : "primary"} disabled={disabled} onClick={onSave}>
        {label}
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ extra class form */

export function ExtraClassModal({ data, initial, date, onClose }: { data: AppData; initial?: ExtraClass; date?: string; onClose: () => void }) {
  const [x, setX] = useState<ExtraClass>(
    () =>
      initial ?? {
        id: uid(),
        unitId: data.units[0]?.id ?? "",
        date: date ?? toISODate(new Date()),
        start: "08:00",
        end: "10:00",
        venue: "",
        kind: "Lecture",
        mode: "physical",
        link: "",
        note: "",
      }
  );
  const set = (p: Partial<ExtraClass>) => setX({ ...x, ...p });
  const ok = x.unitId && x.date && x.end > x.start;
  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? "Edit extra class" : "Add an extra class"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => {
              saveExtra({ ...x, venue: x.mode === "physical" ? x.venue.trim() : "", link: x.mode === "online" ? (extractLink(x.link) ?? "") : "" });
              onClose();
            }}
          >
            {initial ? "Save" : "Add class"}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p className="-mt-1 text-[13px] text-muted">For impromptu or make-up classes on one date. It counts towards attendance, even during a break.</p>
        <Field label="Unit">
          <Select value={x.unitId} onChange={(e) => set({ unitId: e.target.value })}>
            {data.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={x.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label="Type">
            <Select value={x.kind} onChange={(e) => set({ kind: e.target.value as SlotKind })}>
              {(["Lecture", "Lab", "Tutorial", "Practical"] as SlotKind[]).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
          <Field label="Starts">
            <Input type="time" value={x.start} onChange={(e) => set({ start: e.target.value })} />
          </Field>
          <Field label="Ends">
            <Input type="time" value={x.end} onChange={(e) => set({ end: e.target.value })} />
          </Field>
        </div>
        {x.end <= x.start && <p className="-mt-2 text-xs text-bad">End time must be after the start time.</p>}
        <ModeFields mode={x.mode} venue={x.venue} link={x.link} onChange={(p) => set(p)} linkLabel="Meeting link" />
        <Field label="Note" hint="optional">
          <Textarea rows={2} value={x.note} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. make-up for the strike week" />
        </Field>
      </div>
    </Modal>
  );
}

export { ModeFields };
