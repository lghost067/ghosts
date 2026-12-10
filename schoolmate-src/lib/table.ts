/**
 * Table rebuilder.
 *
 * Timetables are tables, but a PDF only stores loose text plus the lines that draw the grid.
 * Reading it line by line chops a class box that spans several hour rows into pieces. Here we
 * rebuild the real cells (including merged ones) from the drawn borders, so every class box comes
 * out whole: which rows/columns it covers, and its lines of text in order (with bold kept).
 * Word files go through the same structure from their HTML tables (rowspan/colspan).
 */

export interface CellLine {
  text: string;
  bold: boolean;
}

export interface TableCell {
  r0: number;
  r1: number; // inclusive
  c0: number;
  c1: number; // inclusive
  lines: CellLine[];
}

export interface Table {
  rows: number;
  cols: number;
  cells: TableCell[];
}

/** A piece of text on a PDF page (PDF coordinates: y grows upwards, y = baseline). */
export interface TextPiece {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bold: boolean;
}

/** A straight border segment on the page. */
export interface Segment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const cellText = (c: TableCell) => c.lines.map((l) => l.text).join("\n");

/* ------------------------------------------------------------------ PDF geometry → tables */

const TOL = 2; // points

interface HLine {
  y: number;
  x0: number;
  x1: number;
}
interface VLine {
  x: number;
  y0: number;
  y1: number;
}

function cluster(values: number[], tol = TOL) {
  const sorted = [...values].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const v of sorted) {
    const g = groups[groups.length - 1];
    if (g && v - g[g.length - 1] <= tol) g.push(v);
    else groups.push([v]);
  }
  return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

const snap = (v: number, keys: number[]) => {
  let best = keys[0];
  for (const k of keys) if (Math.abs(k - v) < Math.abs(best - v)) best = k;
  return best;
};

/** Merge collinear, touching or overlapping segments that lie on the same line. */
function mergeRanges(ranges: [number, number][]) {
  const s = ranges.map(([a, b]) => (a <= b ? [a, b] : [b, a]) as [number, number]).sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + TOL) last[1] = Math.max(last[1], r[1]);
    else out.push([...r]);
  }
  return out;
}

const covered = (ranges: [number, number][], a: number, b: number) => {
  const lo = Math.min(a, b) + TOL;
  const hi = Math.max(a, b) - TOL;
  if (hi <= lo) return ranges.some(([p, q]) => p <= lo && q >= lo);
  let total = 0;
  for (const [p, q] of ranges) total += Math.max(0, Math.min(q, hi) - Math.max(p, lo));
  return total >= (hi - lo) * 0.6;
};

/**
 * Build tables from border segments and text pieces. Returns the tables found plus the text
 * pieces that sit outside any table (titles, footers…).
 */
