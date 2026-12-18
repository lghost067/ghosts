"use client";

import { addDays, addWeeks, format, isSameDay, parseISO } from "date-fns";
import { BookOpen, Check, ChevronLeft, ChevronRight, Flame, NotebookPen, Pencil, Plus, RotateCcw, Settings2, Shuffle, Sparkles, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  clearStudyPlan,
  deleteActivity,
  deleteStudyBlock,
  saveActivity,
  saveStudyBlock,
  saveStudyPrefs,
  deleteLog,
  keepDraft,
  logSession,
  setDoneMinutes,
  setStudyChange,
  toggleStudyDone,
  updateLog,
} from "@/lib/actions";
import { useNow } from "@/lib/hooks";
import { occurrencesBetween, visible } from "@/lib/schedule";
import { useData } from "@/lib/store";
import {
  activityOf,
  blockMins,
  defaultPrefs,
  draftPlan,
  fmtMins,
  hhmm,
  isStudy,
  logsBetween,
  studyBetween,
  studyOn,
  studyStreak,
  templateClashes,
  weeklyMinutes,
  weekSummary,
  type Draft,
  type StudyOcc,
} from "@/lib/study";
import type { AppData, DayIndex, StudyActivity, StudyBlock, StudyDone, StudyPrefs, StudyTime } from "@/lib/types";
import { cn, DAYS, DAYS_SHORT, dayIndexOf, fmtRange, fmtTime, minutesOf, plural, tint, toISODate, uid, weekStart } from "@/lib/utils";
import { eventLabel } from "./events";
import { Badge, Button, Card, Checkbox, EmptyState, Field, Input, Label, Modal, SectionTitle, Segmented, Select } from "./ui";

const HOUR_PX = 56;
type Mode = "week" | "edit";

const ACTIVITY_EMOJI = ["🏋️", "💼", "⛪", "⚽", "🎮", "😴", "🍳", "🎵", "🧘", "🛒"];
const ACTIVITY_COLORS = ["#a1a1aa", "#94a3b8", "#c4b5a0", "#9ca3af", "#b4a7d6"];

/* ------------------------------------------------------------------ the page */

