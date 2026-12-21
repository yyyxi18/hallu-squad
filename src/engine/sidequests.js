// src/engine/sidequests.js — §8 支線任務進度邏輯（純函數、可單元測試）。
//
// 支線完成狀態獨立儲存（與 profile、案件存檔不同鍵），跨案件共用。
// 獎勵（技能經驗）由 UI 透過 ctx.awardSkill 寫入 profile；本模組只負責
// 記錄「哪些支線已完成、何時完成」，不處理經驗給付，職責單純。

export const SIDEQUEST_STORAGE_KEY = 'hallucination-investigation-v1:sidequests';

/** 建立空的支線進度：completed 為 { 支線id: 完成時間戳 }。 */
export function createEmptySideQuestProgress() {
  return { completed: {} };
}

/**
 * 從 storage 讀取支線進度；無存檔或內容損毀時回傳空進度（不擲錯）。
 * @param {Storage} storage
 * @returns {{completed: Object<string,string>}}
 */
export function loadSideQuestProgress(storage) {
  try {
    const raw = storage && storage.getItem(SIDEQUEST_STORAGE_KEY);
    if (!raw) return createEmptySideQuestProgress();
    const parsed = JSON.parse(raw);
    const completed = (parsed && typeof parsed === 'object' && parsed.completed
      && typeof parsed.completed === 'object')
      ? parsed.completed
      : {};
    return { completed };
  } catch {
    return createEmptySideQuestProgress();
  }
}

/** 將支線進度寫入 storage。 */
export function saveSideQuestProgress(storage, progress) {
  if (!storage) return;
  storage.setItem(SIDEQUEST_STORAGE_KEY, JSON.stringify(progress));
}

/** 判斷某支線是否已完成。 */
export function isSideQuestCompleted(progress, questId) {
  return Boolean(progress && progress.completed && progress.completed[questId]);
}

/**
 * 標記某支線完成，回傳新的進度物件（不可變更新）。
 * 若已完成則原樣回傳，不覆寫首次完成時間（防重複記帳）。
 * @param {{completed: Object<string,string>}} progress
 * @param {string} questId
 * @param {string} [now] ISO 時間戳
 */
export function completeSideQuest(progress, questId, now) {
  if (isSideQuestCompleted(progress, questId)) return progress;
  const stamp = now || new Date().toISOString();
  return { completed: Object.assign({}, progress.completed, { [questId]: stamp }) };
}

/** 已完成支線數量。 */
export function countCompletedSideQuests(progress) {
  return Object.keys((progress && progress.completed) || {}).length;
}