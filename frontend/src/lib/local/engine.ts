import type { Locale } from "@/context/PreferencesContext";
import type {
  ColumnProfile,
  DatasetProfile,
  GridCell,
  GridRow,
  HistogramBar,
  PaginatedGrid,
  PipelineStep,
  SessionMeta,
  Suggestion,
  SuggestionStepSpec,
} from "@/lib/types";
import type { CellValue, LocalTable } from "@/lib/local/csvAndDemo";
import { STOPWORDS_EN, STOPWORDS_ID } from "@/lib/local/stopwords";

const URL_EXACT_RE = /^\s*https?:\/\/\S+\s*$/i;
const CURRENCY_TOKEN_RE = /^\s*(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£)?\s*[+-]?\s*\d[\d.,]*\s*$/i;
const HAS_CURRENCY_SYM_RE = /(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£)/i;
const ID_THOUSANDS_DOT_RE = /^[+-]?\d{1,3}(?:\.\d{3})+$/;
const US_THOUSANDS_COMMA_RE = /^[+-]?\d{1,3}(?:,\d{3})+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DMY_SLASH_RE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
const DMY_DASH_RE = /^\d{1,2}-\d{1,2}-\d{4}$/;
const YMD_SLASH_RE = /^\d{4}\/\d{1,2}\/\d{1,2}$/;

const UPPER_RE = /[A-Z]/;
const URL_HTML_RE = /https?:\/\/|www\.|<[a-zA-Z][^>]*>/i;
const PUNCT_RE = /[^\w\s]/;
const DIGIT_RE = /\d/;

const HTML_TAG_RE = /<[^>]+>/g;
const HTML_ENTITY_RE = /&[a-zA-Z0-9#]+;/g;
const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const MOJIBAKE_RE = /(?:\ufffd|ï¿½|ï\s*½)+/gi;
const PUNCT_SYM_RE = /[^a-zA-Z0-9\s]/g;
const DIGITS_RE = /\d+/g;
const MULTI_SPACE_RE = /\s+/g;
const WORD_TOKEN_RE = /\b\w+\b/g;

function roundTo(n: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round((n + Number.EPSILON) * factor) / factor;
}

function safeFloat(val: number | null | undefined, digits = 2): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return roundTo(val, digits);
}

function toTitleCase(s: string): string {
  return s.replace(/[A-Za-z\u00C0-\u024F]+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function isLowerStr(s: string): boolean {
  let hasCase = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    const lo = ch.toLowerCase();
    const up = ch.toUpperCase();
    if (lo !== up) {
      hasCase = true;
      if (ch !== lo) return false;
    }
  }
  return hasCase;
}

function isUpperStr(s: string): boolean {
  let hasCase = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    const lo = ch.toLowerCase();
    const up = ch.toUpperCase();
    if (lo !== up) {
      hasCase = true;
      if (ch !== up) return false;
    }
  }
  return hasCase;
}

export function parseCurrencyValue(val: CellValue): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "boolean") return null;

  const raw = String(val).trim();
  if (!raw) return null;
  let cleaned = raw.replace(/(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£|\s)/gi, "");
  if (!cleaned) return null;

  const hasDot = cleaned.includes(".");
  const hasComma = cleaned.includes(",");
  if (hasDot && hasComma) {
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (hasDot) {
    if (ID_THOUSANDS_DOT_RE.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, "");
    }
  } else if (hasComma) {
    if (US_THOUSANDS_COMMA_RE.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, "");
    } else {
      cleaned = cleaned.replace(",", ".");
    }
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function toStrictNumber(val: CellValue): number | null {
  if (val === null || val === undefined || typeof val === "boolean") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function quantileSorted(sorted: number[], p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0];
  const idx = p * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
}

function computeStats(nums: number[]) {
  const n = nums.length;
  if (n === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += nums[i];
  const mean = sum / n;
  const median = quantileSorted(sorted, 0.5);
  const min = sorted[0];
  const max = sorted[n - 1];
  const q1 = quantileSorted(sorted, 0.25);
  const q3 = quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const low = q1 - 1.5 * iqr;
  const high = q3 + 1.5 * iqr;

  let m2Sum = 0;
  let m3Sum = 0;
  for (let i = 0; i < n; i += 1) {
    const d = nums[i] - mean;
    const d2 = d * d;
    m2Sum += d2;
    m3Sum += d2 * d;
  }
  const std = n >= 2 ? Math.sqrt(m2Sum / (n - 1)) : null;

  let skewness = 0;
  if (n >= 3) {
    const m2 = m2Sum / n;
    const m3 = m3Sum / n;
    if (m2 > 0) {
      const g1 = m3 / m2 ** 1.5;
      skewness = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
    }
  }

  let outliers = 0;
  if (iqr > 0) {
    for (let i = 0; i < n; i += 1) {
      if (nums[i] < low || nums[i] > high) outliers += 1;
    }
  }

  return { mean, median, std, min, max, q1, q3, iqr, low, high, skewness, outliers };
}

function numericHistogram(nums: number[], bins = 10): HistogramBar[] {
  if (nums.length === 0) return [];
  let vmin = nums[0];
  let vmax = nums[0];
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] < vmin) vmin = nums[i];
    if (nums[i] > vmax) vmax = nums[i];
  }
  if (!Number.isFinite(vmin) || !Number.isFinite(vmax)) return [];
  if (vmin === vmax) {
    return [{ label: vmin.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), count: nums.length, height_pct: 100 }];
  }

  const counts = new Array<number>(bins).fill(0);
  const width = (vmax - vmin) / bins;
  for (let i = 0; i < nums.length; i += 1) {
    let b = Math.floor((nums[i] - vmin) / width);
    if (b >= bins) b = bins - 1;
    if (b < 0) b = 0;
    counts[b] += 1;
  }
  const maxCount = Math.max(...counts, 1);
  const bars: HistogramBar[] = [];
  for (let i = 0; i < bins; i += 1) {
    const e0 = Math.round(vmin + i * width);
    const e1 = Math.round(vmin + (i + 1) * width);
    const c = counts[i];
    const pct = c > 0 ? Math.max(2, Math.round((c / maxCount) * 100)) : 0;
    bars.push({
      label: `${e0.toLocaleString("en-US")} - ${e1.toLocaleString("en-US")}`,
      count: c,
      height_pct: pct,
    });
  }
  return bars;
}

function datePatternName(text: string): string | null {
  const t = text.trim();
  if (ISO_DATE_RE.test(t)) return "iso";
  if (DMY_SLASH_RE.test(t)) return "dmy_slash";
  if (DMY_DASH_RE.test(t)) return "dmy_dash";
  if (YMD_SLASH_RE.test(t)) return "ymd_slash";
  return null;
}

function detectColumnKind(colValues: CellValue[]): {
  logical_type: string;
  mixed_subtype: string | null;
  isText: boolean;
} {
  let nonNullCount = 0;
  let allBool = true;
  let allNum = true;
  let allInt = true;

  for (let i = 0; i < colValues.length; i += 1) {
    const v = colValues[i];
    if (v === null || v === undefined) continue;
    nonNullCount += 1;
    if (typeof v !== "boolean") allBool = false;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      allNum = false;
      allInt = false;
    } else if (!Number.isInteger(v)) {
      allInt = false;
    }
  }

  if (nonNullCount === 0) {
    return { logical_type: "STR", mixed_subtype: null, isText: true };
  }
  if (allBool) {
    return { logical_type: "BOOL", mixed_subtype: null, isText: false };
  }
  if (allNum) {
    return { logical_type: allInt ? "INT" : "FLT", mixed_subtype: null, isText: false };
  }

  const sample: string[] = [];
  for (let i = 0; i < colValues.length && sample.length < 500; i += 1) {
    const v = colValues[i];
    if (v === null || v === undefined) continue;
    const s = String(v);
    if (s.trim() !== "") sample.push(s);
  }
  if (sample.length === 0) {
    return { logical_type: "STR", mixed_subtype: null, isText: true };
  }
  const n = sample.length;

  // 1. URL columns
  let urlHits = 0;
  for (let i = 0; i < n; i += 1) {
    if (URL_EXACT_RE.test(sample[i])) urlHits += 1;
  }
  if (urlHits / n >= 0.7) {
    return { logical_type: "URL", mixed_subtype: null, isText: true };
  }

  // 2. Currency vs unparsed numeric strings
  let numHits = 0;
  let curSymHits = 0;
  for (let i = 0; i < n; i += 1) {
    const s = sample[i];
    if (CURRENCY_TOKEN_RE.test(s) && parseCurrencyValue(s) !== null) {
      numHits += 1;
      if (HAS_CURRENCY_SYM_RE.test(s)) curSymHits += 1;
    }
  }
  if (numHits / n >= 0.8) {
    if (curSymHits / n >= 0.15) {
      return { logical_type: "MIXED", mixed_subtype: "currency_numeric", isText: true };
    }
    return { logical_type: "MIXED", mixed_subtype: "numeric_string", isText: true };
  }

  // 3. Date strings
  const patternCounts = new Map<string, number>();
  let totalDateHits = 0;
  for (let i = 0; i < n; i += 1) {
    const p = datePatternName(sample[i]);
    if (p) {
      patternCounts.set(p, (patternCounts.get(p) || 0) + 1);
      totalDateHits += 1;
    }
  }
  if (totalDateHits / n >= 0.6) {
    if (patternCounts.size === 1 && patternCounts.has("iso") && totalDateHits / n >= 0.9) {
      return { logical_type: "DATE", mixed_subtype: null, isText: true };
    }
    return { logical_type: "MIXED", mixed_subtype: "mixed_dates", isText: true };
  }

  // 4. Free-text NLP corpus
  let charSum = 0;
  let wordSum = 0;
  for (let i = 0; i < n; i += 1) {
    charSum += sample[i].length;
    wordSum += sample[i].trim().split(/\s+/).length;
  }
  if (charSum / n >= 28.0 || wordSum / n >= 4.5) {
    return { logical_type: "TEXT", mixed_subtype: "nlp_corpus", isText: true };
  }

  return { logical_type: "STR", mixed_subtype: null, isText: true };
}