export function StudyPage() {
  const data = useData()!;
  const now = useNow();
  const [mode, setMode] = useState<Mode>("week");
  const [anchor, setAnchor] = useState(() => weekStart(now));
  const [day, setDay] = useState<DayIndex>(() => dayIndexOf(now));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<{ block: StudyBlock; isNew: boolean } | null>(null);
  const [sessionKey, setSessionKey] = useState<{ key: string; date: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logging, setLogging] = useState<LogTarget | null>(null);
  // A draft being looked at: nothing is saved until you keep it.
  const [preview, setPreview] = useState<{ draft: Draft; prefs: StudyPrefs } | null>(null);
  const [compare, setCompare] = useState<"draft" | "current">("draft");

  if (!data.semester || !data.units.length) {
    return (
      <Card>
        <EmptyState
          icon={<BookOpen size={18} />}
          title="Add your semester and units first"
          body="The study planner fits your study time around your classes, so it needs your timetable."
          action={
            <Link href="/setup">
              <Button variant="primary">Go to Setup</Button>
            </Link>
          }
        />
      </Card>
    );
  }

  const hasPlan = data.study.blocks.length > 0;
  const session = sessionKey ? studyOn(data, sessionKey.date).find((o) => o.key === sessionKey.key) ?? null : null;

  const onPreview = (draft: Draft, prefs: StudyPrefs) => {
    setPreview({ draft, prefs });
    setCompare("draft");
  };
  const settingsModal = (
    <PlanSettings data={data} initial={preview?.prefs} open={settingsOpen} onClose={() => setSettingsOpen(false)} onPreview={onPreview} />
  );

  if (preview) {
    const { draft, prefs } = preview;
    const len = prefs.blockMins;
    const shown: AppData = compare === "draft" ? { ...data, study: { ...data.study, prefs, blocks: draft.blocks } } : data;
    const study = draft.blocks.filter((b) => b.kind !== "activity");
    const perUnit = data.units
      .map((u) => ({ u, mins: study.filter((b) => b.kind === "unit" && b.unitId === u.id).reduce((n, b) => n + blockMins(b), 0) }))
      .filter((x) => x.mins > 0);
    const flexMins = study.filter((b) => b.kind === "flex").reduce((n, b) => n + blockMins(b), 0);
    return (
      <>
        <Card className="border-accent/30 bg-accent/[0.04] p-4 sm:p-5">
          <p className="text-[15px] font-semibold">Your draft ✨</p>
          <p className="mt-1 text-[13.5px] text-muted">
            {fmtMins(weeklyMinutes(draft.blocks))} a week in {plural(study.length, "block")}, around your classes
            {data.study.activities.length ? " and your own stuff" : ""}.
            {hasPlan ? " Your current plan stays until you keep this one." : " Nothing’s saved until you keep it."}
          </p>
          {draft.placed < draft.wanted && (
            <p className="mt-2 text-[13px] text-warn">
              Only {fmtMins(draft.placed * len)} of {fmtMins(draft.wanted * len)} fit. For more, try longer study hours, more days or more hours a day.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {perUnit.map(({ u, mins }) => (
              <span key={u.id} className="flex items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1 text-xs">
                <span className="h-2 w-2 rounded-full" style={{ background: u.color }} />
                <span className="font-mono text-muted">{u.code}</span>
                <span className="tabular-nums">{fmtMins(mins)}</span>
              </span>
            ))}
            {flexMins > 0 && (
              <span className="flex items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1 text-xs">
                <Shuffle size={11} /> <span className="text-muted">Flex</span> <span className="tabular-nums">{fmtMins(flexMins)}</span>
              </span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => {
                keepDraft(prefs, draft.blocks);
                setPreview(null);
                setMode("week");
                setNotice(`✨ Kept: ${fmtMins(weeklyMinutes(draft.blocks))} a week. Drag blocks around in Edit plan to make it yours.`);
              }}
            >
              <Check size={15} /> Keep it
            </Button>
            <Button variant="outline" onClick={() => setSettingsOpen(true)}>
              <Settings2 size={14} /> Change settings
            </Button>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Discard
            </Button>
          </div>
        </Card>
        {hasPlan && (
          <Segmented
            className="mt-4"
            value={compare}
            onChange={setCompare}
            options={[
              { value: "draft", label: <>Draft</> },
              { value: "current", label: <>Current plan</> },
            ]}
          />
        )}
        <div className="mt-3">
          <StudyGrid
            data={shown}
            now={now}
            mode="edit"
            readOnly
            weekIso={[0, 1, 2, 3, 4, 5, 6].map((d) => toISODate(addDays(anchor, d)))}
            day={day}
            setDay={setDay}
            onSession={() => {}}
            onLog={() => {}}
            onBlock={() => {}}
            onAdd={() => {}}
          />
        </div>
        <Legend data={shown} mode="edit" shifted={false} />
        {settingsModal}
      </>
    );
  }

  if (!hasPlan) {
    return (
      <>
        <Card className="p-5 sm:p-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <BookOpen size={18} />
          </div>
          <h2 className="mt-3 text-lg font-semibold">Make a study timetable 📚</h2>
          <ul className="mt-3 space-y-2 text-[13.5px] text-muted">
            <li>🧩 Study blocks go in the free time around your classes, with a breather after each class.</li>
            <li>🔀 Some blocks are <span className="font-medium text-fg">Flex</span>: they go to whatever CAT or exam is coming up next.</li>
            <li>✍️ Then make it yours: drag, stretch, delete, add your own stuff (gym, work, church…).</li>
            <li>🔥 Tick blocks off and watch your hours and streak.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setSettingsOpen(true)}>
              <Wand2 size={15} /> Make me a draft
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!data.study.prefs) saveStudyPrefs(defaultPrefs(data.units.length));
                saveStudyBlock({ id: uid(), day: 0, start: "18:00", end: "19:00", kind: "unit", unitId: data.units[0].id, note: "" });
                setMode("edit");
                setNotice("Here’s a first block. Tap a free time to add more, drag to move, pull the bottom edge to make it longer.");
              }}
            >
              <Pencil size={14} /> I’ll build it myself
            </Button>
          </div>
        </Card>
        {settingsModal}
      </>
    );
  }

  const weekIso = [0, 1, 2, 3, 4, 5, 6].map((d) => toISODate(addDays(anchor, d)));

  return (
    <>
      <WeekStats data={data} now={now} />

      <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "week", label: <>This week</> },
            { value: "edit", label: <><Pencil size={13} /> Edit plan</> },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setLogging({ key: null, date: toISODate(now) })}>
            <NotebookPen size={14} /> Log a session
          </Button>
          <Button size="sm" variant="outline" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={14} /> Plan settings
          </Button>
        </div>
      </div>

      {notice && (
        <div className="mb-3 flex items-start gap-3 rounded-lg border border-accent/25 bg-accent/[0.06] px-3 py-2.5 text-[13px] text-muted">
          <p className="flex-1">{notice}</p>
          <button type="button" className="text-xs text-faint hover:text-fg" onClick={() => setNotice(null)}>
            Got it
          </button>
        </div>
      )}

      {mode === "week" ? (
        <div className="mb-3 flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setAnchor(addWeeks(anchor, -1))} aria-label="Previous week">
            <ChevronLeft size={18} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setAnchor(addWeeks(anchor, 1))} aria-label="Next week">
            <ChevronRight size={18} />
          </Button>
          <p className="ml-1 text-sm font-semibold">
            {format(anchor, "d MMM")} – {format(addDays(anchor, 6), "d MMM")}
          </p>
          {!isSameDay(anchor, weekStart(now)) && (
            <Button variant="outline" size="sm" className="ml-auto" onClick={() => setAnchor(weekStart(now))}>
              This week
            </Button>
          )}
        </div>
      ) : (
        <p className="mb-3 text-[13px] text-muted">
          Your plan for every week: <span className="text-fg">{fmtMins(weeklyMinutes(data.study.blocks))} of study</span>. Tap a free time to add a block, drag one
          to move it, pull its bottom edge to change how long it is.
        </p>
      )}

      <StudyGrid
        data={data}
        now={now}
        mode={mode}
        weekIso={weekIso}
        day={day}
        setDay={setDay}
        onSession={(o) => setSessionKey({ key: o.key, date: o.date })}
        onLog={(x) => setLogging({ key: x.key, date: x.date })}
        onBlock={(b) => setEditing({ block: b, isNew: false })}
        onAdd={(d, start) => {
          const len = data.study.prefs?.blockMins ?? 60;
          const id = leastPlannedUnit(data);
          setEditing({
            block: { id: uid(), day: d, start: hhmm(start), end: hhmm(Math.min(start + len, 24 * 60)), kind: "unit", unitId: id, note: "" },
            isNew: true,
          });
        }}
      />

      <Legend data={data} mode={mode} shifted={mode === "week" && studyBetween(data, weekIso[0], weekIso[6]).some((o) => o.status === "shifted")} />

      {settingsModal}
      {editing && <BlockEditor data={data} block={editing.block} isNew={editing.isNew} onClose={() => setEditing(null)} />}
      {logging && <LogModal data={data} target={logging} onClose={() => setLogging(null)} />}
      {session && (
        <SessionSheet
          data={data}
          o={session}
          onClose={() => setSessionKey(null)}
          onEditPlan={() => {
            setSessionKey(null);
            setMode("edit");
            setEditing({ block: session.block, isNew: false });
          }}
        />
      )}
    </>
  );
}

/** For a new block: the unit with the least study in the plan. */
function leastPlannedUnit(data: AppData) {
  const mins = new Map(data.units.map((u) => [u.id, 0]));
  for (const b of data.study.blocks) if (b.kind === "unit" && b.unitId && mins.has(b.unitId)) mins.set(b.unitId, mins.get(b.unitId)! + blockMins(b));
  return [...data.units].sort((a, b) => mins.get(a.id)! - mins.get(b.id)!)[0]?.id;
}

