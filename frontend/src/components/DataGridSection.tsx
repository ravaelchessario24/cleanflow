"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePreferences } from "@/context/PreferencesContext";
import { DICT } from "@/i18n/translations";
import type { ColumnProfile, DatasetProfile, PaginatedGrid } from "@/lib/types";
import { HelpTip } from "@/components/HelpTip";

interface DataGridSectionProps {
  profile: DatasetProfile;
  grid: PaginatedGrid;
  pageSize: number;
  search: string;
  sortBy: string | null;
  sortDir: "asc" | "desc" | null;
  busy: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  onSearchChange: (nextSearch: string) => void;
  onSortChange: (colName: string) => void;
  className?: string;
}

const PAGE_SIZE_OPTIONS = [5, 10, 15, 25, 50, 100] as const;

function fmtNum(val: number | null): string {
  if (val === null || val === undefined) return "-";
  if (Number.isInteger(val)) return val.toLocaleString("en-US");
  return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function DataGridSection({
  profile,
  grid,
  pageSize,
  search,
  sortBy,
  sortDir,
  busy,
  onPageChange,
  onPageSizeChange,
  onSearchChange,
  onSortChange,
  className = "",
}: DataGridSectionProps) {
  const { lang } = usePreferences();
  const t = DICT[lang];

  const [highlightDirty, setHighlightDirty] = useState<boolean>(true);
  const [selectedColName, setSelectedColName] = useState<string>("");
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [searchDraft, setSearchDraft] = useState<string>(search);
  const [pageDraft, setPageDraft] = useState<string>(String(grid.page));
  const [scrollState, setScrollState] = useState<{ canLeft: boolean; canRight: boolean }>({
    canLeft: false,
    canRight: false,
  });
  const debounceRef = useRef<number | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSearchDraft(search);
  }, [search]);

  useEffect(() => {
    setPageDraft(String(grid.page));
  }, [grid.page]);

  useEffect(() => {
    setHoveredBarIdx(null);
  }, [selectedColName]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, []);

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el) return;
    const syncScroll = () => {
      const canLeft = el.scrollLeft > 2;
      const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setScrollState((prev) =>
        prev.canLeft === canLeft && prev.canRight === canRight ? prev : { canLeft, canRight }
      );
    };
    syncScroll();
    el.addEventListener("scroll", syncScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(syncScroll);
      ro.observe(el);
    }
    window.addEventListener("resize", syncScroll);
    return () => {
      el.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", syncScroll);
      if (ro) ro.disconnect();
    };
  }, [profile.columns.length, grid.rows.length]);

  const panGridHorizontal = (deltaPx: number) => {
    const el = gridScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: deltaPx, behavior: "smooth" });
  };

  useEffect(() => {
    if (profile.columns.length === 0) return;
    const stillExists = profile.columns.some((c) => c.name === selectedColName);
    if (!stillExists) {
      const preferred =
        profile.columns.find((c) => c.logical_type === "TEXT") ||
        profile.columns.find((c) => c.logical_type === "MIXED") ||
        profile.columns.find((c) => c.logical_type === "INT" || c.logical_type === "FLT") ||
        profile.columns[0];
      setSelectedColName(preferred.name);
    }
  }, [profile.columns, selectedColName]);

  const handleSearchInput = (nextVal: string) => {
    setSearchDraft(nextVal);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      onSearchChange(nextVal);
    }, 280);
  };

  const commitPageJump = () => {
    const parsed = parseInt(pageDraft, 10);
    if (Number.isNaN(parsed)) {
      setPageDraft(String(grid.page));
      return;
    }
    const clamped = Math.max(1, Math.min(grid.total_pages, parsed));
    setPageDraft(String(clamped));
    if (clamped !== grid.page) {
      onPageChange(clamped);
    }
  };

  const handleHeaderClick = (colName: string) => {
    if (selectedColName === colName) {
      onSortChange(colName);
    } else {
      setSelectedColName(colName);
    }
  };

  const activeCol: ColumnProfile | undefined =
    profile.columns.find((c) => c.name === selectedColName) || profile.columns[0];
  const isNumeric = activeCol?.logical_type === "INT" || activeCol?.logical_type === "FLT";
  const isTextCorpus = activeCol?.logical_type === "TEXT";
  const isFiltered = grid.filtered_rows !== grid.total_rows;

  const hasHorizontalOverflow = scrollState.canLeft || scrollState.canRight;

  return (
    <section className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden s-panel ${className}`}>
      {/* V1 Swiss Summary Strip + Live Search */}
      <div className="tbar flex flex-wrap items-center gap-x-6 gap-y-2 shrink-0">
        <span className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="mut">{t.rowsLbl}</span>
          <strong className="tbar-val">{profile.row_count.toLocaleString("en-US")}</strong>
        </span>
        <span className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span className="mut">{t.colsLbl}</span>
          <strong className="tbar-val">{profile.col_count}</strong>
        </span>
        <HelpTip text={t.tips.nulls} dotted>
          <span className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="mut">{t.nullsLbl}</span>
            <strong className="tbar-val">{profile.null_cells.toLocaleString("en-US")}</strong>
          </span>
        </HelpTip>
        <HelpTip text={t.tips.dups} dotted>
          <span className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="mut">{t.dupsLbl}</span>
            <strong className="tbar-val">{profile.duplicate_rows.toLocaleString("en-US")}</strong>
          </span>
        </HelpTip>

        <div className="flex items-center gap-1">
          <input
            type="text"
            className="inp-inline w-[170px] sm:w-[190px]"
            value={searchDraft}
            onChange={(e) => handleSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (debounceRef.current) window.clearTimeout(debounceRef.current);
                onSearchChange(searchDraft);
              }
            }}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
          />
          {searchDraft && (
            <button
              type="button"
              className="ib"
              aria-label="Clear search"
              onClick={() => {
                if (debounceRef.current) window.clearTimeout(debounceRef.current);
                setSearchDraft("");
                onSearchChange("");
              }}
            >
              ×
            </button>
          )}
        </div>

        <div className="ml-auto flex items-center gap-3">
          {hasHorizontalOverflow && (
            <div className="flex items-center gap-0.5" aria-label="Scroll columns horizontally">
              <button
                type="button"
                className="ib"
                disabled={!scrollState.canLeft}
                aria-label="Scroll columns left"
                title="Scroll columns left"
                onClick={() => panGridHorizontal(-280)}
              >
                ←
              </button>
              <button
                type="button"
                className="ib"
                disabled={!scrollState.canRight}
                aria-label="Scroll columns right"
                title="Scroll columns right"
                onClick={() => panGridHorizontal(280)}
              >
                →
              </button>
            </div>
          )}

          <HelpTip text={t.tips.highlight}>
            <label className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={highlightDirty}
                onChange={(e) => setHighlightDirty(e.target.checked)}
              />
              <span>{t.hlDirty}</span>
            </label>
          </HelpTip>
        </div>
      </div>

      {/* Scrollable Data Grid — hugs visible rows when few, scrolls cleanly when many */}
      <div
        ref={gridScrollRef}
        className={
          highlightDirty
            ? "s-bg hl flex-initial overflow-auto min-h-0 max-h-[62vh] xl:max-h-none"
            : "s-bg flex-initial overflow-auto min-h-0 max-h-[62vh] xl:max-h-none"
        }
      >
        <table className="grid-table">
          <thead>
            <tr>
              <th className="rn">#</th>
              {profile.columns.map((col) => {
                const isSelected = activeCol?.name === col.name;
                const isSorted = sortBy === col.name && sortDir !== null;
                const sortGlyph = isSorted ? (sortDir === "asc" ? "↑" : "↓") : "↕";
                return (
                  <th
                    key={col.name}
                    className={isSelected ? "col-clickable col-active" : "col-clickable"}
                    onClick={() => handleHeaderClick(col.name)}
                    title={t.inspectorHint}
                  >
                    <span>{col.name}</span>
                    <span className="tg">{col.logical_type}</span>
                    <button
                      type="button"
                      className={isSorted ? "sort-btn active" : "sort-btn"}
                      aria-label={`Sort ${col.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedColName(col.name);
                        onSortChange(col.name);
                      }}
                    >
                      {sortGlyph}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {grid.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={profile.columns.length + 1}
                  className="mut"
                  style={{ height: 64, textAlign: "center" }}
                >
                  {t.noMatchingRows}
                </td>
              </tr>
            ) : (
              grid.rows.map((row) => (
                <tr key={row.row_num}>
                  <td className="rn">{row.row_num}</td>
                  {row.cells.map((cell, idx) => {
                    const col = profile.columns[idx];
                    const alignRight =
                      col?.logical_type === "INT" ||
                      col?.logical_type === "FLT" ||
                      col?.mixed_subtype === "currency_numeric" ||
                      col?.mixed_subtype === "numeric_string";
                    const isLongCell =
                      col?.logical_type === "TEXT" || col?.logical_type === "URL";
                    const clsParts: string[] = [];
                    if (cell.is_null) clsParts.push("nl");
                    else if (cell.is_warn) clsParts.push("wn");
                    if (alignRight) clsParts.push("num");
                    if (isLongCell) clsParts.push("cell-text");

                    const displayVal = cell.is_null
                      ? "NULL"
                      : cell.has_ws
                        ? `"${String(cell.value)}"`
                        : typeof cell.value === "number"
                          ? cell.value.toLocaleString("en-US")
                          : String(cell.value ?? "");

                    return (
                      <td
                        key={idx}
                        className={clsParts.join(" ")}
                        title={isLongCell && !cell.is_null ? String(cell.value ?? "") : undefined}
                      >
                        {displayVal}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* V1 Swiss Pagination + Rows-Per-Page Bar */}
      <div className="bd-t s-panel flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-1.5 text-[12px] shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="m whitespace-nowrap">
            {t.rowsPrefix} {grid.start_row.toLocaleString("en-US")}-
            {grid.end_row.toLocaleString("en-US")} {t.pageOf}{" "}
            {grid.filtered_rows.toLocaleString("en-US")}
            {isFiltered && (
              <span className="mut">
                {" "}
                ({t.filteredFrom} {grid.total_rows.toLocaleString("en-US")})
              </span>
            )}
          </span>

          <label className="flex items-center gap-1.5 whitespace-nowrap">
            <span className="mut">{t.rowsPerPage}</span>
            <select
              className="inp-inline"
              value={pageSize}
              disabled={busy}
              aria-label={t.rowsPerPage}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <span className="mut whitespace-nowrap">{t.pageLbl}</span>
          <input
            type="text"
            inputMode="numeric"
            className="inp-inline pj m"
            value={pageDraft}
            disabled={busy}
            aria-label={t.pageLbl}
            onChange={(e) => setPageDraft(e.target.value.replace(/[^0-9]/g, ""))}
            onBlur={commitPageJump}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitPageJump();
              }
            }}
          />
          <span className="m mut whitespace-nowrap">
            / {grid.total_pages.toLocaleString("en-US")}
          </span>
          <button
            type="button"
            className="b"
            disabled={busy || grid.page <= 1}
            onClick={() => onPageChange(grid.page - 1)}
          >
            {t.prevBtn}
          </button>
          <button
            type="button"
            className="b"
            disabled={busy || grid.page >= grid.total_pages}
            onClick={() => onPageChange(grid.page + 1)}
          >
            {t.nextBtn}
          </button>
        </div>
      </div>

      {/* V1 Swiss Column Inspector Header */}
      <div className="lbh flex items-center justify-between gap-2 shrink-0">
        <span>{t.inspector}</span>
        <span className="mut hidden sm:inline font-normal normal-case tracking-normal text-[11px]">
          {t.inspectorHint}
        </span>
      </div>

      {/* V1 Swiss Editorial Column Inspector Body */}
      {activeCol && (
        <div className="s-panel bd-b flex flex-wrap gap-6 px-4 pb-3.5 text-[12px] shrink-0 xl:max-h-[180px] overflow-y-auto">
          <div className="flex-1 min-w-[240px]">
            <div className="flex items-baseline gap-2">
              <strong className="m text-[13px]">{activeCol.name}</strong>
              <span className="tg" style={{ marginLeft: 0 }}>
                {activeCol.logical_type}
              </span>
            </div>

            {isNumeric ? (
              <dl className="swiss-dl">
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stNullPct} dotted>
                      {t.stNullPct}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.null_pct.toFixed(2)}%</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stUnique} dotted>
                      {t.stUnique}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.unique_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stMean} dotted>
                      {t.stMean}
                    </HelpTip>
                  </dt>
                  <dd>{fmtNum(activeCol.mean)}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stMedian} dotted>
                      {t.stMedian}
                    </HelpTip>
                  </dt>
                  <dd>{fmtNum(activeCol.median)}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stSkew} dotted>
                      {t.stSkew}
                    </HelpTip>
                  </dt>
                  <dd>{fmtNum(activeCol.skewness)}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stIqrOut} dotted>
                      {t.stIqrOut}
                    </HelpTip>
                  </dt>
                  <dd>{fmtNum(activeCol.iqr_outliers)}</dd>
                </div>
              </dl>
            ) : isTextCorpus ? (
              <dl className="swiss-dl">
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stNullPct} dotted>
                      {t.stNullPct}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.null_pct.toFixed(2)}%</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stUnique} dotted>
                      {t.stUnique}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.unique_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stAvgLen} dotted>
                      {t.stAvgLen}
                    </HelpTip>
                  </dt>
                  <dd>{fmtNum(activeCol.avg_char_len)}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stUpperRows} dotted>
                      {t.stUpperRows}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.uppercase_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stPunctRows} dotted>
                      {t.stPunctRows}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.punctuation_count.toLocaleString("en-US")}</dd>
                </div>
              </dl>
            ) : (
              <dl className="swiss-dl">
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stNullPct} dotted>
                      {t.stNullPct}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.null_pct.toFixed(2)}%</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stUnique} dotted>
                      {t.stUnique}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.unique_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stCard} dotted>
                      {t.stCard}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.cardinality_label}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stWs} dotted>
                      {t.stWs}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.whitespace_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stMixedCase} dotted>
                      {t.stMixedCase}
                    </HelpTip>
                  </dt>
                  <dd>{activeCol.inconsistent_case_count.toLocaleString("en-US")}</dd>
                </div>
                <div className="swiss-stat">
                  <dt>
                    <HelpTip text={t.tips.stTopVals} dotted>
                      {t.stTopVals}
                    </HelpTip>
                  </dt>
                  <dd className="stat-compact">
                    {activeCol.top_values
                      .slice(0, 2)
                      .map((tv) => `${tv.value} (${tv.count})`)
                      .join(", ") || "-"}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="flex-1 min-w-[220px] flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <HelpTip text={isNumeric ? t.tips.histNum : t.tips.histCat} dotted className="shrink-0">
                <span className="m mut text-[10px] tracking-[0.09em] uppercase">
                  {isNumeric ? t.histNumTitle : t.histCatTitle}
                </span>
              </HelpTip>
              <span className="m text-[11px] flex items-baseline justify-end gap-1 min-w-0">
                {hoveredBarIdx !== null && activeCol.histogram[hoveredBarIdx] ? (
                  <>
                    <span className="truncate">{activeCol.histogram[hoveredBarIdx].label}</span>
                    <strong className="shrink-0">
                      : {activeCol.histogram[hoveredBarIdx].count.toLocaleString("en-US")}
                    </strong>
                  </>
                ) : (
                  <span className="mut text-[10px] truncate">{t.histHoverHint}</span>
                )}
              </span>
            </div>
            <div
              className="hist h-[88px] pt-1"
              onMouseLeave={() => setHoveredBarIdx(null)}
            >
              {activeCol.histogram.map((bar, idx) => (
                <div
                  key={idx}
                  className="bar"
                  onMouseEnter={() => setHoveredBarIdx(idx)}
                  title={`${bar.label}: ${bar.count.toLocaleString("en-US")}`}
                  style={{
                    height: bar.height_pct > 0 ? `${bar.height_pct}%` : "2px",
                    opacity:
                      hoveredBarIdx === null
                        ? bar.count > 0
                          ? 1
                          : 0.22
                        : hoveredBarIdx === idx
                          ? 1
                          : 0.4,
                  }}
                />
              ))}
            </div>
            {activeCol.histogram.length > 0 && (
              <div className="flex justify-between gap-2 mt-1 m mut text-[10px]">
                <span className="truncate max-w-[48%]">{activeCol.histogram[0].label}</span>
                {activeCol.histogram.length > 1 && (
                  <span className="truncate max-w-[48%] text-right">
                    {activeCol.histogram[activeCol.histogram.length - 1].label}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
