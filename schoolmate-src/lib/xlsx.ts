/**
 * Reader for newer Excel files (.xlsx): a zip of XML parts. Uses JSZip (already used by the Word
 * importer) and small regex-based XML reading, so it runs the same in the browser and in Node tests.
 */
import JSZip from "jszip";
import { excelDateText, isDateFormat, numberText, setCell, type SheetGrid } from "./sheet";

function decodeXml(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function attr(tag: string, name: string) {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]) : undefined;
}

/** All <t> texts inside a fragment (a shared string or inline string, rich runs included). */
function texts(xml: string) {
  let out = "";
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += decodeXml(m[1] ?? "");
  return out;
}

/** "AB12" → [row 11, col 27] (0-based). */
function ref(r: string): [number, number] {
  const m = /^([A-Z]+)(\d+)$/.exec(r);
  if (!m) return [-1, -1];
  let c = 0;
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]) - 1, c - 1];
}

function resolve(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
}

export async function readXlsx(bytes: Uint8Array): Promise<SheetGrid[]> {
  const zip = await JSZip.loadAsync(bytes);
  const read = async (path: string) => (await zip.file(path)?.async("string")) ?? "";

  const workbook = await read("xl/workbook.xml");
  const rels = await read("xl/_rels/workbook.xml.rels");
  const date1904 = /<workbookPr[^>]*date1904="(1|true)"/.test(workbook);

  // Shared strings, plus whether a shared string is bold as a whole (all its runs bold).
  const shared: { text: string; bold: boolean }[] = [];
  for (const m of (await read("xl/sharedStrings.xml")).matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const runs = [...m[1].matchAll(/<r>([\s\S]*?)<\/r>/g)];
    const bold = runs.length > 0 && runs.every((r) => !/<t[\s>]/.test(r[1]) || !texts(r[1]).trim() || /<b(\s+val="(1|true)")?\s*\/>/.test(r[1]));
    shared.push({ text: texts(m[1]), bold });
  }

  // Styles: which cell formats are bold, and which are dates.
  const styles = await read("xl/styles.xml");
  const fontsXml = /<fonts[^>]*>([\s\S]*?)<\/fonts>/.exec(styles)?.[1] ?? "";
  const fontBold = [...fontsXml.matchAll(/<font>([\s\S]*?)<\/font>|<font\/>/g)].map((m) => /<b(\s+val="(1|true)")?\s*\/>/.test(m[1] ?? ""));
  const numFmts = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt\s[^>]*>/g)) numFmts.set(Number(attr(m[0], "numFmtId")), attr(m[0], "formatCode") ?? "");
  const xfsXml = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
  const xfs = [...xfsXml.matchAll(/<xf\s[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => {
    const fmt = Number(attr(m[0], "numFmtId") ?? 0);
    return { bold: fontBold[Number(attr(m[0], "fontId") ?? 0)] ?? false, date: isDateFormat(fmt, numFmts.get(fmt)) };
  });

  const relTarget = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\s[^>]*>/g)) relTarget.set(attr(m[0], "Id") ?? "", attr(m[0], "Target") ?? "");

  const out: SheetGrid[] = [];
  for (const m of workbook.matchAll(/<sheet\s[^>]*>/g)) {
    const name = attr(m[0], "name") ?? "Sheet";
    const rid = attr(m[0], "r:id");
    const target = rid ? relTarget.get(rid) : undefined;
    if (!target) continue;
    const xml = await read(resolve("xl/workbook.xml", target));
    const grid: SheetGrid = { name, rows: [], merges: [] };
    for (const c of xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const head = ` ${c[1]}`;
      const [r, col] = ref(attr(head, "r") ?? "");
      if (r < 0) continue;
      const body = c[2] ?? "";
      const t = attr(head, "t");
      const style = xfs[Number(attr(head, "s") ?? 0)] ?? { bold: false, date: false };
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let text = "";
      let bold = style.bold;
      if (t === "s") {
        const s = shared[Number(v)];
        text = s?.text ?? "";
        bold = bold || !!s?.bold;
      } else if (t === "inlineStr") text = texts(body);
      else if (t === "str" || t === "e") text = decodeXml(v ?? "");
      else if (t === "b") text = v === "1" ? "TRUE" : "FALSE";
      else if (v !== undefined && v !== "") {
        const n = Number(v);
        text = style.date ? excelDateText(n, date1904) : numberText(n);
      }
      setCell(grid, r, col, { text, bold });
    }
    for (const mc of xml.matchAll(/<mergeCell\s[^>]*>/g)) {
      const [a, b] = (attr(mc[0], "ref") ?? "").split(":");
      const [r0, c0] = ref(a ?? "");
      const [r1, c1] = ref(b ?? a ?? "");
      if (r0 >= 0) grid.merges.push({ r0, c0, r1, c1 });
    }
    out.push(grid);
  }
  return out;
}
