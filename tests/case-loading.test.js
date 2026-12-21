// tests/case-loading.test.js — R3 多案件載入測試
// 涵蓋：case006 通過 R0 驗證器、註冊表條目與案件檔一致（id／exportName／path、可 import）、
//       saveKeyFor 鍵格式、舊存檔鍵遷移邏輯（migrateLegacySave 純函式）。
// 執行：node --test tests/*.test.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  CASE_REGISTRY,
  findCaseEntry,
  latestCaseEntry,
  nodeCaseUrl,
  browserImportSpecifier,
  saveKeyFor,
  parseSaveKey,
} from '../src/engine/case-registry.js';
import { validateCase } from '../src/engine/case-validator.js';
import { migrateLegacySave, migrateRenamedSave, RENUMBERED_CASE_IDS, LEGACY_SAVE_KEY } from '../src/engine/state.js';
import { case001 } from '../src/data/case001.js';
import { case006 } from '../src/data/cases/case006.js';
import {
  buildCaseCharacterContext,
  pickGenericFallbackReply,
  INTERVIEW_GENERIC_PERSONAS,
  INTERVIEW_ORDER,
} from '../src/data/interview.js';

/** 建立假的 Web Storage（供 migrateLegacySave 測試）。 */
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

/* ---------- case006 通過 R0 驗證器 ---------- */

test('case006 通過 R0 驗證器：0 error', () => {
  const result = validateCase(case006);
  assert.deepEqual(result.errors, [], `case006 驗證錯誤：${result.errors.map((e) => e.path + ' ' + e.message).join('; ')}`);
  assert.ok(result.ok);
});

test('case006 結構符合任務要求：6 claims／4 documents／4 NPC，含 fabricated_source 與 unsupported', () => {
  assert.equal(case006.claims.length, 6);
  assert.equal(case006.documents.length, 4);
  assert.equal(case006.npcs.length, 4);
  const verdicts = case006.claims.map((c) => c.verdict);
  assert.ok(verdicts.includes('fabricated_source'), '至少一條 fabricated_source');
  assert.ok(verdicts.includes('unsupported'), '至少一條 unsupported');
});

test('case006 自帶場景清單：學園中央廚房是案件場景，NPC 與文件位置都在清單內且有場景圖', () => {
  const scenes = Object.keys(case006.scenes);
  assert.ok(scenes.includes('canteen'), 'case006 應含 canteen 場景');
  assert.equal(case006.scenes.canteen, '學園中央廚房');
  for (const npc of case006.npcs) {
    assert.ok(scenes.includes(npc.scene), `${npc.name} 的場景 ${npc.scene} 不在案件場景清單`);
  }
  for (const doc of case006.documents) {
    assert.ok(scenes.includes(doc.location), `${doc.title} 的 location ${doc.location} 不在案件場景清單`);
  }
  // 每個場景都要有對應的場景圖（scenes.js 以 src/art/<scene>.webp 載入）。
  for (const scene of scenes) {
    assert.ok(existsSync(fileURLToPath(new URL(`../src/art/${scene}.webp`, import.meta.url))), `場景圖缺少：${scene}.webp`);
  }
  // case001 未定義 scenes → 沿用全域 SCENES（向後相容）。
  assert.equal(case001.scenes, undefined);
});

test('case006 scoring 與 case001 六權重一致（多案件化不改計分）', () => {
  assert.deepEqual(case006.scoring, case001.scoring);
  const keys = ['claimWeight', 'falsePositivePenalty', 'followUpWeight', 'evidenceLinkWeight', 'decisionWeight', 'evidencePickWeight'];
  for (const key of keys) assert.ok(Object.hasOwn(case006.scoring, key), 'scoring 缺少 ' + key);
});

/* ---------- 註冊表條目與案件檔一致 ---------- */

test('註冊表含 case001 與 case006，且 latestCaseEntry 可解析', () => {
  const ids = CASE_REGISTRY.map((entry) => entry.id);
  assert.ok(ids.includes('case001'));
  assert.ok(ids.includes('case006'));
  assert.equal(findCaseEntry('case006').id, 'case006');
  assert.equal(latestCaseEntry('case006').version, 1);
  assert.equal(findCaseEntry('case999'), null);
});

