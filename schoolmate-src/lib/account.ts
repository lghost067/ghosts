"use client";

/**
 * Accounts + cloud sync (Firebase Auth + Firestore).
 *
 * The app stays local-first: localStorage is still the working copy, so everything works
 * offline and loads instantly. When you're signed in, every change is also saved to
 * users/{uid} in Firestore, and changes from your other devices are pulled in live.
 *
 * Firebase is only loaded when cloud sync is configured, so a local-only build pays nothing for it.
 */
import { useSyncExternalStore } from "react";
import type { User } from "firebase/auth";
import type { DocumentReference, Firestore, Unsubscribe } from "firebase/firestore";
import { forgetAccount, forgetDevice } from "./deviceKeys";
import { cloudConfigured, firebaseConfig, USE_EMULATOR } from "./firebase-config";
import { getData, normalize, onLocalChange, setData, STORAGE_KEY, wipeDevice } from "./store";
import { hideLoader, showLoader } from "./loader";
import type { AppData } from "./types";
import { uid as makeId } from "./utils";

export type SyncStatus = "off" | "connecting" | "syncing" | "synced" | "offline" | "error";

export interface AccountUser {
  uid: string;
  email: string | null;
  name: string | null;
  photo: string | null;
  provider: "google" | "password" | "other";
}

export interface DataSummary {
  units: number;
  classes: number;
  skips: number;
  events: number;
  semester: string | null;
  at: number | null;
}

export interface Conflict {
  local: DataSummary;
  cloud: DataSummary;
}

export interface AccountState {
  configured: boolean;
  ready: boolean; // auth state known
  user: AccountUser | null;
  status: SyncStatus;
  lastSyncedAt: number | null;
  error: string | null;
  conflict: Conflict | null;
}

/* ------------------------------------------------------------------ state */

let state: AccountState = {
  configured: cloudConfigured,
  ready: !cloudConfigured,
  user: null,
  status: "off",
  lastSyncedAt: null,
  error: null,
  conflict: null,
};
const SERVER_STATE = state;
const listeners = new Set<() => void>();

function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/** For code outside React (the access gate): the current state, and a way to hear about changes. */
export function getAccount(): AccountState {
  return state;
}
export function subscribeAccount(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE
  );
}

/* ------------------------------------------------------------------ sync metadata (per device) */

const META_KEY = "schoolmate:sync";
interface Meta {
  uid: string | null;
  remoteAt: number; // updatedAt of the cloud version this device last matched
  dirty: boolean; // local changes not yet confirmed by the cloud
}

function readMeta(): Meta {
  try {
    return { uid: null, remoteAt: 0, dirty: false, ...JSON.parse(localStorage.getItem(META_KEY) || "{}") };
  } catch {
    return { uid: null, remoteAt: 0, dirty: false };
  }
}
function writeMeta(m: Meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

function deviceId() {
  let id = localStorage.getItem("schoolmate:device");
  if (!id) {
    id = makeId();
    localStorage.setItem("schoolmate:device", id);
  }
  return id;
}

/* ------------------------------------------------------------------ firebase (lazy) */

type Fb = {
  app: import("firebase/app").FirebaseApp;
  auth: typeof import("firebase/auth");
  fs: typeof import("firebase/firestore");
  authInstance: import("firebase/auth").Auth;
  db: Firestore;
};
let fbPromise: Promise<Fb> | null = null;

function loadFirebase(): Promise<Fb> {
  if (!fbPromise) {
    fbPromise = (async () => {
      const [{ initializeApp, getApps }, auth, fs] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore")]);
      const app = getApps()[0] ?? initializeApp(firebaseConfig);
      const authInstance = auth.initializeAuth(app, {
        persistence: [auth.indexedDBLocalPersistence, auth.browserLocalPersistence],
        popupRedirectResolver: auth.browserPopupRedirectResolver,
      });
      const db = fs.initializeFirestore(app, { localCache: fs.memoryLocalCache() });
      if (USE_EMULATOR) {
        auth.connectAuthEmulator(authInstance, "http://127.0.0.1:9099", { disableWarnings: true });
        fs.connectFirestoreEmulator(db, "127.0.0.1", 8080);
      }
      return { app, auth, fs, authInstance, db };
    })();
  }
  return fbPromise;
}

/** The Firebase app (for the Schoolmate bot, which loads its own Firebase services when the chat opens). */
export async function firebaseApp() {
  return (await loadFirebase()).app;
}

/* ------------------------------------------------------------------ helpers */

function summarize(d: AppData, at: number | null): DataSummary {
  return {
    units: d.units.length,
    classes: d.timetable.length,
    skips: d.absences.length,
    events: d.events.length,
    semester: d.semester?.name ?? null,
    at,
  };
}

/** Sample data and a blank semester are safe to replace without asking. */
function hasRealData(d: AppData) {
  return (!d.isSample && (d.units.length > 0 || d.events.length > 0 || d.absences.length > 0 || !!d.semester)) || d.grades.terms.some((t) => t.results.length > 0);
}

function toUser(u: User): AccountUser {
  const pid = u.providerData[0]?.providerId;
  return {
    uid: u.uid,
    email: u.email,
    name: u.displayName,
    photo: u.photoURL,
    provider: pid === "google.com" ? "google" : pid === "password" ? "password" : "other",
  };
}

const FRIENDLY: Record<string, string> = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "No account with that email yet. Create one?",
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/weak-password": "Password needs at least 6 characters.",
  "auth/invalid-email": "That email doesn't look right.",
  "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/popup-closed-by-user": "Sign-in window closed before finishing.",
  "auth/cancelled-popup-request": "Sign-in window closed before finishing.",
  "auth/unauthorized-domain": "This site isn't allowed to sign in yet (add it under Firebase → Authentication → Settings → Authorized domains).",
  "auth/operation-not-allowed": "That sign-in method isn't turned on in Firebase yet.",
  "auth/requires-recent-login": "For safety, sign out and back in, then try again.",
  "permission-denied": "The cloud refused access. Check the Firestore security rules.",
};

