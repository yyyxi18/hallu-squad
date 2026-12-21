// tests/growth.test.js — 成長系統基礎版（經驗值、調查員階級、案件紀錄）單元測試
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORAGE_KEY, RANKS, rankFor, createEmptyProfile, xpForCaseResult,
  recordCaseResult, loadProfile, saveProfile,
} from '../src/engine/growth.js';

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

/* ---------- 常數與階級 ---------- */

test('STORAGE_KEY：跨案件共用的固定鍵值', () => {
  assert.equal(STORAGE_KEY, 'hallucination-investigation-v1:profile');
});

test('RANKS：三階級依序排列、門檻遞增', () => {
  assert.equal(RANKS.length, 3);
  assert.deepEqual(RANKS.map((r) => r.id), ['intern', 'senior', 'chief']);
  assert.deepEqual(RANKS.map((r) => r.name), ['見習調查員', '資深調查員', '首席調查員']);
  assert.equal(RANKS[0].minXp, 0);
  assert.equal(RANKS[1].minXp, 300);
  assert.equal(RANKS[2].minXp, 800);
  for (let i = 1; i < RANKS.length; i += 1) {
    assert.ok(RANKS[i].minXp > RANKS[i - 1].minXp);
  }
});

test('rankFor：門檻邊界（0／299／300／799／800／1200）', () => {
  assert.equal(rankFor(0).id, 'intern');
  assert.equal(rankFor(299).id, 'intern');
  assert.equal(rankFor(300).id, 'senior');
  assert.equal(rankFor(799).id, 'senior');
  assert.equal(rankFor(800).id, 'chief');
  assert.equal(rankFor(1200).id, 'chief');
});

test('rankFor：非法輸入（負數、NaN、字串）視為 0 經驗', () => {
  assert.equal(rankFor(-50).id, 'intern');
  assert.equal(rankFor(Number.NaN).id, 'intern');
  assert.equal(rankFor('abc').id, 'intern');
  assert.equal(rankFor(undefined).id, 'intern');
});

test('rankFor：回傳的階級物件含 id／name／minXp', () => {
  const rank = rankFor(350);
  assert.deepEqual(rank, RANKS[1]);
});

/* ---------- XP 計算 ---------- */

test('xpForCaseResult：首次結案＝100＋round(accuracy×100)', () => {
  assert.equal(xpForCaseResult({ accuracy: 0.5, decision: 'conditional', firstClear: true }), 150);
  assert.equal(xpForCaseResult({ accuracy: 0.1249, decision: 'adopt', firstClear: true }), 112);
  assert.equal(xpForCaseResult({ accuracy: 0.125, decision: 'adopt', firstClear: true }), 113);
});

test('xpForCaseResult：accuracy 邊界 0 與 1', () => {
  assert.equal(xpForCaseResult({ accuracy: 0, decision: 'hold', firstClear: true }), 100);
  assert.equal(xpForCaseResult({ accuracy: 1, decision: 'hold', firstClear: true }), 200);
});

test('xpForCaseResult：accuracy 超界夾在 0–1、上限 200', () => {
  assert.equal(xpForCaseResult({ accuracy: 1.4, decision: 'adopt', firstClear: true }), 200);
  assert.equal(xpForCaseResult({ accuracy: -0.5, decision: 'adopt', firstClear: true }), 100);
  assert.equal(xpForCaseResult({ accuracy: Number.NaN, decision: 'adopt', firstClear: true }), 100);
});

test('xpForCaseResult：重複結案一律 0（避免洗經驗）', () => {
  assert.equal(xpForCaseResult({ accuracy: 1, decision: 'adopt', firstClear: false }), 0);
  assert.equal(xpForCaseResult({ accuracy: 0, decision: 'adopt', firstClear: false }), 0);
  assert.equal(xpForCaseResult({ firstClear: false }), 0);
  assert.equal(xpForCaseResult({}), 0); // firstClear 未給值視為非首次
});

/* ---------- recordCaseResult ---------- */

test('recordCaseResult：首次結案記帳、純函式不改原物件', () => {
  const original = createEmptyProfile();
  const snapshot = JSON.parse(JSON.stringify(original));
  const result = recordCaseResult(original, {
    caseId: 'case001', accuracy: 0.85, decision: 'conditional', now: '2026-12-22T08:00:00.000Z',
  });
  // 原物件完全未被修改（深層比對）
  assert.deepEqual(original, snapshot);
  assert.notEqual(result.profile, original);
  assert.notEqual(result.profile.cases, original.cases);
  // 回傳內容
  assert.equal(result.xpGained, 185); // 100 + round(85)
  assert.equal(result.rankUp, false);
  assert.equal(result.profile.xp, 185);
  assert.equal(result.profile.rank, 'intern');
  assert.deepEqual(result.profile.cases.case001, {
    accuracy: 0.85,
    decision: 'conditional',
    firstClear: true,
    completedAt: '2026-12-22T08:00:00.000Z',
  });
});

test('recordCaseResult：重複結案不給經驗、不覆蓋首次紀錄', () => {
  let profile = createEmptyProfile();
  const first = recordCaseResult(profile, {
    caseId: 'case001', accuracy: 0.5, decision: 'adopt', now: '2026-01-01T00:00:00.000Z',
  });
  profile = first.profile;
  const again = recordCaseResult(profile, {
    caseId: 'case001', accuracy: 1, decision: 'hold', now: '2026-06-01T00:00:00.000Z',
  });
  assert.equal(again.xpGained, 0);
  assert.equal(again.rankUp, false);
  assert.equal(again.profile.xp, profile.xp);
  // 首次紀錄保留，不被第二次結案覆蓋
  assert.deepEqual(again.profile.cases.case001, profile.cases.case001);
});