function Legend({ data, mode, shifted }: { data: AppData; mode: Mode; shifted: boolean }) {
  const flex = data.study.blocks.some((b) => b.kind === "flex");
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-faint">
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-[3px] border border-dashed border-line-strong bg-surface-3/60" /> Classes
      </span>
      {flex && (
        <span className="flex items-center gap-1.5">
          <Shuffle size={12} /> Flex: {mode === "week" ? "goes to the next CAT or exam (2 weeks ahead), or whoever’s behind" : "the app picks the unit each week"}
        </span>
      )}
      {shifted && <span>↷ Moved around a one-off class</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ this week's numbers */

function WeekStats({ data, now }: { data: AppData; now: Date }) {
  const s = weekSummary(data, now);
  const streak = studyStreak(data, now);
  const unitOf = (id: string) => data.units.find((u) => u.id === id);
  const share = s.planned ? Math.min(1, s.done / s.planned) : 0;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <SectionTitle icon={<BookOpen size={14} />}>This week</SectionTitle>
          <p className="mt-1.5 text-2xl font-semibold tabular-nums">
            {fmtMins(s.done)} <span className="text-base font-normal text-muted">of {fmtMins(s.planned)} studied</span>
          </p>
        </div>
        <div
          className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium", streak ? "border-warn/30 bg-warn/10 text-fg" : "border-line text-muted")}
          title="Days in a row with a block ticked off"
        >
          <Flame size={15} className={streak ? "text-warn" : "text-faint"} />
          {streak ? `${plural(streak, "day")} streak` : "No streak yet"}
        </div>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={s.planned}
        aria-valuenow={s.done}
        aria-label={`${fmtMins(s.done)} of ${fmtMins(s.planned)} studied this week`}
      >
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${share * 100}%` }} />
      </div>
      {s.byUnit.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
          {s.byUnit.map((r) => {
            const u = unitOf(r.unitId)!;
            const p = r.planned ? Math.min(1, r.done / r.planned) : r.done ? 1 : 0;
            return (
              <li key={r.unitId} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: u.color }} />
                    <span className="font-mono text-[11.5px] text-muted">{u.code}</span>
                    <span className="truncate">{u.name}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted">
                    {fmtMins(r.done)} / {fmtMins(r.planned)}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div className="h-full rounded-full" style={{ width: `${p * 100}%`, background: u.color }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ the grid */

interface Item {
  id: string;
  day: DayIndex;
  start: string;
  end: string;
}

function StudyGrid({
  data,
  now,
  mode,
  weekIso,
  day,
  setDay,
  onSession,
  onLog,
  onBlock,
  onAdd,
  readOnly = false,
}: {
  data: AppData;
  now: Date;
  mode: Mode;
  /** Looking at a draft: no adding, dragging or opening blocks. */
  readOnly?: boolean;
  weekIso: string[];
  day: DayIndex;
  setDay: (d: DayIndex) => void;
  onSession: (o: StudyOcc) => void;
  onLog: (x: StudyDone) => void;
  onBlock: (b: StudyBlock) => void;
  onAdd: (day: DayIndex, start: number) => void;
}) {
  const [drag, setDrag] = useState<Item | null>(null);
  const dragRef = useRef<{ x: number; y: number; moved: boolean; b: StudyBlock; kind: "move" | "resize" } | null>(null);
  const previewRef = useRef<Item | null>(null);
  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const prefs = data.study.prefs ?? defaultPrefs(data.units.length);

  const classes = useMemo(() => occurrencesBetween(data, weekIso[0], weekIso[6]).filter((o) => visible(o) && o.status !== "cancelled"), [data, weekIso]);
  const sessions = useMemo(() => studyBetween(data, weekIso[0], weekIso[6]), [data, weekIso]);
  const unitIds = new Set(data.units.map((u) => u.id));
  const slots = data.timetable.filter((s) => unitIds.has(s.unitId));

  // Hours shown: your study hours, classes and blocks, at least 8am–6pm.
  const times = [
    ...prefs.windows.flatMap((w) => (w ? [w.start, w.end] : [])),
    ...slots.flatMap((s) => [s.start, s.end]),
    ...data.study.blocks.flatMap((b) => [b.start, b.end]),
    ...(mode === "week" ? [...classes, ...sessions].flatMap((o) => [o.start, o.end]) : []),
  ].map(minutesOf);
  const minH = Math.max(0, Math.min(8, ...times.map((m) => Math.floor(m / 60))));
  const maxH = Math.min(24, Math.max(18, ...times.map((m) => Math.ceil(m / 60))));
  const hours = Array.from({ length: maxH - minH }, (_, i) => minH + i);

  const sundayUsed = !!prefs.windows[6] || data.study.blocks.some((b) => b.day === 6) || slots.some((s) => s.day === 6);
  const days = (sundayUsed ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5]) as DayIndex[];
  const shownDay = (days.includes(day) ? day : 0) as DayIndex;
  const today = toISODate(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const top = (t: string) => ((minutesOf(t) - minH * 60) / 60) * HOUR_PX;
  const height = (s: string, e: string) => Math.max(22, ((minutesOf(e) - minutesOf(s)) / 60) * HOUR_PX - 3);

  /* dragging (edit mode) */
  const dayAt = (x: number): DayIndex | null => {
    for (const d of days) {
      const r = colRefs.current[d]?.getBoundingClientRect();
      if (r && r.width > 0 && x >= r.left && x < r.right) return d;
    }
    return null;
  };
  // Moving a block to another day remounts it in that column, so the drag listens on the window.
  const onDown = (e: ReactPointerEvent, b: StudyBlock, kind: "move" | "resize") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = { x: e.clientX, y: e.clientY, moved: false, b, kind };
    previewRef.current = null;
    const move = (ev: PointerEvent) => {
      const s = dragRef.current;
      if (!s) return;
      const dx = ev.clientX - s.x;
      const dy = ev.clientY - s.y;
      if (!s.moved && Math.hypot(dx, dy) < 6) return;
      s.moved = true;
      ev.preventDefault();
      const delta = Math.round((dy / HOUR_PX) * 4) * 15;
      const st = minutesOf(s.b.start);
      const en = minutesOf(s.b.end);
      let next: Item;
      if (s.kind === "move") {
        const len = en - st;
        const start = Math.min(Math.max(st + delta, minH * 60), maxH * 60 - len);
        next = { id: s.b.id, day: dayAt(ev.clientX) ?? s.b.day, start: hhmm(start), end: hhmm(start + len) };
      } else {
        next = { id: s.b.id, day: s.b.day, start: s.b.start, end: hhmm(Math.min(Math.max(en + delta, st + 15), maxH * 60)) };
      }
      previewRef.current = next;
      setDrag(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const s = dragRef.current;
      const p = previewRef.current;
      dragRef.current = null;
      previewRef.current = null;
      setDrag(null);
      if (!s) return;
      if (!s.moved) onBlock(s.b);
      else if (p && (p.day !== s.b.day || p.start !== s.b.start || p.end !== s.b.end)) saveStudyBlock({ ...s.b, day: p.day, start: p.start, end: p.end });
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const column = (d: DayIndex, single: boolean) => {
    const iso = weekIso[d];
    const isToday = mode === "week" && iso === today;
    const dayClasses =
      mode === "week"
        ? classes.filter((o) => o.date === iso).map((o) => ({ key: o.key, unitId: o.unitId, start: o.start, end: o.end, kind: o.kind }))
        : slots.filter((s) => s.day === d).map((s) => ({ key: s.id, unitId: s.unitId, start: s.start, end: s.end, kind: s.kind }));
    const w = prefs.windows[d];
    // A block on top of a class: both get half the width, class on the left, so neither hides the other.
    const mins = (x: { start: string; end: string }) => [minutesOf(x.start), minutesOf(x.end)] as const;
    const hit = (a: { start: string; end: string }, b: { start: string; end: string }) => mins(a)[0] < mins(b)[1] && mins(b)[0] < mins(a)[1];
    const items: { start: string; end: string }[] =
      mode === "week"
        ? sessions.filter((o) => o.date === iso && o.status !== "skipped")
        : data.study.blocks.filter((b) => (drag?.id === b.id ? drag.day : b.day) === d).map((b) => (drag?.id === b.id ? { ...b, ...drag } : b));
    const onClass = (x: { start: string; end: string }) => dayClasses.some((c) => hit(c, x));
    return (
      <div
        key={d}
        ref={(el) => {
          colRefs.current[d] = el;
        }}
        data-day={d}
        className={cn("relative border-l border-line", isToday && "bg-accent/[0.03]", single && "border-l-0", mode === "edit" && !readOnly && "cursor-copy")}
        onClick={(e) => {
          if (mode !== "edit" || readOnly || e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          const mins = minH * 60 + ((e.clientY - r.top) / HOUR_PX) * 60;
          onAdd(d, Math.floor(mins / 30) * 30);
        }}
      >
        {hours.map((h) => (
          <div key={h} className="pointer-events-none border-t border-line first:border-t-0" style={{ height: HOUR_PX }} />
        ))}
        {/* Outside your study hours: shaded. */}
        {mode === "edit" &&
          (w ? (
            [
              [minH * 60, minutesOf(w.start)],
              [minutesOf(w.end), maxH * 60],
            ]
              .filter(([a, b]) => b > a)
              .map(([a, b]) => (
                <div
                  key={a}
                  className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--line)_8px_9px)]"
                  style={{ top: ((a - minH * 60) / 60) * HOUR_PX, height: ((b - a) / 60) * HOUR_PX }}
                />
              ))
          ) : (
            <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,transparent_0_8px,var(--line)_8px_9px)]" />
          ))}
        {dayClasses.map((c) => {
          const u = data.units.find((x) => x.id === c.unitId);
          return (
            <div
              key={c.key}
              className={cn(
                "pointer-events-none absolute overflow-hidden rounded-md border border-dashed border-line-strong bg-surface-3/60 px-1.5 py-1",
                items.some((x) => hit(c, x)) ? "right-1/2 left-1 mr-0.5" : "inset-x-1"
              )}
              style={{ top: top(c.start) + 1, height: height(c.start, c.end) }}
            >
              <p className="truncate text-[11px] leading-tight font-medium text-muted">
                {u?.code} <span className="font-normal text-faint">{c.kind}</span>
              </p>
              {height(c.start, c.end) > 36 && <p className="truncate text-[10.5px] text-faint">{fmtRange(c.start, c.end)}</p>}
            </div>
          );
        })}
        {mode === "week"
          ? sessions.filter((o) => o.date === iso).map((o) => <SessionBox key={o.key} data={data} o={o} half={o.status !== "skipped" && onClass(o)} top={top(o.start)} height={height(o.start, o.end)} onOpen={() => onSession(o)} />)
          : data.study.blocks
              .filter((b) => (drag?.id === b.id ? drag.day : b.day) === d)
              .map((b) => {
                const live = drag?.id === b.id ? { ...b, ...drag } : b;
                const clash = templateClashes(data, live);
                return (
                  <BlockBox
                    key={b.id}
                    data={data}
                    b={live}
                    clash={clash.classes.length > 0 || clash.blocks.length > 0}
                    half={clash.classes.length > 0}
                    dragging={drag?.id === b.id}
                    top={top(live.start)}
                    height={height(live.start, live.end)}
                    readOnly={readOnly}
                    onDown={(e, kind) => onDown(e, b, kind)}
                    onOpen={() => onBlock(b)}
                  />
                );
              })}
        {isToday && nowMins >= minH * 60 && nowMins <= maxH * 60 && (
          <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: ((nowMins - minH * 60) / 60) * HOUR_PX }}>
            <span className="-ml-1 h-2 w-2 rounded-full bg-bad" />
            <span className="h-px flex-1 bg-bad" />
          </div>
        )}
      </div>
    );
  };

  // Sessions logged by hand (no time of day): chips under the day.
  const logs = mode === "week" ? logsBetween(data, weekIso[0], weekIso[6]) : [];
  const logChips = (d: DayIndex) => {
    const mine = logs.filter((x) => x.date === weekIso[d]);
    if (!mine.length) return null;
    return (
      <div className="flex flex-wrap gap-1">
        {mine.map((x) => {
          const u = data.units.find((y) => y.id === x.unitId);
          return (
            <button
              key={x.key}
              type="button"
              onClick={() => onLog(x)}
              title="Logged session"
              className="flex max-w-full items-center gap-1 truncate rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted hover:text-fg"
            >
              <NotebookPen size={11} className="shrink-0" />
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: u?.color ?? "var(--faint)" }} />
              <span className="truncate">{u?.code ?? "Study"}</span>
              <span className="tabular-nums text-faint">{fmtMins(x.mins)}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const gutter = (
    <div>
      {hours.map((h) => (
        <div key={h} className="relative text-right" style={{ height: HOUR_PX }}>
          <span className="absolute top-1 right-2 text-[10.5px] text-faint tabular-nums">{fmtTime(`${h}:00`)}</span>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Phones: one day at a time. */}
      <div className="md:hidden">
        <div className="mb-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const n = mode === "week" ? sessions.filter((o) => o.date === weekIso[d] && isStudy(o)).length : data.study.blocks.filter((b) => b.day === d && b.kind !== "activity").length;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDay(d)}
                className={cn(
                  "flex flex-col items-center rounded-lg py-1.5 text-xs transition",
                  shownDay === d ? "bg-surface-3 text-fg" : "text-muted",
                  mode === "week" && weekIso[d] === today && shownDay !== d && "text-accent"
                )}
              >
                <span className="font-medium">{DAYS_SHORT[d]}</span>
                {mode === "week" && <span className="text-[15px] font-semibold tabular-nums">{format(parseISO(weekIso[d]), "d")}</span>}
                <span className="mt-0.5 flex h-1 gap-0.5">
                  {Array.from({ length: Math.min(n, 4) }).map((_, i) => (
                    <span key={i} className="h-1 w-1 rounded-full bg-current opacity-60" />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        {logChips(shownDay) && (
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs text-faint">Logged</span>
            {logChips(shownDay)}
          </div>
        )}
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="grid" style={{ gridTemplateColumns: "52px minmax(0, 1fr)" }}>
            {gutter}
            {column(shownDay, true)}
          </div>
        </div>
      </div>

      {/* Bigger screens: the whole week. */}
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
        <div className="grid border-b border-line" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => {
            const isToday = mode === "week" && weekIso[d] === today;
            return (
              <div key={d} className={cn("border-l border-line px-2 py-2", isToday && "bg-accent/[0.05]")}>
                <span className={cn("text-xs font-medium text-muted", isToday && "text-accent")}>{DAYS_SHORT[d]}</span>{" "}
                {mode === "week" && <span className={cn("text-lg font-semibold tabular-nums", isToday && "text-accent")}>{format(parseISO(weekIso[d]), "d")}</span>}
                {logChips(d) && <div className="mt-1">{logChips(d)}</div>}
              </div>
            );
          })}
        </div>
        <div className="scrollbar-thin max-h-[72vh] overflow-y-auto">
          <div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
            {gutter}
            {days.map((d) => column(d, false))}
          </div>
        </div>
      </div>
    </>
  );
}

/** What a block or session is for: colour, label, sub-label. */
function looks(data: AppData, kind: StudyBlock["kind"], unitId: string | null | undefined, activityId: string | null | undefined) {
  if (kind === "activity") {
    const a = activityOf(data, activityId);
    return { color: a?.color ?? "#a1a1aa", code: `${a?.emoji ?? ""} ${a?.name ?? "Activity"}`.trim(), name: "" };
  }
  const u = unitId ? data.units.find((x) => x.id === unitId) : undefined;
  if (!u) return { color: "#a1a1aa", code: "Flex", name: "Any unit" };
  return { color: u.color, code: u.code, name: u.name };
}

function SessionBox({ data, o, half, top, height, onOpen }: { data: AppData; o: StudyOcc; half: boolean; top: number; height: number; onOpen: () => void }) {
  const l = looks(data, o.kind, o.unitId, o.activityId);
  const skipped = o.status === "skipped";
  const study = o.kind !== "activity";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={cn(
        "absolute z-[1] cursor-pointer overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left transition hover:brightness-125",
        half ? "right-1 left-1/2 ml-0.5" : "inset-x-1",
        o.block.kind === "flex" && "border-dashed",
        skipped && "opacity-45",
        o.done && "opacity-70",
        o.status === "clash" && "ring-1 ring-bad"
      )}
      style={{ top: top + 1, height, background: tint(l.color, study ? 0.2 : 0.12), borderColor: l.color }}
    >
      <div className="flex items-start gap-1.5">
        <p className={cn("min-w-0 flex-1 truncate text-[12px] leading-tight font-semibold", skipped && "line-through")}>
          {o.block.kind === "flex" && <Shuffle size={11} className="mr-1 inline -translate-y-px" />}
          {l.code}
          {o.status === "shifted" && <span className="ml-1 font-normal text-muted">↷</span>}
        </p>
        {study && !skipped && (
          <span className="-mt-0.5 -mr-1">
            <Checkbox checked={o.done} onChange={() => toggleStudyDone(o)} color={l.color} label={o.done ? "Not done" : "Mark as done"} />
          </span>
        )}
      </div>
      {height > 38 && l.name && <p className={cn("truncate text-[11px] leading-tight text-muted", skipped && "line-through")}>{l.name}</p>}
      {height > 54 && (
        <p className="mt-0.5 truncate text-[10.5px] text-faint">
          {o.status === "clash" ? "⚠️ Clashes with a class" : o.reason?.type === "test" ? `for ${eventLabel(o.reason.event)} in ${plural(o.reason.days, "day")}` : fmtRange(o.start, o.end)}
        </p>
      )}
    </div>
  );
}

function BlockBox({
  data,
  b,
  clash,
  half,
  readOnly,
  dragging,
  top,
  height,
  onDown,
  onOpen,
}: {
  data: AppData;
  b: StudyBlock;
  clash: boolean;
  half: boolean;
  readOnly: boolean;
  dragging: boolean;
  top: number;
  height: number;
  onDown: (e: ReactPointerEvent, kind: "move" | "resize") => void;
  onOpen: () => void;
}) {
  const l = looks(data, b.kind, b.unitId, b.activityId);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${l.code} ${DAYS[b.day]} ${fmtRange(b.start, b.end)}. Drag to move.`}
      data-block={b.id}
      onPointerDown={readOnly ? undefined : (e) => onDown(e, "move")}
      onKeyDown={readOnly ? undefined : (e) => e.key === "Enter" && onOpen()}
      className={cn(
        "absolute z-[1] overflow-hidden rounded-md border-l-[3px] px-2 py-1 text-left select-none",
        readOnly ? "cursor-default" : "cursor-grab touch-none",
        half ? "right-1 left-1/2 ml-0.5" : "inset-x-1",
        b.kind === "flex" && "border-dashed",
        dragging && "z-20 cursor-grabbing shadow-lg shadow-black/40 brightness-125",
        clash && "ring-1 ring-bad"
      )}
      style={{ top: top + 1, height, background: tint(l.color, b.kind === "activity" ? 0.14 : 0.22), borderColor: l.color }}
    >
      <p className="truncate text-[12px] leading-tight font-semibold">
        {b.kind === "flex" && <Shuffle size={11} className="mr-1 inline -translate-y-px" />}
        {l.code}
      </p>
      {height > 38 && <p className="truncate text-[11px] leading-tight text-muted">{clash ? "⚠️ Clashes" : fmtRange(b.start, b.end)}</p>}
      <div
        aria-hidden
        data-resize
        onPointerDown={readOnly ? undefined : (e) => onDown(e, "resize")}
        className="absolute inset-x-0 bottom-0 flex h-3 cursor-ns-resize touch-none items-end justify-center pb-0.5"
      >
        <span className="h-[3px] w-6 rounded-full bg-fg/30" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ one session (this week) */

function SessionSheet({ data, o, onClose, onEditPlan }: { data: AppData; o: StudyOcc; onClose: () => void; onEditPlan: () => void }) {
  const l = looks(data, o.kind, o.unitId, o.activityId);
  const study = o.kind !== "activity";
  const skipped = o.status === "skipped";
  const unitName = (id: string) => data.units.find((u) => u.id === id)?.code ?? "";
  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
          {l.code} {l.name && <span className="font-normal text-muted">{l.name}</span>}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" size="sm" className="mr-auto" onClick={onEditPlan}>
            <Pencil size={13} /> Change it for every week
          </Button>
          {study && !skipped && (
            <Button variant={o.done ? "outline" : "primary"} onClick={() => toggleStudyDone(o)}>
              {o.done ? (
                <>
                  <RotateCcw size={14} /> Not done
                </>
              ) : (
                <>
                  <Check size={15} /> Done
                </>
              )}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-[13.5px]">
        <p className="text-muted">
          {format(parseISO(o.date), "EEEE d MMM")} · <span className="text-fg tabular-nums">{fmtRange(o.start, o.end)}</span> · {fmtMins(blockMins(o))}
        </p>
        {o.status === "shifted" && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-muted">
            ↷ Usually {fmtTime(o.usualStart)}. Moved because {o.clashes.map((c) => `${unitName(c.unitId)} (${c.status === "extra" ? "extra class" : "moved class"})`).join(", ")} is on then.
          </p>
        )}
        {o.status === "clash" && (
          <p className="rounded-lg bg-bad/10 px-3 py-2 text-bad">
            ⚠️ Clashes with {o.clashes.map((c) => `${unitName(c.unitId)} ${c.kind}`).join(", ")}. Change it for every week to move it.
          </p>
        )}
        {o.block.kind === "flex" && !o.swapped && o.reason && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-muted">
            <Shuffle size={13} className="mr-1 inline" />
            Flex block.{" "}
            {o.reason.type === "test" ? (
              <>
                Getting ready for <span className="text-fg">{o.reason.event.title}</span> ({eventLabel(o.reason.event)}, {format(parseISO(o.reason.event.date), "EEE d MMM")}, in{" "}
                {plural(o.reason.days, "day")}).
              </>
            ) : (
              <>No CAT or exam in the next 2 weeks, so it goes to the unit with the least study this week.</>
            )}
          </p>
        )}
        {o.block.note && <p className="text-muted">📝 {o.block.note}</p>}

        {study && o.done && <MinutesField key={o.key} value={o.doneMins ?? blockMins(o)} whole={blockMins(o)} onChange={(m) => setDoneMinutes(o.key, m)} />}

        {study && (
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <Field label="Study something else this time" className="min-w-[200px] flex-1">
              <Select
                value={o.swapped ? (o.unitId ?? "") : ""}
                onChange={(e) => setStudyChange(o.blockId, o.date, { unitId: e.target.value || undefined })}
                disabled={skipped}
              >
                <option value="">As planned</option>
                {data.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} · {u.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
        <Button
          variant={skipped ? "outline" : "danger"}
          size="sm"
          onClick={() => {
            setStudyChange(o.blockId, o.date, { skipped: !skipped });
            if (!skipped) onClose();
          }}
        >
          {skipped ? (
            <>
              <RotateCcw size={13} /> Put it back
            </>
          ) : (
            <>Skip this one</>
          )}
        </Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ one block of the plan */

function BlockEditor({ data, block, isNew, onClose }: { data: AppData; block: StudyBlock; isNew: boolean; onClose: () => void }) {
  const [b, setB] = useState<StudyBlock>(block);
  const [newAct, setNewAct] = useState<StudyActivity | null>(null);
  const clash = templateClashes(data, b);
  const valid = b.start < b.end && (b.kind !== "unit" || !!b.unitId) && (b.kind !== "activity" || !!b.activityId || !!newAct?.name.trim());
  const choice = b.kind === "unit" ? `u:${b.unitId}` : b.kind === "flex" ? "flex" : newAct ? "new" : `a:${b.activityId}`;

  const save = () => {
    let next = b;
    if (b.kind === "activity" && newAct) {
      const a = { ...newAct, name: newAct.name.trim() };
      saveActivity(a);
      next = { ...b, activityId: a.id };
    }
    saveStudyBlock({ ...next, unitId: next.kind === "unit" ? next.unitId : undefined, activityId: next.kind === "activity" ? next.activityId : undefined });
    onClose();
  };

  const chip = (key: string, label: React.ReactNode, color: string, pick: () => void) => (
    <button
      key={key}
      type="button"
      onClick={pick}
      className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[13px] transition", choice === key ? "border-transparent text-fg" : "border-line text-muted hover:text-fg")}
      style={choice === key ? { background: tint(color, 0.22), boxShadow: `inset 0 0 0 1px ${color}` } : undefined}
    >
      {label}
    </button>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={isNew ? "Add a block" : "Edit block"}
      footer={
        <>
          {!isNew && (
            <Button
              variant="danger"
              size="sm"
              className="mr-auto"
              onClick={() => {
                deleteStudyBlock(block.id);
                onClose();
              }}
            >
              <Trash2 size={14} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            {isNew ? "Add" : "Save"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>What</Label>
          <div className="flex flex-wrap gap-1.5">
            {data.units.map((u) =>
              chip(
                `u:${u.id}`,
                <>
                  <span className="h-2 w-2 rounded-full" style={{ background: u.color }} />
                  <span className="font-mono text-xs">{u.code}</span>
                </>,
                u.color,
                () => {
                  setNewAct(null);
                  setB({ ...b, kind: "unit", unitId: u.id });
                }
              )
            )}
            {chip(
              "flex",
              <>
                <Shuffle size={13} /> Flex
              </>,
              "#8b8bff",
              () => {
                setNewAct(null);
                setB({ ...b, kind: "flex" });
              }
            )}
          </div>
          {b.kind === "flex" && <p className="mt-1.5 text-xs text-faint">Each week it goes to the unit with the next CAT or exam (2 weeks ahead), or the one with the least study.</p>}
          {b.kind === "unit" && b.unitId && <p className="mt-1.5 truncate text-xs text-faint">{data.units.find((u) => u.id === b.unitId)?.name}</p>}
        </div>

        <div>
          <Label hint="Not counted as study">My own stuff</Label>
          <div className="flex flex-wrap gap-1.5">
            {data.study.activities.map((a) =>
              chip(`a:${a.id}`, <>{a.emoji} {a.name}</>, a.color, () => {
                setNewAct(null);
                setB({ ...b, kind: "activity", activityId: a.id });
              })
            )}
            {chip(
              "new",
              <>
                <Plus size={13} /> New
              </>,
              "#a1a1aa",
              () => {
                setNewAct({ id: uid(), name: "", emoji: ACTIVITY_EMOJI[0], color: ACTIVITY_COLORS[0] });
                setB({ ...b, kind: "activity", activityId: undefined });
              }
            )}
          </div>
          {newAct && (
            <div className="mt-3 space-y-3 rounded-lg border border-line p-3">
              <Field label="Name">
                <Input autoFocus value={newAct.name} placeholder="Gym, Work, Church…" onChange={(e) => setNewAct({ ...newAct, name: e.target.value })} />
              </Field>
              <div>
                <Label>Emoji</Label>
                <div className="flex flex-wrap gap-1">
                  {ACTIVITY_EMOJI.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewAct({ ...newAct, emoji: em })}
                      className={cn("h-8 w-8 rounded-md text-base", newAct.emoji === em ? "bg-surface-3 ring-1 ring-accent" : "hover:bg-surface-2")}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Day">
            <Select value={b.day} onChange={(e) => setB({ ...b, day: Number(e.target.value) as DayIndex })}>
              {DAYS.map((name, i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From">
            <Input type="time" step={900} value={b.start} onChange={(e) => e.target.value && setB({ ...b, start: e.target.value })} />
          </Field>
          <Field label="To">
            <Input type="time" step={900} value={b.end} onChange={(e) => e.target.value && setB({ ...b, end: e.target.value })} />
          </Field>
        </div>
        {b.start >= b.end && <p className="text-xs text-bad">It has to end after it starts.</p>}
        {b.start < b.end && (clash.classes.length > 0 || clash.blocks.length > 0) && (
          <p className="text-xs text-warn">
            ⚠️ Overlaps{" "}
            {[
              ...clash.classes.map((s) => `${data.units.find((u) => u.id === s.unitId)?.code} (${fmtRange(s.start, s.end)})`),
              ...clash.blocks.map((x) => `${looks(data, x.kind, x.unitId, x.activityId).code} (${fmtRange(x.start, x.end)})`),
            ].join(", ")}
          </p>
        )}

        {b.kind !== "activity" && (
          <Field label="What to cover" hint="Optional">
            <Input value={b.note} placeholder="Past papers, lecture notes, Ch 3…" onChange={(e) => setB({ ...b, note: e.target.value })} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ plan settings + the draft */

const BLOCK_LENGTHS = [45, 60, 90, 120];

type PlanSettingsProps = {
  data: AppData;
  /** Settings of the draft being looked at (changing them makes a new draft). */
  initial?: StudyPrefs;
  onClose: () => void;
  /** A draft was made: show it, so you can keep it or not. */
  onPreview: (draft: Draft, prefs: StudyPrefs) => void;
};

function PlanSettings({ open, ...props }: PlanSettingsProps & { open: boolean }) {
  if (!open) return null;
  return <PlanSettingsForm {...props} />;
}

function PlanSettingsForm({ data, initial, onClose, onPreview }: PlanSettingsProps) {
  const [p, setP] = useState<StudyPrefs>(() => initial ?? data.study.prefs ?? defaultPrefs(data.units.length));
  const hasPlan = data.study.blocks.some((b) => b.kind !== "activity");
  const previewing = !!initial;
  const setWindow = (d: number, w: StudyPrefs["windows"][number]) => setP({ ...p, windows: p.windows.map((x, i) => (i === d ? w : x)) });
  const draft = () => {
    onClose();
    onPreview(draftPlan(data, p), p);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={previewing ? "Draft settings" : hasPlan ? "Plan settings" : "Make me a draft"}
      footer={
        <>
          {hasPlan && !previewing && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-auto text-bad"
              onClick={() => {
                if (confirm("Delete your whole study plan? Your own stuff is kept to add again.")) {
                  clearStudyPlan();
                  onClose();
                }
              }}
            >
              <Trash2 size={14} /> Delete plan
            </Button>
          )}
          {hasPlan && !previewing && (
            <Button
              variant="outline"
              onClick={() => {
                saveStudyPrefs(p);
                onClose();
              }}
            >
              Save
            </Button>
          )}
          <Button variant="primary" onClick={draft} disabled={p.hoursPerWeek <= 0 || !p.windows.some(Boolean)}>
            <Sparkles size={14} /> {previewing ? "New draft" : hasPlan ? "Redo draft" : "Make my draft"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Study hours a week" hint={`≈ ${Math.round(p.hoursPerWeek / data.units.length * 10) / 10}h a unit`}>
            <Input type="number" min={1} max={60} step={1} value={p.hoursPerWeek} onChange={(e) => setP({ ...p, hoursPerWeek: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          <Field label="At most a day">
            <Select value={p.maxPerDay} onChange={(e) => setP({ ...p, maxPerDay: Number(e.target.value) })}>
              {[1, 1.5, 2, 3, 4, 5, 6, 8].map((h) => (
                <option key={h} value={h}>
                  {fmtMins(h * 60)}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div>
          <Label>One block is</Label>
          <Segmented value={String(p.blockMins)} onChange={(v) => setP({ ...p, blockMins: Number(v) })} options={BLOCK_LENGTHS.map((m) => ({ value: String(m), label: fmtMins(m) }))} />
        </div>

        <div>
          <Label>Best time for you</Label>
          <Segmented<StudyTime>
            value={p.when}
            onChange={(when) => setP({ ...p, when })}
            options={[
              { value: "any", label: "Around classes" },
              { value: "morning", label: "Morning" },
              { value: "afternoon", label: "Afternoon" },
              { value: "evening", label: "Evening" },
            ]}
          />
        </div>

        <div>
          <Label>Break before and after classes</Label>
          <Segmented value={String(p.gapMins)} onChange={(v) => setP({ ...p, gapMins: Number(v) })} options={[0, 15, 30, 60].map((m) => ({ value: String(m), label: m ? fmtMins(m) : "None" }))} />
        </div>

        <div>
          <Label hint="Untick a day to keep it free">When you can study</Label>
          <div className="space-y-1.5">
            {DAYS.map((name, d) => {
              const w = p.windows[d];
              return (
                <div key={name} className="flex items-center gap-2">
                  <label className="flex w-28 cursor-pointer items-center gap-2 text-[13px]">
                    <Checkbox checked={!!w} onChange={() => setWindow(d, w ? null : { start: "09:00", end: "18:00" })} label={name} />
                    {name}
                  </label>
                  {w ? (
                    <>
                      <Input type="time" step={900} className="h-8 flex-1" value={w.start} aria-label={`${name} from`} onChange={(e) => e.target.value && setWindow(d, { ...w, start: e.target.value })} />
                      <span className="text-faint">–</span>
                      <Input type="time" step={900} className="h-8 flex-1" value={w.end} aria-label={`${name} until`} onChange={(e) => e.target.value && setWindow(d, { ...w, end: e.target.value })} />
                    </>
                  ) : (
                    <span className="text-[13px] text-faint">Free day</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
            <span className="mt-0.5">
              <Checkbox checked={p.flex} onChange={() => setP({ ...p, flex: !p.flex })} label="Flex blocks" />
            </span>
            <span>
              <span className="font-medium">Flex blocks</span>
              <span className="block text-muted">About a quarter of your blocks follow your CATs and exams: they go to the unit with a test in the next 2 weeks.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px]">
            <span className="mt-0.5">
              <Checkbox checked={p.pauseOnBreaks} onChange={() => setP({ ...p, pauseOnBreaks: !p.pauseOnBreaks })} label="Pause during breaks" />
            </span>
            <span>
              <span className="font-medium">Pause during breaks</span>
              <span className="block text-muted">No study blocks in holidays and strikes.</span>
            </span>
          </label>
        </div>

        {data.study.activities.length > 0 && (
          <div>
            <Label hint="The draft plans around them">My own stuff</Label>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {data.study.activities.map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <span>{a.emoji}</span>
                  <span className="flex-1">{a.name}</span>
                  <span className="text-xs text-faint">{plural(data.study.blocks.filter((b) => b.activityId === a.id).length, "block")}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${a.name}`}
                    onClick={() => confirm(`Delete ${a.name} and its blocks?`) && deleteActivity(a.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-faint">You’ll see the draft first and decide if you keep it{hasPlan ? ": your current plan stays until you do" : ""}.</p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ minutes studied, logged sessions */

/** How long you studied: quick picks plus any number of minutes. Saves as you change it. */
function MinutesField({ value, whole, onChange }: { value: number; whole?: number; onChange: (mins: number) => void }) {
  const [text, setText] = useState(String(value));
  const picks = [...new Set([30, 45, 60, 90, 120, ...(whole ? [whole] : [])])].sort((a, b) => a - b);
  const set = (m: number) => {
    setText(String(m));
    onChange(m);
  };
  return (
    <div>
      <Label hint={whole ? (value === whole ? "The whole block" : `Block is ${fmtMins(whole)}`) : undefined}>How long you studied</Label>
      <div className="flex flex-wrap items-center gap-1.5">
        {picks.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => set(m)}
            className={cn("rounded-md border px-2 py-1 text-[12.5px] tabular-nums transition", m === value ? "border-accent/60 bg-accent/15 text-fg" : "border-line text-muted hover:text-fg")}
          >
            {fmtMins(m)}
          </button>
        ))}
        <span className="flex items-center gap-1.5">
          <Input
            type="number"
            min={1}
            max={24 * 60}
            inputMode="numeric"
            aria-label="Minutes studied"
            className="h-8 w-20"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const m = Number(e.target.value);
              if (m > 0 && m <= 24 * 60) onChange(m);
            }}
          />
          <span className="text-xs text-faint">min</span>
        </span>
      </div>
    </div>
  );
}

/** A logged session being added (key null) or edited. */
type LogTarget = { key: string | null; date: string };

function LogModal({ data, target, onClose }: { data: AppData; target: LogTarget; onClose: () => void }) {
  const existing = target.key ? data.study.done.find((x) => x.key === target.key) : undefined;
  const [unitId, setUnitId] = useState<string>(existing ? (existing.unitId ?? "") : (data.units[0]?.id ?? ""));
  const [date, setDate] = useState(existing?.date ?? target.date);
  const [mins, setMins] = useState(existing?.mins ?? 60);
  const valid = mins > 0 && mins <= 24 * 60 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const save = () => {
    const p = { unitId: unitId || null, date, mins };
    if (existing) updateLog(existing.key, p);
    else logSession(p);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={existing ? "Logged session" : "Log a session"}
      footer={
        <>
          {existing && (
            <Button
              variant="danger"
              size="sm"
              className="mr-auto"
              onClick={() => {
                deleteLog(existing.key);
                onClose();
              }}
            >
              <Trash2 size={14} /> Delete
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            {existing ? "Save" : "Log it"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-muted">Studied without a block? Log it here: it counts in your hours and your streak.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unit">
            <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {data.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
              <option value="">No particular unit</option>
            </Select>
          </Field>
          <Field label="Day">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <MinutesField key={existing?.key ?? "new"} value={mins} onChange={setMins} />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Today page card */

export function StudyToday({ data, now }: { data: AppData; now: Date }) {
  const iso = toISODate(now);
  const [logging, setLogging] = useState<LogTarget | null>(null);
  const list = studyOn(data, iso).filter((o) => o.kind !== "activity");
  const logs = logsBetween(data, iso, iso);
  if (!data.study.blocks.length && !logs.length) return null;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return (
    <Card className="p-4">
      <SectionTitle
        icon={<BookOpen size={14} />}
        action={
          <div className="flex items-center gap-3">
            <button type="button" className="text-xs text-muted hover:text-fg" onClick={() => setLogging({ key: null, date: iso })}>
              + Log a session
            </button>
            <Link href="/study" className="text-xs text-muted hover:text-fg">
              Study plan →
            </Link>
          </div>
        }
      >
        Study today
      </SectionTitle>
      {list.length === 0 && logs.length === 0 ? (
        <p className="mt-3 text-[13px] text-muted">No study blocks today. Rest is part of the plan 😌</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {list.map((o) => {
            const l = looks(data, o.kind, o.unitId, o.activityId);
            const skipped = o.status === "skipped";
            const live = !skipped && nowMins >= minutesOf(o.start) && nowMins < minutesOf(o.end);
            return (
              <li key={o.key} className={cn("flex items-center gap-3 rounded-lg border border-line p-3", skipped && "opacity-55", live && !o.done && "border-accent/40 bg-accent/[0.04]")}>
                {!skipped ? <Checkbox checked={o.done} onChange={() => toggleStudyDone(o)} color={l.color} label={o.done ? "Not done" : "Mark as done"} /> : <span className="w-[18px]" />}
                <div className="w-1 self-stretch rounded-full" style={{ background: l.color }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium tabular-nums text-muted">{fmtRange(o.start, o.end)}</span>
                    {live && !o.done && <Badge className="bg-accent/15 text-accent">● Now</Badge>}
                    {o.done && o.doneMins !== null && o.doneMins !== blockMins(o) && <Badge className="bg-surface-3 text-muted">{fmtMins(o.doneMins)} done</Badge>}
                    {o.status === "shifted" && <Badge className="bg-surface-3 text-muted">↷ Moved</Badge>}
                    {skipped && <Badge className="bg-surface-3 text-faint">Skipped</Badge>}
                    {o.block.kind === "flex" && (
                      <Badge className="bg-surface-3 text-muted">
                        <Shuffle size={10} /> {o.reason?.type === "test" ? `${eventLabel(o.reason.event)} in ${plural(o.reason.days, "day")}` : "Flex"}
                      </Badge>
                    )}
                  </div>
                  <p className={cn("mt-0.5 truncate text-sm font-medium", (skipped || o.done) && "text-muted line-through")}>
                    <span className="font-mono text-xs text-muted">{l.code}</span> {l.name}
                  </p>
                  {o.block.note && <p className="mt-0.5 truncate text-xs text-faint">📝 {o.block.note}</p>}
                </div>
              </li>
            );
          })}
          {logs.map((x) => {
            const u = data.units.find((y) => y.id === x.unitId);
            return (
              <li key={x.key}>
                <button
                  type="button"
                  onClick={() => setLogging({ key: x.key, date: x.date })}
                  className="flex w-full items-center gap-3 rounded-lg border border-dashed border-line-strong p-3 text-left hover:bg-surface-2"
                >
                  <NotebookPen size={16} className="shrink-0 text-muted" />
                  <div className="w-1 self-stretch rounded-full" style={{ background: u?.color ?? "var(--faint)" }} />
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-medium text-muted">Logged · {fmtMins(x.mins)}</span>
                    <p className="mt-0.5 truncate text-sm font-medium">
                      {u ? (
                        <>
                          <span className="font-mono text-xs text-muted">{u.code}</span> {u.name}
                        </>
                      ) : (
                        "Study"
                      )}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {logging && <LogModal data={data} target={logging} onClose={() => setLogging(null)} />}
    </Card>
  );
}
