"use client";

import { GradesPage } from "@/components/grades";
import { PageHeader } from "@/components/PageHeader";

export default function Grades() {
  return (
    <>
      <PageHeader title="Grades" subtitle="Your marks, your mean or GPA, and your class. No account needed." />
      <div className="mx-auto max-w-2xl">
        <GradesPage />
      </div>
    </>
  );
}
