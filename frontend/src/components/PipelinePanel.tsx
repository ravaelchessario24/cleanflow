"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT, formatStepLabel, formatStepWarning } from "@/i18n/translations";
import { validateStep } from "@/lib/local/engine";
import type { ColumnProfile, PipelineStep, StepDiagnostic } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";

interface PipelinePanelProps {
  steps: PipelineStep[];
  stepDiagnostics?: StepDiagnostic[];
  columns: ColumnProfile[];
  pandasScript: string;
  busy: boolean;
  onToggleStep: (index: number) => void;
  onEditStep: (index: number, nextParams: Record<string, unknown>) => Promise<boolean>;
  onMoveStep: (index: number, delta: -1 | 1) => void;
  onRemoveStep: (index: number) => void;
  onReset: () => void;
  onImportRecipe: (steps: PipelineStep[]) => void;
  onRecipeError: (message: string) => void;
  className?: string;
}

const NON_EDITABLE_OPS = new Set(["snake_case_headers"]);

function buildColOptions(
  availCols: string[],
  currentVal: string,
  missingSuffix: string
): Array<{ value: string; label: string }> {
  const opts = availCols.map((c) => ({ value: c, label: c }));
  if (
    currentVal &&
    currentVal !== "__all__" &&
    currentVal !== "__all_str__" &&
    !availCols.includes(currentVal)
  ) {
    opts.unshift({ value: currentVal, label: `${currentVal} ${missingSuffix}` });
  }
  return opts;
}

