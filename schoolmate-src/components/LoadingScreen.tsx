"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { currentJobs, subscribeLoader, useLoaderJobs, type LoaderKind } from "@/lib/loader";
import { cn } from "@/lib/utils";

/**
 * The loading screen: a boy with a backpack running along the progress bar to school.
 *
 * It shows only for real waits, plus a short "good morning" run on the first open of each day:
 * - "boot": the app's code is still downloading (first visit, slow network). This part is in the
 *   prerendered HTML and fades in only after ~0.4s, so fast opens never see it.
 * - "daily": first open of the day, ~1.5s. Tap to skip.
 * - "signin" / "import": while lib/loader.ts has jobs running.
 * Once visible it stays at least ~1s, so it never just flashes.
 */

const LINES = [
  "Organising your semester so you don’t have to",
  "Confirming if the class has bounced",
  "Recovering from last night’s all-nighter",
  "Calculating how many skips you have left",
  "Mentally preparing for an awkward late entrance",
];
const FIRST_LINE: Record<LoaderKind | "boot" | "daily", number> = { boot: 0, daily: 0, signin: 1, import: 0 };

const INTRO_KEY = "schoolmate:intro-day";
const BOOT_FADE_IN_MS = 400; // matches .sm-boot in globals.css
const MIN_VISIBLE_MS = 1000;
const FINISH_MS = 450;
const FADE_MS = 250;

type Phase = "hidden" | "creep" | "intro" | "finish" | "fade";

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** First open today? Marks today as seen. */
function takeDailyIntro() {
  try {
    if (localStorage.getItem(INTRO_KEY) === todayKey()) return false;
    localStorage.setItem(INTRO_KEY, todayKey());
    return true;
  } catch {
    return false;
  }
}