export function profileTable(table: LocalTable): DatasetProfile {
  const rowCount = table.rows.length;
  const colCount = table.columns.length;
  const totalCells = Math.max(rowCount * colCount, 1);

  let nullCells = 0;
  let duplicateRows = 0;
  if (rowCount > 0 && colCount > 0) {
    const seenRows = new Set<string>();
    for (let r = 0; r < rowCount; r += 1) {
      const row = table.rows[r];
      for (let c = 0; c < colCount; c += 1) {
        if (row[c] === null || row[c] === undefined) nullCells += 1;
      }
      const key = JSON.stringify(row);
      if (seenRows.has(key)) duplicateRows += 1;
      else seenRows.add(key);
    }
  }

  const completenessPct = roundTo(((totalCells - nullCells) / totalCells) * 100.0, 1);
  const uniquenessPct = roundTo(((rowCount - duplicateRows) / Math.max(rowCount, 1)) * 100.0, 1);

  const columnsProfile: ColumnProfile[] = [];
  let validTypedCols = 0;
  let totalDirtyTextCells = 0;

  for (let c = 0; c < colCount; c += 1) {
    const colName = table.columns[c];
    const colVals = new Array<CellValue>(rowCount);
    let nullCount = 0;
    const uniqueSet = new Set<string>();

    for (let r = 0; r < rowCount; r += 1) {
      const v = table.rows[r][c] ?? null;
      colVals[r] = v;
      if (v === null) {
        nullCount += 1;
      } else {
        uniqueSet.add(`${typeof v}:${String(v)}`);
      }
    }

    const kind = detectColumnKind(colVals);
    const logicalType = kind.logical_type;
    const mixedSubtype = kind.mixed_subtype;
    if (logicalType !== "MIXED") validTypedCols += 1;

    const nonNullCount = rowCount - nullCount;
    const nullPct = roundTo((nullCount / Math.max(rowCount, 1)) * 100.0, 2);
    const uniqueCount = uniqueSet.size;

    let wsCount = 0;
    let caseIssueCount = 0;
    let avgCharLen: number | null = null;
    let uppercaseCount = 0;
    let urlHtmlCount = 0;
    let punctuationCount = 0;
    let digitCount = 0;

    if (kind.isText) {
      const rawNonNull: string[] = [];
      let totalLen = 0;
      for (let r = 0; r < rowCount; r += 1) {
        const v = colVals[r];
        if (typeof v === "string") {
          rawNonNull.push(v);
          totalLen += v.length;
          if (v !== v.trim()) wsCount += 1;
        }
      }
      if (rawNonNull.length > 0) {
        totalDirtyTextCells += wsCount;
        avgCharLen = roundTo(totalLen / rawNonNull.length, 1);

        if (logicalType === "TEXT") {
          for (let i = 0; i < rawNonNull.length; i += 1) {
            const v = rawNonNull[i];
            if (UPPER_RE.test(v)) uppercaseCount += 1;
            if (URL_HTML_RE.test(v)) urlHtmlCount += 1;
            if (PUNCT_RE.test(v)) punctuationCount += 1;
            if (DIGIT_RE.test(v)) digitCount += 1;
          }
        }

        if (mixedSubtype === null && logicalType === "STR") {
          const stripped: string[] = [];
          for (let i = 0; i < rawNonNull.length; i += 1) {
            const tr = rawNonNull[i].trim();
            if (tr) stripped.push(tr);
          }
          const checkN = Math.min(stripped.length, 100);
          let codeHits = 0;
          for (let i = 0; i < checkN; i += 1) {
            if (stripped[i].includes("@") || /^[A-Z]{2,5}-\d+$/.test(stripped[i])) {
              codeHits += 1;
            }
          }
          const looksLikeEmailOrCode = checkN > 0 && codeHits / checkN > 0.5;
          if (!looksLikeEmailOrCode && stripped.length > 0) {
            const groups = new Map<string, Set<string>>();
            for (let i = 0; i < stripped.length; i += 1) {
              const v = stripped[i];
              const lo = v.toLowerCase();
              let set = groups.get(lo);
              if (!set) {
                set = new Set<string>();
                groups.set(lo, set);
              }
              set.add(v);
            }
            const colliding = new Set<string>();
            for (const [k, forms] of groups.entries()) {
              if (forms.size > 1) colliding.add(k);
            }
            if (colliding.size > 0) {
              for (let i = 0; i < stripped.length; i += 1) {
                const v = stripped[i];
                if (colliding.has(v.toLowerCase()) && v !== toTitleCase(v)) {
                  caseIssueCount += 1;
                }
              }
            } else if (wsCount > 0) {
              let hasUpperOrLower = false;
              let hasTitle = false;
              for (let i = 0; i < stripped.length; i += 1) {
                const v = stripped[i];
                if (isLowerStr(v) || isUpperStr(v)) hasUpperOrLower = true;
                if (v === toTitleCase(v) && !isUpperStr(v)) hasTitle = true;
              }
              if (hasUpperOrLower && hasTitle) {
                for (let i = 0; i < stripped.length; i += 1) {
                  if (stripped[i] !== toTitleCase(stripped[i])) caseIssueCount += 1;
                }
              }
            }
            totalDirtyTextCells += caseIssueCount;
          }
        }
      }
    }

    const colInfo: ColumnProfile = {
      name: colName,
      logical_type: logicalType,
      mixed_subtype: mixedSubtype,
      null_count: nullCount,
      null_pct: nullPct,
      unique_count: uniqueCount,
      non_null_count: nonNullCount,
      cardinality_label: `${uniqueCount.toLocaleString("en-US")} / ${nonNullCount.toLocaleString("en-US")}`,
      whitespace_count: wsCount,
      inconsistent_case_count: caseIssueCount,
      avg_char_len: avgCharLen,
      uppercase_count: uppercaseCount,
      url_html_count: urlHtmlCount,
      punctuation_count: punctuationCount,
      digit_count: digitCount,
      mean: null,
      median: null,
      std: null,
      min: null,
      max: null,
      skewness: null,
      iqr_outliers: null,
      iqr_lower: null,
      iqr_upper: null,
      top_values: [],
      histogram: [],
    };

    if (logicalType === "INT" || logicalType === "FLT") {
      const nums: number[] = [];
      for (let r = 0; r < rowCount; r += 1) {
        const n = toStrictNumber(colVals[r]);
        if (n !== null) nums.push(n);
      }
      const stats = computeStats(nums);
      if (stats) {
        colInfo.mean = safeFloat(stats.mean, 2);
        colInfo.median = safeFloat(stats.median, 2);
        colInfo.std = safeFloat(stats.std, 2);
        colInfo.min = safeFloat(stats.min, 2);
        colInfo.max = safeFloat(stats.max, 2);
        colInfo.skewness = nums.length >= 3 ? safeFloat(stats.skewness, 2) : 0.0;
        colInfo.iqr_outliers = stats.outliers;
        colInfo.iqr_lower = safeFloat(stats.low, 4);
        colInfo.iqr_upper = safeFloat(stats.high, 4);
        colInfo.histogram = numericHistogram(nums, 10);
      }
    } else {
      const counts = new Map<string, number>();
      for (let r = 0; r < rowCount; r += 1) {
        const v = colVals[r];
        if (v === null) continue;
        const sv = String(v);
        counts.set(sv, (counts.get(sv) || 0) + 1);
      }
      const sortedCounts = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      colInfo.top_values = sortedCounts.slice(0, 5).map(([val, cnt]) => ({
        value: val.slice(0, 60),
        count: cnt,
      }));
      const top10 = sortedCounts.slice(0, 10);
      const maxCnt = Math.max(top10[0]?.[1] || 1, 1);
      colInfo.histogram = top10.map(([val, cnt]) => ({
        label: val.slice(0, 48),
        count: cnt,
        height_pct: Math.max(6, Math.round((cnt / maxCnt) * 100)),
      }));

      if (mixedSubtype === "currency_numeric" || mixedSubtype === "numeric_string") {
        const parsedNums: number[] = [];
        for (let r = 0; r < rowCount; r += 1) {
          const p = parseCurrencyValue(colVals[r]);
          if (p !== null) parsedNums.push(p);
        }
        if (parsedNums.length >= 3) {
          const stats = computeStats(parsedNums);
          if (stats) {
            colInfo.iqr_lower = safeFloat(stats.low, 4);
            colInfo.iqr_upper = safeFloat(stats.high, 4);
            colInfo.skewness = safeFloat(stats.skewness, 2);
          }
        }
      }
    }

    columnsProfile.push(colInfo);
  }

  const typeValidityPct = (validTypedCols / Math.max(colCount, 1)) * 100.0;
  const textCleanlinessPct =
    ((totalCells - Math.min(totalDirtyTextCells, totalCells)) / totalCells) * 100.0;
  const validityPct = roundTo(0.65 * typeValidityPct + 0.35 * textCleanlinessPct, 1);
  const qualityScore = Math.round(
    Math.max(
      0,
      Math.min(100, 0.35 * completenessPct + 0.25 * uniquenessPct + 0.4 * validityPct)
    )
  );

  return {
    row_count: rowCount,
    col_count: colCount,
    null_cells: nullCells,
    duplicate_rows: duplicateRows,
    completeness_pct: completenessPct,
    uniqueness_pct: uniquenessPct,
    valid_typed_cols: validTypedCols,
    validity_pct: validityPct,
    quality_score: qualityScore,
    columns: columnsProfile,
  };
}

function serializeCell(v: CellValue): CellValue {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return null;
    return Number.isInteger(v) ? v : roundTo(v, 4);
  }
  if (typeof v === "boolean") return v;
  return String(v);
}

