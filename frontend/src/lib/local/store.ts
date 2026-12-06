import type { Locale } from "@/context/PreferencesContext";
import type { GridQueryOptions } from "@/lib/api";
import type {
  DatasetProfile,
  PipelineStep,
  RecentSessionItem,
  SessionMeta,
  WorkspaceResponse,
} from "@/lib/types";
import {
  buildEcommerceDemoTable,
  inspectLocalExcelSheets,
  parseUploadedFileLocal,
  serializeTableToCsv,
  serializeTableToXlsx,
  type LocalTable,
} from "@/lib/local/csvAndDemo";
import {
  buildSafeTrimSteps,
  executePipeline,
  generatePandasScript,
  generateSuggestions,
  getPaginatedGrid,
  profileTable,
} from "@/lib/local/engine";

const DB_NAME = "cleanflow_local_db";
const DB_VERSION = 1;
const STORE_NAME = "sessions";
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_STORED_SESSIONS = 10;

interface StoredSession {
  session_id: string;
  meta: SessionMeta;
  raw_table: LocalTable;
  raw_profile: DatasetProfile;
  steps: PipelineStep[];
  summary: RecentSessionItem;
  updated_at: string;
}

const memoryStore = new Map<string, StoredSession>();

function randomId(len = 10): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, len);
  }
  return Math.random().toString(36).slice(2, 2 + len).padEnd(len, "0");
}

function fileStem(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "session_id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(record: StoredSession): Promise<void> {
  memoryStore.set(record.session_id, record);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  await pruneOldSessions(db);
  db.close();
}

