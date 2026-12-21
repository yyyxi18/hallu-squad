// src/engine/case-publisher.js — 案件發布管線（R3 後端）
// 依據：src/data/cases/README.md（發布目錄慣例）與 教師審閱機制設計.md（R3 發布）。
//
// 鐵律：發布的案件內容全部來自審閱會話（教師逐項核准／改寫／剔除後的結果），
// 模型不干預發布；scoring 由模板固定、計分不由模型生成。
//
// 職責分工：
// - 本模組（純邏輯＋檔案寫入）：檢查審閱決議（allDecided）、組裝審閱後案件、
//   跑 R0 驗證器（有 error 拒絕發布）、序列化為 ESM 案件檔並寫入、
//   產出應新增到 CASE_REGISTRY 的條目物件，以及註冊表檔的文字插入函式。
// - server.mjs：讀審閱會話、呼叫本模組、把條目寫回 src/engine/case-registry.js。
//
// 版本慣例（cases/README.md §3）：同 id 重新發布時 version 遞增，
// 檔名不加版本號；版號只記錄在註冊表條目與存檔鍵（saveKeyFor）。
//
// 本模組為後端專用（使用 node:fs），不進瀏覽器載入路徑。

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { reviewProgress, assembleReviewedCase } from './review-state.js';
import { validateCase } from './case-validator.js';

/** 案件 id 格式：case＋三位數字（例：case002） */
const CASE_ID_PATTERN = /^case\d{3}$/;
/** 發布目錄（相對於專案根目錄，供註冊表條目的 path 欄位） */
export const DEFAULT_CASES_DIR = 'src/data/cases';
/** 本模組預設的實際寫入目錄（相對於本檔 src/engine/ 解析） */
const DEFAULT_WRITE_DIR = fileURLToPath(new URL('../data/cases/', import.meta.url));

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** 遞迴剔除草稿殘留的 status: 'draft' 標記（發布案件不需草稿狀態；schema.md 無此欄位） */
function stripDraftStatus(value) {
  if (Array.isArray(value)) {
    return value.map(stripDraftStatus);
  }
  if (value !== null && typeof value === 'object') {
    const out = {};
    for (const [key, v] of Object.entries(value)) {
      if (key === 'status') continue;
      out[key] = stripDraftStatus(v);
    }
    return out;
  }
  return value;
}

/**
 * 由現有註冊表條目推導下一個案件 id（序號遞增）；無 caseNNN 條目時從 case001 起算。
 * @param {Array<{id:string}>} existingEntries
 * @returns {string} 例：'case002'
 */
