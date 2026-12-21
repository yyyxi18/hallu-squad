// src/engine/growth.js — 成長系統基礎版：經驗值、調查員階級、案件紀錄（圖鑑）
// 依據《遊戲內容場景配置.md》§9（成長與獎勵）：完成案件累積經驗值，
// 由見習調查員逐步晉升資深調查員與首席調查員；案件圖鑑收藏已結案紀錄。
// 純邏輯、無 DOM、前後端共用；不碰證據板、計分與案件存檔（各案存檔仍由 state.js 管理）。
// profile 為跨案件共用的一份，存於獨立的 STORAGE_KEY，不與案件存檔鍵混用。

/** 跨案件共用的調查員檔案存儲鍵（localStorage） */
export const STORAGE_KEY = 'hallucination-investigation-v1:profile';

/** 調查員階級：依 minXp 由低到高排列 */
export const RANKS = [
  { id: 'intern', name: '見習調查員', minXp: 0 },
  { id: 'senior', name: '資深調查員', minXp: 300 },
  { id: 'chief', name: '首席調查員', minXp: 800 },
];

/** 首次結案經驗上限（100 基礎＋準確率 100） */
const FIRST_CLEAR_XP_CAP = 200;

/**
 * 依經驗值換算階級；找不到時取最高符合 minXp 的階級。
 * 非法輸入（非數字、負數、NaN）視為 0 經驗。
 * @param {number} xp
 * @returns {{id:string,name:string,minXp:number}}
 */
export function rankFor(xp) {
  const n = Number(xp);
  const safe = Number.isFinite(n) && n > 0 ? n : 0;
  let current = RANKS[0];
  for (const rank of RANKS) {
    if (safe >= rank.minXp) current = rank;
  }
  return current;
}

/** 建立空白（全新）調查員檔案；純函式，每次回傳新物件 */
export function createEmptyProfile() {
  return { xp: 0, rank: RANKS[0].id, cases: {} };
}

/** 把任意值夾到 [0,1]；非數字回 0（供 accuracy 使用） */
function clampAccuracy(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(1, Math.max(0, n));
}

/**
 * 計算單次結案獲得的經驗值。
 * - 首次結案：100 ＋ round(accuracy×100)，上限 200（accuracy 夾在 0–1）。
 * - 重複結案：0（避免洗經驗）。
 * @param {{accuracy:number, decision:string, firstClear:boolean}} result
 * @returns {number} 獲得的經驗值（非負整數）
 */
export function xpForCaseResult({ accuracy, decision, firstClear } = {}) {
  void decision; // 目前經驗公式只看首次結案與準確率；決策留作後續階段使用
  if (!firstClear) return 0;
  const bonus = Math.round(clampAccuracy(accuracy) * 100);
  return Math.min(FIRST_CLEAR_XP_CAP, 100 + bonus);
}

/** 深層複製案件紀錄物件（避免外部共享引用） */
function cloneCases(cases) {
  const out = {};
  for (const [caseId, record] of Object.entries(cases || {})) {
    out[caseId] = { ...record };
  }
  return out;
}

/**
 * 把一次結案寫入調查員檔案。純函式：不修改傳入的 profile，回傳新物件。
 * - 首次結案該案件：記錄 accuracy／decision／firstClear／completedAt，獲得經驗。
 * - 重複結案：保留首次結案的紀錄（不覆蓋），不獲得經驗。
 * - rankUp：結案後階級是否改變。
 * @param {{xp:number, rank:string, cases:Object}|null|undefined} profile
 * @param {{caseId:string, accuracy:number, decision:string, now?:string|Date}} result
 * @returns {{profile:{xp:number,rank:string,cases:Object}, xpGained:number, rankUp:boolean}}
 */
