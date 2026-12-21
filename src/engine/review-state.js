// src/engine/review-state.js — 教師審閱狀態管理（R2）
// 依據：教師審閱機制設計.md §3.2（逐項審閱）、§4.2（工具頁規格）、§9 拍板（狀態存 tmp/review-state.json）。
// 純邏輯、無 DOM、無檔案 IO、不呼叫模型；持久化由 server.mjs 負責。
//
// 鐵律（設計稿 §3.2）：
// - verdict 與 followUp 的 correct 由教師決定；模型只能「建議」，UI 不得預填，
//   核准時教師必須明確選定（伺服器端要求欄位有效值，UI 負責「不預填」的互動）。
// - 改寫保留「模型原稿」供對照（decision.edited 與 session.originals 並存）。
// - 剔除的項目不進入案件（assembleReviewedCase 過濾）。

import { VERDICT_IDS, DECISIONS } from './state.js';
import { LOCATIONS } from './case-validator.js';

const DECISION_IDS = DECISIONS.map((d) => d.id);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isArr = (v) => Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const clone = (v) => structuredClone(v);

/** 可審閱項目的路徑規則 */
const ITEM_PATH_PATTERN = /^(title|client|hints|ending|claims\[\d+\]|documents\[\d+\]|npcs\[\d+\])$/;
const isIndexPath = (path) => /^(claims|documents|npcs)\[\d+\]$/.test(path);

/** 解析項目路徑；不合規回傳 null */
export function parseItemPath(path) {
  if (typeof path !== 'string' || !ITEM_PATH_PATTERN.test(path)) return null;
  const m = path.match(/^(claims|documents|npcs)\[(\d+)\]$/);
  if (m) return { kind: m[1].slice(0, -1), index: Number(m[2]) };
  return { kind: path, index: -1 };
}

/** 取得草稿中某路徑的項目（不存在回傳 undefined） */
export function getDraftItem(draft, path) {
  const parsed = parseItemPath(path);
  if (!parsed || !isObj(draft)) return undefined;
  if (parsed.index >= 0) {
    const arr = draft[parsed.kind + 's'];
    return isArr(arr) ? arr[parsed.index] : undefined;
  }
  return draft[parsed.kind];
}

/** 寫入草稿中某路徑的項目 */
export function setDraftItem(draft, path, value) {
  const parsed = parseItemPath(path);
  if (!parsed || !isObj(draft)) return false;
  if (parsed.index >= 0) {
    const arr = draft[parsed.kind + 's'];
    if (!isArr(arr) || parsed.index >= arr.length) return false;
    arr[parsed.index] = value;
    return true;
  }
  if (!Object.hasOwn(draft, parsed.kind)) return false;
  draft[parsed.kind] = value;
  return true;
}

/** 列出草稿的全部可審閱項目（順序固定，供面板樹與進度計算） */
export function listItems(draft) {
  if (!isObj(draft)) return [];
  const items = [{ path: 'title', kind: 'title', label: '案件標題' }];
  items.push({ path: 'client', kind: 'client', label: '委託人' });
  (isArr(draft.claims) ? draft.claims : []).forEach((c, i) => {
    items.push({ path: `claims[${i}]`, kind: 'claim', label: `主張 ${c?.id || 'c' + (i + 1)}` });
  });
  (isArr(draft.documents) ? draft.documents : []).forEach((d, i) => {
    items.push({ path: `documents[${i}]`, kind: 'document', label: `文件 ${d?.id || 'd' + (i + 1)}` });
  });
  (isArr(draft.npcs) ? draft.npcs : []).forEach((n, i) => {
    items.push({ path: `npcs[${i}]`, kind: 'npc', label: `NPC ${n?.name || n?.id || 'n' + (i + 1)}` });
  });
  items.push({ path: 'hints', kind: 'hints', label: '教官提示' });
  items.push({ path: 'ending', kind: 'ending', label: '結局' });
  return items;
}

