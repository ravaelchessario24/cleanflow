"use client";

import React, { useEffect, useState } from "react";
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

  useEffect(() => {
    try {
      if (window.localStorage.getItem("cf_guide_seen") !== "1") {
        setGuideOpen(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const handleCloseGuide = () => {
    setGuideOpen(false);
    try {
      window.localStorage.setItem("cf_guide_seen", "1");
    } catch {
      // Ignore storage access restrictions
    }
  };

  const sessionId = workspace?.meta.session_id || null;
  const currentPage = workspace?.grid.page || 1;

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    fetchWorkspace(sessionId, {
      page: currentPage,
      pageSize,
      lang,
      search,
      sortBy,
      sortDir,
    })
      .then((ws) => {
        if (active) setWorkspace(ws);
      })
      .catch(() => {
        // Keep current workspace state on transient error
      });
    return () => {
      active = false;
    };
  }, [lang, sessionId]);

  const runMutation = async (fn: () => Promise<WorkspaceResponse>) => {
    setError(null);
    setBusy(true);
    try {
      const next = await fn();
      setWorkspace(next);
      setSortBy(next.grid.sort_by);
      setSortDir(next.grid.sort_dir);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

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
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, nextSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleToggleStep = (index: number) => {
    if (!workspace) return;
    const nextSteps = workspace.steps.map((s, idx) =>
      idx === index ? { ...s, enabled: !s.enabled } : s
    );
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, nextSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    if (!workspace) return;
    const target = index + delta;
    if (target < 0 || target >= workspace.steps.length) return;
    const nextSteps = [...workspace.steps];
    const tmp = nextSteps[index];
    nextSteps[index] = nextSteps[target];
    nextSteps[target] = tmp;
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, nextSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleRemoveStep = (index: number) => {
    if (!workspace) return;
    const nextSteps = workspace.steps.filter((_, idx) => idx !== index);
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, nextSteps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleReset = () => {
    if (!workspace) return;
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, [], {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleImportRecipe = (steps: PipelineStep[]) => {
    if (!workspace) return;
    void runMutation(() =>
      updateSessionPipeline(workspace.meta.session_id, steps, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleSafeTrim = () => {
    if (!workspace) return;
    void runMutation(() =>
      applySafeTrim(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handlePageChange = (nextPage: number) => {
    if (!workspace) return;
    void runMutation(() =>
      fetchWorkspace(workspace.meta.session_id, {
        page: nextPage,
        pageSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    if (!workspace) return;
    void runMutation(() =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize: nextSize,
        lang,
        search,
        sortBy,
        sortDir,
      })
    );
  };

  const handleSearchChange = (nextSearch: string) => {
    setSearch(nextSearch);
    if (!workspace) return;
    void runMutation(() =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search: nextSearch,
        sortBy,
        sortDir,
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
    void runMutation(() =>
      fetchWorkspace(workspace.meta.session_id, {
        page: 1,
        pageSize,
        lang,
        search,
        sortBy: nextCol,
        sortDir: nextDir,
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
        onBackToImport={() => {
          setAuditOpen(false);
          setWorkspace(null);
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
          className="bd-b m px-4 py-1.5 text-[12px] break-words"
          style={{
            background: "var(--nl-bg)",
            color: "var(--nl-fg)",
          }}
        >
          {t.errorPrefix}: {error}
        </div>
      )}

      {!workspace ? (
        <ImportWorkbench
          defaultPageSize={pageSize}
          onLoaded={(ws) => {
            setError(null);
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
              <span className="m mut ml-1.5 text-[10px]">({pendingFindings})</span>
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
              <span className="m mut ml-1.5 text-[10px]">({activeSteps})</span>
            </button>
          </nav>

          {/* Adaptive 3-Column V1 Swiss Precision Workbench */}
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
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
              onSearchChange={handleSearchChange}
              onSortChange={handleSortChange}
              className={mobilePane === "grid" ? "flex" : "hidden xl:flex"}
            />
            <PipelinePanel
              steps={workspace.steps}
              pandasScript={workspace.pandas_script}
              busy={busy}
              onToggleStep={handleToggleStep}
              onMoveStep={handleMoveStep}
              onRemoveStep={handleRemoveStep}
              onReset={handleReset}
              onImportRecipe={handleImportRecipe}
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