test('每個註冊條目：檔案存在、可 import、exportName 匯出存在且 id／title 與條目一致', async () => {
  for (const entry of CASE_REGISTRY) {
    const url = nodeCaseUrl(entry);
    assert.ok(existsSync(fileURLToPath(url)), `案件檔不存在：${entry.path}`);
    const mod = await import(url);
    const data = mod[entry.exportName];
    assert.ok(data, `缺少具名匯出：${entry.exportName}`);
    assert.equal(data.id, entry.id, `${entry.id} 案件內 id 與條目不一致`);
    assert.equal(data.title, entry.title, `${entry.id} 案件內 title 與條目不一致`);
    // 瀏覽器 specifier 與 Node URL 都導向同一案件檔。
    assert.ok(browserImportSpecifier(entry).endsWith(entry.path));
  }
});

test('case006 註冊條目路徑指向 cases/case006.js', () => {
  const entry = findCaseEntry('case006');
  assert.equal(entry.path, 'src/data/cases/case006.js');
  assert.equal(entry.exportName, 'case006');
  assert.ok(entry.description && entry.description.length > 0);
});

/* ---------- 存檔鍵與舊鍵遷移 ---------- */

test('saveKeyFor 依案件與版本區分，parseSaveKey 可還原', () => {
  const key = saveKeyFor('case001', 1);
  assert.equal(key, 'hallucination-investigation-v1:case001@v1');
  assert.deepEqual(parseSaveKey(key), { id: 'case001', version: 1 });
  assert.notEqual(saveKeyFor('case001', 1), saveKeyFor('case006', 1));
  assert.notEqual(saveKeyFor('case001', 1), saveKeyFor('case001', 2));
  // 舊鍵不可被 parseSaveKey 誤判為案件鍵。
  assert.equal(parseSaveKey(LEGACY_SAVE_KEY), null);
});

test('migrateLegacySave：新鍵不存在＋舊鍵存在 → 內容搬到新鍵並刪除舊鍵', () => {
  const legacyState = JSON.stringify({ phase: 'investigate', started: true });
  const storage = fakeStorage({ [LEGACY_SAVE_KEY]: legacyState });
  const target = saveKeyFor('case001', 1);
  assert.equal(migrateLegacySave(storage, target), true);
  assert.equal(storage.getItem(target), legacyState);
  assert.equal(storage.getItem(LEGACY_SAVE_KEY), null);
});

test('migrateLegacySave：新鍵已有內容 → 不覆蓋，僅刪除舊鍵', () => {
  const storage = fakeStorage({
    [LEGACY_SAVE_KEY]: '{"phase":"briefing"}',
    [saveKeyFor('case001', 1)]: '{"phase":"investigate"}',
  });
  assert.equal(migrateLegacySave(storage, saveKeyFor('case001', 1)), true);
  assert.equal(storage.getItem(saveKeyFor('case001', 1)), '{"phase":"investigate"}');
  assert.equal(storage.getItem(LEGACY_SAVE_KEY), null);
});

test('migrateLegacySave：舊鍵不存在 → 不動任何資料、回傳 false', () => {
  const storage = fakeStorage({ [saveKeyFor('case006', 1)]: '{}' });
  const before = storage.map.size;
  assert.equal(migrateLegacySave(storage, saveKeyFor('case001', 1)), false);
  assert.equal(storage.map.size, before);
});

test('migrateLegacySave：不同案件的存檔鍵不會被彼此的遷移影響', () => {
  const legacyState = '{"phase":"results"}';
  const storage = fakeStorage({ [LEGACY_SAVE_KEY]: legacyState });
  migrateLegacySave(storage, saveKeyFor('case001', 1));
  // case006 的鍵仍為空（遷移只發生在新鍵不存在時、且只搬一次）。
  assert.equal(storage.getItem(saveKeyFor('case006', 1)), null);
  // 舊鍵已刪除，再對 case006 遷移時已無舊鍵可搬。
  assert.equal(migrateLegacySave(storage, saveKeyFor('case006', 1)), false);
  assert.equal(storage.getItem(saveKeyFor('case001', 1)), legacyState);
});

