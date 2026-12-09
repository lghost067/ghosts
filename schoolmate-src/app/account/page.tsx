"use client";

import { format } from "date-fns";
import { CloudOff, KeyRound, Loader2, LogOut, Mail, RefreshCw, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { Avatar, SyncIcon, syncLabel } from "@/components/account";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, Field, Input, Modal, SectionTitle, Segmented } from "@/components/ui";
import {
  createAccount,
  deleteAccount,
  friendlyError,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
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

type Mode = "signin" | "signup" | "reset";

function SignInForm() {
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const run = async (kind: "google" | "email", fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError("");
    setInfo("");
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const submit = () =>
    run("email", async () => {
      if (mode === "signin") await signInWithEmail(email, password);
      else if (mode === "signup") await createAccount(name, email, password);
      else {
        await resetPassword(email);
        setInfo("Check your inbox for a reset link (and the spam folder 👀).");
      }
    });

  return (
    <Card className="p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent">
          <ShieldCheck size={20} />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold">{mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Sign in"}</h2>
          <p className="text-[13px] text-muted">Your data stays private to your account and syncs across your devices.</p>
        </div>
      </div>

      {mode !== "reset" && (
        <>
          <Button variant="outline" className="h-10 w-full" disabled={!!busy} onClick={() => run("google", signInWithGoogle)}>
            {busy === "google" ? <Loader2 size={16} className="animate-spin" /> : <GoogleMark />}
            Continue with Google
          </Button>
          <div className="my-5 flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
          </div>
          <Segmented
            className="mb-4 w-full [&>button]:flex-1 [&>button]:justify-center"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError("");
            }}
            options={[
              { value: "signin", label: "Sign in" },
              { value: "signup", label: "Create account" },
            ]}
          />
        </>
      )}

      <form
        className="grid gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {mode === "signup" && (
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" autoComplete="name" />
          </Field>
        )}
        <Field label="Email">
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@students.example.ac.ke" autoComplete="email" />
        </Field>
        {mode !== "reset" && (
          <Field
            label="Password"
            hint={
              mode === "signin" ? (
                <button type="button" className="text-accent hover:underline" onClick={() => setMode("reset")}>
                  Forgot it?
                </button>
              ) : (
                "6+ characters"
              )
            }
          >
            <Input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
            />
          </Field>
        )}
        {error && <p className="rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">{error}</p>}
        {info && <p className="rounded-lg bg-ok/10 px-3 py-2 text-[13px] text-ok">{info}</p>}
        <Button type="submit" variant="primary" className="mt-1 h-10 w-full" disabled={!!busy}>
          {busy === "email" && <Loader2 size={16} className="animate-spin" />}
          {mode === "signin" ? (
            <>
              <Mail size={15} /> Sign in
            </>
          ) : mode === "signup" ? (
            <>
              <UserRound size={15} /> Create account
            </>
          ) : (
            <>
              <KeyRound size={15} /> Send reset link
            </>
          )}
        </Button>
        {mode === "reset" && (
          <button type="button" className="text-[13px] text-muted hover:text-fg" onClick={() => setMode("signin")}>
            ← Back to sign in
          </button>
        )}
      </form>
      <p className="mt-5 text-center text-xs text-faint">Whatever is on this device now gets backed up to your account when you sign in.</p>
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

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
