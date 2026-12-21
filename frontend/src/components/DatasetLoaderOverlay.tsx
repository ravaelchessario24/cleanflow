"use client";

import React from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";

export interface DatasetLoadingState {
  label: string;
  meta?: string;
  durationMs: number;
}

/**
 * Computes a proportional loader duration (ms) from file byte size or row count.
 * Tiny files finish quickly (~360ms); larger datasets smoothly hold longer up to 1500ms
 * (or longer if actual parsing/network work takes more time).
 */
export function computeLoaderDurationMs(opts: {
  bytes?: number;
  rows?: number;
  cols?: number;
}): number {
  let effectiveBytes = opts.bytes ?? 0;
  if (effectiveBytes <= 0 && opts.rows && opts.rows > 0) {
    const colFactor = Math.max(4, opts.cols ?? 8);
    effectiveBytes = opts.rows * colFactor * 18;
  }
  if (effectiveBytes <= 0) return 520;
  const kb = effectiveBytes / 1024;
  return Math.min(1500, Math.max(360, Math.round(320 + Math.sqrt(kb) * 30)));
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function DatasetLoaderOverlay({ state }: { state: DatasetLoadingState | null }) {
  const { lang } = usePreferences();
  const t = DICT[lang];

  if (!state) return null;

  return (
    <div
      className="cf-loader-overlay"
      role="status"
      aria-live="polite"
      aria-label={`${t.loadingDatasetPrefix} ${state.label}`}
      data-testid="dataset-loader"
    >
      <div className="cf-loader-card">
        <div className="cf-bounce-group" aria-hidden="true">
          <span className="cf-bounce-sq" />
          <span className="cf-bounce-sq" />
          <span className="cf-bounce-sq" />
        </div>

        <div className="space-y-1 w-full min-w-0">
          <div className="text-[13px] font-semibold truncate">
            {t.loadingDatasetPrefix} <span className="m">{state.label}</span>
          </div>
          {state.meta && <div className="m mut text-[11.5px]">{state.meta}</div>}
          <div className="mut text-[11.5px]">{t.loadingWorkspaceHint}</div>
        </div>

        <div className="cf-loader-track" aria-hidden="true">
          <div
            className="cf-loader-fill"
            style={{ animationDuration: `${state.durationMs}ms` }}
          />
        </div>
      </div>
    </div>
  );
}
