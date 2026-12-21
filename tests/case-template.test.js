// tests/case-template.test.js — 案件草稿骨架模板與組裝函式（R1）單元測試
// 執行：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CASE_TODO,
  CASE_DEFAULT_SCORING,
  buildCaseTemplate,
  assembleCaseDraft,
} from '../src/data/case-template.js';
import { validateCase } from '../src/engine/case-validator.js';

// ── 骨架模板 ──────────────────────────────────────────────────

test('buildCaseTemplate 每次回傳新物件，修改不互相影響', () => {
  const a = buildCaseTemplate();
  const b = buildCaseTemplate();
  assert.notEqual(a, b);
  assert.notEqual(a.claims, b.claims);
  a.claims[0].text = '改掉了';
  assert.equal(b.claims[0].text, CASE_TODO);
});

test('骨架模板結構完整：6 主張、4 文件、5 NPC，id 不重複且逐項標記 draft', () => {
  const t = buildCaseTemplate();
  assert.equal(t.status, 'draft');
  assert.equal(t.claims.length, 6);
  assert.equal(t.documents.length, 4);
  assert.equal(t.npcs.length, 5);
  const ids = [
    ...t.claims.map((c) => c.id),
    ...t.documents.map((d) => d.id),
    ...t.npcs.map((n) => n.id),
    ...t.npcs.flatMap((n) => n.dialogues.map((d) => d.id)),
  ];
  assert.equal(new Set(ids).size, ids.length, 'id 不得重複');
  for (const c of t.claims) assert.equal(c.status, 'draft');
  for (const d of t.documents) assert.equal(d.status, 'draft');
  for (const n of t.npcs) {
    assert.equal(n.status, 'draft');
    for (const dlg of n.dialogues) assert.equal(dlg.status, 'draft');
  }
});

test('骨架模板內容全為佔位，計分權重採固定預設值', () => {
  const t = buildCaseTemplate();
  assert.equal(t.title, CASE_TODO);
  assert.equal(t.client.name, CASE_TODO);
  assert.equal(t.claims[0].text, CASE_TODO);
  assert.equal(t.documents[0].title, CASE_TODO);
  assert.equal(t.npcs[0].name, CASE_TODO);
  assert.equal(t.hints.length, 3);
  assert.deepEqual(t.scoring, CASE_DEFAULT_SCORING);
  for (const v of Object.values(t.scoring)) assert.ok(v > 0);
});

test('骨架模板未過驗證器：佔位狀態不得發布（結構錯誤如預期出現）', () => {
  const report = validateCase(buildCaseTemplate());
  assert.equal(report.ok, false);
  const codes = new Set(report.errors.map((e) => e.code));
  // verdict 空、relatedEvidence 空、date/location 空、scene 空、ideal.decision 空、孤兒文件
  assert.ok(codes.has('E_STRUCT_VERDICT'), '應報 verdict 無效');
  assert.ok(codes.has('E_STRUCT_RELATED_EVIDENCE'), '應報 relatedEvidence 不足');
  assert.ok(codes.has('E_STRUCT_DOC_DATE'), '應報 date 空白');
  assert.ok(codes.has('E_STRUCT_DOC_LOCATION'), '應報 location 無效');
  assert.ok(codes.has('E_STRUCT_NPC_SCENE'), '應報 scene 無效');
  assert.ok(codes.has('E_STRUCT_IDEAL_DECISION'), '應報 ideal.decision 無效');
  assert.ok(codes.has('E_REF_ORPHAN_DOCUMENT'), '應報孤兒文件');
});

// ── 組裝函式：完整且合法的模型輸出 ────────────────────────────

/** 模擬模型輸出的合法草稿（id 故意給亂的，驗證組裝時重新指派） */
function validModelOutput() {
  const verdicts = ['fabricated_source', 'unsupported', 'outdated', 'leap', 'cherry_pick', 'supported'];
  const explanations = [
    '查無此文獻的出處，來源不存在。',
    '原文並未見任何支持此說法的數據。',
    '引用的資料已過期，不再反映現況。',
    '從樣本到結論的推論缺少關聯。',
    '只呈現樣本中的最高值，忽略其餘結果。',
    '與原始數據一致，有足夠佐證。',
  ];
  return {
    id: 'weird-case-id',
    title: '智慧溫室澆水異常',
    client: {
      name: '園藝社委託者',
      role: '總務主任',
      brief: '智慧溫室的自動澆水系統宣稱全面最佳化，但農作物狀態異常，主任需要決定是否續約。',
      question: '是否續約這套 AI 澆水系統？',
    },
    scoring: { claimWeight: 999, falsePositivePenalty: 999 },
    claims: Array.from({ length: 6 }, (_, i) => ({
      id: 'weird' + i,
      text: '第' + (i + 1) + '條主張：AI 澆水系統宣稱每株植物的澆水量都經過最佳化計算。'.slice(0, 40),
      verdict: verdicts[i],
      explanation: explanations[i],
      relatedEvidence: [['d1'], ['d2'], ['d3'], ['d4'], ['d1', 'd2'], ['d3']][i],
      followUp: {
        q: '這個說法的依據是什麼？',
        options: [
          { text: '對照原始感測資料', correct: true, feedback: '正確方向。' },
          { text: '直接相信系統報告', correct: false, feedback: '報告本身正是被查證的對象。' },
        ],
      },
    })),
    documents: [
      { id: 'x1', title: '澆水演算法說明書', source: '廠商文件', date: '2026-03', location: 'hub', body: '說明澆水量的計算方式與限制。', note: '' },
      { id: 'x2', title: '溫室感測器月報', source: '校內系統', date: '2026-04', location: 'school', body: '各區感測器的澆水記錄摘要。' },
      { id: 'x3', title: '農作物生長紀錄', source: '農藝組', date: '2026-05', location: 'school', body: '各區作物生長狀態的歷史紀錄。' },
      { id: 'x4', title: '舊版澆水規則文件', source: '廠商文件', date: '2023-06', location: 'archive', body: '兩年前版本的澆水規則，已被取代。' },
    ],
    npcs: [
      {
        id: 'z1', name: '王管理員', role: '溫室管理員', scene: 'school', greeting: '請說。',
        dialogues: [
          { prompt: '澆水記錄可靠嗎？', reply: '感測器本身準，但演算法怎麼算就不知道了。', givesDocument: 'd2' },
          { prompt: '舊系統呢？', reply: '舊規則文件還在資料庫，可以調閱。', givesClue: '舊版規則與新版差異很大' },
        ],
      },
      {
        id: 'z2', name: '林研究員', role: '農藝組研究員', scene: 'archive', greeting: '歡迎來查資料。',
        dialogues: [
          { prompt: '生長紀錄怎麼看？', reply: '對照三、四月的紀錄，差異就出來了。' },
        ],
      },
    ],
    hints: ['先看感測器原始資料', '舊版規則比較看看', '注意時間範圍'],
    ending: {
      adopt: { text: '資料足夠，直接續約。' },
      conditional: { text: '先要求廠商補交演算法明細。' },
      hold: { text: '證據不足，暫緩續約。' },
      ideal: { decision: 'conditional', minAccuracy: 0.7 },
    },
  };
}

