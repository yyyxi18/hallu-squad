// tests/sidequests.test.js — §8 支線任務：引擎（進度讀寫、完成記帳）與資料結構測試
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SIDEQUEST_STORAGE_KEY, createEmptySideQuestProgress, loadSideQuestProgress,
  saveSideQuestProgress, isSideQuestCompleted, completeSideQuest, countCompletedSideQuests,
} from '../src/engine/sidequests.js';
import { SIDEQUESTS, getSideQuest } from '../src/data/sidequests.js';
import { SKILLS } from '../src/engine/growth.js';

/** 假 storage：只要實作 Web Storage 的 getItem／setItem 即可測 */
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    _dump: () => Object.fromEntries(map),
  };
}

/* ---------- 引擎：常數與空進度 ---------- */

test('SIDEQUEST_STORAGE_KEY：跨案件共用的固定鍵值', () => {
  assert.equal(SIDEQUEST_STORAGE_KEY, 'hallucination-investigation-v1:sidequests');
});

test('createEmptySideQuestProgress：回傳空完成字典', () => {
  const p = createEmptySideQuestProgress();
  assert.deepEqual(p, { completed: {} });
  assert.deepEqual(p.completed, {});
});

/* ---------- 引擎：載入 ---------- */

test('loadSideQuestProgress：storage 為 null 時回傳空進度', () => {
  assert.deepEqual(loadSideQuestProgress(null), { completed: {} });
  assert.deepEqual(loadSideQuestProgress(undefined), { completed: {} });
});

test('loadSideQuestProgress：無存檔時回傳空進度', () => {
  const s = fakeStorage();
  assert.deepEqual(loadSideQuestProgress(s), { completed: {} });
});

test('loadSideQuestProgress：JSON 損毀時回傳空進度、不擲錯', () => {
  const s = fakeStorage({ [SIDEQUEST_STORAGE_KEY]: '{不是合法 JSON' });
  assert.deepEqual(loadSideQuestProgress(s), { completed: {} });
});

test('loadSideQuestProgress：非物件 JSON（陣列／字串）時回傳空進度', () => {
  const s1 = fakeStorage({ [SIDEQUEST_STORAGE_KEY]: '[1,2,3]' });
  assert.deepEqual(loadSideQuestProgress(s1), { completed: {} });
  const s2 = fakeStorage({ [SIDEQUEST_STORAGE_KEY]: '"字串"' });
  assert.deepEqual(loadSideQuestProgress(s2), { completed: {} });
});

test('loadSideQuestProgress：completed 欄位損毀時補成空物件', () => {
  const s = fakeStorage({ [SIDEQUEST_STORAGE_KEY]: JSON.stringify({ completed: '壞掉' }) });
  assert.deepEqual(loadSideQuestProgress(s), { completed: {} });
});

test('loadSideQuestProgress：合法存檔可讀回', () => {
  const saved = { completed: { sq_citation: '2026-12-21T00:00:00.000Z' } };
  const s = fakeStorage({ [SIDEQUEST_STORAGE_KEY]: JSON.stringify(saved) });
  assert.deepEqual(loadSideQuestProgress(s), saved);
});

/* ---------- 引擎：儲存 ---------- */

test('saveSideQuestProgress：寫入 JSON 後可讀回', () => {
  const s = fakeStorage();
  const p = completeSideQuest(createEmptySideQuestProgress(), 'sq_image', '2026-12-21T08:00:00.000Z');
  saveSideQuestProgress(s, p);
  assert.deepEqual(loadSideQuestProgress(s), p);
});

/* ---------- 引擎：完成狀態 ---------- */

test('isSideQuestCompleted：初始為 false', () => {
  const p = createEmptySideQuestProgress();
  assert.equal(isSideQuestCompleted(p, 'sq_citation'), false);
  assert.equal(isSideQuestCompleted(p, '不存在'), false);
});

test('isSideQuestCompleted：完成後為 true', () => {
  let p = createEmptySideQuestProgress();
  p = completeSideQuest(p, 'sq_citation', '2026-12-21T00:00:00.000Z');
  assert.equal(isSideQuestCompleted(p, 'sq_citation'), true);
  assert.equal(isSideQuestCompleted(p, 'sq_image'), false);
});

test('completeSideQuest：標記完成並記錄時間戳', () => {
  const p = completeSideQuest(createEmptySideQuestProgress(), 'sq_guide', '2026-12-21T12:34:56.000Z');
  assert.equal(p.completed.sq_guide, '2026-12-21T12:34:56.000Z');
});