export function getPaginatedGrid(
  table: LocalTable,
  profile: DatasetProfile,
  options: {
    page?: number;
    pageSize?: number;
    search?: string;
    sortBy?: string | null;
    sortDir?: "asc" | "desc" | null;
  }
): PaginatedGrid {
  const totalRows = table.rows.length;
  const pageSize = Math.max(1, Math.min(options.pageSize || 15, 200));
  const colMetaMap = new Map<string, ColumnProfile>();
  for (const c of profile.columns) colMetaMap.set(c.name, c);

  let indices = Array.from({ length: totalRows }, (_, i) => i);

  const cleanSearch = (options.search || "").trim();
  if (cleanSearch && totalRows > 0 && table.columns.length > 0) {
    const needle = cleanSearch.toLowerCase();
    indices = indices.filter((idx) => {
      const row = table.rows[idx];
      for (let c = 0; c < row.length; c += 1) {
        const v = row[c];
        if (v !== null && String(v).toLowerCase().includes(needle)) return true;
      }
      return false;
    });
  }

  let appliedSortBy: string | null = null;
  let appliedSortDir: "asc" | "desc" | null = null;
  const sortColIdx = options.sortBy ? table.columns.indexOf(options.sortBy) : -1;
  if (sortColIdx >= 0 && (options.sortDir === "asc" || options.sortDir === "desc") && indices.length > 0) {
    appliedSortBy = options.sortBy!;
    appliedSortDir = options.sortDir;
    const dir = options.sortDir === "asc" ? 1 : -1;
    const meta = colMetaMap.get(appliedSortBy);
    const isCurrencySort =
      meta?.mixed_subtype === "currency_numeric" || meta?.mixed_subtype === "numeric_string";
    const isNumSort = meta?.logical_type === "INT" || meta?.logical_type === "FLT";

    const keys = indices.map((idx) => {
      const raw = table.rows[idx][sortColIdx];
      if (raw === null || raw === undefined) return { idx, key: null as string | number | null };
      if (isCurrencySort) return { idx, key: parseCurrencyValue(raw) };
      if (isNumSort) return { idx, key: toStrictNumber(raw) };
      return { idx, key: String(raw) };
    });

    keys.sort((a, b) => {
      if (a.key === null && b.key === null) return a.idx - b.idx;
      if (a.key === null) return 1; // na_position="last"
      if (b.key === null) return -1;
      if (typeof a.key === "number" && typeof b.key === "number") {
        if (a.key !== b.key) return (a.key - b.key) * dir;
        return a.idx - b.idx;
      }
      const cmp = String(a.key).localeCompare(String(b.key));
      return cmp !== 0 ? cmp * dir : a.idx - b.idx;
    });

    indices = keys.map((k) => k.idx);
  }

  const filteredRows = indices.length;
  const totalPages = Math.max(1, Math.ceil(filteredRows / pageSize));
  const safePage = Math.max(1, Math.min(options.page || 1, totalPages));
  const start = (safePage - 1) * pageSize;
  const end = Math.min(start + pageSize, filteredRows);
  const slice = indices.slice(start, end);

  const rowsOut: GridRow[] = slice.map((origIdx) => {
    const row = table.rows[origIdx];
    const cells: GridCell[] = table.columns.map((colName, cIdx) => {
      const rawVal = row[cIdx] ?? null;
      const meta = colMetaMap.get(colName);
      const isNull = rawVal === null || rawVal === undefined;
      let hasWs = false;
      let isWarn = false;

      if (!isNull) {
        if (typeof rawVal === "string" && rawVal !== rawVal.trim()) {
          hasWs = true;
          isWarn = true;
        } else if (meta && (meta.logical_type === "INT" || meta.logical_type === "FLT")) {
          if (meta.iqr_lower !== null && meta.iqr_upper !== null) {
            const num = toStrictNumber(rawVal);
            if (num !== null && (num < meta.iqr_lower || num > meta.iqr_upper)) {
              isWarn = true;
            }
          }
        } else if (meta && meta.mixed_subtype === "currency_numeric") {
          if (meta.iqr_upper !== null) {
            const parsed = parseCurrencyValue(rawVal);
            if (parsed !== null && parsed > meta.iqr_upper * 3) {
              isWarn = true;
            }
          }
        }
      }

      return {
        value: serializeCell(rawVal),
        is_null: isNull,
        is_warn: isWarn,
        has_ws: hasWs,
      };
    });

    return { row_num: origIdx + 1, cells };
  });

  return {
    page: safePage,
    page_size: pageSize,
    total_rows: totalRows,
    filtered_rows: filteredRows,
    total_pages: totalPages,
    start_row: filteredRows > 0 ? start + 1 : 0,
    end_row: end,
    search: cleanSearch,
    sort_by: appliedSortBy,
    sort_dir: appliedSortDir,
    rows: rowsOut,
  };
}

