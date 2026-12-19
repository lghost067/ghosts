"use client";

/**
 * The Schoolmate bot: Gemini through Firebase AI Logic. The Gemini key stays in Firebase; App Check (reCAPTCHA
 * Enterprise, score-based so it's invisible; classic reCAPTCHA v3 is deprecated) proves each request comes from the real site, with a fresh limited-use token per request (ready for
 * replay protection). Firebase's own per-user per-minute limit applies on top of the app's 30 messages a day.
 *
 * Firebase AI Logic and App Check load only when someone sends their first message (they're big).
 * Tests set `window.__SCHOOLMATE_FAKE_BOT__` to answer without Gemini (and without signing in).
 */
import { firebaseApp } from "./account";
import { BOT_INSTRUCTIONS } from "./botGuide";
import { modelHistory } from "./botHistory";
import { cloudConfigured, RECAPTCHA_SITE_KEY } from "./firebase-config";

/** Gemini model (Firebase AI Logic's list: stable, no billing needed). Flash-Lite: answered in ~5–6s live and stretches the free quota (3.8 Flash was never timed cleanly: compare with ?botdebug=1&botmodel=gemini-3.8-flash). */
export const BOT_MODEL = "gemini-3.5-flash-lite";
/** Messages one account can send a day. */
export const DAILY_LIMIT = 30;
/** Earlier question → answer pairs sent along with a question (the chat's memory). */
const HISTORY_PAIRS = 10;
/** Give up when nothing has come back after this long (the SDK's own default is 3 minutes). */
export const FIRST_REPLY_MS = 45_000;
/** …or when the answer stops coming for this long. */
const STALL_MS = 30_000;

export interface BotMessage {
  role: "user" | "model";
  text: string;
  at: number;
  /** How long it took (kept so debug mode can show it). */
  timing?: BotTiming;
}

type FakeBot = (history: BotMessage[], message: string, context: string | null) => string | Promise<string>;
declare global {
  interface Window {
    __SCHOOLMATE_FAKE_BOT__?: FakeBot;
    /** Tests: a shorter "took too long" limit (ms). */
    __SCHOOLMATE_BOT_TIMEOUT__?: number;
  }
}
const fake = (): FakeBot | undefined => (typeof window !== "undefined" ? window.__SCHOOLMATE_FAKE_BOT__ : undefined);
export const isFakeBot = () => !!fake();

/** The bot needs the Firebase project and the reCAPTCHA key (or a test's fake bot). */
export const botConfigured = () => isFakeBot() || (cloudConfigured && !!RECAPTCHA_SITE_KEY);

type Model = import("firebase/ai").GenerativeModel;
type AppCheck = import("firebase/app-check").AppCheck;
let appCheck: Promise<AppCheck> | null = null;
const models = new Map<string, Promise<Model>>();

/* ------------------------------------------------------------------ debug mode (for finding what's slow) */

/**
 * Open the site with ?botdebug=1 (or ?botdebug=0 to turn it off; it's remembered on the device): each answer then
 * shows how long each step took, and ?botmodel=<model id> tries another model.
 */
export function botDebug(): { on: boolean; model: string } {
  if (typeof window === "undefined") return { on: false, model: BOT_MODEL };
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.has("botdebug")) localStorage.setItem("schoolmate:bot-debug", q.get("botdebug") === "1" ? "1" : "");
    if (q.has("botmodel")) localStorage.setItem("schoolmate:bot-model", q.get("botmodel") ?? "");
    const on = localStorage.getItem("schoolmate:bot-debug") === "1";
    const model = (on && localStorage.getItem("schoolmate:bot-model")) || BOT_MODEL;
    return { on, model: /^[a-z0-9.-]+$/.test(model) ? model : BOT_MODEL };
  } catch {
    return { on: false, model: BOT_MODEL };
  }
}

/** How long each step took (seconds from pressing send). */
export interface BotTiming {
  model: string;
  /** Debug mode only: getting a fresh App Check pass (reCAPTCHA) on its own. */
  pass?: number;
  /** Debug mode only: why that pass failed (the request still goes ahead, like the SDK does). */
  passError?: string;
  connected?: number;
  firstWords?: number;
  done?: number;
}

