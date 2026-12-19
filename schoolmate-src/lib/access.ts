"use client";

/**
 * Invite-only Schoolmate. Opening the app needs an account the owner approved:
 * - `access/{uid}` in Firestore: a request (email, name, a note) with status pending / approved / denied.
 * - `admins/{uid}`: the owner. Only made by hand in the Firebase console, so nothing about them is in this repo.
 * The Firestore rules (firebase/firestore.rules) are what really protect the cloud: only approved accounts can sync,
 * only an admin can approve. The screens here follow them. Cloud sync waits for approval (`allowSync`).
 *
 * The decision is remembered on the device, so an approved account opens offline too.
 * Off when Firebase isn't set up (local dev) or under browser automation (tests), unless a test sets
 * `window.__SCHOOLMATE_FAKE_ACCESS__` to drive the screens.
 */
import { useSyncExternalStore } from "react";
import { allowSync, firestore, getAccount, subscribeAccount } from "./account";
import { cloudConfigured, USE_EMULATOR } from "./firebase-config";

export type AccessStatus = "loading" | "open" | "signed-out" | "none" | "pending" | "denied" | "approved";

export interface AccessRequest {
  uid: string;
  email: string;
  name: string;
  note: string;
  status: "pending" | "approved" | "denied";
  requestedAt: number;
  decidedAt?: number;
}

export interface AccessState {
  status: AccessStatus;
  admin: boolean;
  request: AccessRequest | null;
  /** Couldn't reach Firestore (offline): the remembered decision is used. */
  offline: boolean;
}

/** Tests: drive the gate without Firebase. */
export interface FakeAccess {
  status: AccessStatus;
  admin?: boolean;
  requests?: AccessRequest[];
}
declare global {
  interface Window {
    __SCHOOLMATE_FAKE_ACCESS__?: FakeAccess;
  }
}

const CACHE = "schoolmate:access";
const fakeAccess = () => (typeof window !== "undefined" ? window.__SCHOOLMATE_FAKE_ACCESS__ : undefined);

/** Is the invite-only gate on? */
export function gateOn() {
  if (typeof window === "undefined") return false;
  if (fakeAccess()) return true;
  return cloudConfigured && !USE_EMULATOR && !navigator.webdriver;
}

let state: AccessState = { status: "loading", admin: false, request: null, offline: false };
const SERVER: AccessState = state;
const listeners = new Set<() => void>();
function set(patch: Partial<AccessState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  const open = state.status === "approved" || state.status === "open";
  allowSync(open);
}

function readCache(uid?: string): { uid: string; status: AccessStatus; admin: boolean } | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) ?? "null");
    return c && (uid === undefined || c.uid === uid) ? c : null;
  } catch {
    return null;
  }
}

/** If sign-in hasn't started up by then (and nothing is remembered), show the gate anyway instead of loading forever. */
const AUTH_WAIT_MS = 8_000;
function writeCache(uid: string, status: AccessStatus, admin: boolean) {
  try {
    localStorage.setItem(CACHE, JSON.stringify({ uid, status, admin }));
  } catch {
    /* storage blocked */
  }
}

let started = false;
/** The account being followed: undefined = not checked yet (null = signed out, which needs handling too). */
let watching: string | null | undefined = undefined;
let unwatch: (() => void) | null = null;

/** Start following the signed-in account's access (once, in the browser). */
export function initAccess() {
  if (started || typeof window === "undefined") return;
  started = true;
  const fake = fakeAccess();
  if (fake) {
    set({ status: fake.status, admin: !!fake.admin });
    return;
  }
  if (!gateOn()) {
    set({ status: "open" });
    return;
  }
  allowSync(false);
  // Approved on this device before: open straight away (and offline); the check below corrects it if needed.
  const remembered = readCache();
  if (remembered?.status === "approved") set({ status: "approved", admin: remembered.admin });
  setTimeout(() => {
    if (state.status === "loading") set({ status: "signed-out" });
  }, AUTH_WAIT_MS);
  const follow = () => {
    const a = getAccount();
    if (!a.ready) return;
    const uid = a.user?.uid ?? null;
    if (uid === watching) return;
    watching = uid;
    unwatch?.();
    unwatch = null;
    if (!uid) return set({ status: "signed-out", admin: false, request: null, offline: false });
    const cached = readCache(uid);
    set({ status: cached?.status ?? "loading", admin: cached?.admin ?? false, request: null });
    watch(uid);
  };
  subscribeAccount(follow);
  follow();
}

