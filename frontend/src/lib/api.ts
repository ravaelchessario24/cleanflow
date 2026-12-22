import type { Locale } from "@/context/PreferencesContext";
import { getClientId } from "@/lib/clientId";
import {
  localApplySafeTrim,
  localDeleteSession,
  localDownloadExport,
  localFetchRecentSessions,
  localFetchWorkspace,
  localInspectWorkbookSheets,
  localLoadSample,
  localUpdatePipeline,
  localUploadFile,
} from "@/lib/local/store";
import type { PipelineStep, RecentSessionItem, WorkspaceResponse } from "@/lib/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export function isLocalEngineMode(): boolean {
  if (process.env.NEXT_PUBLIC_ENGINE_MODE === "local") return true;
  const explicitApi = (process.env.NEXT_PUBLIC_API_URL || "").trim();
  if (explicitApi) return false;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return true;
    }
  }
  return false;
}

export interface GridQueryOptions {
  page: number;
  pageSize: number;
  lang: Locale;
  search?: string;
  sortBy?: string | null;
  sortDir?: "asc" | "desc" | null;
  sheet?: string | null;
  signal?: AbortSignal;
}

function clientHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "X-Client-ID": getClientId(),
    ...(extra || {}),
  };
}

function buildGridParams(opts: GridQueryOptions): URLSearchParams {
  const params = new URLSearchParams({
    page: String(opts.page),
    page_size: String(opts.pageSize),
    lang: opts.lang,
  });
  const trimmedSearch = (opts.search || "").trim();
  if (trimmedSearch) {
    params.set("search", trimmedSearch);
  }
  if (opts.sortBy && opts.sortDir) {
    params.set("sort_by", opts.sortBy);
    params.set("sort_dir", opts.sortDir);
  }
  if (opts.sheet) {
    params.set("sheet", opts.sheet);
  }
  return params;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody && typeof errBody.detail === "string") {
        detail = errBody.detail;
      }
    } catch {
      // Fallback to status text
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function fetchRecentSessions(): Promise<RecentSessionItem[]> {
  if (isLocalEngineMode()) {
    return localFetchRecentSessions();
  }
  const res = await fetch(`${API_BASE}/api/sessions`, {
    cache: "no-store",
    headers: clientHeaders(),
  });
  return handleResponse<RecentSessionItem[]>(res);
}

export async function deleteRecentSession(sessionId: string): Promise<void> {
  if (isLocalEngineMode()) {
    await localDeleteSession(sessionId);
    return;
  }
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}`, {
    method: "DELETE",
    headers: clientHeaders(),
  });
  await handleResponse<{ deleted: boolean }>(res);
}

export async function inspectWorkbookSheets(file: File): Promise<string[]> {
  if (isLocalEngineMode()) {
    return localInspectWorkbookSheets(file);
  }
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE}/api/inspect-sheets`, {
    method: "POST",
    headers: clientHeaders(),
    body: form,
  });
  const data = await handleResponse<{ sheets: string[] }>(res);
  return data.sheets;
}

export async function uploadDatasetFile(
  file: File,
  options: {
    delimiter: string;
    sheetName: string;
    hasHeader: boolean;
    lang: Locale;
    pageSize: number;
  }
): Promise<WorkspaceResponse> {
  if (isLocalEngineMode()) {
    return localUploadFile(file, options);
  }
  const form = new FormData();
  form.append("file", file);
  form.append("delimiter", options.delimiter);
  if (options.sheetName) {
    form.append("sheet_name", options.sheetName);
  }
  form.append("has_header", options.hasHeader ? "true" : "false");
  form.append("lang", options.lang);
  form.append("page_size", String(options.pageSize));

  const res = await fetch(`${API_BASE}/api/sessions/upload`, {
    method: "POST",
    headers: clientHeaders(),
    body: form,
  });
  return handleResponse<WorkspaceResponse>(res);
}

export async function loadSampleDataset(
  sampleId: string,
  lang: Locale,
  pageSize: number
): Promise<WorkspaceResponse> {
  if (isLocalEngineMode()) {
    return localLoadSample(sampleId, lang, pageSize);
  }
  const res = await fetch(`${API_BASE}/api/sessions/sample`, {
    method: "POST",
    headers: clientHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      sample_id: sampleId,
      lang,
      page_size: pageSize,
    }),
  });
  return handleResponse<WorkspaceResponse>(res);
}

export async function fetchWorkspace(
  sessionId: string,
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  if (isLocalEngineMode()) {
    return localFetchWorkspace(sessionId, opts);
  }
  const params = buildGridParams(opts);
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/workspace?${params}`, {
    cache: "no-store",
    headers: clientHeaders(),
    signal: opts.signal,
  });
  return handleResponse<WorkspaceResponse>(res);
}

export async function updateSessionPipeline(
  sessionId: string,
  steps: PipelineStep[],
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  if (isLocalEngineMode()) {
    return localUpdatePipeline(sessionId, steps, opts);
  }
  const params = buildGridParams(opts);
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/pipeline?${params}`, {
    method: "PUT",
    headers: clientHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ steps }),
    signal: opts.signal,
  });
  return handleResponse<WorkspaceResponse>(res);
}

export async function applySafeTrim(
  sessionId: string,
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  if (isLocalEngineMode()) {
    return localApplySafeTrim(sessionId, opts);
  }
  const params = buildGridParams(opts);
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/safe-trim?${params}`, {
    method: "POST",
    headers: clientHeaders(),
    signal: opts.signal,
  });
  return handleResponse<WorkspaceResponse>(res);
}

export function buildExportUrl(
  sessionId: string,
  format: "csv" | "xlsx" | "parquet" | "py" | "json",
  lang: Locale,
  sheet?: string | null
): string {
  const params = new URLSearchParams({
    format,
    lang,
    client_id: getClientId(),
  });
  if (sheet) {
    params.set("sheet", sheet);
  }
  return `${API_BASE}/api/sessions/${sessionId}/export?${params}`;
}

export async function triggerLocalExport(
  sessionId: string,
  format: "csv" | "xlsx" | "py" | "json",
  lang: Locale,
  sheet?: string | null
): Promise<void> {
  await localDownloadExport(sessionId, format, lang, sheet);
}