export function nextCaseId(existingEntries = []) {
  let max = 0;
  for (const entry of Array.isArray(existingEntries) ? existingEntries : []) {
    const m = typeof entry?.id === 'string' ? entry.id.match(/^case(\d+)$/) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return 'case' + String(max + 1).padStart(3, '0');
}

/**
 * 序列化案件模組原始碼（ESM 具名匯出；JSON.stringify 即可）。
 * @param {object} caseData 已通過 R0 驗證的案件物件（id 已設為發布 id）
 * @param {string} exportName 具名匯出名稱（與案件 id 同）
 * @param {object} meta { topic, publishedAt, version }
 * @returns {string} 案件檔完整內容（含檔頭註解）
 */
export function serializeCaseModule(caseData, exportName, meta = {}) {
  const topic = str(meta.topic) || '（未提供）';
  const publishedAt = typeof meta.publishedAt === 'string' ? meta.publishedAt : new Date().toISOString();
  const version = Number.isInteger(meta.version) ? meta.version : 1;
  const header = [
    '// 發布案件（R3 發布管線寫入 src/data/cases/；重新啟動 server.mjs 後由註冊表載入）。',
    `// 來源主題：${topic}`,
    `// 發布日期：${publishedAt.slice(0, 10)}`,
    `// 案件版本：v${version}（版號只記錄於案件註冊表與存檔鍵，檔名不含版本號）。`,
    '// 所有內容為虛構教學情境，經教師於審閱面板（本機 /review）逐項審閱後發布；模型不干預發布。',
    '// 所有機構、人名、文獻皆為虛構；數據為教學情境設計。',
    '',
  ].join('\n');
  return header + `export const ${exportName} = ` + JSON.stringify(caseData, null, 2) + ';\n';
}

/**
 * 在 case-registry.js 原始碼的 CASE_REGISTRY 陣列開頭後插入新條目（文字處理，
 * 保持其餘內容不動）。找不到標記時回傳 null，由呼叫端決定如何處理。
 * @param {string} source case-registry.js 目前內容
 * @param {{id:string,version:number,title:string,path:string,exportName:string,description?:string}} entry
 * @returns {string|null} 插入後的新內容；找不到標記回傳 null
 */
export function insertRegistryEntry(source, entry) {
  if (typeof source !== 'string' || !entry || !CASE_ID_PATTERN.test(entry.id ?? '')) return null;
  const marker = 'export const CASE_REGISTRY = [';
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) return null;
  const entrySource = [
    '  {',
    `    id: ${JSON.stringify(entry.id)},`,
    `    version: ${Number.isInteger(entry.version) ? entry.version : 1},`,
    `    title: ${JSON.stringify(entry.title)},`,
    `    path: ${JSON.stringify(entry.path)},`,
    `    exportName: ${JSON.stringify(entry.exportName)},`,
    `    description: ${JSON.stringify(str(entry.description))},`,
    '  },',
    '',
  ].join('\n');
  // 防御層：同一 id 已存在時以新條目整段替換舊條目（而非插入重複條目）。
  // 正常流程下版號已由 publishReviewedCase 遞增，此處只確保註冊表不出現重複 id。
  const replaced = replaceRegistryEntry(source, entry.id, entrySource);
  if (replaced !== null) return replaced;
  const insertAt = source.indexOf('\n', markerIndex);
  if (insertAt === -1) return null;
  return source.slice(0, insertAt + 1) + entrySource + source.slice(insertAt + 1);
}

/** 若 source 中已有同 id 條目，整段替換為 newEntrySource；找不到回傳 null。
 * 條目區塊型式：兩行縮排的 { … }, 且含 id: "xxx" 或 id: 'xxx'。 */
function replaceRegistryEntry(source, id, newEntrySource) {
  const idPattern = new RegExp(`id:\\s*["']${id}["']`);
  const lines = source.split('\n');
  let start = -1;
  let end = -1;
  for (let i = 0; i < lines.length; i++) {
    if (!idPattern.test(lines[i])) continue;
    // 往上找條目起點（僅含 { 的行）
    for (let j = i; j >= 0; j--) {
      if (lines[j].trim() === '{') { start = j; break; }
    }
    // 往下找條目終點（}, 或 }）
    for (let k = i; k < lines.length; k++) {
      const t = lines[k].trim();
      if (t === '},' || t === '}') { end = k; break; }
    }
    break;
  }
  if (start === -1 || end === -1 || end < start) return null;
  const head = lines.slice(0, start).join('\n');
  const tail = lines.slice(end + 1).join('\n');
  return head + '\n' + newEntrySource + tail;
}

/** 由案件資料推導註冊表條目的 description（可被 options.description 覆寫） */
function deriveDescription(caseData, topic) {
  const question = str(caseData?.client?.question);
  if (question) return question.slice(0, 80);
  const t = str(topic);
  return t ? `虛構案件：${t.slice(0, 60)}` : '虛構案件（教師審閱發布）';
}

/**
 * 發布審閱完成的案件。永不 throw：任何畸形輸入都以 {ok:false} 回報。
 *
 * 流程：allDecided 檢查 → assembleReviewedCase 組裝 → R0 驗證器（error 拒絕）
 * → 序列化 ESM 案件檔並寫入 → 回傳註冊表條目物件。
 * 註冊表條目的實際寫回由 server.mjs 負責（本模組只提供 insertRegistryEntry）。
 *
 * @param {object} session createReviewSession 產出的審閱會話
 * @param {object} [options]
 * @param {string} [options.id] 指定案件 id（caseNNN 格式）；省略則由 existingEntries 序號遞增
 * @param {Array<{id:string,version:number}>} [options.existingEntries] 現有註冊表條目（版本計算與 id 推導）
 * @param {string[]} [options.baselineClaims] 既有案件主張（供相似度警告）
 * @param {string} [options.description] 覆寫註冊表條目簡介
 * @param {string} [options.publishedAt] ISO 時間字串（供測試固定輸出）
 * @param {string} [options.writeDir] 覆寫實際寫入目錄（測試用；正式環境勿傳）
 * @param {string} [options.pathPrefix] 覆寫註冊表條目 path 前綴（測試用；預設 'src/data/cases'）
 * @returns {{ok:true, id:string, version:number, entry:object, caseData:object, warnings:Array, filePath:string}
 *          |{ok:false, reason:string, message:string, errors?:Array, progress?:object}}
 */
