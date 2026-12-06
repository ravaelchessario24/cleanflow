import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import type { PipelineStep, SessionMeta } from "@/lib/types";
import {
  inspectLocalExcelSheets,
  parseUploadedFileLocal,
  serializeTableToXlsx,
  type CellValue,
  type LocalTable,
} from "../src/lib/local/csvAndDemo";
import {
  executePipeline,
  executePipelineWithDiagnostics,
  generatePandasScript,
} from "../src/lib/local/engine";
import {
  getLocalPipelineCacheStats,
  localFetchWorkspace,
  localLoadSample,
  localUpdatePipeline,
  resetLocalPipelineCacheStats,
} from "../src/lib/local/store";

interface GoldenValidCase {
  id: string;
  description: string;
  input: LocalTable;
  steps: PipelineStep[];
  expected: LocalTable;
  expected_numeric_columns?: string[];
}

interface GoldenInvalidCase {
  id: string;
  description: string;
  input: LocalTable;
  steps: PipelineStep[];
  error_contains: string;
}

interface GoldenSuite {
  valid_cases: GoldenValidCase[];
  invalid_cases: GoldenInvalidCase[];
}

function normalizeCellForCompare(val: CellValue): CellValue {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return null;
    return Number(val.toFixed(6));
  }
  return val;
}

function normalizeTable(table: LocalTable): LocalTable {
  return {
    columns: [...table.columns],
    rows: table.rows.map((r) => r.map(normalizeCellForCompare)),
  };
}

function assertTablesEqual(actual: LocalTable, expected: LocalTable, caseId: string): void {
  const normActual = normalizeTable(actual);
  const normExpected = normalizeTable(expected);
  assert.deepEqual(
    normActual.columns,
    normExpected.columns,
    `[${caseId}] Columns mismatch: got ${JSON.stringify(normActual.columns)}, expected ${JSON.stringify(normExpected.columns)}`
  );
  assert.deepEqual(
    normActual.rows,
    normExpected.rows,
    `[${caseId}] Rows mismatch:\n  got:      ${JSON.stringify(normActual.rows)}\n  expected: ${JSON.stringify(normExpected.rows)}`
  );
}

async function runExtraBrowserEngineChecks(): Promise<void> {
  // 1. Pipeline hash caching in local store
  resetLocalPipelineCacheStats();
  const sampleWs = await localLoadSample("ecommerce_sales", "en", 15);
  const sid = sampleWs.meta.session_id;
  await localUpdatePipeline(
    sid,
    [
      { op: "drop_duplicates", params: { subset: null, keep: "first" }, enabled: true },
      { op: "parse_currency", params: { column: "amount_idr" }, enabled: true },
    ],
    { page: 1, pageSize: 15, lang: "en" }
  );
  const afterUpdate = getLocalPipelineCacheStats();

  await localFetchWorkspace(sid, { page: 2, pageSize: 15, lang: "en" });
  await localFetchWorkspace(sid, { page: 1, pageSize: 25, lang: "en", search: "Jakarta" });
  await localFetchWorkspace(sid, { page: 1, pageSize: 15, lang: "id", sortBy: "amount_idr", sortDir: "desc" });

  const afterReads = getLocalPipelineCacheStats();
  assert.equal(
    afterReads.misses,
    afterUpdate.misses,
    "Pagination, page size, search, and sort must NOT re-execute pipeline/profiling"
  );
  assert.ok(
    afterReads.hits >= afterUpdate.hits + 3,
    `Expected at least 3 pipeline cache hits, got ${afterReads.hits - afterUpdate.hits}`
  );

  // 2. Invalid regex in localUpdatePipeline throws cleanly and does NOT corrupt saved session
  await assert.rejects(
    () =>
      localUpdatePipeline(
        sid,
        [{ op: "replace_text", params: { column: "city", find: "[broken", replace: "x", regex: true }, enabled: true }],
        { page: 1, pageSize: 15, lang: "en" }
      ),
    /regular expression/i,
    "Invalid regex must reject in browser store"
  );
  const stillHealthy = await localFetchWorkspace(sid, { page: 1, pageSize: 15, lang: "en" });
  assert.equal(stillHealthy.steps.length, 2, "Failed pipeline update must leave previous steps intact");

  // 3. Step diagnostics: missing column after rename + no-op warning
  const diagRes = executePipelineWithDiagnostics(
    { columns: ["city", "price"], rows: [["Jakarta", 100], ["Bandung", 200]] },
    [
      { op: "rename_column", params: { column: "city", new_name: "kota" }, enabled: true },
      { op: "change_case", params: { column: "city", case_type: "upper" }, enabled: true },
      { op: "trim_whitespace", params: { column: "kota" }, enabled: true },
    ]
  );
  assert.equal(diagRes.diagnostics[0].status, "ok");
  assert.equal(diagRes.diagnostics[1].status, "warning");
  assert.equal(diagRes.diagnostics[1].warning_code, "MISSING_COLUMN");
  assert.deepEqual(diagRes.diagnostics[1].available_columns, ["kota", "price"]);
  assert.equal(diagRes.diagnostics[2].status, "warning");
  assert.equal(diagRes.diagnostics[2].warning_code, "NO_EFFECT");

  // 4. Reject .xls files early in browser ingestion
  const fakeXls = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], "legacy.xls", {
    type: "application/vnd.ms-excel",
  });
  await assert.rejects(() => inspectLocalExcelSheets(fakeXls), /\.xls/i);
  await assert.rejects(
    () => parseUploadedFileLocal(fakeXls, { delimiter: "auto", sheetName: "", hasHeader: true }),
    /\.xls/i
  );

  // 5. Safe CVE-free XLSX serialize + parse round-trip
  const sampleTbl: LocalTable = {
    columns: ["sku", "qty", "active"],
    rows: [
      ["SKU-1", 42, true],
      ["SKU-2", null, false],
    ],
  };
  const xlsxBlob = await serializeTableToXlsx(sampleTbl);
  const xlsxFile = new File([await xlsxBlob.arrayBuffer()], "roundtrip.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const sheets = await inspectLocalExcelSheets(xlsxFile);
  assert.deepEqual(sheets, ["cleaned_data"]);
  const reparsed = await parseUploadedFileLocal(xlsxFile, {
    delimiter: "auto",
    sheetName: "cleaned_data",
    hasHeader: true,
  });
  assertTablesEqual(reparsed.table, sampleTbl, "xlsx_roundtrip");
}

