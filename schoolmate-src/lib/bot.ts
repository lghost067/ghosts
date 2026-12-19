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
import { cloudConfigured, RECAPTCHA_SITE_KEY } from "./firebase-config";

/** Gemini model (Firebase AI Logic's list: stable, no billing needed). */
export const BOT_MODEL = "gemini-3.8-flash";
/** Messages one account can send a day. */
export const DAILY_LIMIT = 30;
/** Earlier messages sent along with a question (the chat's memory). */
const HISTORY = 20;

export interface BotMessage {
  role: "user" | "model";
  text: string;
  at: number;
}

type FakeBot = (history: BotMessage[], message: string, context: string | null) => string | Promise<string>;
declare global {
  interface Window {
    __SCHOOLMATE_FAKE_BOT__?: FakeBot;
  }
}
const fake = (): FakeBot | undefined => (typeof window !== "undefined" ? window.__SCHOOLMATE_FAKE_BOT__ : undefined);
export const isFakeBot = () => !!fake();

/** The bot needs the Firebase project and the reCAPTCHA key (or a test's fake bot). */
export const botConfigured = () => isFakeBot() || (cloudConfigured && !!RECAPTCHA_SITE_KEY);

type Model = import("firebase/ai").GenerativeModel;
let modelPromise: Promise<Model> | null = null;

function getModel(): Promise<Model> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const [app, { initializeAppCheck, ReCaptchaEnterpriseProvider }, ai] = await Promise.all([firebaseApp(), import("firebase/app-check"), import("firebase/ai")]);
      initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      const instance = ai.getAI(app, { backend: new ai.GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
      return ai.getGenerativeModel(instance, { model: BOT_MODEL, systemInstruction: BOT_INSTRUCTIONS });
    })();
    modelPromise.catch(() => (modelPromise = null));
  }
  return modelPromise;
}

/**
 * Ask the bot. Yields the answer in pieces as it streams in. `context` (the student's data, only when they turned
 * sharing on) goes with this message only; the chat history keeps just what they typed.
 */
export async function* askBot(history: BotMessage[], message: string, context: string | null): AsyncGenerator<string> {
  const prompt = context ? `${context}\n\nMy question: ${message}` : message;
  const f = fake();
  if (f) {
    const answer = await f(history, message, context);
    for (const piece of answer.match(/\S+\s*/g) ?? []) {
      await new Promise((r) => setTimeout(r, 5));
      yield piece;
    }
    return;
  }
  const model = await getModel();
  const chat = model.startChat({ history: history.slice(-HISTORY).map((m) => ({ role: m.role, parts: [{ type: "text" as const, text: m.text }] })) });
  const result = await chat.sendMessageStream(prompt);
  for await (const chunk of result.stream) {
    let text = "";
    try {
      text = chunk.text();
    } catch {
      throw new BotError("blocked");
    }
    if (text) yield text;
  }
}

export class BotError extends Error {
  constructor(readonly kind: "blocked") {
    super(kind);
  }
}

/** What went wrong, in words a student understands. */
export function botErrorText(e: unknown): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You’re offline. Schoolmate needs the internet to answer: try again when you’re back online.";
  if (e instanceof BotError) return "I can’t help with that one. Try asking it a different way?";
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