export function friendlyError(e: unknown): string {
  const code = (e as { code?: string })?.code;
  if (code && FRIENDLY[code]) return FRIENDLY[code];
  return e instanceof Error ? e.message.replace(/^Firebase:\s*/, "") : "Something went wrong.";
}

/**
 * Parse the cloud copy. If it was saved by an older version of the app (before breaks, one-off
 * changes, extra classes, online classes and take-home CATs existed), keep this device's versions
 * of those instead of letting the old copy wipe them.
 */
function fromCloud(json: string): AppData {
  const raw = JSON.parse(json) as Record<string, unknown>;
  const parsed = normalize(raw);
  const local = getData();
  // Saved by a version from before grades: keep this device's grades.
  let data = "grades" in raw ? parsed : { ...parsed, grades: local.grades };
  // Saved by a version from before the study planner: keep this device's plan.
  if (!("study" in raw)) data = { ...data, study: local.study };
  if ("breaks" in raw && "exceptions" in raw && "extras" in raw) return data;
  const slotById = new Map(local.timetable.map((t) => [t.id, t]));
  const eventById = new Map(local.events.map((e) => [e.id, e]));
  const absById = new Map(local.absences.map((a) => [a.id, a]));
  return {
    ...data,
    profile: data.profile ?? local.profile,
    breaks: local.breaks,
    exceptions: local.exceptions.filter((x) => data.timetable.some((t) => t.id === x.slotId)),
    extras: local.extras.filter((x) => data.units.some((u) => u.id === x.unitId)),
    timetable: data.timetable.map((t) => {
      const l = slotById.get(t.id);
      return l ? { ...t, mode: l.mode, link: l.link } : t;
    }),
    events: data.events.map((e) => {
      const l = eventById.get(e.id);
      return l && l.type === "cat" && e.type === "cat" ? { ...e, catMode: l.catMode, releaseDate: l.releaseDate } : e;
    }),
    absences: data.absences.map((a) => ({ ...a, occKey: a.occKey ?? absById.get(a.id)?.occKey })),
  };
}

/* ------------------------------------------------------------------ sync engine */

let ref: DocumentReference | null = null;
let unsubSnapshot: Unsubscribe | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCloud: { data: AppData; at: number } | null = null;

async function push(data: AppData) {
  const fb = await loadFirebase();
  if (!ref) return;
  const at = Date.now();
  set({ status: navigator.onLine ? "syncing" : "offline" });
  try {
    await fb.fs.setDoc(ref, { json: JSON.stringify(data), updatedAt: at, deviceId: deviceId(), schema: 1 });
    const m = readMeta();
    // Only clear "dirty" if nothing changed while we were saving.
    writeMeta({ ...m, remoteAt: at, dirty: getData() === data ? false : m.dirty });
    set({ status: "synced", lastSyncedAt: at, error: null });
  } catch (e) {
    set({ status: "error", error: friendlyError(e) });
  }
}

function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (ref && !state.conflict) push(getData());
  }, 800);
}

function applyCloud(data: AppData, at: number) {
  setData(data, { source: "remote" });
  writeMeta({ ...readMeta(), remoteAt: at, dirty: false });
  set({ status: "synced", lastSyncedAt: at, error: null });
}