function getAppCheck(): Promise<AppCheck> {
  if (!appCheck) {
    appCheck = (async () => {
      const [app, { initializeAppCheck, ReCaptchaEnterpriseProvider }] = await Promise.all([firebaseApp(), import("firebase/app-check")]);
      return initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    })();
    appCheck.catch(() => (appCheck = null));
  }
  return appCheck;
}

function getModel(name: string): Promise<Model> {
  let m = models.get(name);
  if (!m) {
    m = (async () => {
      const [app, ai] = await Promise.all([firebaseApp(), import("firebase/ai"), getAppCheck()]);
      const instance = ai.getAI(app, { backend: new ai.GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
      return ai.getGenerativeModel(
        instance,
        {
          model: name,
          systemInstruction: BOT_INSTRUCTIONS,
          // Chat answers don't need deep reasoning: thinking less makes the first words come much sooner.
          generationConfig: { thinkingConfig: { thinkingLevel: ai.ThinkingLevel.LOW } },
        },
        { timeout: FIRST_REPLY_MS }
      );
    })();
    m.catch(() => models.delete(name));
    models.set(name, m);
  }
  return m;
}

/** Load Firebase AI and App Check while the student is still typing, so the first answer starts sooner. */
export function warmUpBot() {
  if (fake() || !botConfigured()) return;
  getModel(botDebug().model).catch(() => {
    /* the first message will report it */
  });
}

/**
 * Ask the bot. Yields the answer in pieces as it streams in. `context` (the student's data, only when they turned
 * sharing on) goes with this message only; the chat history keeps just what they typed. `timing` is filled in as
 * each step finishes; a timeout says which step was too slow.
 */
export async function* askBot(history: BotMessage[], message: string, context: string | null, timing: BotTiming = { model: BOT_MODEL }): AsyncGenerator<string> {
  const prompt = context ? `${context}\n\nMy question: ${message}` : message;
  // Only complete question → answer pairs (a failed question would break the turn order).
  const memory = modelHistory(history, HISTORY_PAIRS);
  // A stalled step (the App Check pass, the request or the stream) ends in a clear "took too long".
  const limit = (typeof window !== "undefined" && window.__SCHOOLMATE_BOT_TIMEOUT__) || FIRST_REPLY_MS;
  const started = Date.now();
  const secs = () => Math.round((Date.now() - started) / 100) / 10;
  let stage: TimeoutStage = "connect";
  const controller = new AbortController();
  const within = <T,>(p: Promise<T>, ms: number): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const t = setTimeout(() => {
        controller.abort();
        reject(new BotError("timeout", stage, secs()));
      }, ms);
      p.then(
        (v) => (clearTimeout(t), resolve(v)),
        (e) => (clearTimeout(t), reject(e))
      );
    });
  const f = fake();
  if (f) {
    const answer = await within(Promise.resolve(f(memory, message, context)), limit);
    timing.firstWords = secs();
    for (const piece of answer.match(/\S+\s*/g) ?? []) {
      await new Promise((r) => setTimeout(r, 5));
      yield piece;
    }
    timing.done = secs();
    return;
  }
  const debug = botDebug();
  timing.model = debug.model;
  const left = () => Math.max(1_000, limit - (Date.now() - started));
  stage = "setup";
  const model = await within(getModel(debug.model), left());
  if (debug.on) {
    // Time the security pass on its own (the request below gets its own pass too).
    stage = "pass";
    const { getLimitedUseToken } = await import("firebase/app-check");
    try {
      await within(getLimitedUseToken(await getAppCheck()), left());
    } catch (e) {
      if (e instanceof BotError) throw e;
      timing.passError = errorDetail(e);
    }
    timing.pass = secs();
  }
  stage = "connect";
  const chat = model.startChat({ history: memory.map((m) => ({ role: m.role, parts: [{ type: "text" as const, text: m.text }] })) });
  const result = await within(chat.sendMessageStream(prompt, { signal: controller.signal }), left());
  timing.connected = secs();
  stage = "first-words";
  const stream = result.stream[Symbol.asyncIterator]();
  for (;;) {
    const next = await within(stream.next(), stage === "first-words" ? left() : STALL_MS);
    if (next.done) break;
    let text = "";
    try {
      text = next.value.text();
    } catch {
      throw new BotError("blocked");
    }
    if (text) {
      if (stage === "first-words") timing.firstWords = secs();
      stage = "stalled";
      yield text;
    }
  }
  timing.done = secs();
}

