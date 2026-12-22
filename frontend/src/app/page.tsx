"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import { applySafeTrim, fetchWorkspace, updateSessionPipeline } from "@/lib/api";
import type { PipelineStep, SuggestionStepSpec, WorkspaceResponse } from "@/lib/types";
import { AuditExportModal } from "@/components/AuditExportModal";
import { DataGridSection } from "@/components/DataGridSection";
import { GuideModal } from "@/components/GuideModal";
import { HeaderBar } from "@/components/HeaderBar";
import { ImportWorkbench } from "@/components/ImportWorkbench";
import { OperationsPanel } from "@/components/OperationsPanel";
import { PipelinePanel } from "@/components/PipelinePanel";

const DEFAULT_PAGE_SIZE = 15;
const MAX_HISTORY = 30;

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function cloneSteps(steps: PipelineStep[]): PipelineStep[] {
  return steps.map((s) => ({
    ...s,
    params: JSON.parse(JSON.stringify(s.params ?? {})) as Record<string, unknown>,
  }));
}

export default function CleanFlowPage() {
  const { lang } = usePreferences();
  const t = DICT[lang];

  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [search, setSearch] = useState<string>("");
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [mobilePane, setMobilePane] = useState<"ops" | "grid" | "pipe">("grid");
  const [sheetHistory, setSheetHistory] = useState<
    Record<string, { undo: PipelineStep[][]; redo: PipelineStep[][] }>
  >({});

  // AbortController + sequence counter ensure stale search/pagination responses never overwrite newer state
  const activeAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  const sessionId = workspace?.meta.session_id || null;
  const currentPage = workspace?.grid.page || 1;
  const activeSheetParam =
    workspace?.meta.sheet_mode === "tabs" ? workspace.meta.sheet_name : undefined;
  const activeSheetRef = useRef<string | null | undefined>(activeSheetParam);
  activeSheetRef.current = activeSheetParam;

  const historyKey =
    workspace?.meta.sheet_mode === "tabs" && workspace.meta.sheet_name
      ? workspace.meta.sheet_name
      : "__default__";
  const currentHistory = sheetHistory[historyKey] || { undo: [], redo: [] };
  const undoStack = currentHistory.undo;
  const redoStack = currentHistory.redo;

  useEffect(() => {
    try {
      if (window.localStorage.getItem("cf_guide_seen") !== "1") {
        setGuideOpen(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
    return () => {
      activeAbortRef.current?.abort();
    };
  }, []);

  const handleCloseGuide = () => {
    setGuideOpen(false);
    try {
      window.localStorage.setItem("cf_guide_seen", "1");
    } catch {
      // Ignore storage access restrictions
    }
  };

  useEffect(() => {
    if (!sessionId) return;
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const seq = ++requestSeqRef.current;

    fetchWorkspace(sessionId, {
      page: currentPage,
      pageSize,
      lang,
      search,
      sortBy,
      sortDir,
      sheet: activeSheetRef.current,
      signal: controller.signal,
    })
      .then((ws) => {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setWorkspace(ws);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return;
        // Keep current workspace state on transient language refresh failure
      });

    return () => {
      controller.abort();
    };
  }, [lang, sessionId]);

  const runRequest = useCallback(
    async (fn: (signal: AbortSignal) => Promise<WorkspaceResponse>): Promise<boolean> => {
      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      const seq = ++requestSeqRef.current;

      setError(null);
      setBusy(true);
      try {
        const next = await fn(controller.signal);
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return false;
        }
        setWorkspace(next);
        setSortBy(next.grid.sort_by);
        setSortDir(next.grid.sort_dir);
        return true;
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err) || seq !== requestSeqRef.current) {
          return false;
        }
        setError(err instanceof Error ? err.message : String(err));
        return false;
      } finally {
        if (seq === requestSeqRef.current) {
          setBusy(false);
        }
      }
    },
    []
  );

  const commitStepsMutation = useCallback(
    async (nextSteps: PipelineStep[]): Promise<boolean> => {
      if (!workspace) return false;
      const prevSnapshot = cloneSteps(workspace.steps);
      const targetSheet =
        workspace.meta.sheet_mode === "tabs" ? workspace.meta.sheet_name : undefined;
      const targetKey = targetSheet || "__default__";
      const ok = await runRequest((signal) =>
        updateSessionPipeline(workspace.meta.session_id, nextSteps, {
          page: 1,
          pageSize,
          lang,
          search,
          sortBy,
          sortDir,
          sheet: targetSheet,
          signal,
        })
      );
      if (ok) {
        setSheetHistory((prev) => {
          const cur = prev[targetKey] || { undo: [], redo: [] };
          return {
            ...prev,
            [targetKey]: {
              undo: [...cur.undo.slice(-(MAX_HISTORY - 1)), prevSnapshot],
              redo: [],
            },
          };
        });
      }
      return ok;
    },
    [workspace, runRequest, pageSize, lang, search, sortBy, sortDir]
  );

  const handleUndo = useCallback(() => {
    if (!workspace || busy || undoStack.length === 0) return;
    const targetSteps = undoStack[undoStack.length - 1];
    const currentSnapshot = cloneSteps(workspace.steps);
    const targetSheet =
      workspace.meta.sheet_mode === "tabs" ? workspace.meta.sheet_name : undefined;
    const targetKey = targetSheet || "__default__";
    void runRequest((signal) =>
      updateSessionPipeline(workspace.meta.session_id, targetSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
        sheet: targetSheet,
        signal,
      })
    ).then((ok) => {
      if (ok) {
        setSheetHistory((prev) => {
          const cur = prev[targetKey] || { undo: [], redo: [] };
          return {
            ...prev,
            [targetKey]: {
              undo: cur.undo.slice(0, -1),
              redo: [...cur.redo.slice(-(MAX_HISTORY - 1)), currentSnapshot],
            },
          };
        });
      }
    });
  }, [workspace, busy, undoStack, runRequest, pageSize, lang, search, sortBy, sortDir]);

  const handleRedo = useCallback(() => {
    if (!workspace || busy || redoStack.length === 0) return;
    const targetSteps = redoStack[redoStack.length - 1];
    const currentSnapshot = cloneSteps(workspace.steps);
    const targetSheet =
      workspace.meta.sheet_mode === "tabs" ? workspace.meta.sheet_name : undefined;
    const targetKey = targetSheet || "__default__";
    void runRequest((signal) =>
      updateSessionPipeline(workspace.meta.session_id, targetSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
        sheet: targetSheet,
        signal,
      })
    ).then((ok) => {
      if (ok) {
        setSheetHistory((prev) => {
          const cur = prev[targetKey] || { undo: [], redo: [] };
          return {
            ...prev,
            [targetKey]: {
              undo: [...cur.undo.slice(-(MAX_HISTORY - 1)), currentSnapshot],
              redo: cur.redo.slice(0, -1),
            },
          };
        });
      }
    });
  }, [workspace, busy, redoStack, runRequest, pageSize, lang, search, sortBy, sortDir]);

  // Global Undo/Redo keyboard shortcuts (Ctrl+Z / Ctrl+Y / Cmd+Shift+Z)
  useEffect(() => {
    if (!workspace) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workspace, handleUndo, handleRedo]);

  const handleAppendSteps = (newSpecs: SuggestionStepSpec[]) => {
    if (!workspace || newSpecs.length === 0) return;
    const nextSteps: PipelineStep[] = [
      ...workspace.steps,
      ...newSpecs.map((spec) => ({
        op: spec.op,
        params: spec.params,
        enabled: true,
      })),
    ];
    void commitStepsMutation(nextSteps);
  };

  const handleToggleStep = (index: number) => {
    if (!workspace) return;
    const nextSteps = workspace.steps.map((s, idx) =>
      idx === index ? { ...s, enabled: !s.enabled } : s
    );
    void commitStepsMutation(nextSteps);
  };

  const handleEditStep = async (
    index: number,
    nextParams: Record<string, unknown>
  ): Promise<boolean> => {
    if (!workspace) return false;
    const nextSteps = workspace.steps.map((s, idx) =>
      idx === index ? { ...s, params: nextParams } : s
    );
    return commitStepsMutation(nextSteps);
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    if (!workspace) return;
    const target = index + delta;
    if (target < 0 || target >= workspace.steps.length) return;
    const nextSteps = [...workspace.steps];
    const tmp = nextSteps[index];
    nextSteps[index] = nextSteps[target];
    nextSteps[target] = tmp;
    void commitStepsMutation(nextSteps);
  };

  const handleRemoveStep = (index: number) => {
    if (!workspace) return;
    const nextSteps = workspace.steps.filter((_, idx) => idx !== index);
    void commitStepsMutation(nextSteps);
  };

  const handleReset = () => {
    if (!workspace) return;
    void commitStepsMutation([]);
  };

  const handleImportRecipe = (steps: PipelineStep[]) => {
    if (!workspace) return;
    void commitStepsMutation(steps);
  };

  const handleSafeTrim = () => {
    if (!workspace) return;
    const prevSnapshot = cloneSteps(workspace.steps);
    const targetSheet =
      workspace.meta.sheet_mode === "tabs" ? workspace.meta.sheet_name : undefined;
    const targetKey = targetSheet || "__default__";
    void runRequest((signal) =>
      applySafeTrim(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
        sheet: targetSheet,
        signal,
      })
    ).then((ok) => {
      if (ok) {
        setSheetHistory((prev) => {
          const cur = prev[targetKey] || { undo: [], redo: [] };
          return {
            ...prev,
            [targetKey]: {
              undo: [...cur.undo.slice(-(MAX_HISTORY - 1)), prevSnapshot],
              redo: [],
            },
          };
        });
      }
    });
  };

  const handleSelectSheet = (nextSheet: string) => {
    if (
      !workspace ||
      busy ||
      workspace.meta.sheet_mode !== "tabs" ||
      workspace.meta.sheet_name === nextSheet
    ) {
      return;
    }
    setSearch("");
    setSortBy(null);
    setSortDir(null);
    void runRequest((signal) =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search: "",
        sortBy: null,
        sortDir: null,
        sheet: nextSheet,
        signal,
      })
    );
  };

  const handlePageChange = (nextPage: number) => {
    if (!workspace) return;
    void runRequest((signal) =>
      fetchWorkspace(workspace.meta.session_id, {
        page: nextPage,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
        sheet: activeSheetParam,
        signal,
      })
    );
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    if (!workspace) return;
    void runRequest((signal) =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize: nextSize,
        lang,
        search,
        sortBy,
        sortDir,
        sheet: activeSheetParam,
        signal,
      })
    );
  };

  const handleSearchChange = (nextSearch: string) => {
    setSearch(nextSearch);
    if (!workspace) return;
    void runRequest((signal) =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search: nextSearch,
        sortBy,
        sortDir,
        sheet: activeSheetParam,
        signal,
      })
    );
  };

  const handleSortChange = (colName: string) => {
    if (!workspace) return;
    let nextCol: string | null = colName;
    let nextDir: "asc" | "desc" | null = "asc";
    if (sortBy === colName && sortDir === "asc") {
      nextDir = "desc";
    } else if (sortBy === colName && sortDir === "desc") {
      nextCol = null;
      nextDir = null;
    }
    setSortBy(nextCol);
    setSortDir(nextDir);
    void runRequest((signal) =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy: nextCol,
        sortDir: nextDir,
        sheet: activeSheetParam,
        signal,
      })
    );
  };

  const pendingFindings = workspace
    ? workspace.suggestions.filter((s) => !s.applied && !s.informational).length
    : 0;
  const activeSteps = workspace ? workspace.steps.filter((s) => s.enabled).length : 0;

  return (
    <div
      className={
        workspace
          ? "flex flex-col min-h-screen xl:h-screen xl:overflow-hidden w-full"
          : "flex flex-col min-h-screen w-full"
      }
    >
      <HeaderBar
        workspace={workspace}
        busy={busy}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onBackToImport={() => {
          activeAbortRef.current?.abort();
          requestSeqRef.current += 1;
          setBusy(false);
          setAuditOpen(false);
          setWorkspace(null);
          setSheetHistory({});
          setSearch("");
          setSortBy(null);
          setSortDir(null);
          setError(null);
        }}
        onSafeTrim={handleSafeTrim}
        onOpenAudit={() => setAuditOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
      />

      {error && (
        <div
          role="alert"
          className="bd-b m px-4 py-1.5 text-[12px] break-words flex items-center justify-between gap-3"
          style={{
            background: "var(--nl-bg)",
            color: "var(--nl-fg)",
          }}
        >
          <span>
            {t.errorPrefix}: {error}
          </span>
          <button
            type="button"
            className="ib"
            aria-label={t.dismissError}
            title={t.dismissError}
            style={{ color: "var(--nl-fg)" }}
            onClick={() => setError(null)}
          >
            ×
          </button>
        </div>
      )}

      {!workspace ? (
        <ImportWorkbench
          defaultPageSize={pageSize}
          onLoaded={(ws) => {
            activeAbortRef.current?.abort();
            requestSeqRef.current += 1;
            setBusy(false);
            setError(null);
            setSheetHistory({});
            setSearch("");
            setSortBy(null);
            setSortDir(null);
            setMobilePane("grid");
            setWorkspace(ws);
          }}
        />
      ) : (
        <>
          {/* Responsive Workspace Switcher for Mobile & Tablet (< 1280px) */}
          <nav
            aria-label="Workspace panels"
            className="flex xl:hidden bd-b s-panel overflow-x-auto px-2"
          >
            <button
              type="button"
              className={mobilePane === "ops" ? "tb on" : "tb"}
              onClick={() => setMobilePane("ops")}
            >
              {t.paneOps}
              <span className="m mut ml-1.5 text-[11px]">({pendingFindings})</span>
            </button>
            <button
              type="button"
              className={mobilePane === "grid" ? "tb on" : "tb"}
              onClick={() => setMobilePane("grid")}
            >
              {t.paneGrid}
            </button>
            <button
              type="button"
              className={mobilePane === "pipe" ? "tb on" : "tb"}
              onClick={() => setMobilePane("pipe")}
            >
              {t.panePipe}
              <span className="m mut ml-1.5 text-[11px]">({activeSteps})</span>
            </button>
          </nav>

          {/* Adaptive 3-Column Mineral Studio Workbench */}
          <div className="flex flex-1 min-h-0 flex-col xl:flex-row xl:flex-nowrap items-stretch xl:overflow-hidden">
            <OperationsPanel
              columns={workspace.profile.columns}
              suggestions={workspace.suggestions}
              busy={busy}
              onAppendSteps={handleAppendSteps}
              className={mobilePane === "ops" ? "flex" : "hidden xl:flex"}
            />
            <DataGridSection
              profile={workspace.profile}
              grid={workspace.grid}
              pageSize={pageSize}
              search={search}
              sortBy={sortBy}
              sortDir={sortDir}
              busy={busy}
              sheetMode={workspace.meta.sheet_mode}
              activeSheet={workspace.meta.sheet_name}
              availableSheets={workspace.meta.available_sheets}
              sheetSummaries={workspace.sheet_summaries}
              onSelectSheet={handleSelectSheet}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
              onSearchChange={handleSearchChange}
              onSortChange={handleSortChange}
              className={mobilePane === "grid" ? "flex" : "hidden xl:flex"}
            />
            <PipelinePanel
              steps={workspace.steps}
              stepDiagnostics={workspace.step_diagnostics}
              columns={workspace.profile.columns}
              pandasScript={workspace.pandas_script}
              busy={busy}
              onToggleStep={handleToggleStep}
              onEditStep={handleEditStep}
              onMoveStep={handleMoveStep}
              onRemoveStep={handleRemoveStep}
              onReset={handleReset}
              onImportRecipe={handleImportRecipe}
              onRecipeError={(msg) => setError(msg)}
              className={mobilePane === "pipe" ? "flex" : "hidden xl:flex"}
            />
          </div>
        </>
      )}

      {workspace && auditOpen && (
        <AuditExportModal workspace={workspace} onClose={() => setAuditOpen(false)} />
      )}
      {guideOpen && <GuideModal onClose={handleCloseGuide} />}
    </div>
  );
}
