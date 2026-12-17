"use client";

import { format, parseISO } from "date-fns";
import { AlertTriangle, CalendarCheck, FileSpreadsheet, PenLine, UploadCloud } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { importExams } from "@/lib/actions";
import { guessCourse, matchUnit, parseExamTimetable, type ExamTimetable, type ParsedExam } from "@/lib/exams";
import { withLoader } from "@/lib/loader";
import { effectiveEndDate, teachingWeekOf } from "@/lib/schedule";
import { update, useData } from "@/lib/store";
import { cn, fmtTime } from "@/lib/utils";
import { useEventEditor } from "./EventEditor";
import { Badge, Button, Checkbox, Modal, Select } from "./ui";

interface Row {
  exam: ParsedExam;
  on: boolean;
  unitId: string | null;
}

const fmtDay = (iso: string) => format(parseISO(iso), "EEE d MMM");
const fmtSpan = (e: ParsedExam) => (e.start ? `${fmtTime(e.start)}${e.end ? `–${fmtTime(e.end)}` : ""}` : "Time not given");

/**
 * Import exams from the uni's exam timetable (Excel, PDF or Word). Exam timetables cover the whole
 * school, so this asks which course you're in (guessed from your units) and ticks the exams for units
 * you already have. Everything is reviewed before saving.
 */
