"use client";

import { ArrowUp, Sparkles, Trash2, X } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useAccount } from "@/lib/account";
import { askBot, botConfigured, botDebug, botErrorCode, botErrorText, errorDetail, warmUpBot, type BotTiming, countMessage, DAILY_LIMIT, isFakeBot, loadChat, saveChat, setSharing, sharingOn, usedToday, type BotMessage } from "@/lib/bot";
import { botContext } from "@/lib/botContext";
import { getData, useData } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Button, Checkbox } from "./ui";

/** When a message was sent (kept outside render, so components stay pure). */
const stamp = () => Date.now();

const SUGGESTIONS = ["How do skips work here?", "Help me plan my study week", "What should I focus on this week?", "How do I import my timetable?"];

/** The glowing "Ask Schoolmate" button and its chat. Shown once the app has loaded, if the bot is set up. */
export function BotLauncher() {
  const data = useData();
  const [open, setOpen] = useState(false);
  // ?botdebug=1 / ?botmodel=… are read (and remembered) as the app opens.
  useEffect(() => void botDebug(), []);
  // Data only loads in the browser, where the config (and a test's fake bot) can be checked.
  if (!data || !botConfigured()) return null;
  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask Schoolmate"
          className={cn(
            "sm-bot-glow fixed right-4 bottom-[calc(8.25rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-1.5 rounded-full px-3.5 py-2.5 text-[13px] font-semibold text-[#0b0b12] transition active:scale-95",
            "bg-[linear-gradient(135deg,#a5a5ff,#8b8bff_45%,#c084fc)] md:right-6 md:bottom-6"
          )}
        >
          <Sparkles size={16} /> Ask Schoolmate
        </button>
      )}
      {open && <BotPanel onClose={() => setOpen(false)} />}
    </>
  );
}

function BotPanel({ onClose }: { onClose: () => void }) {
  const account = useAccount();
  const fake = isFakeBot();
  const uid = fake ? "test" : (account.user?.uid ?? null);
  const [debugOn] = useState(() => botDebug().on);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schoolmate chat"
      className={cn(
        "animate-pop fixed inset-x-0 top-[8dvh] bottom-0 z-50 flex flex-col rounded-t-2xl border border-line-strong bg-surface shadow-2xl",
        "md:inset-x-auto md:top-auto md:right-6 md:bottom-6 md:h-[min(640px,calc(100dvh-3rem))] md:w-[400px] md:rounded-2xl"
      )}
    >
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[linear-gradient(135deg,#a5a5ff,#c084fc)] text-[#0b0b12]">
          <Sparkles size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-tight font-semibold">
            Schoolmate {debugOn && <span className="ml-1 rounded bg-warn/15 px-1 py-0.5 font-mono text-[10px] font-medium text-warn">debug</span>}
          </p>
          <p className="text-xs text-faint">Study tips and help with the app</p>
        </div>
        {uid && <ClearButton uid={uid} />}
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close chat">
          <X size={16} />
        </Button>
      </div>
      {!account.ready && !fake ? (
        <div className="flex-1" />
      ) : uid ? (
        <Chat key={uid} uid={uid} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Sparkles size={20} />
          </span>
          <p className="font-semibold">Sign in to chat with Schoolmate</p>
          <p className="text-[13px] text-muted">Ask for study tips or how anything in the app works. Signing in keeps the bot from being spammed, so it stays free.</p>
          <Link href="/account" onClick={onClose}>
            <Button variant="primary">Sign in</Button>
          </Link>
        </div>
      )}
    </div>
  );
}

/** Clearing the chat lives in the header; it tells the open chat through a storage event. */
function ClearButton({ uid }: { uid: string }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Clear chat"
      title="Clear chat"
      onClick={() => {
        if (!confirm("Clear this chat?")) return;
        saveChat(uid, []);
        window.dispatchEvent(new Event("schoolmate:bot-clear"));
      }}
    >
      <Trash2 size={15} />
    </Button>
  );
}

