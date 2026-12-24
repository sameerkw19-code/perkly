// Opening a spreadsheet file in the browser: an Excel .xlsx (a zip of XML files, unzipped here with the browser's
// own DecompressionStream) or a .csv. lib/sheet-read.ts turns the XML into rows. Imports with .ts, so tests can load it.

import { readCsv, readXlsxParts, sheetPath } from "./sheet-read.ts";

/** Biggest file read (a list of tens of thousands of books is far smaller). */
export const SHEET_FILE_MAX = 15 * 1024 * 1024;

export type SheetError = "too_big" | "old_excel" | "not_sheet";

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

/** The zip's files by name, each read on demand. */
function zipEntries(b: Uint8Array): Map<string, () => Promise<string>> {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (u32(b, i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("not_sheet");
  const count = u16(b, end + 10);
  let at = u32(b, end + 16);
  const out = new Map<string, () => Promise<string>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count && u32(b, at) === 0x02014b50; n++) {
    const method = u16(b, at + 10), size = u32(b, at + 20), nameLen = u16(b, at + 28), extra = u16(b, at + 30), comment = u16(b, at + 32), local = u32(b, at + 42);
    const name = dec.decode(b.subarray(at + 46, at + 46 + nameLen));
    out.set(name, async () => {
      const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      const data = b.slice(start, start + size);
      if (method === 0) return dec.decode(data);
      if (method !== 8) throw new Error("not_sheet");
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    });
    at += 46 + nameLen + extra + comment;
  }
  return out;
}

/** The first sheet's rows. Throws "too_big", "old_excel" (a .xls from before 2007) or "not_sheet". */
export async function readSheetFile(file: File): Promise<string[][]> {
  if (file.size > SHEET_FILE_MAX) throw new Error("too_big");
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  // The old Excel format (OLE2) can't be read here: it is saved again as .xlsx.
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) throw new Error("old_excel");
  if (head[0] !== 0x50 || head[1] !== 0x4b) {
    if (name.endsWith(".csv") || name.endsWith(".txt") || name.endsWith(".tsv")) return readCsv(await file.text());
    throw new Error("not_sheet");
  }
  const zip = zipEntries(new Uint8Array(await file.arrayBuffer()));
  const get = async (n: string) => (zip.has(n) ? zip.get(n)!() : undefined);
  const workbook = await get("xl/workbook.xml");
  if (!workbook) throw new Error("not_sheet");
  const rels = await get("xl/_rels/workbook.xml.rels");
  const path = sheetPath(workbook, rels);
  const sheet = await get(path) ?? await get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("not_sheet");
  return readXlsxParts({ workbook, rels, shared: await get("xl/sharedStrings.xml"), sheets: { [path]: sheet } });
}