type TimeoutStage = "setup" | "pass" | "connect" | "first-words" | "stalled";

export class BotError extends Error {
  constructor(
    readonly kind: "blocked" | "timeout",
    readonly stage?: TimeoutStage,
    readonly after?: number
  ) {
    super(kind);
  }
}

/** The full reason (debug mode), e.g. App Check's "HTTP status: 403" message. */
export function errorDetail(e: unknown): string {
  const err = e as { code?: string; message?: string; customErrorData?: { status?: number; statusText?: string } };
  return [err?.message, err?.customErrorData?.statusText].filter(Boolean).join(" · ").slice(0, 400) || String(e);
}

/** A short code for what failed (shown small under the message, for screenshots). */
export function botErrorCode(e: unknown): string {
  if (e instanceof BotError) return [e.kind, e.stage, e.after !== undefined ? `${e.after}s` : ""].filter(Boolean).join(" · ");
  const err = e as { code?: string; name?: string; customErrorData?: { status?: number; statusText?: string } };
  return [err?.code ?? err?.name, err?.customErrorData?.status].filter(Boolean).join(" · ") || "unknown";
}

/** What went wrong, in words a student understands. */
export function botErrorText(e: unknown): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You’re offline. Schoolmate needs the internet to answer: try again when you’re back online.";
  if (e instanceof BotError)
    return e.kind === "timeout" ? "Schoolmate took too long to answer. Try again in a moment." : "I can’t help with that one. Try asking it a different way?";
  const err = e as { code?: string; message?: string; customErrorData?: { status?: number } };
  const status = err?.customErrorData?.status;
  const msg = `${err?.code ?? ""} ${err?.message ?? ""}`.toLowerCase();
  if (status === 429 || msg.includes("quota") || msg.includes("resource_exhausted") || msg.includes("429"))
    return "Schoolmate is getting a lot of questions right now. Give it a minute and try again.";
  if (status === 401 || status === 403 || msg.includes("app-check") || msg.includes("appcheck") || msg.includes("recaptcha"))
    return "Couldn’t confirm this is the real Schoolmate site. Refresh the page and try again.";
  return "Something went wrong reaching Schoolmate. Try again in a bit.";
}

/* ------------------------------------------------------------------ on this device */

const todayKey = () => {
  const n = new Date();
  return `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`;
};
const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full or blocked */
  }
};

/** Messages sent today by this account (resets at midnight). */
export function usedToday(uid: string): number {
  const c = read<{ day: string; n: number }>(`schoolmate:bot-count:${uid}`, { day: "", n: 0 });
  return c.day === todayKey() ? c.n : 0;
}
export function countMessage(uid: string) {
  write(`schoolmate:bot-count:${uid}`, { day: todayKey(), n: usedToday(uid) + 1 });
}

/** The chat, kept on this device per account (the last 40 messages). */
export function loadChat(uid: string): BotMessage[] {
  const v = read<BotMessage[]>(`schoolmate:bot-chat:${uid}`, []);
  return Array.isArray(v) ? v.filter((m) => (m.role === "user" || m.role === "model") && typeof m.text === "string") : [];
}
export function saveChat(uid: string, chat: BotMessage[]) {
  write(`schoolmate:bot-chat:${uid}`, chat.slice(-40));
}

/** "Let Schoolmate see my timetable, skips and deadlines" (off unless turned on, per device). */
export const sharingOn = () => read<boolean>("schoolmate:bot-share", false) === true;
export const setSharing = (on: boolean) => write("schoolmate:bot-share", on);
