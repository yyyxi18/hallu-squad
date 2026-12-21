// src/engine/state.js — 遊戲狀態機與存檔（localStorage）
// 職責：定義狀態結構、建立初始狀態、讀寫 localStorage、提供常數。

export const SAVE_KEY = 'hallucination-investigation-v1';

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

// 結案決策三選項
export const DECISIONS = [
  { id: 'adopt', label: '採用', desc: '直接採購這套 AI 學習系統。' },
  { id: 'conditional', label: '條件式採用', desc: '先小規模試行、要求補件與定期複檢，再決定全面採購。' },
  { id: 'hold', label: '暫緩採用', desc: '證據不足，要求更多資料後再評估。' },
];

/** 建立初始狀態（全新開始） */
export function createInitialState() {
  return {
    phase: 'title',        // title | briefing | investigate | followup | decision | results | ending
    scene: 'hub',          // hub | school | archive
    view: 'scene',         // 調查階段視圖：scene | board | report
    marks: {},             // claimId -> 標記（VERDICT_IDS 之一）
    boardClaims: [],       // 已上證據板的主張 id
    boardDocs: [],         // 已上證據板的文件 id
    links: [],             // { a, b, rel }，a/b 為卡片 id（claim 或 doc）
    collectedDocs: [],     // 已取得的文件 id
    clues: [],             // 已獲得的線索文字
    usedDialogues: [],     // 已用過的 NPC 對話 id
    followUpAnswers: {},   // claimId -> { choice, correct }
    decision: null,        // adopt | conditional | hold
    evidencePicks: [],     // 結案時勾選的支持證據文件 id
    hintsUsed: 0,          // 已索取的教官提示數
    interviewHistory: [],  // 四人圓桌訪談對話紀錄（{speaker,name,text,source}）
    started: false,        // 是否已接案（供繼續遊戲判斷）
  };
}

/** 從 localStorage 讀取狀態；讀不到或損毀則回傳 null */
export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // 與初始狀態合併，避免舊存檔缺欄位
    return Object.assign(createInitialState(), parsed);
  } catch {
    return null;
  }
}

/** 儲存目前狀態 */
export function saveState(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // 存檔失敗不阻斷遊戲（例如隱私模式）
  }
}

/** 清除存檔 */
export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* 忽略 */
  }
}