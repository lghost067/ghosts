"use client";

import { KeyRound, Loader2, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { createAccount, friendlyError, resetPassword, signInWithEmail, signInWithGoogle } from "@/lib/account";
import { Button, Card, Field, Input, Segmented } from "./ui";

/** Google or email sign-in, create account, reset password. Used by the Account page and the invite-only gate. */
type Mode = "signin" | "signup" | "reset";

export function SignInForm({ note = "Whatever is on this device now gets backed up to your account when you sign in." }: { note?: string }) {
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
      {note && <p className="mt-5 text-center text-xs text-faint">{note}</p>}
    </Card>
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
