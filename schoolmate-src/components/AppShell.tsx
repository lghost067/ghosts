"use client";

import { CalendarDays, GraduationCap, Home, Plus, Settings, ShieldCheck, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useData } from "@/lib/store";
import { cn } from "@/lib/utils";
import { EventEditorProvider, useEventEditor } from "./EventEditor";
import { Button } from "./ui";

const NAV = [
  { href: "/", label: "Today", icon: Home },
  { href: "/attendance", label: "Skips", icon: ShieldCheck },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/setup", label: "Setup", icon: SlidersHorizontal },
  { href: "/settings", label: "Settings", icon: Settings },
];

function useActive() {
  const path = (usePathname() || "/").replace(/\/+$/, "") || "/";
  return (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
}

export function AppShell({ children }: { children: ReactNode }) {
  const data = useData();
  const theme = data?.settings.theme;

  useEffect(() => {
    if (!theme) return;
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "light" ? "#fafafa" : "#09090b");
  }, [theme]);

  return (
    <EventEditorProvider>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-28 sm:px-6 md:pt-8 md:pb-12 lg:px-10">
            {data ? children : <Skeleton />}
          </main>
        </div>
        <BottomNav />
        <QuickAddFab />
      </div>
    </EventEditorProvider>
  );
}

function Sidebar() {
  const isActive = useActive();
  const data = useData();
  const openEditor = useEventEditor();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface/60 px-3 py-5 md:flex">
      <Link href="/" className="mb-6 flex items-center gap-2.5 px-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
          <GraduationCap size={18} />
        </span>
        <span>
          <span className="block text-[15px] leading-tight font-semibold tracking-tight">Schoolmate</span>
          <span className="block max-w-[150px] truncate text-xs text-faint">{data?.semester?.name ?? "No semester yet"}</span>
        </span>
      </Link>
      <Button variant="primary" size="md" className="mb-5 w-full" onClick={() => openEditor()} disabled={!data}>
        <Plus size={16} /> Quick add
      </Button>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition",
              isActive(href) ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
            )}
          >
            <Icon size={17} strokeWidth={isActive(href) ? 2.25 : 1.75} />
            {label === "Skips" ? "Attendance & Skips" : label}
          </Link>
        ))}
      </nav>
      <p className="mt-auto px-2 text-[11px] leading-relaxed text-faint">Saved on this device only. Back up from Settings.</p>
    </aside>
  );
}

function BottomNav() {
  const isActive = useActive();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <div className="mx-auto grid max-w-md grid-cols-5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[10.5px] font-medium transition", isActive(href) ? "text-fg" : "text-faint")}
          >
            <Icon size={20} strokeWidth={isActive(href) ? 2.25 : 1.75} />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

function QuickAddFab() {
  const openEditor = useEventEditor();
  const data = useData();
  if (!data) return null;
  return (
    <button
      type="button"
      aria-label="Quick add deadline"
      onClick={() => openEditor()}
      className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-fg shadow-lg shadow-black/40 transition active:scale-95 md:hidden"
    >
      <Plus size={22} />
    </button>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 rounded-lg bg-surface-2" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-36 rounded-xl bg-surface" />
        ))}
      </div>
      <div className="h-64 rounded-xl bg-surface" />
    </div>
  );
}
