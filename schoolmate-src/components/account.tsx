"use client";

import { formatDistanceStrict, formatDistanceToNowStrict } from "date-fns";
import { Cloud, CloudOff, CloudUpload, HardDrive, Laptop, Loader2, ShieldCheck, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { initAccount, resolveConflict, signOutAccount, useAccount, type AccountState, type DataSummary } from "@/lib/account";
import { useNow } from "@/lib/hooks";
import { cn, plural } from "@/lib/utils";
import { Button, Modal } from "./ui";

/** Starts Firebase auth (if configured) and shows the "which data do you keep?" prompt when needed. */
export function AccountBoot() {
  useEffect(() => {
    initAccount();
  }, []);
  return <ConflictModal />;
}

export function Avatar({ user, size = 28 }: { user: NonNullable<AccountState["user"]>; size?: number }) {
  const initial = (user.name || user.email || "?").trim()[0]?.toUpperCase();
  if (user.photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.photo} alt="" width={size} height={size} referrerPolicy="no-referrer" className="shrink-0 rounded-full" style={{ width: size, height: size }} />;
  }
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-accent/20 font-semibold text-accent" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {initial}
    </span>
  );
}

export function syncLabel(a: AccountState, now: Date) {
  switch (a.status) {
    case "connecting":
      return "Connecting…";
    case "syncing":
      return "Saving…";
    case "offline":
      return "Offline — will sync";
    case "error":
      return "Sync problem";
    case "synced":
      if (!a.lastSyncedAt) return "Synced";
      return now.getTime() - a.lastSyncedAt < 60_000 ? "Synced just now" : `Synced ${formatDistanceStrict(a.lastSyncedAt, now)} ago`;
    default:
      return "Local only";
  }
}

export function SyncIcon({ a, size = 14 }: { a: AccountState; size?: number }) {
  if (a.status === "connecting" || a.status === "syncing") return <Loader2 size={size} className="animate-spin text-muted" />;
  if (a.status === "offline") return <CloudOff size={size} className="text-warn" />;
  if (a.status === "error") return <TriangleAlert size={size} className="text-bad" />;
  if (a.status === "synced") return <Cloud size={size} className="text-ok" />;
  return <HardDrive size={size} className="text-faint" />;
}

/** Sidebar footer: who you are and whether your data is backed up. */
export function AccountChip() {
  const a = useAccount();
  const now = useNow(15_000);
  if (!a.configured) {
    return <p className="px-2 text-[11px] leading-relaxed text-faint">Saved on this device only. Back up from Settings.</p>;
  }
  return (
    <Link href="/account" className="flex items-center gap-2.5 rounded-lg px-2 py-2 transition hover:bg-surface-2">
      {a.user ? (
        <Avatar user={a.user} />
      ) : (
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-muted">
          <CloudUpload size={14} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{a.user ? a.user.name || a.user.email : a.ready ? "Sign in to back up" : "Loading…"}</span>
        <span className="flex items-center gap-1 text-[11px] text-faint">
          <SyncIcon a={a} size={11} />
          {a.user ? syncLabel(a, now) : "Only on this device"}
        </span>
      </span>
    </Link>
  );
}

/** Nudge on the Today page while your data only lives in this browser. */
export function BackupBanner() {
  const a = useAccount();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem("schoolmate:hide-backup") === "1");
  if (!a.configured || !a.ready || a.user || hidden) return null;
  return (
    <div className="mb-5 flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent">
        <ShieldCheck size={18} />
      </span>
      <p className="min-w-0 flex-1 text-[13px] text-muted">
        <span className="font-medium text-fg">Your data only lives in this browser.</span> Sign in to back it up and use it on your phone and laptop.
      </p>
      <Link href="/account">
        <Button variant="primary" size="sm">
          Sign in
        </Button>
      </Link>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Hide for now"
        onClick={() => {
          sessionStorage.setItem("schoolmate:hide-backup", "1");
          setHidden(true);
        }}
      >
        <X size={14} />
      </Button>
    </div>
  );
}

function SummaryCard({ title, icon, s, onPick, primary }: { title: string; icon: React.ReactNode; s: DataSummary; onPick: () => void; primary?: boolean }) {
  return (
    <div className="flex flex-col rounded-xl border border-line bg-surface-2 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        {icon} {title}
      </p>
      <p className="mt-1 text-xs text-faint">{s.at ? `Saved ${formatDistanceToNowStrict(s.at, { addSuffix: true })}` : "On this device now"}</p>
      <ul className="mt-3 flex-1 space-y-1 text-[13px] text-muted">
        <li>{s.semester ?? "No semester"}</li>
        <li>
          {plural(s.units, "unit")} · {plural(s.classes, "class", "classes")}/wk
        </li>
        <li>
          {plural(s.skips, "skip")} · {plural(s.events, "deadline")}
        </li>
      </ul>
      <Button variant={primary ? "primary" : "outline"} className="mt-4 w-full" onClick={onPick}>
        Keep this one
      </Button>
    </div>
  );
}

function ConflictModal() {
  const a = useAccount();
  if (!a.conflict) return null;
  return (
    <Modal open onClose={() => {}} title="Which data should we keep?" wide hideClose>
      <p className="mb-4 text-[13px] text-muted">
        This device and your account both have different data. Pick the one to keep. It will replace the other everywhere, so if unsure, export a backup from Settings first.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SummaryCard title="Cloud (your account)" icon={<Cloud size={16} className="text-accent" />} s={a.conflict.cloud} onPick={() => resolveConflict("cloud")} primary />
        <SummaryCard title="This device" icon={<Laptop size={16} className="text-muted" />} s={a.conflict.local} onPick={() => resolveConflict("local")} />
      </div>
      <button type="button" className="mt-4 text-xs text-faint underline-offset-2 hover:text-muted hover:underline" onClick={() => signOutAccount({ wipe: false })}>
        Not now: sign out and keep this device as it is
      </button>
    </Modal>
  );
}

export function SyncPill({ className }: { className?: string }) {
  const a = useAccount();
  const now = useNow(15_000);
  if (!a.configured || !a.user) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-muted", className)}>
      <SyncIcon a={a} size={12} />
      {syncLabel(a, now)}
    </span>
  );
}