function formatNumExample(val: number): string {
  if (val >= 1000 && Number.isInteger(val)) {
    return val.toLocaleString("en-US");
  }
  return val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function generateSuggestions(
  rawTable: LocalTable,
  rawProfile: DatasetProfile,
  currentProfile: DatasetProfile
): Suggestion[] {
  const suggestions: Suggestion[] = [];
  const currCols = new Map<string, ColumnProfile>();
  for (const c of currentProfile.columns) currCols.set(c.name, c);
  const totalRows = Math.max(rawProfile.row_count, 1);

  // 1. Exact duplicates
  if (rawProfile.duplicate_rows > 0) {
    const dupPct = roundTo((rawProfile.duplicate_rows / totalRows) * 100.0, 2);
    suggestions.push({
      id: "sug_duplicates",
      code: "DUPLICATE_ROWS",
      column: null,
      applied: currentProfile.duplicate_rows === 0,
      informational: false,
      params: {
        total_duplicates: rawProfile.duplicate_rows,
        duplicate_pct: dupPct,
      },
      steps: [{ op: "drop_duplicates", params: { subset: null, keep: "first" } }],
    });
  }

  // 2. Non-snake_case headers
  const isMessyHeader = (name: string) => /[A-Z \-.]/.test(name);
  const messyHeaders = rawProfile.columns.map((c) => c.name).filter(isMessyHeader);
  if (messyHeaders.length > 0) {
    const currMessy = currentProfile.columns.map((c) => c.name).filter(isMessyHeader);
    suggestions.push({
      id: "sug_snake_case_headers",
      code: "NON_SNAKE_HEADERS",
      column: messyHeaders[0],
      applied: currMessy.length === 0,
      informational: false,
      params: { count: messyHeaders.length, example: messyHeaders[0] },
      steps: [{ op: "snake_case_headers", params: {} }],
    });
  }

  // 3. Per-column diagnostics
  for (const col of rawProfile.columns) {
    const name = col.name;
    const curr = currCols.get(name);
    const ltype = col.logical_type;
    const subtype = col.mixed_subtype;
    const ws = col.whitespace_count;
    const caseCnt = col.inconsistent_case_count;

    // 3a. Categorical string whitespace / casing
    if (ltype === "STR" && (ws > 0 || caseCnt > 0)) {
      let code: string;
      let steps: SuggestionStepSpec[];
      let resolved: boolean;
      if (ws > 0 && caseCnt > 0) {
        code = "WHITESPACE_AND_CASING";
        steps = [
          { op: "trim_whitespace", params: { column: name } },
          { op: "change_case", params: { column: name, case_type: "title" } },
        ];
        resolved = !curr || (curr.whitespace_count === 0 && curr.inconsistent_case_count === 0);
      } else if (ws > 0) {
        code = "WHITESPACE_ONLY";
        steps = [{ op: "trim_whitespace", params: { column: name } }];
        resolved = !curr || curr.whitespace_count === 0;
      } else {
        code = "INCONSISTENT_CASING";
        steps = [{ op: "change_case", params: { column: name, case_type: "title" } }];
        resolved = !curr || curr.inconsistent_case_count === 0;
      }

      suggestions.push({
        id: `sug_text_${name}`,
        code,
        column: name,
        applied: resolved,
        informational: false,
        params: { column: name, whitespace_count: ws, case_count: caseCnt },
        steps,
      });
    }

    // 3b. Free-text NLP corpus
    if (ltype === "TEXT") {
      const upCnt = col.uppercase_count;
      const punctCnt = col.punctuation_count;
      const urlCnt = col.url_html_count;
      if (upCnt > 0 || punctCnt > 0 || urlCnt > 0 || ws > 0) {
        const resolved =
          !curr ||
          (curr.uppercase_count === 0 &&
            curr.punctuation_count === 0 &&
            curr.url_html_count === 0 &&
            curr.whitespace_count === 0);
        suggestions.push({
          id: `sug_nlp_${name}`,
          code: "NLP_CORPUS_PREPROCESS",
          column: name,
          applied: resolved,
          informational: false,
          params: {
            column: name,
            avg_char_len: col.avg_char_len || 0,
            uppercase_count: upCnt,
            punctuation_count: punctCnt,
            url_html_count: urlCnt,
            whitespace_count: ws,
          },
          steps: [
            { op: "nlp_case_folding", params: { column: name } },
            {
              op: "nlp_cleansing",
              params: {
                column: name,
                remove_urls_html: true,
                remove_punctuation: true,
                remove_numbers: false,
                normalize_whitespace: true,
              },
            },
          ],
        });
      }
    }

    // 3c. Currency strings vs unparsed plain numeric strings
    if (ltype === "MIXED" && (subtype === "currency_numeric" || subtype === "numeric_string")) {
      const isCurrency = subtype === "currency_numeric";
      const colIdx = rawTable.columns.indexOf(name);
      const parsedNums: number[] = [];
      if (colIdx >= 0) {
        for (let r = 0; r < rawTable.rows.length; r += 1) {
          const p = parseCurrencyValue(rawTable.rows[r][colIdx]);
          if (p !== null) parsedNums.push(p);
        }
      }
      const stats = computeStats(parsedNums);
      const skew = stats && parsedNums.length >= 3 && Number.isFinite(stats.skewness) ? roundTo(stats.skewness, 2) : 0.0;
      const maxVal = stats ? stats.max : 0.0;
      const nullCnt = col.null_count;
      const nullPct = col.null_pct;

      let code: string;
      let steps: SuggestionStepSpec[];
      let resolved: boolean;

      if (nullCnt > 0 && nullPct <= 45.0) {
        const imputeMethod = Math.abs(skew) > 1.0 ? "median" : "mean";
        if (isCurrency) {
          code = imputeMethod === "median" ? "CURRENCY_SKEWED_NULLS" : "CURRENCY_WITH_NULLS";
        } else {
          code = imputeMethod === "median" ? "NUMERIC_STRING_SKEWED_NULLS" : "NUMERIC_STRING_WITH_NULLS";
        }
        steps = [
          { op: "parse_currency", params: { column: name } },
          { op: "impute_missing", params: { column: name, method: imputeMethod } },
        ];
        resolved =
          !curr ||
          ((curr.logical_type === "INT" || curr.logical_type === "FLT") && curr.null_count === 0);
      } else {
        code = isCurrency ? "PARSE_CURRENCY_ONLY" : "NUMERIC_STRING_ONLY";
        steps = [{ op: "parse_currency", params: { column: name } }];
        resolved = !curr || curr.logical_type === "INT" || curr.logical_type === "FLT";
      }

      suggestions.push({
        id: `sug_numstr_${name}`,
        code,
        column: name,
        applied: resolved,
        informational: false,
        params: {
          column: name,
          null_count: nullCnt,
          null_pct: nullPct,
          skewness: skew,
          max_example: formatNumExample(maxVal),
        },
        steps,
      });
    }

    // 3d. Mixed dates
    if (ltype === "MIXED" && subtype === "mixed_dates") {
      const resolved = !curr || curr.logical_type === "DATE";
      suggestions.push({
        id: `sug_dates_${name}`,
        code: "MIXED_DATE_FORMATS",
        column: name,
        applied: resolved,
        informational: false,
        params: { column: name },
        steps: [{ op: "standardize_date", params: { column: name } }],
      });
    }

    // 3e. Native numeric nulls & outliers
    if (ltype === "INT" || ltype === "FLT") {
      const nullCnt = col.null_count;
      const nullPct = col.null_pct;
      const skew = col.skewness || 0;
      const outliers = col.iqr_outliers || 0;

      if (nullCnt > 0 && nullPct <= 45.0) {
        const method = Math.abs(skew) > 1.0 ? "median" : "mean";
        const code = method === "median" ? "NUMERIC_NULLS_MEDIAN" : "NUMERIC_NULLS_MEAN";
        suggestions.push({
          id: `sug_num_nulls_${name}`,
          code,
          column: name,
          applied: !curr || curr.null_count === 0,
          informational: false,
          params: {
            column: name,
            null_count: nullCnt,
            null_pct: nullPct,
            skewness: roundTo(skew, 2),
          },
          steps: [{ op: "impute_missing", params: { column: name, method } }],
        });
      }

      if (outliers > 0) {
        suggestions.push({
          id: `sug_outliers_${name}`,
          code: "NUMERIC_IQR_OUTLIERS",
          column: name,
          applied: !curr || (curr.iqr_outliers || 0) === 0,
          informational: false,
          params: {
            column: name,
            outlier_count: outliers,
            outlier_pct: roundTo((outliers / Math.max(col.non_null_count, 1)) * 100.0, 2),
          },
          steps: [
            {
              op: "handle_outliers",
              params: { column: name, method: "iqr", action: "winsorize" },
            },
          ],
        });
      }
    }

    // 3f. High-null ratio notice
    if (col.null_pct >= 45.0 && name.toLowerCase() !== "notes" && name.toLowerCase() !== "note") {
      suggestions.push({
        id: `sug_high_null_${name}`,
        code: "HIGH_NULL_RATIO",
        column: name,
        applied: !curr,
        informational: true,
        params: { column: name, null_pct: col.null_pct, null_count: col.null_count },
        steps: [],
      });
    }
  }

  return suggestions;
}

export function buildSafeTrimSteps(currentProfile: DatasetProfile): SuggestionStepSpec[] {
  const steps: SuggestionStepSpec[] = [];
  if (currentProfile.duplicate_rows > 0) {
    steps.push({ op: "drop_duplicates", params: { subset: null, keep: "first" } });
  }
  for (const col of currentProfile.columns) {
    if (col.whitespace_count > 0) {
      steps.push({ op: "trim_whitespace", params: { column: col.name } });
    }
  }
  return steps;
}

function cloneTable(table: LocalTable): LocalTable {
  return {
    columns: [...table.columns],
    rows: table.rows.map((r) => [...r]),
  };
}

function isColumnText(table: LocalTable, colIdx: number): boolean {
  let nonNull = 0;
  let allNum = true;
  let allBool = true;
  for (let r = 0; r < table.rows.length; r += 1) {
    const v = table.rows[r][colIdx];
    if (v === null || v === undefined) continue;
    nonNull += 1;
    if (typeof v !== "number") allNum = false;
    if (typeof v !== "boolean") allBool = false;
  }
  if (nonNull === 0) return true;
  return !allNum && !allBool;
}

function isColumnNumeric(table: LocalTable, colIdx: number): boolean {
  let nonNull = 0;
  for (let r = 0; r < table.rows.length; r += 1) {
    const v = table.rows[r][colIdx];
    if (v === null || v === undefined) continue;
    nonNull += 1;
    if (typeof v !== "number") return false;
  }
  return nonNull > 0;
}

function isColumnInteger(table: LocalTable, colIdx: number): boolean {
  let nonNull = 0;
  for (let r = 0; r < table.rows.length; r += 1) {
    const v = table.rows[r][colIdx];
    if (v === null || v === undefined) continue;
    nonNull += 1;
    if (typeof v !== "number" || !Number.isInteger(v)) return false;
  }
  return nonNull > 0;
}

function toSnakeCase(name: string): string {
  const s = name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return s || "column";
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseSingleDate(val: CellValue): CellValue {
  if (val === null || val === undefined) return null;
  const raw = String(val).trim();
  if (!raw) return null;

  // Strip optional time portion HH:MM:SS
  const datePart = raw.split(/[T ]/)[0];
  let m: RegExpMatchArray | null;

  // YYYY-MM-DD or YYYY/MM/DD
  m = datePart.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (isValidYmd(y, mo, d)) return `${y}-${pad2(mo)}-${pad2(d)}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY (dayfirst, fallback to MM/DD/YYYY if first > 12 invalid)
  m = datePart.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = Number(m[3]);
    if (isValidYmd(y, b, a)) return `${y}-${pad2(b)}-${pad2(a)}`;
    if (isValidYmd(y, a, b)) return `${y}-${pad2(a)}-${pad2(b)}`;
  }

  // Fallback JS Date.parse
  const ts = Date.parse(raw);
  if (Number.isFinite(ts)) {
    const dt = new Date(ts);
    return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  }
  return raw;
}

function pythonSplit(text: string, delim: string, maxSplits: number): string[] {
  const parts: string[] = [];
  let remaining = text;
  for (let i = 0; i < maxSplits; i += 1) {
    const idx = remaining.indexOf(delim);
    if (idx === -1) break;
    parts.push(remaining.slice(0, idx));
    remaining = remaining.slice(idx + delim.length);
  }
  parts.push(remaining);
  return parts;
}

function setColumnValues(table: LocalTable, colName: string, values: CellValue[]): void {
  const existingIdx = table.columns.indexOf(colName);
  if (existingIdx >= 0) {
    for (let r = 0; r < table.rows.length; r += 1) {
      table.rows[r][existingIdx] = values[r] ?? null;
    }
  } else {
    table.columns.push(colName);
    for (let r = 0; r < table.rows.length; r += 1) {
      table.rows[r].push(values[r] ?? null);
    }
  }
}

function resolveTargetColumn(col: string, params: Record<string, unknown>): string {
  const custom = String(params.output_column || "").trim();
  return custom || col;
}

export function applyStep(table: LocalTable, op: string, params: Record<string, unknown>): LocalTable {
  const out = cloneTable(table);
  const col = typeof params.column === "string" ? params.column : "";
  const colIdx = col ? out.columns.indexOf(col) : -1;

  if (op === "filter_rows") {
    if (colIdx < 0) return out;
    const operator = String(params.operator || "eq").toLowerCase();
    const mode = String(params.mode || "keep").toLowerCase();
    const rawVal = params.value ?? "";
    const isNumCol = isColumnNumeric(out, colIdx);

    if (operator === "gt" || operator === "gte" || operator === "lt" || operator === "lte") {
      const threshold = Number(rawVal);
      if (String(rawVal).trim() === "" || !Number.isFinite(threshold)) return out;
      out.rows = out.rows.filter((row) => {
        const num = toStrictNumber(row[colIdx]);
        let hit = false;
        if (num !== null) {
          if (operator === "gt") hit = num > threshold;
          else if (operator === "gte") hit = num >= threshold;
          else if (operator === "lt") hit = num < threshold;
          else hit = num <= threshold;
        }
        return mode === "keep" ? hit : !hit;
      });
      return out;
    }

    if (operator === "is_null" || operator === "not_null") {
      out.rows = out.rows.filter((row) => {
        const isNull = row[colIdx] === null || row[colIdx] === undefined;
        const hit = operator === "is_null" ? isNull : !isNull;
        return mode === "keep" ? hit : !hit;
      });
      return out;
    }

    if (operator === "eq" || operator === "neq") {
      const numTarget = String(rawVal).trim() !== "" ? Number(rawVal) : NaN;
      const useNum = isNumCol && Number.isFinite(numTarget);
      const targetStr = String(rawVal).trim().toLowerCase();
      out.rows = out.rows.filter((row) => {
        const v = row[colIdx];
        let eq = false;
        if (v !== null && v !== undefined) {
          if (useNum) {
            const num = toStrictNumber(v);
            eq = num !== null && num === numTarget;
          } else {
            eq = String(v).trim().toLowerCase() === targetStr;
          }
        }
        const hit = operator === "eq" ? eq : !eq;
        return mode === "keep" ? hit : !hit;
      });
      return out;
    }

    if (operator === "contains" || operator === "not_contains") {
      const needle = String(rawVal).toLowerCase();
      out.rows = out.rows.filter((row) => {
        const v = row[colIdx];
        const has = v !== null && v !== undefined && String(v).toLowerCase().includes(needle);
        const hit = operator === "contains" ? has : !has;
        return mode === "keep" ? hit : !hit;
      });
      return out;
    }
    return out;
  }

  if (op === "drop_missing_rows") {
    if (!col || col === "__all__") {
      out.rows = out.rows.filter((row) => row.every((c) => c !== null && c !== undefined));
    } else if (colIdx >= 0) {
      out.rows = out.rows.filter((row) => row[colIdx] !== null && row[colIdx] !== undefined);
    }
    return out;
  }

  if (op === "impute_missing") {
    if (colIdx < 0) return out;
    const method = String(params.method || "median").toLowerCase();

    if (method === "ffill") {
      let last: CellValue = null;
      for (let r = 0; r < out.rows.length; r += 1) {
        if (out.rows[r][colIdx] !== null) last = out.rows[r][colIdx];
        else if (last !== null) out.rows[r][colIdx] = last;
      }
      return out;
    }

    if (method === "bfill") {
      let next: CellValue = null;
      for (let r = out.rows.length - 1; r >= 0; r -= 1) {
        if (out.rows[r][colIdx] !== null) next = out.rows[r][colIdx];
        else if (next !== null) out.rows[r][colIdx] = next;
      }
      return out;
    }

    if (method === "constant") {
      const rawFill = params.value ?? "";
      let fillVal: CellValue = String(rawFill);
      if (isColumnNumeric(out, colIdx)) {
        const parsed = Number(rawFill);
        if (String(rawFill).trim() !== "" && Number.isFinite(parsed)) {
          fillVal = parsed;
        }
      }
      for (let r = 0; r < out.rows.length; r += 1) {
        if (out.rows[r][colIdx] === null) out.rows[r][colIdx] = fillVal;
      }
      return out;
    }

    if (method === "mode") {
      const freq = new Map<string, { val: CellValue; count: number }>();
      for (let r = 0; r < out.rows.length; r += 1) {
        const v = out.rows[r][colIdx];
        if (v === null) continue;
        const k = `${typeof v}:${String(v)}`;
        const entry = freq.get(k);
        if (entry) entry.count += 1;
        else freq.set(k, { val: v, count: 1 });
      }
      let best: { val: CellValue; count: number } | null = null;
      for (const entry of freq.values()) {
        if (!best || entry.count > best.count) best = entry;
      }
      if (best) {
        for (let r = 0; r < out.rows.length; r += 1) {
          if (out.rows[r][colIdx] === null) out.rows[r][colIdx] = best.val;
        }
      }
      return out;
    }

    // median or mean
    const nums: number[] = [];
    for (let r = 0; r < out.rows.length; r += 1) {
      const n = toStrictNumber(out.rows[r][colIdx]);
      if (n !== null) nums.push(n);
    }
    const stats = computeStats(nums);
    if (!stats) return out;
    const statVal = method === "median" ? stats.median : stats.mean;
    for (let r = 0; r < out.rows.length; r += 1) {
      const n = toStrictNumber(out.rows[r][colIdx]);
      out.rows[r][colIdx] = n === null ? statVal : n;
    }
    return out;
  }

  if (op === "drop_duplicates") {
    let subsetCols: number[] | null = null;
    const rawSub = params.subset;
    if (typeof rawSub === "string" && rawSub && rawSub !== "__all__") {
      const idx = out.columns.indexOf(rawSub);
      if (idx >= 0) subsetCols = [idx];
    } else if (Array.isArray(rawSub)) {
      const idxs = rawSub
        .map((c) => out.columns.indexOf(String(c)))
        .filter((idx) => idx >= 0);
      if (idxs.length > 0) subsetCols = idxs;
    }
    const keep = params.keep === "last" ? "last" : "first";
    const keyOf = (row: CellValue[]) =>
      subsetCols ? JSON.stringify(subsetCols.map((i) => row[i])) : JSON.stringify(row);

    if (keep === "first") {
      const seen = new Set<string>();
      const nextRows: CellValue[][] = [];
      for (let r = 0; r < out.rows.length; r += 1) {
        const k = keyOf(out.rows[r]);
        if (!seen.has(k)) {
          seen.add(k);
          nextRows.push(out.rows[r]);
        }
      }
      out.rows = nextRows;
    } else {
      const seen = new Set<string>();
      const keepMask = new Array<boolean>(out.rows.length).fill(false);
      for (let r = out.rows.length - 1; r >= 0; r -= 1) {
        const k = keyOf(out.rows[r]);
        if (!seen.has(k)) {
          seen.add(k);
          keepMask[r] = true;
        }
      }
      out.rows = out.rows.filter((_, idx) => keepMask[idx]);
    }
    return out;
  }

  if (op === "handle_outliers") {
    if (colIdx < 0) return out;
    const nums: number[] = [];
    for (let r = 0; r < out.rows.length; r += 1) {
      const n = toStrictNumber(out.rows[r][colIdx]);
      if (n !== null) nums.push(n);
    }
    if (nums.length < 4) return out;
    const stats = computeStats(nums);
    if (!stats) return out;

    const method = String(params.method || "iqr").toLowerCase();
    const action = String(params.action || "winsorize").toLowerCase();
    let low: number;
    let high: number;
    if (method === "zscore") {
      if (!stats.std || stats.std === 0) return out;
      low = stats.mean - 3.0 * stats.std;
      high = stats.mean + 3.0 * stats.std;
    } else {
      if (stats.iqr === 0) return out;
      low = stats.low;
      high = stats.high;
    }

    if (action === "remove") {
      out.rows = out.rows.filter((row) => {
        const n = toStrictNumber(row[colIdx]);
        return n === null || (n >= low && n <= high);
      });
    } else {
      const wasInt = isColumnInteger(out, colIdx);
      let hasNull = false;
      for (let r = 0; r < out.rows.length; r += 1) {
        if (out.rows[r][colIdx] === null) hasNull = true;
      }
      for (let r = 0; r < out.rows.length; r += 1) {
        const n = toStrictNumber(out.rows[r][colIdx]);
        if (n !== null) {
          const clipped = Math.min(high, Math.max(low, n));
          out.rows[r][colIdx] = wasInt && !hasNull ? Math.round(clipped) : clipped;
        }
      }
    }
    return out;
  }

  if (op === "trim_whitespace") {
    const collapseInternal = params.collapse_internal !== false;
    const targetIdxs =
      !col || col === "__all_str__"
        ? out.columns.map((_, i) => i).filter((i) => isColumnText(out, i))
        : colIdx >= 0 && isColumnText(out, colIdx)
        ? [colIdx]
        : [];
    for (const idx of targetIdxs) {
      for (let r = 0; r < out.rows.length; r += 1) {
        const v = out.rows[r][idx];
        if (typeof v === "string") {
          out.rows[r][idx] = collapseInternal ? v.replace(MULTI_SPACE_RE, " ").trim() : v.trim();
        }
      }
    }
    return out;
  }

  if (op === "string_length") {
    if (colIdx < 0) return out;
    const targetCol = String(params.output_column || "").trim() || `${col}_len`;
    const values: CellValue[] = out.rows.map((row) => {
      const v = row[colIdx];
      return v === null || v === undefined ? null : String(v).length;
    });
    setColumnValues(out, targetCol, values);
    return out;
  }

  if (op === "change_case") {
    if (colIdx < 0 || !isColumnText(out, colIdx)) return out;
    const ct = String(params.case_type || "title").toLowerCase();
    for (let r = 0; r < out.rows.length; r += 1) {
      const v = out.rows[r][colIdx];
      if (typeof v === "string") {
        if (ct === "lower") out.rows[r][colIdx] = v.toLowerCase();
        else if (ct === "upper") out.rows[r][colIdx] = v.toUpperCase();
        else out.rows[r][colIdx] = toTitleCase(v);
      }
    }
    return out;
  }

  if (op === "parse_currency") {
    if (colIdx < 0) return out;
    for (let r = 0; r < out.rows.length; r += 1) {
      out.rows[r][colIdx] = parseCurrencyValue(out.rows[r][colIdx]);
    }
    return out;
  }

  if (op === "standardize_date") {
    if (colIdx < 0) return out;
    for (let r = 0; r < out.rows.length; r += 1) {
      out.rows[r][colIdx] = parseSingleDate(out.rows[r][colIdx]);
    }
    return out;
  }

  if (op === "replace_text") {
    if (colIdx < 0) return out;
    const findStr = String(params.find ?? "");
    const replaceStr = String(params.replace ?? "");
    const useRegex = Boolean(params.regex);
    if (!findStr) return out;
    let rx: RegExp | null = null;
    if (useRegex) {
      try {
        rx = new RegExp(findStr, "g");
      } catch {
        return out;
      }
    }
    for (let r = 0; r < out.rows.length; r += 1) {
      const v = out.rows[r][colIdx];
      if (typeof v === "string") {
        out.rows[r][colIdx] = rx ? v.replace(rx, replaceStr) : v.split(findStr).join(replaceStr);
      }
    }
    return out;
  }

  if (op === "snake_case_headers") {
    const seen = new Map<string, number>();
    out.columns = out.columns.map((c) => {
      const base = toSnakeCase(c);
      const cnt = (seen.get(base) || 0) + 1;
      seen.set(base, cnt);
      return cnt === 1 ? base : `${base}_${cnt}`;
    });
    return out;
  }

  if (op === "rename_column") {
    const newName = String(params.new_name || "").trim();
    if (colIdx >= 0 && newName && !out.columns.includes(newName)) {
      out.columns[colIdx] = newName;
    }
    return out;
  }

  if (op === "cast_type") {
    if (colIdx < 0) return out;
    const target = String(params.target_type || "str").toLowerCase();
    const truthy = new Set(["true", "1", "yes", "y", "ya", "t"]);
    const falsy = new Set(["false", "0", "no", "n", "tidak", "f"]);
    for (let r = 0; r < out.rows.length; r += 1) {
      const v = out.rows[r][colIdx];
      if (v === null || v === undefined) {
        out.rows[r][colIdx] = null;
        continue;
      }
      if (target === "int") {
        const n = toStrictNumber(v);
        out.rows[r][colIdx] = n === null ? null : Math.round(n);
      } else if (target === "float") {
        out.rows[r][colIdx] = toStrictNumber(v);
      } else if (target === "str") {
        out.rows[r][colIdx] = String(v);
      } else if (target === "datetime") {
        const parsed = parseSingleDate(v);
        out.rows[r][colIdx] =
          typeof parsed === "string" && ISO_DATE_RE.test(parsed) ? parsed : null;
      } else if (target === "bool") {
        if (typeof v === "boolean") out.rows[r][colIdx] = v;
        else {
          const sVal = String(v).trim().toLowerCase();
          if (truthy.has(sVal)) out.rows[r][colIdx] = true;
          else if (falsy.has(sVal)) out.rows[r][colIdx] = false;
          else out.rows[r][colIdx] = null;
        }
      }
    }
    return out;
  }

  if (op === "drop_column") {
    if (colIdx >= 0 && out.columns.length > 1) {
      out.columns.splice(colIdx, 1);
      for (let r = 0; r < out.rows.length; r += 1) {
        out.rows[r].splice(colIdx, 1);
      }
    }
    return out;
  }

  if (op === "split_column") {
    if (colIdx < 0) return out;
    const delim = String(params.delimiter ?? ",");
    if (!delim) return out;
    const maxSplits = Math.max(1, Math.min(5, Number(params.max_splits ?? 1) || 1));
    const prefix = String(params.prefix || "").trim() || col;
    const numParts = maxSplits + 1;

    const partCols: CellValue[][] = Array.from({ length: numParts }, () =>
      new Array<CellValue>(out.rows.length).fill(null)
    );
    for (let r = 0; r < out.rows.length; r += 1) {
      const v = out.rows[r][colIdx];
      if (v === null || v === undefined) continue;
      const parts = pythonSplit(String(v), delim, maxSplits).map((p) => p.trim());
      for (let p = 0; p < numParts; p += 1) {
        partCols[p][r] = p < parts.length ? parts[p] : null;
      }
    }
    for (let p = 0; p < numParts; p += 1) {
      setColumnValues(out, `${prefix}_${p + 1}`, partCols[p]);
    }
    return out;
  }

  if (op === "merge_columns") {
    const secondCol = String(params.second_column || "").trim();
    const secIdx = out.columns.indexOf(secondCol);
    if (colIdx < 0 || secIdx < 0) return out;
    const sep = String(params.separator ?? " ");
    const targetCol = String(params.output_column || "").trim() || `${col}_${secondCol}`;
    const merged: CellValue[] = out.rows.map((row) => {
      const parts: string[] = [];
      const a = row[colIdx];
      const b = row[secIdx];
      if (a !== null && a !== undefined && String(a) !== "") parts.push(String(a));
      if (b !== null && b !== undefined && String(b) !== "") parts.push(String(b));
      return parts.length > 0 ? parts.join(sep) : null;
    });
    setColumnValues(out, targetCol, merged);
    return out;
  }

  // --- NLP Preprocessing ---
  if (op === "nlp_case_folding") {
    if (colIdx < 0) return out;
    const targetCol = resolveTargetColumn(col, params);
    const values: CellValue[] = out.rows.map((row) => {
      const v = row[colIdx];
      return typeof v === "string" ? v.toLowerCase().trim() : v;
    });
    setColumnValues(out, targetCol, values);
    return out;
  }

  if (op === "nlp_cleansing") {
    if (colIdx < 0) return out;
    const targetCol = resolveTargetColumn(col, params);
    const rmUrlHtml = params.remove_urls_html !== false;
    const rmPunct = params.remove_punctuation !== false;
    const rmNums = Boolean(params.remove_numbers);
    const normWs = params.normalize_whitespace !== false;

    const values: CellValue[] = out.rows.map((row) => {
      const v = row[colIdx];
      if (typeof v !== "string") return v;
      let sVal = v.replace(MOJIBAKE_RE, " ");
      if (rmUrlHtml) {
        sVal = sVal.replace(HTML_TAG_RE, " ").replace(HTML_ENTITY_RE, " ").replace(URL_RE, " ");
      }
      if (rmPunct) {
        sVal = sVal.replace(PUNCT_SYM_RE, " ");
      }
      if (rmNums) {
        sVal = sVal.replace(DIGITS_RE, " ");
      }
      if (normWs) {
        sVal = sVal.replace(MULTI_SPACE_RE, " ").trim();
      }
      return sVal;
    });
    setColumnValues(out, targetCol, values);
    return out;
  }

  if (op === "nlp_stopwords") {
    if (colIdx < 0) return out;
    const targetCol = resolveTargetColumn(col, params);
    const langMode = String(params.language || "en").toLowerCase();
    const isStop = (w: string) => {
      if (langMode === "id") return STOPWORDS_ID.has(w);
      if (langMode === "both") return STOPWORDS_ID.has(w) || STOPWORDS_EN.has(w);
      return STOPWORDS_EN.has(w);
    };
    const stripPunct = /^[.,!?;:()[\]{}"'`~-]+|[.,!?;:()[\]{}"'`~-]+$/g;

    const values: CellValue[] = out.rows.map((row) => {
      const v = row[colIdx];
      if (typeof v !== "string") return v;
      const tokens = v.trim().split(/\s+/).filter(Boolean);
      const kept = tokens.filter((tok) => !isStop(tok.replace(stripPunct, "").toLowerCase()));
      return kept.join(" ");
    });
    setColumnValues(out, targetCol, values);
    return out;
  }

  if (op === "nlp_tokenize") {
    if (colIdx < 0) return out;
    const targetCol = resolveTargetColumn(col, params);
    const minLen = Math.max(1, Number(params.min_token_len ?? 2) || 2);
    const values: CellValue[] = out.rows.map((row) => {
      const v = row[colIdx];
      if (typeof v !== "string") return v;
      const matches = v.match(WORD_TOKEN_RE) || [];
      return matches.filter((tok) => tok.length >= minLen).join(" ");
    });
    setColumnValues(out, targetCol, values);
    return out;
  }

  return out;
}

export function executePipeline(rawTable: LocalTable, steps: PipelineStep[]): LocalTable {
  let current = cloneTable(rawTable);
  for (const step of steps) {
    if (step.enabled === false) continue;
    current = applyStep(current, step.op, step.params || {});
  }
  return current;
}

// --- Standalone Pandas 3.0 Code Generator (exact parity with backend/app/engine/codegen.py) ---

function pyQuote(val: string): string {
  return JSON.stringify(val);
}

function formatPySetLiteral(name: string, words: ReadonlySet<string>): string[] {
  const sortedWords = Array.from(words).sort();
  const lines = [`${name} = {`];
  for (let i = 0; i < sortedWords.length; i += 10) {
    const chunk = sortedWords
      .slice(i, i + 10)
      .map((w) => JSON.stringify(w))
      .join(", ");
    lines.push(`    ${chunk},`);
  }
  lines.push("}");
  return lines;
}

function stepComment(op: string, params: Record<string, unknown>, lang: Locale): string {
  const col = String(params.column ?? "");
  const isId = lang === "id";

  switch (op) {
    case "filter_rows": {
      const opCode = String(params.operator ?? "eq");
      const mode = String(params.mode ?? "keep");
      const val = String(params.value ?? "");
      const verb = isId ? (mode === "keep" ? "Pertahankan" : "Hapus") : mode === "keep" ? "Keep" : "Drop";
      if (opCode === "is_null" || opCode === "not_null") {
        return isId ? `${verb} baris saat ${col} ${opCode}` : `${verb} rows where ${col} ${opCode}`;
      }
      return isId
        ? `${verb} baris saat ${col} ${opCode} ${val}`
        : `${verb} rows where ${col} ${opCode} ${val}`;
    }
    case "drop_missing_rows":
      if (!col || col === "__all__") {
        return isId ? "Hapus baris yang memiliki nilai kosong" : "Drop rows with missing values";
      }
      return isId ? `Hapus baris kosong pada ${col}` : `Drop rows with nulls in ${col}`;
    case "impute_missing": {
      const method = String(params.method ?? "median");
      return isId ? `Imputasi nilai kosong: ${col} (${method})` : `Impute missing values: ${col} (${method})`;
    }
    case "drop_duplicates": {
      const subset = params.subset;
      const keep = String(params.keep ?? "first");
      if (subset && subset !== "__all__") {
        const colsTxt = Array.isArray(subset) ? subset.join(", ") : String(subset);
        return isId
          ? `Deduplikasi pada ${colsTxt} (keep=${keep})`
          : `Drop duplicates on ${colsTxt} (keep=${keep})`;
      }
      return isId
        ? `Hapus baris duplikat identik (keep=${keep})`
        : `Drop exact duplicate rows (keep=${keep})`;
    }
    case "handle_outliers": {
      const method = String(params.method ?? "iqr").toUpperCase();
      const action = String(params.action ?? "winsorize");
      return isId
        ? `Tangani outlier ${method} pada ${col} (${action})`
        : `Handle ${method} outliers on ${col} (${action})`;
    }
    case "trim_whitespace":
      if (!col || col === "__all_str__") {
        return isId
          ? "Rapikan spasi berlebih pada semua kolom teks"
          : "Trim and normalize spaces on all text columns";
      }
      return isId ? `Rapikan spasi berlebih pada ${col}` : `Trim and normalize spaces on ${col}`;
    case "string_length": {
      const tgtLen = String(params.output_column || "").trim() || `${col}_len`;
      return isId
        ? `Hitung panjang karakter ${col} -> ${tgtLen}`
        : `Compute character length of ${col} -> ${tgtLen}`;
    }
    case "split_column": {
      const prefix = String(params.prefix || "").trim() || col;
      return isId ? `Pecah kolom ${col} menjadi ${prefix}_1, ...` : `Split column ${col} into ${prefix}_1, ...`;
    }
    case "merge_columns": {
      const sec = String(params.second_column || "");
      const tgtM = String(params.output_column || "").trim() || `${col}_${sec}`;
      return isId ? `Gabungkan ${col} + ${sec} -> ${tgtM}` : `Merge ${col} + ${sec} -> ${tgtM}`;
    }
    case "change_case":
      return isId
        ? `Normalisasi kapitalisasi: ${col} (${String(params.case_type ?? "title")})`
        : `Normalize text case: ${col} (${String(params.case_type ?? "title")})`;
    case "parse_currency":
      return isId
        ? `Konversi string numerik/mata uang ke angka: ${col}`
        : `Parse numeric/currency string: ${col}`;
    case "standardize_date":
      return isId
        ? `Standarisasi tanggal ke ISO YYYY-MM-DD: ${col}`
        : `Standardize dates to ISO YYYY-MM-DD: ${col}`;
    case "replace_text":
      return isId ? `Substitusi teks pada ${col}` : `Find and replace text in ${col}`;
    case "snake_case_headers":
      return isId
        ? "Konversi seluruh nama kolom ke snake_case"
        : "Convert all column headers to snake_case";
    case "rename_column":
      return isId
        ? `Ubah nama kolom ${col} -> ${String(params.new_name ?? "")}`
        : `Rename column ${col} -> ${String(params.new_name ?? "")}`;
    case "cast_type":
      return isId
        ? `Konversi tipe data ${col} -> ${String(params.target_type ?? "str")}`
        : `Cast ${col} -> ${String(params.target_type ?? "str")}`;
    case "drop_column":
      return isId ? `Hapus kolom ${col}` : `Drop column ${col}`;
    default: {
      const tgt = resolveTargetColumn(col, params);
      const destSuffix = tgt !== col ? ` -> ${tgt}` : "";
      if (op === "nlp_case_folding") {
        return isId
          ? `NLP case folding (huruf kecil): ${col}${destSuffix}`
          : `NLP case folding (lowercase): ${col}${destSuffix}`;
      }
      if (op === "nlp_cleansing") {
        return `NLP text cleansing: ${col}${destSuffix}`;
      }
      if (op === "nlp_stopwords") {
        const lm = String(params.language ?? "en").toUpperCase();
        return isId
          ? `NLP hapus stopword (${lm}): ${col}${destSuffix}`
          : `NLP stopword removal (${lm}): ${col}${destSuffix}`;
      }
      if (op === "nlp_tokenize") {
        const ml = Number(params.min_token_len ?? 2);
        return isId
          ? `NLP filter token (panjang >= ${ml}): ${col}${destSuffix}`
          : `NLP token length filter (>= ${ml} chars): ${col}${destSuffix}`;
      }
      return op;
    }
  }
}

function stepCode(op: string, params: Record<string, unknown>): string[] {
  const col = String(params.column ?? "");

  if (op === "filter_rows") {
    const c = pyQuote(col);
    const operator = String(params.operator ?? "eq").toLowerCase();
    const mode = String(params.mode ?? "keep").toLowerCase();
    const rawVal = params.value ?? "";
    let expr = "";

    if (operator === "is_null") {
      expr = `df[${c}].isna()`;
    } else if (operator === "not_null") {
      expr = `df[${c}].notna()`;
    } else if (operator === "gt" || operator === "gte" || operator === "lt" || operator === "lte") {
      const sym = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[operator];
      const numV = Number(rawVal);
      if (String(rawVal).trim() === "" || !Number.isFinite(numV)) return [];
      expr = `(pd.to_numeric(df[${c}], errors="coerce") ${sym} ${numV}).fillna(False)`;
    } else if (operator === "eq" || operator === "neq") {
      const numV = Number(rawVal);
      const strExpr = `df[${c}].astype("string").str.strip().str.lower().eq(${pyQuote(
        String(rawVal).trim().toLowerCase()
      )}).fillna(False)`;
      const eqExpr =
        String(rawVal).trim() !== "" && Number.isFinite(numV)
          ? `(pd.to_numeric(df[${c}], errors="coerce") == ${numV}).fillna(False) if pd.api.types.is_numeric_dtype(df[${c}]) else ${strExpr}`
          : strExpr;
      expr = operator === "eq" ? eqExpr : `~(${eqExpr})`;
    } else if (operator === "contains" || operator === "not_contains") {
      const base = `df[${c}].astype("string").str.contains(${pyQuote(
        String(rawVal)
      )}, case=False, na=False, regex=False)`;
      expr = operator === "contains" ? base : `~(${base})`;
    } else {
      return [];
    }

    return [
      `_mask = ${expr}`,
      mode === "keep"
        ? "df = df.loc[_mask].reset_index(drop=True)"
        : "df = df.loc[~_mask].reset_index(drop=True)",
    ];
  }

  if (op === "drop_missing_rows") {
    if (!col || col === "__all__") return ["df = df.dropna().reset_index(drop=True)"];
    return [`df = df.dropna(subset=[${pyQuote(col)}]).reset_index(drop=True)`];
  }

  if (op === "impute_missing") {
    const method = String(params.method ?? "median").toLowerCase();
    const c = pyQuote(col);
    if (method === "ffill") return [`df[${c}] = df[${c}].ffill()`];
    if (method === "bfill") return [`df[${c}] = df[${c}].bfill()`];
    if (method === "constant") return [`df[${c}] = df[${c}].fillna(${pyQuote(String(params.value ?? ""))})`];
    if (method === "mode") return [`df[${c}] = df[${c}].fillna(df[${c}].mode().iloc[0])`];
    if (method === "mean") {
      return [`df[${c}] = df[${c}].fillna(pd.to_numeric(df[${c}], errors="coerce").mean())`];
    }
    return [`df[${c}] = df[${c}].fillna(pd.to_numeric(df[${c}], errors="coerce").median())`];
  }

  if (op === "drop_duplicates") {
    let subset = params.subset;
    const keep = String(params.keep ?? "first");
    if (typeof subset === "string" && subset !== "__all__") subset = [subset];
    if (Array.isArray(subset) && subset.length > 0) {
      return [
        `df = df.drop_duplicates(subset=${JSON.stringify(subset)}, keep=${pyQuote(keep)}).reset_index(drop=True)`,
      ];
    }
    return [`df = df.drop_duplicates(keep=${pyQuote(keep)}).reset_index(drop=True)`];
  }

  if (op === "handle_outliers") {
    const c = pyQuote(col);
    const method = String(params.method ?? "iqr").toLowerCase();
    const action = String(params.action ?? "winsorize").toLowerCase();
    const lines: string[] = [];
    if (method === "zscore") {
      lines.push(`mean_v, std_v = df[${c}].mean(), df[${c}].std()`);
      lines.push("lower_b, upper_b = mean_v - 3 * std_v, mean_v + 3 * std_v");
    } else {
      lines.push(`q1, q3 = df[${c}].quantile(0.25), df[${c}].quantile(0.75)`);
      lines.push("iqr = q3 - q1");
      lines.push("lower_b, upper_b = q1 - 1.5 * iqr, q3 + 1.5 * iqr");
    }
    if (action === "remove") {
      lines.push(`df = df[df[${c}].isna() | df[${c}].between(lower_b, upper_b)].reset_index(drop=True)`);
    } else {
      lines.push(`df[${c}] = df[${c}].clip(lower=lower_b, upper=upper_b)`);
    }
    return lines;
  }

  if (op === "trim_whitespace") {
    const collapseInternal = params.collapse_internal !== false;
    if (!col || col === "__all_str__") {
      if (collapseInternal) {
        return [
          'for c in df.select_dtypes(include=["object", "string"]).columns:',
          '    df[c] = df[c].map(lambda v: re.sub(r"\\s+", " ", v).strip() if isinstance(v, str) else v)',
        ];
      }
      return [
        'for c in df.select_dtypes(include=["object", "string"]).columns:',
        "    df[c] = df[c].str.strip()",
      ];
    }
    const c = pyQuote(col);
    if (collapseInternal) {
      return [`df[${c}] = df[${c}].map(lambda v: re.sub(r"\\s+", " ", v).strip() if isinstance(v, str) else v)`];
    }
    return [`df[${c}] = df[${c}].map(lambda v: v.strip() if isinstance(v, str) else v)`];
  }

  if (op === "string_length") {
    const c = pyQuote(col);
    const tgtLen = pyQuote(String(params.output_column || "").trim() || `${col}_len`);
    return [`df[${tgtLen}] = df[${c}].map(lambda v: pd.NA if pd.isna(v) else len(str(v))).astype("Int64")`];
  }

  if (op === "change_case") {
    const c = pyQuote(col);
    const ct = String(params.case_type ?? "title").toLowerCase();
    const fn = ct === "lower" ? "lower" : ct === "upper" ? "upper" : "title";
    return [`df[${c}] = df[${c}].map(lambda v: v.${fn}() if isinstance(v, str) else v)`];
  }

  if (op === "parse_currency") {
    const c = pyQuote(col);
    return [
      `_parsed = pd.Series([parse_numeric_value(v) for v in df[${c}].tolist()], index=df.index, dtype="float64")`,
      `df[${c}] = _parsed.astype("int64") if (_parsed.notna().all() and (_parsed % 1 == 0).all()) else _parsed`,
    ];
  }

  if (op === "standardize_date") {
    const c = pyQuote(col);
    return [
      `df[${c}] = pd.to_datetime(df[${c}], dayfirst=True, format="mixed", errors="coerce").dt.strftime("%Y-%m-%d")`,
    ];
  }

  if (op === "replace_text") {
    const c = pyQuote(col);
    const findS = pyQuote(String(params.find ?? ""));
    const replS = pyQuote(String(params.replace ?? ""));
    const regexFlag = params.regex ? "True" : "False";
    return [`df[${c}] = df[${c}].astype("string").str.replace(${findS}, ${replS}, regex=${regexFlag})`];
  }

  if (op === "snake_case_headers") {
    return [
      "df.columns = (",
      "    df.columns.astype(str).str.strip()",
      '    .str.replace(r"([a-z0-9])([A-Z])", r"\\1_\\2", regex=True)',
      '    .str.replace(r"[^a-zA-Z0-9]+", "_", regex=True)',
      '    .str.strip("_").str.lower()',
      ")",
    ];
  }

  if (op === "rename_column") {
    return [`df = df.rename(columns={${pyQuote(col)}: ${pyQuote(String(params.new_name ?? ""))}})`];
  }

  if (op === "cast_type") {
    const c = pyQuote(col);
    const target = String(params.target_type ?? "str").toLowerCase();
    if (target === "int") return [`df[${c}] = pd.to_numeric(df[${c}], errors="coerce").round().astype("Int64")`];
    if (target === "float") return [`df[${c}] = pd.to_numeric(df[${c}], errors="coerce").astype("float64")`];
    if (target === "datetime") return [`df[${c}] = pd.to_datetime(df[${c}], dayfirst=True, errors="coerce")`];
    if (target === "bool") return [`df[${c}] = df[${c}].astype("boolean")`];
    return [`df[${c}] = df[${c}].astype("string")`];
  }

  if (op === "drop_column") {
    return [`df = df.drop(columns=[${pyQuote(col)}])`];
  }

  if (op === "split_column") {
    const c = pyQuote(col);
    const delim = pyQuote(String(params.delimiter ?? ","));
    const maxSplits = Math.max(1, Math.min(5, Number(params.max_splits ?? 1) || 1));
    const prefix = String(params.prefix || "").trim() || col;
    const numParts = maxSplits + 1;
    return [
      `_split_parts = [([None] * ${numParts}) if pd.isna(v) else ([p.strip() for p in str(v).split(${delim}, ${maxSplits})] + [None] * ${numParts})[:${numParts}] for v in df[${c}].tolist()]`,
      `for _i in range(${numParts}):`,
      `    df[f"${prefix}_{_i + 1}"] = [_r[_i] for _r in _split_parts]`,
    ];
  }

  if (op === "merge_columns") {
    const c1 = pyQuote(col);
    const sec = String(params.second_column || "").trim();
    const c2 = pyQuote(sec);
    const sep = pyQuote(String(params.separator ?? " "));
    const tgtM = pyQuote(String(params.output_column || "").trim() || `${col}_${sec}`);
    return [
      `df[${tgtM}] = [`,
      `    ${sep}.join(str(x) for x in (a, b) if not pd.isna(x) and str(x) != '') or None`,
      `    for a, b in zip(df[${c1}].tolist(), df[${c2}].tolist())`,
      "]",
    ];
  }

  const tgt = pyQuote(resolveTargetColumn(col, params));
  const src = pyQuote(col);

  if (op === "nlp_case_folding") {
    return [`df[${tgt}] = df[${src}].map(lambda v: v.lower().strip() if isinstance(v, str) else v)`];
  }

  if (op === "nlp_cleansing") {
    const lines = [
      `s_nlp = df[${src}].astype("string")`,
      's_nlp = s_nlp.str.replace("\\ufffd", " ", regex=False)',
      's_nlp = s_nlp.str.replace(r"(?i)(?:ï¿½|ï\\s*½)+", " ", regex=True)',
    ];
    if (params.remove_urls_html !== false) {
      lines.push(
        's_nlp = s_nlp.str.replace(r"<[^>]+>|&[a-zA-Z0-9#]+;|https?://\\S+|www\\.\\S+", " ", regex=True)'
      );
    }
    if (params.remove_punctuation !== false) {
      lines.push('s_nlp = s_nlp.str.replace(r"[^a-zA-Z0-9\\s]", " ", regex=True)');
    }
    if (params.remove_numbers) {
      lines.push('s_nlp = s_nlp.str.replace(r"\\d+", " ", regex=True)');
    }
    if (params.normalize_whitespace !== false) {
      lines.push('s_nlp = s_nlp.str.replace(r"\\s+", " ", regex=True).str.strip()');
    }
    lines.push(`df[${tgt}] = s_nlp`);
    return lines;
  }

  if (op === "nlp_stopwords") {
    const lm = String(params.language ?? "en").toLowerCase();
    const swVar =
      lm === "both" ? "STOPWORDS_ID | STOPWORDS_EN" : lm === "id" ? "STOPWORDS_ID" : "STOPWORDS_EN";
    return [
      `_sw = ${swVar}`,
      `df[${tgt}] = df[${src}].map(lambda v: " ".join(w for w in v.split() if w.strip(".,!?;:()[]{}\\\"'` +
        "`~-\").lower() not in _sw) if isinstance(v, str) else v)",
    ];
  }

  if (op === "nlp_tokenize") {
    const minLen = Math.max(1, Number(params.min_token_len ?? 2) || 2);
    return [
      `df[${tgt}] = df[${src}].map(lambda v: " ".join(w for w in re.findall(r"\\b\\w+\\b", v) if len(w) >= ${minLen}) if isinstance(v, str) else v)`,
    ];
  }

  return [];
}

export function generatePandasScript(
  meta: SessionMeta,
  steps: PipelineStep[],
  lang: Locale = "en"
): string {
  const filename = meta.filename || "dataset.csv";
  const fileType = (meta.file_type || "csv").toLowerCase();
  const delimiter = meta.delimiter || ",";
  const encoding = meta.encoding || "utf-8";
  const sheetName = meta.sheet_name;
  const hasHeader = meta.has_header !== false;

  const activeSteps = steps.filter((s) => s.enabled !== false);
  const usesParse = activeSteps.some((s) => s.op === "parse_currency");
  const usesRe =
    usesParse ||
    activeSteps.some((s) => s.op === "nlp_tokenize") ||
    activeSteps.some(
      (s) => s.op === "trim_whitespace" && (s.params || {}).collapse_internal !== false
    );

  const swLangs = new Set(
    activeSteps
      .filter((s) => s.op === "nlp_stopwords")
      .map((s) => String((s.params || {}).language ?? "en").toLowerCase())
  );
  const needsSwId = swLangs.has("id") || swLangs.has("both");
  const needsSwEn = swLangs.has("en") || swLangs.has("both");

  const lines: string[] = ["# pandas>=3.0"];
  if (usesParse) lines.push("import math");
  if (usesRe) lines.push("import re");
  lines.push("import pandas as pd");
  lines.push("");

  if (usesParse) {
    lines.push(
      "def parse_numeric_value(val):",
      "    if val is None or pd.isna(val):",
      "        return None",
      "    raw = str(val).strip()",
      "    if not raw:",
      "        return None",
      '    cleaned = re.sub(r"(?i)(Rp\\.?|IDR|USD|EUR|GBP|\\$|€|£|\\s)", "", raw)',
      '    if "." in cleaned and "," in cleaned:',
      '        cleaned = cleaned.replace(".", "").replace(",", ".") if cleaned.rfind(",") > cleaned.rfind(".") else cleaned.replace(",", "")',
      '    elif "." in cleaned and re.match(r"^[+-]?\\d{1,3}(?:\\.\\d{3})+$", cleaned):',
      '        cleaned = cleaned.replace(".", "")',
      '    elif "," in cleaned:',
      '        cleaned = cleaned.replace(",", "") if re.match(r"^[+-]?\\d{1,3}(?:,\\d{3})+$", cleaned) else cleaned.replace(",", ".")',
      "    try:",
      "        num = float(cleaned)",
      "        return num if math.isfinite(num) else None",
      "    except ValueError:",
      "        return None",
      ""
    );
  }

  if (needsSwId) {
    lines.push(...formatPySetLiteral("STOPWORDS_ID", STOPWORDS_ID), "");
  }
  if (needsSwEn) {
    lines.push(...formatPySetLiteral("STOPWORDS_EN", STOPWORDS_EN), "");
  }

  if (fileType === "xlsx" || fileType === "xls") {
    const sheetArg = sheetName ? `, sheet_name=${pyQuote(sheetName)}` : "";
    const hdrArg = hasHeader ? "" : ", header=None";
    lines.push(`df = pd.read_excel(${pyQuote(filename)}${sheetArg}${hdrArg})`);
  } else {
    const sepArg = delimiter !== "," ? `, sep=${pyQuote(delimiter)}` : "";
    const encArg =
      encoding !== "utf-8" && encoding !== "utf-8-sig"
        ? `, encoding=${pyQuote(encoding)}`
        : ', encoding="utf-8", encoding_errors="replace"';
    const hdrArg = hasHeader ? "" : ", header=None";
    lines.push(`df = pd.read_csv(${pyQuote(filename)}${sepArg}${encArg}${hdrArg}, low_memory=False)`);
  }

  for (const step of activeSteps) {
    const comment = stepComment(step.op, step.params || {}, lang);
    const codeLines = stepCode(step.op, step.params || {});
    if (codeLines.length > 0) {
      lines.push("", `# ${comment}`, ...codeLines);
    }
  }

  lines.push(
    "",
    lang === "id" ? "# Ekspor dataset bersih" : "# Export cleaned dataset",
    'df.to_csv("cleaned_output.csv", index=False)',
    ""
  );
  return lines.join("\n");
}