function Chat({ uid }: { uid: string }) {
  const [messages, setMessages] = useState<BotMessage[]>(() => loadChat(uid));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; code: string; detail: string } | null>(null);
  const [share, setShare] = useState(sharingOn);
  const [used, setUsed] = useState(() => usedToday(uid));
  const [debug] = useState(() => botDebug());
  const scroller = useRef<HTMLDivElement>(null);
  // Opening the chat (signed in) gets the AI ready before the first question.
  useEffect(() => warmUpBot(), []);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const left = DAILY_LIMIT - used;

  useEffect(() => {
    const clear = () => {
      setMessages([]);
      setError(null);
    };
    window.addEventListener("schoolmate:bot-clear", clear);
    return () => window.removeEventListener("schoolmate:bot-clear", clear);
  }, []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, error]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || busy || left <= 0) return;
    setInput("");
    setError(null);
    setBusy(true);
    countMessage(uid);
    setUsed(usedToday(uid));
    const history = messages;
    const mine: BotMessage = { role: "user", text: q, at: stamp() };
    let answer = "";
    const timing: BotTiming = { model: "" };
    setMessages([...history, mine, { role: "model", text: "", at: stamp() }]);
    try {
      for await (const piece of askBot(history, q, share ? botContext(getData(), new Date()) : null, timing)) {
        answer += piece;
        setMessages([...history, mine, { role: "model", text: answer, at: stamp() }]);
      }
      const done = [...history, mine, { role: "model" as const, text: answer.trim() || "…", at: stamp(), timing: { ...timing } }];
      setMessages(done);
      saveChat(uid, done);
    } catch (e) {
      // Keep the question (so it can be sent again) but not an empty answer.
      const kept = answer ? [...history, mine, { role: "model" as const, text: answer, at: stamp() }] : [...history, mine];
      setMessages(kept);
      saveChat(uid, kept);
      setError({ text: botErrorText(e), code: botErrorCode(e), detail: errorDetail(e) });
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  return (
    <>
      <div ref={scroller} className="scrollbar-thin flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="rounded-2xl rounded-tl-md bg-surface-2 px-3.5 py-2.5 text-[14px] leading-relaxed">
              Hey 👋 I’m Schoolmate. Ask me how anything in the app works, or for help planning your studies, CATs and deadlines.
            </div>
            <p className="px-1 text-xs text-faint">Your questions go to Google’s Gemini to be answered. Don’t share passwords or anything private.</p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  disabled={busy || left <= 0}
                  className="rounded-full border border-line-strong px-3 py-1.5 text-[12.5px] text-muted transition hover:border-accent/50 hover:text-fg disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-tr-md bg-accent px-3.5 py-2 text-[14px] whitespace-pre-wrap text-accent-fg">
              {m.text}
            </div>
          ) : (
            <div key={i} data-bot-answer className="max-w-[92%] rounded-2xl rounded-tl-md bg-surface-2 px-3.5 py-2.5 text-[14px] leading-relaxed">
              {m.text ? <RichText text={m.text} /> : <Typing />}
              {debug.on && m.timing && (
                <p data-bot-timing className="mt-1.5 font-mono text-[10.5px] text-faint">
                  {[
                    m.timing.model,
                    m.timing.pass !== undefined && `pass ${m.timing.pass}s${m.timing.passError ? " FAILED" : ""}`,
                    m.timing.connected !== undefined && `connected ${m.timing.connected}s`,
                    m.timing.firstWords !== undefined && `first words ${m.timing.firstWords}s`,
                    m.timing.done !== undefined && `done ${m.timing.done}s`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {m.timing.passError && <span className="mt-0.5 block break-words text-bad/80">pass: {m.timing.passError}</span>}
                </p>
              )}
            </div>
          )
        )}
        {error && (
          <div data-bot-error className="rounded-lg bg-bad/10 px-3 py-2 text-[13px] text-bad">
            {error.text}
            <span className="mt-0.5 block font-mono text-[10.5px] text-bad/70">{error.code}</span>
            {debug.on && <span className="mt-1 block font-mono text-[10.5px] break-words text-bad/70">{error.detail}</span>}
          </div>
        )}
      </div>

      <div className="border-t border-line px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <label className="mb-2 flex cursor-pointer items-start gap-2 px-1 text-[12px] text-muted">
          <span className="mt-px">
            <Checkbox
              checked={share}
              onChange={() => {
                setShare(!share);
                setSharing(!share);
              }}
              label="Let Schoolmate see my timetable, skips and deadlines"
            />
          </span>
          <span>
            Let Schoolmate see my timetable, skips and deadlines{" "}
            <span className="text-faint">(sent with your questions for better advice; no lecturer names or venues)</span>
          </span>
        </label>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            maxLength={1000}
            disabled={left <= 0}
            placeholder={left <= 0 ? "That’s all for today. Back tomorrow 🌙" : "Ask Schoolmate…"}
            aria-label="Message"
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-xl border border-line-strong bg-surface-2 px-3 py-2.5 text-[14px] outline-none placeholder:text-faint focus:border-accent/70 focus:ring-2 focus:ring-accent/20 disabled:opacity-60"
            style={{ height: Math.min(128, 40 + 20 * (input.split("\n").length - 1)) }}
          />
          <Button type="submit" variant="primary" size="icon" aria-label="Send" disabled={busy || !input.trim() || left <= 0} className="h-10 w-10 rounded-xl">
            <ArrowUp size={18} />
          </Button>
        </form>
        {left <= 5 && <p className="mt-1.5 px-1 text-[11.5px] text-faint">{left > 0 ? `${left} of ${DAILY_LIMIT} messages left today` : `You’ve used today’s ${DAILY_LIMIT} messages. They reset at midnight.`}</p>}
      </div>
    </>
  );
}

/** Dots, then a word after a few seconds so a slow answer doesn't look frozen. */
function Typing() {
  const [waited, setWaited] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setWaited(1), 4_000);
    const b = setTimeout(() => setWaited(2), 15_000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  return (
    <span className="flex h-5 items-center gap-2" aria-label="Schoolmate is typing">
      <span className="flex items-center gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted" style={{ animationDelay: `${i * 150}ms` }} />
        ))}
      </span>
      {waited > 0 && <span className="text-xs text-faint">{waited === 1 ? "Thinking…" : "Still working on it…"}</span>}
    </span>
  );
}

/** **bold**, `code` and *italics* inside a line. */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={m.index}>{m[1]}</strong>);
    else if (m[2] !== undefined)
      out.push(
        <code key={m.index} className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[12.5px]">
          {m[2]}
        </code>
      );
    else out.push(<em key={m.index}>{m[3]}</em>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The bot's answers: paragraphs, bullet and numbered lists, bold lines for headings. No HTML is ever injected. */
export function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(
      <Tag key={blocks.length} className={cn("space-y-0.5 pl-5", list.ordered ? "list-decimal" : "list-disc")}>
        {list.items.map((it, i) => (
          <li key={i}>{inline(it)}</li>
        ))}
      </Tag>
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const num = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || num) {
      const ordered = !!num;
      if (list && list.ordered !== ordered) flush();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? num)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    blocks.push(
      <p key={blocks.length} className={heading ? "font-semibold" : undefined}>
        {inline(heading ? heading[1] : line)}
      </p>
    );
  }
  flush();
  return <div className="space-y-2">{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}