export function publishReviewedCase(session, options = {}) {
  // 畸形輸入守衛
  if (session === null || typeof session !== 'object' || !session.draft
    || typeof session.draft !== 'object' || !Array.isArray(session.draft.claims)) {
    return { ok: false, reason: 'invalid-session', message: '審閱會話無效，無法發布' };
  }

  // 鐵律：未完成審閱決議（allDecided）不得發布
  const progress = reviewProgress(session);
  if (!progress.allDecided) {
    return {
      ok: false,
      reason: 'review-incomplete',
      message: `審閱尚未完成：還有 ${progress.pending} 項待審（已核准 ${progress.approved}、剔除 ${progress.rejected}、共 ${progress.total} 項）`,
      progress,
    };
  }

  // 組裝審閱後案件（套用改寫、排除剔除項目），並清除草稿標記
  let caseData = stripDraftStatus(assembleReviewedCase(session));
  if (caseData === null) {
    return { ok: false, reason: 'invalid-session', message: '審閱會話無法組裝案件' };
  }
  delete caseData.topic;

  // 案件 id：呼叫端指定或序號遞增
  const existingEntries = Array.isArray(options.existingEntries) ? options.existingEntries : [];
  let id = typeof options.id === 'string' ? options.id.trim() : '';
  if (options.id !== undefined && !CASE_ID_PATTERN.test(id)) {
    return { ok: false, reason: 'invalid-id', message: `案件 id「${id}」不合格式（需為 caseNNN，例：case002）` };
  }
  if (!id) id = nextCaseId(existingEntries);
  caseData = { ...caseData, id };

  // 版本：同 id 已存在時遞增（檔名不加版本號；版號只在註冊表與存檔鍵）
  const sameId = existingEntries.filter((e) => e && e.id === id);
  const version = sameId.length
    ? Math.max(...sameId.map((e) => (Number.isInteger(e.version) ? e.version : 1))) + 1
    : 1;

  // R0 驗證器：有 error 拒絕發布（警告放行、回傳給教師確認）
  const validation = validateCase(caseData, options.baselineClaims ? { baselineClaims: options.baselineClaims } : {});
  if (!validation.ok) {
    return {
      ok: false,
      reason: 'validation-errors',
      message: `R0 驗證器回報 ${validation.errors.length} 個錯誤，拒絕發布`,
      errors: validation.errors,
      warnings: validation.warnings,
    };
  }

  // 序列化並寫入案件檔
  const fileName = `${id}.js`;
  const writeDir = typeof options.writeDir === 'string' && options.writeDir.trim()
    ? options.writeDir
    : DEFAULT_WRITE_DIR;
  const pathPrefix = typeof options.pathPrefix === 'string' && options.pathPrefix.trim()
    ? options.pathPrefix.replace(/\/+$/, '')
    : DEFAULT_CASES_DIR;
  const publishedAt = typeof options.publishedAt === 'string' ? options.publishedAt : new Date().toISOString();
  const source = serializeCaseModule(caseData, id, { topic: session.topic, publishedAt, version });
  try {
    mkdirSync(dirname(join(writeDir, fileName)), { recursive: true });
    writeFileSync(join(writeDir, fileName), source);
  } catch (error) {
    return { ok: false, reason: 'write-failed', message: `案件檔寫入失敗：${error.message}` };
  }

  const entry = {
    id,
    version,
    title: caseData.title,
    path: `${pathPrefix}/${fileName}`,
    exportName: id,
    description: str(options.description) || deriveDescription(caseData, session.topic),
  };
  return { ok: true, id, version, entry, caseData, warnings: validation.warnings, filePath: entry.path };
}
