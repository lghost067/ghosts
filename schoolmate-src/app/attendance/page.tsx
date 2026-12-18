"use client";

import { format, parseISO } from "date-fns";
import { CalendarPlus, History, Info, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { UnitAttendanceCard } from "@/components/attendance";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, EmptyState, Input, Modal, SectionTitle, Segmented, Select } from "@/components/ui";
import { logSkip, removeAbsence } from "@/lib/actions";
import { allStats, byRisk, LEVEL_STYLES } from "@/lib/attendance";
import { useNow } from "@/lib/hooks";
import { useData } from "@/lib/store";
import { cn, toISODate } from "@/lib/utils";

export default function AttendancePage() {
  const data = useData()!;
  const now = useNow();
  const [sort, setSort] = useState<"risk" | "code">("risk");
  const [pastOpen, setPastOpen] = useState(false);
  const stats = allStats(data, now);
  const sorted = sort === "risk" ? byRisk(stats) : [...stats].sort((a, b) => a.unit.code.localeCompare(b.unit.code));
  const t = data.settings.threshold;

  const totalSkips = stats.reduce((n, s) => n + s.skips, 0);
  const totalAllowed = stats.reduce((n, s) => n + s.maxSkips, 0);
  const danger = stats.filter((s) => s.remaining <= 0).length;
  const held = stats.reduce((n, s) => n + s.held, 0);
  const attended = stats.reduce((n, s) => n + Math.max(0, s.held - Math.min(s.skips, s.held)), 0);

  if (!data.units.length) {
    return (
      <>
        <PageHeader title="Attendance & Skips" />
        <Card>
          <EmptyState
            icon={<ShieldCheck size={18} />}
            title="No units yet"
            body="Add your units and how many classes they have per week to see your skip budget."
            action={
              <Link href="/setup">
                <Button variant="primary">Add units</Button>
              </Link>
            }
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Attendance & Skips"
        subtitle={`The ${t}% rule: you can miss at most ${100 - t}% of each unit's classes.`}
        actions={
          <Button variant="outline" onClick={() => setPastOpen(true)}>
            <CalendarPlus size={15} /> Log a past skip
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Summary label="Overall attendance" value={`${held ? Math.round((attended / held) * 100) : 100}%`} />
        <Summary label="Skips used" value={`${totalSkips} / ${totalAllowed}`} />
        <Summary label="Skips left in total" value={Math.max(0, totalAllowed - totalSkips)} />
        <Summary label="Units in danger zone" value={danger} tone={danger ? "text-bad" : "text-ok"} />
      </div>

      <SectionTitle
        className="mb-3"
        action={
          <Segmented
            value={sort}
            onChange={setSort}
            options={[
              { value: "risk", label: "Most at risk" },
              { value: "code", label: "Unit code" },
            ]}
          />
        }
      >
        Units
      </SectionTitle>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((s) => (
          <UnitAttendanceCard key={s.unit.id} s={s} threshold={t} />
        ))}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-5">
        <Card className="p-4 lg:col-span-3">
          <SectionTitle icon={<History size={14} />}>Skip log</SectionTitle>
          <SkipLog />
        </Card>
        <Card className="p-4 lg:col-span-2">
          <SectionTitle icon={<Info size={14} />}>How it’s calculated</SectionTitle>
          <div className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-muted">
            <p>
              <span className="font-medium text-fg">Total classes</span> ={" "}
              {data.settings.countMode === "weeks"
                ? "classes per week × teaching weeks"
                : "every timetabled class between the semester start and end dates"}
              , minus cancelled classes, classes whose slot a CAT or exam of the unit takes, classes lost to breaks that don’t extend the semester, and weeks a class doesn’t run in (e.g. labs in weeks 3, 5, 7 only), plus any extra classes.
            </p>
            <p>
              <span className="font-medium text-fg">Max skips</span> = <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-xs">floor(total × {((100 - t) / 100).toFixed(2)})</code>{" "}
              — the most you can miss and still finish at ≥ {t}%.
            </p>
            <div className="overflow-hidden rounded-lg border border-line">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-surface-2 text-faint">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Unit</th>
                    <th className="px-2.5 py-1.5 font-medium">/wk</th>
                    <th className="px-2.5 py-1.5 font-medium">Total</th>
                    <th className="px-2.5 py-1.5 font-medium">Max</th>
                    <th className="px-2.5 py-1.5 font-medium">Left</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.unit.id} className="border-t border-line">
                      <td className="px-2.5 py-1.5 font-mono text-fg">{s.unit.code}</td>
                      <td className="px-2.5 py-1.5">{s.perWeek}</td>
                      <td className="px-2.5 py-1.5">{s.total}</td>
                      <td className="px-2.5 py-1.5">{s.maxSkips}</td>
                      <td className={cn("px-2.5 py-1.5 font-medium", LEVEL_STYLES[s.level].text)}>{s.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-faint">Change the threshold or counting method in Settings.</p>
          </div>
        </Card>
      </div>

      <PastSkipModal open={pastOpen} onClose={() => setPastOpen(false)} />
    </>
  );
}

function Summary({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <Card className="p-3.5">
      <p className="text-xs text-faint">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums tracking-tight", tone)}>{value}</p>
    </Card>
  );
}

function SkipLog() {
  const data = useData()!;
  const list = [...data.absences].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  if (!list.length) return <EmptyState icon={<ShieldCheck size={18} />} title="Perfect attendance so far" body="Logged skips will show up here." />;
  return (
    <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto scrollbar-thin">
      {list.map((a) => {
        const unit = data.units.find((u) => u.id === a.unitId);
        const slot = data.timetable.find((s) => s.id === a.slotId);
        return (
          <li key={a.id} className="flex items-center gap-3 py-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: unit?.color ?? "#777" }} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">
                <span className="font-mono text-xs text-faint">{unit?.code}</span> {unit?.name ?? "Deleted unit"}
              </p>
              <p className="text-xs text-faint">
                {format(parseISO(a.date), "EEE d MMM yyyy")}
                {slot && ` · ${slot.kind}`}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={() => removeAbsence(a.id)} aria-label="Remove skip">
              <Trash2 size={14} />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function PastSkipModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()!;
  const [unitId, setUnitId] = useState(data.units[0]?.id ?? "");
  const [date, setDate] = useState(() => toISODate(new Date()));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log a past skip"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!unitId || !date}
            onClick={() => {
              logSkip(unitId, date);
              onClose();
            }}
          >
            Log skip
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Unit</span>
          <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            {data.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} · {u.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Date missed</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}
