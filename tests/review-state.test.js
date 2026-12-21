// tests/review-state.test.js — 教師審閱狀態管理（R2）單元測試
// 執行：node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parseItemPath, listItems, createReviewSession, decide,
  reviewProgress, assembleReviewedCase, getDraftItem, setDraftItem,
  validateItemForApproval,
} from '../src/engine/review-state.js';

/** 最小可審閱草稿：一份文件＋一條主張＋一個 NPC，欄位皆已填好 */
function makeDraft() {
  return {
    id: 'caseDraft',
    status: 'draft',
    topic: '測試主題',
    title: '測試案件',
    client: { name: '王委託', role: '科長', brief: '簡述內容', question: '要不要採購？' },
    claims: [
      {
        id: 'c1', status: 'draft', text: '系統聲稱學生成績提升 40%。',
        verdict: 'unsupported', explanation: '來源測量的是滿意度，不支持成績主張。',
        relatedEvidence: ['d1'],
        followUp: {
          q: '40% 怎麼來的？',
          options: [
            { text: '來自問卷滿意度', correct: true, feedback: '對，指標不同。' },
            { text: '來自成績資料庫', correct: false, feedback: '查無此來源。' },
          ],
        },
      },
      {
        id: 'c2', status: 'draft', text: '系統引用徐紀雅（2023）的虛構文獻。',
        verdict: 'fabricated_source', explanation: '查無此文獻，屬虛構來源。',
        relatedEvidence: ['d1'],
        followUp: {
          q: '文獻查得到嗎？',
          options: [
            { text: '查不到', correct: true, feedback: '來源不存在。' },
            { text: '查得到', correct: false, feedback: '再確認。' },
          ],
        },
      },
    ],
    documents: [
      { id: 'd1', status: 'draft', title: 'AI 報告摘要', source: '虛構廠商', date: '2025-09', location: 'hub', body: '報告內文。', note: '' },
      { id: 'd2', status: 'draft', title: '公開摘要', source: '虛構期刊', date: '2023-01', location: 'archive', body: '摘要內容。', note: '' },
    ],
    npcs: [
      {
        id: 'n1', status: 'draft', name: '小予', role: '學生', scene: 'school', greeting: '你好。',
        dialogues: [
          { id: 'n1d1', status: 'draft', prompt: '問成績', reply: '我只知道問卷問過我。', once: true },
        ],
      },
    ],
    hints: ['先查來源存在嗎？'],
    ending: {
      adopt: { text: '採用結局。' }, conditional: { text: '條件結局。' }, hold: { text: '暫緩結局。' },
      ideal: { decision: 'conditional', minAccuracy: 0.7 },
    },
    scoring: { claimWeight: 10, falsePositivePenalty: 5, followUpWeight: 3, evidenceLinkWeight: 3, decisionWeight: 10, evidencePickWeight: 2 },
  };
}

function sessionWithDecisions() {
  return createReviewSession(makeDraft(), { topic: '測試主題', source: 'model' });
}

test('parseItemPath：合法與非法路徑', () => {
  assert.deepEqual(parseItemPath('claims[0]'), { kind: 'claim', index: 0 });
  assert.deepEqual(parseItemPath('documents[3]'), { kind: 'document', index: 3 });
  assert.deepEqual(parseItemPath('npcs[1]'), { kind: 'npc', index: 1 });
  assert.deepEqual(parseItemPath('title'), { kind: 'title', index: -1 });
  assert.equal(parseItemPath('claims[-1]'), null);
  assert.equal(parseItemPath('scoring'), null);
  assert.equal(parseItemPath('claims[0].text'), null);
  assert.equal(parseItemPath(123), null);
});

test('listItems：模板草稿的項目清單與順序', () => {
  const items = listItems(makeDraft());
  // title, client, 2 claims, 2 documents, 1 npc, hints, ending
  assert.equal(items.length, 9);
  assert.equal(items[0].path, 'title');
  assert.equal(items[1].path, 'client');
  assert.equal(items[2].path, 'claims[0]');
  assert.equal(items.at(-1).path, 'ending');
});