export function LoadingScreen({ booting }: { booting: boolean }) {
  const jobs = useLoaderJobs();
  const [phase, setPhaseState] = useState<Phase>(booting ? "creep" : "hidden");
  const [kind, setKindState] = useState<LoaderKind | "boot" | "daily">("boot");
  const [line, setLine] = useState(0);
  const [finishFrom, setFinishFrom] = useState<number | null>(null);
  const [fadeIn, setFadeIn] = useState(false); // fresh shows fade in; the boot screen already did
  const fillRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const shownAt = useRef(0); // performance.now() when it became visible
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const bootDone = useRef(false);
  // Mirrors of the state for callbacks (jobs can start and finish between renders).
  const phaseRef = useRef<Phase>(phase);
  const kindRef = useRef(kind);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);
  const setKind = useCallback((k: LoaderKind | "boot" | "daily") => {
    kindRef.current = k;
    setKindState(k);
  }, []);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /** Run the rest of the way to school from wherever he is now, then fade out. */
  const finish = useCallback(
    (ms = FINISH_MS) => {
      const fill = fillRef.current;
      const track = trackRef.current;
      const from = fill && track && track.offsetWidth ? (fill.offsetWidth / track.offsetWidth) * 100 : 0;
      setFinishFrom(from);
      setPhase("finish");
      // Next frame: let the bar sit at `from`, then transition to 100%.
      requestAnimationFrame(() => requestAnimationFrame(() => setFinishFrom(100)));
      later(() => setPhase("fade"), ms + 30);
      later(() => {
        setPhase("hidden");
        setFinishFrom(null);
      }, ms + 30 + FADE_MS);
    },
    [later, setPhase]
  );

  // After the app's code has loaded: was the boot screen visible? Is it the first open today?
  // This runs once, right after hydration, and must decide before the first paint (a layout effect),
  // or a boot screen that never appeared would flash for a frame. So state is set here on purpose.
  useLayoutEffect(() => {
    if (booting || bootDone.current) return;
    bootDone.current = true;
    const visibleFor = performance.now() - BOOT_FADE_IN_MS;
    const daily = takeDailyIntro();
    if (visibleFor > 0) {
      // He's already running: let him reach school (a bit slower on the daily run).
      // (kind stays "boot" until then, so the jobs listener below leaves it alone.)
      shownAt.current = performance.now() - visibleFor;
      later(() => {
        setKind(daily ? "daily" : "boot");
        finish(daily ? 1100 : FINISH_MS);
      }, Math.max(0, MIN_VISIBLE_MS - visibleFor));
    } else if (daily) {
      shownAt.current = performance.now();
      kindRef.current = "daily";
      phaseRef.current = "intro";
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time handoff from the prerendered screen, before paint
      setKindState("daily");
      setLine(Math.floor(Math.random() * LINES.length));
      setFadeIn(true);
      setPhaseState("intro");
    } else {
      phaseRef.current = "hidden";
      setPhaseState("hidden");
    }
  }, [booting, finish, later, setKind]);

  // Sign-in and import: run while jobs are pending, at least ~1s in total.
  useEffect(() => {
    if (booting) return;
    const onJobs = () => {
      const pending = currentJobs();
      if (pending.length && (phaseRef.current === "hidden" || phaseRef.current === "fade")) {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        shownAt.current = performance.now();
        setKind(pending[0].kind);
        setLine(FIRST_LINE[pending[0].kind]);
        setFinishFrom(null);
        setFadeIn(true);
        setPhase("creep");
      } else if (!pending.length && phaseRef.current === "creep" && kindRef.current !== "boot") {
        later(() => finish(), Math.max(0, MIN_VISIBLE_MS - (performance.now() - shownAt.current)));
      }
    };
    onJobs();
    return subscribeLoader(onJobs);
  }, [booting, finish, later, setKind, setPhase]);

  // A new line every ~2.2s while he runs.
  useEffect(() => {
    if (phase !== "creep") return;
    const id = setInterval(() => setLine((l) => (l + 1) % LINES.length), 2200);
    return () => clearInterval(id);
  }, [phase]);

  if (phase === "hidden") return null;

  const busy = jobs.length > 0;
  const canSkip = !busy && !booting;
  const fillStyle = finishFrom !== null ? { width: `${finishFrom}%`, transition: finishFrom === 100 ? `width ${FINISH_MS}ms ease-in-out` : "none" } : undefined;

  return (
    <div
      className={cn(
        "fixed inset-0 z-[70] flex flex-col items-center justify-center gap-7 bg-bg px-8 transition-opacity duration-200",
        booting && "sm-boot",
        fadeIn && "sm-fade",
        phase === "fade" && "pointer-events-none opacity-0"
      )}
      role="status"
      aria-live="polite"
      aria-busy={phase !== "fade"}
      data-kind={kind}
      onClick={() => canSkip && (phase === "intro" || phase === "creep") && finish(250)}
    >
      {/* mr: the school hangs ~38px past the bar's end, so this keeps the whole scene centred. */}
      <div className="relative mr-[38px] w-[min(300px,72vw)] pt-[72px]">
        <div ref={trackRef} className="relative h-1.5 rounded-full bg-surface-3">
          <div
            ref={fillRef}
            className={cn(
              "absolute inset-y-0 left-0 rounded-full bg-accent",
              finishFrom === null && phase === "creep" && "sm-creep",
              finishFrom === null && phase === "intro" && "sm-intro"
            )}
            style={fillStyle}
            onAnimationEnd={(e) => e.target === e.currentTarget && phase === "intro" && finish(1)}
          >
            <Runner />
          </div>
        </div>
        {/* After the bar, so it's drawn on top: the bar ends at the door and he runs inside. */}
        <School />
      </div>
      <p key={line} className="animate-pop max-w-[20rem] text-center text-sm text-balance text-muted">
        {LINES[line]}…
      </p>
      <p className={cn("text-[11px] text-faint", !canSkip && "invisible")}>Tap to skip</p>
    </div>
  );
}

