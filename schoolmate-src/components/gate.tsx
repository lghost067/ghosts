"use client";

import { formatDistanceToNow } from "date-fns";
import { Check, GraduationCap, Hourglass, Loader2, Lock, LogOut, ShieldCheck, Trash2, UserX, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { friendlyError, signOutAccount, useAccount } from "@/lib/account";
import { decide, removeRequest, requestAccess, useAccess, watchRequests, withdrawRequest, type AccessRequest } from "@/lib/access";
import { SignInForm } from "./signin";
import { Button, Card, EmptyState, SectionTitle, Segmented, Textarea } from "./ui";

/** Statuses that keep the app closed (shown instead of the app). */
export const GATED = new Set(["signed-out", "none", "pending", "denied"]);

/** What someone who isn't approved sees: sign in → ask for access → wait. */
export function GateScreen() {
  const access = useAccess();
  const account = useAccount();
  const email = account.user?.email ?? null;

  return (
    <div className="flex min-h-dvh items-start justify-center px-4 py-10 sm:items-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <GraduationCap size={19} />
          </span>
          <span className="text-[17px] font-semibold tracking-tight">Schoolmate</span>
        </div>

        {access.status === "signed-out" && (
          <>
            <Intro icon={<Lock size={18} />} title="Schoolmate is invite-only 🔒">
              It’s a private app for now. Sign in and ask for access: once you’re approved, it opens for you.
            </Intro>
            <SignInForm note="Signing in just lets you ask for access. Nothing else happens until you’re approved." />
          </>
        )}

        {access.status === "none" && <Ask email={email} />}

        {access.status === "pending" && (
          <Card className="p-6">
            <Intro icon={<Hourglass size={18} />} title="Request sent ✋">
              {email ? (
                <>
                  You asked as <span className="text-fg">{email}</span>.{" "}
                </>
              ) : null}
              This page opens by itself as soon as you’re approved.
            </Intro>
            {access.request?.note && <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-muted">“{access.request.note}”</p>}
            <div className="flex flex-wrap gap-2">
              <Action label="Cancel request" variant="outline" run={withdrawRequest} />
              <SignOut />
            </div>
          </Card>
        )}

        {access.status === "denied" && (
          <Card className="p-6">
            <Intro icon={<UserX size={18} />} title="Not this time 😔">
              Your request{email ? ` for ${email}` : ""} wasn’t approved.
            </Intro>
            <div className="flex flex-wrap gap-2">
              <Action label="Ask again" variant="outline" run={withdrawRequest} />
              <SignOut />
            </div>
          </Card>
        )}
        {access.offline && <p className="mt-3 text-center text-xs text-faint">You seem to be offline: this will update when you’re back online.</p>}
      </div>
    </div>
  );
}

function Intro({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent">{icon}</span>
      <div>
        <h1 className="text-[16px] font-semibold">{title}</h1>
        <p className="mt-0.5 text-[13.5px] text-muted">{children}</p>
      </div>
    </div>
  );
}

function Ask({ email }: { email: string | null }) {
  const [note, setNote] = useState("");
  return (
    <Card className="p-6">
      <Intro icon={<ShieldCheck size={18} />} title="Ask for access">
        {email ? (
          <>
            Signed in as <span className="text-fg">{email}</span>.{" "}
          </>
        ) : null}
        Send a request and you’ll be let in once it’s approved.
      </Intro>
      <label className="mb-4 block">
        <span className="mb-1.5 block text-[13px] font-medium text-muted">Who are you? (optional)</span>
        <Textarea rows={2} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Kevin, BBIT at Strathmore, Brian sent me the link" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Action label="Request access" variant="primary" run={() => requestAccess(note)} />
        <SignOut />
      </div>
    </Card>
  );
}

function SignOut() {
  return <Action label="Sign out" variant="ghost" icon={<LogOut size={14} />} run={() => signOutAccount({ wipe: false })} />;
}

function Action({ label, variant, run, icon }: { label: string; variant: "primary" | "outline" | "ghost"; run: () => Promise<unknown>; icon?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="contents">
      <Button
        variant={variant}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await run();
          } catch (e) {
            setError(friendlyError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : icon} {label}
      </Button>
      {error && <p className="w-full rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">{error}</p>}
    </span>
  );
}

/* ------------------------------------------------------------------ the owner's card (Settings) */

type Tab = "pending" | "approved" | "denied";

/** Approve, deny or revoke people. Only shown to the owner (the rules refuse anyone else anyway). */
export function AccessAdmin() {
  const [list, setList] = useState<AccessRequest[] | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("pending");
  useEffect(() => watchRequests(setList, (e) => setError(friendlyError(e))), []);
  const of = (t: Tab) => (list ?? []).filter((r) => r.status === t);
  const shown = of(tab);

  return (
    <Card className="p-4">
      <SectionTitle icon={<Lock size={14} />}>Who can use Schoolmate</SectionTitle>
      <p className="mt-1 mb-3 text-xs text-faint">Invite-only: people ask for access and you decide. Only you can see this.</p>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "pending", label: <>Waiting{of("pending").length ? ` (${of("pending").length})` : ""}</> },
          { value: "approved", label: <>Approved{of("approved").length ? ` (${of("approved").length})` : ""}</> },
          { value: "denied", label: <>Not approved{of("denied").length ? ` (${of("denied").length})` : ""}</> },
        ]}
      />
      {error ? (
        <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">Couldn’t load requests: {error}</p>
      ) : !list ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-muted">
          <Loader2 size={14} className="animate-spin" /> Loading…
        </p>
      ) : shown.length === 0 ? (
        <EmptyState icon={<ShieldCheck size={18} />} title={tab === "pending" ? "No one waiting" : tab === "approved" ? "No one approved yet" : "No one turned down"} />
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {shown.map((r) => (
            <li key={r.uid} data-request={r.email} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name || r.email || "Someone"}</p>
                {r.name && <p className="truncate text-xs text-muted">{r.email}</p>}
                {r.note && <p className="mt-1 text-[13px] text-muted">“{r.note}”</p>}
                <p className="mt-1 text-[11.5px] text-faint">
                  Asked {formatDistanceToNow(r.requestedAt, { addSuffix: true })}
                  {r.decidedAt ? ` · ${r.status === "approved" ? "approved" : "turned down"} ${formatDistanceToNow(r.decidedAt, { addSuffix: true })}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {r.status !== "approved" && <Action label="Approve" variant="primary" icon={<Check size={14} />} run={() => decide(r.uid, "approved")} />}
                {r.status === "pending" && <Action label="Deny" variant="outline" icon={<X size={14} />} run={() => decide(r.uid, "denied")} />}
                {r.status === "approved" && <Action label="Revoke" variant="outline" icon={<UserX size={14} />} run={() => decide(r.uid, "denied")} />}
                {r.status === "denied" && (
                  <Action label="Delete" variant="ghost" icon={<Trash2 size={14} />} run={() => (confirm(`Delete ${r.email}'s request? They can ask again.`) ? removeRequest(r.uid) : Promise.resolve())} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** In Settings: the access card, for the owner only. */
export function OwnerAccessCard() {
  const access = useAccess();
  if (!access.admin) return null;
  return (
    <div className="mb-5">
      <AccessAdmin />
    </div>
  );
}