async function watch(uid: string) {
  const { fs, db } = await firestore();
  if (watching !== uid) return;
  let admin = false;
  try {
    admin = (await fs.getDoc(fs.doc(db, "admins", uid))).exists();
  } catch {
    // Offline (or the rules aren't published yet): keep what this device remembers.
    const cached = readCache(uid);
    return set({ status: cached?.status ?? "none", admin: cached?.admin ?? false, offline: true });
  }
  if (watching !== uid) return;
  if (admin) {
    writeCache(uid, "approved", true);
    return set({ status: "approved", admin: true, offline: false });
  }
  unwatch = fs.onSnapshot(
    fs.doc(db, "access", uid),
    (snap) => {
      if (watching !== uid) return;
      const r = snap.exists() ? ({ uid, ...snap.data() } as AccessRequest) : null;
      const status: AccessStatus = r ? r.status : "none";
      writeCache(uid, status, false);
      set({ status, admin: false, request: r, offline: false });
    },
    () => {
      const cached = readCache(uid);
      set({ status: cached?.status ?? "none", offline: true });
    }
  );
}

export function useAccess(): AccessState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER
  );
}

/* ------------------------------------------------------------------ asking for access */

export async function requestAccess(note: string) {
  const a = getAccount();
  if (fakeAccess()) return set({ status: "pending" });
  if (!a.user) return;
  const { fs, db } = await firestore();
  const req = { email: a.user.email ?? "", name: a.user.name ?? "", note: note.trim().slice(0, 280), status: "pending", requestedAt: Date.now() };
  await fs.setDoc(fs.doc(db, "access", a.user.uid), req);
}

/** Take a request back (or clear a "no", to ask again). */
export async function withdrawRequest() {
  const a = getAccount();
  if (fakeAccess()) return set({ status: "none", request: null });
  if (!a.user) return;
  const { fs, db } = await firestore();
  await fs.deleteDoc(fs.doc(db, "access", a.user.uid));
}

/* ------------------------------------------------------------------ the owner's side */

/** Every request, newest first (admins only; the rules refuse anyone else). */
export function watchRequests(onChange: (list: AccessRequest[]) => void, onError: (e: unknown) => void): () => void {
  const fake = fakeAccess();
  if (fake) {
    onChange([...(fake.requests ?? [])].sort((a, b) => b.requestedAt - a.requestedAt));
    const tick = () => onChange([...(fake.requests ?? [])].sort((a, b) => b.requestedAt - a.requestedAt));
    window.addEventListener("schoolmate:fake-access", tick);
    return () => window.removeEventListener("schoolmate:fake-access", tick);
  }
  let stop: (() => void) | null = null;
  let cancelled = false;
  firestore().then(({ fs, db }) => {
    if (cancelled) return;
    stop = fs.onSnapshot(
      fs.collection(db, "access"),
      (snap) => onChange(snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as AccessRequest).sort((a, b) => b.requestedAt - a.requestedAt)),
      onError
    );
  }, onError);
  return () => {
    cancelled = true;
    stop?.();
  };
}

export async function decide(uid: string, status: "approved" | "denied") {
  const fake = fakeAccess();
  if (fake) {
    fake.requests = (fake.requests ?? []).map((r) => (r.uid === uid ? { ...r, status, decidedAt: Date.now() } : r));
    window.dispatchEvent(new Event("schoolmate:fake-access"));
    return;
  }
  const { fs, db } = await firestore();
  await fs.updateDoc(fs.doc(db, "access", uid), { status, decidedAt: Date.now() });
}

export async function removeRequest(uid: string) {
  const fake = fakeAccess();
  if (fake) {
    fake.requests = (fake.requests ?? []).filter((r) => r.uid !== uid);
    window.dispatchEvent(new Event("schoolmate:fake-access"));
    return;
  }
  const { fs, db } = await firestore();
  await fs.deleteDoc(fs.doc(db, "access", uid));
}
