// Reading a spreadsheet the librarian already has (an Excel .xlsx, or a .csv) into rows of text, in the browser,
// with no library: an .xlsx is a zip of XML files. Only the first sheet is read. The rules are kept apart from the
// file reading (readXlsxParts gets the files already unzipped), so tests can run them. Imports with .ts.

/** Most rows read from one file. */
export const SHEET_ROWS_MAX = 20_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function unxml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? "");
}

/** The text of every <t> inside a piece of XML (a shared string can be split into runs). */
function texts(xml: string): string {
  let out = "";
  for (const m of xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)) out += unxml(m[1]);
  return out;
}

/** "B" -> 1, "AA" -> 26. */
export function colIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** A number cell as people typed it: 12 not 12.0, and no floating point noise. */
function numberText(v: string): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  return Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(12)));
}

/** The first sheet in the workbook's order (not always sheet1.xml). */
export function sheetPath(workbook?: string, rels?: string): string {
  const rid = workbook && /<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  if (rid && rels) {
    const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
    const target = rel && /\bTarget="([^"]+)"/.exec(rel)?.[1];
    if (target) return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  return "xl/worksheets/sheet1.xml";
}

/** The first sheet's rows, from the workbook's XML files (already unzipped). */
export function readXlsxParts(files: { workbook?: string; rels?: string; shared?: string; sheets: Record<string, string> }): string[][] {
  const shared: string[] = [];
  if (files.shared) for (const m of files.shared.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)) shared.push(texts(m[1]));
  const path = sheetPath(files.workbook, files.rels);
  const sheet = files.sheets[path] ?? Object.values(files.sheets)[0] ?? "";
  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    if (rows.length >= SHEET_ROWS_MAX) break;
    const cells: string[] = [];
    let next = 0;
    for (const c of row[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attrs = c[1];
      const ref = /\br="([A-Z]+)\d*"/i.exec(attrs)?.[1];
      const at = ref ? colIndex(ref) : next;
      next = at + 1;
      const type = /\bt="(\w+)"/.exec(attrs)?.[1] ?? "n";
      const body = c[2] ?? "";
      const v = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1];
      let text = "";
      if (type === "s") text = v !== undefined ? shared[Number(v)] ?? "" : "";
      else if (type === "inlineStr") text = texts(body);
      else if (type === "b") text = v === "1" ? "TRUE" : v === "0" ? "FALSE" : "";
      else if (type === "n" && v !== undefined) text = numberText(v);
      else text = v !== undefined ? unxml(v) : "";
      if (at < 200) cells[at] = text.trim();
    }
    rows.push(Array.from(cells, (x) => x ?? ""));
  }
  return rows.filter((r) => r.some((x) => x));
}

/** A CSV (or tab-separated) file: quotes, commas or semicolons or tabs, Windows line ends. */
export function readCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const first = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = first.includes("\t") ? "\t" : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((x) => x)) rows.push(row);
      row = [];
      if (rows.length >= SHEET_ROWS_MAX) return rows;
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((x) => x)) rows.push(row);
  return rows;
}

const NUMBER_HEAD = /^(מס(פר|')?(\s*(ה)?ספר)?|מס"ד|מק"ט|ברקוד|קוד|רقم(\s*الكتاب)?|الرقم|no\.?|number|#|id|code|barcode|book\s*(no|number|id))$/i;
const TITLE_HEAD = /^(שם(\s*(ה)?ספר)?|כותר(ת)?|ספר|اسم(\s*الكتاب)?|العنوان|الكتاب|title|name|book(\s*(name|title))?)$/i;

/** Which columns hold the number and the title, and whether the first row is a header (by its words, or a guess). */
export function guessColumns(rows: string[][]): { header: boolean; number: number; title: number } {
  const head = rows[0] ?? [];
  const n = head.findIndex((x) => NUMBER_HEAD.test(x.trim()));
  const t = head.findIndex((x, i) => i !== n && TITLE_HEAD.test(x.trim()));
  if (n >= 0 || t >= 0) {
    const width = Math.max(...rows.slice(0, 50).map((r) => r.length), 2);
    const number = n >= 0 ? n : [...Array(width).keys()].find((i) => i !== t) ?? 0;
    const title = t >= 0 ? t : [...Array(width).keys()].find((i) => i !== number) ?? 1;
    return { header: true, number, title };
  }
  // No header words: the column that looks most like numbers, and the widest text column after it.
  const sample = rows.slice(0, 100);
  const width = Math.max(...sample.map((r) => r.length), 2);
  const score = (i: number, test: (v: string) => boolean) => sample.filter((r) => r[i] && test(r[i])).length;
  let number = 0, best = -1;
  for (let i = 0; i < width; i++) { const s = score(i, (v) => /^[\p{L}]{0,3}[-/]?\d[\d./-]*$/u.test(v)); if (s > best) { best = s; number = i; } }
  let title = number === 0 ? 1 : 0, longest = -1;
  for (let i = 0; i < width; i++) {
    if (i === number) continue;
    const len = sample.reduce((a, r) => a + (r[i]?.length ?? 0), 0);
    if (len > longest) { longest = len; title = i; }
  }
  const header = !!rows[0] && !/\d/.test(rows[0][number] ?? "") && rows.length > 1;
  return { header, number, title };
}

const EXTRA_HEADS: Record<"author" | "category" | "shelf" | "isbn" | "copies", RegExp> = {
  author: /^(מחבר(ת)?|סופר(ת)?|כותב(ת)?|المؤلف|الكاتب|author|writer)$/i,
  category: /^(קטגוריה|סוג|ז'אנר|ז׳אנר|נושא|תחום|التصنيف|الفئة|النوع|category|genre|subject)$/i,
  shelf: /^(מדף|מיקום|ארון|الرف|الموقع|shelf|location)$/i,
  isbn: /^(isbn|מסת"ב|מסת״ב|ردمك)$/i,
  copies: /^(עותקים|כמות|מס(פר)?\s*עותקים|النسخ|عدد\s*النسخ|copies|qty|quantity)$/i,
};

/** The optional columns found by their headers (-1 when there is none). */
export function guessExtraColumns(head: string[], taken: number[]): Record<"author" | "category" | "shelf" | "isbn" | "copies", number> {
  const out = { author: -1, category: -1, shelf: -1, isbn: -1, copies: -1 };
  for (const k of Object.keys(EXTRA_HEADS) as (keyof typeof EXTRA_HEADS)[]) {
    out[k] = head.findIndex((x, i) => !taken.includes(i) && EXTRA_HEADS[k].test(x.trim()));
  }
  return out;
}
