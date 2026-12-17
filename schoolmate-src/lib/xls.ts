/**
 * A small reader for old Excel files (.xls, BIFF8, Excel 97–2003). Only what a timetable needs:
 * cell text (strings, numbers, dates, formula results), bold, and merged cells.
 *
 * An .xls file is a "compound file" (a little file system: sectors, a FAT, a directory) holding a
 * "Workbook" stream, which is a list of BIFF records. Written from the published specs
 * ([MS-CFB] and [MS-XLS]) instead of pulling in a big spreadsheet library.
 */
import { excelDateText, isDateFormat, numberText, setCell, type SheetGrid } from "./sheet";

const END_OF_CHAIN = 0xfffffffe;
const FREE = 0xffffffff;

/* ---------------- compound file → the Workbook stream */

function readCompoundStream(buf: Uint8Array, wanted: string[]): Uint8Array {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const sectorSize = 1 << dv.getUint16(0x1e, true);
  const miniSectorSize = 1 << dv.getUint16(0x20, true);
  const firstDirSector = dv.getUint32(0x30, true);
  const miniCutoff = dv.getUint32(0x38, true);
  const firstMiniFat = dv.getUint32(0x3c, true);
  const firstDifat = dv.getUint32(0x44, true);
  const difatCount = dv.getUint32(0x48, true);

  const sectorOffset = (s: number) => (s + 1) * sectorSize;
  const u32 = (off: number) => (off + 4 <= buf.length ? dv.getUint32(off, true) : FREE);

  // The FAT's own sectors are listed in the DIFAT: 109 in the header, then a chain of DIFAT sectors.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = dv.getUint32(0x4c + i * 4, true);
    if (s !== FREE && s !== END_OF_CHAIN) fatSectors.push(s);
  }
  let difat = firstDifat;
  for (let n = 0; n < difatCount && difat !== END_OF_CHAIN && difat !== FREE; n++) {
    const off = sectorOffset(difat);
    const per = sectorSize / 4 - 1;
    for (let i = 0; i < per; i++) {
      const s = u32(off + i * 4);
      if (s !== FREE && s !== END_OF_CHAIN) fatSectors.push(s);
    }
    difat = u32(off + per * 4);
  }
  const fat: number[] = [];
  for (const s of fatSectors) {
    const off = sectorOffset(s);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(u32(off + i * 4));
  }

  const chain = (start: number, next: number[]) => {
    const out: number[] = [];
    const seen = new Set<number>();
    for (let s = start; s !== END_OF_CHAIN && s !== FREE && s < next.length && !seen.has(s); s = next[s]) {
      seen.add(s);
      out.push(s);
    }
    return out;
  };
  const readChain = (start: number, size: number) => {
    const sectors = chain(start, fat);
    const out = new Uint8Array(sectors.length * sectorSize);
    sectors.forEach((s, i) => out.set(buf.subarray(sectorOffset(s), sectorOffset(s) + sectorSize), i * sectorSize));
    return out.subarray(0, Math.min(size, out.length));
  };

  // Directory: 128-byte entries.
  const dir = readChain(firstDirSector, Number.MAX_SAFE_INTEGER);
  const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const entries: { name: string; type: number; start: number; size: number }[] = [];
  for (let off = 0; off + 128 <= dir.length; off += 128) {
    const nameLen = ddv.getUint16(off + 0x40, true);
    let name = "";
    for (let i = 0; i + 2 < nameLen; i += 2) name += String.fromCharCode(ddv.getUint16(off + i, true));
    entries.push({ name, type: dir[off + 0x42], start: ddv.getUint32(off + 0x74, true), size: ddv.getUint32(off + 0x78, true) });
  }
  const root = entries.find((e) => e.type === 5);
  const entry = entries.find((e) => e.type === 2 && wanted.includes(e.name));
  if (!entry) {
    if (entries.some((e) => e.name === "Book")) throw new Error("This is a very old Excel file (Excel 95). Open it and save it as .xlsx, then try again.");
    throw new Error("Couldn’t find a spreadsheet inside that file.");
  }
  if (entry.size >= miniCutoff || !root) return readChain(entry.start, entry.size);

  // Small streams live in the "mini stream" (inside the root entry), indexed by the mini FAT.
  const miniStream = readChain(root.start, root.size);
  const miniFatBytes = readChain(firstMiniFat, Number.MAX_SAFE_INTEGER);
  const mdv = new DataView(miniFatBytes.buffer, miniFatBytes.byteOffset, miniFatBytes.byteLength);
  const miniFat: number[] = [];
  for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(mdv.getUint32(i, true));
  const sectors = chain(entry.start, miniFat);
  const out = new Uint8Array(sectors.length * miniSectorSize);
  sectors.forEach((s, i) => out.set(miniStream.subarray(s * miniSectorSize, (s + 1) * miniSectorSize), i * miniSectorSize));
  return out.subarray(0, entry.size);
}