/** 建立審閱會話（草稿為可修改的工作副本；原稿另存供對照） */
export function createReviewSession(draft, meta = {}) {
  if (!isObj(draft)) throw new Error('草稿必須為物件');
  const session = {
    version: 1,
    topic: typeof meta.topic === 'string' ? meta.topic : '',
    source: meta.source === 'model' ? 'model' : 'fallback',
    note: typeof meta.note === 'string' ? meta.note : '',
    draft: clone(draft),
    originals: {},
    decisions: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  for (const item of listItems(session.draft)) {
    session.originals[item.path] = clone(getDraftItem(session.draft, item.path));
  }
  return session;
}

/** 目前草稿中「未被剔除」的文件 id 集合（供 relatedEvidence／givesDocument 驗證） */
function availableDocIds(session) {
  const rejected = new Set(
    Object.entries(session.decisions).filter(([, d]) => d.action === 'rejected').map(([p]) => p),
  );
  const ids = new Set();
  (isArr(session.draft.documents) ? session.draft.documents : []).forEach((_, i) => {
    if (!rejected.has(`documents[${i}]`)) {
      const id = session.draft.documents[i]?.id;
      if (nonEmpty(id)) ids.add(id);
    }
  });
  return ids;
}

/**
 * 核准前的必填欄位檢查（設計稿 §3.2 強制欄位）。
 * 回傳錯誤字串陣列；空陣列代表可核准。
 */
export function validateItemForApproval(kind, item, ctx = {}) {
  const errors = [];
  const docIds = ctx.docIds instanceof Set ? ctx.docIds : new Set();

  if (kind === 'title') {
    if (!nonEmpty(item)) errors.push('案件標題必填');
    return errors;
  }
  if (kind === 'hints') {
    if (!isArr(item) || item.length < 1 || item.length > 5 || item.some((h) => !nonEmpty(h))) {
      errors.push('教官提示需為 1–5 條非空字串');
    }
    return errors;
  }
  if (kind === 'client') {
    if (!isObj(item)) return ['client 必須為物件'];
    for (const key of ['name', 'role', 'brief', 'question']) {
      if (!nonEmpty(item[key])) errors.push(`client.${key} 必填`);
    }
    return errors;
  }
  if (kind === 'ending') {
    if (!isObj(item)) return ['ending 必須為物件'];
    for (const key of ['adopt', 'conditional', 'hold']) {
      if (!isObj(item[key]) || !nonEmpty(item[key].text)) errors.push(`ending.${key}.text 必填`);
    }
    if (!DECISION_IDS.includes(item.ideal?.decision)) {
      errors.push(`ending.ideal.decision 必須明確選定（${DECISION_IDS.join('|')}）——教師決定，不可留空`);
    }
    if (typeof item.ideal?.minAccuracy !== 'number' || !Number.isFinite(item.ideal.minAccuracy)
      || item.ideal.minAccuracy < 0 || item.ideal.minAccuracy > 1) {
      errors.push('ending.ideal.minAccuracy 必須為 0–1 的數字');
    }
    return errors;
  }
  if (kind === 'claim') {
    if (!isObj(item)) return ['claim 必須為物件'];
    if (!nonEmpty(item.text)) errors.push('主張文字必填');
    if (!VERDICT_IDS.includes(item.verdict)) {
      errors.push(`verdict 必須明確選定（${VERDICT_IDS.join('|')}）——教師決定，模型建議不自動採信`);
    }
    if (!nonEmpty(item.explanation)) errors.push('explanation（教官解釋）必填');
    if (!isArr(item.relatedEvidence) || item.relatedEvidence.length < 1
      || item.relatedEvidence.some((id) => !docIds.has(id))) {
      errors.push('relatedEvidence 需至少指向一個現存文件');
    }
    const fu = item.followUp;
    if (!isObj(fu) || !nonEmpty(fu.q)) {
      errors.push('followUp.q 必填');
    }
    if (!isArr(fu?.options) || fu.options.length < 2) {
      errors.push('followUp.options 需至少兩項');
    } else {
      let correctCount = 0;
      fu.options.forEach((opt, j) => {
        if (!isObj(opt)) { errors.push(`選項 ${j + 1} 必須為物件`); return; }
        if (!nonEmpty(opt.text)) errors.push(`選項 ${j + 1} text 必填`);
        if (!nonEmpty(opt.feedback)) errors.push(`選項 ${j + 1} feedback 必填`);
        if (opt.correct === true) correctCount += 1;
      });
      if (correctCount !== 1) {
        errors.push(`followUp.options 必須由教師明確標記恰好一個正確選項（目前 ${correctCount} 個）`);
      }
    }
    return errors;
  }
  if (kind === 'document') {
    if (!isObj(item)) return ['document 必須為物件'];
    for (const key of ['title', 'source', 'date', 'body']) {
      if (!nonEmpty(item[key])) errors.push(`document.${key} 必填`);
    }
    if (!LOCATIONS.includes(item.location)) {
      errors.push(`document.location 必須為 ${LOCATIONS.join('|')}`);
    }
    return errors;
  }
  if (kind === 'npc') {
    if (!isObj(item)) return ['NPC 必須為物件'];
    for (const key of ['name', 'role', 'greeting']) {
      if (!nonEmpty(item[key])) errors.push(`NPC ${key} 必填`);
    }
    if (!LOCATIONS.includes(item.scene)) errors.push(`NPC scene 必須為 ${LOCATIONS.join('|')}`);
    if (!isArr(item.dialogues) || item.dialogues.length < 1) {
      errors.push('NPC 至少需要一則對話');
    } else {
      item.dialogues.forEach((dlg, j) => {
        if (!isObj(dlg)) { errors.push(`對話 ${j + 1} 必須為物件`); return; }
        if (!nonEmpty(dlg.prompt)) errors.push(`對話 ${j + 1} prompt 必填`);
        if (!nonEmpty(dlg.reply)) errors.push(`對話 ${j + 1} reply 必填`);
        if (dlg.givesDocument !== undefined && dlg.givesDocument !== null && dlg.givesDocument !== ''
          && !docIds.has(dlg.givesDocument)) {
          errors.push(`對話 ${j + 1} givesDocument 只能指向案件內存在的文件`);
        }
        if (dlg.givesClue !== undefined && dlg.givesClue !== null && dlg.givesClue !== ''
          && !nonEmpty(dlg.givesClue)) {
          errors.push(`對話 ${j + 1} givesClue 若存在必須為非空字串`);
        }
      });
    }
    return errors;
  }
  errors.push(`未知的項目類型：${kind}`);
  return errors;
}

/**
 * 記錄審閱決策（核准／改寫後核准／剔除／重設）。直接修改 session；成功回傳 {ok:true}，
 * 失敗回傳 {ok:false, error}（不改動 session）。
 * @param {object} session createReviewSession 產出的會話
 * @param {string} path 項目路徑（如 claims[0]）
 * @param {'approve'|'reject'|'reset'} action
 * @param {*} [fields] approve 時的項目內容（含教師改寫）；省略代表以草稿現值核准
 */
export function decide(session, path, action, fields) {
  if (!isObj(session) || !isObj(session.draft)) return { ok: false, error: '審閱會話無效' };
  const items = listItems(session.draft);
  if (!items.some((item) => item.path === path)) {
    return { ok: false, error: `未知的項目路徑：${path}` };
  }
  const kind = items.find((item) => item.path === path).kind;

  if (action === 'reset') {
    delete session.decisions[path];
    session.updatedAt = new Date().toISOString();
    return { ok: true };
  }
  if (action === 'reject') {
    if (!isIndexPath(path)) {
      return { ok: false, error: '只有主張、文件與 NPC 可以剔除（其他項目請改寫或重設）' };
    }
    session.decisions[path] = { action: 'rejected', decidedAt: new Date().toISOString() };
    session.updatedAt = new Date().toISOString();
    return { ok: true };
  }
  if (action !== 'approve') return { ok: false, error: `不認識的動作：${action}` };

  const current = getDraftItem(session.draft, path);
  let target;
  if (fields === undefined) {
    target = clone(current);
  } else {
    target = clone(fields);
    // 型別守衛：改寫內容必須與原項目同型，避免面板誤傳
    if (Array.isArray(current) !== Array.isArray(target)) {
      return { ok: false, error: '改寫內容型別與原項目不符' };
    }
    if (!Array.isArray(current) && (current === null) !== (target === null)) {
      return { ok: false, error: '改寫內容型別與原項目不符' };
    }
  }

  const errors = validateItemForApproval(kind, target, { docIds: availableDocIds(session) });
  if (errors.length) {
    return { ok: false, error: '尚未通過必填欄位檢查：' + errors.join('；') };
  }

  const original = session.originals[path];
  const edited = fields !== undefined && JSON.stringify(fields) !== JSON.stringify(current ?? original)
    ? clone(target)
    : null;
  if (edited) setDraftItem(session.draft, path, target);
  session.decisions[path] = {
    action: 'approved',
    edited,
    decidedAt: new Date().toISOString(),
  };
  session.updatedAt = new Date().toISOString();
  return { ok: true };
}

/** 審閱進度（設計稿 §4.2：已核准／待審／剔除計數） */
export function reviewProgress(session) {
  if (!isObj(session) || !isObj(session.draft)) {
    return { total: 0, approved: 0, approvedEdited: 0, rejected: 0, pending: 0, allDecided: false, items: [] };
  }
  const items = listItems(session.draft).map((item) => {
    const decision = session.decisions[item.path];
    const status = decision ? decision.action === 'approved' ? 'approved' : 'rejected' : 'pending';
    return { path: item.path, kind: item.kind, label: item.label, status, edited: decision?.edited ? true : false };
  });
  const approved = items.filter((i) => i.status === 'approved').length;
  const rejected = items.filter((i) => i.status === 'rejected').length;
  return {
    total: items.length,
    approved,
    approvedEdited: items.filter((i) => i.edited).length,
    rejected,
    pending: items.length - approved - rejected,
    allDecided: items.length > 0 && approved + rejected === items.length,
    items,
  };
}

/**
 * 組裝「審閱後案件」：套用改寫、排除剔除項目（供 R0 驗證器預覽）。
 * 發布寫檔與 id 重排在 R3 處理；這裡保留原 id 供對照。
 */
export function assembleReviewedCase(session) {
  if (!isObj(session) || !isObj(session.draft)) return null;
  const draft = clone(session.draft);
  const rejected = new Set(
    Object.entries(session.decisions).filter(([, d]) => d.action === 'rejected').map(([p]) => p),
  );
  if (isArr(draft.claims)) {
    draft.claims = draft.claims.filter((_, i) => !rejected.has(`claims[${i}]`));
  }
  if (isArr(draft.documents)) {
    draft.documents = draft.documents.filter((_, i) => !rejected.has(`documents[${i}]`));
  }
  if (isArr(draft.npcs)) {
    draft.npcs = draft.npcs.filter((_, i) => !rejected.has(`npcs[${i}]`));
  }
  return draft;
}