async function main(): Promise<void> {
  const jsonOutputMode = process.argv.includes("--json");
  const repoRoot = path.resolve(__dirname, "..", "..", "..");
  const suitePath = path.join(repoRoot, "shared", "golden_cases.json");
  const suite: GoldenSuite = JSON.parse(fs.readFileSync(suitePath, "utf-8"));

  const validResults: Record<
    string,
    {
      ts_engine: LocalTable;
      ts_codegen_script: string;
    }
  > = {};
  const invalidResults: Record<string, { error: string }> = {};

  for (const tc of suite.valid_cases) {
    const out = executePipeline(tc.input, tc.steps);
    assertTablesEqual(out, tc.expected, tc.id);

    if (tc.expected_numeric_columns) {
      for (const colName of tc.expected_numeric_columns) {
        const idx = out.columns.indexOf(colName);
        assert.ok(idx >= 0, `[${tc.id}] Expected numeric column '${colName}' not found`);
        for (let r = 0; r < out.rows.length; r += 1) {
          const val = out.rows[r][idx];
          if (val !== null) {
            assert.equal(
              typeof val,
              "number",
              `[${tc.id}] Expected column '${colName}' row ${r} to remain number, got ${typeof val} (${String(val)})`
            );
          }
        }
      }
    }

    const meta: SessionMeta = {
      session_id: tc.id,
      filename: "__INPUT_CSV__",
      file_type: "csv",
      delimiter: ",",
      encoding: "utf-8",
      sheet_name: null,
      available_sheets: [],
      has_header: true,
    };
    const script = generatePandasScript(meta, tc.steps, "en");
    validResults[tc.id] = {
      ts_engine: normalizeTable(out),
      ts_codegen_script: script,
    };
  }

  for (const tc of suite.invalid_cases) {
    let caughtMsg: string | null = null;
    try {
      executePipeline(tc.input, tc.steps);
    } catch (err) {
      caughtMsg = err instanceof Error ? err.message : String(err);
    }
    assert.ok(caughtMsg !== null, `[${tc.id}] Expected TS engine to reject invalid case, but it succeeded`);
    assert.ok(
      caughtMsg.toLowerCase().includes(tc.error_contains.toLowerCase()),
      `[${tc.id}] Expected error containing '${tc.error_contains}', got '${caughtMsg}'`
    );
    invalidResults[tc.id] = { error: caughtMsg };
  }

  await runExtraBrowserEngineChecks();

  if (jsonOutputMode) {
    process.stdout.write(
      JSON.stringify({
        tz: process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone,
        valid_results: validResults,
        invalid_results: invalidResults,
      })
    );
  } else {
    console.log(
      `PASS: ${suite.valid_cases.length} valid golden cases + ${suite.invalid_cases.length} invalid cases + browser cache/diagnostics/XLSX checks passed (TZ=${process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone}).`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
