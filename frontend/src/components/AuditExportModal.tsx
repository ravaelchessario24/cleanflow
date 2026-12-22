"use client";

import React, { useEffect, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import { buildExportUrl, isLocalEngineMode, triggerLocalExport } from "@/lib/api";
import type { WorkspaceResponse } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";
import { ThemeLangControls } from "@/components/ThemeLangControls";

interface AuditExportModalProps {
  workspace: WorkspaceResponse;
  onClose: () => void;
}

function formatDelta(val: number, decimals = 0): string {
  const rounded = decimals > 0 ? Number(val.toFixed(decimals)) : Math.round(val);
  if (rounded === 0) return decimals > 0 ? "0.0" : "0";
  const prefix = rounded > 0 ? "+" : "";
  return decimals > 0
    ? `${prefix}${rounded.toFixed(decimals)}`
    : `${prefix}${rounded.toLocaleString("en-US")}`;
}

export function AuditExportModal({ workspace, onClose }: AuditExportModalProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];
  const raw = workspace.raw_profile;
  const clean = workspace.profile;
  const sid = workspace.meta.session_id;
  const sheetMode = workspace.meta.sheet_mode || "single";
  const activeSheet = sheetMode === "tabs" ? workspace.meta.sheet_name : null;
  const sheetCount =
    workspace.sheet_summaries && workspace.sheet_summaries.length > 0
      ? workspace.sheet_summaries.length
      : workspace.meta.available_sheets.length;
  const localMode = isLocalEngineMode();
  const [exportErr, setExportErr] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleLocalExport = async (format: "csv" | "xlsx" | "py" | "json") => {
    setExportErr(null);
    try {
      await triggerLocalExport(sid, format, lang, activeSheet);
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "Export failed");
    }
  };

  const rowDelta = clean.row_count - raw.row_count;
  const compDelta = clean.completeness_pct - raw.completeness_pct;
  const uniqDelta = clean.uniqueness_pct - raw.uniqueness_pct;
  const typedDelta = clean.valid_typed_cols - raw.valid_typed_cols;
  const scoreDelta = clean.quality_score - raw.quality_score;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.auditTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      style={{ background: "var(--bg-backdrop)" }}
    >
      <div className="s-canvas bd w-full max-w-[680px] max-h-[90vh] overflow-y-auto">
        <div className="bd-b s-panel flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <strong className="text-[13.5px] font-semibold">{t.auditTitle}</strong>
            {sheetMode === "tabs" && activeSheet ? (
              <span className="rt">{activeSheet}</span>
            ) : sheetMode === "concat" ? (
              <span className="rt">{t.sheetAllMergedLabel}</span>
            ) : null}
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeLangControls />
            <button type="button" className="b ghost" onClick={onClose}>
              {t.close}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto s-bg">
          <table className="cf-table">
            <thead>
              <tr>
                <th>{t.colMetric}</th>
                <th>{t.colRaw}</th>
                <th>{t.colClean}</th>
                <th>{t.colDelta}</th>
              </tr>
            </thead>
            <tbody className="m">
              <tr>
                <td style={{ fontFamily: "var(--ff)" }}>{t.mRows}</td>
                <td>{raw.row_count.toLocaleString("en-US")}</td>
                <td>{clean.row_count.toLocaleString("en-US")}</td>
                <td>{formatDelta(rowDelta, 0)}</td>
              </tr>
              <tr>
                <td style={{ fontFamily: "var(--ff)" }}>{t.mComp}</td>
                <td>{raw.completeness_pct.toFixed(1)}</td>
                <td>{clean.completeness_pct.toFixed(1)}</td>
                <td>{formatDelta(compDelta, 1)}</td>
              </tr>
              <tr>
                <td style={{ fontFamily: "var(--ff)" }}>{t.mUniq}</td>
                <td>{raw.uniqueness_pct.toFixed(1)}</td>
                <td>{clean.uniqueness_pct.toFixed(1)}</td>
                <td>{formatDelta(uniqDelta, 1)}</td>
              </tr>
              <tr>
                <td style={{ fontFamily: "var(--ff)" }}>{t.mTyped}</td>
                <td>
                  {raw.valid_typed_cols}/{raw.col_count}
                </td>
                <td>
                  {clean.valid_typed_cols}/{clean.col_count}
                </td>
                <td>{formatDelta(typedDelta, 0)}</td>
              </tr>
              <tr>
                <td style={{ fontFamily: "var(--ff)" }}>
                  <strong>{t.mScore}</strong>
                </td>
                <td>{raw.quality_score}/100</td>
                <td>
                  <span className="score-chip">
                    <strong>{clean.quality_score}/100</strong>
                  </span>
                </td>
                <td>{formatDelta(scoreDelta, 0)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="p-4 s-panel bd-t">
          <div className="mut mb-2 text-[12px] font-semibold">{t.exportHeading}</div>
          {sheetMode === "tabs" && activeSheet && sheetCount > 0 && (
            <p className="mut text-[11.5px] leading-[1.45] mt-0 mb-3">
              {t.exportMultiSheetNote
                .replace("{count}", String(sheetCount))
                .replace("{sheet}", activeSheet)}
            </p>
          )}
          {sheetMode === "concat" && sheetCount > 0 && (
            <p className="mut text-[11.5px] leading-[1.45] mt-0 mb-3">
              {t.exportConcatNote.replace("{count}", String(sheetCount))}
            </p>
          )}
          {localMode ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="b p"
                onClick={() => void handleLocalExport("csv")}
              >
                {t.expCsv}
              </button>
              <button
                type="button"
                className="b"
                onClick={() => void handleLocalExport("xlsx")}
              >
                {t.expXlsx}
              </button>
              <HelpTip text={t.tips.parquetBackendOnly}>
                <button
                  type="button"
                  className="b"
                  disabled
                  aria-disabled="true"
                  style={{ opacity: 0.45, cursor: "not-allowed" }}
                >
                  {t.expParquet}
                </button>
              </HelpTip>
              <button
                type="button"
                className="b"
                onClick={() => void handleLocalExport("py")}
              >
                {t.expPy}
              </button>
              <button
                type="button"
                className="b"
                onClick={() => void handleLocalExport("json")}
              >
                {t.expJson}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <a className="b p" href={buildExportUrl(sid, "csv", lang, activeSheet)} download>
                {t.expCsv}
              </a>
              <a className="b" href={buildExportUrl(sid, "xlsx", lang, activeSheet)} download>
                {t.expXlsx}
              </a>
              <a className="b" href={buildExportUrl(sid, "parquet", lang, activeSheet)} download>
                {t.expParquet}
              </a>
              <a className="b" href={buildExportUrl(sid, "py", lang, activeSheet)} download>
                {t.expPy}
              </a>
              <a className="b" href={buildExportUrl(sid, "json", lang, activeSheet)} download>
                {t.expJson}
              </a>
            </div>
          )}
          {exportErr && (
            <div className="mt-2 text-[11px]" style={{ color: "var(--fg)" }}>
              {t.errorPrefix}: {exportErr}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
