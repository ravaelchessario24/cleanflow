import type { Locale } from "@/context/PreferencesContext";
import type { PipelineStep, StepDiagnostic, Suggestion } from "@/lib/types";

export const DICT = {
  en: {
    noSession: "NO ACTIVE SESSION",
    guideBtn: "Guide",
    guideTitle: "How CleanFlow Works",
    guideSubtitle:
      "A quick overview of each workspace area. You can reopen this guide anytime from the top bar.",
    guideStartBtn: "Got it, start working",
    guideItems: [
      {
        title: "Upload Your File or Try the Demo",
        body: "Drop any CSV or Excel (.xlsx) workbook here, or open the built-in demo dataset to explore right away. Your original file is never overwritten, and every change can be edited, undone, or reset to raw data at any moment.",
      },
      {
        title: "Left Panel: Automatic Findings & Manual Tools",
        body: "Detected highlights common issues such as duplicate rows, inconsistent capitalization, mixed date formats, or unparsed currency strings so you can fix them in one click. Manual gives you full control to filter rows, fill blanks, split or merge columns, check text length, and prepare text for NLP.",
      },
      {
        title: "Center Panel: Data Table & Column Inspector",
        body: "Highlighted cells help you spot problems visually: soft red marks empty values, while soft amber marks hidden edge spaces or unusually extreme numbers. Adjust how many rows appear per page, search or sort directly, and click any column header to inspect its summary and distribution chart below.",
      },
      {
        title: "Right Panel: Cleaning Pipeline & Python Code",
        body: "Every action you take is recorded as an ordered step. You can edit parameters in place, temporarily switch a step off, move it up or down, delete it, or open Code .py to copy the exact Python (pandas) script that reproduces your work.",
      },
      {
        title: "Audit & Export Results",
        body: "Before downloading, open Audit to compare your dataset quality before and after cleaning. Export the finished data as CSV, Excel, or Parquet, along with the Python script or reusable JSON recipe.",
      },
    ],
    dropHint: "Drop a CSV or Excel (.xlsx) file here (up to 50 MB), or try the built-in demo.",
    browse: "Browse File",
    loadDemo: "Load Demo Dataset",
    loadingDemo: "Loading demo...",
    loadSelected: "Load File",
    clearFile: "Clear",
    selectedFile: "Selected file",
    inspectingSheets: "Reading workbook sheets...",
    uploading: "Loading dataset...",
    csvDelim: "CSV Delimiter",
    delimAuto: "Auto-detect (,)",
    delimComma: "Comma (,)",
    delimSemi: "Semicolon (;)",
    delimTab: "Tab",
    xlsxSheet: "Excel Sheet",
    sheetDefault: "First sheet (auto)",
    firstHdr: "First row contains column headers",
    recentTitle: "Recent Datasets",
    recentEmpty:
      "No datasets loaded in this browser yet. Upload a CSV or Excel (.xlsx) file above, or open the demo dataset to try CleanFlow.",
    colFile: "Dataset File",
    colDim: "Dimensions",
    colPipeline: "Pipeline",
    colQuality: "Quality",
    colAction: "Action",
    stepsUnit: "steps",
    rawState: "Raw",
    openBtn: "Open",
    deleteBtn: "Delete",
    rowsUnit: "rows",
    colsUnit: "cols",
    quality: "Quality",
    trimSafe: "Safe Trim",
    audit: "Audit",
    exportBtn: "Export",
    paneOps: "Operations",
    paneGrid: "Data Grid",
    panePipe: "Pipeline",
    tabDet: "Detected",
    tabMan: "Manual",
    noFindings: "Everything looks clean; no structural issues detected.",
    applied: "Applied",
    reviewOnly: "Needs manual review",
    applyBtn: "Apply",
    dismissBtn: "Dismiss",
    mRowFilter: "Row Filter",
    mMissing: "Missing Values",
    mDups: "Duplicate Rows",
    mOutliers: "Outliers",
    mNorm: "Text, Currency & Date",
    mNlp: "NLP Preprocessing",
    mSchema: "Schema & Columns",
    lblCol: "Column",
    lblSecondCol: "Second column",
    lblAllCols: "All columns",
    lblAllTextCols: "All text columns",
    lblMethod: "Method",
    lblScope: "Check scope",
    lblKeep: "Which row to keep",
    lblAction: "Operation",
    lblOperator: "Condition",
    lblValue: "Value",
    lblMode: "Action",
    optKeepMatch: "Keep matching rows",
    optDropMatch: "Remove matching rows",
    opEq: "Equals",
    opNeq: "Does not equal",
    opGt: "Greater than",
    opGte: "Greater than or equal",
    opLt: "Less than",
    opLte: "Less than or equal",
    opContains: "Contains text",
    opNotContains: "Does not contain text",
    opIsNull: "Is empty (NULL)",
    opNotNull: "Is not empty",
    lblConstantVal: "Replacement value",
    lblFind: "Find text",
    lblReplace: "Replace with",
    lblRegex: "Use regular expression",
    lblNewName: "New column name",
    lblTargetType: "Target data type",
    lblDelim: "Split delimiter",
    lblMaxSplits: "Number of parts",
    optSplit2: "2 parts (1 split)",
    optSplit3: "3 parts (2 splits)",
    optSplit4: "4 parts (3 splits)",
    optSplit5: "5 parts (4 splits)",
    optSplit6: "6 parts (5 splits)",
    lblPrefix: "New column prefix",
    lblSep: "Join separator",
    lblNlpStage: "Preprocessing step",
    lblStopLang: "Stopword language",
    lblMinTokenLen: "Minimum word length",
    nlpOutputNewCol: "Save result to a new column",
    lblOutputCol: "Output column name",
    nlpCaseFold: "Convert to lowercase (Case Folding)",
    nlpCleansing: "Clean noise & symbols (Text Cleansing)",
    nlpStopwords: "Remove common words (Stopwords)",
    nlpTokenize: "Filter short words (Token Length)",
    nlpRmUrlHtml: "Remove links (URL) and HTML tags",
    nlpRmPunct: "Remove punctuation and special symbols",
    nlpRmNums: "Remove numbers (0-9)",
    nlpNormWs: "Collapse extra spaces",
    langIdOpt: "Indonesian",
    langEnOpt: "English",
    langBothOpt: "Indonesian and English",
    addStep: "Add Step",
    optDropRows: "Remove rows with blanks",
    optImpMed: "Fill with median (middle value)",
    optImpMean: "Fill with mean (average)",
    optImpMode: "Fill with most frequent value",
    optImpConst: "Fill with custom value",
    optImpFfill: "Copy from previous row (ffill)",
    optImpBfill: "Copy from next row (bfill)",
    optKeepFirst: "Keep first occurrence",
    optKeepLast: "Keep last occurrence",
    optIqr: "IQR range (1.5x)",
    optZscore: "Z-Score (3.0 std dev)",
    optWinsorize: "Cap extreme values to safe bounds",
    optFilterRows: "Remove rows with extreme values",
    optTrim: "Trim extra spaces (Excel TRIM)",
    optTrimCollapse: "Also collapse multiple spaces between words",
    optLower: "Convert to lowercase",
    optUpper: "Convert to UPPERCASE",
    optTitleCase: "Convert to Title Case",
    optParseCur: "Convert currency or numeric text to numbers",
    optIsoDate: "Standardize dates to YYYY-MM-DD",
    optReplaceText: "Find and replace text",
    optStringLen: "Count character length (Excel LEN)",
    optSnakeCase: "Convert headers to snake_case",
    optRenameCol: "Rename column",
    optCastType: "Change column data type",
    optSplitCol: "Split column (Text to Columns)",
    optMergeCols: "Merge two columns (CONCAT)",
    optDropCol: "Delete column",
    rowsLbl: "Rows",
    colsLbl: "Columns",
    nullsLbl: "Empty",
    dupsLbl: "Duplicates",
    searchPlaceholder: "Search rows...",
    hlDirty: "Highlight issues",
    rowsPrefix: "Showing",
    pageOf: "of",
    filteredFrom: "filtered from",
    rowsPerPage: "Rows per page",
    pageLbl: "Page",
    prevBtn: "Prev",
    nextBtn: "Next",
    noMatchingRows: "No rows match your current search.",
    inspector: "Column Inspector",
    inspectorHint: "Click any column header to inspect, or click the arrows to sort",
    histNumTitle: "Value Distribution (10 Bins)",
    histCatTitle: "Top 10 Most Frequent Values",
    histHoverHint: "Hover a bar to inspect",
    stNullPct: "Missing",
    stUnique: "Unique",
    stMean: "Mean",
    stMedian: "Median",
    stStd: "Std Dev",
    stMin: "Min",
    stMax: "Max",
    stSkew: "Skewness",
    stIqrOut: "Outliers",
    stCard: "Distinct Ratio",
    stTopVals: "Most Frequent",
    stWs: "Extra Spaces",
    stMixedCase: "Case Mismatch",
    stAvgLen: "Avg Length",
    stUpperRows: "Has Uppercase",
    stPunctRows: "Has Punctuation",
    stUrlHtmlRows: "Has Links / HTML",
    tabSteps: "Steps",
    tabCode: "Code .py",
    resetRaw: "Reset",
    importRecipe: "Import Recipe (.json)",
    copyBtn: "Copy",
    copiedBtn: "Copied",
    noStepsMsg:
      "No cleaning steps applied yet. Pick a suggestion on the left or add a manual operation to begin.",
    moveUp: "Move step up",
    moveDown: "Move step down",
    removeStep: "Remove step",
    editStep: "Edit",
    saveStep: "Save",
    cancelBtn: "Cancel",
    noEditableParams: "This step has no configurable parameters.",
    resetConfirmTitle: "Reset Pipeline to Raw Data",
    resetConfirmBody:
      "This will remove all {count} pipeline steps and return the workspace to the original raw dataset. Your uploaded file stays safe.",
    resetConfirmBtn: "Confirm Reset",
    errXlsUnsupported:
      "Legacy .xls files are not supported. Please save the workbook as .xlsx or .csv first.",
    errUnsupportedFormat: "Unsupported file format. Please upload a .csv or .xlsx file.",
    errRecipeInvalidJson: "Failed to import recipe: the selected file is not valid JSON.",
    errRecipeInvalidFormat:
      "Invalid recipe format: expected a JSON array of steps or an object containing a 'steps' array.",
    errRecipeEmpty: "Recipe file contains no pipeline steps to import.",
    errRecipeInvalidStep: "Invalid step in recipe at position #{index}: {detail}",
    errMissingColSuffix: "(missing)",
    dismissError: "Dismiss error",
    auditTitle: "Quality Audit & Export",
    close: "Close",
    colMetric: "Metric",
    colRaw: "Original Data",
    colClean: "Cleaned Data",
    colDelta: "Change",
    mRows: "Row Count",
    mComp: "Completeness %",
    mUniq: "Uniqueness %",
    mTyped: "Properly Typed Columns",
    mScore: "Overall Quality Score",
    exportHeading: "Download Cleaned Data & Script",
    expCsv: "CSV (.csv)",
    expXlsx: "Excel (.xlsx)",
    expParquet: "Parquet (.parquet)",
    expPy: "Python Script (.py)",
    expJson: "Pipeline Recipe (.json)",
    errorPrefix: "Error",
    tips: {
      quality:
        "Overall health score from 0 to 100, combining how complete your cells are, how few duplicates exist, and whether columns have clean data types.",
      safeTrim:
        "Runs low-risk formatting cleanup in one click: removes exact duplicate rows and trims stray spaces without altering numeric values.",
      audit:
        "Compare your original dataset against the cleaned result side by side and download in CSV, Excel, Parquet, Python, or JSON.",
      guide: "Open a quick visual walkthrough explaining what each panel and metric does.",
      detectedTab:
        "CleanFlow scans every column automatically and lists practical cleaning suggestions you can apply in one click.",
      manualTab:
        "Build custom cleaning steps yourself: filter rows, handle blanks, split or merge columns, count character lengths, or clean text for NLP.",
      nulls: "Total empty cells (NULL) across the entire table that have no recorded value.",
      dups: "Number of rows whose entire content is identical to an earlier row.",
      highlight:
        "Colors problem cells right in the table: muted red marks empty cells, muted amber marks stray spaces or extreme outlier values.",
      stepsTab:
        "Every cleaning action is stored here in order. Edit parameters in place, toggle any step on or off, reorder it, or remove it while your original file stays untouched.",
      codeTab:
        "Auto-generated standalone Python (pandas) script that reproduces your exact pipeline step by step.",
      importRecipe:
        "Reuse a cleaning workflow you saved earlier as a JSON file on this dataset.",
      stNullPct: "Percentage of rows in this column that are currently empty.",
      stUnique: "Count of distinct non-empty values found in this column.",
      stCard:
        "Unique values compared to total filled rows. Very high ratios usually mean IDs or free text; low ratios mean categories.",
      stMean: "Arithmetic average of all numbers in this column. Sensitive to extreme values.",
      stMedian:
        "Exact middle value when sorted. Usually a safer replacement for blanks when the data has extreme spikes.",
      stSkew:
        "Measures how lopsided the numbers are. Close to 0 means balanced; above 1 or below -1 means skewed, so Median is safer than Mean.",
      stIqrOut:
        "Count of unusually high or low values that fall outside 1.5 times the normal middle range (IQR).",
      stWs: "Cells that contain hidden leading or trailing spaces, which can break filtering and lookups.",
      stMixedCase:
        "Same words written with different capitalization (like 'jakarta' and 'Jakarta') that get counted as separate values.",
      stTopVals: "The most frequently repeated values in this column.",
      stAvgLen: "Average number of characters per cell in this text column.",
      stUpperRows: "Rows containing uppercase letters, useful to check before case folding for NLP.",
      stPunctRows: "Rows containing punctuation or special symbols.",
      histNum:
        "Shows how numbers are spread across 10 equal ranges so you can quickly spot lopsided distributions or isolated outliers.",
      histCat:
        "Shows the 10 most common values in this column so you can spot dominant categories or inconsistent spellings.",
      parquetBackendOnly:
        "Parquet export uses Apache PyArrow and is available when running CleanFlow with the Python FastAPI backend (locally or self-hosted).",
      undo: "Undo the last pipeline change (Ctrl+Z).",
      redo: "Redo the previously undone change (Ctrl+Y).",
      themeToggle: "Switch between Light and Dark mode.",
      menu: "Open workspace menu for theme, language, audit, guide, and dataset switch.",
      sampleScrub: "Scrub across stages to inspect cell changes alongside matching Pandas 3.0 lines.",
      cellFormula: "Shows the selected cell address and full unclipped value.",
      sheetProfile: "View inferred types, missing percentages, unique counts, and anomaly counts for every column.",
      sheetModeSelect:
        "Choose All sheets (Separate tabs) to clean each sheet independently, All sheets (Combine 1 table) to stack them with _sheet_name, or pick a single sheet.",
      sheetTab:
        "Switch active workbook sheet. Each sheet keeps its own data grid, column profile, and cleaning steps.",
    },
    heroTitle: "Tabular data cleaning and reproducible Pandas code.",
    heroSubtitle:
      "Profile columns, build non-destructive cleaning pipelines, and export verifiable Python scripts.",
    dropHeading: "Upload a .csv or .xlsx file",
    dropSubHint: "Up to 50 MB. Legacy .xls is not supported.",
    savedSessionsTitle: "Your saved sessions",
    sampleWalkthroughTitle: "Interactive walkthrough",
    sampleBadge: "Sample data",
    stageLabel: "Stage",
    undoBtn: "Undo",
    redoBtn: "Redo",
    menuLabel: "Menu",
    themeLabel: "Theme",
    lightModeLabel: "Light",
    darkModeLabel: "Dark",
    languageLabel: "Language",
    switchDatasetBtn: "Switch dataset",
    sheetDataTab: "Data",
    sheetProfileTab: "Column summary",
    sheetAllTabs: "All sheets - Separate tabs ({count} sheets)",
    sheetAllConcat: "All sheets - Combine into 1 table (+ _sheet_name)",
    sheetModeHintTabs:
      "Each sheet opens as a bottom workbook tab with its own pipeline and exports as a multi-sheet .xlsx.",
    sheetModeHintConcat:
      "All non-empty sheets are stacked into one table with a _sheet_name source column for unified cleaning.",
    sheetModeHintSingle: "Loads only the selected sheet into the workspace.",
    sheetAllMergedLabel: "All sheets merged",
    sheetTabsShort: "all tabs",
    sheetsCountUnit: "sheets",
    sheetIndividualGroup: "Single sheet",
    exportMultiSheetNote:
      "Multi-sheet workbook: Excel (.xlsx) and Python (.py) include all {count} sheets with each sheet's pipeline. CSV and Parquet export the active sheet ({sheet}).",
    exportConcatNote:
      "Combined mode: exports one merged table containing all {count} sheets with the _sheet_name source column.",
    colProfileName: "Column",
    colProfileType: "Type",
    colProfileMissing: "Missing %",
    colProfileUnique: "Unique",
    colProfileIssues: "Spaces / Case",
    colProfileOutliers: "Outliers",
    cellSelectHint: "Click any cell to inspect its full value",
    loadingDatasetPrefix: "Loading",
    loadingWorkspaceHint: "Preparing data profile and workspace...",
  },
  id: {
    noSession: "BELUM ADA DATASET AKTIF",
    guideBtn: "Panduan",
    guideTitle: "Cara Kerja CleanFlow",
    guideSubtitle:
      "Ringkasan singkat fungsi tiap bagian di layar. Kamu bisa membuka panduan ini kapan saja lewat tombol Panduan di pojok kanan atas.",
    guideStartBtn: "Paham, mulai gunakan",
    guideItems: [
      {
        title: "Unggah File atau Coba Dataset Demo",
        body: "Seret file CSV atau Excel (.xlsx) kamu ke area unggah, atau klik Muat Dataset Demo jika ingin langsung mencoba. File mentah tidak pernah diubah permanen, jadi kamu bebas mengedit, bereksperimen, dan kembali ke data awal kapan saja.",
      },
      {
        title: "Panel Kiri: Temuan Otomatis & Operasi Manual",
        body: "Tab Terdeteksi menampilkan masalah data yang ditemukan secara otomatis, seperti baris duplikat, huruf besar-kecil yang campur, format tanggal tidak seragam, atau angka mata uang yang masih berupa teks, agar bisa dirapikan dalam satu klik. Tab Manual memberi kendali penuh untuk memfilter baris, mengisi sel kosong, memecah atau menggabung kolom, menghitung panjang teks, hingga membersihkan teks NLP.",
      },
      {
        title: "Panel Tengah: Tabel Data & Inspektor Kolom",
        body: "Sorotan warna di tabel membantu kamu melihat anomali sekilas: merah lembut menandakan sel kosong, sedangkan kuning lembut menandakan spasi berlebih atau angka ekstrem. Kamu bisa mengatur jumlah baris per halaman, mencari atau mengurutkan data, dan klik judul kolom mana saja untuk melihat ringkasan statistik serta grafik distribusinya di bawah tabel.",
      },
      {
        title: "Panel Kanan: Alur Pipeline & Kode Python",
        body: "Setiap pembersihan yang kamu lakukan tercatat berurutan di tab Langkah. Kamu bisa mengedit parameter langkah di tempat, menonaktifkan sementara, menggeser urutan, atau menghapus langkah tertentu, lalu buka tab Kode .py untuk menyalin skrip Python (pandas) yang menghasilkan pembersihan persis sama.",
      },
      {
        title: "Audit Kualitas & Ekspor Hasil",
        body: "Sebelum mengunduh, klik Audit untuk melihat perbandingan kualitas data sebelum dan sesudah dibersihkan. Setelah cocok, ekspor hasilnya ke CSV, Excel, Parquet, skrip Python, atau resep JSON agar bisa dipakai ulang.",
      },
    ],
    dropHint: "Letakkan file CSV atau Excel (.xlsx) di sini (maks. 50 MB), atau coba dataset demo bawaan.",
    browse: "Pilih File",
    loadDemo: "Muat Dataset Demo",
    loadingDemo: "Memuat demo...",
    loadSelected: "Muat File",
    clearFile: "Batal",
    selectedFile: "File terpilih",
    inspectingSheets: "Membaca daftar sheet Excel...",
    uploading: "Memuat dataset...",
    csvDelim: "Pemisah CSV",
    delimAuto: "Deteksi otomatis (,)",
    delimComma: "Koma (,)",
    delimSemi: "Titik Koma (;)",
    delimTab: "Tab",
    xlsxSheet: "Sheet Excel",
    sheetDefault: "Sheet pertama (otomatis)",
    firstHdr: "Baris pertama berisi judul kolom",
    recentTitle: "Riwayat Dataset Sebelumnya",
    recentEmpty:
      "Belum ada dataset yang dimuat di browser ini. Unggah file CSV atau Excel (.xlsx) di atas, atau klik Muat Dataset Demo untuk mencoba.",
    colFile: "Nama File",
    colDim: "Ukuran Data",
    colPipeline: "Langkah",
    colQuality: "Kualitas",
    colAction: "Aksi",
    stepsUnit: "langkah",
    rawState: "Mentah",
    openBtn: "Buka",
    deleteBtn: "Hapus",
    rowsUnit: "baris",
    colsUnit: "kolom",
    quality: "Kualitas",
    trimSafe: "Trim Aman",
    audit: "Audit",
    exportBtn: "Ekspor",
    paneOps: "Operasi",
    paneGrid: "Tabel Data",
    panePipe: "Pipeline",
    tabDet: "Terdeteksi",
    tabMan: "Manual",
    noFindings: "Data sudah rapi; tidak ada masalah struktural yang terdeteksi.",
    applied: "Sudah diterapkan",
    reviewOnly: "Perlu dicek manual",
    applyBtn: "Terapkan",
    dismissBtn: "Abaikan",
    mRowFilter: "Filter Baris",
    mMissing: "Nilai Kosong",
    mDups: "Baris Duplikat",
    mOutliers: "Nilai Ekstrem (Outlier)",
    mNorm: "Teks, Mata Uang & Tanggal",
    mNlp: "Prapemrosesan NLP",
    mSchema: "Skema & Kolom",
    lblCol: "Kolom",
    lblSecondCol: "Kolom kedua",
    lblAllCols: "Semua kolom",
    lblAllTextCols: "Semua kolom teks",
    lblMethod: "Cara penanganan",
    lblScope: "Cakupan pengecekan",
    lblKeep: "Baris yang dipertahankan",
    lblAction: "Operasi",
    lblOperator: "Kondisi",
    lblValue: "Nilai",
    lblMode: "Tindakan",
    optKeepMatch: "Pertahankan baris yang cocok",
    optDropMatch: "Hapus baris yang cocok",
    opEq: "Sama dengan",
    opNeq: "Tidak sama dengan",
    opGt: "Lebih besar dari",
    opGte: "Lebih besar atau sama dengan",
    opLt: "Lebih kecil dari",
    opLte: "Lebih kecil atau sama dengan",
    opContains: "Mengandung teks",
    opNotContains: "Tidak mengandung teks",
    opIsNull: "Kosong (NULL)",
    opNotNull: "Tidak kosong",
    lblConstantVal: "Nilai pengisi",
    lblFind: "Teks yang dicari",
    lblReplace: "Ganti menjadi",
    lblRegex: "Gunakan pola regex",
    lblNewName: "Nama kolom baru",
    lblTargetType: "Tipe data tujuan",
    lblDelim: "Karakter pemisah",
    lblMaxSplits: "Jumlah bagian",
    optSplit2: "2 bagian (1 pemecahan)",
    optSplit3: "3 bagian (2 pemecahan)",
    optSplit4: "4 bagian (3 pemecahan)",
    optSplit5: "5 bagian (4 pemecahan)",
    optSplit6: "6 bagian (5 pemecahan)",
    lblPrefix: "Awalan nama kolom baru",
    lblSep: "Pemisah penggabungan",
    lblNlpStage: "Tahap pembersihan teks",
    lblStopLang: "Bahasa stopword",
    lblMinTokenLen: "Panjang kata minimum",
    nlpOutputNewCol: "Simpan hasil ke kolom baru",
    lblOutputCol: "Nama kolom hasil",
    nlpCaseFold: "Ubah ke huruf kecil (Case Folding)",
    nlpCleansing: "Bersihkan simbol & noise (Text Cleansing)",
    nlpStopwords: "Hapus kata umum (Stopwords)",
    nlpTokenize: "Saring kata terlalu pendek (Token)",
    nlpRmUrlHtml: "Hapus tautan (URL) dan tag HTML",
    nlpRmPunct: "Hapus tanda baca dan simbol",
    nlpRmNums: "Hapus angka (0-9)",
    nlpNormWs: "Rapikan spasi berlebih",
    langIdOpt: "Bahasa Indonesia",
    langEnOpt: "Bahasa Inggris",
    langBothOpt: "Indonesia dan Inggris",
    addStep: "Tambah Langkah",
    optDropRows: "Hapus baris yang kosong",
    optImpMed: "Isi dengan nilai tengah (Median)",
    optImpMean: "Isi dengan rata-rata (Mean)",
    optImpMode: "Isi dengan nilai tersering (Modus)",
    optImpConst: "Isi dengan nilai sendiri",
    optImpFfill: "Salin dari baris sebelumnya (ffill)",
    optImpBfill: "Salin dari baris berikutnya (bfill)",
    optKeepFirst: "Pertahankan kemunculan pertama",
    optKeepLast: "Pertahankan kemunculan terakhir",
    optIqr: "Rentang IQR (1,5x)",
    optZscore: "Z-Score (3,0 simpangan baku)",
    optWinsorize: "Batasi angka ekstrem ke ambang wajar",
    optFilterRows: "Hapus baris yang nilainya ekstrem",
    optTrim: "Rapikan spasi berlebih (TRIM Excel)",
    optTrimCollapse: "Sekaligus rapikan spasi ganda di tengah kata",
    optLower: "Ubah ke huruf kecil semua",
    optUpper: "Ubah ke HURUF KAPITAL semua",
    optTitleCase: "Ubah ke Title Case (Kapital di Awal Kata)",
    optParseCur: "Ubah teks mata uang atau angka ke numerik",
    optIsoDate: "Seragamkan tanggal ke YYYY-MM-DD",
    optReplaceText: "Cari dan ganti teks",
    optStringLen: "Hitung panjang karakter (LEN Excel)",
    optSnakeCase: "Rapikan judul kolom ke snake_case",
    optRenameCol: "Ganti nama kolom",
    optCastType: "Ubah tipe data kolom",
    optSplitCol: "Pecah kolom (Text to Columns)",
    optMergeCols: "Gabung dua kolom (CONCAT)",
    optDropCol: "Hapus kolom",
    rowsLbl: "Baris",
    colsLbl: "Kolom",
    nullsLbl: "Kosong",
    dupsLbl: "Duplikat",
    searchPlaceholder: "Cari baris...",
    hlDirty: "Tandai anomali",
    rowsPrefix: "Menampilkan",
    pageOf: "dari",
    filteredFrom: "disaring dari",
    rowsPerPage: "Baris per halaman",
    pageLbl: "Hal",
    prevBtn: "Sblm",
    nextBtn: "Brkt",
    noMatchingRows: "Tidak ada baris yang cocok dengan pencarian kamu.",
    inspector: "Inspektor Kolom",
    inspectorHint: "Klik nama kolom di tabel untuk melihat ringkasan, atau panah untuk mengurutkan",
    histNumTitle: "Distribusi Nilai (10 Rentang)",
    histCatTitle: "10 Nilai Paling Sering Muncul",
    histHoverHint: "Arahkan kursor ke batang",
    stNullPct: "Persentase Kosong",
    stUnique: "Nilai Unik",
    stMean: "Rata-rata",
    stMedian: "Nilai Tengah",
    stStd: "Simpangan Baku",
    stMin: "Minimum",
    stMax: "Maksimum",
    stSkew: "Kemiringan Data",
    stIqrOut: "Nilai Ekstrem",
    stCard: "Rasio Unik",
    stTopVals: "Paling Sering Muncul",
    stWs: "Spasi Berlebih",
    stMixedCase: "Beda Kapitalisasi",
    stAvgLen: "Rata-rata Panjang",
    stUpperRows: "Mengandung Kapital",
    stPunctRows: "Mengandung Tanda Baca",
    stUrlHtmlRows: "Mengandung Tautan / HTML",
    tabSteps: "Langkah",
    tabCode: "Kode .py",
    resetRaw: "Reset",
    importRecipe: "Impor Resep (.json)",
    copyBtn: "Salin",
    copiedBtn: "Tersalin",
    noStepsMsg:
      "Belum ada langkah pembersihan. Pilih saran di panel kiri atau tambahkan operasi manual untuk mulai merapikan data.",
    moveUp: "Geser ke atas",
    moveDown: "Geser ke bawah",
    removeStep: "Hapus langkah",
    editStep: "Edit",
    saveStep: "Simpan",
    cancelBtn: "Batal",
    noEditableParams: "Langkah ini tidak memiliki parameter yang dapat diubah.",
    resetConfirmTitle: "Reset Pipeline ke Data Mentah",
    resetConfirmBody:
      "Tindakan ini akan menghapus seluruh {count} langkah pipeline dan mengembalikan tampilan ke data mentah awal. File asli kamu tetap aman.",
    resetConfirmBtn: "Konfirmasi Reset",
    errXlsUnsupported:
      "Format .xls lama tidak didukung. Simpan file sebagai .xlsx atau .csv terlebih dahulu.",
    errUnsupportedFormat: "Format file tidak didukung. Unggah file .csv atau .xlsx.",
    errRecipeInvalidJson: "Gagal mengimpor resep: file yang dipilih bukan JSON yang valid.",
    errRecipeInvalidFormat:
      "Format resep tidak valid: file harus berupa daftar langkah atau objek yang memiliki field 'steps'.",
    errRecipeEmpty: "File resep tidak berisi langkah pipeline untuk diimpor.",
    errRecipeInvalidStep: "Langkah resep tidak valid pada urutan #{index}: {detail}",
    errMissingColSuffix: "(tidak ada)",
    dismissError: "Tutup pesan kesalahan",
    auditTitle: "Audit Kualitas & Ekspor",
    close: "Tutup",
    colMetric: "Metrik",
    colRaw: "Data Awal",
    colClean: "Data Bersih",
    colDelta: "Perubahan",
    mRows: "Jumlah Baris",
    mComp: "Kelengkapan %",
    mUniq: "Keunikan %",
    mTyped: "Kolom Bertipe Valid",
    mScore: "Skor Kualitas Keseluruhan",
    exportHeading: "Unduh Data Bersih & Skrip",
    expCsv: "CSV (.csv)",
    expXlsx: "Excel (.xlsx)",
    expParquet: "Parquet (.parquet)",
    expPy: "Skrip Python (.py)",
    expJson: "Resep Pipeline (.json)",
    errorPrefix: "Kesalahan",
    tips: {
      quality:
        "Skor kesehatan dataset dari 0 sampai 100. Dihitung dari kelengkapan sel, bebas duplikat, dan kesesuaian tipe data tiap kolom.",
      safeTrim:
        "Membersihkan masalah format ringan dalam satu klik: menghapus baris duplikat persis dan merapikan spasi berlebih tanpa mengubah angka.",
      audit:
        "Lihat perbandingan kualitas data sebelum dan sesudah dibersihkan, lalu unduh hasilnya dalam format CSV, Excel, Parquet, Python, atau JSON.",
      guide: "Buka panduan singkat yang menjelaskan fungsi tiap panel dan istilah di CleanFlow.",
      detectedTab:
        "CleanFlow memindai setiap kolom secara otomatis lalu menyarankan perbaikan yang bisa langsung diterapkan dalam satu klik.",
      manualTab:
        "Atur sendiri langkah pembersihan yang kamu butuhkan: filter baris, isi sel kosong, pecah atau gabung kolom, hitung panjang teks, sampai pembersihan teks NLP.",
      nulls: "Jumlah seluruh sel kosong (NULL) di tabel yang belum memiliki nilai.",
      dups: "Jumlah baris yang seluruh isinya persis sama dengan baris sebelumnya.",
      highlight:
        "Menandai sel bermasalah langsung di tabel: merah lembut artinya kosong, kuning lembut artinya ada spasi tersembunyi atau angka terlalu ekstrem.",
      stepsTab:
        "Daftar berurutan semua langkah yang sudah diterapkan. Kamu bisa mengedit parameter, mematikan sementara, menggeser urutan, atau menghapus langkah tanpa merusak data asli.",
      codeTab:
        "Kode Python (pandas) yang dibuat otomatis sesuai langkah di pipeline agar kamu bisa menjalankan ulang pembersihan ini di luar CleanFlow.",
      importRecipe:
        "Muat ulang resep pembersihan (.json) yang pernah kamu ekspor sebelumnya ke dataset ini.",
      stNullPct: "Persentase baris yang nilainya masih kosong pada kolom ini.",
      stUnique: "Jumlah variasi nilai berbeda (tidak termasuk yang kosong) pada kolom ini.",
      stCard:
        "Perbandingan nilai unik terhadap total baris terisi. Rasio tinggi biasanya menandakan ID atau teks bebas; rasio rendah menandakan kategori.",
      stMean:
        "Nilai rata-rata dari seluruh angka di kolom ini. Mudah tertarik naik atau turun jika ada angka ekstrem.",
      stMedian:
        "Nilai tengah saat seluruh angka diurutkan. Lebih aman dipakai untuk mengisi data kosong jika ada angka yang sangat jauh berbeda.",
      stSkew:
        "Mengukur seberapa condong sebaran angkanya. Dekat 0 berarti seimbang; di atas 1 atau di bawah -1 artinya miring, sehingga Nilai Tengah lebih aman daripada Rata-rata.",
      stIqrOut:
        "Jumlah angka yang terlalu tinggi atau terlalu rendah jauh di luar rentang normal kolom ini.",
      stWs: "Jumlah sel yang punya spasi tersembunyi di depan atau belakang teks, yang sering bikin filter atau pencarian meleset.",
      stMixedCase:
        "Kata yang sebenarnya sama tetapi beda huruf besar-kecilnya (seperti 'jakarta' dan 'Jakarta') sehingga terhitung sebagai kategori berbeda.",
      stTopVals: "Nilai yang paling sering muncul berulang di kolom ini.",
      stAvgLen: "Rata-rata jumlah karakter per baris pada kolom teks ini.",
      stUpperRows:
        "Jumlah baris yang mengandung huruf kapital, berguna dicek sebelum menyeragamkan ke huruf kecil untuk NLP.",
      stPunctRows: "Jumlah baris yang mengandung tanda baca atau simbol.",
      histNum:
        "Memperlihatkan sebaran angka ke dalam 10 rentang agar kamu langsung bisa melihat apakah datanya seimbang, miring, atau punya lonjakan ekstrem.",
      histCat:
        "Memperlihatkan 10 nilai paling sering muncul agar kamu mudah melihat kategori dominan atau penulisan yang terpecah karena beda huruf.",
      parquetBackendOnly:
        "Ekspor Parquet menggunakan Apache PyArrow dan tersedia saat CleanFlow dijalankan bersama backend Python FastAPI (lokal atau self-host).",
      undo: "Batalkan perubahan terakhir pada pipeline (Ctrl+Z).",
      redo: "Ulangi perubahan pipeline yang baru dibatalkan (Ctrl+Y).",
      themeToggle: "Ganti antara mode Terang (Light) dan Gelap (Dark).",
      menu: "Buka menu workspace untuk tema, bahasa, audit, panduan, dan ganti dataset.",
      sampleScrub: "Geser tahap untuk melihat perubahan sel beserta baris kode Pandas 3.0 yang sesuai.",
      cellFormula: "Menampilkan alamat sel terpilih dan isi lengkapnya tanpa terpotong.",
      sheetProfile: "Lihat tipe data, persentase kosong, nilai unik, dan anomali untuk seluruh kolom sekaligus.",
      sheetModeSelect:
        "Pilih Semua sheet (Tab terpisah) untuk membersihkan tiap sheet sendiri, Semua sheet (Gabung 1 tabel) untuk menyatukannya dengan _sheet_name, atau pilih satu sheet.",
      sheetTab:
        "Pindah ke sheet ini. Setiap sheet memiliki tabel data, profil kolom, dan langkah pipeline masing-masing.",
    },
    heroTitle: "Pembersihan data tabular dan generator kode Pandas.",
    heroSubtitle:
      "Profilkan kolom, susun langkah pembersihan non-destruktif, dan ekspor skrip Python yang dapat direproduksi.",
    dropHeading: "Unggah file .csv atau .xlsx",
    dropSubHint: "Hingga 50 MB. Format .xls lama tidak didukung.",
    savedSessionsTitle: "Sesi tersimpan Anda",
    sampleWalkthroughTitle: "Simulasi cara kerja",
    sampleBadge: "Data contoh",
    stageLabel: "Tahap",
    undoBtn: "Urungkan",
    redoBtn: "Ulangi",
    menuLabel: "Menu",
    themeLabel: "Tema",
    lightModeLabel: "Terang",
    darkModeLabel: "Gelap",
    languageLabel: "Bahasa",
    switchDatasetBtn: "Ganti dataset",
    sheetDataTab: "Data",
    sheetProfileTab: "Ringkasan kolom",
    sheetAllTabs: "Semua sheet - Tab terpisah ({count} sheet)",
    sheetAllConcat: "Semua sheet - Gabung 1 tabel (+ _sheet_name)",
    sheetModeHintTabs:
      "Setiap sheet terbuka sebagai tab di bawah tabel dengan pipeline terpisah dan diekspor sebagai .xlsx multi-sheet.",
    sheetModeHintConcat:
      "Seluruh sheet berisi data digabung vertikal ke satu tabel dengan kolom _sheet_name untuk dibersihkan sekaligus.",
    sheetModeHintSingle: "Hanya memuat sheet yang dipilih ke dalam workspace.",
    sheetAllMergedLabel: "Gabungan semua sheet",
    sheetTabsShort: "semua tab",
    sheetsCountUnit: "sheet",
    sheetIndividualGroup: "Satu sheet",
    exportMultiSheetNote:
      "Mode workbook multi-sheet: Excel (.xlsx) dan Python (.py) memuat seluruh {count} sheet beserta pipeline masing-masing. CSV dan Parquet mengekspor sheet aktif ({sheet}).",
    exportConcatNote:
      "Mode gabungan: mengekspor satu tabel gabungan dari seluruh {count} sheet beserta kolom sumber _sheet_name.",
    colProfileName: "Kolom",
    colProfileType: "Tipe",
    colProfileMissing: "Kosong %",
    colProfileUnique: "Unik",
    colProfileIssues: "Spasi / Kasus",
    colProfileOutliers: "Outlier",
    cellSelectHint: "Klik sel mana saja untuk melihat nilai lengkapnya",
    loadingDatasetPrefix: "Memuat",
    loadingWorkspaceHint: "Menyiapkan profil data dan workspace...",
  },
} as const;