/* ---------------- BIFF records */

interface Rec {
  type: number;
  data: Uint8Array;
  /** Offset of the record in the stream (BOUNDSHEET points at these). */
  pos: number;
}

function records(stream: Uint8Array): Rec[] {
  const out: Rec[] = [];
  const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  for (let pos = 0; pos + 4 <= stream.length; ) {
    const type = dv.getUint16(pos, true);
    const len = dv.getUint16(pos + 2, true);
    out.push({ type, data: stream.subarray(pos + 4, pos + 4 + len), pos });
    pos += 4 + len;
  }
  return out;
}

/**
 * Reads across a record and the CONTINUE records after it. Strings can be split between them:
 * when the characters of a string carry on in the next record, that record starts with a fresh
 * one-byte "are these 16-bit characters?" flag.
 */
class Cursor {
  private seg = 0;
  private pos = 0;
  constructor(private parts: Uint8Array[]) {}

  private ensure() {
    while (this.seg < this.parts.length && this.pos >= this.parts[this.seg].length) {
      this.seg++;
      this.pos = 0;
    }
  }
  done() {
    this.ensure();
    return this.seg >= this.parts.length;
  }
  u8() {
    this.ensure();
    if (this.seg >= this.parts.length) throw new Error("eof");
    return this.parts[this.seg][this.pos++];
  }
  u16() {
    return this.u8() | (this.u8() << 8);
  }
  u32() {
    return (this.u16() | (this.u16() << 16)) >>> 0;
  }
  skip(n: number) {
    for (let i = 0; i < n; i++) this.u8();
  }
  /** `count` characters, which may continue into the next record (with a new flag byte). */
  chars(count: number, wide: boolean) {
    let s = "";
    let left = count;
    while (left > 0) {
      this.ensure();
      if (this.seg >= this.parts.length) break;
      const part = this.parts[this.seg];
      const step = wide ? 2 : 1;
      const avail = Math.floor((part.length - this.pos) / step);
      const take = Math.min(left, avail);
      for (let i = 0; i < take; i++) {
        s += String.fromCharCode(wide ? part[this.pos] | (part[this.pos + 1] << 8) : part[this.pos]);
        this.pos += step;
      }
      left -= take;
      if (left > 0) {
        // Next record: its first byte says how the rest is stored.
        this.seg++;
        this.pos = 0;
        if (this.seg >= this.parts.length) break;
        wide = (this.u8() & 1) === 1;
      }
    }
    return s;
  }
  /** XLUnicodeRichExtendedString (SST entries and LABEL cells). */
  richString(lenBytes: 1 | 2 = 2) {
    const cch = lenBytes === 2 ? this.u16() : this.u8();
    const flags = this.u8();
    const runs = flags & 0x08 ? this.u16() : 0;
    const ext = flags & 0x04 ? this.u32() : 0;
    const text = this.chars(cch, (flags & 1) === 1);
    this.skip(runs * 4 + ext);
    return text;
  }
}

function decodeRk(rk: number) {
  let v: number;
  if (rk & 2) {
    v = rk >> 2; // 30-bit signed integer
  } else {
    const b = new DataView(new ArrayBuffer(8));
    b.setUint32(4, rk & 0xfffffffc, true);
    b.setUint32(0, 0, true);
    v = b.getFloat64(0, true);
  }
  return rk & 1 ? v / 100 : v;
}

