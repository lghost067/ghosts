"use client";

import { LineChart } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { classOf, formatScore } from "@/lib/grades";
import { progressDomain, progressInsights, progressSeries, type ProgressPoint } from "@/lib/gradeProgress";
import { useData } from "@/lib/store";
import type { GradingSystem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card, SectionTitle, Segmented } from "./ui";

/** "Second Class Honours (Upper Division)" → "Second Upper", for labels on the chart. */
export function shortClass(label: string): string {
  if (/first/i.test(label)) return "First Class";
  if (/upper/i.test(label)) return "Second Upper";
  if (/lower/i.test(label)) return "Second Lower";
  if (/^pass/i.test(label)) return "Pass";
  return label.length > 16 ? label.slice(0, 15) + "…" : label;
}

/** The chart's own width, so text stays its real size (no stretched SVG). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setW(Math.round(entries[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function ProgressCard({ s }: { s: GradingSystem }) {
  const data = useData()!;
  const points = progressSeries(data.grades, s, data.semester, data.units);
  const [view, setView] = useState<"graph" | "table">("graph");
  const what = s.basis === "mark" ? "mean" : "GPA";

  if (points.length < 2) {
    return (
      <Card className="flex items-center gap-3 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
          <LineChart size={18} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium">Your progress graph</p>
          <p className="text-xs text-muted">
            It shows up once 2 semesters have marks. {points.length ? "Add a past semester below to see how you’re trending." : "Add some marks to get started."}
          </p>
        </div>
      </Card>
    );
  }

  const last = points[points.length - 1];
  const goals = points.filter((p) => p.hit !== null);
  const hits = goals.filter((p) => p.hit).length;

  return (
    <Card className="p-4">
      <SectionTitle
        icon={<LineChart size={14} />}
        action={
          <Segmented<"graph" | "table">
            value={view}
            onChange={setView}
            options={[
              { value: "graph", label: "Graph" },
              { value: "table", label: "Table" },
            ]}
          />
        }
      >
        Progress
      </SectionTitle>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <LegendItem color="var(--series-1)" label={`Each semester’s ${what}`} value={`${formatScore(last.value, s)}${last.partial ? " so far" : ""}`} />
        <LegendItem color="var(--series-2)" label={`Overall ${what}`} value={formatScore(last.overall, s)} />
        {points.some((p) => p.goal !== null) && (
          <span className="flex items-center gap-1.5">
            <svg width="14" height="6" aria-hidden>
              <line x1="2" y1="3" x2="12" y2="3" stroke="var(--fg)" strokeOpacity="0.55" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            Target
          </span>
        )}
      </div>

      {view === "graph" ? <Chart points={points} s={s} /> : <ProgressTable points={points} s={s} />}

      <InsightsRow s={s} points={points} />

      {goals.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          🎯 Targets hit: <span className="font-medium text-fg">{hits}</span> of {goals.length} semester{goals.length === 1 ? "" : "s"}
          {hits === goals.length ? " 🔥" : ""}
        </p>
      )}
    </Card>
  );
}

/** Which way it's going, best and lowest unit, and how many of each grade. */
function InsightsRow({ s, points }: { s: GradingSystem; points: ProgressPoint[] }) {
  const data = useData()!;
  const ins = progressInsights(data.grades, s, points);
  const show = (v: number) => (s.basis === "mark" ? String(Math.round(v * 10) / 10) : formatScore(v, s));
  const trend =
    ins.trend === "up"
      ? "📈 Up every semester"
      : ins.trend === "down"
        ? "📉 Down every semester"
        : ins.lastChange !== null
          ? `${ins.lastChange >= 0 ? "▲" : "▼"} ${formatScore(Math.abs(ins.lastChange), s)} on the semester before`
          : null;
  return (
    <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs text-muted">
      {trend && <p className="font-medium text-fg">{trend}</p>}
      {ins.best && ins.worst && ins.best.code !== ins.worst.code && (
        <p>
          Best: <span className="font-medium text-fg">{ins.best.code || ins.best.name}</span> ({show(ins.best.score)}) · Lowest:{" "}
          <span className="font-medium text-fg">{ins.worst.code || ins.worst.name}</span> ({show(ins.worst.score)})
        </p>
      )}
      <p className="flex flex-wrap gap-1.5">
        {Object.entries(ins.gradeCounts).map(([grade, n]) => (
          <span key={grade} className={cn("rounded-md border border-line px-1.5 py-0.5 tabular-nums", n ? "text-fg" : "text-faint")}>
            <span className="font-semibold">{grade}</span> {n}
          </span>
        ))}
      </p>
    </div>
  );
}

