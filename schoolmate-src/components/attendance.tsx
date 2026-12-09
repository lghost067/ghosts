"use client";

import { AlertTriangle, Minus, Undo2 } from "lucide-react";
import { LEVEL_STYLES, type UnitStats } from "@/lib/attendance";
import { logSkip, undoSkip } from "@/lib/actions";
import { cn, tint } from "@/lib/utils";
import { Badge, Button, Card, Dot } from "./ui";

export function SkipBadge({ s, className }: { s: UnitStats; className?: string }) {
  const st = LEVEL_STYLES[s.level];
  return (
    <Badge className={cn(st.bg, st.text, "ring-1 ring-inset", st.ring, className)}>
      {(s.level === "danger" || s.level === "over") && <AlertTriangle size={11} />}
      {s.label}
    </Badge>
  );
}

/** Pip row: one pip per allowed skip, filled as you use them. */
export function SkipPips({ s }: { s: UnitStats }) {
  const st = LEVEL_STYLES[s.level];
  const n = Math.max(s.maxSkips, s.skips);
  if (n === 0) return <p className="text-xs text-faint">No skips allowed for this unit</p>;
  return (
    <div className="flex flex-wrap gap-1" aria-label={`${s.skips} of ${s.maxSkips} skips used`}>
      {Array.from({ length: n }).map((_, i) => (
        <span
          key={i}
          className={cn("h-1.5 w-5 rounded-full", i < s.skips ? (i >= s.maxSkips ? "bg-bad" : st.bar) : "bg-surface-3")}
        />
      ))}
    </div>
  );
}

export function BudgetBar({ s }: { s: UnitStats }) {
  const st = LEVEL_STYLES[s.level];
  const pct = s.maxSkips > 0 ? Math.min(100, (s.skips / s.maxSkips) * 100) : s.skips > 0 ? 100 : 100;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <div className={cn("h-full rounded-full transition-all duration-500", st.bar)} style={{ width: `${Math.max(pct, s.skips ? 4 : 0)}%` }} />
    </div>
  );
}

export function UnitAttendanceCard({ s, compact = false, threshold = 80 }: { s: UnitStats; compact?: boolean; threshold?: number }) {
  const { unit } = s;
  const st = LEVEL_STYLES[s.level];
  return (
    <Card className={cn("relative overflow-hidden p-4 transition", (s.level === "danger" || s.level === "over") && "border-bad/30")}>
      <div className="absolute inset-y-0 left-0 w-1" style={{ background: unit.color }} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-medium" style={{ background: tint(unit.color, 0.14), color: unit.color }}>
              {unit.code}
            </span>
          </div>
          <h3 className="mt-1.5 truncate text-[15px] font-semibold">{unit.name}</h3>
          {!compact && <p className="truncate text-xs text-muted">{unit.lecturer || "No lecturer set"}</p>}
        </div>
        <div className="text-right">
          <p className={cn("text-2xl font-semibold tabular-nums tracking-tight", s.currentPct < threshold ? "text-bad" : "text-fg")}>
            {Math.round(s.currentPct)}
            <span className="text-sm text-muted">%</span>
          </p>
          <p className="text-[11px] text-faint">attendance</p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <SkipBadge s={s} />
        <span className="text-[11px] text-faint tabular-nums">
          {s.skips}/{s.maxSkips} used
        </span>
      </div>
      <div className="mt-2">
        <SkipPips s={s} />
      </div>

      {!compact && (
        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
          <Stat label="Total" value={s.total} />
          <Stat label="Held" value={s.held} />
          <Stat label="Final if perfect" value={`${Math.round(s.projectedPct)}%`} className={s.projectedPct < threshold ? "text-bad" : undefined} />
        </dl>
      )}

      <div className="mt-3 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          className={cn("flex-1", s.level !== "safe" && st.text)}
          onClick={() => logSkip(unit.id)}
          title="Log a missed class for today"
        >
          <Minus size={14} /> Log a skip
        </Button>
        <Button variant="ghost" size="sm" onClick={() => undoSkip(unit.id)} disabled={s.skips === 0} title="Undo the last logged skip">
          <Undo2 size={14} /> Undo
        </Button>
      </div>
    </Card>
  );
}

function Stat({ label, value, className }: { label: string; value: number | string; className?: string }) {
  return (
    <div>
      <dd className={cn("text-sm font-semibold tabular-nums", className)}>{value}</dd>
      <dt className="text-[10.5px] text-faint">{label}</dt>
    </div>
  );
}

export function BudgetRow({ s }: { s: UnitStats }) {
  return (
    <div className="flex items-center gap-3">
      <Dot color={s.unit.color} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-medium">
            <span className="font-mono text-faint">{s.unit.code}</span> {s.unit.name}
          </span>
          <span className={cn("shrink-0 text-xs font-medium tabular-nums", LEVEL_STYLES[s.level].text)}>
            {s.remaining < 0 ? `over by ${-s.remaining}` : `${s.remaining} left`}
          </span>
        </div>
        <BudgetBar s={s} />
      </div>
    </div>
  );
}
