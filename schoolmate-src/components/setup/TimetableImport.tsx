"use client";

import { hideLoader, showLoader } from "@/lib/loader";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  FileText,
  Loader2,
  MapPin,
  ScanSearch,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  Video,
} from "lucide-react";
import { useRef, useState } from "react";
import { extractFile } from "@/lib/extract";
import { formatWeeks, parseWeeks } from "@/lib/schedule";
import { addMinutes, DEFAULT_CLASS_MINUTES, dedupeRows, unitNameFrom, normCode, parseGrid, parseTables, parseText, type ParsedRow } from "@/lib/parser";
import { SAMPLE_TIMETABLE_TEXT } from "@/lib/sample";
import { update, useData } from "@/lib/store";
import type { DayIndex, Slot, SlotKind, Unit } from "@/lib/types";
import { DAYS, UNIT_COLORS, cn, uid } from "@/lib/utils";
import { Button, Card, Checkbox, Input, Segmented, Select, Textarea } from "../ui";

const KINDS: SlotKind[] = ["Lecture", "Lab", "Tutorial", "Practical"];

export function TimetableImport({ onNext }: { onNext?: () => void }) {
  const [saved, setSaved] = useState<{ classes: number; newUnits: number } | null>(null);
  const data = useData()!;
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [raw, setRaw] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const loaderId = showLoader("import");
    setBusy(true);
    setError("");
    setFileName(file.name);
    try {
      const out = await extractFile(file);
      setRaw(out.text);
      // Real tables first (box by box), then any loose text outside them.
      const parsed = dedupeRows([...parseTables(out.tables, data.units), ...parseGrid(out.grid, data.units)]);
      setRows(parsed);
      if (!parsed.length) setError("Couldn’t spot any classes in that file. If it’s a scanned image, paste the text instead — or check the raw text below.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read that file.");
      setRows(null);
    } finally {
      setBusy(false);
      hideLoader(loaderId);
    }
  };

  const parsePasted = (t = text) => {
    setError("");
    setRaw(t);
    setFileName("");
    const parsed = parseText(t, data.units);
    setRows(parsed);
    if (!parsed.length) setError("No classes found. Each line needs a day (or a day heading), a time range like 8:00-10:00 and a unit code like CSC 3101.");
  };

  if (rows && rows.length) {
    return <Review rows={rows} setRows={setRows} raw={raw} fileName={fileName} onCancel={() => setRows(null)} onSaved={setSaved} />;
  }

  if (saved) {
    return (
      <Card className="flex flex-col items-start gap-3 border-ok/30 p-5 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ok/12 text-ok">
          <CheckCircle2 size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Saved {saved.classes} classes{saved.newUnits ? ` and created ${saved.newUnits} units` : ""} ✨
          </p>
          <p className="text-[13px] text-muted">Next: give your units a quick check (names, lecturers, colours).</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setSaved(null)}>
            Import another
          </Button>
          {onNext && (
            <Button variant="primary" size="sm" onClick={onNext}>
              Check units <ArrowRight size={14} />
            </Button>
          )}
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <ScanSearch size={17} className="text-accent" /> Smart timetable import
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">Drop your timetable and review what we found before anything is saved.</p>
        </div>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            {
              value: "file",
              label: (
                <>
                  <UploadCloud size={14} /> File
                </>
              ),
            },
            {
              value: "paste",
              label: (
                <>
                  <ClipboardPaste size={14} /> Paste text
                </>
              ),
            },
          ]}
        />
      </div>

      {mode === "file" ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFile(f);
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition",
            drag ? "border-accent bg-accent/[0.06]" : "border-line-strong hover:border-muted hover:bg-surface-2",
          )}
        >
          {busy ? <Loader2 className="animate-spin text-accent" size={26} /> : <UploadCloud className="text-muted" size={26} />}
          <p className="text-sm font-medium">{busy ? `Reading ${fileName}…` : "Drop a PDF or Word timetable here"}</p>
          <p className="text-xs text-faint">.pdf · .docx · .txt · .csv — read right here in your browser, never uploaded</p>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.txt,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
        </div>
      ) : (
        <div className="space-y-3">
          <Textarea
            rows={9}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="font-mono text-[12.5px]"
            placeholder={"Paste your timetable, e.g.\n\nMONDAY\n8:00 - 10:00   CSC 3101 Operating Systems   LH 2\nTue | 2-4pm | MAT 3103 | Maths Room 12"}
          />
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setText(SAMPLE_TIMETABLE_TEXT);
              }}
            >
              <Sparkles size={14} /> Fill with an example
            </Button>
            <Button variant="primary" disabled={!text.trim()} onClick={() => parsePasted()}>
              <ScanSearch size={15} /> Find classes
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 flex gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] p-3 text-[13px] text-warn">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <p>{error}</p>
        </div>
      )}
      {raw && error && <RawText raw={raw} />}
    </Card>
  );
}

