// tests/forensics.test.js — Phase A3 鑑識工具（最小可行版）測試
// 涵蓋：traceSource 以 case001／case006 真實資料與合成邊界案例（空文件、缺欄位、
//       日期矛盾、捏造來源）的 type／severity／docId；compareContent 的重疊與
//       ratio 邊界（相同、完全不同、空值、中英混合）。
// 執行：node --test tests/

import test from 'node:test';
import assert from 'node:assert/strict';

import { case001 } from '../src/data/case001.js';
import { case006 } from '../src/data/cases/case006.js';
import {
  traceSource,
  compareContent,
  FORENSIC_FINDING_TYPES,
  FORENSIC_TYPE_ORDER,
} from '../src/engine/forensics.js';

/** 每筆 finding 的共通契約：type 合法、severity 一律為提示。 */
function assertFindingContract(findings) {
  assert.ok(Array.isArray(findings), 'findings 必須是陣列');
  for (const f of findings) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(FORENSIC_FINDING_TYPES, f.type),
      `未知類型：${f.type}`,
    );
    assert.equal(f.severity, 'hint', '所有回報項目都必須是提示（hint）');
    assert.equal(typeof f.message, 'string');
    assert.ok(f.message.length > 0, 'message 不可為空');
    if ('docId' in f) assert.equal(typeof f.docId, 'string');
  }
}

/** 取案件中的一條主張。 */
function claimOf(caseData, id) {
  const c = caseData.claims.find((x) => x.id === id);
  assert.ok(c, `案件中找不到主張 ${id}`);
  return c;
}

/* ---------- case001 真實資料 ---------- */

test('case001 c1（來源存在但內容被改寫）：來源追蹤器不產生虛構來源提示', () => {
  const findings = traceSource(claimOf(case001, 'c1'), case001.documents);
  assertFindingContract(findings);
  // 《智慧學習成效研究》對得到 d2 的標題；2024 與 d2 日期同年；無作者名比對。
  assert.deepEqual(findings, []);
});

test('case001 c2（捏造引用）：同時出現查無來源、時效矛盾、作者不符三類提示', () => {
  const findings = traceSource(claimOf(case001, 'c2'), case001.documents);
  assertFindingContract(findings);
  const types = findings.map((f) => f.type);
  assert.ok(types.includes('source-not-found'), '應回報查無來源');
  assert.ok(types.includes('date-anomaly'), '應回報時效矛盾（2023 vs 2026-12）');
  assert.ok(types.includes('metadata-mismatch'), '應回報作者／出處不符');

  const nf = findings.find((f) => f.type === 'source-not-found');
  assert.ok(nf.message.includes('AI 家教與學習動機'), `訊息應點名引用的文獻：${nf.message}`);

  const mm = findings.find((f) => f.type === 'metadata-mismatch');
  assert.ok(mm.message.includes('徐紀雅'), `訊息應點名作者：${mm.message}`);
  assert.equal(mm.docId, 'd4', '後設資料提示應指向關聯文件 d4');

  const da = findings.find((f) => f.type === 'date-anomaly');
  assert.equal(da.docId, 'd4');
  assert.ok(da.message.includes('2026'), `訊息應含文件年份：${da.message}`);
});

test('case001 c3（過期資料）：2019 調查對得到 d3，不誤報來源與時效', () => {
  const findings = traceSource(claimOf(case001, 'c3'), case001.documents);
  assertFindingContract(findings);
  assert.deepEqual(findings, []);
});

test('case001 c6（有支持的主張）：無引用書名與年份，不產生提示', () => {
  const findings = traceSource(claimOf(case001, 'c6'), case001.documents);
  assertFindingContract(findings);
  assert.deepEqual(findings, []);
});

test('case001 全部主張：每條的 findings 都符合契約、依類型順序排列', () => {
  for (const claim of case001.claims) {
    const findings = traceSource(claim, case001.documents);
    assertFindingContract(findings);
    const idx = findings.map((f) => FORENSIC_TYPE_ORDER.indexOf(f.type));
    for (let i = 1; i < idx.length; i += 1) {
      assert.ok(idx[i] >= idx[i - 1], 'findings 應依類型順序排列');
    }
  }
});

/* ---------- case006 真實資料 ---------- */

test('case006 c1（指標被改寫）：來源標題對得到 d2，不誤報', () => {
  const findings = traceSource(claimOf(case006, 'c1'), case006.documents);
  assertFindingContract(findings);
  assert.deepEqual(findings, []);
});

test('case006 c2（捏造引用）：三類提示齊全且點名秦浩然與引用文獻', () => {
  const findings = traceSource(claimOf(case006, 'c2'), case006.documents);
  assertFindingContract(findings);
  const types = findings.map((f) => f.type);
  assert.deepEqual(new Set(types), new Set(['source-not-found', 'date-anomaly', 'metadata-mismatch']));

  const nf = findings.find((f) => f.type === 'source-not-found');
  assert.ok(nf.message.includes('學校午餐與認知表現'));
  const mm = findings.find((f) => f.type === 'metadata-mismatch');
  assert.ok(mm.message.includes('秦浩然'));
  assert.equal(mm.docId, 'd4');
});

test('case006 全部主張：findings 都符合契約', () => {
  for (const claim of case006.claims) {
    assertFindingContract(traceSource(claim, case006.documents));
  }
});