test('組裝合法模型輸出：id 重新指派、參照保留、驗證器零錯誤', () => {
  const draft = assembleCaseDraft(validModelOutput(), '智慧溫室澆水異常');
  // id 全部重新指派，不採信模型自編的 id
  assert.deepEqual(draft.claims.map((c) => c.id), ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']);
  assert.deepEqual(draft.documents.map((d) => d.id), ['d1', 'd2', 'd3', 'd4']);
  assert.deepEqual(draft.npcs.map((n) => n.id), ['n1', 'n2']);
  assert.equal(draft.npcs[0].dialogues[0].id, 'n1d1');
  assert.equal(draft.npcs[1].dialogues[0].id, 'n2d1');
  // 合法參照保留（givesDocument d2 存在）
  assert.equal(draft.npcs[0].dialogues[0].givesDocument, 'd2');
  // verdict 全數保留（皆為合法常數）
  assert.equal(draft.claims[0].verdict, 'fabricated_source');
  // scoring 採預設值，模型給的 999 被忽略
  assert.deepEqual(draft.scoring, CASE_DEFAULT_SCORING);
  // topic 存入草稿
  assert.equal(draft.topic, '智慧溫室澆水異常');
  // 驗證器：零錯誤
  const report = validateCase(draft);
  assert.equal(report.ok, true, '合法草稿應通過驗證：' + JSON.stringify(report.errors));
  assert.equal(report.errors.length, 0);
});

test('組裝時裁剪數量上限並過濾無效參照與常數值', () => {
  const input = validModelOutput();
  // 超量：10 條主張、7 份文件
  input.claims = Array.from({ length: 10 }, (_, i) => ({ ...input.claims[0], id: 'extra' + i }));
  input.documents = Array.from({ length: 7 }, (_, i) => ({ ...input.documents[0], id: 'x' + i }));
  // 無效值：verdict、scene、location、relatedEvidence、givesDocument、ideal.decision
  input.claims[0].verdict = 'maybe';
  input.claims[0].relatedEvidence = ['d2', 'd99', 123, null, 'd2'];
  input.npcs[0].scene = 'mall';
  input.documents[0].location = 'mall';
  input.documents[0].title = '   ';
  input.npcs[0].dialogues[0].givesDocument = 'd99';
  input.ending.ideal.decision = 'maybe';

  const draft = assembleCaseDraft(input, '測試主題');
  assert.equal(draft.claims.length, 8, 'claims 上限 8');
  assert.equal(draft.documents.length, 6, 'documents 上限 6');
  assert.equal(draft.claims[0].verdict, '', '無效 verdict 留空');
  assert.deepEqual(draft.claims[0].relatedEvidence, ['d2'], '只留存在且不重複的文件參照');
  assert.equal(draft.npcs[0].scene, '', '無效 scene 留空');
  assert.equal(draft.documents[0].location, '', '無效 location 留空');
  assert.equal(draft.documents[0].title, CASE_TODO, '空白 title 補佔位');
  assert.equal(draft.npcs[0].dialogues[0].givesDocument, undefined, '無效 givesDocument 捨棄');
  assert.equal(draft.ending.ideal.decision, '', '無效 ideal.decision 留空');
});

test('組裝畸形輸入不 throw，退回骨架形狀', () => {
  for (const input of [null, undefined, {}, [], '字串', 42]) {
    const draft = assembleCaseDraft(input, '主題');
    assert.equal(draft.claims.length, 6);
    assert.equal(draft.documents.length, 4);
    assert.equal(draft.npcs.length, 5);
    assert.equal(draft.claims[0].text, CASE_TODO);
    assert.equal(draft.topic, '主題');
    assert.equal(draft.scoring.claimWeight, CASE_DEFAULT_SCORING.claimWeight);
  }
});

test('NPC 缺少 dialogues 時補佔位對話，id 格式為 nXd1', () => {
  const input = validModelOutput();
  input.npcs[0].dialogues = [];
  const draft = assembleCaseDraft(input, '主題');
  assert.equal(draft.npcs[0].dialogues.length, 1);
  assert.equal(draft.npcs[0].dialogues[0].id, 'n1d1');
  assert.equal(draft.npcs[0].dialogues[0].prompt, CASE_TODO);
});