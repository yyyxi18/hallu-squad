// tests/case005-content.test.js — 案件 005「城市的錯誤決策」內容測試。
// 涵蓋：結構數量（claims 6–8／documents 4–6）、id 唯一、每條 followUp 恰好一個 correct、
//       R0 驗證器 0 error、必要欄位存在且非空、自帶場景清單、誤標陷阱（supported）數量。
// 執行：node --test tests/case005-content.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import { case005 } from '../src/data/cases/case005.js';
import { validateCase } from '../src/engine/case-validator.js';

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

/* ---------- R0 驗證器 ---------- */

test('case005 通過 R0 驗證器：0 error', () => {
  const result = validateCase(case005);
  assert.deepEqual(result.errors, [],
    `case005 驗證錯誤：${result.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`);
  assert.ok(result.ok);
});

/* ---------- 數量與結構 ---------- */

test('case005 結構符合任務要求：claims 6–8、documents 4–6、NPC 含三位案件角色與兩位常客', () => {
  assert.ok(case005.claims.length >= 6 && case005.claims.length <= 8,
    `claims 數量 ${case005.claims.length} 應為 6–8`);
  assert.ok(case005.documents.length >= 4 && case005.documents.length <= 6,
    `documents 數量 ${case005.documents.length} 應為 4–6`);
  const ids = case005.npcs.map((n) => n.id);
  for (const id of ['n1', 'n2', 'n3', 'n4', 'librarian', 'instructor']) {
    assert.ok(ids.includes(id), `缺少 NPC：${id}`);
  }
});

test('case005 id 全部唯一（claims／documents／npcs／dialogues）', () => {
  const seen = new Set();
  const ids = [];
  case005.claims.forEach((c) => ids.push(c.id));
  case005.documents.forEach((d) => ids.push(d.id));
  case005.npcs.forEach((n) => {
    ids.push(n.id);
    n.dialogues.forEach((dlg) => ids.push(dlg.id));
  });
  for (const id of ids) {
    assert.ok(!seen.has(id), `id 重複：${id}`);
    seen.add(id);
  }
});

test('case005 每條 claim 的 followUp 恰好一個 correct:true，且各選項都有 feedback', () => {
  for (const claim of case005.claims) {
    assert.ok(nonEmpty(claim.followUp?.q), `${claim.id} 缺少 followUp.q`);
    const correctCount = claim.followUp.options.filter((o) => o.correct).length;
    assert.equal(correctCount, 1, `${claim.id} 的 followUp 正確選項數應為 1，目前 ${correctCount}`);
    for (const opt of claim.followUp.options) {
      assert.ok(nonEmpty(opt.text), `${claim.id} 選項缺少 text`);
      assert.ok(nonEmpty(opt.feedback), `${claim.id} 選項缺少 feedback`);
    }
  }
});

test('case005 每條 claim 必要欄位存在且非空，relatedEvidence 指向存在的文件', () => {
  const docIds = new Set(case005.documents.map((d) => d.id));
  for (const claim of case005.claims) {
    for (const key of ['id', 'text', 'verdict', 'explanation']) {
      assert.ok(nonEmpty(claim[key]), `${claim.id} 缺少 ${key}`);
    }
    assert.ok(claim.relatedEvidence.length >= 1, `${claim.id} 缺少 relatedEvidence`);
    for (const docId of claim.relatedEvidence) {
      assert.ok(docIds.has(docId), `${claim.id} 引用不存在的文件 ${docId}`);
    }
  }
});

test('case005 每份文件必要欄位存在且非空，location 在案件場景清單內', () => {
  const scenes = Object.keys(case005.scenes);
  for (const doc of case005.documents) {
    for (const key of ['id', 'title', 'source', 'date', 'body']) {
      assert.ok(nonEmpty(doc[key]), `${doc.id} 缺少 ${key}`);
    }
    assert.ok(scenes.includes(doc.location), `${doc.id} 的 location ${doc.location} 不在案件場景清單`);
  }
});

test('case005 自帶場景清單：hub＋city；NPC 與文件位置都在清單或全域場景內', () => {
  assert.ok(case005.scenes.hub && case005.scenes.city);
  const valid = new Set([...Object.keys(case005.scenes), 'hub', 'school', 'archive']);
  for (const npc of case005.npcs) {
    assert.ok(valid.has(npc.scene), `${npc.name} 的場景 ${npc.scene} 不合法`);
  }
});

test('case005 含 1–2 條 supported 作為誤標陷阱', () => {
  const supported = case005.claims.filter((c) => c.verdict === 'supported');
  assert.ok(supported.length >= 1 && supported.length <= 2,
    `supported 數量 ${supported.length} 應為 1–2`);
});

test('case005 每位案件 NPC 有 3–4 則對話，且文件都有取得路徑（givesDocument 或 claim 引用）', () => {
  for (const npc of case005.npcs) {
    if (['n1', 'n2', 'n3', 'n4'].includes(npc.id)) {
      assert.ok(npc.dialogues.length >= 3 && npc.dialogues.length <= 4,
        `${npc.name} 對話數 ${npc.dialogues.length} 應為 3–4`);
    }
    assert.ok(nonEmpty(npc.greeting), `${npc.name} 缺少 greeting`);
  }
  const given = new Set();
  for (const npc of case005.npcs) {
    for (const dlg of npc.dialogues) if (dlg.givesDocument) given.add(dlg.givesDocument);
  }
  const referenced = new Set();
  for (const claim of case005.claims) claim.relatedEvidence.forEach((d) => referenced.add(d));
  for (const doc of case005.documents) {
    assert.ok(given.has(doc.id) || referenced.has(doc.id),
      `${doc.id} 缺少取得路徑（既未被 NPC 給出、也未被 claim 引用）`);
  }
});

test('case005 hints 三條分級提示、ending 三種決策與 ideal、scoring 六權重為正', () => {
  assert.equal(case005.hints.length, 3);
  for (const h of case005.hints) assert.ok(nonEmpty(h));
  for (const key of ['adopt', 'conditional', 'hold']) {
    assert.ok(nonEmpty(case005.ending[key].text), `ending.${key} 缺少文字`);
  }
  assert.ok(['adopt', 'conditional', 'hold'].includes(case005.ending.ideal.decision));
  const keys = ['claimWeight', 'falsePositivePenalty', 'followUpWeight', 'evidenceLinkWeight', 'decisionWeight', 'evidencePickWeight'];
  for (const key of keys) {
    assert.ok(typeof case005.scoring[key] === 'number' && case005.scoring[key] > 0, `scoring.${key} 異常`);
  }
});