"use client";

import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { BreaksEditor } from "@/components/setup/BreaksEditor";
import { EventsEditor } from "@/components/setup/EventsEditor";
import { SemesterForm } from "@/components/setup/SemesterForm";
import { TimetableEditor } from "@/components/setup/TimetableEditor";
import { TimetableImport } from "@/components/setup/TimetableImport";
import { UnitsEditor } from "@/components/setup/UnitsEditor";
import { Button } from "@/components/ui";
import { useData } from "@/lib/store";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "semester", label: "Semester & breaks" },
  { id: "timetable", label: "Timetable" },
  { id: "units", label: "Units" },
  { id: "events", label: "Deadlines" },
] as const;
type Step = (typeof STEPS)[number]["id"];

export default function SetupPage() {
  const data = useData()!;
  const [step, setStep] = useState<Step>(() => {
    const s = new URLSearchParams(window.location.search).get("step");
    return STEPS.some((x) => x.id === s) ? (s as Step) : "semester";
  });
  const go = (s: Step) => {
    setStep(s);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const done: Record<Step, boolean> = {
    semester: !!data.semester,
    units: data.units.length > 0,
    timetable: data.timetable.length > 0,
    events: data.events.length > 0,
  };
  const idx = STEPS.findIndex((s) => s.id === step);
  const next = STEPS[idx + 1];

  return (
    <>
      <PageHeader title="Semester setup" subtitle="Set it once, then let Schoolmate keep count." />

      <ol className="scrollbar-thin -mx-4 mb-6 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex-1">
            <button
              type="button"
              onClick={() => go(s.id)}
              className={cn(
                "flex w-full min-w-[110px] items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px] font-medium transition",
                step === s.id ? "border-accent/50 bg-accent/[0.07] text-fg" : "border-line text-muted hover:text-fg"
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums",
                  done[s.id] ? "bg-ok/20 text-ok" : step === s.id ? "bg-accent text-accent-fg" : "bg-surface-3"
                )}
              >
                {done[s.id] ? <Check size={12} strokeWidth={3} /> : i + 1}
              </span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>

      <div className="space-y-5">
        {step === "semester" && (
          <>
            <SemesterForm />
            <BreaksEditor />
          </>
        )}
        {step === "units" && (
          <>
            {data.units.length > 0 && data.timetable.length > 0 && (
              <p className="text-[13px] text-muted">Pulled from your timetable. Fix any names, add missing lecturers and pick colours.</p>
            )}
            <UnitsEditor />
          </>
        )}
        {step === "timetable" && (
          <>
            <TimetableImport onNext={() => go("units")} />
            <TimetableEditor />
          </>
        )}
        {step === "events" && <EventsEditor />}
      </div>

      <div className="mt-6 flex justify-end">
        {next ? (
          <Button variant="secondary" onClick={() => go(next.id)}>
            Next: {next.label} <ArrowRight size={15} />
          </Button>
        ) : (
          <Link href="/">
            <Button variant="primary">
              All set — go to Today <ArrowRight size={15} />
            </Button>
          </Link>
        )}
      </div>
    </>
  );
}