export function tablesFromSegments(segments: Segment[], pieces: TextPiece[]): { tables: Table[]; outside: TextPiece[] } {
  const hs: HLine[] = [];
  const vs: VLine[] = [];
  for (const s of segments) {
    const dx = Math.abs(s.x1 - s.x0);
    const dy = Math.abs(s.y1 - s.y0);
    if (dy <= 1.5 && dx > 3) hs.push({ y: (s.y0 + s.y1) / 2, x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1) });
    else if (dx <= 1.5 && dy > 3) vs.push({ x: (s.x0 + s.x1) / 2, y0: Math.min(s.y0, s.y1), y1: Math.max(s.y0, s.y1) });
  }
  if (hs.length < 3 || vs.length < 3) return { tables: [], outside: pieces };

  const ys = cluster(hs.map((h) => h.y)).sort((a, b) => b - a); // top → bottom
  const xs = cluster(vs.map((v) => v.x)); // left → right
  const hBy = new Map<number, [number, number][]>();
  const vBy = new Map<number, [number, number][]>();
  for (const h of hs) {
    const k = snap(h.y, ys);
    hBy.set(k, [...(hBy.get(k) ?? []), [h.x0, h.x1]]);
  }
  for (const v of vs) {
    const k = snap(v.x, xs);
    vBy.set(k, [...(vBy.get(k) ?? []), [v.y0, v.y1]]);
  }
  for (const [k, r] of hBy) hBy.set(k, mergeRanges(r));
  for (const [k, r] of vBy) vBy.set(k, mergeRanges(r));
  const hasH = (y: number, xa: number, xb: number) => covered(hBy.get(y) ?? [], xa, xb);
  const hasV = (x: number, ya: number, yb: number) => covered(vBy.get(x) ?? [], ya, yb);

  // Elementary cells between consecutive lines; merge neighbours that have no border between them.
  const R = ys.length - 1;
  const C = xs.length - 1;
  if (R < 1 || C < 1) return { tables: [], outside: pieces };
  const parent = Array.from({ length: R * C }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => {
    parent[find(a)] = find(b);
  };
  // A band (row) is part of a table only if some vertical border crosses it.
  const rowActive = Array.from({ length: R }, (_, r) => xs.some((x) => hasV(x, ys[r + 1], ys[r])));
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      if (c + 1 < C && !hasV(xs[c + 1], ys[r + 1], ys[r])) join(r * C + c, r * C + c + 1);
      if (r + 1 < R && rowActive[r] && rowActive[r + 1] && !hasH(ys[r + 1], xs[c], xs[c + 1])) join(r * C + c, (r + 1) * C + c);
    }
  }

  // Split into separate tables at bands with no vertical borders.
  const tables: { r0: number; r1: number }[] = [];
  for (let r = 0; r < R; r++) {
    if (!rowActive[r]) continue;
    const last = tables[tables.length - 1];
    if (last && last.r1 === r - 1) last.r1 = r;
    else tables.push({ r0: r, r1: r });
  }

  const used = new Set<TextPiece>();
  const out: Table[] = [];
  for (const t of tables) {
    // Group elementary cells into merged regions.
    const regions = new Map<number, { r0: number; r1: number; c0: number; c1: number }>();
    for (let r = t.r0; r <= t.r1; r++) {
      for (let c = 0; c < C; c++) {
        const root = find(r * C + c);
        const reg = regions.get(root);
        if (!reg) regions.set(root, { r0: r, r1: r, c0: c, c1: c });
        else {
          reg.r0 = Math.min(reg.r0, r);
          reg.r1 = Math.max(reg.r1, r);
          reg.c0 = Math.min(reg.c0, c);
          reg.c1 = Math.max(reg.c1, c);
        }
      }
    }
    // Drop regions that aren't real cells (no left or top border: margins around a narrower table).
    const cells: TableCell[] = [];
    for (const reg of regions.values()) {
      const top = ys[reg.r0];
      const bottom = ys[reg.r1 + 1];
      const left = xs[reg.c0];
      const right = xs[reg.c1 + 1];
      if (!hasV(left, bottom, top) || !hasV(right, bottom, top) || !hasH(top, left, right) || !hasH(bottom, left, right)) continue;
      const inside = pieces.filter((p) => {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h * 0.3;
        return cx > left && cx < right && cy < top && cy > bottom;
      });
      inside.forEach((p) => used.add(p));
      cells.push({ r0: reg.r0 - t.r0, r1: reg.r1 - t.r0, c0: reg.c0, c1: reg.c1, lines: piecesToLines(inside) });
    }
    if (!cells.length) continue;
    // Trim empty leading columns (lattice columns that belong to other tables only).
    const minC = Math.min(...cells.map((c) => c.c0));
    const maxC = Math.max(...cells.map((c) => c.c1));
    cells.forEach((c) => {
      c.c0 -= minC;
      c.c1 -= minC;
    });
    cells.sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
    out.push({ rows: t.r1 - t.r0 + 1, cols: maxC - minC + 1, cells });
  }
  return { tables: out.filter((t) => t.rows >= 2 && t.cols >= 2), outside: pieces.filter((p) => !used.has(p)) };
}

/** Text pieces inside one cell → its lines, top to bottom, with words spaced properly. */
export function piecesToLines(pieces: TextPiece[]): CellLine[] {
  const sorted = [...pieces].filter((p) => p.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: TextPiece[][] = [];
  for (const p of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0].y - p.y) <= Math.max(1.5, p.h * 0.4)) line.push(p);
    else lines.push([p]);
  }
  return lines.map((l) => {
    l.sort((a, b) => a.x - b.x);
    let text = "";
    let lastEnd = -Infinity;
    let boldChars = 0;
    let chars = 0;
    for (const p of l) {
      const gap = p.x - lastEnd;
      if (text && !text.endsWith(" ") && !p.str.startsWith(" ") && gap > p.h * 0.12) text += " ";
      text += p.str;
      lastEnd = p.x + p.w;
      const n = p.str.trim().length;
      chars += n;
      if (p.bold) boldChars += n;
    }
    return { text: text.replace(/\s+/g, " ").trim(), bold: chars > 0 && boldChars / chars > 0.6 };
  });
}

/* ------------------------------------------------------------------ HTML (Word) tables */

/** An HTML <table> (from mammoth) → Table, honouring rowspan/colspan. */
export function tableFromHtml(table: HTMLTableElement): Table {
  const cells: TableCell[] = [];
  const taken: boolean[][] = [];
  const rows = Array.from(table.querySelectorAll("tr"));
  let cols = 0;
  rows.forEach((tr, r) => {
    let c = 0;
    for (const td of Array.from(tr.children)) {
      while (taken[r]?.[c]) c++;
      const rs = Math.max(1, Number(td.getAttribute("rowspan") || 1));
      const cs = Math.max(1, Number(td.getAttribute("colspan") || 1));
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) (taken[r + i] ??= [])[c + j] = true;
      cells.push({ r0: r, r1: r + rs - 1, c0: c, c1: c + cs - 1, lines: htmlCellLines(td) });
      c += cs;
      cols = Math.max(cols, c);
    }
  });
  return { rows: rows.length, cols, cells };
}

