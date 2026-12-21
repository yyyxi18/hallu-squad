// tests/case004-content.test.js — 案件004「互相矛盾的研究」內容測試
//
// 執行：node --test tests/case004-content.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { case004 } from '../src/data/cases/case004.js';
import { validateCase } from '../src/engine/case-validator.js';
import { VERDICT_IDS } from '../src/engine/state.js';

const VALID_VERDICTS = new Set(VERDICT_IDS);

test('case004 通過 R0 驗證器：0 errors', () => {
  const result = validateCase(case004);
  assert.equal(result.errors.length, 0,
    `errors: ${JSON.stringify(result.errors, null, 2)}`);
});

test('case004 結構：claims 6–8、documents 4–6、NPC 5 位、hints 3 條', () => {
  assert.ok(case004.claims.length >= 6 && case004.claims.length <= 8,
    `claims 應為 6–8 條，實際 ${case004.claims.length}`);
  assert.ok(case004.documents.length >= 4 && case004.documents.length <= 6,
    `documents 應為 4–6 份，實際 ${case004.documents.length}`);
  assert.equal(case004.npcs.length, 5, `NPC 應為 5 位，實際 ${case004.npcs.length}`);
  assert.equal(case004.hints.length, 3, `hints 應為 3 條，實際 ${case004.hints.length}`);
  assert.equal(case004.version, 1);
  assert.equal(case004.id, 'case004');
});

test('case004 各 id 全案唯一（claims／documents／NPCs／dialogues）', () => {
  const ids = [];
  for (const c of case004.claims) ids.push(c.id);
  for (const d of case004.documents) ids.push(d.id);
  for (const n of case004.npcs) {
    ids.push(n.id);
    for (const dl of n.dialogues) ids.push(dl.id);
  }
  assert.equal(new Set(ids).size, ids.length, 'id 有重複');
});

test('case004 每個 followUp 恰有一個正確選項且文字非空', () => {
  for (const c of case004.claims) {
    assert.ok(c.followUp && typeof c.followUp.q === 'string' && c.followUp.q.length > 0,
      `${c.id} 缺少追問問題`);
    const opts = c.followUp.options;
    assert.ok(Array.isArray(opts) && opts.length >= 2, `${c.id} 追問選項應至少 2 個`);
    const correctCount = opts.filter((o) => o.correct).length;
    assert.equal(correctCount, 1, `${c.id} 應恰有一個正確選項，實際 ${correctCount}`);
    for (const o of opts) {
      assert.ok(o.text && o.text.length > 0, `${c.id} 選項文字不得為空`);
      assert.ok(o.feedback && o.feedback.length > 0, `${c.id} 選項回饋不得為空`);
    }
  }
});

test('case004 必要欄位存在且非空', () => {
  assert.ok(case004.title && case004.title.length > 0, 'title 不得為空');
  assert.ok(case004.client && case004.client.name && case004.client.role &&
    case004.client.brief && case004.client.question, 'client 欄位不完整');
  for (const c of case004.claims) {
    assert.ok(c.id && c.text && c.verdict && c.explanation, `${c.id} 欄位不完整`);
    assert.ok(Array.isArray(c.relatedEvidence) && c.relatedEvidence.length > 0,
      `${c.id} relatedEvidence 不得為空`);
    for (const ev of c.relatedEvidence) {
      assert.ok(case004.documents.some((d) => d.id === ev),
        `${c.id} 的 relatedEvidence 引用不存在的文件 ${ev}`);
    }
  }
  for (const d of case004.documents) {
    assert.ok(d.id && d.title && d.source && d.date && d.body && d.location,
      `${d.id} 欄位不完整`);
  }
  for (const n of case004.npcs) {
    assert.ok(n.id && n.name && n.role && n.scene && n.greeting, `${n.id} 欄位不完整`);
    for (const dl of n.dialogues) {
      assert.ok(dl.id && dl.prompt && dl.reply, `${n.id} 的對話 ${dl.id} 欄位不完整`);
    }
  }
  for (const h of case004.hints) {
    assert.ok(h && h.length > 0, 'hint 不得為空');
  }
});