test('recordCaseResult：rankUp 偵測（跨階級門檻）', () => {
  // 250 ＋ 首次結案 100 → 350，越過 300 門檻升資深
  const start = { xp: 250, rank: 'intern', cases: {} };
  const up = recordCaseResult(start, { caseId: 'case006', accuracy: 0, decision: 'adopt', now: '2026-12-22T00:00:00.000Z' });
  assert.equal(up.xpGained, 100);
  assert.equal(up.rankUp, true);
  assert.equal(up.profile.rank, 'senior');
  assert.equal(up.profile.xp, 350);

  // 同樣分數但沒跨門檻：不升階
  const stay = recordCaseResult({ xp: 100, rank: 'intern', cases: {} }, { caseId: 'caseX', accuracy: 0.5, decision: 'adopt', now: '2026-12-22T00:00:00.000Z' });
  assert.equal(stay.rankUp, false);
  assert.equal(stay.profile.rank, 'intern');

  // 重複結案即使經驗再高也不升階（0 經驗）
  const repeated = recordCaseResult({ xp: 900, rank: 'chief', cases: { case001: { accuracy: 1, decision: 'adopt', firstClear: true, completedAt: '2026-01-01T00:00:00.000Z' } } }, { caseId: 'case001', accuracy: 1, decision: 'adopt', now: '2026-12-22T00:00:00.000Z' });
  assert.equal(repeated.xpGained, 0);
  assert.equal(repeated.rankUp, false);
});

test('recordCaseResult：now 未提供時自動補 ISO 時間戳', () => {
  const result = recordCaseResult(createEmptyProfile(), { caseId: 'case001', accuracy: 0.5, decision: 'adopt' });
  const record = result.profile.cases.case001;
  assert.ok(typeof record.completedAt === 'string' && record.completedAt.length > 0);
  assert.ok(!Number.isNaN(Date.parse(record.completedAt)), 'completedAt 可解析為日期');
});

test('recordCaseResult：無效輸入不崩潰、不記帳', () => {
  const base = createEmptyProfile();
  const bad = recordCaseResult(base, { caseId: '', accuracy: 1, decision: 'adopt' });
  assert.equal(bad.xpGained, 0);
  assert.equal(bad.rankUp, false);
  assert.equal(bad.profile.xp, 0);
  assert.deepEqual(bad.profile.cases, {});
  const noProfile = recordCaseResult(null, { caseId: 'case001', accuracy: 1, decision: 'adopt', now: '2026-12-22T00:00:00.000Z' });
  assert.equal(noProfile.profile.xp, 200);
});

/* ---------- loadProfile／saveProfile ---------- */

test('saveProfile／loadProfile：往返一致', () => {
  const storage = fakeStorage();
  const recorded = recordCaseResult(createEmptyProfile(), {
    caseId: 'case001', accuracy: 0.9, decision: 'adopt', now: '2026-12-22T00:00:00.000Z',
  });
  assert.equal(saveProfile(storage, recorded.profile), true);
  assert.ok(storage._dump()[STORAGE_KEY], '寫入使用固定的 STORAGE_KEY');
  const loaded = loadProfile(storage);
  assert.deepEqual(loaded, recorded.profile);
});

test('loadProfile：無存檔回傳空白檔案', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadProfile(storage), createEmptyProfile());
});

test('loadProfile：損毀 JSON 回傳空白檔案、不丟例外', () => {
  for (const garbage of ['{不是 JSON', 'null', '[]', '123', '"文字"']) {
    const storage = fakeStorage({ [STORAGE_KEY]: garbage });
    assert.deepEqual(loadProfile(storage), createEmptyProfile(), `損壞輸入：${garbage}`);
  }
});

test('loadProfile：缺欄位修復（xp 缺、cases 缺、rank 與 xp 不符）', () => {
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ xp: 350 }) });
  const loaded = loadProfile(storage);
  assert.equal(loaded.xp, 350);
  assert.equal(loaded.rank, 'senior'); // rank 以 xp 重新推算
  assert.deepEqual(loaded.cases, {});

  const storage2 = fakeStorage({ [STORAGE_KEY]: JSON.stringify({ xp: -5, rank: 'chief', cases: null }) });
  const loaded2 = loadProfile(storage2);
  assert.equal(loaded2.xp, 0);
  assert.equal(loaded2.rank, 'intern'); // 負經驗歸零、階級重算
  assert.deepEqual(loaded2.cases, {});
});

test('loadProfile：案件紀錄缺欄位逐筆修復', () => {
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify({
      xp: 100,
      rank: 'intern',
      cases: {
        case001: { accuracy: '0.7' },                 // accuracy 是字串、缺其他欄位
        case006: { accuracy: 5, decision: 42 },       // accuracy 超界、decision 非字串
        broken: '不是物件',                            // 非法項目跳過
        case999: null,
      },
    }),
  });
  const loaded = loadProfile(storage);
  assert.equal(loaded.cases.case001.accuracy, 0.7);
  assert.equal(loaded.cases.case001.firstClear, false);
  assert.equal(loaded.cases.case001.completedAt, '');
  assert.equal(loaded.cases.case001.decision, null);
  assert.equal(loaded.cases.case006.accuracy, 1); // 夾在 1
  assert.equal(loaded.cases.case006.decision, null);
  assert.equal('broken' in loaded.cases, false);
  assert.equal('case999' in loaded.cases, false);
});

test('saveProfile：storage 不可用或寫入失敗回傳 false、不丟例外', () => {
  assert.equal(saveProfile(null, createEmptyProfile()), false);
  const broken = {
    getItem: () => null,
    setItem: () => { throw new Error('隱私模式'); },
  };
  assert.equal(saveProfile(broken, createEmptyProfile()), false);
});