export function recordCaseResult(profile, { caseId, accuracy, decision, now } = {}) {
  const base = profile && typeof profile === 'object' ? profile : createEmptyProfile();
  const baseCases = base.cases && typeof base.cases === 'object' ? base.cases : {};
  const cleanCaseId = typeof caseId === 'string' ? caseId.trim() : '';

  // 無效案件 id：原樣回傳，不記任何東西。
  if (!cleanCaseId) {
    return {
      profile: { xp: Number(base.xp) || 0, rank: base.rank || RANKS[0].id, cases: cloneCases(baseCases) },
      xpGained: 0,
      rankUp: false,
    };
  }

  const firstClear = !Object.prototype.hasOwnProperty.call(baseCases, cleanCaseId);
  const gained = xpForCaseResult({ accuracy, decision, firstClear });
  const oldXp = Number(base.xp) || 0;
  const newXp = oldXp + gained;
  const cases = cloneCases(baseCases);

  let completedAt = '';
  if (now instanceof Date) {
    completedAt = Number.isNaN(now.getTime()) ? '' : now.toISOString();
  } else if (typeof now === 'string' && now.trim()) {
    completedAt = now.trim();
  } else {
    completedAt = new Date().toISOString();
  }

  if (firstClear) {
    cases[cleanCaseId] = {
      accuracy: clampAccuracy(accuracy),
      decision: typeof decision === 'string' ? decision : null,
      firstClear: true,
      completedAt,
    };
  }

  const rankUp = rankFor(newXp).id !== rankFor(oldXp).id;
  return {
    profile: { xp: newXp, rank: rankFor(newXp).id, cases },
    xpGained: gained,
    rankUp,
  };
}

/**
 * 從 storage 讀取調查員檔案並修復缺欄位；讀不到或損毀回傳空白檔案。
 * storage 只要實作 Web Storage 的 getItem／setItem 即可（測試可傳假物件）。
 * @param {{getItem:Function,setItem:Function}} storage
 * @returns {{xp:number, rank:string, cases:Object}} 合法的 profile
 */
export function loadProfile(storage) {
  let raw = null;
  try {
    raw = storage && typeof storage.getItem === 'function' ? storage.getItem(STORAGE_KEY) : null;
  } catch {
    raw = null;
  }
  if (raw === null || raw === undefined) return createEmptyProfile();

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createEmptyProfile();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyProfile();
  }

  // 修復 xp：非數字或負數歸零。
  let xp = Number(parsed.xp);
  if (!Number.isFinite(xp) || xp < 0) xp = 0;

  // 修復 cases：逐筆補齊欄位；非法項目跳過。
  const cases = {};
  const rawCases = parsed.cases && typeof parsed.cases === 'object' && !Array.isArray(parsed.cases)
    ? parsed.cases
    : {};
  for (const [caseId, record] of Object.entries(rawCases)) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const accuracy = Number(record.accuracy);
    cases[caseId] = {
      accuracy: Number.isFinite(accuracy) ? Math.min(1, Math.max(0, accuracy)) : 0,
      decision: typeof record.decision === 'string' ? record.decision : null,
      firstClear: Boolean(record.firstClear),
      completedAt: typeof record.completedAt === 'string' ? record.completedAt : '',
    };
  }

  // rank 以 xp 為準重新推算，避免存檔內容與階級不一致。
  return { xp, rank: rankFor(xp).id, cases };
}

/**
 * 將調查員檔案寫入 storage。寫入失敗（例如隱私模式）不丟例外，回傳 false。
 * @param {{getItem:Function,setItem:Function}} storage
 * @param {{xp:number, rank:string, cases:Object}} profile
 * @returns {boolean} 是否寫入成功
 */
export function saveProfile(storage, profile) {
  try {
    if (!storage || typeof storage.setItem !== 'function') return false;
    const data = profile && typeof profile === 'object' ? profile : createEmptyProfile();
    storage.setItem(STORAGE_KEY, JSON.stringify({
      xp: Number(data.xp) || 0,
      rank: rankFor(Number(data.xp) || 0).id,
      cases: cloneCases(data.cases),
    }));
    return true;
  } catch {
    return false;
  }
}