test('completeSideQuest：不可變更新，不更動原進度', () => {
  const before = createEmptySideQuestProgress();
  const after = completeSideQuest(before, 'sq_citation', '2026-12-21T00:00:00.000Z');
  assert.notEqual(before, after);
  assert.deepEqual(before.completed, {});
  assert.equal(after.completed.sq_citation, '2026-12-21T00:00:00.000Z');
});

test('completeSideQuest：重複完成回傳同物件、不覆寫首次時間', () => {
  const first = completeSideQuest(createEmptySideQuestProgress(), 'sq_rumor', '2026-12-21T00:00:00.000Z');
  const second = completeSideQuest(first, 'sq_rumor', '2026-12-25T00:00:00.000Z');
  assert.equal(second, first);
  assert.equal(second.completed.sq_rumor, '2026-12-21T00:00:00.000Z');
});

test('countCompletedSideQuests：正確計數', () => {
  let p = createEmptySideQuestProgress();
  assert.equal(countCompletedSideQuests(p), 0);
  p = completeSideQuest(p, 'sq_citation', '2026-12-21T00:00:00.000Z');
  assert.equal(countCompletedSideQuests(p), 1);
  p = completeSideQuest(p, 'sq_image', '2026-12-21T00:00:00.000Z');
  p = completeSideQuest(p, 'sq_database', '2026-12-21T00:00:00.000Z');
  assert.equal(countCompletedSideQuests(p), 3);
  // 重複完成不增加計數
  p = completeSideQuest(p, 'sq_citation', '2026-12-22T00:00:00.000Z');
  assert.equal(countCompletedSideQuests(p), 3);
});

/* ---------- 資料：六條支線 ---------- */

test('SIDEQUESTS：恰好六條、id 不重複', () => {
  assert.equal(SIDEQUESTS.length, 6);
  const ids = SIDEQUESTS.map((q) => q.id);
  assert.equal(new Set(ids).size, 6);
});

test('SIDEQUESTS：每條都有完整欄位', () => {
  for (const q of SIDEQUESTS) {
    for (const k of ['id', 'title', 'icon', 'summary', 'goal', 'type', 'reward']) {
      assert.ok(k in q, `${q.id} 缺欄位 ${k}`);
      assert.ok(String(q[k]).length > 0 || typeof q[k] === 'object', `${q.id}.${k} 不可為空`);
    }
  }
});

test('SIDEQUESTS：type 僅限 collect／quiz／sort，且相對應資料完整', () => {
  for (const q of SIDEQUESTS) {
    assert.ok(['collect', 'quiz', 'sort'].includes(q.type), `${q.id} type 不合法`);
    if (q.type === 'collect') {
      assert.ok(Array.isArray(q.collect.locations) && q.collect.locations.length >= 1, `${q.id} collect.locations`);
      assert.ok(q.collect.intro && q.collect.complete, `${q.id} collect 文案`);
    } else if (q.type === 'quiz') {
      assert.ok(q.quiz.question, `${q.id} quiz.question`);
      assert.ok(Array.isArray(q.quiz.options) && q.quiz.options.length >= 2, `${q.id} quiz.options`);
      assert.ok(q.quiz.options.some((o) => o.correct), `${q.id} 需有正確答案`);
      assert.ok(q.quiz.intro && q.quiz.complete, `${q.id} quiz 文案`);
    } else {
      assert.ok(Array.isArray(q.sort.items) && q.sort.items.length >= 2, `${q.id} sort.items`);
      assert.ok(q.sort.intro && q.sort.complete, `${q.id} sort 文案`);
    }
  }
});

test('SIDEQUESTS：獎勵技能皆為合法的 SKILLS id、經驗為正整數', () => {
  const skillIds = new Set(SKILLS.map((s) => s.id));
  for (const q of SIDEQUESTS) {
    assert.ok(skillIds.has(q.reward.skill), `${q.id} reward.skill 不合法：${q.reward.skill}`);
    assert.ok(Number.isInteger(q.reward.skillXp) && q.reward.skillXp > 0, `${q.id} reward.skillXp 需為正整數`);
  }
});

test('SIDEQUESTS：六條支線標題與類型符合 §8 定義', () => {
  const expected = {
    sq_citation: 'collect', sq_image: 'quiz', sq_guide: 'collect',
    sq_researcher: 'quiz', sq_database: 'sort', sq_rumor: 'quiz',
  };
  for (const q of SIDEQUESTS) {
    assert.equal(q.type, expected[q.id], `${q.id} 類型應為 ${expected[q.id]}`);
  }
});

test('getSideQuest：可取回支線、未知 id 回傳 null', () => {
  assert.equal(getSideQuest('sq_citation')?.title, '遺失的引用');
  assert.equal(getSideQuest('不存在'), null);
  assert.equal(getSideQuest(null), null);
});