let syncSession = 0; // bumped by stopSync, so a sign-out mid-connect cancels the rest of startSync

/* Invite-only: cloud sync waits until the account is approved (lib/access.ts decides). */
let syncAllowed = true;
let syncingUid: string | null = null;

/** Allow or stop cloud sync for the signed-in account (the access gate calls this). */
export function allowSync(allowed: boolean) {
  if (allowed === syncAllowed) return;
  syncAllowed = allowed;
  if (!allowed) {
    stopSync();
    if (state.user) set({ status: "off" });
  } else if (state.user && syncingUid !== state.user.uid) startSync(state.user);
}

/** Firestore, for the access gate. */
export async function firestore() {
  const { fs, db, authInstance } = await loadFirebase();
  return { fs, db, authInstance };
}

async function startSync(user: AccountUser) {
  const session = ++syncSession;
  syncingUid = user.uid;
  const fb = await loadFirebase();
  if (session !== syncSession) return;
  const myRef = fb.fs.doc(fb.db, "users", user.uid);
  ref = myRef;
  set({ status: "connecting", error: null });

  let meta = readMeta();
  if (meta.uid !== user.uid) {
    // First time this account is used on this device: anything already here counts as unsynced.
    meta = { uid: user.uid, remoteAt: 0, dirty: hasRealData(getData()) };
    writeMeta(meta);
  }

  // Right after you sign in, the loading screen runs while your data comes down from the cloud.
  // (Normal app opens sync quietly in the background instead.)
  const loaderId = takeSigningIn() ? showLoader("signin") : null;
  try {
    const snap = await fb.fs.getDoc(myRef);
    if (session !== syncSession) return; // signed out (or account deleted) while loading
    // Re-read after the network wait: you may have tapped something while it was loading.
    const local = getData();
    meta = readMeta();
    if (!snap.exists()) {
      await push(local);
    } else {
      const cloudAt = Number(snap.get("updatedAt")) || 0;
      const cloud = fromCloud(String(snap.get("json")));
      if (JSON.stringify(cloud) === JSON.stringify(local)) {
        writeMeta({ ...meta, remoteAt: cloudAt, dirty: false });
        set({ status: "synced", lastSyncedAt: cloudAt });
      } else if (!meta.dirty) {
        // No edits here since the last sync (a first sign-in with only sample data also lands here).
        applyCloud(cloud, cloudAt);
      } else if (cloudAt <= meta.remoteAt) {
        await push(local); // only this device changed
      } else {
        // Both sides changed: let the user decide instead of silently overwriting.
        pendingCloud = { data: cloud, at: cloudAt };
        set({ status: "synced", conflict: { local: summarize(local, null), cloud: summarize(cloud, cloudAt) } });
      }
    }
  } catch (e) {
    set({ status: navigator.onLine ? "error" : "offline", error: friendlyError(e) });
  } finally {
    if (loaderId !== null) hideLoader(loaderId);
  }

  // Live updates from your other devices.
  if (session !== syncSession) return;
  unsubSnapshot?.();
  unsubSnapshot = fb.fs.onSnapshot(
    myRef,
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites || state.conflict) return;
      const at = Number(snap.get("updatedAt")) || 0;
      const m = readMeta();
      if (at <= m.remoteAt || snap.get("deviceId") === deviceId()) return;
      if (m.dirty || pushTimer) return; // our own pending edit will win (last write wins)
      try {
        applyCloud(fromCloud(String(snap.get("json"))), at);
      } catch {
        /* ignore malformed */
      }
    },
    (e) => set({ status: "error", error: friendlyError(e) })
  );
}

function stopSync() {
  syncSession++;
  syncingUid = null;
  unsubSnapshot?.();
  unsubSnapshot = null;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  ref = null;
  pendingCloud = null;
}

/* ------------------------------------------------------------------ public API */

let started = false;

/* A sign-in in progress, so the first sync after it shows the loading screen.
   Kept in sessionStorage too, because Google sign-in can leave the page and come back (redirect). */
const SIGNING_IN = "schoolmate:signing-in";
let signingIn = false;

function markSigningIn(on: boolean) {
  signingIn = on;
  try {
    if (on) sessionStorage.setItem(SIGNING_IN, "1");
    else sessionStorage.removeItem(SIGNING_IN);
  } catch {
    /* storage blocked */
  }
}

function takeSigningIn() {
  let stored = false;
  try {
    stored = sessionStorage.getItem(SIGNING_IN) === "1";
  } catch {
    /* storage blocked */
  }
  const was = signingIn || stored;
  if (was) markSigningIn(false);
  return was;
}