/* ---------- 案件重新編號遷移（case002 午餐案件 → case006） ---------- */

test('RENUMBERED_CASE_IDS：午餐案件重新編號對照存在（含 case007 短暫窗口期）', () => {
  assert.deepEqual(RENUMBERED_CASE_IDS.case006, ['case002', 'case007']);
});

test('migrateRenamedSave：新鍵不存在＋舊鍵存在 → 內容搬到新鍵並刪除舊鍵', () => {
  const oldState = JSON.stringify({ phase: 'investigate', started: true });
  const storage = fakeStorage({ [saveKeyFor('case002', 1)]: oldState });
  assert.equal(migrateRenamedSave(storage, 'case006', 1), true);
  assert.equal(storage.getItem(saveKeyFor('case006', 1)), oldState);
  assert.equal(storage.getItem(saveKeyFor('case002', 1)), null);
});

test('migrateRenamedSave：新鍵已有內容 → 不覆蓋，僅刪除舊鍵', () => {
  const storage = fakeStorage({
    [saveKeyFor('case002', 1)]: '{"phase":"briefing"}',
    [saveKeyFor('case006', 1)]: '{"phase":"investigate"}',
  });
  assert.equal(migrateRenamedSave(storage, 'case006', 1), true);
  assert.equal(storage.getItem(saveKeyFor('case006', 1)), '{"phase":"investigate"}');
  assert.equal(storage.getItem(saveKeyFor('case002', 1)), null);
});

test('migrateRenamedSave：舊鍵不存在或非重新編號案件 → 回傳 false、不動資料', () => {
  const storage = fakeStorage({ [saveKeyFor('case001', 1)]: '{}' });
  const before = storage.map.size;
  assert.equal(migrateRenamedSave(storage, 'case001', 1), false);
  assert.equal(storage.map.size, before);
});

test('migrateRenamedSave：case007 窗口期舊鍵也能遷移到 case006', () => {
  const oldState = JSON.stringify({ phase: 'results', decision: 'conditional' });
  const storage = fakeStorage({ [saveKeyFor('case007', 1)]: oldState });
  assert.equal(migrateRenamedSave(storage, 'case006', 1), true);
  assert.equal(storage.getItem(saveKeyFor('case006', 1)), oldState);
  assert.equal(storage.getItem(saveKeyFor('case007', 1)), null);
});

/* ---------- 多案件角色脈絡（前後端共用邏輯） ---------- */

test('buildCaseCharacterContext：四位角色都取得 case006 的案件脈絡、人設為通用版', () => {
  for (const characterId of INTERVIEW_ORDER) {
    const { persona, facts } = buildCaseCharacterContext(case006, characterId);
    assert.ok(persona && persona.length > 0, `${characterId} 缺少人設`);
    assert.equal(persona, INTERVIEW_GENERIC_PERSONAS[characterId]);
    assert.ok(Array.isArray(facts) && facts.length > 0, `${characterId} 缺少可引用事實`);
    const joined = facts.join('\n');
    assert.ok(joined.includes('被美化營養午餐報告'), `${characterId} 的事實未含當前案件標題`);
    if (characterId === 'librarian') {
      // 圖書館員應拿到文件內容摘要（含檢索紀錄文件）。
      assert.ok(joined.includes('中央資料庫檢索紀錄'));
    }
  }
});

test('pickGenericFallbackReply：四位角色都有備援且不捏造案件事實（字數合理）', () => {
  for (const characterId of INTERVIEW_ORDER) {
    const text = pickGenericFallbackReply(characterId, '報告裡的 35% 是真的嗎？');
    assert.ok(typeof text === 'string' && text.length > 0 && text.length < 200,
      `${characterId} 的備援回覆異常`);
  }
});