async function pruneOldSessions(db: IDBDatabase): Promise<void> {
  const all = await new Promise<StoredSession[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredSession[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  if (all.length <= MAX_STORED_SESSIONS) return;
  all.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const toDelete = all.slice(MAX_STORED_SESSIONS);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const item of toDelete) {
        store.delete(item.session_id);
        memoryStore.delete(item.session_id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet(sessionId: string): Promise<StoredSession | null> {
  const cached = memoryStore.get(sessionId);
  if (cached) return cached;
  const db = await openDb();
  if (!db) return null;
  const found = await new Promise<StoredSession | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(sessionId);
      req.onsuccess = () => resolve((req.result as StoredSession) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  if (found) memoryStore.set(sessionId, found);
  return found;
}

async function idbGetAll(): Promise<StoredSession[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryStore.values());
  }
  const all = await new Promise<StoredSession[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredSession[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
  db.close();
  const merged = new Map<string, StoredSession>();
  for (const item of all) merged.set(item.session_id, item);
  for (const [k, v] of memoryStore.entries()) merged.set(k, v);
  return Array.from(merged.values());
}

async function idbDelete(sessionId: string): Promise<void> {
  memoryStore.delete(sessionId);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

function normalizeSteps(steps: PipelineStep[]): PipelineStep[] {
  return steps.map((s) => ({
    id: s.id || randomId(8),
    op: s.op,
    params: s.params || {},
    enabled: s.enabled !== false,
  }));
}

function buildSummary(
  meta: SessionMeta,
  profile: DatasetProfile,
  steps: PipelineStep[],
  updatedAt: string
): RecentSessionItem {
  return {
    session_id: meta.session_id,
    filename: meta.filename,
    file_type: meta.file_type,
    sheet_name: meta.sheet_name,
    row_count: profile.row_count,
    col_count: profile.col_count,
    quality_score: profile.quality_score,
    step_count: steps.filter((s) => s.enabled !== false).length,
    updated_at: updatedAt,
  };
}

function buildWorkspacePayload(
  record: StoredSession,
  opts: GridQueryOptions
): WorkspaceResponse {
  const activeSteps = record.steps;
  const cleanedTable =
    activeSteps.length > 0 ? executePipeline(record.raw_table, activeSteps) : record.raw_table;
  const currentProfile =
    activeSteps.length > 0 ? profileTable(cleanedTable) : record.raw_profile;
  const grid = getPaginatedGrid(cleanedTable, currentProfile, {
    page: opts.page,
    pageSize: opts.pageSize,
    search: opts.search,
    sortBy: opts.sortBy,
    sortDir: opts.sortDir,
  });
  const suggestions = generateSuggestions(record.raw_table, record.raw_profile, currentProfile);
  const script = generatePandasScript(record.meta, activeSteps, opts.lang);

  return {
    meta: record.meta,
    raw_profile: record.raw_profile,
    profile: currentProfile,
    grid,
    suggestions,
    steps: activeSteps,
    pandas_script: script,
  };
}

export async function localInspectWorkbookSheets(file: File): Promise<string[]> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum 50 MB limit.");
  }
  return inspectLocalExcelSheets(file);
}

export async function localFetchRecentSessions(): Promise<RecentSessionItem[]> {
  const all = await idbGetAll();
  all.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return all.slice(0, 20).map((s) => s.summary);
}

export async function localDeleteSession(sessionId: string): Promise<void> {
  await idbDelete(sessionId);
}

export async function localUploadFile(
  file: File,
  options: {
    delimiter: string;
    sheetName: string;
    hasHeader: boolean;
    lang: Locale;
    pageSize: number;
  }
): Promise<WorkspaceResponse> {
  if (file.size === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum 50 MB limit.");
  }

  const parsed = await parseUploadedFileLocal(file, {
    delimiter: options.delimiter,
    sheetName: options.sheetName,
    hasHeader: options.hasHeader,
  });

  const sessionId = randomId(12);
  const meta: SessionMeta = {
    session_id: sessionId,
    filename: file.name || "dataset.csv",
    file_type: parsed.fileType,
    delimiter: parsed.delimiter,
    encoding: parsed.encoding,
    sheet_name: parsed.sheetName,
    available_sheets: parsed.availableSheets,
    has_header: options.hasHeader,
  };
  const rawProfile = profileTable(parsed.table);
  const now = new Date().toISOString();
  const record: StoredSession = {
    session_id: sessionId,
    meta,
    raw_table: parsed.table,
    raw_profile: rawProfile,
    steps: [],
    summary: buildSummary(meta, rawProfile, [], now),
    updated_at: now,
  };
  await idbPut(record);

  return buildWorkspacePayload(record, {
    page: 1,
    pageSize: options.pageSize,
    lang: options.lang,
  });
}

export async function localLoadSample(
  sampleId: string,
  lang: Locale,
  pageSize: number
): Promise<WorkspaceResponse> {
  if (sampleId !== "ecommerce_sales" && sampleId !== "ecommerce_messy") {
    throw new Error(`Unknown sample dataset: ${sampleId}`);
  }
  const table = buildEcommerceDemoTable();
  const sessionId = randomId(12);
  const meta: SessionMeta = {
    session_id: sessionId,
    filename: "ecommerce_sales_raw.csv",
    file_type: "csv",
    delimiter: ",",
    encoding: "utf-8",
    sheet_name: null,
    available_sheets: [],
    has_header: true,
  };
  const rawProfile = profileTable(table);
  const now = new Date().toISOString();
  const record: StoredSession = {
    session_id: sessionId,
    meta,
    raw_table: table,
    raw_profile: rawProfile,
    steps: [],
    summary: buildSummary(meta, rawProfile, [], now),
    updated_at: now,
  };
  await idbPut(record);

  return buildWorkspacePayload(record, {
    page: 1,
    pageSize,
    lang,
  });
}

export async function localFetchWorkspace(
  sessionId: string,
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  const record = await idbGet(sessionId);
  if (!record) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  return buildWorkspacePayload(record, opts);
}

export async function localUpdatePipeline(
  sessionId: string,
  steps: PipelineStep[],
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  const record = await idbGet(sessionId);
  if (!record) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  const normalized = normalizeSteps(steps);
  const updatedAt = new Date().toISOString();
  const nextRecord: StoredSession = {
    ...record,
    steps: normalized,
    updated_at: updatedAt,
  };
  const payload = buildWorkspacePayload(nextRecord, opts);
  nextRecord.summary = buildSummary(nextRecord.meta, payload.profile, normalized, updatedAt);
  await idbPut(nextRecord);
  return payload;
}

export async function localApplySafeTrim(
  sessionId: string,
  opts: GridQueryOptions
): Promise<WorkspaceResponse> {
  const record = await idbGet(sessionId);
  if (!record) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  const currentTable =
    record.steps.length > 0 ? executePipeline(record.raw_table, record.steps) : record.raw_table;
  const currentProfile =
    record.steps.length > 0 ? profileTable(currentTable) : record.raw_profile;
  const newSteps = buildSafeTrimSteps(currentProfile);
  const merged: PipelineStep[] = [
    ...record.steps,
    ...newSteps.map((ns) => ({
      id: randomId(8),
      op: ns.op,
      params: ns.params,
      enabled: true,
    })),
  ];
  return localUpdatePipeline(sessionId, merged, opts);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function localDownloadExport(
  sessionId: string,
  format: "csv" | "xlsx" | "py" | "json",
  lang: Locale
): Promise<void> {
  const record = await idbGet(sessionId);
  if (!record) {
    throw new Error(`Session not found: ${sessionId}`);
  }
  const stem = fileStem(record.meta.filename || "dataset");
  const cleanedTable =
    record.steps.length > 0 ? executePipeline(record.raw_table, record.steps) : record.raw_table;

  if (format === "csv") {
    const csv = serializeTableToCsv(cleanedTable);
    triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${stem}_cleaned.csv`);
    return;
  }

  if (format === "xlsx") {
    const bytes = serializeTableToXlsx(cleanedTable);
    triggerBlobDownload(
      new Blob([bytes.slice().buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${stem}_cleaned.xlsx`
    );
    return;
  }

  if (format === "py") {
    const script = generatePandasScript(record.meta, record.steps, lang);
    triggerBlobDownload(
      new Blob([script], { type: "text/x-python;charset=utf-8" }),
      `${stem}_pipeline.py`
    );
    return;
  }

  const recipe = {
    cleanflow_recipe_version: "2.0",
    source_filename: record.meta.filename,
    steps: record.steps,
  };
  triggerBlobDownload(
    new Blob([JSON.stringify(recipe, null, 2)], { type: "application/json;charset=utf-8" }),
    `${stem}_recipe.json`
  );
}
