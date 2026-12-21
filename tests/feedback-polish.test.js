// tests/feedback-polish.test.js — 結案回饋模型潤飾：提示詞 builder 與事實守衛單元測試
// 執行：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FEEDBACK_POLISH_PERSONA, FEEDBACK_POLISH_MAX_INPUT,
  buildFeedbackPolishMessages, buildFallbackPolish, feedbackToPlainText,
  parseFeedbackText, extractFactTokens, passesFactGuard,
} from '../src/data/feedback-polish.js';

/** 模擬 buildFeedback 輸出的固定回饋（含分數、百分比、主張與文件 id）。 */
const SAMPLE_FEEDBACK = {
  summary: '總分 62 / 100，主張準確率 71%，結案決策「有條件採用」與教官評估「審慎暫緩」不同。',
  note: '本回饋由你的標記、連線、勾選與決策即時組合而成（固定規則，不受模型影響）。',
  sections: [
    {
      title: '主張標記表現',
      items: [
        { text: '6 條主張中標對 5 條（準確率 83%）。', tone: 'info' },
        { text: '✗ c3：你標「來源不支持主張」，正解是「推論跳躍」。來源只量到滿意度。', tone: 'warn' },
        { text: '✓ c1 標為「來源不支持主張」，正確。', tone: 'good' },
      ],
    },
    {
      title: '相同結論、不同證據',
      items: [
        { text: '勾選且確實支持結論：d1《AI 報告摘要》、d2《公開摘要》（每份 5 分）。', tone: 'good' },
        { text: '漏選了能支持結論的證據：d3《原始文獻》。', tone: 'info' },
      ],
    },
  ],
};

const ORIGINAL_TEXT = feedbackToPlainText(SAMPLE_FEEDBACK);

/** 結構與事實都不變、只調語氣的理想潤飾輸出（教官口吻）。 */
const GOOD_POLISH = [
  '總分是 62 / 100，主張準確率 71%——嗯，你選了「有條件採用」，但教官的評估是「審慎暫緩」。',
  '【主張標記表現】',
  '- 我看了下來，6 條主張中你標對 5 條（準確率 83%）。',
  '- 這條 c3 可惜了：你標「來源不支持主張」，正解是「推論跳躍」。來源只量到滿意度。',
  '- c1 標為「來源不支持主張」，這題標對了，✓。',
  '【相同結論、不同證據】',
  '- 勾選且確實支持結論的有 d1《AI 報告摘要》、d2《公開摘要》，每份各 5 分。',
  '- 有點漏掉了能支持結論的證據：d3《原始文獻》。',
].join('\n');

/* ---------- 提示詞 builder ---------- */

test('buildFeedbackPolishMessages：系統提示含鐵律字樣（數字、id、繁體中文、不得簡體）', () => {
  const messages = buildFeedbackPolishMessages(SAMPLE_FEEDBACK);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[1].role, 'user');
  for (const keyword of ['鐵律', '只調語氣', '數字', 'id', '繁體中文', '不得出現簡體字', '不得新增、刪除或改寫']) {
    assert.ok(messages[0].content.includes(keyword), `系統提示缺少關鍵約束：${keyword}`);
  }
});

test('buildFeedbackPolishMessages：user 訊息含固定回饋全文與區塊結構', () => {
  const messages = buildFeedbackPolishMessages(SAMPLE_FEEDBACK);
  assert.ok(messages[1].content.includes(ORIGINAL_TEXT));
  assert.ok(messages[1].content.includes('【主張標記表現】'));
});

test('FEEDBACK_POLISH_PERSONA 為繁體中文（無常見簡體殘留字）', () => {
  assert.ok(!/[数证结论语说调们对这时过还让]/.test(FEEDBACK_POLISH_PERSONA));
  assert.ok(FEEDBACK_POLISH_MAX_INPUT > 0);
});

/* ---------- feedbackToPlainText / parseFeedbackText ---------- */

test('feedbackToPlainText：摘要在首行，區塊與條目各佔一行', () => {
  const lines = ORIGINAL_TEXT.split('\n');
  assert.equal(lines[0], SAMPLE_FEEDBACK.summary);
  assert.equal(lines[1], '【主張標記表現】');
  assert.ok(lines[2].startsWith('- 6 條主張中標對 5 條'));
  assert.ok(ORIGINAL_TEXT.includes('【相同結論、不同證據】'));
});

test('parseFeedbackText：合法結構解析回 summary 與 sections', () => {
  const parsed = parseFeedbackText(ORIGINAL_TEXT);
  assert.ok(parsed);
  assert.equal(parsed.summary, SAMPLE_FEEDBACK.summary);
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[0].title, '主張標記表現');
  assert.equal(parsed.sections[0].items.length, 3);
  assert.equal(parsed.sections[1].items[0].includes('d1《AI 報告摘要》'), true);
});

