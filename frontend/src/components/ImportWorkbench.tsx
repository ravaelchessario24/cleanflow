"use client";

import React, { useEffect, useRef, useState } from "react";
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
import type { RecentSessionItem, WorkspaceResponse } from "@/lib/types";

interface ImportWorkbenchProps {
  defaultPageSize: number;
  onLoaded: (ws: WorkspaceResponse) => void;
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
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingDemo, setLoadingDemo] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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
        if (sheetList.length > 0) {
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
    setError(null);
    setLoading(true);
    try {
      const ws = await uploadDatasetFile(selectedFile, {
        delimiter,
        sheetName,
        hasHeader,
        lang,
        pageSize: defaultPageSize,
      });
      onLoaded(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLoadDemo = async () => {
    setError(null);
    setLoadingDemo(true);
    try {
      const ws = await loadSampleDataset("ecommerce_sales", lang, defaultPageSize);
      onLoaded(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleOpenRecent = async (sessionId: string) => {
    setError(null);
    setLoading(true);
    try {
      const ws = await fetchWorkspace(sessionId, {
        page: 1,
        pageSize: defaultPageSize,
        lang,
      });
      onLoaded(ws);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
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

  const isBusy = loading || loadingDemo;

  return (
    <main className="w-full max-w-[900px] mx-auto px-4 sm:px-6 py-7 sm:py-10">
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

      <div
        className="bd s-bg flex flex-col items-center justify-center gap-3.5 p-6 text-center"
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
          minHeight: 172,
          borderTop: "2px solid var(--fg)",
          outline: dragging ? "2px solid var(--sel-ring)" : "none",
        }}
      >
        {!selectedFile ? (
          <>
            <span className="mut text-[13px]">{t.dropHint}</span>
            <div className="flex flex-wrap items-center justify-center gap-4">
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
                {loadingDemo ? t.loadingDemo : t.loadDemo}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="m text-[12px] break-all">
              <span className="mut">{t.selectedFile}: </span>
              <strong>{selectedFile.name}</strong>{" "}
              <span className="mut">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
            </div>
            {inspecting && <span className="mut text-[12px]">{t.inspectingSheets}</span>}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className="b p"
                disabled={isBusy || inspecting}
                onClick={() => void handleUploadSubmit()}
              >
                {loading ? t.uploading : t.loadSelected}
              </button>
              <button
                type="button"
                className="b"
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
      </div>

      <div className="bd-notop s-panel flex flex-wrap items-center gap-x-6 gap-y-2.5 px-4 py-2.5 text-[12px]">
        <label className="flex items-center gap-2">
          <span className="mut">{t.csvDelim}</span>
          <select
            className="inp-inline"
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value)}
          >
            <option value="auto">{t.delimAuto}</option>
            <option value="comma">{t.delimComma}</option>
            <option value="semicolon">{t.delimSemi}</option>
            <option value="tab">{t.delimTab}</option>
          </select>
        </label>

        <label className="flex items-center gap-2">
          <span className="mut">{t.xlsxSheet}</span>
          <select
            className="inp-inline"
            value={sheetName}
            onChange={(e) => setSheetName(e.target.value)}
            disabled={sheets.length === 0}
          >
            {sheets.length === 0 ? (
              <option value="">{t.sheetDefault}</option>
            ) : (
              sheets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasHeader}
            onChange={(e) => setHasHeader(e.target.checked)}
          />
          <span>{t.firstHdr}</span>
        </label>
      </div>

      {error && (
        <div
          className="bd m mt-3 px-3 py-2 text-[12px] break-words"
          style={{
            background: "var(--nl-bg)",
            color: "var(--nl-fg)",
          }}
        >
          {t.errorPrefix}: {error}
        </div>
      )}

      <h2 className="mt-9 mb-2.5 text-[10px] tracking-[0.09em] uppercase font-bold">
        {t.recentTitle}
      </h2>

      <div className="overflow-x-auto s-bg bd-t">
        <table className="cf-table">
          <thead>
            <tr>
              <th>{t.colFile}</th>
              <th>{t.colDim}</th>
              <th>{t.colPipeline}</th>
              <th>{t.colQuality}</th>
              <th>{t.colAction}</th>
            </tr>
          </thead>
          <tbody>
            {!loadingRecent && recent.length === 0 ? (
              <tr>
                <td colSpan={5} className="mut" style={{ whiteSpace: "normal" }}>
                  {t.recentEmpty}
                </td>
              </tr>
            ) : (
              recent.map((item) => (
                <tr key={item.session_id}>
                  <td className="m">
                    {item.filename}
                    {item.sheet_name ? (
                      <span className="mut"> ({item.sheet_name})</span>
                    ) : null}
                  </td>
                  <td className="m">
                    {item.row_count.toLocaleString("en-US")} x {item.col_count}
                  </td>
                  <td className="m mut">
                    {item.step_count > 0
                      ? `${item.step_count} ${t.stepsUnit}`
                      : t.rawState}
                  </td>
                  <td className="m">{item.quality_score}/100</td>
                  <td>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        className="b p"
                        disabled={isBusy}
                        onClick={() => void handleOpenRecent(item.session_id)}
                      >
                        {t.openBtn}
                      </button>
                      <button
                        type="button"
                        className="b"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRecent(item.session_id)}
                      >
                        {t.deleteBtn}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