test('case004 verdict 均合法，含 1–2 條 supported，且至少 4 種不同判定', () => {
  const verdicts = case004.claims.map((c) => c.verdict);
  for (const v of verdicts) {
    assert.ok(VALID_VERDICTS.has(v), `不合規 verdict：${v}`);
  }
  const supportedCount = verdicts.filter((v) => v === 'supported').length;
  assert.ok(supportedCount >= 1 && supportedCount <= 2,
    `supported 應為 1–2 條，實際 ${supportedCount}`);
  assert.ok(new Set(verdicts).size >= 4,
    `應至少使用 4 種不同 verdict，實際 ${new Set(verdicts).size}`);
});

test('case004 scenes 僅含 hub 與 archive，NPC 與文件場景引用均合法', () => {
  assert.deepEqual(Object.keys(case004.scenes).sort(), ['archive', 'hub']);
  for (const n of case004.npcs) {
    assert.ok(Object.hasOwn(case004.scenes, n.scene),
      `${n.id} 的 scene「${n.scene}」不在 scenes 清單`);
  }
  for (const d of case004.documents) {
    assert.equal(d.location, 'archive', `${d.id} 的 location 應為 archive`);
  }
});

test('case004 每份文件都有 NPC 交付路徑（可取得）', () => {
  const given = new Set();
  for (const n of case004.npcs) {
    for (const dl of n.dialogues) {
      if (dl.givesDocument) given.add(dl.givesDocument);
    }
  }
  for (const d of case004.documents) {
    assert.ok(given.has(d.id), `文件 ${d.id}（${d.title}）沒有任何 NPC 交付`);
  }
});

test('case004 每位 NPC 有 3–4 段對話', () => {
  for (const n of case004.npcs) {
    assert.ok(n.dialogues.length >= 3 && n.dialogues.length <= 4,
      `${n.name} 應有 3–4 段對話，實際 ${n.dialogues.length}`);
  }
});

test('case004 ending 三種結局齊備且理想結局為條件式採用（0.7）', () => {
  assert.ok(case004.ending.adopt.text.length > 0, 'adopt 結局文字不得為空');
  assert.ok(case004.ending.conditional.text.length > 0, 'conditional 結局文字不得為空');
  assert.ok(case004.ending.hold.text.length > 0, 'hold 結局文字不得為空');
  assert.equal(case004.ending.ideal.decision, 'conditional');
  assert.equal(case004.ending.ideal.minAccuracy, 0.7);
});

test('case004 scoring 六項權重皆為正數', () => {
  const keys = ['claimWeight', 'falsePositivePenalty', 'followUpWeight',
    'evidenceLinkWeight', 'decisionWeight', 'evidencePickWeight'];
  for (const k of keys) {
    assert.ok(typeof case004.scoring[k] === 'number' && case004.scoring[k] > 0,
      `scoring.${k} 應為正數`);
  }
});

