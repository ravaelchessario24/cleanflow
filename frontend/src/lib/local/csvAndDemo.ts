import * as XLSX from "xlsx";

export type CellValue = string | number | boolean | null;

export interface LocalTable {
  columns: string[];
  rows: CellValue[][];
}

const NA_TOKENS = new Set(["", "NA", "N/A", "null", "NULL", "None", "nan", "NaN"]);

const DELIM_MAP: Record<string, string> = {
  comma: ",",
  ",": ",",
  semicolon: ";",
  ";": ";",
  tab: "\t",
  "\t": "\t",
  "\\t": "\t",
  pipe: "|",
  "|": "|",
};

function deduplicateColumns(rawCols: Array<string | number | boolean | null>): string[] {
  const seen = new Map<string, number>();
  return rawCols.map((col, idx) => {
    const base = col !== null && String(col).trim() !== "" ? String(col) : `col_${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function normalizeCell(raw: unknown): CellValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "boolean") return raw;
  const s = String(raw);
  if (NA_TOKENS.has(s)) return null;
  // Convert clean numeric strings ONLY when no leading/trailing spaces & not zero-padded code
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) && !(s.length > 1 && s.startsWith("0") && !s.startsWith("0."))) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

export function decodeCsvBytes(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  const hasBom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  try {
    const strictDec = new TextDecoder("utf-8", { fatal: true });
    const decoded = strictDec.decode(bytes);
    return {
      text: decoded.startsWith("\uFEFF") ? decoded.slice(1) : decoded,
      encoding: hasBom ? "utf-8-sig" : "utf-8",
    };
  } catch {
    // Distinguish UTF-8 files with truncated bytes from genuine cp1252 files
    let literalFffd = 0;
    for (let i = 0; i + 2 < bytes.length; i += 1) {
      if (bytes[i] === 0xef && bytes[i + 1] === 0xbf && bytes[i + 2] === 0xbd) {
        literalFffd += 1;
        i += 2;
      }
    }
    const replaced = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    let totalFffd = 0;
    let validNonAscii = 0;
    for (let i = 0; i < replaced.length; i += 1) {
      const cp = replaced.charCodeAt(i);
      if (cp === 0xfffd) totalFffd += 1;
      else if (cp >= 128) validNonAscii += 1;
    }
    const decodeErrors = Math.max(0, totalFffd - literalFffd);
    const utf8Signals = literalFffd + validNonAscii;
    if (literalFffd >= 3 || (utf8Signals >= 3 && utf8Signals > decodeErrors * 2)) {
      return {
        text: replaced.startsWith("\uFEFF") ? replaced.slice(1) : replaced,
        encoding: hasBom ? "utf-8-sig" : "utf-8",
      };
    }
    const cp1252 = new TextDecoder("windows-1252").decode(bytes);
    return { text: cp1252, encoding: "cp1252" };
  }
}

export function detectCsvDelimiter(text: string): string {
  const sampleLines = text.slice(0, 8192).split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 10);
  if (sampleLines.length === 0) return ",";
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestScore = -1;
  for (const delim of candidates) {
    const counts = sampleLines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === delim) count += 1;
      }
      return count;
    });
    const avg = counts.reduce((a, b) => a + b, 0) / counts.length;
    if (avg < 0.5) continue;
    const variance = counts.reduce((a, b) => a + (b - avg) ** 2, 0) / counts.length;
    const score = avg / (1 + variance);
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseCsvText(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const n = text.length;

  for (let i = 0; i < n; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < n && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      if (i + 1 < n && text[i + 1] === "\n") i += 1;
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop trailing empty lines
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === "")) {
    rows.pop();
  }
  return rows;
}

export async function inspectLocalExcelSheets(file: File): Promise<string[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", bookSheets: true });
  return wb.SheetNames || [];
}

export async function parseUploadedFileLocal(
  file: File,
  options: { delimiter: string; sheetName: string; hasHeader: boolean }
): Promise<{
  table: LocalTable;
  fileType: string;
  delimiter: string;
  encoding: string;
  sheetName: string | null;
  availableSheets: string[];
}> {
  const ext = (file.name.split(".").pop() || "csv").toLowerCase();
  const buf = await file.arrayBuffer();

  if (ext === "xlsx" || ext === "xls") {
    const wb = XLSX.read(buf, { type: "array", cellDates: false });
    const sheets = wb.SheetNames || [];
    const targetSheet =
      options.sheetName && sheets.includes(options.sheetName)
        ? options.sheetName
        : sheets[0] || "";
    const ws = wb.Sheets[targetSheet];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: null,
      raw: true,
    });
    const nonEmpty = aoa.filter((r) => Array.isArray(r) && r.some((c) => c !== null && c !== ""));
    if (nonEmpty.length === 0) {
      throw new Error("Uploaded workbook sheet is empty.");
    }
    const maxCols = Math.max(...nonEmpty.map((r) => r.length));
    let columns: string[];
    let dataRows: unknown[][];
    if (options.hasHeader) {
      const hdr = Array.from({ length: maxCols }, (_, i) =>
        nonEmpty[0][i] === undefined ? null : (nonEmpty[0][i] as CellValue)
      );
      columns = deduplicateColumns(hdr);
      dataRows = nonEmpty.slice(1);
    } else {
      columns = Array.from({ length: maxCols }, (_, i) => `col_${i + 1}`);
      dataRows = nonEmpty;
    }
    const rows: CellValue[][] = dataRows.map((r) =>
      Array.from({ length: columns.length }, (_, i) => normalizeCell(r[i]))
    );
    return {
      table: { columns, rows },
      fileType: ext,
      delimiter: ",",
      encoding: "utf-8",
      sheetName: targetSheet || null,
      availableSheets: sheets,
    };
  }

  if (ext !== "csv") {
    throw new Error("Unsupported format. Upload a .csv or .xlsx file.");
  }

  const { text, encoding } = decodeCsvBytes(buf);
  const resolvedDelim =
    !options.delimiter || options.delimiter === "auto"
      ? detectCsvDelimiter(text)
      : DELIM_MAP[options.delimiter] || ",";
  const parsed = parseCsvText(text, resolvedDelim);
  if (parsed.length === 0) {
    throw new Error("Uploaded CSV file is empty.");
  }
  const maxCols = Math.max(...parsed.map((r) => r.length));
  let columns: string[];
  let dataRows: string[][];
  if (options.hasHeader) {
    const hdr = Array.from({ length: maxCols }, (_, i) => parsed[0][i] ?? null);
    columns = deduplicateColumns(hdr);
    dataRows = parsed.slice(1);
  } else {
    columns = Array.from({ length: maxCols }, (_, i) => `col_${i + 1}`);
    dataRows = parsed;
  }
  const rows: CellValue[][] = dataRows.map((r) =>
    Array.from({ length: columns.length }, (_, i) => normalizeCell(r[i] ?? ""))
  );
  return {
    table: { columns, rows },
    fileType: "csv",
    delimiter: resolvedDelim,
    encoding,
    sheetName: null,
    availableSheets: [],
  };
}

export function serializeTableToCsv(table: LocalTable): string {
  const esc = (val: CellValue): string => {
    if (val === null || val === undefined) return "";
    const s = String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [table.columns.map((c) => esc(c)).join(",")];
  for (const row of table.rows) {
    lines.push(row.map((v) => esc(v)).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function serializeTableToXlsx(table: LocalTable): Uint8Array {
  const aoa: unknown[][] = [table.columns, ...table.rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "cleaned_data");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Uint8Array(out);
}

// Deterministic PRNG (Mulberry32) so Demo Dataset matches consistent realistic data
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatIdr(amount: number): string {
  return "Rp " + amount.toLocaleString("en-US").replace(/,/g, ".");
}

export function buildEcommerceDemoTable(): LocalTable {
  const rand = mulberry32(42);
  const randInt = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo));

  const seedRows: CellValue[][] = [
    ["ORD-1001", "12/05/2025", " Budi Santoso ", "jakarta", "Electronics", "Rp 150.000", null],
    ["ORD-1001", "12/05/2025", " Budi Santoso ", "jakarta", "Electronics", "Rp 150.000", null],
    ["ORD-1002", "2025-05-13", "Siti Aminah", "JAKARTA", "Fashion", "Rp 85.000", "gift wrap"],
    ["ORD-1003", "14/05/2025", "dewi lestari ", "Bandung", "Home", "Rp 220.500", null],
    ["ORD-1004", "2025-05-14", "Agus Salim", "bandung", "Electronics", null, "refund pending"],
    ["ORD-1005", "15/05/2025", " rina wijaya", "Surabaya", "Fashion", "Rp 48.500.000", "bulk order"],
    ["ORD-1006", "2025-05-16", "Andi Pratama", "SURABAYA", "Home", "Rp 99.000", null],
    ["ORD-1007", "16/05/2025", "Maya Sari ", "Jakarta", "Beauty", "Rp 130.000", null],
    ["ORD-1008", "2025-05-17", "tono Wijaya", "jakarta", "Electronics", null, null],
    ["ORD-1009", "17/05/2025", "Lina Kusuma", "Medan", "Beauty", "Rp 175.000", "express"],
    ["ORD-1010", "2025-05-18", " Hendra ", "medan", "Home", "Rp 64.000", null],
    ["ORD-1011", "18/05/2025", "Putri Ayu", "Bandung", "Fashion", "Rp 110.000", null],
  ];

  const firstNames = [
    "Budi", "Siti", "Dewi", "Agus", "Rina", "Andi", "Maya", "Tono",
    "Lina", "Hendra", "Putri", "Fajar", "Nadia", "Rizky", "Dian", "Arief",
    "Wulan", "Bagus", "Intan", "Bayu",
  ];
  const lastNames = [
    "Santoso", "Aminah", "Lestari", "Salim", "Wijaya", "Pratama", "Sari",
    "Kusuma", "Ayu", "Hidayat", "Saputra", "Permata", "Nugroho", "Rahmawati",
    "Setiawan", "Utami",
  ];
  const cities = [
    "Jakarta", "jakarta", "JAKARTA",
    "Bandung", "bandung", "BANDUNG",
    "Surabaya", "surabaya", "SURABAYA",
    "Medan", "medan", "Semarang", "Yogyakarta",
  ];
  const categories = ["Electronics", "Fashion", "Home", "Beauty", "Sports"];
  const notesPool: Array<string | null> = [
    null, null, null, null, "express", "gift wrap", "fragile", "cod", "promo",
  ];

  const generated: CellValue[][] = [];
  for (let idx = 0; idx < 1210; idx += 1) {
    const orderId = `ORD-${1012 + idx}`;
    const day = String(randInt(1, 29)).padStart(2, "0");
    const month = String(randInt(1, 13)).padStart(2, "0");
    const orderDate = idx % 2 === 0 ? `${day}/${month}/2025` : `2025-${month}-${day}`;

    let name = `${firstNames[randInt(0, firstNames.length)]} ${lastNames[randInt(0, lastNames.length)]}`;
    const caseRoll = rand();
    if (caseRoll < 0.12) name = name.toLowerCase();
    else if (caseRoll < 0.18) name = name.toUpperCase();
    const wsRoll = rand();
    if (wsRoll < 0.08) name = ` ${name} `;
    else if (wsRoll < 0.14) name = `${name} `;
    else if (wsRoll < 0.18) name = ` ${name}`;

    const city = cities[randInt(0, cities.length)];
    const category = categories[randInt(0, categories.length)];

    let amountStr: string | null;
    let note = notesPool[randInt(0, notesPool.length)];
    if (idx % 121 === 11) {
      amountStr = null;
    } else if (idx % 67 === 5) {
      amountStr = formatIdr(randInt(12_000, 48_500) * 1000);
      note = "bulk order";
    } else {
      // Box-Muller approximate lognormal
      const u1 = Math.max(rand(), 1e-7);
      const u2 = rand();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      let val = Math.round(Math.exp(11.7 + 0.45 * z) / 500) * 500;
      val = Math.max(12_000, Math.min(850_000, val));
      amountStr = formatIdr(val);
    }

    generated.push([orderId, orderDate, name, city, category, amountStr, note]);
  }

  const allRows: CellValue[][] = [...seedRows, ...generated];
  // Append 18 exact duplicates so total duplicates = 19 (1,240 rows total)
  for (let d = 0; d < 18; d += 1) {
    allRows.push([...generated[d * 55]]);
  }

  return {
    columns: ["order_id", "order_date", "customer_name", "city", "category", "amount_idr", "notes"],
    rows: allRows,
  };
}