function htmlCellLines(td: Element): CellLine[] {
  const paras = Array.from(td.querySelectorAll("p"));
  const blocks = paras.length ? paras : [td];
  const out: CellLine[] = [];
  for (const p of blocks) {
    // A paragraph may contain <br>s: split on them.
    const parts = (p.innerHTML || "").split(/<br\s*\/?>/i);
    for (const part of parts) {
      const div = p.ownerDocument.createElement("div");
      div.innerHTML = part;
      const text = (div.textContent ?? "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const boldText = Array.from(div.querySelectorAll("strong, b"))
        .map((b) => b.textContent ?? "")
        .join("")
        .replace(/\s+/g, "");
      out.push({ text, bold: boldText.length / text.replace(/\s+/g, "").length > 0.6 });
    }
  }
  return out;
}

/** Fallback: flatten a table into the simple grid the line-based reader understands. */
export function tableToGrid(t: Table, SPAN: string): string[][] {
  const grid: string[][] = Array.from({ length: t.rows }, () => new Array(t.cols).fill(""));
  for (const c of t.cells) {
    grid[c.r0][c.c0] = cellText(c);
    for (let j = c.c0 + 1; j <= c.c1; j++) grid[c.r0][j] = SPAN;
  }
  return grid;
}

/* ------------------------------------------------------------------ PDF drawing ops → segments */

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: number[]): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The pdf.js operator codes we need (passed in so this file doesn't import pdf.js). */
export interface OpCodes {
  save: number;
  restore: number;
  transform: number;
  constructPath: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  endPath: number;
  fill: number;
  eoFill: number;
  stroke: number;
  closeStroke: number;
  fillStroke: number;
  eoFillStroke: number;
  closeFillStroke: number;
  closeEOFillStroke: number;
}

/**
 * Walk a page's drawing operations and return its straight lines in page coordinates.
 * Table borders come either as stroked lines/rectangles or as very thin filled rectangles.
 */
export function segmentsFromOps(fnArray: number[], argsArray: unknown[][], OPS: OpCodes): Segment[] {
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const segs: Segment[] = [];
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const fills = new Set([OPS.fill, OPS.eoFill]);

  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args as number[]);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm);
      if (Array.isArray(args?.[0])) ctm = mul(ctm, args[0] as number[]);
    } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
    else if (fn === OPS.constructPath) {
      const [paint, data] = args as [number, ArrayLike<number>[] | undefined];
      const d = data?.[0];
      if (!d || paint === OPS.endPath) return;
      // Decode into subpaths of points (0 moveTo, 1 lineTo, 2 curveTo, 3 quadraticCurveTo, 4 closePath).
      const subpaths: [number, number][][] = [];
      let cur: [number, number][] = [];
      for (let k = 0; k < d.length; ) {
        const c = d[k++];
        if (c === 0) {
          if (cur.length) subpaths.push(cur);
          cur = [apply(ctm, d[k++], d[k++])];
        } else if (c === 1) cur.push(apply(ctm, d[k++], d[k++]));
        else if (c === 2) {
          k += 4;
          cur.push(apply(ctm, d[k++], d[k++]));
        } else if (c === 3) {
          k += 2;
          cur.push(apply(ctm, d[k++], d[k++]));
        } else if (c === 4) {
          if (cur.length) cur.push(cur[0]);
        } else break;
      }
      if (cur.length) subpaths.push(cur);

      for (const sp of subpaths) {
        if (fills.has(paint)) {
          // A thin filled rectangle is a line.
          const xs = sp.map((p) => p[0]);
          const ys = sp.map((p) => p[1]);
          const x0 = Math.min(...xs);
          const x1 = Math.max(...xs);
          const y0 = Math.min(...ys);
          const y1 = Math.max(...ys);
          if (y1 - y0 <= 2.5 && x1 - x0 > 3) segs.push({ x0, y0: (y0 + y1) / 2, x1, y1: (y0 + y1) / 2 });
          else if (x1 - x0 <= 2.5 && y1 - y0 > 3) segs.push({ x0: (x0 + x1) / 2, y0, x1: (x0 + x1) / 2, y1 });
        } else if (strokes.has(paint)) {
          for (let k = 1; k < sp.length; k++) segs.push({ x0: sp[k - 1][0], y0: sp[k - 1][1], x1: sp[k][0], y1: sp[k][1] });
        }
      }
    }
  });
  return segs;
}
