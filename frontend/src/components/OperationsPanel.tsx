"use client";

import React, { useEffect, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT, formatSuggestion } from "@/i18n/translations";
import type { ColumnProfile, Suggestion, SuggestionStepSpec } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";

interface OperationsPanelProps {
  columns: ColumnProfile[];
  suggestions: Suggestion[];
  busy: boolean;
  onAppendSteps: (steps: SuggestionStepSpec[]) => void;
  className?: string;
}

export function OperationsPanel({
  columns,
  suggestions,
  busy,
  onAppendSteps,
  className = "",
}: OperationsPanelProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];

  const [tab, setTab] = useState<"detected" | "manual">("detected");
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [openAcc, setOpenAcc] = useState<number>(0);

  const colNames = columns.map((c) => c.name);
  const firstCol = colNames[0] || "";
  const secondColDefault = colNames[1] || firstCol;
  const numericCols = columns
    .filter((c) => c.logical_type === "INT" || c.logical_type === "FLT")
    .map((c) => c.name);
  const textCols = columns
    .filter((c) => c.logical_type === "TEXT" || c.logical_type === "STR" || c.logical_type === "MIXED")
    .sort((a, b) => (a.logical_type === "TEXT" ? -1 : b.logical_type === "TEXT" ? 1 : 0))
    .map((c) => c.name);

  // Manual 01: Row Filter
  const [filterCol, setFilterCol] = useState<string>(firstCol);
  const [filterOp, setFilterOp] = useState<string>("contains");
  const [filterVal, setFilterVal] = useState<string>("");
  const [filterMode, setFilterMode] = useState<string>("keep");

  // Manual 02: Missing Values
  const [missCol, setMissCol] = useState<string>(firstCol);
  const [missMethod, setMissMethod] = useState<string>("median");
  const [missConst, setMissConst] = useState<string>("0");

  // Manual 03: Duplicates
  const [dupScope, setDupScope] = useState<string>("__all__");
  const [dupKeep, setDupKeep] = useState<string>("first");

  // Manual 04: Outliers
  const [outCol, setOutCol] = useState<string>(numericCols[0] || firstCol);
  const [outMethod, setOutMethod] = useState<string>("iqr");
  const [outAction, setOutAction] = useState<string>("winsorize");

  // Manual 05: Normalization + Excel TRIM / LEN
  const [normCol, setNormCol] = useState<string>(firstCol);
  const [normAction, setNormAction] = useState<string>("trim_whitespace");
  const [trimCollapse, setTrimCollapse] = useState<boolean>(true);
  const [lenOutCol, setLenOutCol] = useState<string>("");
  const [findTxt, setFindTxt] = useState<string>("");
  const [replTxt, setReplTxt] = useState<string>("");
  const [useRegex, setUseRegex] = useState<boolean>(false);

  // Manual 06: NLP Preprocessing
  const [nlpCol, setNlpCol] = useState<string>(textCols[0] || firstCol);
  const [nlpStage, setNlpStage] = useState<string>("nlp_case_folding");
  const [rmUrlHtml, setRmUrlHtml] = useState<boolean>(true);
  const [rmPunct, setRmPunct] = useState<boolean>(true);
  const [rmNums, setRmNums] = useState<boolean>(false);
  const [normWs, setNormWs] = useState<boolean>(true);
  const [stopLang, setStopLang] = useState<string>("en");
  const [minTokLen, setMinTokLen] = useState<number>(2);
  const [nlpOutputNew, setNlpOutputNew] = useState<boolean>(false);
  const [nlpOutputCol, setNlpOutputCol] = useState<string>("");

  // Manual 07: Schema + Excel Split / Merge Columns
  const [schemaAction, setSchemaAction] = useState<string>("snake_case_headers");
  const [schemaCol, setSchemaCol] = useState<string>(firstCol);
  const [newColName, setNewColName] = useState<string>("");
  const [castTarget, setCastTarget] = useState<string>("float");
  const [splitDelim, setSplitDelim] = useState<string>("-");
  const [splitMax, setSplitMax] = useState<number>(1);
  const [splitPrefix, setSplitPrefix] = useState<string>("");
  const [mergeSecondCol, setMergeSecondCol] = useState<string>(secondColDefault);
  const [mergeSep, setMergeSep] = useState<string>(" ");
  const [mergeOutCol, setMergeOutCol] = useState<string>("");

  useEffect(() => {
    if (colNames.length === 0) return;
    if (!colNames.includes(filterCol)) setFilterCol(colNames[0]);
    if (!colNames.includes(missCol) && missCol !== "__all__") setMissCol(colNames[0]);
    if (!colNames.includes(dupScope) && dupScope !== "__all__") setDupScope("__all__");
    if (!colNames.includes(outCol)) setOutCol(numericCols[0] || colNames[0]);
    if (!colNames.includes(normCol) && normCol !== "__all_str__") setNormCol(colNames[0]);
    if (!colNames.includes(nlpCol)) {
      const nextNlp = textCols[0] || colNames[0];
      setNlpCol(nextNlp);
      if (nlpOutputNew && !nlpOutputCol) {
        setNlpOutputCol(`${nextNlp}_clean`);
      }
    }
    if (!colNames.includes(schemaCol)) setSchemaCol(colNames[0]);
    if (!colNames.includes(mergeSecondCol)) setMergeSecondCol(colNames[1] || colNames[0]);
  }, [columns]);

  const visibleSuggestions = suggestions.filter((s) => !dismissedIds[s.id]);
  const toggleAcc = (idx: number) => setOpenAcc((prev) => (prev === idx ? -1 : idx));

  const needsFilterValue = filterOp !== "is_null" && filterOp !== "not_null";

  const submitRowFilter = () => {
    if (!filterCol) return;
    if (needsFilterValue && !filterVal.trim()) return;
    onAppendSteps([
      {
        op: "filter_rows",
        params: {
          column: filterCol,
          operator: filterOp,
          ...(needsFilterValue ? { value: filterVal.trim() } : {}),
          mode: filterMode,
        },
      },
    ]);
  };

  const submitMissing = () => {
    if (missMethod === "drop_rows") {
      onAppendSteps([{ op: "drop_missing_rows", params: { column: missCol } }]);
      return;
    }
    if (!missCol || missCol === "__all__") return;
    onAppendSteps([
      {
        op: "impute_missing",
        params: {
          column: missCol,
          method: missMethod,
          ...(missMethod === "constant" ? { value: missConst } : {}),
        },
      },
    ]);
  };

  const submitDuplicates = () => {
    onAppendSteps([
      {
        op: "drop_duplicates",
        params: {
          subset: dupScope === "__all__" ? null : [dupScope],
          keep: dupKeep,
        },
      },
    ]);
  };

  const submitOutliers = () => {
    if (!outCol) return;
    onAppendSteps([
      {
        op: "handle_outliers",
        params: { column: outCol, method: outMethod, action: outAction },
      },
    ]);
  };

  const submitNorm = () => {
    if (normAction === "trim_whitespace") {
      onAppendSteps([
        {
          op: "trim_whitespace",
          params: { column: normCol, collapse_internal: trimCollapse },
        },
      ]);
    } else if (normAction === "string_length") {
      if (!normCol || normCol === "__all_str__") return;
      const outCol = lenOutCol.trim() || `${normCol}_len`;
      onAppendSteps([
        {
          op: "string_length",
          params: { column: normCol, output_column: outCol },
        },
      ]);
    } else if (normAction === "lower" || normAction === "upper" || normAction === "title") {
      if (!normCol || normCol === "__all_str__") return;
      onAppendSteps([{ op: "change_case", params: { column: normCol, case_type: normAction } }]);
    } else if (normAction === "parse_currency") {
      if (!normCol || normCol === "__all_str__") return;
      onAppendSteps([{ op: "parse_currency", params: { column: normCol } }]);
    } else if (normAction === "standardize_date") {
      if (!normCol || normCol === "__all_str__") return;
      onAppendSteps([{ op: "standardize_date", params: { column: normCol } }]);
    } else if (normAction === "replace_text") {
      if (!normCol || normCol === "__all_str__" || !findTxt) return;
      onAppendSteps([
        {
          op: "replace_text",
          params: { column: normCol, find: findTxt, replace: replTxt, regex: useRegex },
        },
      ]);
    }
  };

  const submitNlp = () => {
    if (!nlpCol) return;
    const targetOut = nlpOutputNew && nlpOutputCol.trim() ? nlpOutputCol.trim() : "";
    const outParam = targetOut ? { output_column: targetOut } : {};

    if (nlpStage === "nlp_case_folding") {
      onAppendSteps([{ op: "nlp_case_folding", params: { column: nlpCol, ...outParam } }]);
    } else if (nlpStage === "nlp_cleansing") {
      onAppendSteps([
        {
          op: "nlp_cleansing",
          params: {
            column: nlpCol,
            remove_urls_html: rmUrlHtml,
            remove_punctuation: rmPunct,
            remove_numbers: rmNums,
            normalize_whitespace: normWs,
            ...outParam,
          },
        },
      ]);
    } else if (nlpStage === "nlp_stopwords") {
      onAppendSteps([
        { op: "nlp_stopwords", params: { column: nlpCol, language: stopLang, ...outParam } },
      ]);
    } else if (nlpStage === "nlp_tokenize") {
      onAppendSteps([
        { op: "nlp_tokenize", params: { column: nlpCol, min_token_len: minTokLen, ...outParam } },
      ]);
    }
  };

  const submitSchema = () => {
    if (schemaAction === "snake_case_headers") {
      onAppendSteps([{ op: "snake_case_headers", params: {} }]);
    } else if (schemaAction === "rename_column") {
      if (!schemaCol || !newColName.trim()) return;
      onAppendSteps([
        { op: "rename_column", params: { column: schemaCol, new_name: newColName.trim() } },
      ]);
      setNewColName("");
    } else if (schemaAction === "cast_type") {
      if (!schemaCol) return;
      onAppendSteps([{ op: "cast_type", params: { column: schemaCol, target_type: castTarget } }]);
    } else if (schemaAction === "split_column") {
      if (!schemaCol || !splitDelim) return;
      onAppendSteps([
        {
          op: "split_column",
          params: {
            column: schemaCol,
            delimiter: splitDelim,
            max_splits: splitMax,
            prefix: splitPrefix.trim() || schemaCol,
          },
        },
      ]);
    } else if (schemaAction === "merge_columns") {
      if (!schemaCol || !mergeSecondCol) return;
      onAppendSteps([
        {
          op: "merge_columns",
          params: {
            column: schemaCol,
            second_column: mergeSecondCol,
            separator: mergeSep,
            output_column: mergeOutCol.trim() || `${schemaCol}_${mergeSecondCol}`,
          },
        },
      ]);
    } else if (schemaAction === "drop_column") {
      if (!schemaCol) return;
      onAppendSteps([{ op: "drop_column", params: { column: schemaCol } }]);
    }
  };

  return (
    <aside
      className={`s-panel w-full xl:w-[300px] xl:shrink-0 xl:border-r border-[var(--bd)] flex flex-col overflow-hidden ${className}`}
    >
      <div className="bd-b flex items-center justify-between px-1.5 shrink-0">
        <div className="flex items-center min-w-0">
          <HelpTip text={t.tips.detectedTab}>
            <button
              type="button"
              className={tab === "detected" ? "tb on" : "tb"}
              onClick={() => setTab("detected")}
            >
              {t.tabDet}
              <span className="m mut ml-1.5 font-normal">({visibleSuggestions.length})</span>
            </button>
          </HelpTip>
          <HelpTip text={t.tips.manualTab}>
            <button
              type="button"
              className={tab === "manual" ? "tb on" : "tb"}
              onClick={() => setTab("manual")}
            >
              {t.tabMan}
            </button>
          </HelpTip>
        </div>
      </div>

      {tab === "detected" ? (
        <div className="flex-1 overflow-y-auto ops-list">
          {visibleSuggestions.length === 0 ? (
            <p className="mut text-[12px] leading-[1.55] py-3 m-0">{t.noFindings}</p>
          ) : (
            visibleSuggestions.map((s) => {
              const copy = formatSuggestion(s, lang);
              return (
                <div key={s.id} className="ops-card">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="rt">{copy.tag}</span>
                    <span className="m mut text-[11px] truncate">{copy.target}</span>
                  </div>
                  <p className="text-[12px] leading-[1.5] mt-1.5 mb-2.5">{copy.detail}</p>
                  <div className="flex items-center gap-2">
                    {s.informational ? (
                      <>
                        <span className="mut text-[11.5px]">{t.reviewOnly}</span>
                        <button
                          type="button"
                          className="b ghost ml-auto"
                          onClick={() => setDismissedIds((prev) => ({ ...prev, [s.id]: true }))}
                        >
                          {t.dismissBtn}
                        </button>
                      </>
                    ) : s.applied ? (
                      <span className="mut text-[11.5px]">{t.applied}</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="b p"
                          disabled={busy}
                          onClick={() => onAppendSteps(s.steps)}
                        >
                          {t.applyBtn}
                        </button>
                        <button
                          type="button"
                          className="b ghost"
                          disabled={busy}
                          onClick={() => setDismissedIds((prev) => ({ ...prev, [s.id]: true }))}
                        >
                          {t.dismissBtn}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto ops-list">
          {/* Row Filter */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 0 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(0)}
            >
              <span className="tree-box">{openAcc === 0 ? "-" : "+"}</span>
              <span>{t.mRowFilter}</span>
            </button>
            {openAcc === 0 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblCol}
                  <select
                    className="inp"
                    value={filterCol}
                    onChange={(e) => setFilterCol(e.target.value)}
                  >
                    {colNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="mut block text-[12px]">
                  {t.lblOperator}
                  <select
                    className="inp-s"
                    value={filterOp}
                    onChange={(e) => setFilterOp(e.target.value)}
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

                {needsFilterValue && (
                  <label className="mut block text-[12px]">
                    {t.lblValue}
                    <input
                      type="text"
                      className="inp"
                      value={filterVal}
                      onChange={(e) => setFilterVal(e.target.value)}
                      placeholder="Jakarta / 500"
                    />
                  </label>
                )}

                <label className="mut block text-[12px]">
                  {t.lblMode}
                  <select
                    className="inp-s"
                    value={filterMode}
                    onChange={(e) => setFilterMode(e.target.value)}
                  >
                    <option value="keep">{t.optKeepMatch}</option>
                    <option value="drop">{t.optDropMatch}</option>
                  </select>
                </label>

                <button
                  type="button"
                  className="b p"
                  disabled={busy || (needsFilterValue && !filterVal.trim())}
                  onClick={submitRowFilter}
                >
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* Missing Values */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 1 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(1)}
            >
              <span className="tree-box">{openAcc === 1 ? "-" : "+"}</span>
              <span>{t.mMissing}</span>
            </button>
            {openAcc === 1 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblMethod}
                  <select
                    className="inp-s"
                    value={missMethod}
                    onChange={(e) => setMissMethod(e.target.value)}
                  >
                    <option value="drop_rows">{t.optDropRows}</option>
                    <option value="median">{t.optImpMed}</option>
                    <option value="mean">{t.optImpMean}</option>
                    <option value="mode">{t.optImpMode}</option>
                    <option value="constant">{t.optImpConst}</option>
                    <option value="ffill">{t.optImpFfill}</option>
                    <option value="bfill">{t.optImpBfill}</option>
                  </select>
                </label>

                <label className="mut block text-[12px]">
                  {t.lblCol}
                  <select
                    className="inp"
                    value={missCol}
                    onChange={(e) => setMissCol(e.target.value)}
                  >
                    {missMethod === "drop_rows" && (
                      <option value="__all__">{t.lblAllCols}</option>
                    )}
                    {colNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                {missMethod === "constant" && (
                  <label className="mut block text-[12px]">
                    {t.lblConstantVal}
                    <input
                      type="text"
                      className="inp"
                      value={missConst}
                      onChange={(e) => setMissConst(e.target.value)}
                    />
                  </label>
                )}

                <button type="button" className="b p" disabled={busy} onClick={submitMissing}>
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* Duplicate Rows */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 2 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(2)}
            >
              <span className="tree-box">{openAcc === 2 ? "-" : "+"}</span>
              <span>{t.mDups}</span>
            </button>
            {openAcc === 2 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblScope}
                  <select
                    className="inp"
                    value={dupScope}
                    onChange={(e) => setDupScope(e.target.value)}
                  >
                    <option value="__all__">{t.lblAllCols}</option>
                    {colNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mut block text-[12px]">
                  {t.lblKeep}
                  <select
                    className="inp-s"
                    value={dupKeep}
                    onChange={(e) => setDupKeep(e.target.value)}
                  >
                    <option value="first">{t.optKeepFirst}</option>
                    <option value="last">{t.optKeepLast}</option>
                  </select>
                </label>
                <button type="button" className="b p" disabled={busy} onClick={submitDuplicates}>
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* Outliers */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 3 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(3)}
            >
              <span className="tree-box">{openAcc === 3 ? "-" : "+"}</span>
              <span>{t.mOutliers}</span>
            </button>
            {openAcc === 3 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblCol}
                  <select
                    className="inp"
                    value={outCol}
                    onChange={(e) => setOutCol(e.target.value)}
                  >
                    {(numericCols.length > 0 ? numericCols : colNames).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mut block text-[12px]">
                  {t.lblMethod}
                  <select
                    className="inp-s"
                    value={outMethod}
                    onChange={(e) => setOutMethod(e.target.value)}
                  >
                    <option value="iqr">{t.optIqr}</option>
                    <option value="zscore">{t.optZscore}</option>
                  </select>
                </label>
                <label className="mut block text-[12px]">
                  {t.lblAction}
                  <select
                    className="inp-s"
                    value={outAction}
                    onChange={(e) => setOutAction(e.target.value)}
                  >
                    <option value="winsorize">{t.optWinsorize}</option>
                    <option value="remove">{t.optFilterRows}</option>
                  </select>
                </label>
                <button type="button" className="b p" disabled={busy} onClick={submitOutliers}>
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* Text, Currency & Date (+ Excel TRIM & LEN) */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 4 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(4)}
            >
              <span className="tree-box">{openAcc === 4 ? "-" : "+"}</span>
              <span>{t.mNorm}</span>
            </button>
            {openAcc === 4 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblAction}
                  <select
                    className="inp-s"
                    value={normAction}
                    onChange={(e) => {
                      const next = e.target.value;
                      setNormAction(next);
                      if (next !== "trim_whitespace" && normCol === "__all_str__" && firstCol) {
                        setNormCol(firstCol);
                      }
                    }}
                  >
                    <option value="trim_whitespace">{t.optTrim}</option>
                    <option value="title">{t.optTitleCase}</option>
                    <option value="lower">{t.optLower}</option>
                    <option value="upper">{t.optUpper}</option>
                    <option value="parse_currency">{t.optParseCur}</option>
                    <option value="standardize_date">{t.optIsoDate}</option>
                    <option value="replace_text">{t.optReplaceText}</option>
                    <option value="string_length">{t.optStringLen}</option>
                  </select>
                </label>
                <label className="mut block text-[12px]">
                  {t.lblCol}
                  <select
                    className="inp"
                    value={normCol}
                    onChange={(e) => setNormCol(e.target.value)}
                  >
                    {normAction === "trim_whitespace" && (
                      <option value="__all_str__">{t.lblAllTextCols}</option>
                    )}
                    {colNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                {normAction === "trim_whitespace" && (
                  <label className="mut flex items-start gap-2 text-[12px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trimCollapse}
                      onChange={(e) => setTrimCollapse(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>{t.optTrimCollapse}</span>
                  </label>
                )}

                {normAction === "string_length" && (
                  <label className="mut block text-[12px]">
                    {t.lblOutputCol}
                    <input
                      type="text"
                      className="inp"
                      value={lenOutCol}
                      onChange={(e) => setLenOutCol(e.target.value)}
                      placeholder={`${normCol && normCol !== "__all_str__" ? normCol : "text"}_len`}
                    />
                  </label>
                )}

                {normAction === "replace_text" && (
                  <>
                    <label className="mut block text-[12px]">
                      {t.lblFind}
                      <input
                        type="text"
                        className="inp"
                        value={findTxt}
                        onChange={(e) => setFindTxt(e.target.value)}
                      />
                    </label>
                    <label className="mut block text-[12px]">
                      {t.lblReplace}
                      <input
                        type="text"
                        className="inp"
                        value={replTxt}
                        onChange={(e) => setReplTxt(e.target.value)}
                      />
                    </label>
                    <label className="mut flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useRegex}
                        onChange={(e) => setUseRegex(e.target.checked)}
                      />
                      <span>{t.lblRegex}</span>
                    </label>
                  </>
                )}

                <button type="button" className="b p" disabled={busy} onClick={submitNorm}>
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* NLP Preprocessing */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 5 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(5)}
            >
              <span className="tree-box">{openAcc === 5 ? "-" : "+"}</span>
              <span>{t.mNlp}</span>
            </button>
            {openAcc === 5 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblCol}
                  <select
                    className="inp"
                    value={nlpCol}
                    onChange={(e) => {
                      const prevDefault = `${nlpCol}_clean`;
                      const nextCol = e.target.value;
                      setNlpCol(nextCol);
                      if (nlpOutputNew && (!nlpOutputCol || nlpOutputCol === prevDefault)) {
                        setNlpOutputCol(`${nextCol}_clean`);
                      }
                    }}
                  >
                    {(textCols.length > 0 ? textCols : colNames).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="mut block text-[12px]">
                  {t.lblNlpStage}
                  <select
                    className="inp-s"
                    value={nlpStage}
                    onChange={(e) => setNlpStage(e.target.value)}
                  >
                    <option value="nlp_case_folding">{t.nlpCaseFold}</option>
                    <option value="nlp_cleansing">{t.nlpCleansing}</option>
                    <option value="nlp_stopwords">{t.nlpStopwords}</option>
                    <option value="nlp_tokenize">{t.nlpTokenize}</option>
                  </select>
                </label>

                {nlpStage === "nlp_cleansing" && (
                  <div className="space-y-1.5 pt-0.5">
                    <label className="mut flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rmUrlHtml}
                        onChange={(e) => setRmUrlHtml(e.target.checked)}
                      />
                      <span>{t.nlpRmUrlHtml}</span>
                    </label>
                    <label className="mut flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rmPunct}
                        onChange={(e) => setRmPunct(e.target.checked)}
                      />
                      <span>{t.nlpRmPunct}</span>
                    </label>
                    <label className="mut flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rmNums}
                        onChange={(e) => setRmNums(e.target.checked)}
                      />
                      <span>{t.nlpRmNums}</span>
                    </label>
                    <label className="mut flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={normWs}
                        onChange={(e) => setNormWs(e.target.checked)}
                      />
                      <span>{t.nlpNormWs}</span>
                    </label>
                  </div>
                )}

                {nlpStage === "nlp_stopwords" && (
                  <label className="mut block text-[12px]">
                    {t.lblStopLang}
                    <select
                      className="inp-s"
                      value={stopLang}
                      onChange={(e) => setStopLang(e.target.value)}
                    >
                      <option value="id">{t.langIdOpt}</option>
                      <option value="en">{t.langEnOpt}</option>
                      <option value="both">{t.langBothOpt}</option>
                    </select>
                  </label>
                )}

                {nlpStage === "nlp_tokenize" && (
                  <label className="mut block text-[12px]">
                    {t.lblMinTokenLen}
                    <select
                      className="inp"
                      value={minTokLen}
                      onChange={(e) => setMinTokLen(Number(e.target.value))}
                    >
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                      <option value={4}>4</option>
                    </select>
                  </label>
                )}

                <label className="mut flex items-center gap-2 text-[12px] cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={nlpOutputNew}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setNlpOutputNew(next);
                      if (next && !nlpOutputCol.trim() && nlpCol) {
                        setNlpOutputCol(`${nlpCol}_clean`);
                      }
                    }}
                  />
                  <span>{t.nlpOutputNewCol}</span>
                </label>

                {nlpOutputNew && (
                  <label className="mut block text-[12px]">
                    {t.lblOutputCol}
                    <input
                      type="text"
                      className="inp"
                      value={nlpOutputCol}
                      onChange={(e) => setNlpOutputCol(e.target.value)}
                      placeholder={`${nlpCol || "text"}_clean`}
                    />
                  </label>
                )}

                <button
                  type="button"
                  className="b p"
                  disabled={busy || (nlpOutputNew && !nlpOutputCol.trim())}
                  onClick={submitNlp}
                >
                  {t.addStep}
                </button>
              </div>
            )}
          </div>

          {/* Schema & Columns (+ Excel Split / Merge Columns) */}
          <div className="tree-group">
            <button
              type="button"
              className={openAcc === 6 ? "acc-btn open" : "acc-btn"}
              onClick={() => toggleAcc(6)}
            >
              <span className="tree-box">{openAcc === 6 ? "-" : "+"}</span>
              <span>{t.mSchema}</span>
            </button>
            {openAcc === 6 && (
              <div className="tree-body space-y-2.5">
                <label className="mut block text-[12px]">
                  {t.lblAction}
                  <select
                    className="inp-s"
                    value={schemaAction}
                    onChange={(e) => setSchemaAction(e.target.value)}
                  >
                    <option value="snake_case_headers">{t.optSnakeCase}</option>
                    <option value="rename_column">{t.optRenameCol}</option>
                    <option value="cast_type">{t.optCastType}</option>
                    <option value="split_column">{t.optSplitCol}</option>
                    <option value="merge_columns">{t.optMergeCols}</option>
                    <option value="drop_column">{t.optDropCol}</option>
                  </select>
                </label>

                {schemaAction !== "snake_case_headers" && (
                  <label className="mut block text-[12px]">
                    {t.lblCol}
                    <select
                      className="inp"
                      value={schemaCol}
                      onChange={(e) => setSchemaCol(e.target.value)}
                    >
                      {colNames.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {schemaAction === "rename_column" && (
                  <label className="mut block text-[12px]">
                    {t.lblNewName}
                    <input
                      type="text"
                      className="inp"
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                    />
                  </label>
                )}

                {schemaAction === "cast_type" && (
                  <label className="mut block text-[12px]">
                    {t.lblTargetType}
                    <select
                      className="inp"
                      value={castTarget}
                      onChange={(e) => setCastTarget(e.target.value)}
                    >
                      <option value="int">int64 / Int64</option>
                      <option value="float">float64</option>
                      <option value="str">string</option>
                      <option value="datetime">datetime</option>
                      <option value="bool">boolean</option>
                    </select>
                  </label>
                )}

                {schemaAction === "split_column" && (
                  <>
                    <label className="mut block text-[12px]">
                      {t.lblDelim}
                      <input
                        type="text"
                        className="inp"
                        value={splitDelim}
                        onChange={(e) => setSplitDelim(e.target.value)}
                        placeholder="- / , / spasi"
                      />
                    </label>
                    <label className="mut block text-[12px]">
                      {t.lblMaxSplits}
                      <select
                        className="inp"
                        value={splitMax}
                        onChange={(e) => setSplitMax(Number(e.target.value))}
                      >
                        <option value={1}>{t.optSplit2}</option>
                        <option value={2}>{t.optSplit3}</option>
                        <option value={3}>{t.optSplit4}</option>
                      </select>
                    </label>
                    <label className="mut block text-[12px]">
                      {t.lblPrefix}
                      <input
                        type="text"
                        className="inp"
                        value={splitPrefix}
                        onChange={(e) => setSplitPrefix(e.target.value)}
                        placeholder={schemaCol || "part"}
                      />
                    </label>
                  </>
                )}

                {schemaAction === "merge_columns" && (
                  <>
                    <label className="mut block text-[12px]">
                      {t.lblSecondCol}
                      <select
                        className="inp"
                        value={mergeSecondCol}
                        onChange={(e) => setMergeSecondCol(e.target.value)}
                      >
                        {colNames.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="mut block text-[12px]">
                      {t.lblSep}
                      <input
                        type="text"
                        className="inp"
                        value={mergeSep}
                        onChange={(e) => setMergeSep(e.target.value)}
                        placeholder=" "
                      />
                    </label>
                    <label className="mut block text-[12px]">
                      {t.lblOutputCol}
                      <input
                        type="text"
                        className="inp"
                        value={mergeOutCol}
                        onChange={(e) => setMergeOutCol(e.target.value)}
                        placeholder={`${schemaCol}_${mergeSecondCol}`}
                      />
                    </label>
                  </>
                )}

                <button
                  type="button"
                  className="b p"
                  disabled={busy || (schemaAction === "split_column" && !splitDelim)}
                  onClick={submitSchema}
                >
                  {t.addStep}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