export function formatSuggestion(
  s: Suggestion,
  lang: Locale
): { tag: string; target: string; detail: string } {
  const p = s.params;
  const col = String(p.column ?? s.column ?? "");
  const isId = lang === "id";
  const fmtInt = (v: unknown) => Number(v ?? 0).toLocaleString(isId ? "id-ID" : "en-US");
  const fmtDec = (v: unknown) => {
    const raw = String(v ?? "0");
    return isId ? raw.replace(".", ",") : raw;
  };

  switch (s.code) {
    case "DUPLICATE_ROWS": {
      const tot = fmtInt(p.total_duplicates);
      const pct = fmtDec(p.duplicate_pct);
      return isId
        ? {
            tag: "DUPLIKAT",
            target: "seluruh tabel",
            detail: `Ditemukan ${tot} baris yang isinya persis sama (${pct}% dari data). Hapus salinan berlebih dengan mempertahankan kemunculan pertama.`,
          }
        : {
            tag: "DUPLICATES",
            target: "full table",
            detail: `Found ${tot} exact duplicate rows (${pct}% of the dataset). Apply to remove extra copies while keeping the first occurrence.`,
          };
    }
    case "NON_SNAKE_HEADERS": {
      const cnt = Number(p.count ?? 1);
      const ex = String(p.example ?? "");
      return isId
        ? {
            tag: "NAMA KOLOM",
            target: `${cnt} kolom`,
            detail: `Beberapa judul kolom masih memakai spasi atau kapitalisasi campur, misalnya "${ex}". Rapikan ke format huruf kecil bergaris bawah agar lebih mudah diolah.`,
          }
        : {
            tag: "COLUMN HEADERS",
            target: `${cnt} columns`,
            detail: `Some headers contain spaces or mixed capitalization, such as "${ex}". Standardize them to lowercase snake_case for cleaner downstream work.`,
          };
    }
    case "WHITESPACE_AND_CASING": {
      const ws = fmtInt(p.whitespace_count);
      const cc = fmtInt(p.case_count);
      return isId
        ? {
            tag: "FORMAT TEKS",
            target: col,
            detail: `Ada ${ws} sel dengan spasi berlebih dan ${cc} penulisan huruf besar-kecil yang belum seragam. Keduanya bisa dirapikan sekaligus ke Title Case.`,
          }
        : {
            tag: "TEXT FORMAT",
            target: col,
            detail: `${ws} cells have stray spaces and ${cc} have inconsistent capitalization. Trim whitespace and standardize to Title Case in one go.`,
          };
    }
    case "WHITESPACE_ONLY": {
      const ws = fmtInt(p.whitespace_count);
      return isId
        ? {
            tag: "SPASI BERLEBIH",
            target: col,
            detail: `Terdapat ${ws} sel yang memiliki spasi tersembunyi di tepi teks. Rapikan spasi ini agar pencarian dan pengelompokan data lebih akurat.`,
          }
        : {
            tag: "EXTRA SPACES",
            target: col,
            detail: `${ws} cells contain leading or trailing spaces. Trim them so filters, joins, and grouping behave consistently.`,
          };
    }
    case "INCONSISTENT_CASING": {
      const cc = fmtInt(p.case_count);
      return isId
        ? {
            tag: "KAPITALISASI",
            target: col,
            detail: `Ditemukan ${cc} nilai kategori yang sama tetapi beda huruf besar-kecilnya. Seragamkan ke Title Case agar tidak terhitung sebagai kategori terpisah.`,
          }
        : {
            tag: "CASING",
            target: col,
            detail: `${cc} category values differ only in capitalization. Standardize them to Title Case so matching labels group together properly.`,
          };
    }
    case "NLP_CORPUS_PREPROCESS": {
      const avg = fmtDec(p.avg_char_len);
      const up = fmtInt(p.uppercase_count);
      const pu = fmtInt(p.punctuation_count);
      return isId
        ? {
            tag: "TEKS NLP",
            target: col,
            detail: `Kolom ini berisi teks bebas dengan rata-rata ${avg} karakter, termasuk ${up} baris berhuruf kapital dan ${pu} baris bertanda baca. Cocok diseragamkan ke huruf kecil dan dibersihkan untuk analisis teks.`,
          }
        : {
            tag: "NLP TEXT",
            target: col,
            detail: `Free-text column averaging ${avg} characters, with ${up} rows containing uppercase letters and ${pu} with punctuation. Lowercase and clean symbols to prepare it for text analysis.`,
          };
    }
    case "CURRENCY_SKEWED_NULLS": {
      const nulls = fmtInt(p.null_count);
      const skew = fmtDec(p.skewness);
      return isId
        ? {
            tag: "MATA UANG",
            target: col,
            detail: `Angka mata uang di kolom ini masih tersimpan sebagai teks dan ada ${nulls} sel kosong dengan sebaran yang condong (kemiringan ${skew}). Ubah ke angka lalu isi bagian kosong memakai nilai tengah agar tidak terpengaruh nilai ekstrem.`,
          }
        : {
            tag: "CURRENCY",
            target: col,
            detail: `Currency values are stored as text with ${nulls} missing cells and a lopsided spread (skew ${skew}). Parse them into numbers and fill blanks with the median so extreme values do not distort the result.`,
          };
    }
    case "CURRENCY_WITH_NULLS": {
      const nulls = fmtInt(p.null_count);
      return isId
        ? {
            tag: "MATA UANG",
            target: col,
            detail: `Angka mata uang masih terbaca sebagai teks dengan ${nulls} sel kosong. Konversi ke angka murni lalu lengkapi bagian yang kosong memakai nilai rata-rata.`,
          }
        : {
            tag: "CURRENCY",
            target: col,
            detail: `Currency values are stored as text with ${nulls} missing cells. Convert them into numbers and fill the blanks with the column average.`,
          };
    }
    case "PARSE_CURRENCY_ONLY":
      return isId
        ? {
            tag: "MATA UANG",
            target: col,
            detail: `Nilai mata uang masih tersimpan sebagai teks sehingga belum bisa dihitung atau diurutkan secara numerik. Ubah kolom ini ke format angka murni.`,
          }
        : {
            tag: "CURRENCY",
            target: col,
            detail: `Currency values are currently stored as text, which prevents numeric calculation and sorting. Parse this column into clean numbers.`,
          };
    case "NUMERIC_STRING_SKEWED_NULLS": {
      const nulls = fmtInt(p.null_count);
      const skew = fmtDec(p.skewness);
      return isId
        ? {
            tag: "ANGKA SEBAGAI TEKS",
            target: col,
            detail: `Kolom angka ini masih tersimpan sebagai teks dengan ${nulls} sel kosong dan sebaran yang miring (kemiringan ${skew}). Konversi ke angka lalu isi bagian kosong dengan nilai tengah.`,
          }
        : {
            tag: "NUMERIC TEXT",
            target: col,
            detail: `Numbers here are stored as text with ${nulls} missing cells and a skewed spread (skew ${skew}). Convert to numeric values and fill blanks using the median.`,
          };
    }
    case "NUMERIC_STRING_WITH_NULLS": {
      const nulls = fmtInt(p.null_count);
      return isId
        ? {
            tag: "ANGKA SEBAGAI TEKS",
            target: col,
            detail: `Nilai numerik di kolom ini masih tersimpan sebagai teks dengan ${nulls} sel kosong. Ubah ke format angka lalu isi bagian kosong dengan rata-rata.`,
          }
        : {
            tag: "NUMERIC TEXT",
            target: col,
            detail: `Numeric values here are stored as text with ${nulls} missing cells. Convert to numbers and fill the blanks with the column average.`,
          };
    }
    case "NUMERIC_STRING_ONLY":
      return isId
        ? {
            tag: "ANGKA SEBAGAI TEKS",
            target: col,
            detail: `Isi kolom ini sebenarnya angka tetapi masih terbaca sebagai teks. Konversi ke numerik agar siap dipakai untuk perhitungan dan grafik.`,
          }
        : {
            tag: "NUMERIC TEXT",
            target: col,
            detail: `Values in this column are numbers saved as text. Convert them to numeric format so calculations and sorting work accurately.`,
          };
    case "MIXED_DATE_FORMATS":
      return isId
        ? {
            tag: "FORMAT TANGGAL",
            target: col,
            detail: `Penulisan tanggal di kolom ini masih bercampur beberapa format berbeda. Seragamkan seluruhnya ke format standar tahun-bulan-tanggal agar rapi dan mudah diurutkan.`,
          }
        : {
            tag: "DATE FORMAT",
            target: col,
            detail: `Dates in this column mix multiple formats. Standardize every entry to ISO YYYY-MM-DD so timelines sort cleanly.`,
          };
    case "NUMERIC_NULLS_MEDIAN": {
      const nulls = fmtInt(p.null_count);
      const pct = fmtDec(p.null_pct);
      const skew = fmtDec(p.skewness);
      return isId
        ? {
            tag: "NILAI KOSONG",
            target: col,
            detail: `Ada ${nulls} sel kosong (${pct}%) dengan sebaran angka yang condong (kemiringan ${skew}). Mengisinya dengan nilai tengah lebih aman karena tidak mudah tertarik angka ekstrem.`,
          }
        : {
            tag: "MISSING VALUES",
            target: col,
            detail: `${nulls} cells are empty (${pct}%) in a skewed distribution (skew ${skew}). Filling blanks with the median is safer here than using the average.`,
          };
    }
    case "NUMERIC_NULLS_MEAN": {
      const nulls = fmtInt(p.null_count);
      const pct = fmtDec(p.null_pct);
      return isId
        ? {
            tag: "NILAI KOSONG",
            target: col,
            detail: `Ada ${nulls} sel kosong (${pct}%) pada sebaran angka yang relatif seimbang. Bagian yang kosong dapat dilengkapi menggunakan nilai rata-rata kolom.`,
          }
        : {
            tag: "MISSING VALUES",
            target: col,
            detail: `${nulls} cells are empty (${pct}%) in a fairly balanced numeric spread. You can fill the blanks cleanly using the column average.`,
          };
    }
    case "NUMERIC_IQR_OUTLIERS": {
      const cnt = fmtInt(p.outlier_count);
      const pct = fmtDec(p.outlier_pct);
      return isId
        ? {
            tag: "NILAI EKSTREM",
            target: col,
            detail: `Terdeteksi ${cnt} nilai yang jauh di luar rentang normal kolom ini (${pct}%). Batasi nilainya ke ambang wajar agar tidak mendistorsi analisis rata-rata.`,
          }
        : {
            tag: "OUTLIERS",
            target: col,
            detail: `${cnt} values sit far outside the normal range of this column (${pct}%). Cap them to safe bounds so they do not skew summary statistics.`,
          };
    }
    case "HIGH_NULL_RATIO": {
      const pct = fmtDec(p.null_pct);
      const cnt = fmtInt(p.null_count);
      return isId
        ? {
            tag: "RASIO KOSONG TINGGI",
            target: col,
            detail: `Sebanyak ${cnt} sel di kolom ini kosong (${pct}%). Karena porsinya sangat besar, cek dulu apakah kosong di sini memang bermakna khusus sebelum memutuskan menghapus atau mengisinya.`,
          }
        : {
            tag: "HIGH MISSING RATE",
            target: col,
            detail: `${cnt} cells are empty (${pct}%). Because most values are blank, check whether empty entries carry domain meaning before dropping or filling this column.`,
          };
    }
    default:
      return { tag: isId ? "TEMUAN" : "FINDING", target: col || s.code, detail: s.code };
  }
}

