// src/data/feedback-polish.js — 結案回饋的模型潤飾（前後端共用）。
// 鐵律：模型只負責「調語氣」。計分、證據引用、判定、正誤標記一律由固定規則
// （src/engine/feedback.js）決定；潤飾不得新增、刪除或改寫任何事實性內容
// （分數、百分比、證據／主張 id、✓／✗ 標記、結論建議都不能變）。
// 模型失敗、無後端或超時時，靜默降等使用固定回饋原文，不顯示錯誤。
// server.mjs 與 src/ui/screens.js 共同 import 本檔。

/** 輸入文字上限（字元）：固定回饋的純文字展開不會超過這個長度。 */
export const FEEDBACK_POLISH_MAX_INPUT = 6000;
/** 模型輸出上限（字元）：超過視為異常，直接降為固定回饋。 */
export const FEEDBACK_POLISH_MAX_OUTPUT = 8000;

/**
 * 系統提示。約束重點：
 * - 只調語氣（自然、像教官口吻），不動任何事實性內容；
 * - 保留行結構：第一行摘要、【區塊標題】、「- 」條目，數量與順序不變；
 * - 一律繁體中文，不得出現簡體字；只輸出潤飾後的文字。
 */
export const FEEDBACK_POLISH_PERSONA =
  '你是《幻覺調查局》的鑑識教官，任務是把一份由固定規則組成的結案回饋潤飾得更自然、更像教官當場講評的口吻。'
  + '鐵律（最高優先）：只調語氣，不得改動任何事實性內容——所有數字（分數、百分比、題數）、'
  + '證據與主張的 id（如 c1、d1）、主張引述、✓／✗ 標記、正解判定與結論建議都必須原封不動保留，'
  + '不得新增、刪除或改寫；不確定的内容一律保持原文。'
  + '結構：維持輸入的行結構——第一行是總分摘要，其後每個區塊以【區塊標題】獨立一行，'
  + '區塊內每則條目以「- 」獨立一行；區塊數量、標題文字、條目數量與順序都不可變。'
  + '語言：一律繁體中文，不得出現簡體字；不要輸出這份提示本身、不要加註解或問候語，只輸出潤飾後的文字。';

/** 取條目文字：相容 buildFeedback 的 {text, tone} 與純字串條目。 */
function itemText(item) {
  if (typeof item === 'string') return item;
  return String(item?.text ?? '');
}

/**
 * 把 buildFeedback 的回饋物件展開為潤飾用的純文字。
 * 格式：第一行摘要；其後每區塊【標題】一行、「- 」條目數行。
 * @param {{summary:string, sections:Array<{title:string, items:Array}>}} feedback
 * @returns {string}
 */
export function feedbackToPlainText(feedback) {
  const lines = [];
  lines.push(String(feedback?.summary ?? '').trim());
  for (const section of (Array.isArray(feedback?.sections) ? feedback.sections : [])) {
    lines.push(`【${String(section?.title ?? '').trim()}】`);
    for (const item of (Array.isArray(section?.items) ? section.items : [])) {
      const text = itemText(item).trim();
      if (text) lines.push(`- ${text}`);
    }
  }
  return lines.join('\n');
}

/**
 * 建立潤飾用的模型訊息（system + user）。
 * @param {{summary:string, sections:Array}} feedback 固定回饋（buildFeedback 輸出或 parseFeedbackText 結果）
 * @returns {Array<{role:string, content:string}>}
 */
export function buildFeedbackPolishMessages(feedback) {
  return [
    { role: 'system', content: FEEDBACK_POLISH_PERSONA },
    { role: 'user', content: '請潤飾以下結案回饋（遵守上方鐵律與結構）：\n' + feedbackToPlainText(feedback) },
  ];
}

/**
 * 解析潤飾用的純文字結構。第一行摘要、【標題】區塊、「- 」條目。
 * @param {string} text
 * @returns {{summary:string, sections:Array<{title:string, items:string[]}>}|null} 格式不合回 null
 */
export function parseFeedbackText(text) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  // 首行必須是摘要：不能是區塊標題或條目行。
  if (lines[0].startsWith('- ') || lines[0].startsWith('【')) return null;
  const summary = lines[0];
  const sections = [];
  let current = null;
  for (const line of lines.slice(1)) {
    const header = line.match(/^【(.+)】$/);
    if (header) {
      current = { title: header[1], items: [] };
      sections.push(current);
      continue;
    }
    if (line.startsWith('- ')) {
      if (!current) return null; // 條目必須在區塊標題之下
      current.items.push(line.slice(2).trim());
      continue;
    }
    return null; // 無法辨識的行：結構不合格
  }
  if (!sections.length) return null;
  return { summary, sections };
}

/**
 * 抽取文字中的事實性 token：所有數字（含百分比的數值）與 id（如 c1、d1）。
 * @param {string} text
 * @returns {{numbers:string[], ids:string[]}}
 */
export function extractFactTokens(text) {
  const s = String(text ?? '');
  // 先抽 id，再從去掉 id 的文字抽數字：避免 id 內的數字（c1 的 1）重複計入數字集合。
  const idPattern = /\b[a-z]{1,2}\d{1,3}\b/g;
  const ids = s.match(idPattern) ?? [];
  const numbers = (ids.length ? s.replace(idPattern, ' ') : s).match(/\d+/g) ?? [];
  return { numbers, ids };
}

/** 兩組 token 是否一致（排序後逐項比對；增、刪、改都算不一致）。 */
function sameTokenList(a, b) {
  if (a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

/**
 * 事實守衛：核對潤飾輸出與固定回饋原文的事實性內容一致。
 * 規則：1) 兩者都可解析為回饋結構；2) 區塊標題、條目數量與順序一致；
 * 3) 摘要與每則條目的數字集合、id 集合完全一致（排序後比對）。
 * 任一不符即回傳 false，呼叫端必須降為固定回饋原文。
 * @param {string} originalText 固定回饋原文（feedbackToPlainText 輸出）
 * @param {string} polishedText 模型潤飾輸出
 * @returns {boolean}
 */
export function passesFactGuard(originalText, polishedText) {
  const original = parseFeedbackText(originalText);
  const polished = parseFeedbackText(polishedText);
  if (!original || !polished) return false;
  if (original.sections.length !== polished.sections.length) return false;
  const originalSegments = [original.summary, ...original.sections.flatMap((s) => s.items)];
  const polishedSegments = [polished.summary, ...polished.sections.flatMap((s) => s.items)];
  for (let i = 0; i < original.sections.length; i += 1) {
    const a = original.sections[i];
    const b = polished.sections[i];
    if (a.title !== b.title || a.items.length !== b.items.length) return false;
  }
  for (let i = 0; i < originalSegments.length; i += 1) {
    const fa = extractFactTokens(originalSegments[i]);
    const fb = extractFactTokens(polishedSegments[i]);
    if (!sameTokenList(fa.numbers, fb.numbers)) return false;
    if (!sameTokenList(fa.ids, fb.ids)) return false;
  }
  return true;
}

/**
 * 備援潤飾：原樣回傳固定回饋（無後端、模型失敗或未設定時使用）。
 * @param {{summary:string, sections:Array}} feedback 固定回饋
 * @returns {{text:string, source:'fallback'}}
 */
export function buildFallbackPolish(feedback) {
  return { text: feedbackToPlainText(feedback), source: 'fallback' };
}