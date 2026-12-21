// src/engine/forensics.js — Phase A3 鑑識工具：來源追蹤器與內容比對儀（最小可行版）
//
// 設計依據：《遊戲內容場景配置.md》§5——「工具應提供查證所需資訊，而非直接替玩家判斷答案。」
// 本模組為純函式：無 DOM、無模型呼叫、不改遊戲狀態與計分。
// 所有回報項目的 severity 一律為 'hint'（提示），不含「正確／錯誤」判定。
//
// 欄位依據（src/data/schema.md 與 case001／case006 實測）：
//   claim：{ id, text, verdict, relatedEvidence: [docId...] }
//   document：{ id, title, source, date: "YYYY-MM", location, body, note? }
// claim 沒有結構化的「引用來源」欄位，來源線索由 text 中以《書名號》引用的文獻、
// 年份與「姓名＋頭銜」的作者名抽取；欄位缺失時跳過該檢查，不報錯。

/** 提示類型與中文標籤（UI 分群用）。 */
export const FORENSIC_FINDING_TYPES = {
  'source-not-found': '查無來源',
  'date-anomaly': '時效矛盾',
  'metadata-mismatch': '作者／出處不符',
};

/** 分群顯示順序（UI 與回報排序共用）。 */
export const FORENSIC_TYPE_ORDER = ['source-not-found', 'date-anomaly', 'metadata-mismatch'];