export function formatStepLabel(step: PipelineStep, lang: Locale): string {
  const p = step.params || {};
  const col = String(p.column ?? "");
  const outCol = String(p.output_column ?? "").trim();
  const targetSuffix = outCol && outCol !== col ? ` -> ${outCol}` : "";
  const isId = lang === "id";

  switch (step.op) {
    case "filter_rows": {
      const op = String(p.operator ?? "eq");
      const mode = String(p.mode ?? "keep");
      const val = String(p.value ?? "");
      const opSymbols: Record<string, string> = {
        eq: "=",
        neq: "!=",
        gt: ">",
        gte: ">=",
        lt: "<",
        lte: "<=",
        contains: isId ? "mengandung" : "contains",
        not_contains: isId ? "tidak mengandung" : "not contains",
        is_null: isId ? "kosong" : "is empty",
        not_null: isId ? "tidak kosong" : "not empty",
      };
      const sym = opSymbols[op] || op;
      const expr = op === "is_null" || op === "not_null" ? `${col} ${sym}` : `${col} ${sym} "${val}"`;
      if (isId) {
        return `${mode === "drop" ? "Hapus baris" : "Saring baris"}: ${expr}`;
      }
      return `${mode === "drop" ? "Remove rows" : "Keep rows"}: ${expr}`;
    }
    case "drop_missing_rows":
      if (!col || col === "__all__") {
        return isId ? "Hapus baris kosong (semua kolom)" : "Remove rows with blanks (all)";
      }
      return isId ? `Hapus baris kosong: ${col}` : `Remove blank rows: ${col}`;
    case "impute_missing": {
      const m = String(p.method ?? "median");
      return isId ? `Isi kosong ${col} (${m})` : `Fill blanks in ${col} (${m})`;
    }
    case "drop_duplicates": {
      const subset = p.subset;
      const keep = String(p.keep ?? "first");
      const scope =
        Array.isArray(subset) && subset.length > 0 ? subset.join(", ") : isId ? "semua" : "all";
      return isId ? `Hapus duplikat (${scope}, ${keep})` : `Remove duplicates (${scope}, ${keep})`;
    }
    case "handle_outliers": {
      const m = String(p.method ?? "iqr").toUpperCase();
      const a = String(p.action ?? "winsorize");
      return isId ? `Tangani outlier ${m}: ${col} (${a})` : `Handle ${m} outliers: ${col} (${a})`;
    }
    case "trim_whitespace":
      if (!col || col === "__all_str__") {
        return isId ? "Rapikan spasi: semua teks" : "Trim spaces: all text";
      }
      return isId ? `Rapikan spasi: ${col}` : `Trim spaces: ${col}`;
    case "string_length": {
      const tgt = outCol || `${col}_len`;
      return isId ? `Panjang teks (LEN): ${col} -> ${tgt}` : `Text length (LEN): ${col} -> ${tgt}`;
    }
    case "change_case": {
      const ct = String(p.case_type ?? "title");
      return isId ? `Kapitalisasi ${col} (${ct})` : `Change case ${col} (${ct})`;
    }
    case "parse_currency":
      return isId ? `Konversi angka: ${col}` : `Parse numbers: ${col}`;
    case "standardize_date":
      return isId ? `Seragamkan tanggal: ${col}` : `Standardize dates: ${col}`;
    case "replace_text":
      return isId
        ? `Ganti teks ${col}: "${String(p.find ?? "")}" -> "${String(p.replace ?? "")}"`
        : `Replace in ${col}: "${String(p.find ?? "")}" -> "${String(p.replace ?? "")}"`;
    case "snake_case_headers":
      return isId ? "Judul kolom -> snake_case" : "Headers -> snake_case";
    case "rename_column":
      return isId
        ? `Ganti nama: ${col} -> ${String(p.new_name ?? "")}`
        : `Rename: ${col} -> ${String(p.new_name ?? "")}`;
    case "cast_type":
      return isId
        ? `Ubah tipe: ${col} -> ${String(p.target_type ?? "str")}`
        : `Cast type: ${col} -> ${String(p.target_type ?? "str")}`;
    case "split_column": {
      const prefix = String(p.prefix || col);
      const delim = String(p.delimiter ?? ",");
      return isId
        ? `Pecah kolom ${col} ("${delim}") -> ${prefix}_1..`
        : `Split ${col} ("${delim}") -> ${prefix}_1..`;
    }
    case "merge_columns": {
      const sec = String(p.second_column ?? "");
      const tgt = outCol || `${col}_${sec}`;
      return isId ? `Gabung ${col} + ${sec} -> ${tgt}` : `Merge ${col} + ${sec} -> ${tgt}`;
    }
    case "drop_column":
      return isId ? `Hapus kolom: ${col}` : `Delete column: ${col}`;
    case "nlp_case_folding":
      return `NLP case folding: ${col}${targetSuffix}`;
    case "nlp_cleansing": {
      const flags: string[] = [];
      if (p.remove_urls_html !== false) flags.push("url/html");
      if (p.remove_punctuation !== false) flags.push("simbol");
      if (p.remove_numbers) flags.push("angka");
      return `NLP cleansing (${flags.join("+") || "spasi"}): ${col}${targetSuffix}`;
    }
    case "nlp_stopwords":
      return `NLP stopwords (${String(p.language ?? "en").toUpperCase()}): ${col}${targetSuffix}`;
    case "nlp_tokenize":
      return `NLP filter token (>=${Number(p.min_token_len ?? 2)}): ${col}${targetSuffix}`;
    default:
      return step.op;
  }
}

