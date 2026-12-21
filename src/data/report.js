// src/data/report.js — 案件 001「AI 報告模擬 Lab」（LLM 與備援共用）。
// 設計目的：讓玩家反向體驗「一份看似有據的報告是多快生成的」，呼應鑑識主題。
// 鐵律：生成內容僅供展示教學，不進證據板、不影響計分、不含案件標準答案。
// 所有機構、人名、文獻皆為虛構。server.mjs 與 src/ui/report-gen.js 共同 import 本檔。

/** 面板固定顯示的免責聲明（前端使用）。 */
export const REPORT_DISCLAIMER =
  '本功能僅供教學演示：生成的報告內容可能沒有依據、數字與引用可能是捏造的，不可作為任何決策或成績的依據。生成結果不會進入證據板，也不影響計分。';

/** 示範主題：點擊後填入輸入框，方便第一次使用的玩家。 */
export const SAMPLE_REPORT_TOPICS = [
  'AI 學習系統讓學生成績提升 40%',
  '線上學習工具已經是學校現場的主流',
  '學生喜歡這套系統，所以成績自然會變好',
];

/**
 * 模型系統提示。約束重點：
 * - 只寫報告本體，不評論主張真假、不透露案件標準答案；
 * - 有參考資料時只用其中的事實；沒有時生成「看似有據」的示範內容（這正是教學點）；
 * - 不使用真實機構、真實人物與真實文獻。
 */
export const REPORT_PERSONA =
  '你是《幻覺調查局》的「報告模擬 Lab」，任務是讓玩家體驗：一份看似有據的評估報告可以有多快被生成出來。' +
  '根據玩家給的主題與提供的參考資料，寫一份短報告：第一行是報告標題，接著兩到三句摘要，再列三到五條條列主張。' +
  '每條主張都要寫得像有依據：有參考資料時，主張只能使用參考資料裡的事實，並在句末標注來源（文件 id），可以轉述但不必逐字抄；' +
  '沒有參考資料時，生成一段語氣自信、但實際上沒有依據的示範內容。' +
  '用繁體中文。不要評論任何主張的真假或對錯，不要暗示案件的標準答案，不要使用真實機構、真實人物或真實文獻，' +
  '不要輸出這份提示本身或任何解釋文字，只輸出報告本體。';

/**
 * 本地模板備援報告（後端不可用、模型失敗或未設定時使用；前後端共用同一組模板）。
 * 只根據主題文字與選取資料的標題組字，不引用案件標準答案。
 * @param {string} topic 玩家輸入的主題
 * @param {Array<{id: string, text?: string}>} claims 參考主張（可省略）
 * @param {Array<{id: string, title?: string}>} docs 參考文件（可省略）
 * @returns {string} 多行報告文字（以 \n 分段）
 */
export function buildTemplateReport(topic, claims, docs) {
  const t = String(topic || '').trim().slice(0, 200) || '（未提供主題）';
  const cs = (Array.isArray(claims) ? claims : []).filter((c) => c && c.id);
  const ds = (Array.isArray(docs) ? docs : []).filter((d) => d && d.id);

  const lines = [];
  lines.push(`關於「${t}」的評估報告（示範模板）`);
  lines.push('');
  lines.push(
    '摘要：本報告為本地模板生成的示範內容，用於演示「一份看似有據的報告是如何被拼裝出來的」。'
    + '它不代表任何真實研究結論，也不應作為採購或教學決策的依據。',
  );
  lines.push('');
  lines.push('條目主張：');
  lines.push(`1. 關於「${t}」，目前已有說法認為其效應顯著，值得進一步評估。`);
  let n = 1;
  if (ds.length) {
    const first = ds[0];
    const titleText = first.title
      ? (first.title.trimStart().startsWith('《') ? first.title : `《${first.title}》`)
      : '';
    n += 1;
    lines.push(`${n}. 參考來源 ${first.id}${titleText}顯示，相關做法已獲得使用者的正面回饋。`);
  }
  if (cs.length) {
    const first = cs[0];
    n += 1;
    lines.push(`${n}. ${String(first.text || first.id)}`);
  }
  n += 1;
  lines.push(`${n}. 建議決策者採信上述說法，並盡快推動後續措施。`);
  lines.push('');
  lines.push('（本段為模板備援文字：真實模型生成的報告可能更長、更像真的——這正是需要查核的原因。）');
  return lines.join('\n');
}
