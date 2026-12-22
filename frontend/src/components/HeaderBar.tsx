"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import type { WorkspaceResponse } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";
import { ThemeLangControls } from "@/components/ThemeLangControls";

interface HeaderBarProps {
  workspace: WorkspaceResponse | null;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onBackToImport: () => void;
  onSafeTrim: () => void;
  onOpenAudit: () => void;
  onOpenGuide: () => void;
}

function SunIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.2v1.8M8 13v1.8M1.2 8H3M13 8h1.8M3.2 3.2l1.3 1.3M11.5 11.5l1.3 1.3M3.2 12.8l1.3-1.3M11.5 4.5l1.3-1.3" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" />
    </svg>
  );
}

function BurgerIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M2.5 4.2h11M2.5 8h11M2.5 11.8h11" />
    </svg>
  );
}

export function HeaderBar({
  workspace,
  busy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onBackToImport,
  onSafeTrim,
  onOpenAudit,
  onOpenGuide,
}: HeaderBarProps) {
  const { theme, lang, setTheme, setLang } = usePreferences();
  const t = DICT[lang];
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
  }, [workspace?.meta.session_id]);

  const toggleTheme = () => setTheme(theme === "light" ? "dark" : "light");

  return (
    <header className="hdr flex flex-wrap items-center justify-between gap-2 min-h-[48px] px-3 sm:px-4 py-1.5">
      <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
        <button
          type="button"
          onClick={onBackToImport}
          className="br inline-flex items-center gap-2 border-0 bg-transparent p-0 whitespace-nowrap"
          style={{
            color: "var(--fg)",
            cursor: workspace ? "pointer" : "default",
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            aria-hidden="true"
          >
            <rect x="2" y="3" width="20" height="18" rx="2.5" />
            <line x1="2" y1="9" x2="22" y2="9" />
            <line x1="9" y1="9" x2="9" y2="21" />
          </svg>
          <span>CleanFlow</span>
        </button>

        {!workspace ? (
          <span className="m mut text-[11.5px] whitespace-nowrap">{t.noSession}</span>
        ) : (
          <>
            <span className="mut">/</span>
            <span className="m text-[12px] truncate max-w-[200px] sm:max-w-[320px]">
              {workspace.meta.filename}
              {workspace.meta.sheet_mode === "tabs" && workspace.meta.sheet_name
                ? ` (${workspace.meta.sheet_name}, ${workspace.meta.available_sheets.length} ${t.sheetsCountUnit})`
                : workspace.meta.sheet_mode === "concat"
                  ? ` (${t.sheetAllMergedLabel}, ${workspace.meta.available_sheets.length} ${t.sheetsCountUnit})`
                  : workspace.meta.sheet_name
                    ? ` (${workspace.meta.sheet_name})`
                    : ""}
            </span>
            <span className="m mut text-[12px] whitespace-nowrap hidden md:inline">
              {workspace.profile.row_count.toLocaleString("en-US")} {t.rowsUnit} x{" "}
              {workspace.profile.col_count} {t.colsUnit}
            </span>
          </>
        )}
      </div>

      {!workspace ? (
        <div className="flex flex-wrap items-center gap-2">
          <HelpTip text={t.tips.guide}>
            <button type="button" className="b ghost" onClick={onOpenGuide}>
              {t.guideBtn}
            </button>
          </HelpTip>
          <ThemeLangControls />
        </div>
      ) : (
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="hidden sm:inline-flex items-center gap-0.5">
            <HelpTip text={t.tips.undo}>
              <button
                type="button"
                className="ib"
                disabled={busy || !canUndo}
                aria-label={t.undoBtn}
                onClick={onUndo}
              >
                ↶
              </button>
            </HelpTip>
            <HelpTip text={t.tips.redo}>
              <button
                type="button"
                className="ib"
                disabled={busy || !canRedo}
                aria-label={t.redoBtn}
                onClick={onRedo}
              >
                ↷
              </button>
            </HelpTip>
          </div>

          <HelpTip text={t.tips.quality}>
            <span className="score-chip hidden sm:inline-flex">
              <span className="mut">{t.quality}</span>
              <strong>{workspace.profile.quality_score}/100</strong>
            </span>
          </HelpTip>

          <HelpTip text={t.tips.safeTrim}>
            <button type="button" className="b" disabled={busy} onClick={onSafeTrim}>
              {t.trimSafe}
            </button>
          </HelpTip>

          <button type="button" className="b p" disabled={busy} onClick={onOpenAudit}>
            {t.exportBtn}
          </button>

          <span
            className="hidden sm:inline-block h-4 w-px mx-0.5"
            style={{ background: "var(--bd)" }}
            aria-hidden="true"
          />

          <HelpTip text={t.tips.themeToggle}>
            <button
              type="button"
              className="ib bordered"
              data-testid="header-theme-toggle"
              aria-label={theme === "light" ? "Dark mode" : "Light mode"}
              title={theme === "light" ? "Dark mode" : "Light mode"}
              onClick={toggleTheme}
            >
              {theme === "light" ? <MoonIcon /> : <SunIcon />}
            </button>
          </HelpTip>

          <div className="relative" ref={menuWrapRef}>
            <HelpTip text={t.tips.menu} disabled={menuOpen}>
              <button
                type="button"
                className="ib bordered"
                data-testid="workspace-menu-btn"
                aria-label={t.menuLabel}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <BurgerIcon />
              </button>
            </HelpTip>

            {menuOpen && (
              <div className="menu-popover" role="menu" data-testid="workspace-menu-popover">
                <div className="px-2 py-1.5 flex items-center justify-between gap-2">
                  <span className="mut text-[11.5px]">{t.themeLabel}</span>
                  <div className="m seg">
                    <button
                      type="button"
                      className={theme === "light" ? "seg-i on" : "seg-i"}
                      aria-label="Light mode"
                      onClick={() => setTheme("light")}
                    >
                      <SunIcon />
                    </button>
                    <button
                      type="button"
                      className={theme === "dark" ? "seg-i on" : "seg-i"}
                      aria-label="Dark mode"
                      onClick={() => setTheme("dark")}
                    >
                      <MoonIcon />
                    </button>
                  </div>
                </div>

                <div className="px-2 py-1.5 flex items-center justify-between gap-2 bd-b pb-2.5">
                  <span className="mut text-[11.5px]">{t.languageLabel}</span>
                  <div className="m seg">
                    <button
                      type="button"
                      className={lang === "id" ? "seg-i on" : "seg-i"}
                      onClick={() => setLang("id")}
                    >
                      ID
                    </button>
                    <button
                      type="button"
                      className={lang === "en" ? "seg-i on" : "seg-i"}
                      onClick={() => setLang("en")}
                    >
                      EN
                    </button>
                  </div>
                </div>

                <div className="flex sm:hidden items-center gap-1 pt-1 pb-1 bd-b">
                  <button
                    type="button"
                    className="menu-item justify-center"
                    disabled={busy || !canUndo}
                    onClick={() => {
                      setMenuOpen(false);
                      onUndo();
                    }}
                  >
                    ↶ {t.undoBtn}
                  </button>
                  <button
                    type="button"
                    className="menu-item justify-center"
                    disabled={busy || !canRedo}
                    onClick={() => {
                      setMenuOpen(false);
                      onRedo();
                    }}
                  >
                    ↷ {t.redoBtn}
                  </button>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  disabled={busy}
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAudit();
                  }}
                >
                  <span>{t.audit}</span>
                  <span className="m mut text-[11px]">{workspace.profile.quality_score}/100</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenGuide();
                  }}
                >
                  <span>{t.guideBtn}</span>
                </button>

                <div className="bd-t my-0.5" />

                <button
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onBackToImport();
                  }}
                >
                  <span>{t.switchDatasetBtn}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
