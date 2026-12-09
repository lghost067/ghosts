"use client";

/**
 * Client-side text extraction. Both libraries are loaded on demand, only in the browser,
 * so they never run during prerender and don't bloat the first page load.
 */
import { findDay, findTimeRange, hasUnitCode, SPAN, splitLine, type Grid } from "./parser";

export interface Extracted {
  grid: Grid;
  text: string; // human-readable dump for the "raw text" panel
}

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

/* ------------------------------------------------------------------ PDF */

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Cell {
  text: string;
  x0: number;
  x1: number;
}

function itemsToLines(items: Item[]) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const it of sorted) {
    const line = lines[lines.length - 1];
    const tol = Math.max(2, it.h * 0.45);
    if (line && Math.abs(line[0].y - it.y) <= tol) line.push(it);
    else lines.push([it]);
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x));
}

function lineToCells(line: Item[]): Cell[] {
  const cells: Cell[] = [];
  for (const it of line) {
    const prev = cells[cells.length - 1];
    const gap = prev ? it.x - prev.x1 : Infinity;
    if (prev && gap < Math.max(4, it.h * 0.9)) {
      prev.text += (gap > it.h * 0.15 && !prev.text.endsWith(" ") ? " " : "") + it.str;
      prev.x1 = Math.max(prev.x1, it.x + it.w);
    } else {
      cells.push({ text: it.str, x0: it.x, x1: it.x + it.w });
    }
  }
  return cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter((c) => c.text);
}

/** Two lines belong to different table rows if they both put a unit code or a label in the same column. */
function collides(a: string[], b: string[]) {
  // 2-letter "codes" (e.g. room "SC 104") are too ambiguous to split rows on.
  const key = (t: string) => !!t && (hasUnitCode(t, 3) || isHeaderCell(t) || findDay(t) !== null);
  return b.some((c, i) => key(c) && a[i] && a[i].split("\n").some(key));
}

const isHeaderCell = (t: string) => (findDay(t) !== null && t.length <= 12) || (!!findTimeRange(t) && t.length < 30) || /^\d{1,2}[:.]\d{2}/.test(t);

export async function extractPdf(file: File): Promise<Extracted> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE_PATH}/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;

  const grid: Grid = [];
  const textLines: string[] = [];
  let anchors: number[] | null = null; // x-centres of header columns, reused across pages

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const raw of content.items) {
      if (!("str" in raw) || !raw.str.trim()) continue;
      const [, , , d, x, y] = raw.transform as number[];
      items.push({ str: raw.str, x, y, w: raw.width, h: Math.abs(raw.height || d) || 10 });
    }

    // A "band" is one logical table row: a timetable cell often spans several text lines
    // (code, then venue), with the time label vertically centred between them.
    let band: { row: string[]; y: number } | null = null;
    const flush = () => {
      if (band) grid.push(band.row.map((c) => c.trim()));
      band = null;
    };

    for (const line of itemsToLines(items)) {
      const cells = lineToCells(line);
      if (!cells.length) continue;
      textLines.push(cells.map((c) => c.text).join("  |  "));

      const headerItems = line.filter((it) => isHeaderCell(it.str.trim()));
      const headerCells = headerItems.length >= 3 ? null : cells.filter((c) => isHeaderCell(c.text));
      if (headerItems.length >= 3 || (headerCells && headerCells.length >= 3)) {
        // A row of days or time slots: remember where each column sits.
        flush();
        const heads = headerItems.length >= 3 ? headerItems.map((it) => ({ text: it.str.trim(), x0: it.x, x1: it.x + it.w })) : headerCells!;
        anchors = heads.map((c) => (c.x0 + c.x1) / 2);
        const label = line.filter((it) => !isHeaderCell(it.str.trim())).map((it) => it.str.trim()).join(" ");
        grid.push([label, ...heads.map((c) => c.text)]);
        continue;
      }

      if (!anchors) {
        // No grid detected (yet): treat as free text, splitting on big gaps.
        grid.push(cells.length === 1 ? splitLine(cells[0].text) : cells.map((c) => c.text));
        continue;
      }

      const a = anchors;
      const firstGap = a.length > 1 ? a[1] - a[0] : 80;
      const row: string[] = new Array(a.length + 1).fill("");
      const lastX1: number[] = new Array(a.length + 1).fill(-Infinity);
      for (const it of line) {
        const centre = it.x + it.w / 2;
        let col = 0;
        if (centre > a[0] - firstGap / 2) {
          let best = Infinity;
          a.forEach((ax, i) => {
            const d = Math.abs(ax - centre);
            if (d < best) {
              best = d;
              col = i + 1;
            }
          });
        }
        const glue = row[col] && it.x - lastX1[col] > it.h * 0.15 ? " " : "";
        row[col] += glue + it.str;
        lastX1[col] = it.x + it.w;
      }
      const cleanRow = row.map((c) => c.replace(/\s+/g, " ").trim());
      const y = line[0].y;
      const h = Math.max(...line.map((it) => it.h));
      const current = band as { row: string[]; y: number } | null;
      if (current && current.y - y < h * 1.6 && !collides(current.row, cleanRow)) {
        cleanRow.forEach((c, i) => {
          if (c) current.row[i] = current.row[i] ? `${current.row[i]}\n${c}` : c;
        });
        current.y = y;
      } else {
        flush();
        band = { row: cleanRow, y };
      }
    }
    flush();
    textLines.push("");
  }
  await task.destroy();
  return { grid, text: textLines.join("\n").trim() };
}

/* ------------------------------------------------------------------ DOCX */

export async function extractDocx(file: File): Promise<Extracted> {
  const mammoth = (await import("mammoth")).default ?? (await import("mammoth"));
  const arrayBuffer = await file.arrayBuffer();
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer });
  const dom = new DOMParser().parseFromString(html, "text/html");

  const grid: Grid = [];
  const textLines: string[] = [];

  const cellText = (el: Element) =>
    Array.from(el.querySelectorAll("p")).length
      ? Array.from(el.querySelectorAll("p"))
          .map((p) => p.textContent?.trim() ?? "")
          .filter(Boolean)
          .join("\n")
      : (el.textContent ?? "").trim();

  const walk = (node: Element) => {
    for (const el of Array.from(node.children)) {
      if (el.tagName === "TABLE") {
        for (const tr of Array.from(el.querySelectorAll("tr"))) {
          const row: string[] = [];
          for (const td of Array.from(tr.children)) {
            row.push(cellText(td));
            const span = Number(td.getAttribute("colspan") || 1);
            for (let i = 1; i < span; i++) row.push(SPAN);
          }
          grid.push(row);
          textLines.push(row.filter((c) => c !== SPAN).map((c) => c.replace(/\n/g, " / ")).join("  |  "));
        }
        textLines.push("");
      } else if (/^(P|H\d|LI)$/.test(el.tagName)) {
        const t = (el.textContent ?? "").trim();
        if (t) {
          grid.push(splitLine(t));
          textLines.push(t);
        }
      } else {
        walk(el);
      }
    }
  };
  walk(dom.body);
  return { grid, text: textLines.join("\n").trim() };
}

export async function extractFile(file: File): Promise<Extracted> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return extractPdf(file);
  if (name.endsWith(".docx")) return extractDocx(file);
  if (name.endsWith(".txt") || name.endsWith(".csv") || file.type.startsWith("text/")) {
    const text = await file.text();
    const { textToGrid } = await import("./parser");
    return { grid: textToGrid(text), text };
  }
  throw new Error("Unsupported file. Use a .pdf, .docx, .txt or .csv timetable.");
}