export function ExamImport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()!;
  const openEditor = useEventEditor();
  const inputRef = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState<ExamTimetable | null>(null);
  const [course, setCourse] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ added: number; updated: number; firstExam: string | null } | null>(null);
  const [drag, setDrag] = useState(false);

  const reset = () => {
    setTable(null);
    setRows([]);
    setError("");
    setDone(null);
    setFileName("");
  };
  const close = () => {
    reset();
    onClose();
  };

  // Your course's exams, plus exams listed for no course at all (a common unit split into groups) if they're
  // one of your units.
  const rowsFor = (t: ExamTimetable, c: string): Row[] =>
    t.exams
      .filter((e) => !t.courses.length || e.course === c || (!e.course && matchUnit(e, data.units)))
      .map((exam) => {
        const u = matchUnit(exam, data.units);
        return { exam, on: !!u, unitId: u?.id ?? null };
      });

  const handleFile = async (file: File) => {
    setError("");
    setFileName(file.name);
    try {
      const end = effectiveEndDate(data);
      const year = end ? parseISO(end).getFullYear() : new Date().getFullYear();
      const t = await withLoader("import", async () => {
        const { readExamFile } = await import("@/lib/examFile");
        return parseExamTimetable(await readExamFile(file), year);
      });
      if (!t.exams.length) {
        setError("Couldn’t find any exams in that file. If it’s a photo or a scan, add your exams by hand instead.");
        return;
      }
      const guess = guessCourse(t, data.units) ?? t.courses[0] ?? "";
      setTable(t);
      setCourse(guess);
      setRows(rowsFor(t, guess));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read that file.");
    }
  };

  const guessed = useMemo(() => (table ? guessCourse(table, data.units) : null), [table, data.units]);
  // Some timetables name classes by code ("AB5", "EB1B") instead of courses ("Bsc (Comp) Y1 S1").
  const classCodes = !!table?.courses.length && table.courses.every((c) => /^[A-Z0-9]{1,8}$/.test(c));
  const existing = (unitId: string | null) =>
    unitId ? data.events.find((e) => e.type === "exam" && e.unitId === unitId && e.date >= (data.semester?.startDate ?? "")) : undefined;
  const picked = rows.filter((r) => r.on);

  const save = () => {
    const list = picked.map((r) => {
      const unit = data.units.find((u) => u.id === r.unitId);
      return {
        unitId: r.unitId,
        title: unit?.name ?? (r.exam.name || r.exam.codes.join(" / ")),
        date: r.exam.date,
        time: r.exam.start,
        endTime: r.exam.end,
        venue: r.exam.room,
      };
    });
    const res = importExams(list);
    setDone({ ...res, firstExam: list.map((x) => x.date).sort()[0] ?? null });
  };

  // After saving: does the exam period line up with the first exam?
  const suggestWeeks = (() => {
    if (!done?.firstExam || !data.semester) return null;
    const week = teachingWeekOf(data, done.firstExam);
    if (!week || week < 2) return null;
    const weeks = week - 1;
    return weeks !== data.semester.teachingWeeks ? { weeks, week } : null;
  })();

  return (
    <Modal
      open={open}
      onClose={close}
      wide
      title={done ? "Exams added" : table ? "Check your exams" : "Import your exam timetable"}
      footer={
        done ? (
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        ) : table ? (
          <>
            <Button variant="ghost" className="mr-auto" onClick={reset}>
              Another file
            </Button>
            <Button variant="primary" disabled={!picked.length} onClick={save}>
              Add {picked.length} exam{picked.length === 1 ? "" : "s"}
            </Button>
          </>
        ) : undefined
      }
    >
      {done ? (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-sm">
            <CalendarCheck size={18} className="text-ok" />
            {[done.added && `${done.added} exam${done.added === 1 ? "" : "s"} added`, done.updated && `${done.updated} updated`].filter(Boolean).join(", ")}. They’re in your
            calendar and deadlines.
          </p>
          {suggestWeeks && data.semester && (
            <div className="rounded-xl border border-accent/30 bg-accent/[0.06] p-4">
              <p className="text-sm font-medium">
                Your first exam is {fmtDay(done.firstExam!)} (week {suggestWeeks.week}).
              </p>
              <p className="mt-1 text-[13px] text-muted">
                Set teaching weeks to <span className="font-medium text-fg">{suggestWeeks.weeks}</span> (now {data.semester.teachingWeeks}) so the exam period starts
                then? Teaching weeks also decide how many classes count towards attendance.
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    update((d) => ({ semester: d.semester ? { ...d.semester, teachingWeeks: suggestWeeks.weeks } : d.semester }));
                    setDone({ ...done, firstExam: null });
                  }}
                >
                  Set to {suggestWeeks.weeks} weeks
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDone({ ...done, firstExam: null })}>
                  Keep {data.semester.teachingWeeks}
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : !table ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files[0];
              if (f) handleFile(f);
            }}
            className={cn(
              "flex w-full flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center transition",
              drag ? "border-accent bg-accent/[0.06]" : "border-line-strong hover:bg-surface-2"
            )}
          >
            <UploadCloud size={26} className="text-muted" />
            <span className="text-sm font-medium">{fileName ? `Reading ${fileName}…` : "Drop your exam timetable here, or tap to choose"}</span>
            <span className="text-xs text-faint">Excel (.xls, .xlsx) works best. PDF and Word tables work too.</span>
            <span className="text-xs text-faint">On a phone, pick the file from Files (sharing a PDF into a chat can turn it into text).</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.pdf,.docx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
          {error && (
            <p className="flex items-start gap-2 rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          <p className="text-xs leading-relaxed text-faint">
            Exam timetables usually cover the whole school. We’ll ask which course you’re in and tick the exams for your units. You check everything before it’s
            saved.
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              close();
              openEditor({ type: "exam", time: "09:00" });
            }}
          >
            <PenLine size={14} /> Add exams by hand instead
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-xs text-muted">
            <FileSpreadsheet size={14} /> {fileName}: {table.exams.length} exams{table.courses.length ? ` for ${table.courses.length} courses` : ""}
          </p>
          {table.courses.length > 0 && (
            <label className="block">
              <span className="mb-1.5 flex items-baseline justify-between text-[13px] font-medium text-muted">
                {classCodes ? "What’s your class code?" : "Which course are you?"}
                {guessed && course === guessed && <span className="text-xs font-normal text-ok">guessed from your units</span>}
              </span>
              <Select
                value={course}
                onChange={(e) => {
                  setCourse(e.target.value);
                  setRows(rowsFor(table, e.target.value));
                }}
              >
                {table.courses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {rows.length === 0 ? (
            <p className="rounded-lg border border-line px-3 py-6 text-center text-sm text-muted">No exams for this course.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {rows.map((r, i) => {
                const was = existing(r.unitId);
                const set = (patch: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <li key={i} className={cn("flex items-start gap-3 px-3 py-3", !r.on && "opacity-60")}>
                    <div className="pt-0.5">
                      <Checkbox checked={r.on} onChange={() => set({ on: !r.on })} label={`Add ${r.exam.codes.join(" / ")}`} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-medium">
                        <span className="mr-1.5 font-mono text-[12px] text-muted">{r.exam.codes.join(" / ")}</span>
                        {r.exam.name || (
                          // Code-only timetables: borrow the name from your units so the row still reads well.
                          <span className="text-muted">{data.units.find((u) => u.id === r.unitId)?.name ?? ""}</span>
                        )}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span className="tabular-nums">
                          {fmtDay(r.exam.date)} · {fmtSpan(r.exam)}
                        </span>
                        {r.exam.timeFrom === "bold" && <Badge className="bg-warn/12 text-warn">time from bold print</Badge>}
                        {r.exam.timeFrom === "note" && <Badge className="bg-warn/12 text-warn">time from note</Badge>}
                        {r.exam.room && <span>· {r.exam.room}</span>}
                        {was && <Badge className="bg-accent/12 text-accent">updates your exam ({fmtDay(was.date)})</Badge>}
                      </p>
                      <Select
                        aria-label="Which of your units"
                        className="h-8 text-xs"
                        value={r.unitId ?? ""}
                        onChange={(e) => set({ unitId: e.target.value || null, on: true })}
                      >
                        <option value="">Not one of my units</option>
                        {data.units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} · {u.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-faint">Ticked: exams for units you already have. Tick others you’re taking, or untick any that aren’t yours.</p>
        </div>
      )}
    </Modal>
  );
}