function LegendItem({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="14" height="6" aria-hidden>
        <line x1="0" y1="3" x2="14" y2="3" stroke={color} strokeWidth="2" strokeLinecap="round" />
      </svg>
      {label} <span className="font-medium text-fg tabular-nums">{value}</span>
    </span>
  );
}

const H = 210;
const M = { top: 10, right: 10, bottom: 26, left: 34 };

function Chart({ points, s }: { points: ProgressPoint[]; s: GradingSystem }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const { lo, hi, step } = progressDomain(points, s);
  const n = points.length;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = H - M.top - M.bottom;
  const band = plotW / n;
  const x = (i: number) => M.left + band * (i + 0.5);
  const y = (v: number) => M.top + plotH * (1 - (v - lo) / (hi - lo || 1));
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  const refs = s.classes.filter((c) => c.min > lo + 1e-9 && c.min < hi - 1e-9);
  const refText = (c: { label: string; min: number }) => `${shortClass(c.label)} ${s.basis === "mark" ? c.min : formatScore(c.min, s)}`;
  // A cut-off's name sits at the right end, unless a point is in the way: then at the left end.
  const refSide = (c: { label: string; min: number }): "end" | "start" => {
    const w = refText(c).length * 5.8 + 6;
    const top = y(c.min) - 16;
    const bottom = y(c.min) + 4;
    const hits = (x0: number, x1: number) =>
      points.some((q, i) => [q.value, q.overall].some((v) => x(i) + 7 > x0 && x(i) - 7 < x1 && y(v) + 7 > top && y(v) - 7 < bottom));
    if (!hits(width - M.right - w, width - M.right)) return "end";
    return hits(M.left, M.left + w) ? "end" : "start";
  };
  const every = band < 38 ? Math.ceil(38 / band) : 1;
  const fmtTick = (v: number) => (s.basis === "mark" ? String(v) : v.toFixed(1));
  const path = (key: "value" | "overall") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");

  const pick = (e: PointerEvent<SVGElement>) => {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - M.left) / band);
    setActive(Math.min(n - 1, Math.max(0, i)));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setActive((a) => Math.min(n - 1, Math.max(0, (a ?? (e.key === "ArrowLeft" ? n : -1)) + (e.key === "ArrowLeft" ? -1 : 1))));
  };
  const p = active !== null ? points[active] : null;
  const what = s.basis === "mark" ? "mean" : "GPA";
  const summary = points.map((q) => `${q.name}: ${formatScore(q.value, s)}${q.partial ? " so far" : ""}, overall ${formatScore(q.overall, s)}`).join("; ");

  return (
    <div ref={ref} className="relative mt-3 select-none">
      {width > 0 && (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Your ${what} by semester. ${summary}. Use the left and right arrow keys to read each semester.`}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          onPointerDown={pick}
          onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && pick(e)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
          className="touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {/* grid + y axis */}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
              <text x={M.left - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="10" fill="var(--faint)" className="tabular-nums">
                {fmtTick(v)}
              </text>
            </g>
          ))}
          {/* class cut-offs: reference lines with their name and number */}
          {refs.map((c) => (
            <g key={c.label}>
              <line x1={M.left} x2={width - M.right} y1={y(c.min)} y2={y(c.min)} stroke="var(--faint)" strokeWidth="1.5" strokeDasharray="6 4" />
              <text
                x={refSide(c) === "end" ? width - M.right - 2 : M.left + 2}
                y={y(c.min) - 4}
                textAnchor={refSide(c)}
                fontSize="10"
                fill="var(--muted)"
                stroke="var(--surface)"
                strokeWidth="3"
                paintOrder="stroke"
              >
                {refText(c)}
              </text>
            </g>
          ))}
          {/* crosshair */}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} stroke="var(--line-strong)" strokeWidth="1" />}
          {/* each semester's target: a short dashed tick */}
          {points.map((q, i) =>
            q.goal !== null && q.goal >= lo && q.goal <= hi ? (
              // Solid, so it still shows when the target sits on a (dashed) class line.
              <line key={`g${q.termId}`} x1={x(i) - 9} x2={x(i) + 9} y1={y(q.goal)} y2={y(q.goal)} stroke="var(--fg)" strokeOpacity="0.55" strokeWidth="2.5" strokeLinecap="round" />
            ) : null
          )}
          {/* lines: overall under, semester on top */}
          <path d={path("overall")} fill="none" stroke="var(--series-2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <path d={path("value")} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((q, i) => (
            <g key={q.termId}>
              <circle cx={x(i)} cy={y(q.overall)} r={active === i ? 5 : 4} fill="var(--series-2)" stroke="var(--surface)" strokeWidth="2" />
              <circle
                cx={x(i)}
                cy={y(q.value)}
                r={active === i ? 5.5 : 4.5}
                fill={q.partial ? "var(--surface)" : "var(--series-1)"}
                stroke={q.partial ? "var(--series-1)" : "var(--surface)"}
                strokeWidth="2"
              />
            </g>
          ))}
          {/* x axis */}
          {points.map((q, i) =>
            i % every === 0 || i === n - 1 ? (
              <text key={`x${q.termId}`} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={active === i ? "var(--fg)" : "var(--faint)"}>
                {q.short}
              </text>
            ) : null
          )}
        </svg>
      )}
      {p && active !== null && <Tooltip p={p} prev={active > 0 ? points[active - 1] : null} s={s} left={x(active)} width={width} />}
    </div>
  );
}

function Tooltip({ p, prev, s, left, width }: { p: ProgressPoint; prev: ProgressPoint | null; s: GradingSystem; left: number; width: number }) {
  const change = prev && !p.partial ? p.value - prev.value : null;
  const cls = classOf(p.value, s);
  const w = 180;
  const l = Math.min(width - w, Math.max(0, left - w / 2));
  const what = s.basis === "mark" ? "Mean" : "GPA";
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-lg shadow-black/30"
      style={{ left: l, width: w }}
    >
      <p className="mb-1 truncate font-medium text-fg">{p.name}</p>
      <Row color="var(--series-1)" label={`${what}${p.partial ? " so far" : ""}`} value={formatScore(p.value, s)} />
      <Row color="var(--series-2)" label="Overall" value={formatScore(p.overall, s)} />
      {change !== null && (
        <p className="mt-1 text-muted">
          {change >= 0 ? "▲" : "▼"} {formatScore(Math.abs(change), s)} on {prev!.short}
        </p>
      )}
      {cls && <p className="text-muted">{shortClass(cls.label)} that semester</p>}
      {p.goal !== null && (
        <p className="mt-1 flex items-center justify-between gap-2 text-muted">
          <span>Target {s.basis === "mark" ? p.goal : formatScore(p.goal, s)}</span>
          <span className={cn("font-medium", p.hit === true ? "text-ok" : p.hit === false ? "text-warn" : "text-muted")}>
            {p.hit === true ? "hit ✓" : p.hit === false ? `missed by ${formatScore(p.goal - p.value, s)}` : "in progress"}
          </span>
        </p>
      )}
    </div>
  );
}

function Row({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <p className="flex items-center justify-between gap-2 text-muted">
      <span className="flex items-center gap-1.5">
        <svg width="12" height="6" aria-hidden>
          <line x1="0" y1="3" x2="12" y2="3" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
        {label}
      </span>
      <span className="font-medium text-fg tabular-nums">{value}</span>
    </p>
  );
}

function ProgressTable({ points, s }: { points: ProgressPoint[]; s: GradingSystem }) {
  const what = s.basis === "mark" ? "Mean" : "GPA";
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th className="py-1.5 pr-2 font-medium">Semester</th>
            <th className="py-1.5 pr-2 text-right font-medium">{what}</th>
            <th className="py-1.5 pr-2 text-right font-medium">Overall</th>
            <th className="py-1.5 text-right font-medium">Target</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {points.map((p) => (
            <tr key={p.termId} className="border-b border-line last:border-0">
              <td className="py-1.5 pr-2">{p.name}</td>
              <td className="py-1.5 pr-2 text-right">
                {formatScore(p.value, s)}
                {p.partial && <span className="text-faint"> so far</span>}
              </td>
              <td className="py-1.5 pr-2 text-right">{formatScore(p.overall, s)}</td>
              <td className={cn("py-1.5 text-right", p.hit === true ? "text-ok" : p.hit === false ? "text-warn" : "text-muted")}>
                {p.goal === null ? "—" : `${s.basis === "mark" ? p.goal : formatScore(p.goal, s)} ${p.hit === true ? "✓" : p.hit === false ? `✗ (−${formatScore(p.goal - p.value, s)})` : "…"}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