export function readXls(bytes: Uint8Array): SheetGrid[] {
  const stream = readCompoundStream(bytes, ["Workbook", "WORKBOOK", "workbook"]);
  const recs = records(stream);

  // Workbook globals: shared strings, fonts, cell formats, sheets.
  const sst: string[] = [];
  const fonts: { bold: boolean }[] = [];
  const xfs: { font: number; fmt: number }[] = [];
  const formats = new Map<number, string>();
  const sheets: { name: string; pos: number }[] = [];
  let date1904 = false;

  let i = 0;
  for (; i < recs.length; i++) {
    const r = recs[i];
    const dv = new DataView(r.data.buffer, r.data.byteOffset, r.data.byteLength);
    if (r.type === 0x000a) break; // EOF of the globals
    switch (r.type) {
      case 0x0022: // DATEMODE
        date1904 = dv.getUint16(0, true) === 1;
        break;
      case 0x0031: // FONT
        fonts.push({ bold: dv.getUint16(6, true) >= 700 });
        break;
      case 0x00e0: // XF
        xfs.push({ font: dv.getUint16(0, true), fmt: dv.getUint16(2, true) });
        break;
      case 0x041e: {
        // FORMAT
        const c = new Cursor([r.data.subarray(2)]);
        formats.set(dv.getUint16(0, true), c.richString(2));
        break;
      }
      case 0x0085: {
        // BOUNDSHEET: only worksheets (type byte 0)
        const c = new Cursor([r.data.subarray(6)]);
        if (r.data[5] === 0) sheets.push({ pos: dv.getUint32(0, true), name: c.richString(1) });
        break;
      }
      case 0x00fc: {
        // SST, with its CONTINUE records
        const parts = [r.data];
        for (let j = i + 1; j < recs.length && recs[j].type === 0x003c; j++) parts.push(recs[j].data);
        const c = new Cursor(parts);
        c.u32();
        const unique = c.u32();
        for (let n = 0; n < unique && !c.done(); n++) sst.push(c.richString(2));
        break;
      }
    }
  }

  // Font index 4 doesn't exist in BIFF: indexes from 4 up are shifted by one.
  const boldOf = (ixfe: number) => {
    const xf = xfs[ixfe];
    if (!xf) return false;
    return fonts[xf.font >= 4 ? xf.font - 1 : xf.font]?.bold ?? false;
  };
  const numText = (ixfe: number, n: number) => {
    const fmt = xfs[ixfe]?.fmt ?? 0;
    return isDateFormat(fmt, formats.get(fmt)) ? excelDateText(n, date1904) : numberText(n);
  };

  const byPos = new Map(recs.map((r, idx) => [r.pos, idx]));
  return sheets.map((sh) => {
    const grid: SheetGrid = { name: sh.name, rows: [], merges: [] };
    const start = byPos.get(sh.pos);
    if (start === undefined) return grid;
    let pendingFormula: { r: number; c: number; ixfe: number } | null = null;
    for (let k = start + 1; k < recs.length; k++) {
      const r = recs[k];
      if (r.type === 0x000a) break; // EOF of this sheet
      const d = r.data;
      const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
      if (d.length < 6 && r.type !== 0x0207 && r.type !== 0x00e5) continue;
      switch (r.type) {
        case 0x00fd: // LABELSST
          setCell(grid, dv.getUint16(0, true), dv.getUint16(2, true), { text: sst[dv.getUint32(6, true)] ?? "", bold: boldOf(dv.getUint16(4, true)) });
          break;
        case 0x0204: {
          // LABEL
          const c = new Cursor([d.subarray(6)]);
          setCell(grid, dv.getUint16(0, true), dv.getUint16(2, true), { text: c.richString(2), bold: boldOf(dv.getUint16(4, true)) });
          break;
        }
        case 0x0203: {
          // NUMBER
          const ix = dv.getUint16(4, true);
          setCell(grid, dv.getUint16(0, true), dv.getUint16(2, true), { text: numText(ix, dv.getFloat64(6, true)), bold: boldOf(ix) });
          break;
        }
        case 0x027e: {
          // RK
          const ix = dv.getUint16(4, true);
          setCell(grid, dv.getUint16(0, true), dv.getUint16(2, true), { text: numText(ix, decodeRk(dv.getUint32(6, true))), bold: boldOf(ix) });
          break;
        }
        case 0x00bd: {
          // MULRK: several RKs in a row
          const row = dv.getUint16(0, true);
          const first = dv.getUint16(2, true);
          const n = (d.length - 6) / 6;
          for (let j = 0; j < n; j++) {
            const ix = dv.getUint16(4 + j * 6, true);
            setCell(grid, row, first + j, { text: numText(ix, decodeRk(dv.getUint32(6 + j * 6, true))), bold: boldOf(ix) });
          }
          break;
        }
        case 0x0006: {
          // FORMULA: keep its cached result
          const row = dv.getUint16(0, true);
          const col = dv.getUint16(2, true);
          const ix = dv.getUint16(4, true);
          pendingFormula = null;
          if (dv.getUint16(12, true) === 0xffff) {
            const kind = d[6];
            if (kind === 0) pendingFormula = { r: row, c: col, ixfe: ix }; // text comes in the next STRING record
            else if (kind === 1) setCell(grid, row, col, { text: d[8] ? "TRUE" : "FALSE", bold: boldOf(ix) });
          } else {
            setCell(grid, row, col, { text: numText(ix, dv.getFloat64(6, true)), bold: boldOf(ix) });
          }
          break;
        }
        case 0x0207: {
          // STRING (a formula's text result)
          if (pendingFormula) {
            const parts = [d];
            for (let j = k + 1; j < recs.length && recs[j].type === 0x003c; j++) parts.push(recs[j].data);
            const c = new Cursor(parts);
            setCell(grid, pendingFormula.r, pendingFormula.c, { text: c.richString(2), bold: boldOf(pendingFormula.ixfe) });
            pendingFormula = null;
          }
          break;
        }
        case 0x00e5: {
          // MERGEDCELLS
          const n = dv.getUint16(0, true);
          for (let j = 0; j < n && 2 + j * 8 + 8 <= d.length; j++) {
            const o = 2 + j * 8;
            grid.merges.push({ r0: dv.getUint16(o, true), r1: dv.getUint16(o + 2, true), c0: dv.getUint16(o + 4, true), c1: dv.getUint16(o + 6, true) });
          }
          break;
        }
      }
    }
    return grid;
  });
}
