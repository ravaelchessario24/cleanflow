"use client";

import React from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import type { WorkspaceResponse } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";
import { ThemeLangControls } from "@/components/ThemeLangControls";

interface HeaderBarProps {
  workspace: WorkspaceResponse | null;
  busy: boolean;
  onBackToImport: () => void;
  onSafeTrim: () => void;
  onOpenAudit: () => void;
  onOpenGuide: () => void;
}

export function HeaderBar({
  workspace,
  busy,
  onBackToImport,
  onSafeTrim,
  onOpenAudit,
  onOpenGuide,
}: HeaderBarProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];

  return (
    <header className="hdr flex flex-wrap items-center justify-between gap-2 min-h-[48px] px-3 sm:px-4 py-1.5">
      <div className="flex items-baseline gap-2.5 min-w-0 flex-wrap">
        <button
          type="button"
          onClick={onBackToImport}
          className="br border-0 bg-transparent p-0 whitespace-nowrap"
          style={{
            color: "var(--fg)",
            cursor: workspace ? "pointer" : "default",
          }}
        >
          CLEANFLOW
        </button>

        {!workspace ? (
          <span className="m mut text-[11px] tracking-[0.06em] whitespace-nowrap">
            {t.noSession}
          </span>
        ) : (
          <>
            <span className="mut">/</span>
            <span className="m text-[12px] truncate max-w-[200px] sm:max-w-[300px]">
              {workspace.meta.filename}
              {workspace.meta.sheet_name ? ` (${workspace.meta.sheet_name})` : ""}
            </span>
            <span className="m mut text-[12px] whitespace-nowrap hidden sm:inline">
              {workspace.profile.row_count.toLocaleString("en-US")} {t.rowsUnit} x{" "}
              {workspace.profile.col_count} {t.colsUnit}
            </span>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {workspace && (
          <>
            <HelpTip text={t.tips.quality} dotted className="mr-1">
              <span className="m text-[12px] whitespace-nowrap">
                {t.quality}: <strong>{workspace.profile.quality_score}/100</strong>
              </span>
            </HelpTip>
            <HelpTip text={t.tips.safeTrim}>
              <button type="button" className="b" disabled={busy} onClick={onSafeTrim}>
                {t.trimSafe}
              </button>
            </HelpTip>
            <HelpTip text={t.tips.audit}>
              <button type="button" className="b" disabled={busy} onClick={onOpenAudit}>
                {t.audit}
              </button>
            </HelpTip>
            <button type="button" className="b p" disabled={busy} onClick={onOpenAudit}>
              {t.exportBtn}
            </button>
          </>
        )}
        <HelpTip text={t.tips.guide}>
          <button type="button" className="b" onClick={onOpenGuide}>
            {t.guideBtn}
          </button>
        </HelpTip>
        <ThemeLangControls />
      </div>
    </header>
  );
}
