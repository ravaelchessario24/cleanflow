"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import {
  deleteRecentSession,
  fetchRecentSessions,
  fetchWorkspace,
  inspectWorkbookSheets,
  loadSampleDataset,
  uploadDatasetFile,
} from "@/lib/api";
import { ALL_SHEETS_CONCAT, ALL_SHEETS_TABS } from "@/lib/local/csvAndDemo";
import type { RecentSessionItem, WorkspaceResponse } from "@/lib/types";
import {
  computeLoaderDurationMs,
  DatasetLoaderOverlay,
  formatByteSize,
  sleepMs,
  type DatasetLoadingState,
} from "@/components/DatasetLoaderOverlay";
import { HelpTip } from "@/components/HelpTip";

interface ImportWorkbenchProps {
  defaultPageSize: number;
  onLoaded: (ws: WorkspaceResponse) => void;
}

interface SampleRow {
  order_id: string;
  order_date: string;
  customer_name: string;
  city: string;
  amount_idr: string | number | null;
  _dropped?: boolean;
}

const SAMPLE_RAW: SampleRow[] = [
  { order_id: "ORD-1001", order_date: "12/05/2025", customer_name: "  Budi Santoso  ", city: "jakarta", amount_idr: "Rp 150.000" },
  { order_id: "ORD-1001", order_date: "12/05/2025", customer_name: "  Budi Santoso  ", city: "jakarta", amount_idr: "Rp 150.000" },
  { order_id: "ORD-1002", order_date: "2025-05-13", customer_name: "Siti Aminah", city: "JAKARTA", amount_idr: "Rp 85.000" },
  { order_id: "ORD-1003", order_date: "14/05/2025", customer_name: " dewi lestari ", city: "Bandung", amount_idr: "Rp 220.500" },
  { order_id: "ORD-1004", order_date: "2025-05-14", customer_name: "Agus Salim", city: "bandung", amount_idr: null },
  { order_id: "ORD-1005", order_date: "15/05/2025", customer_name: " rina wijaya", city: "Surabaya", amount_idr: "Rp 48.500.000" },
];

const SAMPLE_COLS: Array<keyof Omit<SampleRow, "_dropped">> = [
  "order_id",
  "order_date",
  "customer_name",
  "city",
  "amount_idr",
];
const SAMPLE_LETTERS = ["A", "B", "C", "D", "E"];

const SAMPLE_CODE_LINES: Array<{ stage: number; code: string }> = [
  { stage: 0, code: "import pandas as pd" },
  { stage: 0, code: 'df = pd.read_csv("ecommerce_sales_raw.csv")' },
  { stage: 1, code: "df = df.drop_duplicates()" },
  { stage: 2, code: 'df["customer_name"] = df["customer_name"].astype("string").str.strip()' },
  { stage: 3, code: 'df["order_date"] = standardize_date_series(df["order_date"])' },
  { stage: 4, code: 'df["amount_idr"] = df["amount_idr"].map(parse_numeric_value)' },
  { stage: 5, code: 'df["city"] = df["city"].astype("string").str.title()' },
  { stage: 99, code: 'df.to_csv("cleaned_output.csv", index=False)' },
];

