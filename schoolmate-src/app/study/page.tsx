"use client";

import { PageHeader } from "@/components/PageHeader";
import { StudyPage } from "@/components/study";

export default function Study() {
  return (
    <>
      <PageHeader title="Study planner" subtitle="A study timetable that fits around your classes. Make it yours." />
      <StudyPage />
    </>
  );
}
