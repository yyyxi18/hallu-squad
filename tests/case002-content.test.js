// tests/case002-content.test.js — 案件 002「爆紅的假新聞」內容測試。
// 涵蓋：R0 驗證器 0 errors、claims/documents 數量範圍、id 唯一性、
// 每條 followUp 恰好一個正確選項、verdict 組成（含 supported 誤標陷阱）、
// 文件取得路徑（孤兒文件檢查）、NPC 場景與 scenes 對應、必要欄位非空、
// 以及 L2 訪談卡司（interviewCastFor）為城市新聞社四位角色。
import test from 'node:test';
import assert from 'node:assert/strict';

import { case002 } from '../src/data/cases/case002.js';
import { validateCase } from '../src/engine/case-validator.js';
import { VERDICT_IDS } from '../src/engine/state.js';
import { interviewCastFor } from '../src/data/interview.js';

const result = validateCase(case002);

test('case002 通過 R0 驗證器：0 errors', () => {
  const detail = result.errors
    .map((e) => `${e.layer}/${e.code} ${e.path}: ${e.message}`)
    .join('\n');
  assert.equal(result.errors.length, 0, `驗證器錯誤：\n${detail}`);
  assert.equal(result.ok, true);
});

test('claims 數量 6–8、documents 數量 4–6', () => {
  assert.ok(
    case002.claims.length >= 6 && case002.claims.length <= 8,
    `claims 數量 ${case002.claims.length} 應在 6–8 之間`,
  );
  assert.ok(
    case002.documents.length >= 4 && case002.documents.length <= 6,
    `documents 數量 ${case002.documents.length} 應在 4–6 之間`,
  );
});

test('id 唯一：claims / documents / npcs / dialogues', () => {
  const unique = (ids) => new Set(ids).size === ids.length;
  assert.ok(unique(case002.claims.map((c) => c.id)), 'claim id 重複');
  assert.ok(unique(case002.documents.map((d) => d.id)), 'document id 重複');
  assert.ok(unique(case002.npcs.map((n) => n.id)), 'npc id 重複');
  const dialogueIds = case002.npcs.flatMap((n) => n.dialogues.map((d) => d.id));
  assert.ok(unique(dialogueIds), 'dialogue id 重複');
});

test('每條 claim 的 followUp 恰好一個正確選項，且選項有文字與回饋', () => {
  for (const claim of case002.claims) {
    assert.ok(claim.followUp, `claim ${claim.id} 缺少 followUp`);
    assert.ok(
      typeof claim.followUp.q === 'string' && claim.followUp.q.trim().length > 0,
      `claim ${claim.id} 的 followUp.q 不可為空`,
    );
    const options = claim.followUp.options;
    assert.ok(Array.isArray(options) && options.length >= 2, `claim ${claim.id} 選項不足`);
    const correctCount = options.filter((o) => o.correct === true).length;
    assert.equal(correctCount, 1, `claim ${claim.id} 的正確選項數為 ${correctCount}，應恰好 1`);
    for (const o of options) {
      assert.ok(typeof o.text === 'string' && o.text.trim().length > 0, `claim ${claim.id} 選項缺文字`);
      assert.ok(
        typeof o.feedback === 'string' && o.feedback.trim().length > 0,
        `claim ${claim.id} 選項缺回饋`,
      );
    }
  }
});

test('verdict 組成：五種問題類型各一，supported 誤標陷阱兩條，且皆為合法 verdict', () => {
  const verdicts = case002.claims.map((c) => c.verdict);
  for (const v of verdicts) {
    assert.ok(VERDICT_IDS.includes(v), `非法 verdict：${v}`);
  }
  const counts = verdicts.reduce((acc, v) => {
    acc[v] = (acc[v] || 0) + 1;
    return acc;
  }, {});
  for (const v of ['fabricated_source', 'unsupported', 'outdated', 'leap', 'cherry_pick']) {
    assert.equal(counts[v], 1, `verdict ${v} 應恰好出現一次`);
  }
  assert.equal(counts.supported, 2, 'supported 誤標陷阱應有兩條');
});

test('scenes 對應：NPC 場景與文件 location 都在案件 scenes 清單內', () => {
  const scenes = case002.scenes || {};
  assert.ok(scenes.hub && scenes.news && scenes.archive, 'scenes 應含 hub/news/archive');
  for (const npc of case002.npcs) {
    assert.ok(scenes[npc.scene], `NPC ${npc.id} 的場景 ${npc.scene} 不在 scenes 清單`);
  }
  for (const doc of case002.documents) {
    assert.ok(scenes[doc.location], `文件 ${doc.id} 的 location ${doc.location} 不在 scenes 清單`);
  }
});