/** Runs a sign-in call, remembering it so the first sync shows the loading screen. */
async function signingInWith<T>(fn: () => Promise<T>) {
  markSigningIn(true);
  try {
    return await fn();
  } catch (e) {
    markSigningIn(false);
    throw e;
  }
}

/** Call once on app start (client only). */
export function initAccount() {
  if (started || !cloudConfigured) return;
  started = true;

  loadFirebase()
    .then(({ auth, authInstance }) => {
      auth.onAuthStateChanged(authInstance, (u) => {
        const user = u ? toUser(u) : null;
        set({ ready: true, user, status: user ? state.status : "off", conflict: user ? state.conflict : null });
        if (user) {
          if (syncAllowed) startSync(user);
        } else {
          stopSync();
          // A Google redirect that never finished: forget it (unless a sign-in is running right now).
          if (!signingIn) markSigningIn(false);
        }
      });
    })
    .catch((e) => set({ ready: true, status: "error", error: friendlyError(e) }));

  window.addEventListener("online", () => {
    if (state.user && readMeta().dirty && !state.conflict) push(getData());
    else if (state.user && state.status === "offline") set({ status: "synced" });
  });
  window.addEventListener("offline", () => state.user && set({ status: "offline" }));
}

export async function signInWithGoogle() {
  const { auth, authInstance } = await loadFirebase();
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signingInWith(async () => {
    try {
      await auth.signInWithPopup(authInstance, provider);
    } catch (e) {
      // The redirect leaves the page; the flag waits in sessionStorage for when it comes back.
      if ((e as { code?: string }).code === "auth/popup-blocked") return auth.signInWithRedirect(authInstance, provider);
      throw e;
    }
  });
}

export async function signInWithEmail(email: string, password: string) {
  const { auth, authInstance } = await loadFirebase();
  await signingInWith(() => auth.signInWithEmailAndPassword(authInstance, email.trim(), password));
}

export async function createAccount(name: string, email: string, password: string) {
  const { auth, authInstance } = await loadFirebase();
  const cred = await signingInWith(() => auth.createUserWithEmailAndPassword(authInstance, email.trim(), password));
  if (name.trim()) {
    await auth.updateProfile(cred.user, { displayName: name.trim() });
    set({ user: toUser(cred.user) });
  }
}

export async function resetPassword(email: string) {
  const { auth, authInstance } = await loadFirebase();
  await auth.sendPasswordResetEmail(authInstance, email.trim());
}

export async function signOutAccount({ wipe }: { wipe: boolean }) {
  const { auth, authInstance } = await loadFirebase();
  if (pushTimer && ref) {
    clearTimeout(pushTimer);
    pushTimer = null;
    await push(getData()); // don't lose the last few seconds of edits
  }
  stopSync();
  await auth.signOut(authInstance);
  if (wipe) {
    // Nothing of Schoolmate left on a shared computer: bot chats, sync and access memory, flags… (the data is reset).
    forgetDevice(localStorage, [STORAGE_KEY]);
    wipeDevice();
    localStorage.removeItem(META_KEY);
  }
}

export async function syncNow() {
  if (!state.user || state.conflict) return;
  await push(getData());
}

export function resolveConflict(choice: "local" | "cloud") {
  const cloud = pendingCloud;
  pendingCloud = null;
  set({ conflict: null });
  if (choice === "cloud" && cloud) applyCloud(cloud.data, cloud.at);
  else push(getData());
}

export async function deleteAccount() {
  const { auth, fs, db, authInstance } = await loadFirebase();
  const u = authInstance.currentUser;
  if (!u) return;
  const docRef = ref; // only while syncing (an account waiting for approval has no cloud copy)
  stopSync();
  try {
    if (docRef) await fs.deleteDoc(docRef);
    // Its access request goes too (invite-only).
    await fs.deleteDoc(fs.doc(db, "access", u.uid)).catch(() => {});
    await auth.deleteUser(u);
    localStorage.removeItem(META_KEY);
    forgetAccount(localStorage, u.uid);
  } catch (e) {
    // Put sync back if deleting failed (e.g. needs a fresh sign-in).
    if (authInstance.currentUser && syncAllowed) startSync(toUser(authInstance.currentUser));
    throw e;
  }
}

// Track edits from the very first moment the app runs (before any effect or Firebase load),
// so a tap made while sign-in is still restoring can't be overwritten by the cloud copy.
if (typeof window !== "undefined" && cloudConfigured) {
  onLocalChange(() => {
    const m = readMeta();
    if (m.uid) writeMeta({ ...m, dirty: true });
    if (state.user && ref) schedulePush();
  });
}