export function PipelinePanel({
  steps,
  stepDiagnostics = [],
  columns,
  pandasScript,
  busy,
  onToggleStep,
  onEditStep,
  onMoveStep,
  onRemoveStep,
  onReset,
  onImportRecipe,
  onRecipeError,
  className = "",
}: PipelinePanelProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];
  const recipeInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"steps" | "code">("steps");
  const [copied, setCopied] = useState<boolean>(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draftParams, setDraftParams] = useState<Record<string, unknown>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState<boolean>(false);

  useEffect(() => {
    if (editingIdx !== null && editingIdx >= steps.length) {
      setEditingIdx(null);
      setEditError(null);
    }
  }, [steps.length, editingIdx]);

  useEffect(() => {
    if (!resetConfirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setResetConfirmOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetConfirmOpen]);

  const fallbackCols = columns.map((c) => c.name);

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
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        onRecipeError(t.errRecipeInvalidJson);
        return;
      }

      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { steps?: unknown }).steps)
          ? (parsed as { steps: unknown[] }).steps
          : null;

      if (!rawList) {
        onRecipeError(t.errRecipeInvalidFormat);
        return;
      }
      if (rawList.length === 0) {
        onRecipeError(t.errRecipeEmpty);
        return;
      }

      const validatedSteps: PipelineStep[] = [];
      for (let i = 0; i < rawList.length; i += 1) {
        const item = rawList[i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          onRecipeError(
            t.errRecipeInvalidStep.replace("{index}", String(i + 1)).replace("{detail}", "Expected step object.")
          );
          return;
        }
        const rec = item as Record<string, unknown>;
        const op = typeof rec.op === "string" ? rec.op.trim() : "";
        const params =
          rec.params === undefined || rec.params === null
            ? {}
            : typeof rec.params === "object" && !Array.isArray(rec.params)
              ? (rec.params as Record<string, unknown>)
              : null;
        if (!op || !params) {
          onRecipeError(
            t.errRecipeInvalidStep
              .replace("{index}", String(i + 1))
              .replace("{detail}", "Missing valid 'op' or 'params'.")
          );
          return;
        }
        try {
          validateStep(op, params);
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          onRecipeError(
            t.errRecipeInvalidStep.replace("{index}", String(i + 1)).replace("{detail}", detail)
          );
          return;
        }
        validatedSteps.push({
          id: typeof rec.id === "string" ? rec.id : undefined,
          op,
          params,
          enabled: rec.enabled !== false,
        });
      }

      setEditingIdx(null);
      setEditError(null);
      onImportRecipe(validatedSteps);
    } catch (err) {
      onRecipeError(err instanceof Error ? err.message : t.errRecipeInvalidJson);
    } finally {
      if (recipeInputRef.current) recipeInputRef.current.value = "";
    }
  };

  const openEditor = (idx: number) => {
    if (editingIdx === idx) {
      setEditingIdx(null);
      setEditError(null);
      return;
    }
    const step = steps[idx];
    if (!step || NON_EDITABLE_OPS.has(step.op)) return;
    setDraftParams({ ...(step.params || {}) });
    setEditError(null);
    setEditingIdx(idx);
  };

  const setDraft = (key: string, value: unknown) => {
    setDraftParams((prev) => ({ ...prev, [key]: value }));
    setEditError(null);
  };

  const handleSaveEdit = async (idx: number) => {
    const step = steps[idx];
    if (!step) return;
    const cleaned: Record<string, unknown> = { ...draftParams };

    if (step.op === "filter_rows") {
      const opCode = String(cleaned.operator ?? "eq");
      if (opCode === "is_null" || opCode === "not_null") {
        delete cleaned.value;
      } else {
        const valStr = String(cleaned.value ?? "").trim();
        if (!valStr) {
          setEditError(lang === "id" ? "Nilai filter wajib diisi." : "Filter value is required.");
          return;
        }
        cleaned.value = valStr;
      }
    } else if (step.op === "impute_missing") {
      if (String(cleaned.method ?? "median") !== "constant") {
        delete cleaned.value;
      }
    } else if (step.op === "replace_text") {
      if (!String(cleaned.find ?? "")) {
        setEditError(
          lang === "id" ? "Teks yang dicari tidak boleh kosong." : "Find text cannot be empty."
        );
        return;
      }
    } else if (step.op === "rename_column") {
      const nm = String(cleaned.new_name ?? "").trim();
      if (!nm) {
        setEditError(
          lang === "id" ? "Nama kolom baru tidak boleh kosong." : "New column name cannot be empty."
        );
        return;
      }
      cleaned.new_name = nm;
    } else if (step.op === "split_column") {
      if (!String(cleaned.delimiter ?? "")) {
        setEditError(
          lang === "id" ? "Karakter pemisah tidak boleh kosong." : "Split delimiter cannot be empty."
        );
        return;
      }
      cleaned.max_splits = Number(cleaned.max_splits ?? 1);
      cleaned.prefix = String(cleaned.prefix ?? "").trim() || String(cleaned.column ?? "");
    } else if (step.op === "merge_columns") {
      cleaned.output_column =
        String(cleaned.output_column ?? "").trim() ||
        `${String(cleaned.column ?? "")}_${String(cleaned.second_column ?? "")}`;
    } else if (step.op === "string_length") {
      cleaned.output_column =
        String(cleaned.output_column ?? "").trim() || `${String(cleaned.column ?? "")}_len`;
    } else if (
      step.op === "nlp_case_folding" ||
      step.op === "nlp_cleansing" ||
      step.op === "nlp_stopwords" ||
      step.op === "nlp_tokenize"
    ) {
      const outCol = String(cleaned.output_column ?? "").trim();
      if (outCol) cleaned.output_column = outCol;
      else delete cleaned.output_column;
      if (step.op === "nlp_tokenize") {
        cleaned.min_token_len = Number(cleaned.min_token_len ?? 2);
      }
    }

    try {
      validateStep(step.op, cleaned);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : String(err));
      return;
    }

    const ok = await onEditStep(idx, cleaned);
    if (ok) {
      setEditingIdx(null);
      setEditError(null);
    }
  };

  const renderInlineEditor = (step: PipelineStep, idx: number, diag?: StepDiagnostic) => {
    const availCols =
      diag && diag.available_columns.length > 0 ? diag.available_columns : fallbackCols;
    const colVal = String(draftParams.column ?? "");
    const colOpts = buildColOptions(availCols, colVal, t.errMissingColSuffix);

    const renderColSelect = (includeAllOpt?: { value: string; label: string }) => (
      <label className="mut block text-[11.5px]">
        {t.lblCol}
        <select
          className="inp"
          value={colVal || includeAllOpt?.value || colOpts[0]?.value || ""}
          onChange={(e) => setDraft("column", e.target.value)}
        >
          {includeAllOpt && <option value={includeAllOpt.value}>{includeAllOpt.label}</option>}
          {colOpts.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    );

    const renderNlpOutCol = () => (
      <label className="mut block text-[11.5px]">
        {t.lblOutputCol}
        <input
          type="text"
          className="inp"
          value={String(draftParams.output_column ?? "")}
          onChange={(e) => setDraft("output_column", e.target.value)}
          placeholder={colVal || "column_clean"}
        />
      </label>
    );

    return (
      <div className="step-editor" data-testid={`step-editor-${idx}`}>
        {step.op === "filter_rows" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblOperator}
              <select
                className="inp-s"
                value={String(draftParams.operator ?? "eq")}
                onChange={(e) => setDraft("operator", e.target.value)}
              >
                <option value="eq">{t.opEq}</option>
                <option value="neq">{t.opNeq}</option>
                <option value="gt">{t.opGt}</option>
                <option value="gte">{t.opGte}</option>
                <option value="lt">{t.opLt}</option>
                <option value="lte">{t.opLte}</option>
                <option value="contains">{t.opContains}</option>
                <option value="not_contains">{t.opNotContains}</option>
                <option value="is_null">{t.opIsNull}</option>
                <option value="not_null">{t.opNotNull}</option>
              </select>
            </label>
            {String(draftParams.operator ?? "eq") !== "is_null" &&
              String(draftParams.operator ?? "eq") !== "not_null" && (
                <label className="mut block text-[11.5px]">
                  {t.lblValue}
                  <input
                    type="text"
                    className="inp"
                    value={String(draftParams.value ?? "")}
                    onChange={(e) => setDraft("value", e.target.value)}
                  />
                </label>
              )}
            <label className="mut block text-[11.5px]">
              {t.lblMode}
              <select
                className="inp-s"
                value={String(draftParams.mode ?? "keep")}
                onChange={(e) => setDraft("mode", e.target.value)}
              >
                <option value="keep">{t.optKeepMatch}</option>
                <option value="drop">{t.optDropMatch}</option>
              </select>
            </label>
          </>
        )}

        {step.op === "drop_missing_rows" &&
          renderColSelect({ value: "__all__", label: t.lblAllCols })}

        {step.op === "impute_missing" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblMethod}
              <select
                className="inp-s"
                value={String(draftParams.method ?? "median")}
                onChange={(e) => setDraft("method", e.target.value)}
              >
                <option value="median">{t.optImpMed}</option>
                <option value="mean">{t.optImpMean}</option>
                <option value="mode">{t.optImpMode}</option>
                <option value="constant">{t.optImpConst}</option>
                <option value="ffill">{t.optImpFfill}</option>
                <option value="bfill">{t.optImpBfill}</option>
              </select>
            </label>
            {String(draftParams.method ?? "median") === "constant" && (
              <label className="mut block text-[11.5px]">
                {t.lblConstantVal}
                <input
                  type="text"
                  className="inp"
                  value={String(draftParams.value ?? "")}
                  onChange={(e) => setDraft("value", e.target.value)}
                />
              </label>
            )}
          </>
        )}

        {step.op === "drop_duplicates" && (() => {
          const rawSub = draftParams.subset;
          const currentScope =
            Array.isArray(rawSub) && rawSub.length > 0
              ? String(rawSub[0])
              : typeof rawSub === "string" && rawSub && rawSub !== "__all__"
                ? rawSub
                : "__all__";
          const scopeOpts = buildColOptions(availCols, currentScope, t.errMissingColSuffix);
          return (
            <>
              <label className="mut block text-[11.5px]">
                {t.lblScope}
                <select
                  className="inp"
                  value={currentScope}
                  onChange={(e) =>
                    setDraft("subset", e.target.value === "__all__" ? null : [e.target.value])
                  }
                >
                  <option value="__all__">{t.lblAllCols}</option>
                  {scopeOpts.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mut block text-[11.5px]">
                {t.lblKeep}
                <select
                  className="inp-s"
                  value={String(draftParams.keep ?? "first")}
                  onChange={(e) => setDraft("keep", e.target.value)}
                >
                  <option value="first">{t.optKeepFirst}</option>
                  <option value="last">{t.optKeepLast}</option>
                </select>
              </label>
            </>
          );
        })()}

        {step.op === "handle_outliers" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblMethod}
              <select
                className="inp-s"
                value={String(draftParams.method ?? "iqr")}
                onChange={(e) => setDraft("method", e.target.value)}
              >
                <option value="iqr">{t.optIqr}</option>
                <option value="zscore">{t.optZscore}</option>
              </select>
            </label>
            <label className="mut block text-[11.5px]">
              {t.lblAction}
              <select
                className="inp-s"
                value={String(draftParams.action ?? "winsorize")}
                onChange={(e) => setDraft("action", e.target.value)}
              >
                <option value="winsorize">{t.optWinsorize}</option>
                <option value="remove">{t.optFilterRows}</option>
              </select>
            </label>
          </>
        )}

        {step.op === "trim_whitespace" && (
          <>
            {renderColSelect({ value: "__all_str__", label: t.lblAllTextCols })}
            <label className="mut flex items-start gap-2 text-[11.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={draftParams.collapse_internal !== false}
                onChange={(e) => setDraft("collapse_internal", e.target.checked)}
                className="mt-0.5"
              />
              <span>{t.optTrimCollapse}</span>
            </label>
          </>
        )}

        {step.op === "string_length" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblOutputCol}
              <input
                type="text"
                className="inp"
                value={String(draftParams.output_column ?? "")}
                onChange={(e) => setDraft("output_column", e.target.value)}
              />
            </label>
          </>
        )}

        {step.op === "change_case" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblAction}
              <select
                className="inp-s"
                value={String(draftParams.case_type ?? "title")}
                onChange={(e) => setDraft("case_type", e.target.value)}
              >
                <option value="title">{t.optTitleCase}</option>
                <option value="lower">{t.optLower}</option>
                <option value="upper">{t.optUpper}</option>
              </select>
            </label>
          </>
        )}

        {(step.op === "parse_currency" ||
          step.op === "standardize_date" ||
          step.op === "drop_column") &&
          renderColSelect()}

        {step.op === "replace_text" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblFind}
              <input
                type="text"
                className="inp"
                value={String(draftParams.find ?? "")}
                onChange={(e) => setDraft("find", e.target.value)}
              />
            </label>
            <label className="mut block text-[11.5px]">
              {t.lblReplace}
              <input
                type="text"
                className="inp"
                value={String(draftParams.replace ?? "")}
                onChange={(e) => setDraft("replace", e.target.value)}
              />
            </label>
            <label className="mut flex items-center gap-2 text-[11.5px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(draftParams.regex)}
                onChange={(e) => setDraft("regex", e.target.checked)}
              />
              <span>{t.lblRegex}</span>
            </label>
          </>
        )}

        {step.op === "rename_column" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblNewName}
              <input
                type="text"
                className="inp"
                value={String(draftParams.new_name ?? "")}
                onChange={(e) => setDraft("new_name", e.target.value)}
              />
            </label>
          </>
        )}

        {step.op === "cast_type" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblTargetType}
              <select
                className="inp"
                value={String(draftParams.target_type ?? "str")}
                onChange={(e) => setDraft("target_type", e.target.value)}
              >
                <option value="int">int64 / Int64</option>
                <option value="float">float64</option>
                <option value="str">string</option>
                <option value="datetime">datetime</option>
                <option value="bool">boolean</option>
              </select>
            </label>
          </>
        )}

        {step.op === "split_column" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblDelim}
              <input
                type="text"
                className="inp"
                value={String(draftParams.delimiter ?? ",")}
                onChange={(e) => setDraft("delimiter", e.target.value)}
              />
            </label>
            <label className="mut block text-[11.5px]">
              {t.lblMaxSplits}
              <select
                className="inp"
                value={Number(draftParams.max_splits ?? 1)}
                onChange={(e) => setDraft("max_splits", Number(e.target.value))}
              >
                <option value={1}>{t.optSplit2}</option>
                <option value={2}>{t.optSplit3}</option>
                <option value={3}>{t.optSplit4}</option>
                <option value={4}>{t.optSplit5}</option>
                <option value={5}>{t.optSplit6}</option>
              </select>
            </label>
            <label className="mut block text-[11.5px]">
              {t.lblPrefix}
              <input
                type="text"
                className="inp"
                value={String(draftParams.prefix ?? "")}
                onChange={(e) => setDraft("prefix", e.target.value)}
              />
            </label>
          </>
        )}

        {step.op === "merge_columns" && (() => {
          const secVal = String(draftParams.second_column ?? "");
          const secOpts = buildColOptions(availCols, secVal, t.errMissingColSuffix);
          return (
            <>
              {renderColSelect()}
              <label className="mut block text-[11.5px]">
                {t.lblSecondCol}
                <select
                  className="inp"
                  value={secVal || secOpts[0]?.value || ""}
                  onChange={(e) => setDraft("second_column", e.target.value)}
                >
                  {secOpts.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mut block text-[11.5px]">
                {t.lblSep}
                <input
                  type="text"
                  className="inp"
                  value={String(draftParams.separator ?? " ")}
                  onChange={(e) => setDraft("separator", e.target.value)}
                />
              </label>
              <label className="mut block text-[11.5px]">
                {t.lblOutputCol}
                <input
                  type="text"
                  className="inp"
                  value={String(draftParams.output_column ?? "")}
                  onChange={(e) => setDraft("output_column", e.target.value)}
                />
              </label>
            </>
          );
        })()}

        {step.op === "nlp_case_folding" && (
          <>
            {renderColSelect()}
            {renderNlpOutCol()}
          </>
        )}

        {step.op === "nlp_cleansing" && (
          <>
            {renderColSelect()}
            <div className="space-y-1">
              <label className="mut flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftParams.remove_urls_html !== false}
                  onChange={(e) => setDraft("remove_urls_html", e.target.checked)}
                />
                <span>{t.nlpRmUrlHtml}</span>
              </label>
              <label className="mut flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftParams.remove_punctuation !== false}
                  onChange={(e) => setDraft("remove_punctuation", e.target.checked)}
                />
                <span>{t.nlpRmPunct}</span>
              </label>
              <label className="mut flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draftParams.remove_numbers)}
                  onChange={(e) => setDraft("remove_numbers", e.target.checked)}
                />
                <span>{t.nlpRmNums}</span>
              </label>
              <label className="mut flex items-center gap-2 text-[11.5px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftParams.normalize_whitespace !== false}
                  onChange={(e) => setDraft("normalize_whitespace", e.target.checked)}
                />
                <span>{t.nlpNormWs}</span>
              </label>
            </div>
            {renderNlpOutCol()}
          </>
        )}

        {step.op === "nlp_stopwords" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblStopLang}
              <select
                className="inp-s"
                value={String(draftParams.language ?? "en")}
                onChange={(e) => setDraft("language", e.target.value)}
              >
                <option value="id">{t.langIdOpt}</option>
                <option value="en">{t.langEnOpt}</option>
                <option value="both">{t.langBothOpt}</option>
              </select>
            </label>
            {renderNlpOutCol()}
          </>
        )}

        {step.op === "nlp_tokenize" && (
          <>
            {renderColSelect()}
            <label className="mut block text-[11.5px]">
              {t.lblMinTokenLen}
              <select
                className="inp"
                value={Number(draftParams.min_token_len ?? 2)}
                onChange={(e) => setDraft("min_token_len", Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {renderNlpOutCol()}
          </>
        )}

        {editError && (
          <div
            className="m px-2 py-1 text-[11px] break-words"
            style={{ background: "var(--nl-bg)", color: "var(--nl-fg)" }}
          >
            {editError}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            className="b p"
            disabled={busy}
            onClick={() => void handleSaveEdit(idx)}
          >
            {t.saveStep}
          </button>
          <button
            type="button"
            className="b"
            disabled={busy}
            onClick={() => {
              setEditingIdx(null);
              setEditError(null);
            }}
          >
            {t.cancelBtn}
          </button>
        </div>
      </div>
    );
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
              className="b ghost"
              disabled={busy || steps.length === 0}
              onClick={() => setResetConfirmOpen(true)}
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
            <p className="mut text-[12px] leading-[1.55] m-0">{t.noStepsMsg}</p>
          ) : (
            <div className="flex flex-col">
              {steps.map((step, idx) => {
                const diag = stepDiagnostics[idx];
                const hasWarning = Boolean(diag && diag.status === "warning");
                const warnText = hasWarning && diag ? formatStepWarning(diag, lang) : "";
                const isEditable = !NON_EDITABLE_OPS.has(step.op);
                const isEditing = editingIdx === idx;
                const dotClass = !step.enabled
                  ? "tl-dot off"
                  : hasWarning
                    ? "tl-dot warn"
                    : "tl-dot";

                return (
                  <div
                    key={step.id || idx}
                    className="tl-item"
                    style={{ opacity: step.enabled ? 1 : 0.52 }}
                  >
                    <span className={dotClass} aria-hidden="true" />
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          aria-label="Enable step"
                          checked={step.enabled}
                          disabled={busy}
                          onChange={() => onToggleStep(idx)}
                          className="mt-0.5 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="m mut text-[11px] shrink-0">#{idx + 1}</span>
                            {hasWarning && (
                              <HelpTip text={warnText}>
                                <span
                                  className="warn-badge"
                                  data-testid={`step-warning-${idx}`}
                                  aria-label={warnText}
                                >
                                  !
                                </span>
                              </HelpTip>
                            )}
                          </div>
                          <div className="m text-[11.5px] leading-[1.45] break-words mt-0.5">
                            {formatStepLabel(step, lang)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pl-6">
                        <button
                          type="button"
                          className="ib-txt"
                          disabled={busy || !isEditable}
                          aria-label={
                            isEditable ? `${t.editStep} ${idx + 1}` : t.noEditableParams
                          }
                          title={isEditable ? t.editStep : t.noEditableParams}
                          onClick={() => openEditor(idx)}
                        >
                          {isEditing ? t.cancelBtn : t.editStep}
                        </button>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            className="ib"
                            disabled={busy || idx === 0}
                            aria-label={t.moveUp}
                            title={t.moveUp}
                            onClick={() => {
                              setEditingIdx(null);
                              onMoveStep(idx, -1);
                            }}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="ib"
                            disabled={busy || idx === steps.length - 1}
                            aria-label={t.moveDown}
                            title={t.moveDown}
                            onClick={() => {
                              setEditingIdx(null);
                              onMoveStep(idx, 1);
                            }}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="ib"
                            disabled={busy}
                            aria-label={t.removeStep}
                            title={t.removeStep}
                            onClick={() => {
                              setEditingIdx(null);
                              onRemoveStep(idx);
                            }}
                          >
                            ×
                          </button>
                        </div>
                      </div>

                      {isEditing && renderInlineEditor(step, idx, diag)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-auto pt-3 bd-t flex items-center justify-between gap-2">
            <HelpTip text={t.tips.importRecipe}>
              <button
                type="button"
                className="b ghost"
                disabled={busy}
                onClick={() => recipeInputRef.current?.click()}
              >
                {t.importRecipe}
              </button>
            </HelpTip>
            <span className="m mut text-[11px]">
              {steps.filter((s) => s.enabled).length} {t.stepsUnit}
            </span>
          </div>
        </div>
      ) : (
        <div className="p-3 flex-1 overflow-y-auto">
          <div className="code-surface">
            <pre className="cdp">{pandasScript}</pre>
          </div>
        </div>
      )}

      {resetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.resetConfirmTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetConfirmOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "var(--bg-backdrop)" }}
        >
          <div className="s-canvas bd w-full max-w-[420px] overflow-hidden">
            <div className="bd-b s-panel flex items-center justify-between gap-2 px-4 py-3">
              <strong className="text-[13px] font-semibold">{t.resetConfirmTitle}</strong>
            </div>
            <div className="px-4 py-4">
              <p className="m-0 text-[12.5px] leading-[1.55] mut">
                {t.resetConfirmBody.replace("{count}", String(steps.length))}
              </p>
            </div>
            <div className="bd-t s-panel flex items-center justify-end gap-2 px-4 py-3">
              <button
                type="button"
                className="b"
                onClick={() => setResetConfirmOpen(false)}
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                className="b p"
                onClick={() => {
                  setResetConfirmOpen(false);
                  setEditingIdx(null);
                  setEditError(null);
                  onReset();
                }}
              >
                {t.resetConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
