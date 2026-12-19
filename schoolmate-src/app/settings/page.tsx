"use client";

import { format } from "date-fns";
import { Download, FlaskConical, Moon, RotateCcw, Sun, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import Link from "next/link";
import { Avatar, SyncIcon, syncLabel } from "@/components/account";
import { PageHeader } from "@/components/PageHeader";
import { OwnerAccessCard } from "@/components/gate";
import { ProfileLink } from "@/components/profile";
import { useAccount } from "@/lib/account";
import { useNow } from "@/lib/hooks";
import { Button, Card, Input, SectionTitle, Segmented } from "@/components/ui";
import { maxSkipsFor } from "@/lib/attendance";
import { clearAll, normalize, resetToSample, setData, update, useData } from "@/lib/store";
import type { CountMode, Settings, ThemeMode } from "@/lib/types";

export default function SettingsPage() {
  const data = useData()!;
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const s = data.settings;
  const setSetting = <K extends keyof Settings>(k: K, v: Settings[K]) => update((d) => ({ settings: { ...d.settings, [k]: v } }));

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `schoolmate-backup-${format(new Date(), "yyyy-MM-dd")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({ ok: true, text: "Backup downloaded." });
  };

  const importJson = async (file: File) => {
    try {
      const parsed = normalize(JSON.parse(await file.text()));
      if (!confirm(`Replace everything on this device with "${file.name}"? (${parsed.units.length} units, ${parsed.events.length} deadlines)`)) return;
      setData(parsed);
      setMsg({ ok: true, text: `Restored ${parsed.units.length} units, ${parsed.timetable.length} classes and ${parsed.events.length} deadlines.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? `Import failed: ${e.message}` : "Import failed." });
    }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Your data lives in this browser and syncs to your account." />
      <ProfileLink variant="card" />
      <AccountCard />
      <OwnerAccessCard />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-5 p-5">
          <SectionTitle>Attendance rules</SectionTitle>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[13px] font-medium text-muted">Minimum attendance</span>
              <span className="text-xs text-faint">e.g. 28 classes → {maxSkipsFor(28, s.threshold)} skips allowed</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={50}
                max={100}
                step={5}
                value={s.threshold}
                onChange={(e) => setSetting("threshold", Number(e.target.value))}
                className="flex-1 accent-[var(--accent)]"
              />
              <Input
                type="number"
                min={1}
                max={100}
                value={s.threshold}
                onChange={(e) => setSetting("threshold", Math.min(100, Math.max(1, Number(e.target.value) || 80)))}
                className="w-20 text-center"
              />
              <span className="text-sm text-muted">%</span>
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-[13px] font-medium text-muted">Count total classes by</span>
            <Segmented<CountMode>
              value={s.countMode}
              onChange={(v) => setSetting("countMode", v)}
              options={[
                { value: "weeks", label: "Classes/week × weeks" },
                { value: "calendar", label: "Exact calendar dates" },
              ]}
            />
            <p className="mt-2 text-xs leading-relaxed text-faint">
              {s.countMode === "weeks"
                ? "Simple and predictable: each unit's classes per week × the semester's teaching weeks."
                : "Counts every timetabled class between your semester's start and end dates (falls back to classes/week for units with no timetable)."}
            </p>
          </div>
        </Card>

        <Card className="space-y-5 p-5">
          <SectionTitle>Appearance</SectionTitle>
          <Segmented<ThemeMode>
            value={s.theme}
            onChange={(v) => setSetting("theme", v)}
            options={[
              { value: "dark", label: <><Moon size={14} /> Dark</> },
              { value: "light", label: <><Sun size={14} /> Light</> },
            ]}
          />
        </Card>

        <Card className="space-y-4 p-5">
          <SectionTitle>Backup</SectionTitle>
          <p className="text-[13px] text-muted">Your data lives only in this browser. Export a backup now and then, or to move to another device.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={exportJson}>
              <Download size={15} /> Export JSON
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> Import JSON
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importJson(f);
                e.target.value = "";
              }}
            />
          </div>
          {msg && <p className={msg.ok ? "text-[13px] text-ok" : "text-[13px] text-bad"}>{msg.text}</p>}
        </Card>

        <Card className="space-y-4 p-5">
          <SectionTitle>Data</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {data.isSample && (
              <Button
                variant="outline"
                onClick={() => {
                  if (confirm("Clear the sample data and start with a blank semester?")) clearAll();
                }}
              >
                <FlaskConical size={15} /> Clear sample data
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={() => {
                if (confirm("Load the sample semester? This replaces everything on this device.")) resetToSample();
              }}
            >
              <RotateCcw size={15} /> Load sample data
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Delete ALL your units, timetable, skips and deadlines? Export a backup first if unsure.")) clearAll();
              }}
            >
              <Trash2 size={15} /> Erase everything
            </Button>
          </div>
          <p className="text-xs text-faint">
            {data.units.length} units · {data.timetable.length} classes · {data.absences.length} skips · {data.events.length} deadlines
          </p>
        </Card>
      </div>
    </>
  );
}

function AccountCard() {
  const a = useAccount();
  const now = useNow(15_000);
  if (!a.configured) return null;
  return (
    <Link href="/account" className="mb-5 flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition hover:border-line-strong">
      {a.user ? (
        <Avatar user={a.user} size={36} />
      ) : (
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/12 text-accent">
          <SyncIcon a={a} size={16} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{a.user ? a.user.name || a.user.email : "Sign in to back up your data"}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted">
          {a.user ? (
            <>
              <SyncIcon a={a} size={12} /> {syncLabel(a, now)}
            </>
          ) : (
            "Right now everything lives only in this browser"
          )}
        </span>
      </span>
      <span className="text-sm text-muted">→</span>
    </Link>
  );
}