function applySampleStage(rows: SampleRow[], stage: number): SampleRow[] {
  const next = rows.map((r) => ({ ...r }));
  if (stage === 1) {
    const seen = new Set<string>();
    for (const r of next) {
      if (r._dropped) continue;
      const key = `${r.order_id}|${r.order_date}|${r.customer_name}|${r.city}|${String(r.amount_idr)}`;
      if (seen.has(key)) r._dropped = true;
      else seen.add(key);
    }
  } else if (stage === 2) {
    for (const r of next) {
      if (!r._dropped) r.customer_name = r.customer_name.trim().replace(/\s+/g, " ");
    }
  } else if (stage === 3) {
    for (const r of next) {
      if (r._dropped) continue;
      const m = r.order_date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (m) r.order_date = `${m[3]}-${m[2]}-${m[1]}`;
    }
  } else if (stage === 4) {
    for (const r of next) {
      if (r._dropped || typeof r.amount_idr !== "string") continue;
      const parsed = Number(r.amount_idr.replace(/Rp/gi, "").replace(/\./g, "").trim());
      if (Number.isFinite(parsed)) r.amount_idr = parsed;
    }
  } else if (stage === 5) {
    for (const r of next) {
      if (!r._dropped) {
        r.city = r.city.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
  }
  return next;
}

function scoreSampleRows(rows: SampleRow[]): number {
  const active = rows.filter((r) => !r._dropped);
  let nulls = 0;
  let issues = 0;
  for (const r of active) {
    if (r.amount_idr === null) nulls += 1;
    if (r.customer_name !== r.customer_name.trim()) issues += 1;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(r.order_date)) issues += 1;
    if (typeof r.amount_idr === "string" && /^Rp/i.test(r.amount_idr)) issues += 1;
    if (r.city === r.city.toLowerCase() || r.city === r.city.toUpperCase()) issues += 1;
  }
  return Math.max(70, Math.min(98, 100 - nulls * 2 - Math.min(22, issues * 2)));
}

export function ImportWorkbench({ defaultPageSize, onLoaded }: ImportWorkbenchProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [recent, setRecent] = useState<RecentSessionItem[]>([]);
  const [loadingRecent, setLoadingRecent] = useState<boolean>(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [delimiter, setDelimiter] = useState<string>("auto");
  const [sheets, setSheets] = useState<string[]>([]);
  const [sheetName, setSheetName] = useState<string>("");
  const [hasHeader, setHasHeader] = useState<boolean>(true);
  const [dragging, setDragging] = useState<boolean>(false);
  const [inspecting, setInspecting] = useState<boolean>(false);
  const [loaderState, setLoaderState] = useState<DatasetLoadingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sampleStage, setSampleStage] = useState<number>(3);

  const loadHistory = async () => {
    try {
      const list = await fetchRecentSessions();
      setRecent(list);
    } catch {
      // Keep empty state on transient failure
    } finally {
      setLoadingRecent(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const sampleEval = useMemo(() => {
    let prev: SampleRow[] = SAMPLE_RAW.map((r) => ({ ...r, _dropped: false }));
    let cur: SampleRow[] = prev;
    for (let s = 1; s <= sampleStage; s += 1) {
      if (s === sampleStage) prev = cur;
      cur = applySampleStage(cur, s);
    }
    const rawScore = scoreSampleRows(SAMPLE_RAW);
    const curScore = scoreSampleRows(cur);
    return { prev, cur, rawScore, curScore };
  }, [sampleStage]);

  const runWithProportionalLoader = async (
    label: string,
    meta: string,
    durationMs: number,
    task: () => Promise<WorkspaceResponse>
  ) => {
    setError(null);
    const startedAt = performance.now();
    setLoaderState({ label, meta, durationMs });
    try {
      const ws = await task();
      const elapsed = performance.now() - startedAt;
      if (elapsed < durationMs) {
        await sleepMs(durationMs - elapsed);
      }
      onLoaded(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoaderState(null);
    }
  };

  const handleChooseFile = async (file: File) => {
    setError(null);
    setSheets([]);
    setSheetName("");

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".xls") && !lower.endsWith(".xlsx")) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError(t.errXlsUnsupported);
      return;
    }
    if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) {
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError(t.errUnsupportedFormat);
      return;
    }

    setSelectedFile(file);

    if (lower.endsWith(".xlsx")) {
      setInspecting(true);
      try {
        const sheetList = await inspectWorkbookSheets(file);
        setSheets(sheetList);
        if (sheetList.length > 1) {
          setSheetName(ALL_SHEETS_TABS);
        } else if (sheetList.length === 1) {
          setSheetName(sheetList[0]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setInspecting(false);
      }
    }
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) return;
    const durationMs = computeLoaderDurationMs({ bytes: selectedFile.size });
    await runWithProportionalLoader(
      selectedFile.name,
      formatByteSize(selectedFile.size),
      durationMs,
      () =>
        uploadDatasetFile(selectedFile, {
          delimiter,
          sheetName,
          hasHeader,
          lang,
          pageSize: defaultPageSize,
        })
    );
  };

  const handleLoadDemo = async () => {
    const durationMs = computeLoaderDurationMs({ rows: 1240, cols: 7 });
    await runWithProportionalLoader(
      "ecommerce_sales_raw.csv",
      `1,240 ${t.rowsUnit} x 7 ${t.colsUnit}`,
      durationMs,
      () => loadSampleDataset("ecommerce_sales", lang, defaultPageSize)
    );
  };

  const handleOpenRecent = async (item: RecentSessionItem) => {
    const durationMs = computeLoaderDurationMs({
      rows: item.row_count,
      cols: item.col_count,
    });
    await runWithProportionalLoader(
      item.filename,
      `${item.row_count.toLocaleString("en-US")} ${t.rowsUnit} x ${item.col_count} ${t.colsUnit}`,
      durationMs,
      () =>
        fetchWorkspace(item.session_id, {
          page: 1,
          pageSize: defaultPageSize,
          lang,
        })
    );
  };

  const handleDeleteRecent = async (sessionId: string) => {
    setError(null);
    try {
      await deleteRecentSession(sessionId);
      setRecent((prev) => prev.filter((item) => item.session_id !== sessionId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const isBusy = loaderState !== null;

  return (
    <main className="w-full max-w-[1260px] mx-auto px-4 sm:px-6 py-6 sm:py-9">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleChooseFile(f);
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 columns: Direct Upload + Parser Options + Real Saved Sessions */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="space-y-1.5 max-w-[46ch]">
            <h1 className="text-[22px] sm:text-[25px] font-semibold leading-[1.22] tracking-[-0.02em] m-0">
              {t.heroTitle}
            </h1>
            <p className="mut text-[12.5px] leading-[1.55] m-0">{t.heroSubtitle}</p>
          </div>

          <div
            className="bd s-bg p-5 flex flex-col gap-4"
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleChooseFile(f);
            }}
            style={{
              borderStyle: dragging ? "dashed" : "solid",
              borderColor: dragging ? "var(--pri-bg)" : "var(--bd)",
            }}
          >
            {!selectedFile ? (
              <>
                <div className="space-y-1">
                  <div className="text-[13.5px] font-medium">{t.dropHeading}</div>
                  <div className="mut text-[12px]">{t.dropSubHint}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="b p"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t.browse}
                  </button>
                  <button
                    type="button"
                    className="b"
                    disabled={isBusy}
                    onClick={() => void handleLoadDemo()}
                  >
                    {t.loadDemo}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="m text-[12px] break-all">
                  <span className="mut">{t.selectedFile}: </span>
                  <strong>{selectedFile.name}</strong>{" "}
                  <span className="mut">({formatByteSize(selectedFile.size)})</span>
                </div>
                {inspecting && <span className="mut text-[12px]">{t.inspectingSheets}</span>}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="b p"
                    disabled={isBusy || inspecting}
                    onClick={() => void handleUploadSubmit()}
                  >
                    {t.loadSelected}
                  </button>
                  <button
                    type="button"
                    className="b ghost"
                    disabled={isBusy}
                    onClick={() => {
                      setSelectedFile(null);
                      setSheets([]);
                      setSheetName("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                  >
                    {t.clearFile}
                  </button>
                </div>
              </>
            )}

            <div className="bd-t pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
              <label className="block">
                <span className="mut">{t.csvDelim}</span>
                <select
                  className="inp-s"
                  value={delimiter}
                  onChange={(e) => setDelimiter(e.target.value)}
                >
                  <option value="auto">{t.delimAuto}</option>
                  <option value="comma">{t.delimComma}</option>
                  <option value="semicolon">{t.delimSemi}</option>
                  <option value="tab">{t.delimTab}</option>
                </select>
              </label>

              <label className="block">
                <HelpTip text={t.tips.sheetModeSelect} dotted>
                  <span className="mut">{t.xlsxSheet}</span>
                </HelpTip>
                <select
                  className="inp-s"
                  data-testid="excel-sheet-select"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                  disabled={sheets.length === 0}
                >
                  {sheets.length === 0 ? (
                    <option value="">{t.sheetDefault}</option>
                  ) : sheets.length === 1 ? (
                    <option value={sheets[0]}>{sheets[0]}</option>
                  ) : (
                    <>
                      <option value={ALL_SHEETS_TABS}>
                        {t.sheetAllTabs.replace("{count}", String(sheets.length))}
                      </option>
                      <option value={ALL_SHEETS_CONCAT}>{t.sheetAllConcat}</option>
                      <optgroup label={t.sheetIndividualGroup}>
                        {sheets.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  )}
                </select>
              </label>
            </div>

            {sheets.length > 1 && (
              <div
                className="text-[11.5px] leading-[1.45] mut px-2.5 py-2 bd s-panel"
                data-testid="sheet-mode-hint"
              >
                {sheetName === ALL_SHEETS_TABS
                  ? t.sheetModeHintTabs
                  : sheetName === ALL_SHEETS_CONCAT
                    ? t.sheetModeHintConcat
                    : t.sheetModeHintSingle}
              </div>
            )}

            <label className="flex items-center gap-2 text-[12px] cursor-pointer">
              <input
                type="checkbox"
                checked={hasHeader}
                onChange={(e) => setHasHeader(e.target.checked)}
              />
              <span className="mut">{t.firstHdr}</span>
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="bd m px-3 py-2 text-[12px] break-words"
              style={{
                background: "var(--nl-bg)",
                color: "var(--nl-fg)",
                borderColor: "var(--nl-fg)",
              }}
            >
              {t.errorPrefix}: {error}
            </div>
          )}

          {/* Saved Sessions (real user work stored in browser IndexedDB or backend) */}
          <div className="bd s-panel overflow-hidden">
            <div className="px-3.5 py-2.5 bd-b flex items-center justify-between text-[12px]">
              <h2 className="m-0 text-[12.5px] font-semibold">{t.savedSessionsTitle}</h2>
              <span className="m mut text-[11px]">{recent.length}</span>
            </div>

            {!loadingRecent && recent.length === 0 ? (
              <p className="mut text-[12px] leading-[1.55] px-3.5 py-3.5 m-0">{t.recentEmpty}</p>
            ) : (
              <div className="divide-y divide-[var(--bd)]">
                {recent.map((item) => (
                  <div
                    key={item.session_id}
                    className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="m font-medium truncate">
                        {item.filename}
                        {item.sheet_mode === "concat" ? (
                          <span className="mut"> ({t.sheetAllMergedLabel})</span>
                        ) : item.sheet_mode === "tabs" ? (
                          <span className="mut">
                            {" "}
                            ({item.sheet_name ? `${item.sheet_name}, ` : ""}
                            {t.sheetTabsShort})
                          </span>
                        ) : item.sheet_name ? (
                          <span className="mut"> ({item.sheet_name})</span>
                        ) : null}
                      </div>
                      <div className="mut text-[11.5px] m">
                        {item.row_count.toLocaleString("en-US")} x {item.col_count},{" "}
                        {item.step_count > 0
                          ? `${item.step_count} ${t.stepsUnit}`
                          : t.rawState}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="score-chip">
                        <strong>{item.quality_score}/100</strong>
                      </span>
                      <button
                        type="button"
                        className="b p"
                        disabled={isBusy}
                        onClick={() => void handleOpenRecent(item)}
                      >
                        {t.openBtn}
                      </button>
                      <button
                        type="button"
                        className="b ghost"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRecent(item.session_id)}
                      >
                        {t.deleteBtn}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 7 columns: Clearly labeled Interactive Sample Walkthrough */}
        <div className="lg:col-span-7 bd s-panel overflow-hidden">
          <div className="px-4 py-3 bd-b flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{t.sampleWalkthroughTitle}</span>
              <span className="rt">{t.sampleBadge}</span>
            </div>
            <HelpTip text={t.tips.quality}>
              <span className="score-badge-solid">
                {sampleStage === 0
                  ? `${sampleEval.rawScore}/100`
                  : `${sampleEval.rawScore} -> ${sampleEval.curScore}/100`}
              </span>
            </HelpTip>
          </div>

          <div className="px-4 py-2.5 s-canvas bd-b flex items-center gap-3 text-[12px]">
            <HelpTip text={t.tips.sampleScrub} dotted>
              <span className="mut">{t.stageLabel}</span>
            </HelpTip>
            <input
              type="range"
              min={0}
              max={5}
              step={1}
              value={sampleStage}
              aria-label={t.stageLabel}
              className="scrub-slider"
              onChange={(e) => setSampleStage(Number(e.target.value))}
            />
            <span className="m font-semibold w-10 text-right">{sampleStage}/5</span>
          </div>

          <div className="overflow-x-auto s-bg hl">
            <table className="grid-table">
              <thead>
                <tr>
                  <th className="rn">
                    <span className="col-letter">&nbsp;</span>
                  </th>
                  {SAMPLE_COLS.map((c, idx) => (
                    <th key={c}>
                      <span className="col-letter">{SAMPLE_LETTERS[idx]}</span>
                      <div className="col-head-meta m font-semibold text-[11.5px]">{c}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sampleEval.cur.map((row, ri) => {
                  const prev = sampleEval.prev[ri];
                  const justDropped = Boolean(row._dropped && !prev._dropped);
                  if (row._dropped && !justDropped) return null;
                  return (
                    <tr
                      key={ri}
                      style={
                        justDropped
                          ? {
                              background: "var(--nl-bg)",
                              color: "var(--nl-fg)",
                              textDecoration: "line-through",
                              opacity: 0.78,
                            }
                          : undefined
                      }
                    >
                      <td className="rn">{ri + 1}</td>
                      {SAMPLE_COLS.map((c) => {
                        const v = row[c];
                        const ov = prev[c];
                        if (sampleStage > 0 && !row._dropped && ov !== v) {
                          const oldTxt = ov === null ? "NULL" : String(ov);
                          return (
                            <td key={c} className="ok-cell">
                              <span
                                style={{
                                  textDecoration: "line-through",
                                  opacity: 0.56,
                                  marginRight: 6,
                                }}
                              >
                                {oldTxt}
                              </span>
                              <strong>{v === null ? "NULL" : String(v)}</strong>
                            </td>
                          );
                        }
                        if (v === null) {
                          return (
                            <td key={c} className="nl">
                              NULL
                            </td>
                          );
                        }
                        const isDirty =
                          (typeof v === "string" && v !== v.trim()) ||
                          (c === "order_date" && /^\d{2}\/\d{2}\/\d{4}$/.test(String(v))) ||
                          (c === "amount_idr" && /^Rp/i.test(String(v)));
                        const disp =
                          typeof v === "string" && v !== v.trim() ? `"${v}"` : String(v);
                        return (
                          <td key={c} className={isDirty ? "wn" : undefined}>
                            {disp}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-3 s-panel bd-t">
            <div className="code-surface py-2 px-0">
              {SAMPLE_CODE_LINES.map((line, i) => {
                const isHi = sampleStage === 0 ? line.stage === 0 : line.stage === sampleStage;
                const isDim = line.stage !== 99 && line.stage > sampleStage;
                return (
                  <div
                    key={i}
                    className={`code-row ${isHi ? "is-hi" : ""} ${isDim ? "is-dim" : ""}`}
                  >
                    <span className="code-num">{i + 1}</span>
                    <span>{line.code}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <DatasetLoaderOverlay state={loaderState} />
    </main>
  );
}
