// src/engine/state.js — 遊戲狀態機與存檔（localStorage）
// 職責：定義狀態結構、建立初始狀態、讀寫 localStorage、提供常數。
// R3 多案件：存檔鍵改依案件與版本區分（saveKeyFor(caseId, version)）；
// 舊單案件鍵 'hallucination-investigation-v1' 的 case001 存檔於進入案件時自動遷移。

import { saveKeyFor } from './case-registry.js';

/** 舊存檔鍵（單案件版時期）；僅供遷移使用，新存檔一律用 saveKeyFor */
export const LEGACY_SAVE_KEY = 'hallucination-investigation-v1';

/**
 * 案件重新編號對照：新案件 id → 可能的舊案件 id（依序嘗試，取第一個存在的舊鍵）。
 * case006（被美化營養午餐報告）原為 case002；曾短暫改為 case007（未提交、未部署），
 * 兩個舊鍵都遷移，避免任何時期的存檔遺失。
 */
export const RENUMBERED_CASE_IDS = { case006: ['case002', 'case007'] };

/** 目前作用中的存檔鍵（由 setActiveSaveKey 設定；未設定案件時為 null） */
let activeSaveKey = null;

/**
 * 純函式遷移：目標鍵不存在且舊鍵存在時，把舊鍵內容搬到目標鍵，並刪除舊鍵；
 * 目標鍵已有內容時不覆蓋（只清舊鍵）。storage 只要實作 Web Storage 的
 * getItem／setItem／removeItem 即可，測試可傳假物件。
 * @param {{getItem:Function,setItem:Function,removeItem:Function}} storage
 * @param {string|null} targetKey 目前案件的存檔鍵
 * @returns {boolean} 是否動到了舊鍵（有舊鍵並處理回 true）
 */
export function migrateLegacySave(storage, targetKey) {
  try {
    const legacy = storage.getItem(LEGACY_SAVE_KEY);
    if (legacy === null || legacy === undefined) return false;
    if (targetKey) {
      const existing = storage.getItem(targetKey);
      if (existing === null || existing === undefined) {
        storage.setItem(targetKey, legacy);
      }
    }
    storage.removeItem(LEGACY_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * 純函式遷移：案件重新編號時，把舊案件鍵的存檔搬到新案件鍵。
 * 目標鍵已有內容時不覆蓋（只清舊鍵）；舊案件一律為 v1；
 * 對照表可列多個舊 id（依序取第一個存在的舊鍵）。
 * @param {{getItem:Function,setItem:Function,removeItem:Function}} storage
 * @param {string} caseId 新案件 id
 * @param {number} version 新案件版本
 * @returns {boolean} 是否動到舊鍵
 */
export function migrateRenamedSave(storage, caseId, version) {
  try {
    const oldIds = RENUMBERED_CASE_IDS[caseId];
    if (!Array.isArray(oldIds) || !oldIds.length) return false;
    const targetKey = saveKeyFor(caseId, version);
    const existing = storage.getItem(targetKey);
    for (const oldId of oldIds) {
      const oldKey = saveKeyFor(oldId, 1);
      const old = storage.getItem(oldKey);
      if (old === null || old === undefined) continue;
      if (existing === null || existing === undefined) {
        storage.setItem(targetKey, old);
      }
      storage.removeItem(oldKey);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * 設定目前案件的存檔鍵（案件 id＋版本），並執行舊鍵遷移。
 * @param {string} caseId 案件 id
 * @param {number} version 案件版本（註冊表條目的 version）
 * @returns {string} 作用中的存檔鍵
 */
export function setActiveSaveKey(caseId, version) {
  activeSaveKey = saveKeyFor(caseId, version);
  try {
    migrateLegacySave(localStorage, activeSaveKey);
    migrateRenamedSave(localStorage, caseId, version);
  } catch {
    /* 無 localStorage 的環境（例如 Node 測試）跳過遷移 */
  }
  return activeSaveKey;
}

/** 取得目前存檔鍵；尚未設定案件時回傳 null */
export function getActiveSaveKey() {
  return activeSaveKey;
}

// 場景 id 常數（與 schema.md 一致）
export const SCENES = {
  hub: '幻覺調查局',
  school: '智慧學園',
  archive: '中央資料庫',
};

// 標記類型常數（內容 agent 直接引用這些字串）
export const VERDICTS = {
  fabricated_source: '虛構來源',
  unsupported: '來源不支持主張',
  outdated: '資料過期',
  leap: '推論跳躍',
  cherry_pick: '片面選證',
  supported: '有足夠支持',
};
export const VERDICT_IDS = Object.keys(VERDICTS);

// 證據連線三態
export const RELS = ['support', 'refute', 'limit'];
export const REL_LABELS = { support: '支持', refute: '反駁', limit: '限制' };

// 結案決策三選項（全案件共用；案件語境由 endings 與簡報承載，此處保持案件通用文案）
export const DECISIONS = [
  { id: 'adopt', label: '採用', desc: '依目前證據，直接採用這個方案。' },
  { id: 'conditional', label: '條件式採用', desc: '先要求補件與複核，再決定是否全面採用。' },
  { id: 'hold', label: '暫緩採用', desc: '證據不足，要求更多資料後再評估。' },
];

/** 建立初始狀態（全新開始） */
export function createInitialState() {
  return {
    phase: 'title',        // title | briefing | investigate | followup | decision | results | ending
    scene: 'hub',          // 預設回到調查局；各案件的場景清單由 caseData.scenes 或 SCENES 決定
    view: 'scene',         // 調查階段視圖：scene | board | report
    marks: {},             // claimId -> 標記（VERDICT_IDS 之一）
    boardClaims: [],       // 已上證據板的主張 id
    boardDocs: [],         // 已上證據板的文件 id
    links: [],             // { a, b, rel }，a/b 為卡片 id（claim 或 doc）
    collectedDocs: [],     // 已取得的文件 id
    clues: [],             // 已獲得的線索文字
    usedDialogues: [],     // 已用過的 NPC 對話 id
    comparedPairs: [],     // 內容比對儀用過的「主張×文件」配對 id（數據分析技能記帳，防重複）
    followUpAnswers: {},   // claimId -> { choice, correct }
    decision: null,        // adopt | conditional | hold
    evidencePicks: [],     // 結案時勾選的支持證據文件 id
    hintsUsed: 0,          // 已索取的教官提示數
    interviewHistory: [],  // 四人圓桌訪談對話紀錄（{speaker,name,text,source}）
    started: false,        // 是否已接案（供繼續遊戲判斷）
  };
}

/** 從 localStorage 讀取目前案件的狀態；讀不到、未設定案件或損毀則回傳 null */
export function loadState() {
  if (!activeSaveKey) return null;
  try {
    const raw = localStorage.getItem(activeSaveKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // 與初始狀態合併，避免舊存檔缺欄位
    return Object.assign(createInitialState(), parsed);
  } catch {
    return null;
  }
}

/** 目前案件是否有存檔 */
export function hasSave() {
  if (!activeSaveKey) return false;
  try {
    return localStorage.getItem(activeSaveKey) !== null;
  } catch {
    return false;
  }
}

/** 儲存目前狀態 */
export function saveState(state) {
  if (!activeSaveKey) return;
  try {
    localStorage.setItem(activeSaveKey, JSON.stringify(state));
  } catch {
    // 存檔失敗不阻斷遊戲（例如隱私模式）
  }
}

/** 清除目前案件的存檔 */
export function clearSave() {
  if (!activeSaveKey) return;
  try {
    localStorage.removeItem(activeSaveKey);
  } catch {
    /* 忽略 */
  }
}