function RawText({ raw }: { raw: string }) {
  return (
    <details className="mt-3 rounded-lg border border-line">
      <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-muted">Raw extracted text</summary>
      <pre className="scrollbar-thin max-h-64 overflow-auto border-t border-line px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
        {raw}
      </pre>
    </details>
  );
}

function Review({
  rows,
  setRows,
  raw,
  fileName,
  onCancel,
  onSaved,
}: {
  rows: ParsedRow[];
  setRows: (r: ParsedRow[]) => void;
  raw: string;
  fileName: string;
  onCancel: () => void;
  onSaved: (s: { classes: number; newUnits: number }) => void;
}) {
  const [defaultMins, setDefaultMins] = useState(DEFAULT_CLASS_MINUTES);
  const anyGuessed = rows.some((r) => r.endGuessed);
  // Classes split by group ("Group A/B", "Ladies/Gents"): ask which one you're in, so the other
  // group's classes don't double your attendance totals.
  const families = new Map<string, string[]>();
  for (const g of new Set(rows.map((r) => r.group).filter(Boolean))) {
    const fam = /^Group /.test(g) ? "Group" : "Ladies / Gents";
    families.set(fam, [...(families.get(fam) ?? []), g].sort());
  }
  const [myGroups, setMyGroups] = useState<Record<string, string>>({});
  const pickGroup = (fam: string, g: string) => {
    setMyGroups({ ...myGroups, [fam]: g });
    const members = families.get(fam) ?? [];
    // "" = not sure (keep all); OTHER = my group isn't listed, so none of these group classes are mine.
    setRows(rows.map((r) => (members.includes(r.group) ? { ...r, include: g === "" || r.group === g } : r)));
  };
  const data = useData()!;
  const [replace, setReplace] = useState(data.timetable.length > 0);
  const [syncWeekly, setSyncWeekly] = useState(true);

  const patch = (id: string, p: Partial<ParsedRow>) =>
    setRows(
      rows.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...p };
        if (p.end !== undefined)
          next.endGuessed = false; // you set it yourself
        else if (p.start !== undefined && r.endGuessed) next.end = addMinutes(p.start, defaultMins);
        return next;
      }),
    );
  const included = rows.filter((r) => r.include && r.day !== null);

  // New units = codes that don't match an existing unit.
  const newCodes = new Map<string, { code: string; name: string }>();
  const namesByCode = new Map<string, string[]>();
  for (const r of rows) {
    if (r.unitId) continue;
    const key = normCode(r.code);
    if (!newCodes.has(key)) newCodes.set(key, { code: r.code, name: "" });
    if (r.name && normCode(r.name) !== key) namesByCode.set(key, [...(namesByCode.get(key) ?? []), r.name]);
  }
  for (const [key, info] of newCodes) info.name = unitNameFrom(namesByCode.get(key) ?? []);

  const confirm = () => {
    const created = new Map<string, Unit>();
    const units = [...data.units];
    for (const r of included) {
      if (r.unitId) continue;
      const key = normCode(r.code);
      if (created.has(key)) continue;
      const info = newCodes.get(key)!;
      const u: Unit = {
        id: uid(),
        code: info.code,
        name: info.name || info.code,
        lecturer: included.find((x) => !x.unitId && normCode(x.code) === key && x.lecturer)?.lecturer ?? "",
        color: UNIT_COLORS[units.length % UNIT_COLORS.length],
        classesPerWeek: 1,
      };
      created.set(key, u);
      units.push(u);
    }
    const slots: Slot[] = included.map((r) => ({
      id: uid(),
      unitId: r.unitId ?? created.get(normCode(r.code))!.id,
      day: r.day as DayIndex,
      start: r.start,
      end: r.end > r.start ? r.end : r.start,
      venue: r.mode === "physical" ? r.venue : "",
      kind: r.kind,
      mode: r.mode,
      link: r.mode === "online" ? r.link : "",
      weeks: parseWeeks(r.weeks, data.semester?.teachingWeeks ?? 20),
    }));
    update((d) => {
      const timetable = replace ? slots : [...d.timetable, ...slots];
      const counts = new Map<string, number>();
      timetable.forEach((s) => counts.set(s.unitId, (counts.get(s.unitId) ?? 0) + 1));
      const lecturerFor = (u: Unit) => u.lecturer || included.find((x) => x.unitId === u.id && x.lecturer)?.lecturer || "";
      return {
        units: units.map((u) => {
          const withLecturer = { ...u, lecturer: lecturerFor(u) };
          return (created.has(normCode(u.code)) || syncWeekly) && counts.get(u.id) ? { ...withLecturer, classesPerWeek: counts.get(u.id)! } : withLecturer;
        }),
        timetable,
        // Skips pinned to slots that no longer exist stay counted, just unpinned.
        absences: replace ? d.absences.map((a) => ({ ...a, slotId: undefined, occKey: undefined })) : d.absences,
        exceptions: replace ? [] : d.exceptions,
      };
    });
    onSaved({ classes: slots.length, newUnits: created.size });
    onCancel();
  };

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <FileText size={17} className="text-accent" /> Review {rows.length} classes
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">
            {fileName ? `From ${fileName}. ` : ""}Fix anything that looks off, untick rows to skip them.
            {newCodes.size > 0 && (
              <span className="text-warn">
                {" "}
                {newCodes.size} new unit{newCodes.size > 1 ? "s" : ""} will be created.
              </span>
            )}
          </p>
        </div>
      </div>

      {[...families.entries()].map(([fam, groups]) => (
        <div key={fam} className="mb-4 rounded-lg border border-accent/30 bg-accent/[0.05] px-3 py-2.5 text-[13px]">
          <p className="mb-2 flex items-center gap-1.5 font-medium">
            <Users size={14} /> Some classes are split by {fam === "Group" ? "group" : "Ladies / Gents"}. Which one are you in?
          </p>
          <Segmented
            className="max-w-full flex-wrap"
            value={myGroups[fam] ?? ""}
            onChange={(g) => pickGroup(fam, g)}
            options={[
              { value: "", label: "Not sure (keep all)" },
              ...groups.map((g) => ({ value: g, label: g })),
              { value: OTHER_GROUP, label: fam === "Group" ? "Other group" : "Neither" },
            ]}
          />
          <p className="mt-1.5 text-xs text-muted">
            {myGroups[fam] === OTHER_GROUP
              ? `Classes for ${groups.join(" / ")} are unticked. Your own group's classes may be on a separate timetable: add them in Setup → Timetable.`
              : "Classes for the other group get unticked so they don’t count towards your attendance."}
          </p>
        </div>
      ))}

      {anyGuessed && (
        <label className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] text-muted">
          <Clock size={14} />
          Classes with only a start time last
          <span className="w-32">
            <Select
              className="h-8"
              value={defaultMins}
              onChange={(e) => {
                const mins = Number(e.target.value);
                setDefaultMins(mins);
                setRows(rows.map((r) => (r.endGuessed ? { ...r, end: addMinutes(r.start, mins) } : r)));
              }}
            >
              {[60, 90, 120, 180, 240].map((m) => (
                <option key={m} value={m}>
                  {m % 60 ? `${m / 60} hours` : m === 60 ? "1 hour" : `${m / 60} hours`}
                </option>
              ))}
            </Select>
          </span>
        </label>
      )}

      {/* Desktop table */}
      <div className="scrollbar-thin -mx-5 hidden overflow-x-auto md:block">
        <table className="w-full min-w-[820px] text-left text-[13px]">
          <thead className="text-xs text-faint">
            <tr className="border-y border-line">
              <th className="w-10 py-2 pl-5"></th>
              <th className="py-2 pr-2 font-medium">Day</th>
              <th className="py-2 pr-2 font-medium">Start</th>
              <th className="py-2 pr-2 font-medium">End</th>
              <th className="py-2 pr-2 font-medium">Unit</th>
              <th className="py-2 pr-2 font-medium">Where</th>
              <th className="py-2 pr-2 font-medium">Type</th>
              <th className="w-10 py-2 pr-5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cn("border-b border-line align-middle", !r.include && "opacity-45")} title={r.source}>
                <td className="py-1.5 pl-5">
                  <Checkbox checked={r.include} onChange={() => patch(r.id, { include: !r.include })} label="Include row" />
                </td>
                <td className="py-1.5 pr-2">
                  <DaySelect value={r.day} onChange={(day) => patch(r.id, { day, include: r.include || day !== null })} />
                </td>
                <td className="py-1.5 pr-2">
                  <Input type="time" className="h-8 w-[110px]" value={r.start} onChange={(e) => patch(r.id, { start: e.target.value })} />
                </td>
                <td className="py-1.5 pr-2">
                  <Input type="time" className="h-8 w-[110px]" value={r.end} onChange={(e) => patch(r.id, { end: e.target.value })} />
                </td>
                <td className="py-1.5 pr-2">
                  <UnitSelect row={r} units={data.units} newCodes={newCodes} onChange={(p) => patch(r.id, p)} />
                  <RowMeta r={r} />
                </td>
                <td className="py-1.5 pr-2">
                  <WhereInput r={r} onChange={(p) => patch(r.id, p)} />
                </td>
                <td className="py-1.5 pr-2">
                  <Select className="h-8 w-[118px]" value={r.kind} onChange={(e) => patch(r.id, { kind: e.target.value as SlotKind })}>
                    {KINDS.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </Select>
                </td>
                <td className="py-1.5 pr-5">
                  <Button variant="ghost" size="icon-sm" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} aria-label="Remove row">
                    <Trash2 size={14} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="space-y-2.5 md:hidden">
        {rows.map((r) => (
          <div key={r.id} className={cn("rounded-lg border border-line p-3", !r.include && "opacity-50")}>
            <div className="mb-2 flex items-center gap-2">
              <Checkbox checked={r.include} onChange={() => patch(r.id, { include: !r.include })} label="Include row" />
              <UnitSelect row={r} units={data.units} newCodes={newCodes} onChange={(p) => patch(r.id, p)} />
              <Button variant="ghost" size="icon-sm" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} aria-label="Remove row">
                <Trash2 size={14} />
              </Button>
            </div>
            <div className="-mt-1 mb-2 pl-7">
              <RowMeta r={r} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <DaySelect value={r.day} onChange={(day) => patch(r.id, { day })} />
              <Input type="time" className="h-8" value={r.start} onChange={(e) => patch(r.id, { start: e.target.value })} />
              <Input type="time" className="h-8" value={r.end} onChange={(e) => patch(r.id, { end: e.target.value })} />
              <div className="col-span-2">
                <WhereInput r={r} onChange={(p) => patch(r.id, p)} />
              </div>
              <Select className="h-8" value={r.kind} onChange={(e) => patch(r.id, { kind: e.target.value as SlotKind })}>
                {KINDS.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </Select>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-2.5 rounded-lg border border-line bg-surface-2 p-3 text-[13px]">
        {data.timetable.length > 0 && (
          <label className="flex cursor-pointer items-center gap-2.5">
            <Checkbox checked={replace} onChange={() => setReplace(!replace)} label="Replace current timetable" />
            Replace my current timetable ({data.timetable.length} classes) instead of adding to it
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-2.5">
          <Checkbox checked={syncWeekly} onChange={() => setSyncWeekly(!syncWeekly)} label="Sync classes per week" />
          Set each unit’s “classes per week” from this timetable
        </label>
      </div>

      <RawText raw={raw} />

      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Back
        </Button>
        <Button variant="primary" disabled={!included.length} onClick={confirm}>
          Save {included.length} class{included.length === 1 ? "" : "es"} to timetable
        </Button>
      </div>
    </Card>
  );
}

/** Physical/online toggle + venue (or meeting link) in one compact control. */
function WhereInput({ r, onChange }: { r: ParsedRow; onChange: (p: Partial<ParsedRow>) => void }) {
  const online = r.mode === "online";
  return (
    <div className="flex min-w-[170px] gap-1">
      <button
        type="button"
        title={online ? "Online class (click for physical)" : "Physical class (click for online)"}
        onClick={() => onChange({ mode: online ? "physical" : "online" })}
        className={cn(
          "flex h-8 w-9 shrink-0 items-center justify-center rounded-lg border",
          online ? "border-accent/40 bg-accent/10 text-accent" : "border-line-strong text-muted",
        )}
      >
        {online ? <Video size={14} /> : <MapPin size={14} />}
      </button>
      {online ? (
        <Input className="h-8" value={r.link} onChange={(e) => onChange({ link: e.target.value })} placeholder="Meeting link (optional)" />
      ) : (
        <Input className="h-8" value={r.venue} onChange={(e) => onChange({ venue: e.target.value })} placeholder="Venue" />
      )}
    </div>
  );
}

/** Group picker value for "my group isn't on this timetable". */
const OTHER_GROUP = "__other";

/** Lecturer, group and teaching weeks under a class in the review. */
function RowMeta({ r }: { r: ParsedRow }) {
  if (!r.lecturer && !r.group && !r.weeks) return null;
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-1 text-[11px] text-faint">
      {r.lecturer && <span className="truncate">👤 {r.lecturer}</span>}
      {r.group && <span className="rounded bg-accent/15 px-1.5 py-px font-medium text-accent">{r.group}</span>}
      {r.weeks && (parseWeeks(r.weeks) ? (
        <span className="rounded bg-surface-3 px-1.5 py-px">Weeks {formatWeeks(parseWeeks(r.weeks))}</span>
      ) : (
        <span className="rounded bg-warn/12 px-1.5 py-px text-warn">Weeks “{r.weeks}”: counted as every week</span>
      ))}
    </p>
  );
}

function DaySelect({ value, onChange }: { value: DayIndex | null; onChange: (d: DayIndex | null) => void }) {
  return (
    <Select
      className={cn("h-8 w-full min-w-[112px]", value === null && "border-warn/60")}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? null : (Number(e.target.value) as DayIndex))}
    >
      <option value="">Day?</option>
      {DAYS.map((d, i) => (
        <option key={d} value={i}>
          {d}
        </option>
      ))}
    </Select>
  );
}

function UnitSelect({
  row,
  units,
  newCodes,
  onChange,
}: {
  row: ParsedRow;
  units: Unit[];
  newCodes: Map<string, { code: string; name: string }>;
  onChange: (p: Partial<ParsedRow>) => void;
}) {
  const value = row.unitId ?? `new:${normCode(row.code)}`;
  const isNew = !row.unitId;
  return (
    <Select
      className={cn("h-8 min-w-[200px] flex-1", isNew && "border-warn/50")}
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (v.startsWith("new:")) {
          const info = newCodes.get(v.slice(4));
          onChange({ unitId: null, code: info?.code ?? row.code });
        } else {
          const u = units.find((x) => x.id === v)!;
          onChange({ unitId: u.id, code: u.code, name: u.name });
        }
      }}
    >
      {units.map((u) => (
        <option key={u.id} value={u.id}>
          {u.code} · {u.name}
        </option>
      ))}
      {[...newCodes.entries()].map(([key, info]) => (
        <option key={key} value={`new:${key}`}>
          ✦ New: {info.code}
          {info.name ? ` · ${info.name}` : ""}
        </option>
      ))}
    </Select>
  );
}
