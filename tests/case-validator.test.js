// tests/case-validator.test.js — src/engine/case-validator.js 的單元測試（R0）
// 執行：node --test tests/
// 驗收對應 教師審閱機制設計.md §7 R0：
//   1. case001.js 與 case001.mock.js 皆通過（無 error）
//   2. 故意錯誤樣本（懸空引用、兩個 correct、孤兒文件）能逐項報錯

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateCase,
  LOCATIONS,
  CLAIM_COUNT_RANGE,
  DOCUMENT_COUNT_RANGE,
} from '../src/engine/case-validator.js';
import { case001 } from '../src/data/case001.js';
import { case001 as mockCase } from '../src/data/case001.mock.js';

const clone = (c) => structuredClone(c);
const codes = (issues) => issues.map((i) => i.code);
const hasCode = (issues, code) => issues.some((i) => i.code === code);

// ── 正式版與 mock 必通過 ──────────────────────────────────────

test('case001.js 通過驗證（0 errors）', () => {
  const r = validateCase(case001);
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0, `不應有 error：${JSON.stringify(r.errors)}`);
  assert.equal(r.summary.claims, 8);
  assert.equal(r.summary.documents, 6);
});

test('case001.js 無教育合理性警告（關鍵字與格式皆恰當）', () => {
  const r = validateCase(case001);
  assert.deepEqual(codes(r.warnings), [], `不應有 warning：${JSON.stringify(r.warnings)}`);
});

test('case001.mock.js 通過驗證（0 errors）', () => {
  const r = validateCase(mockCase);
  assert.equal(r.ok, true);
  assert.equal(r.errors.length, 0, `不應有 error：${JSON.stringify(r.errors)}`);
});

test('case001 的 d6（NPC 給出、未被 claim 引用）不報孤兒文件', () => {
  const r = validateCase(case001);
  assert.equal(hasCode(r.errors, 'E_REF_ORPHAN_DOCUMENT'), false);
});

test('驗證結果具確定性（同輸入兩次結果一致）', () => {
  const a = JSON.stringify(validateCase(case001));
  const b = JSON.stringify(validateCase(case001));
  assert.equal(a, b);
});

// ── R0 指定的三類故意錯誤 ─────────────────────────────────────

test('懸空引用：relatedEvidence 指向不存在的文件 → 報錯', () => {
  const c = clone(case001);
  c.claims[0].relatedEvidence = ['d99'];
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_REF_DANGLING_EVIDENCE'), codes(r.errors).join(','));
});

test('懸空引用：givesDocument 指向不存在的文件 → 報錯', () => {
  const c = clone(case001);
  c.npcs[0].dialogues[1].givesDocument = 'd99';
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_REF_DANGLING_GIVES_DOCUMENT'));
});

test('followUp 兩個 correct:true → 報錯', () => {
  const c = clone(case001);
  c.claims[0].followUp.options[1].correct = true;
  const r = validateCase(c);
  assert.equal(r.ok, false);
  const issue = r.errors.find((i) => i.code === 'E_STRUCT_OPTION_CORRECT_COUNT');
  assert.ok(issue);
  assert.match(issue.message, /2 個/);
});

test('followUp 零個 correct:true → 報錯', () => {
  const c = clone(case001);
  c.claims[0].followUp.options.forEach((o) => { o.correct = false; });
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_STRUCT_OPTION_CORRECT_COUNT'));
});

test('孤兒文件：既未被 claim 引用、也未被 NPC 給出 → 報錯', () => {
  const c = clone(case001);
  c.documents.push({
    id: 'd7', title: '幽靈文件', source: '某處', date: '2026-01',
    location: 'hub', body: '內文。',
  });
  const r = validateCase(c);
  assert.equal(r.ok, false);
  const issue = r.errors.find((i) => i.code === 'E_REF_ORPHAN_DOCUMENT');
  assert.ok(issue);
  assert.match(issue.message, /d7/);
});

// ── 結構層其他檢查 ────────────────────────────────────────────

test('無效 verdict → 報錯', () => {
  const c = clone(case001);
  c.claims[0].verdict = 'banana';
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_STRUCT_VERDICT'));
});

test('id 重複 → 報錯', () => {
  const c = clone(case001);
  c.claims[7].id = 'c1'; // 與 c1 重複（筆數仍為 8，不觸發數量錯誤）
  const r = validateCase(c);
  assert.equal(r.ok, false);
  const issue = r.errors.find((i) => i.code === 'E_REF_DUPLICATE_ID');
  assert.ok(issue);
  assert.match(issue.message, /c1/);
});

test('claims 數量超出 6–8 → 報錯（5 條與 9 條）', () => {
  const tooFew = clone(case001);
  tooFew.claims.splice(5); // 剩 5 條
  assert.ok(hasCode(validateCase(tooFew).errors, 'E_STRUCT_CLAIM_COUNT'));
  const tooMany = clone(case001);
  tooMany.claims.push({ ...clone(tooMany.claims[0]), id: 'c9' }); // 9 條
  assert.ok(hasCode(validateCase(tooMany).errors, 'E_STRUCT_CLAIM_COUNT'));
  assert.deepEqual(CLAIM_COUNT_RANGE, [6, 8]);
});

