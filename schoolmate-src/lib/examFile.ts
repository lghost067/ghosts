"use client";

/** Reads an exam timetable file (Excel, PDF or Word) into grids for lib/exams.ts. Browser only. */
import { tablesToGrids } from "./exams";
import type { SheetGrid } from "./sheet";

export async function readExamFile(file: File): Promise<SheetGrid[]> {
  const name = file.name.toLowerCase();
  if (/\.(xls|xlsx|xlsm)$/.test(name) || /spreadsheet|excel/.test(file.type)) {
    const { readSpreadsheet } = await import("./sheet");
    return readSpreadsheet(new Uint8Array(await file.arrayBuffer()));
  }
  if (name.endsWith(".pdf") || name.endsWith(".docx") || file.type === "application/pdf") {
    const { extractFile } = await import("./extract");
    const out = await extractFile(file);
    if (!out.tables.length) throw new Error("Couldn’t find a table in that file. Exam timetables need to be tables (Excel works best).");
    return tablesToGrids(out.tables);
  }
  if (/\.(jpe?g|png|heic|webp)$/.test(name) || file.type.startsWith("image/")) {
    throw new Error("Photos and screenshots can’t be read. Use the Excel, PDF or Word file the uni sent (or add your exams by hand).");
  }
  throw new Error("Unsupported file. Use an Excel (.xls/.xlsx), PDF or Word (.docx) exam timetable.");
}
