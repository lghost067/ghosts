"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";
import { initials, profileSummary } from "@/lib/profile";
import { useData } from "@/lib/store";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Your initials in a circle, or a person icon when there's no name yet. */
export function ProfileAvatar({ profile, size = 28, className }: { profile: Profile | null; size?: number; className?: string }) {
  const text = initials(profile);
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold",
        text ? "bg-accent text-accent-fg" : "border border-dashed border-line-strong text-muted",
        className
      )}
      style={{ width: size, height: size, fontSize: size * (text.length > 1 ? 0.36 : 0.44) }}
      aria-hidden
    >
      {text || <UserRound size={Math.round(size * 0.5)} />}
    </span>
  );
}

/** Sidebar and Settings: a link to the profile page that shows who you are (or invites you to make a profile). */
export function ProfileLink({ variant = "chip" }: { variant?: "chip" | "card" }) {
  const data = useData();
  const p = data?.profile ?? null;
  const title = p ? p.name.trim() || "Your profile" : "Make a profile";
  const sub = p ? profileSummary(p) || "Add your uni, course and year" : "Optional, no account needed";
  return (
    <Link
      href="/profile"
      className={cn(
        "flex items-center gap-2.5 transition",
        variant === "chip" ? "rounded-lg px-2 py-2 hover:bg-surface-2" : "mb-3 gap-3 rounded-xl border border-line bg-surface p-4 hover:border-line-strong"
      )}
    >
      <ProfileAvatar profile={p} size={variant === "chip" ? 28 : 36} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-medium", variant === "chip" ? "text-[13px]" : "text-sm")}>{title}</span>
        <span className={cn("block truncate text-muted", variant === "chip" ? "text-[11px]" : "text-xs")}>{sub}</span>
      </span>
      {variant === "card" && <span className="text-sm text-muted">→</span>}
    </Link>
  );
}