/* ---------- 合成邊界案例 ---------- */

test('捏造來源＋懸空引用＋空文件清單：兩筆 source-not-found', () => {
  const claim = {
    id: 'x1',
    text: '報告主張：「根據《憑空出不來的研究》（2020），學生成績大幅提升。」',
    relatedEvidence: ['d9'],
  };
  const findings = traceSource(claim, []);
  assertFindingContract(findings);
  assert.equal(findings.length, 2);
  assert.ok(findings.every((f) => f.type === 'source-not-found'));
  assert.ok(findings.some((f) => f.message.includes('憑空出不來的研究')));
  assert.ok(findings.some((f) => f.message.includes('d9')));
});

test('日期矛盾：文件晚於主張所述年份時回報 date-anomaly', () => {
  const claim = {
    id: 'x2',
    text: '報告主張：「2020 年的問卷顯示，學生意外提升了。」',
    relatedEvidence: ['d1'],
  };
  const documents = [
    { id: 'd1', title: '問卷紀錄', source: '某單位', date: '2024-03', body: '內容。' },
  ];
  const findings = traceSource(claim, documents);
  assertFindingContract(findings);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].type, 'date-anomaly');
  assert.equal(findings[0].docId, 'd1');
});

test('同日份不報時效矛盾（文件年份等於主張年份）', () => {
  const claim = { id: 'x3', text: '2024 年的調查顯示……', relatedEvidence: ['d1'] };
  const documents = [{ id: 'd1', title: '調查', source: '某單位', date: '2024-12', body: '' }];
  assert.deepEqual(traceSource(claim, documents), []);
});

test('null／空值安全：claim 或 documents 缺失時不報錯', () => {
  assert.deepEqual(traceSource(null, case001.documents), []);
  assert.deepEqual(traceSource(undefined, undefined), []);
  assert.deepEqual(traceSource({}, null), []);
  assert.deepEqual(traceSource({ text: '' }, []), []);
  // 文件缺 date／source 欄位時跳過該檢查，不報錯。
  const claim = { id: 'x4', text: '2020 年的說法，張教授（2020）提出。', relatedEvidence: ['d1'] };
  const findings = traceSource(claim, [{ id: 'd1', title: '文件', body: '' }]);
  assertFindingContract(findings);
  assert.ok(!findings.some((f) => f.type === 'date-anomaly'), '無日期欄位應跳過時效檢查');
  // 無出處與標題可供比對時，也不報作者不符。
  assert.ok(!findings.some((f) => f.type === 'metadata-mismatch'), '無後設資料應跳過作者檢查');
});

/* ---------- compareContent ---------- */

test('compareContent：完全相同 → ratio 1', () => {
  const text = '學習成績提升 40%';
  const r = compareContent(text, text);
  assert.equal(r.ratio, 1);
  assert.ok(r.shared.length > 0);
});

test('compareContent：完全不同的兩段文字 → shared 空、ratio 0', () => {
  const r = compareContent('學習成績提升', '午餐問卷紀錄');
  assert.deepEqual(r.shared, []);
  assert.equal(r.ratio, 0);
});

test('compareContent：中文部分重疊（雙字詞組）', () => {
  // 主張端 6 個詞：學習、習成、成績、績提、提升、40；文件端含前三個。
  const r = compareContent('學習成績提升 40%', '學習成績對照紀錄');
  assert.deepEqual(r.shared, ['學習', '習成', '成績']);
  assert.ok(Math.abs(r.ratio - 0.5) < 1e-9, `ratio 應為 0.5，實際 ${r.ratio}`);
});

test('compareContent：英文以單字計（小寫）', () => {
  // 主張端 5 詞：the、ai、system、improved、learning；文件端含 improved、learning。
  const r = compareContent('The AI system improved learning', 'learning outcomes improved');
  assert.deepEqual(r.shared, ['improved', 'learning']);
  assert.ok(Math.abs(r.ratio - 0.4) < 1e-9, `ratio 應為 0.4，實際 ${r.ratio}`);
});

test('compareContent：null／空字串安全', () => {
  for (const [a, b] of [[null, null], ['', '任何文字'], ['學習成績', ''], [undefined, undefined]]) {
    const r = compareContent(a, b);
    assert.ok(Array.isArray(r.shared), 'shared 應為陣列');
    assert.ok(Array.isArray(r.claimOnly), 'claimOnly 應為陣列');
    assert.ok(Number.isFinite(r.ratio), 'ratio 應為數字');
  }
  assert.deepEqual(compareContent(null, null), { shared: [], claimOnly: [], ratio: 0 });
});

test('compareContent：claimOnly 列出主張用了、文件沒有的用詞', () => {
  const r = compareContent('學習成績大幅提升', '學習成績紀錄');
  assert.ok(r.shared.includes('學習'), '共用詞應含學習');
  assert.ok(r.claimOnly.includes('大幅'), '主張獨有詞應含大幅');
  assert.ok(!r.claimOnly.includes('學習'), '共用詞不應出現在 claimOnly');
});

test('compareContent：共用詞去重且依主張端順序', () => {
  const r = compareContent('成績成績與成績', '成績而已');
  assert.deepEqual(r.shared, ['成績']);
  assert.ok(r.ratio > 0 && r.ratio < 1);
});