test('createReviewSession：存原稿、進度全待審', () => {
  const s = sessionWithDecisions();
  assert.equal(s.version, 1);
  assert.equal(s.source, 'model');
  assert.deepEqual(s.originals['claims[0]'], makeDraft().claims[0]);
  const p = reviewProgress(s);
  assert.equal(p.total, 9);
  assert.equal(p.pending, 9);
  assert.equal(p.approved, 0);
  assert.equal(p.allDecided, false);
});

test('核准：verdict 未選定時拒絕（教師明確選定鐵律）', () => {
  const s = sessionWithDecisions();
  const claim = structuredClone(s.draft.claims[0]);
  claim.verdict = '';
  const r = decide(s, 'claims[0]', 'approve', claim);
  assert.equal(r.ok, false);
  assert.match(r.error, /verdict/);
  assert.equal(s.decisions['claims[0]'], undefined);
});

test('核准：followUp 正確選項不止一個時拒絕', () => {
  const s = sessionWithDecisions();
  const claim = structuredClone(s.draft.claims[0]);
  claim.followUp.options[1].correct = true;
  const r = decide(s, 'claims[0]', 'approve', claim);
  assert.equal(r.ok, false);
  assert.match(r.error, /恰好一個/);
});

test('核准：followUp 沒有標記正確選項時拒絕', () => {
  const s = sessionWithDecisions();
  const claim = structuredClone(s.draft.claims[0]);
  claim.followUp.options.forEach((o) => { o.correct = false; });
  const r = decide(s, 'claims[0]', 'approve', claim);
  assert.equal(r.ok, false);
  assert.match(r.error, /正確選項/);
});

test('核准：relatedEvidence 指向不存在的文件時拒絕', () => {
  const s = sessionWithDecisions();
  const claim = structuredClone(s.draft.claims[0]);
  claim.relatedEvidence = ['d9'];
  const r = decide(s, 'claims[0]', 'approve', claim);
  assert.equal(r.ok, false);
  assert.match(r.error, /relatedEvidence/);
});

test('改寫後核准：保留模型原稿、草稿套用改寫', () => {
  const s = sessionWithDecisions();
  const claim = structuredClone(s.draft.claims[0]);
  claim.text = '教師改寫後的主張。';
  const r = decide(s, 'claims[0]', 'approve', claim);
  assert.equal(r.ok, true);
  assert.equal(s.draft.claims[0].text, '教師改寫後的主張。');
  assert.equal(s.decisions['claims[0]'].edited.text, '教師改寫後的主張。');
  assert.equal(s.originals['claims[0]'].text, '系統聲稱學生成績提升 40%。');
  const p = reviewProgress(s);
  assert.equal(p.approvedEdited, 1);
});

test('直接核准（不改寫）：edited 為 null', () => {
  const s = sessionWithDecisions();
  const r = decide(s, 'claims[0]', 'approve');
  assert.equal(r.ok, true);
  assert.equal(s.decisions['claims[0]'].edited, null);
  assert.equal(reviewProgress(s).approvedEdited, 0);
});

test('剔除：不進入組裝案件；其他項目可核准', () => {
  const s = sessionWithDecisions();
  const r1 = decide(s, 'claims[1]', 'reject');
  assert.equal(r1.ok, true);
  const assembled = assembleReviewedCase(s);
  assert.equal(assembled.claims.length, 1);
  assert.equal(assembled.claims[0].id, 'c1');
  const p = reviewProgress(s);
  assert.equal(p.rejected, 1);
  assert.equal(p.allDecided, false);
});

test('剔除被引用的文件後，引用它的 claim 無法再核准', () => {
  const s = sessionWithDecisions();
  decide(s, 'documents[0]', 'reject'); // d1 被 c1、c2 引用
  const r = decide(s, 'claims[0]', 'approve');
  assert.equal(r.ok, false);
  assert.match(r.error, /relatedEvidence/);
});