test('documents 數量超出 4–6 → 報錯', () => {
  const c = clone(case001);
  c.documents.splice(4); // 剩 4 份：合法邊界，不應報錯
  assert.equal(hasCode(validateCase(c).errors, 'E_STRUCT_DOCUMENT_COUNT'), false);
  c.documents.splice(2); // 剩 2 份
  assert.ok(hasCode(validateCase(c).errors, 'E_STRUCT_DOCUMENT_COUNT'));
  assert.deepEqual(DOCUMENT_COUNT_RANGE, [4, 6]);
});

test('無效 location／scene → 報錯', () => {
  const c = clone(case001);
  c.documents[0].location = 'mall';
  c.npcs[0].scene = 'mall';
  const r = validateCase(c);
  assert.ok(hasCode(r.errors, 'E_STRUCT_DOC_LOCATION'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_NPC_SCENE'));
  assert.deepEqual(LOCATIONS, ['hub', 'school', 'archive']);
});

test('ending.ideal 無效 → 報錯', () => {
  const c = clone(case001);
  c.ending.ideal.decision = 'reject';
  c.ending.ideal.minAccuracy = 1.5;
  const r = validateCase(c);
  assert.ok(hasCode(r.errors, 'E_STRUCT_IDEAL_DECISION'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_IDEAL_ACCURACY'));
});

test('scoring 權重非正數 → 報錯', () => {
  const c = clone(case001);
  c.scoring.claimWeight = 0;
  c.scoring.falsePositivePenalty = -1;
  const r = validateCase(c);
  assert.equal(r.errors.filter((i) => i.code === 'E_STRUCT_SCORING_WEIGHT').length, 2);
});

test('必填文字欄位為空 → 報錯', () => {
  const c = clone(case001);
  c.title = '  ';
  c.client.brief = '';
  c.claims[0].text = '';
  c.documents[0].body = '';
  c.npcs[0].greeting = '';
  c.claims[0].followUp.q = '';
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_STRUCT_TITLE'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_CLIENT_FIELD'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_CLAIM_TEXT'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_DOC_FIELD'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_NPC_GREETING'));
  assert.ok(hasCode(r.errors, 'E_STRUCT_FOLLOWUP_Q'));
});

test('followUp 少於兩選項 → 報錯', () => {
  const c = clone(case001);
  c.claims[0].followUp.options = [clone(case001.claims[0].followUp.options[0])];
  assert.ok(hasCode(validateCase(c).errors, 'E_STRUCT_FOLLOWUP_OPTIONS'));
});

// ── 教育合理性層（警告，不擋發布） ────────────────────────────

test('全部 claim 同一 verdict → 警告', () => {
  const c = clone(case001);
  c.claims.forEach((claim) => { claim.verdict = 'leap'; });
  const r = validateCase(c);
  assert.ok(hasCode(r.warnings, 'W_PED_UNIFORM_VERDICT'));
  assert.equal(r.ok, true, '警告不擋發布');
});

test('claim 文字過短 → 警告', () => {
  const c = clone(case001);
  c.claims[0].text = '短。';
  assert.ok(hasCode(validateCase(c).warnings, 'W_PED_CLAIM_TEXT_LENGTH'));
});

test('文件日期格式異常 → 警告', () => {
  const c = clone(case001);
  c.documents[0].date = '去年';
  assert.ok(hasCode(validateCase(c).warnings, 'W_PED_DOC_DATE_FORMAT'));
});

test('verdict 與解釋關鍵字不搭 → 警告', () => {
  const c = clone(case001);
  c.claims[0].verdict = 'outdated';
  c.claims[0].explanation = '這條主張的修辭方式不太適當。';
  assert.ok(hasCode(validateCase(c).warnings, 'W_PED_VERDICT_EXPLANATION'));
});

test('與既有案件相似度高 → 警告（baselineClaims）', () => {
  const r = validateCase(case001, { baselineClaims: case001.claims.map((c) => c.text) });
  const similar = r.warnings.filter((i) => i.code === 'W_PED_SIMILAR_CLAIM');
  assert.equal(similar.length, case001.claims.length, '每條主張都與自己的基準文本完全相同');
});

test('不提供 baselineClaims 時不做相似度檢查', () => {
  const r = validateCase(case001);
  assert.equal(hasCode(r.warnings, 'W_PED_SIMILAR_CLAIM'), false);
});

// ── 健壯性：畸形輸入不 throw ──────────────────────────────────

test('畸形輸入一律回報 error、不 throw', () => {
  for (const bad of [null, undefined, 42, 'case', {}, [], { claims: 'not-array' }, { claims: [null] }]) {
    let r;
    assert.doesNotThrow(() => { r = validateCase(bad); }, `輸入 ${JSON.stringify(bad)}`);
    assert.equal(r.ok, false);
    assert.ok(r.errors.length >= 1, `輸入 ${JSON.stringify(bad)} 應至少一則 error`);
  }
});

test('claims 內混入非物件 → 逐項報錯不中斷', () => {
  const c = clone(case001);
  c.claims[2] = null;
  const r = validateCase(c);
  assert.equal(r.ok, false);
  assert.ok(hasCode(r.errors, 'E_STRUCT_CLAIM_TYPE'));
});