"use client";

import { format } from "date-fns";
import { CloudOff, Loader2, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Avatar, SyncIcon, syncLabel } from "@/components/account";
import { SignInForm } from "@/components/signin";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, Modal, SectionTitle } from "@/components/ui";
import {
  deleteAccount,
  friendlyError,
  signOutAccount,
  syncNow,
  useAccount,
} from "@/lib/account";
import { useNow } from "@/lib/hooks";

export default function AccountPage() {
  const a = useAccount();
  return (
    <>
      <PageHeader title="Account" subtitle="Back up your semester and use it on every device." />
      <div className="mx-auto max-w-xl">
        {!a.configured ? (
          <NotConfigured />
        ) : !a.ready ? (
          <Card className="flex items-center justify-center gap-2 p-10 text-sm text-muted">
            <Loader2 size={16} className="animate-spin" /> Checking your sign-in…
          </Card>
        ) : a.user ? (
          <SignedIn />
        ) : (
          <SignInForm />
        )}
      </div>
    </>
  );
}

function NotConfigured() {
  return (
    <Card className="p-6">
      <div className="flex items-start gap-3">
        <CloudOff size={20} className="mt-0.5 shrink-0 text-muted" />
        <div className="space-y-2 text-[13px] text-muted">
          <p className="text-sm font-medium text-fg">Cloud accounts aren’t connected on this site yet</p>
          <p>Everything is saved in this browser for now. Use Settings → Export JSON to keep a backup.</p>
          <p className="text-xs text-faint">Site owner: add your Firebase web config to schoolmate-src/.env.production and redeploy (see the README).</p>
        </div>
      </div>
    </Card>
  );
}

function SignedIn() {
  const a = useAccount();
  const now = useNow(15_000);
  const user = a.user!;
  const [busy, setBusy] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [error, setError] = useState("");

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <Avatar user={user} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{user.name || "Student"}</p>
            <p className="truncate text-[13px] text-muted">{user.email}</p>
            <p className="text-xs text-faint">{user.provider === "google" ? "Signed in with Google" : "Signed in with email"}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3.5 py-3">
          <span className="flex items-center gap-2 text-[13px]">
            <SyncIcon a={a} />
            {syncLabel(a, now)}
            {a.lastSyncedAt && a.status === "synced" && <span className="text-faint">· {format(a.lastSyncedAt, "HH:mm")}</span>}
          </span>
          <Button size="sm" variant="ghost" onClick={() => syncNow()} disabled={a.status === "syncing" || a.status === "connecting"}>
            <RefreshCw size={14} /> Sync now
          </Button>
        </div>
        {a.error && a.status === "error" && <p className="mt-3 text-[13px] text-bad">{a.error}</p>}
        <p className="mt-4 text-xs leading-relaxed text-faint">
          Changes save to your account automatically and show up on your other devices within seconds. It still works offline and catches up when you’re back online.
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <SectionTitle>Session</SectionTitle>
        <Button variant="outline" onClick={() => setSignOutOpen(true)}>
          <LogOut size={15} /> Sign out
        </Button>
      </Card>

      <Card className="space-y-3 border-bad/20 p-5">
        <SectionTitle>Danger zone</SectionTitle>
        <p className="text-[13px] text-muted">Deletes your account and its cloud copy for good. Export a backup first if you might want it later.</p>
        <Button variant="danger" onClick={() => setDeleteOpen(true)}>
          <Trash2 size={15} /> Delete account
        </Button>
      </Card>

      <Modal
        open={signOutOpen}
        onClose={() => setSignOutOpen(false)}
        title="Sign out"
        footer={
          <Button variant="ghost" onClick={() => setSignOutOpen(false)}>
            Cancel
          </Button>
        }
      >
        <div className="grid gap-2.5">
          <button
            type="button"
            disabled={busy}
            className="rounded-xl border border-line p-4 text-left transition hover:bg-surface-2"
            onClick={async () => {
              setBusy(true);
              await signOutAccount({ wipe: true });
              setBusy(false);
              setSignOutOpen(false);
            }}
          >
            <p className="text-sm font-medium">Sign out and remove my data from this device</p>
            <p className="mt-0.5 text-xs text-muted">Best for shared or lab computers. Your data stays safe in your account.</p>
          </button>
          <button
            type="button"
            disabled={busy}
            className="rounded-xl border border-line p-4 text-left transition hover:bg-surface-2"
            onClick={async () => {
              setBusy(true);
              await signOutAccount({ wipe: false });
              setBusy(false);
              setSignOutOpen(false);
            }}
          >
            <p className="text-sm font-medium">Sign out, keep a copy here</p>
            <p className="mt-0.5 text-xs text-muted">Your own phone or laptop. Changes made while signed out won’t sync until you sign back in.</p>
          </button>
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete account?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await deleteAccount();
                  setDeleteOpen(false);
                } catch (e) {
                  setError(friendlyError(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 size={15} className="animate-spin" />} Delete forever
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">
          This removes <span className="font-medium text-fg">{user.email}</span> and the cloud copy of your semester. The copy in this browser stays until you clear it.
        </p>
        {error && <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">{error}</p>}
      </Modal>
    </div>
  );
}
