"use client";

import { addMonths } from "date-fns";
import { CalendarRange, Check, GraduationCap, Sparkles, Trash2, UserRound } from "lucide-react";
import { useState } from "react";
import { ProfileGradesCard } from "@/components/grades";
import { PageHeader } from "@/components/PageHeader";
import { ProfileAvatar } from "@/components/profile";
import { ProgressRing } from "@/components/ProgressRing";
import { Button, Card, Field, Input, SectionTitle, Segmented, Select } from "@/components/ui";
import { createProfile, removeProfile, updateProfile } from "@/lib/actions";
import { useAccount } from "@/lib/account";
import { convertLength, courseEnd, courseYears, formatMonth, ordinal, profileSummary, TERM_LABEL } from "@/lib/profile";
import { useNow } from "@/lib/hooks";
import { courseProgress, formatMonths, pct } from "@/lib/progress";
import { useData } from "@/lib/store";
import type { Profile, TermSystem } from "@/lib/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function ProfilePage() {
  const data = useData()!;
  const p = data.profile;
  return (
    <>
      <PageHeader title="Profile" subtitle="All optional. No account needed." />
      <div className="mx-auto max-w-2xl space-y-5">{p ? <ProfileEditor p={p} /> : <NoProfile />}</div>
    </>
  );
}

function NoProfile() {
  return (
    <Card className="flex flex-col items-center px-6 py-10 text-center">
      <ProfileAvatar profile={null} size={56} />
      <h2 className="mt-4 text-lg font-semibold tracking-tight">Make Schoolmate yours</h2>
      <p className="mt-1 max-w-sm text-[13px] text-muted">
        Add your name, uni and course. Fill in as much or as little as you like, and remove it any time.
      </p>
      <ul className="mt-5 space-y-2 text-left text-[13px] text-muted">
        <li className="flex items-start gap-2">
          <Sparkles size={15} className="mt-0.5 shrink-0 text-accent" /> A greeting with your name on the Today screen
        </li>
        <li className="flex items-start gap-2">
          <GraduationCap size={15} className="mt-0.5 shrink-0 text-accent" /> Your uni, course and year in one place
        </li>
        <li className="flex items-start gap-2">
          <CalendarRange size={15} className="mt-0.5 shrink-0 text-accent" /> A course progress ring: how far through your degree you are
        </li>
      </ul>
      <Button variant="primary" className="mt-6" onClick={createProfile}>
        <UserRound size={15} /> Create profile
      </Button>
      <p className="mt-3 text-xs text-faint">Saved on this device. If you sign in, it’s backed up and synced too.</p>
    </Card>
  );
}

function ProfileEditor({ p }: { p: Profile }) {
  const a = useAccount();
  const summary = profileSummary(p);
  const accountName = a.user?.name?.trim();

  return (
    <>
      <Card className="flex items-center gap-4 p-5">
        <ProfileAvatar profile={p} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold tracking-tight">{p.name.trim() || "Your name"}</p>
          <p className="text-[13px] break-words text-muted">{summary || "Add your uni, course and year below"}</p>
        </div>
      </Card>

      <CourseProgressCard p={p} />

      <ProfileGradesCard />

      <Card className="space-y-4 p-5">
        <SectionTitle icon={<UserRound size={14} />}>About you</SectionTitle>
        <Field
          label="Name"
          hint={
            !p.name.trim() && accountName ? (
              <button type="button" className="text-accent hover:underline" onClick={() => updateProfile({ name: accountName })}>
                Use “{accountName}”
              </button>
            ) : (
              "what Schoolmate calls you"
            )
          }
        >
          <Input value={p.name} onChange={(e) => updateProfile({ name: e.target.value })} placeholder="e.g. Amani Otieno" autoComplete="name" maxLength={60} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="University">
            <Input value={p.university} onChange={(e) => updateProfile({ university: e.target.value })} placeholder="e.g. Nyiro Valley University" maxLength={80} />
          </Field>
          <Field label="Course">
            <Input value={p.course} onChange={(e) => updateProfile({ course: e.target.value })} placeholder="e.g. BSc Computer Science" maxLength={80} />
          </Field>
        </div>
        <Field label="Year of study">
          <Select value={p.yearOfStudy ?? ""} onChange={(e) => updateProfile({ yearOfStudy: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Not set</option>
            {[1, 2, 3, 4, 5, 6, 7].map((y) => (
              <option key={y} value={y}>
                {ordinal(y)} year
              </option>
            ))}
          </Select>
        </Field>
      </Card>

      <CourseCard p={p} />

      <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-1.5 text-xs text-faint">
          <Check size={13} className="text-ok" />
          {a.user ? "Saved as you type, and synced to your account." : "Saved on this device as you type."}
        </p>
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            if (confirm(`Remove your profile? Your name, uni, course and course dates are deleted${a.user ? " here and from your account" : " from this device"}. Your semester stays.`))
              removeProfile();
          }}
        >
          <Trash2 size={14} /> Remove profile
        </Button>
      </Card>
    </>
  );
}

/** How far through the whole course you are. Needs the course start and length from "Your course" below. */
function CourseProgressCard({ p }: { p: Profile }) {
  const now = useNow(60_000);
  const prog = courseProgress(p, now);
  if (!prog) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong p-4 text-[13px] text-muted">
        🎓 Add when your course started and how long it is (in <span className="font-medium text-fg">Your course</span> below) to see your course progress.
      </div>
    );
  }
  const termWord = TERM_LABEL[p.termSystem].replace(/s$/, "");
  const label =
    prog.state === "before"
      ? `Your course starts in ${prog.daysToStart} days`
      : prog.state === "after"
        ? "Course complete"
        : `${pct(prog.value)} of your course done, ${formatMonths(prog.monthsLeft)} to go`;
  return (
    <Card className="flex items-center gap-4 p-5">
      <ProgressRing value={prog.value} size={88} stroke={7} label={label}>
        {prog.state === "after" ? (
          <span className="text-2xl">🎓</span>
        ) : (
          <>
            <span className="text-xl font-semibold tabular-nums">{pct(prog.value, prog.state)}</span>
            <span className="mt-1 text-[10px] font-medium tracking-wide text-faint uppercase">{prog.state === "before" ? "soon" : "done"}</span>
          </>
        )}
      </ProgressRing>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Course progress</p>
        <p className="mt-0.5 text-[15px] font-semibold tracking-tight">
          {prog.state === "before"
            ? `Starts in ${prog.daysToStart} day${prog.daysToStart === 1 ? "" : "s"}`
            : prog.state === "after"
              ? "Course complete 🎉"
              : `${termWord} ${prog.term} of ${prog.termCount}`}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {formatMonth(prog.start)} → {formatMonth(addMonths(prog.endExclusive, -1))}
        </p>
        {prog.state === "during" && <p className="mt-0.5 text-xs text-faint">About {formatMonths(prog.monthsLeft)} to go</p>}
      </div>
    </Card>
  );
}