test('每份文件都有取得路徑：被 NPC givesDocument 給出，或被主張引用', () => {
  const given = new Set(
    case002.npcs.flatMap((n) => n.dialogues.map((d) => d.givesDocument).filter(Boolean)),
  );
  const referenced = new Set(case002.claims.flatMap((c) => c.relatedEvidence || []));
  const docIds = new Set(case002.documents.map((d) => d.id));
  for (const doc of case002.documents) {
    assert.ok(
      given.has(doc.id) || referenced.has(doc.id),
      `文件 ${doc.id} 沒有取得路徑（孤兒文件）`,
    );
    assert.ok(docIds.has(doc.id));
  }
  for (const claim of case002.claims) {
    for (const ev of claim.relatedEvidence || []) {
      assert.ok(docIds.has(ev), `claim ${claim.id} 引用了不存在的文件 ${ev}`);
    }
  }
  for (const npc of case002.npcs) {
    for (const dlg of npc.dialogues) {
      if (dlg.givesDocument) {
        assert.ok(docIds.has(dlg.givesDocument), `NPC ${npc.id} 給出的 ${dlg.givesDocument} 不存在`);
      }
    }
  }
});

test('NPC 結構：greeting 非空、對話有 prompt 與 reply、線索與文件指向存在內容', () => {
  const docIds = new Set(case002.documents.map((d) => d.id));
  for (const npc of case002.npcs) {
    assert.ok(typeof npc.greeting === 'string' && npc.greeting.trim().length > 0, `NPC ${npc.id} 缺問候`);
    assert.ok(Array.isArray(npc.dialogues) && npc.dialogues.length >= 2, `NPC ${npc.id} 對話少於兩句`);
    for (const dlg of npc.dialogues) {
      assert.ok(typeof dlg.prompt === 'string' && dlg.prompt.trim().length > 0, `對話 ${dlg.id} 缺提問`);
      assert.ok(typeof dlg.reply === 'string' && dlg.reply.trim().length > 0, `對話 ${dlg.id} 缺回覆`);
      if (dlg.givesDocument) assert.ok(docIds.has(dlg.givesDocument));
    }
  }
});

test('必要欄位非空：title、client 四欄、hints 三條、結尾與計分', () => {
  assert.equal(case002.id, 'case002');
  assert.ok(typeof case002.title === 'string' && case002.title.trim().length > 0);
  for (const key of ['name', 'role', 'brief', 'question']) {
    assert.ok(
      typeof case002.client[key] === 'string' && case002.client[key].trim().length > 0,
      `client.${key} 不可為空`,
    );
  }
  assert.ok(Array.isArray(case002.hints) && case002.hints.length === 3, 'hints 應為三條');
  for (const h of case002.hints) {
    assert.ok(typeof h === 'string' && h.trim().length > 0, 'hint 不可為空');
  }
  for (const key of ['adopt', 'conditional', 'hold']) {
    assert.ok(
      case002.ending[key] && typeof case002.ending[key].text === 'string' && case002.ending[key].text.trim().length > 0,
      `ending.${key}.text 不可為空`,
    );
  }
  assert.ok(['adopt', 'conditional', 'hold'].includes(case002.ending.ideal.decision), 'ideal.decision 非法');
  assert.ok(
    case002.ending.ideal.minAccuracy >= 0 && case002.ending.ideal.minAccuracy <= 1,
    'ideal.minAccuracy 應在 0–1 之間',
  );
  const scoring = case002.scoring || {};
  for (const key of [
    'claimWeight',
    'falsePositivePenalty',
    'followUpWeight',
    'evidenceLinkWeight',
    'decisionWeight',
    'evidencePickWeight',
  ]) {
    assert.ok(typeof scoring[key] === 'number' && scoring[key] >= 0, `scoring.${key} 應為非負數字`);
  }
});

test('interviewCastFor(case002)：卡司為城市新聞社四位角色，不殘留 case001 文字', () => {
  const cast = interviewCastFor(case002);
  assert.equal(cast.length, 4);
  assert.deepEqual(
    cast.map((m) => m.npcId),
    ['n1', 'n2', 'n3', 'n4'],
  );
  for (const member of cast) {
    const text = `${member.persona}${member.facts.join('')}`;
    assert.ok(!text.includes('case001'), `${member.name} 的人設殘留 case001 參照`);
    assert.ok(!text.includes('智慧學園'), `${member.name} 的人設殘留 case001 場景文字`);
  }
});