test('剔除只允許主張、文件與 NPC', () => {
  const s = sessionWithDecisions();
  const r = decide(s, 'title', 'reject');
  assert.equal(r.ok, false);
  assert.match(r.error, /剔除/);
});

test('重設決策：回到待審', () => {
  const s = sessionWithDecisions();
  decide(s, 'claims[0]', 'approve');
  const r = decide(s, 'claims[0]', 'reset');
  assert.equal(r.ok, true);
  assert.equal(s.decisions['claims[0]'], undefined);
  assert.equal(reviewProgress(s).pending, 9);
});

test('未知路徑與未知動作回錯', () => {
  const s = sessionWithDecisions();
  assert.equal(decide(s, 'scoring', 'approve').ok, false);
  assert.equal(decide(s, 'claims[0]', 'frobnicate').ok, false);
});

test('NPC 核准：givesDocument 指向不存在文件時拒絕', () => {
  const s = sessionWithDecisions();
  const npc = structuredClone(s.draft.npcs[0]);
  npc.dialogues[0].givesDocument = 'd9';
  const r = decide(s, 'npcs[0]', 'approve', npc);
  assert.equal(r.ok, false);
  assert.match(r.error, /givesDocument/);
});

test('NPC 核准：givesDocument 指向現存文件時通過', () => {
  const s = sessionWithDecisions();
  const npc = structuredClone(s.draft.npcs[0]);
  npc.dialogues[0].givesDocument = 'd2';
  const r = decide(s, 'npcs[0]', 'approve', npc);
  assert.equal(r.ok, true);
});

test('結局核准：ideal.decision 未選定時拒絕', () => {
  const s = sessionWithDecisions();
  const ending = structuredClone(s.draft.ending);
  ending.ideal.decision = '';
  const r = decide(s, 'ending', 'approve', ending);
  assert.equal(r.ok, false);
  assert.match(r.error, /decision/);
});

test('結局核准：完整欄位時通過', () => {
  const s = sessionWithDecisions();
  const r = decide(s, 'ending', 'approve');
  assert.equal(r.ok, true);
});

test('提示核准：空陣列拒絕', () => {
  const s = sessionWithDecisions();
  const r = decide(s, 'hints', 'approve', []);
  assert.equal(r.ok, false);
});

test('全部決策完成後 allDecided 為 true', () => {
  const s = sessionWithDecisions();
  for (const item of listItems(s.draft)) {
    if (item.path === 'claims[1]') continue;
    const r = decide(s, item.path, 'approve');
    assert.equal(r.ok, true, item.path + '：' + (r.error || ''));
  }
  // claims[1] 剔除
  decide(s, 'claims[1]', 'reject');
  const p = reviewProgress(s);
  assert.equal(p.allDecided, true);
  assert.equal(p.pending, 0);
});

test('getDraftItem／setDraftItem：讀寫與型別守衛', () => {
  const s = sessionWithDecisions();
  assert.equal(getDraftItem(s.draft, 'title'), '測試案件');
  assert.equal(setDraftItem(s.draft, 'title', '新標題'), true);
  assert.equal(getDraftItem(s.draft, 'title'), '新標題');
  assert.equal(setDraftItem(s.draft, 'claims[9]', {}), false);
  assert.equal(setDraftItem(s.draft, 'nope', {}), false);
});

test('validateItemForApproval：畸形輸入不 throw', () => {
  for (const kind of ['title', 'client', 'claim', 'document', 'npc', 'hints', 'ending', 'unknown']) {
    for (const item of [null, undefined, '字串', 42, []]) {
      assert.doesNotThrow(() => validateItemForApproval(kind, item, { docIds: new Set(['d1']) }));
    }
  }
});

test('assembleReviewedCase：不改動原會話', () => {
  const s = sessionWithDecisions();
  decide(s, 'documents[1]', 'reject');
  const assembled = assembleReviewedCase(s);
  assert.equal(assembled.documents.length, 1);
  assert.equal(s.draft.documents.length, 2); // 原會話不動
});
