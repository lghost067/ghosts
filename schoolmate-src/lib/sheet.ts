/**
 * Spreadsheets (Excel .xls / .xlsx) read into a plain grid of cells, with bold kept.
 * Bold matters: some exam timetables say "units in bold print are 11:00–1:00".
 * Pure TypeScript (no DOM), so the same code runs in the browser and in the Node tests.
 */

export interface SheetCell {
  text: string;
  bold: boolean;
}

export interface SheetGrid {
  name: string;
  /** rows[r][c]; empty cells are null. Ragged: rows only go as far as their last cell. */
  rows: (SheetCell | null)[][];
  /** Merged areas (0-based, inclusive). */
  merges: { r0: number; r1: number; c0: number; c1: number }[];
}

export function setCell(grid: SheetGrid, r: number, c: number, cell: SheetCell) {
  if (!cell.text.trim()) return;
  while (grid.rows.length <= r) grid.rows.push([]);
  const row = grid.rows[r];
  while (row.length <= c) row.push(null);
  row[c] = cell;
}

/* ---------------- numbers and dates (shared by both formats) */

/** Built-in Excel number formats that are dates or times. */
const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

export function isDateFormat(id: number, code: string | undefined) {
  if (BUILTIN_DATE_FORMATS.has(id)) return true;
  if (!code) return false;
  // Ignore quoted text, escapes and [colour]/[$-locale] sections, then look for date/time letters.
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "");
  return /[dmyhs]/i.test(bare) && !/^general$/i.test(bare.trim());
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An Excel serial date as yyyy-MM-dd (or "yyyy-MM-dd HH:mm", or just "HH:mm" for times). */
export function excelDateText(serial: number, date1904: boolean) {
  const days = Math.floor(serial);
  const frac = serial - days;
  let text = "";
  if (days > 0) {
    // 1900 system: serial 1 = 1900-01-01, with Excel's fake 29 Feb 1900 (serial 60).
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
    const d = new Date(base + (date1904 ? days : days > 59 ? days - 1 : days) * 864e5);
    text = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  if (frac > 1e-9) {
    const mins = Math.round(frac * 1440);
    const t = `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
    text = text ? `${text} ${t}` : t;
  }
  return text;
}

export function numberText(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e9) / 1e9);
}

/* ---------------- entry point */

/** Reads an Excel file (.xls or .xlsx) from its bytes. */
export async function readSpreadsheet(bytes: Uint8Array): Promise<SheetGrid[]> {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    const { readXls } = await import("./xls");
    return readXls(bytes);
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const { readXlsx } = await import("./xlsx");
    return readXlsx(bytes);
  }
  throw new Error("That doesn’t look like an Excel file. Use .xls or .xlsx (or a PDF / Word file).");
}
