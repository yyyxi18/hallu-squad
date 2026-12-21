// src/engine/case-registry.js — 案件註冊表（R3 共用介面，純邏輯、無 DOM、前後端共用）
// 職責：
// 1. 定義「目前有哪些案件、各案件檔案在哪裡」的單一來源（CASE_REGISTRY）。
// 2. 提供前端（瀏覽器 dynamic import）與後端（Node import）載入案件檔的路徑解析。
// 3. 提供依案件與版本區分的存檔鍵（saveKeyFor）。
// 注意：本模組前後端共用，不得引入 node: 內建模組。
// 發布案件（R3 發布管線）時：寫入版本化案件檔並新增註冊表條目，
// 條目指向可被 import 的案件模組，且案件必須預先通過 R0 驗證器。

/**
 * 註冊表條目欄位：
 * - id：案件 id（與案件檔內 `id` 一致，例：'case001'）
 * - version：案件檔版本（發布時遞增；存檔鍵含版本，不同版本存檔不相混）
 * - title：案件標題（首頁選案顯示用）
 * - path：案件檔相對於專案根目錄的路徑（例：'src/data/case001.js'）
 * - exportName：案件模組的具名匯出名稱（例：'case001'）
 * - description：一句話簡介（可選）
 */

export const CASE_REGISTRY = [
  {
    id: 'case001',
    version: 1,
    title: '被美化的成績',
    path: 'src/data/case001.js',
    exportName: 'case001',
    description: '查證廠商 AI 報告「學習成績提升 40%」的主張。',
  },
  // ── Phase B 驗收條目（2026-12-21）──
  // case002–case005 由子代理產出，均通過 R0 validator（0 errors）與案件內容測試；
  // 沿用 case001／case006 直接註冊的驗收先例。正式發布（case-publisher /review 管線）為獨立步驟。
  {
    id: 'case002',
    version: 1,
    title: '爆紅的假新聞',
    path: 'src/data/cases/case002.js',
    exportName: 'case002',
    description: '查證 AI 快訊草稿「河岸步道全線封閉七天」的主張。',
  },
  {
    id: 'case003',
    version: 1,
    title: '被美化的數字',
    path: 'src/data/cases/case003.js',
    exportName: 'case003',
    description: '查證 AI 政策簡報「導入 AI 後準時率提升 20 個百分點」的主張。',
  },
  {
    id: 'case004',
    version: 1,
    title: '互相矛盾的研究',
    path: 'src/data/cases/case004.js',
    exportName: 'case004',
    description: '查證兩份「互相矛盾」的 AI 研究摘要，是否真的矛盾。',
  },
  {
    id: 'case005',
    version: 1,
    title: '城市的錯誤決策',
    path: 'src/data/cases/case005.js',
    exportName: 'case005',
    description: '查證 AI 政策簡報「晚間乘車需求減半，應縮減班次」的推論。',
  },
  {
    // 原 case002，依《遊戲內容場景配置.md》§7 編號安排改為 case006；case002–case005 已於 Phase B 補入主線案件。
    id: 'case006',
    version: 1,
    title: '被美化營養午餐報告',
    path: 'src/data/cases/case006.js',
    exportName: 'case006',
    description: '查證廠商 AI 報告「營養均衡提升 35%」的主張。',
  },
];

/** 列出全部案件條目（回傳副本，避免外部修改註冊表） */
export function listCases() {
  return CASE_REGISTRY.map((entry) => ({ ...entry }));
}

/** 依 id 找註冊表條目；找不到回傳 null */
export function findCaseEntry(id) {
  return CASE_REGISTRY.find((entry) => entry.id === id) || null;
}

/** 同 id 多版本時取最高版本條目（目前每案單條目，保留此函式供多版本） */
export function latestCaseEntry(id) {
  const entries = CASE_REGISTRY.filter((entry) => entry.id === id);
  if (!entries.length) return null;
  return entries.reduce((a, b) => (b.version > a.version ? b : a));
}

/**
 * 瀏覽器用 dynamic import  specifier（相對於 src/main.js 解析）。
 * 用法：`const mod = await import(browserImportSpecifier(entry))`
 */
export function browserImportSpecifier(entry) {
  return '../' + entry.path;
}

/**
 * Node 端案件模組 URL（相對於本檔 src/engine/ 解析）。
 * 用法：`const mod = await import(nodeCaseUrl(entry))`
 */
export function nodeCaseUrl(entry) {
  return new URL(entry.path.replace(/^src\//, '../'), import.meta.url);
}

/** 依案件與版本產生存檔鍵；不同案件、不同版本互不覆蓋 */
export function saveKeyFor(id, version) {
  return `hallucination-investigation-v1:${id}@v${version}`;
}

/** 從存檔鍵解析案件 id 與版本；格式不符回傳 null */
export function parseSaveKey(key) {
  if (typeof key !== 'string') return null;
  const m = key.match(/^hallucination-investigation-v1:([^@]+)@v(\d+)$/);
  if (!m) return null;
  return { id: m[1], version: Number(m[2]) };
}
