"use client";

import React, { useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT, formatStepLabel } from "@/i18n/translations";
import type { PipelineStep } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";

interface PipelinePanelProps {
  steps: PipelineStep[];
  pandasScript: string;
  busy: boolean;
  onToggleStep: (index: number) => void;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onRemoveStep: (index: number) => void;
  onReset: () => void;
  onImportRecipe: (steps: PipelineStep[]) => void;
  className?: string;
}

export function PipelinePanel({
  steps,
  pandasScript,
  busy,
  onToggleStep,
  onMoveStep,
  onRemoveStep,
  onReset,
  onImportRecipe,
  className = "",
}: PipelinePanelProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];
  const recipeInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"steps" | "code">("steps");
  const [copied, setCopied] = useState<boolean>(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pandasScript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard API failure
    }
  };

  const handleRecipeFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const importedSteps = Array.isArray(parsed) ? parsed : parsed?.steps;
      if (Array.isArray(importedSteps)) {
        onImportRecipe(importedSteps);
      }
    } catch {
      // Ignore malformed JSON
    } finally {
      if (recipeInputRef.current) recipeInputRef.current.value = "";
    }
  };

  return (
    <aside
      className={`s-panel w-full xl:w-[310px] xl:shrink-0 xl:border-l border-[var(--bd)] flex flex-col overflow-hidden ${className}`}
    >
      <input
        ref={recipeInputRef}
        type="file"
        accept=".json"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleRecipeFile(f);
        }}
      />

      <div className="bd-b flex items-center justify-between gap-2 px-2 shrink-0">
        <div className="flex items-center min-w-0">
          <HelpTip text={t.tips.stepsTab}>
            <button
              type="button"
              className={tab === "steps" ? "tb on" : "tb"}
              onClick={() => setTab("steps")}
            >
              {t.tabSteps}
            </button>
          </HelpTip>
          <HelpTip text={t.tips.codeTab}>
            <button
              type="button"
              className={tab === "code" ? "tb on" : "tb"}
              onClick={() => setTab("code")}
            >
              {t.tabCode}
            </button>
          </HelpTip>
        </div>

        <div className="flex items-center py-1">
          {tab === "steps" ? (
            <button
              type="button"
              className="b"
              disabled={busy || steps.length === 0}
              onClick={onReset}
            >
              {t.resetRaw}
            </button>
          ) : (
            <button type="button" className="b p" onClick={() => void handleCopy()}>
              {copied ? t.copiedBtn : t.copyBtn}
            </button>
          )}
        </div>
      </div>

      {tab === "steps" ? (
        <div className="px-4 py-3 flex flex-col flex-1 overflow-y-auto">
          {steps.length === 0 ? (
            <p className="mut text-[12px] leading-[1.5] m-0">{t.noStepsMsg}</p>
          ) : (
            steps.map((step, idx) => (
              <div
                key={step.id || idx}
                className="swiss-step"
                style={{ opacity: step.enabled ? 1 : 0.48 }}
              >
                <span className="m mut text-[11px] shrink-0 pt-0.5">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <input
                  type="checkbox"
                  aria-label="Enable step"
                  checked={step.enabled}
                  disabled={busy}
                  onChange={() => onToggleStep(idx)}
                  className="mt-0.5 shrink-0"
                />
                <span className="m flex-1 text-[11.5px] leading-[1.45] break-words min-w-0">
                  {formatStepLabel(step, lang)}
                </span>
                <div className="flex items-center shrink-0">
                  <button
                    type="button"
                    className="ib"
                    disabled={busy || idx === 0}
                    aria-label={t.moveUp}
                    title={t.moveUp}
                    onClick={() => onMoveStep(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="ib"
                    disabled={busy || idx === steps.length - 1}
                    aria-label={t.moveDown}
                    title={t.moveDown}
                    onClick={() => onMoveStep(idx, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="ib"
                    disabled={busy}
                    aria-label={t.removeStep}
                    title={t.removeStep}
                    onClick={() => onRemoveStep(idx)}
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          )}

          <div className="mt-auto pt-4">
            <HelpTip text={t.tips.importRecipe}>
              <button
                type="button"
                className="b"
                disabled={busy}
                onClick={() => recipeInputRef.current?.click()}
              >
                {t.importRecipe}
              </button>
            </HelpTip>
          </div>
        </div>
      ) : (
        <div className="px-4 py-3 flex-1 overflow-y-auto">
          <pre className="cdp">{pandasScript}</pre>
        </div>
      )}
    </aside>
  );
}