/** The boy: original 2D drawing, facing right, with a backpack. Legs and arms swing, the body bobs. */
function Runner() {
  return (
    <svg viewBox="0 0 40 48" width="34" height="41" className="sm-runner absolute bottom-[3px] -right-[17px]" aria-hidden>
      <g className="sm-bob">
        {/* back leg + arm */}
        <g className="sm-leg sm-b" style={{ transformOrigin: "20px 30px" }}>
          <line x1="20" y1="30" x2="20" y2="42" stroke="#334155" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="18" y="41.5" width="7" height="3.2" rx="1.6" fill="#cbd5e1" />
        </g>
        <g className="sm-arm sm-a" style={{ transformOrigin: "21px 19px" }}>
          <line x1="21" y1="19" x2="21" y2="28" stroke="var(--accent)" strokeWidth="3.6" strokeLinecap="round" opacity="0.75" />
          <circle cx="21" cy="29.5" r="1.9" fill="#8b5a3c" />
        </g>
        {/* backpack */}
        <rect x="7.5" y="16.5" width="8.5" height="12.5" rx="3" fill="#f59e0b" />
        <rect x="9" y="22" width="5.5" height="4" rx="1.3" fill="#d97706" />
        {/* body (hoodie) */}
        <rect x="14" y="15.5" width="13" height="16.5" rx="5.5" fill="var(--accent)" />
        <line x1="15.5" y1="17.5" x2="19.5" y2="26" stroke="#b45309" strokeWidth="1.6" strokeLinecap="round" />
        {/* front leg + arm */}
        <g className="sm-leg sm-a" style={{ transformOrigin: "20px 30px" }}>
          <line x1="20" y1="30" x2="20" y2="42" stroke="#475569" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="18" y="41.5" width="7" height="3.2" rx="1.6" fill="#e2e8f0" />
        </g>
        <g className="sm-arm sm-b" style={{ transformOrigin: "21px 19px" }}>
          <line x1="21" y1="19" x2="21" y2="28" stroke="var(--accent)" strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="21" cy="29.5" r="1.9" fill="#9a6644" />
        </g>
        {/* head */}
        <circle cx="21.5" cy="9.5" r="6.3" fill="#9a6644" />
        <path d="M15.3 9 a6.3 6.3 0 0 1 12.4 -1.2 q-3.4 -1.6 -6.6 -1.2 q-3.2 .5 -5.8 2.4z" fill="#1f2937" />
        <circle cx="24.6" cy="9.6" r="0.95" fill="#111827" />
        <path d="M23.4 12.4 q1.3 .9 2.6 0" stroke="#111827" strokeWidth="0.8" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** The school at the end of the track: original drawing, with a waving flag. */
function School() {
  return (
    // Big enough that its roof hides him once he's through the door (the bar ends at the door).
    <svg viewBox="0 0 64 56" width="76" height="66.5" className="absolute right-[-38px] bottom-[-1px]" aria-hidden>
      <line x1="32" y1="1" x2="32" y2="13" stroke="var(--muted)" strokeWidth="1.2" />
      <path className="sm-flag" d="M32.6 1.5 h9 l-2.4 2.6 2.4 2.6 h-9z" fill="#ef4444" style={{ transformOrigin: "32.6px 4px" }} />
      <polygon points="3,25 32,11 61,25" fill="#e2725b" />
      <rect x="8" y="25" width="48" height="31" fill="var(--surface-2)" stroke="var(--line-strong)" strokeWidth="1" />
      <rect x="13" y="30" width="7" height="6" rx="1" fill="#fbbf24" opacity="0.9" />
      <rect x="44" y="30" width="7" height="6" rx="1" fill="#fbbf24" opacity="0.9" />
      <rect x="13" y="42" width="7" height="6" rx="1" fill="#fbbf24" opacity="0.6" />
      <rect x="44" y="42" width="7" height="6" rx="1" fill="#fbbf24" opacity="0.6" />
      <rect x="26.5" y="39" width="11" height="17" rx="1.5" fill="var(--accent)" />
      <circle cx="35" cy="48" r="0.9" fill="var(--bg)" />
    </svg>
  );
}