/** 去除空白與書名號／引號，供比對用。 */
function normalize(value) {
  return String(value ?? '').replace(/[\s《》「」『』"'’]/g, '');
}

/** 從文字抽取《書名號》引用的文獻標題（去空白後的比對核心）。 */
function extractQuotedTitles(text) {
  const out = [];
  const re = /《([^《》]+)》/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const core = normalize(m[1]);
    if (core) out.push({ raw: m[1].trim(), core });
  }
  return out;
}

/** 從字串抽取西元年份（1900–2099）；取不到回傳 null。 */
function yearFromDate(value) {
  if (typeof value !== 'string') return null;
  const m = value.match(/(?:19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}

/** 從主張文字抽取所有年份（去重、升冪）。 */
function extractYears(text) {
  const years = new Set();
  const re = /(?:19|20)\d{2}/g;
  let m;
  while ((m = re.exec(text)) !== null) years.add(Number(m[0]));
  return [...years].sort((a, b) => a - b);
}

/** 從主張文字抽取「姓名＋頭銜」形式的作者名（如「徐紀雅教授」→「徐紀雅」）。 */
function extractAuthors(text) {
  const authors = new Set();
  const re = /([\u4e00-\u9fff]{2,4})(教授|老師|博士|研究員)/g;
  let m;
  while ((m = re.exec(text)) !== null) authors.add(m[1]);
  return [...authors];
}

/**
 * 來源追蹤器：比對 claim 引用的來源與文件後設資料，產生查證提示。
 *
 * 檢查內容（全部為提示，不判定對錯）：
 * - source-not-found：主張以《書名號》引用的文獻在文件中找不到對應標題，
 *   或 relatedEvidence 引用了不存在的文件 id——疑似捏造來源，建議實際檢索確認。
 * - date-anomaly：主張提到某年份，但關聯文件的日期晚於該年份——時效對不上。
 * - metadata-mismatch：主張提到的作者，在關聯文件的出處／標題欄中找不到——後設資料不一致。
 *
 * 比對規則（刻意保持簡單、可預期的提示型邏輯）：
 * - 文獻標題只與文件 title 做雙向包含比對（不掃 body），避免把「檢索紀錄」之類
 *   提到文獻名稱的文件誤認為來源本身。
 * - 年份取主張文字中的最大年份與文件日期年份比較，僅在文件年份「嚴格晚於」時提示。
 * - 任何欄位缺失（無 text、無 relatedEvidence、文件無 source／date 等）都跳過該檢查。
 *
 * @param {object|null} claim 案件主張（可為 null／缺欄位）
 * @param {Array|null} documents 案件文件清單（可為 null）
 * @returns {Array<{type: string, severity: 'hint', message: string, docId?: string}>}
 */
export function traceSource(claim, documents) {
  const findings = [];
  if (!claim || typeof claim !== 'object') return findings;

  const claimText = typeof claim.text === 'string' ? claim.text : '';
  const docs = Array.isArray(documents)
    ? documents.filter((d) => d && typeof d === 'object')
    : [];

  // 主張引用的文件 id（可能是懸空引用）。
  const relatedIds = Array.isArray(claim.relatedEvidence) ? claim.relatedEvidence : [];

  // ---- 1. 懸空引用：relatedEvidence 指向不存在的文件 ----
  const docById = new Map();
  for (const d of docs) {
    if (typeof d.id === 'string') docById.set(d.id, d);
  }
  for (const id of relatedIds) {
    if (typeof id !== 'string') continue;
    if (!docById.has(id)) {
      findings.push({
        type: 'source-not-found',
        severity: 'hint',
        message: `主張引用的文件「${id}」在可調閱文件中不存在，疑似捏造的參照；建議到中央資料庫實際檢索確認。`,
      });
    }
  }

  // ---- 2. 《書名號》引用的文獻標題比對 ----
  const matchedDocs = []; // 標題有匹配到的文件（來源候選）
  const seenMatched = new Set();
  for (const t of extractQuotedTitles(claimText)) {
    const hit = docs.find((d) => {
      if (typeof d.title !== 'string' || !normalize(d.title)) return false;
      const docTitle = normalize(d.title);
      return docTitle.includes(t.core) || t.core.includes(docTitle);
    });
    if (hit) {
      if (!seenMatched.has(hit.id)) {
        seenMatched.add(hit.id);
        matchedDocs.push(hit);
      }
    } else {
      findings.push({
        type: 'source-not-found',
        severity: 'hint',
        message: `主張引用《${t.raw}》，但可調閱文件中找不到對應的文獻標題；查無來源不一定代表捏造，仍須實際檢索並留下檢索紀錄。`,
      });
    }
  }

  // ---- 3. 待檢查後設資料的文件：relatedEvidence（存在的）＋標題匹配到的 ----
  const inspectDocs = [];
  const seenInspect = new Set();
  const pushInspect = (d) => {
    if (d && typeof d.id === 'string' && !seenInspect.has(d.id)) {
      seenInspect.add(d.id);
      inspectDocs.push(d);
    }
  };
  for (const id of relatedIds) pushInspect(docById.get(id));
  for (const d of matchedDocs) pushInspect(d);

  // ---- 4. date-anomaly：文件日期晚於主張所述年份 ----
  const claimYears = extractYears(claimText);
  if (claimYears.length) {
    const maxYear = claimYears[claimYears.length - 1];
    for (const d of inspectDocs) {
      const docYear = yearFromDate(d.date);
      if (docYear === null) continue; // 文件無日期：跳過
      if (docYear > maxYear) {
        findings.push({
          type: 'date-anomaly',
          severity: 'hint',
          docId: typeof d.id === 'string' ? d.id : undefined,
          message: `主張提到 ${maxYear} 年的資料，但文件《${d.title || d.id}》的日期是 ${d.date}，文件晚於主張所述時間，時效對不上；確認這份文件是否真是主張引用的來源。`,
        });
      }
    }
  }

  // ---- 5. metadata-mismatch：主張提到的作者在文件出處／標題中找不到 ----
  const authors = extractAuthors(claimText);
  if (authors.length) {
    for (const author of authors) {
      for (const d of inspectDocs) {
        const hay = normalize(`${d.source ?? ''}${d.title ?? ''}`);
        if (!hay) continue; // 文件無任何後設資料：跳過
        if (!hay.includes(author)) {
          findings.push({
            type: 'metadata-mismatch',
            severity: 'hint',
            docId: typeof d.id === 'string' ? d.id : undefined,
            message: `主張提到「${author}」，但文件《${d.title || d.id}》的出處／標題欄未出現這個名字，後設資料對不上；引用之前先確認作者是誰、由誰發布。`,
          });
        }
      }
    }
  }

  // 依類型順序穩定排序，方便 UI 分群與測試比對。
  findings.sort((a, b) => {
    const ia = FORENSIC_TYPE_ORDER.indexOf(a.type);
    const ib = FORENSIC_TYPE_ORDER.indexOf(b.type);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  return findings;
}

/**
 * 文字切詞：中文以雙字詞組（相鄰兩字）、英文與數字以單字（小寫）。
 * 標點與空白視為切詞邊界。
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const tokens = [];
  const cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
  let m;
  while ((m = cjk.exec(text)) !== null) {
    const run = m[0];
    if (run.length === 1) {
      tokens.push(run);
    } else {
      for (let i = 0; i + 1 < run.length; i += 1) tokens.push(run.slice(i, i + 2));
    }
  }
  const latin = /[A-Za-z0-9]{2,}/g;
  while ((m = latin.exec(text)) !== null) tokens.push(m[0].toLowerCase());
  return tokens;
}

/**
 * 內容比對儀：計算主張原文與原始文件的重疊片段與比例。
 *
 * - 中文以雙字詞組、英文以單字（含數字）切詞；標點不進詞。
 * - shared：主張端出現、且文件端也出現的詞（依主張端順序、去重）。
 * - ratio：shared 詞數／主張端去重詞數；主張端無詞時為 0。
 *   這是「主張用詞有多少落在文件裡」的粗估比例，供玩家快速掃描，不是相似度判定。
 *
 * @param {string|null} claimText AI 報告主張原文
 * @param {string|null} documentText 原始文件內文
 * @returns {{shared: string[], ratio: number}}
 */
export function compareContent(claimText, documentText) {
  const claimTokens = tokenize(claimText);
  const docSet = new Set(tokenize(documentText));
  const seen = new Set();
  const shared = [];
  for (const t of claimTokens) {
    if (docSet.has(t) && !seen.has(t)) {
      seen.add(t);
      shared.push(t);
    }
  }
  // 主張端用了、但文件完全沒出現的用詞（去重、保留主張端順序）。
  // 供「邏輯推理」能力（§9.5 數據分析線 Lv2）提示玩家追問落差。
  const seenOnly = new Set();
  const claimOnly = [];
  for (const t of claimTokens) {
    if (!docSet.has(t) && !seenOnly.has(t)) {
      seenOnly.add(t);
      claimOnly.push(t);
    }
  }
  const ratio = claimTokens.length === 0 ? 0 : shared.length / claimTokens.length;
  return { shared, claimOnly, ratio };
}