test('parseFeedbackText：空字串、無區塊、條目無歸屬、無法辨識行都回 null 且不 throw', () => {
  assert.equal(parseFeedbackText(''), null);
  assert.equal(parseFeedbackText('   \n  '), null);
  assert.equal(parseFeedbackText('只剩一行摘要'), null); // 沒有區塊
  assert.equal(parseFeedbackText('【區塊】\n- 條目\n任意文字'), null); // 無法辨識的行
  assert.equal(parseFeedbackText('- 沒有標題的條目\n【區塊】\n- 條目'), null);
});

/* ---------- extractFactTokens ---------- */

test('extractFactTokens：抽取數字（含百分比數值）與 id，空輸入回空陣列不 throw', () => {
  const tokens = extractFactTokens('總分 62 / 100，準確率 71%，c3 漏標、d1《摘要》每份 5 分。');
  assert.deepEqual([...tokens.numbers].sort(), ['100', '5', '62', '71']);
  assert.deepEqual(tokens.ids, ['c3', 'd1']);
  assert.deepEqual(extractFactTokens(''), { numbers: [], ids: [] });
  assert.deepEqual(extractFactTokens(null), { numbers: [], ids: [] });
  assert.deepEqual(extractFactTokens(undefined), { numbers: [], ids: [] });
});

/* ---------- 事實守衛 passesFactGuard ---------- */

test('事實守衛：只調語氣、數字與 id 不變的輸出放行', () => {
  assert.equal(passesFactGuard(ORIGINAL_TEXT, GOOD_POLISH), true);
});

test('事實守衛：模型新增／竄改數字（分數 62 變 82）攔截', () => {
  assert.equal(passesFactGuard(ORIGINAL_TEXT, GOOD_POLISH.replace('62 / 100', '82 / 100')), false);
});

test('事實守衛：模型刪除數字（百分比 83% 遺失）攔截', () => {
  assert.equal(passesFactGuard(ORIGINAL_TEXT, GOOD_POLISH.replace('（準確率 83%）', '（準確率不錯）')), false);
});

test('事實守衛：模型改寫證據 id（d1 變 d9）攔截', () => {
  assert.equal(passesFactGuard(ORIGINAL_TEXT, GOOD_POLISH.replace('d1《AI 報告摘要》', 'd9《AI 報告摘要》')), false);
});

test('事實守衛：模型改寫主張 id 並竄改判定（c3 變 c1、✗ 變 ✓）攔截', () => {
  assert.equal(
    passesFactGuard(ORIGINAL_TEXT, GOOD_POLISH.replace('這條 c3 可惜了：', '這條 c1 其實標對了：')),
    false,
  );
});

test('事實守衛：區塊結構跑版（少一個區塊）攔截', () => {
  const droppedSection = ORIGINAL_TEXT.split('【相同結論、不同證據】')[0] + '額外補一句。';
  assert.equal(passesFactGuard(ORIGINAL_TEXT, droppedSection), false);
});

test('事實守衛：條目數不符（少一則條目）攔截', () => {
  const mergedItems = GOOD_POLISH.replace('\n- 有點漏掉了能支持結論的證據：d3《原始文獻》。', '');
  assert.equal(passesFactGuard(ORIGINAL_TEXT, mergedItems), false);
});

test('事實守衛：空輸入不 throw（回 boolean，不成立即降等）', () => {
  assert.doesNotThrow(() => passesFactGuard('', ''));
  assert.equal(passesFactGuard('', ORIGINAL_TEXT), false);
  assert.equal(passesFactGuard(ORIGINAL_TEXT, ''), false);
  assert.doesNotThrow(() => passesFactGuard(null, undefined));
  assert.equal(passesFactGuard(null, undefined), false);
});

/* ---------- buildFallbackPolish ---------- */

test('buildFallbackPolish：原樣回傳固定回饋（source 為 fallback）', () => {
  const result = buildFallbackPolish(SAMPLE_FEEDBACK);
  assert.equal(result.source, 'fallback');
  assert.equal(result.text, feedbackToPlainText(SAMPLE_FEEDBACK));
  // 備援文字必定通過事實守衛（與自己比對）
  assert.equal(passesFactGuard(ORIGINAL_TEXT, result.text), true);
});

test('buildFallbackPolish：空回饋也不 throw，守衛可拒絕其輸出', () => {
  const result = buildFallbackPolish({});
  assert.equal(result.source, 'fallback');
  assert.doesNotThrow(() => passesFactGuard(ORIGINAL_TEXT, result.text));
  assert.equal(passesFactGuard(ORIGINAL_TEXT, result.text), false);
});