test('case004 全文無簡體字（代碼點抽查）', () => {
  // 以代碼點表示的常見簡體字清單，避免測試檔本身含簡體字而誤觸 OpenCC 掃描。
  const forbidden = [
    0x8bf4, 0x8fd9, 0x4e2a, 0x7ed3, 0x5b9e, 0x9a8c, 0x95f4, 0x9898, 0x53d1, 0x65f6,
    0x5b66, 0x4e1c, 0x4e48, 0x4f1a, 0x89c1, 0x89c9, 0x8bdd, 0x5bf9, 0x8fdb, 0x8fd8,
    0x8ba9, 0x8bae, 0x8bcd, 0x8bc1, 0x8bc4, 0x8bfb, 0x8c03, 0x68c0, 0x89c4, 0x53d8,
    0x5417, 0x4eec, 0x6ca1, 0x5f53, 0x89c2, 0x5e76, 0x72ec, 0x8ba4, 0x8bb0, 0x8bc9,
    0x8bf7, 0x5173, 0x673a, 0x6743, 0x6781, 0x6807, 0x6837, 0x6863, 0x5e93, 0x5f00,
    0x5f02, 0x5f20, 0x5f3a, 0x5f52, 0x5f55, 0x590d, 0x51b3, 0x51cf, 0x51fb, 0x529e,
    0x52a8, 0x52a1, 0x533b, 0x534e, 0x5355, 0x5385, 0x5386, 0x538b, 0x53c2, 0x53cc,
    0x53f7, 0x5904, 0x5907, 0x5934, 0x5ba1, 0x5bbe, 0x5bbd, 0x5bfb, 0x5bfc, 0x5c06,
    0x5c3d, 0x5c42, 0x5c5e, 0x5c81, 0x5c9b, 0x5e08, 0x5e2e, 0x5f03, 0x6362, 0x6444,
    0x8f6c, 0x65ad, 0x65e0, 0x6784, 0x697c, 0x6c49, 0x706d, 0x706f, 0x7075, 0x707e,
    0x70ed, 0x730e, 0x732b, 0x73af, 0x7801, 0x793c, 0x79bb, 0x79ef, 0x7a33, 0x7b80,
    0x7d27, 0x7eaa, 0x7eaf, 0x7eb3, 0x7eb8, 0x7ea7, 0x7eb7, 0x7ebf, 0x7ec4, 0x7ec6,
    0x7ec7, 0x7ec8, 0x7ecf, 0x7ed5, 0x7ed8, 0x7ed9, 0x7edc, 0x7edd, 0x7edf, 0x7ee7,
    0x7ee9, 0x7ef4, 0x7efc, 0x7eff, 0x7f13, 0x7f16, 0x7f18, 0x7f29, 0x7f51, 0x7f57,
    0x804c, 0x8054, 0x65e7, 0x810f, 0x8111, 0x817e, 0x886c, 0x88c5, 0x89c6, 0x89c8,
    0x89e6, 0x8ba1, 0x8ba2, 0x8ba8, 0x8bad, 0x8baf, 0x8bb2, 0x8bb8, 0x8bbf, 0x8bc6,
    0x8bd1, 0x8bd5, 0x8bd7, 0x8be2, 0x8be6, 0x8bfe, 0x8c01, 0x8c08, 0x8c0a, 0x8c22,
    0x8c31, 0x8d1f, 0x8d22, 0x8d23, 0x8d24, 0x8d25, 0x8d27, 0x8d28, 0x8d2d, 0x8d35,
    0x8d37, 0x8d38, 0x8d39, 0x8d44, 0x8d4f, 0x8d5b, 0x8d5e, 0x8d60, 0x8d62, 0x8f6f,
    0x8f7b, 0x8f7d, 0x8f83, 0x8f85, 0x8f91, 0x8f93, 0x8f6e, 0x8fb9, 0x8fbe, 0x8fc1,
    0x8fd0, 0x8fde, 0x8fdf, 0x9002, 0x9009, 0x9057, 0x90ae, 0x91ca, 0x9488, 0x9489,
    0x949f, 0x94a2, 0x94a5, 0x94b1, 0x94c1, 0x94c3, 0x94f6, 0x9547, 0x955c, 0x957f,
    0x95ed, 0x95f2, 0x95f9, 0x95fb, 0x961f, 0x9633, 0x9634, 0x9635, 0x9636, 0x968f,
    0x9690, 0x96be, 0x9875, 0x9876, 0x9879, 0x987a, 0x987b, 0x9884, 0x9886, 0x9891,
    0x9897, 0x987e, 0x987f, 0x98ce, 0x98de, 0x996d, 0x9970, 0x9971, 0x9972, 0x9986,
    0x9a6c, 0x9a71, 0x9a7e, 0x9a91, 0x9a97, 0x9c7c, 0x9c9c, 0x9e1f, 0x9e21, 0x9e23,
    0x9ea6,
  ].map((cp) => String.fromCodePoint(cp));

  const source = JSON.stringify(case004);
  for (const ch of forbidden) {
    assert.ok(!source.includes(ch),
      `案件內容出現簡體字「${ch}」（U+${ch.codePointAt(0).toString(16).toUpperCase()}）`);
  }
});