/** Course start (month + year) and length, counted the way the uni counts. */
function CourseCard({ p }: { p: Profile }) {
  const [sy, sm] = p.courseStart ? p.courseStart.split("-") : ["", ""];
  // A half-picked start (only the month, or only the year) lives here until both are picked.
  const [draft, setDraft] = useState({ month: sm, year: sy });
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 12 }, (_, i) => String(thisYear + 1 - i));
  if (sy && !years.includes(sy)) years.push(sy);

  const setStart = (month: string, year: string) => {
    setDraft({ month, year });
    updateProfile({ courseStart: month && year ? `${year}-${month}` : "" });
  };
  // Show the saved value unless a half-picked one is in progress.
  const month = p.courseStart ? sm : draft.month;
  const year = p.courseStart ? sy : draft.year;

  const unit = p.termSystem;
  const unitWord = TERM_LABEL[unit].toLowerCase();
  const lengths =
    unit === "years"
      ? Array.from({ length: 16 }, (_, i) => (i + 1) / 2)
      : Array.from({ length: unit === "semesters" ? 16 : 24 }, (_, i) => i + 1);
  if (p.courseLength && !lengths.includes(p.courseLength)) lengths.push(p.courseLength);
  lengths.sort((x, y) => x - y);

  const changeUnit = (next: TermSystem) => {
    if (next === unit) return;
    updateProfile({ termSystem: next, courseLength: p.courseLength ? convertLength(p.courseLength, unit, next) : null });
  };

  const yearsLong = courseYears(p);
  const end = courseEnd(p);

  return (
    <Card className="space-y-4 p-5">
      <SectionTitle icon={<GraduationCap size={14} />}>Your course</SectionTitle>
      <div>
        <span className="mb-1.5 block text-[13px] font-medium text-muted">Your uni counts in</span>
        <Segmented<TermSystem>
          value={unit}
          onChange={changeUnit}
          options={[
            { value: "semesters", label: "Semesters" },
            { value: "trimesters", label: "Trimesters" },
            { value: "years", label: "Years" },
          ]}
        />
        <p className="mt-1.5 text-xs text-faint">Most public unis use semesters (2 a year). Many private ones use trimesters (3 a year). Some courses just count in years.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-muted">Course started</span>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Select aria-label="Start month" value={month} onChange={(e) => setStart(e.target.value, year)}>
              <option value="">Month</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={String(i + 1).padStart(2, "0")}>
                  {m}
                </option>
              ))}
            </Select>
            <Select aria-label="Start year" value={year} onChange={(e) => setStart(month, e.target.value)} className="w-24">
              <option value="">Year</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Field label="Course length">
          <Select value={p.courseLength ?? ""} onChange={(e) => updateProfile({ courseLength: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Not set</option>
            {lengths.map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? unitWord.replace(/s$/, "") : unitWord}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <p className="text-xs leading-relaxed text-faint">
        {end && yearsLong
          ? `That’s about ${fmtYears(yearsLong)}, so you’d finish around ${formatMonth(end)}.`
          : "Add when you started and how long the course is to see when you’d finish."}
      </p>
    </Card>
  );
}

function fmtYears(y: number) {
  const r = Math.round(y * 2) / 2;
  return `${r} year${r === 1 ? "" : "s"}`;
}