export function formatStepWarning(diag: StepDiagnostic, lang: Locale): string {
  const isId = lang === "id";
  const p = diag.warning_params || {};

  if (diag.warning_code === "MISSING_COLUMN") {
    const cols = Array.isArray(p.columns) ? p.columns.map(String).filter(Boolean) : [];
    const colTxt = cols.length > 0 ? cols.map((c) => `"${c}"`).join(", ") : "";
    if (isId) {
      return colTxt
        ? `Kolom target ${colTxt} tidak ditemukan pada tahap ini (mungkin sudah diubah nama atau dihapus di langkah sebelumnya). Langkah ini tidak berdampak; klik Edit untuk memilih kolom yang tersedia.`
        : "Kolom target tidak ditemukan pada tahap ini. Langkah ini tidak berdampak.";
    }
    return colTxt
      ? `Target column ${colTxt} no longer exists at this step (possibly renamed or dropped earlier). This step had no effect; click Edit to select an available column.`
      : "Target column does not exist at this step. This step had no effect.";
  }

  if (diag.warning_code === "TARGET_EXISTS") {
    const colTxt = String(p.column ?? "");
    return isId
      ? `Nama kolom tujuan "${colTxt}" sudah ada, sehingga penggantian nama dilewati tanpa perubahan.`
      : `Target column name "${colTxt}" already exists, so rename was skipped with no effect.`;
  }

  if (diag.warning_code === "LAST_COLUMN") {
    const colTxt = String(p.column ?? "");
    return isId
      ? `Kolom "${colTxt}" tidak dapat dihapus karena merupakan satu-satunya kolom tersisa.`
      : `Column "${colTxt}" cannot be dropped because it is the only remaining column.`;
  }

  return isId
    ? "Langkah ini tidak mengubah baris, kolom, atau nilai sel apa pun pada kondisi data saat ini."
    : "This step did not modify any rows, columns, or cell values on the current data.";
}
