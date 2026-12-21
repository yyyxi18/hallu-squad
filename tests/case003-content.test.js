// tests/case003-content.test.js — 案件 003「被美化的數字」內容測試
// 涵蓋：R0 驗證器 0 error、結構數量、id 唯一、followUp 恰好一個 correct、
//       必要欄位存在且非空、場景與位置參照、計分結構、結尾結構、繁體中文檢查。
// 執行：node --test tests/case003-content.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import { case003 } from '../src/data/cases/case003.js';
import { validateCase } from '../src/engine/case-validator.js';
import { case006 } from '../src/data/cases/case006.js';

/** 常見簡體字黑名單（以 Unicode 碼位表示，避免偵測樣板自身被掃描器誤判；只收繁體文件不會合法出現的字，避開已知 OpenCC 誤報字）。 */
const SIMPLIFIED_BLACKLIST = [0x6570,0x62A5,0x8BC1,0x8C03,0x8D44,0x89C4,0x65F6,0x53D1,0x5BF9,0x8FC7,0x8FDB,0x8FD8,0x8BA9,0x95EE,0x5173,0x4E1C,0x4E3A,0x5904,0x4E49,0x4E50,0x9A6C,0x9C7C,0x8425,0x8FD0,0x9012,0x7EE9,0x95F4,0x5386,0x663E,0x7ED3,0x8BBA,0x9A8C,0x76D8,0x4E2A].map((cp) => String.fromCodePoint(cp)).join('');

/** 走訪物件所有字串值，回傳 [{path, value}]。 */
function collectStrings(value, path = '(root)', out = []) {
  if (typeof value === 'string') {
    out.push({ path, value });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collectStrings(v, `${path}[${i}]`, out));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) collectStrings(v, `${path}.${k}`, out);
  }
  return out;
}

const isNonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

/* ---------- R0 驗證器 ---------- */

test('case003 通過 R0 驗證器：0 error', () => {
  const result = validateCase(case003);
  assert.deepEqual(
    result.errors,
    [],
    `case003 驗證錯誤：${result.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`,
  );
  assert.ok(result.ok);
});

/* ---------- 結構數量 ---------- */

test('case003 結構：claims 6–8、documents 4–6、NPC 5 人、hints 3 條', () => {
  assert.ok(case003.claims.length >= 6 && case003.claims.length <= 8,
    `claims 數量 ${case003.claims.length} 應為 6–8`);
  assert.ok(case003.documents.length >= 4 && case003.documents.length <= 6,
    `documents 數量 ${case003.documents.length} 應為 4–6`);
  assert.equal(case003.npcs.length, 5, 'case003 應有 5 個 NPC（三角色＋圖書館員＋鑑識教官）');
  assert.equal(case003.hints.length, 3, 'hints 應為 3 條分級提示');
  assert.equal(case003.version ?? 1, 1);
  assert.equal(case003.id, 'case003');
  assert.equal(case003.title, '被美化的數字');
});

test('verdict 組成：含 supported 誤標陷阱與 fabricated_source，且非全部同一種', () => {
  const verdicts = case003.claims.map((c) => c.verdict);
  assert.ok(verdicts.includes('supported'), '應含至少一條 supported（誤標陷阱）');
  assert.ok(verdicts.includes('fabricated_source'), '應含至少一條 fabricated_source');
  assert.ok(new Set(verdicts).size >= 3, 'verdict 覆蓋率不足：' + verdicts.join(','));
});

/* ---------- id 唯一性 ---------- */

test('id 唯一：claims、documents、npcs、dialogues 全部不重複', () => {
  const ids = [];
  for (const c of case003.claims) ids.push(c.id);
  for (const d of case003.documents) ids.push(d.id);
  for (const n of case003.npcs) {
    ids.push(n.id);
    for (const dlg of n.dialogues) ids.push(dlg.id);
  }
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual(dupes, [], `id 重複：${dupes.join(',')}`);
});

/* ---------- followUp 結構 ---------- */

test('每條 claim 的 followUp 恰好一個 correct，選項皆具 text 與 feedback', () => {
  for (const c of case003.claims) {
    assert.ok(isNonEmpty(c.followUp?.q), `${c.id} 缺少 followUp.q`);
    assert.ok(c.followUp.options.length >= 2, `${c.id} followUp 選項少於 2 個`);
    const correct = c.followUp.options.filter((o) => o.correct === true);
    assert.equal(correct.length, 1, `${c.id} followUp 正確選項應恰好一個，目前 ${correct.length} 個`);
    for (const o of c.followUp.options) {
      assert.ok(isNonEmpty(o.text), `${c.id} 選項缺少 text`);
      assert.ok(isNonEmpty(o.feedback), `${c.id} 選項缺少 feedback`);
    }
  }
});

/* ---------- 必要欄位存在且非空 ---------- */

test('必要欄位存在且非空：client、claims、documents、npcs、hints、ending', () => {
  for (const key of ['name', 'role', 'brief', 'question']) {
    assert.ok(isNonEmpty(case003.client[key]), `client.${key} 缺失或為空`);
  }
  for (const c of case003.claims) {
    for (const key of ['id', 'text', 'verdict', 'explanation']) {
      assert.ok(isNonEmpty(c[key]), `${c.id} 缺少 ${key}`);
    }
    assert.ok(Array.isArray(c.relatedEvidence) && c.relatedEvidence.length >= 1,
      `${c.id} relatedEvidence 必須至少引用一份文件`);
    assert.ok(c.text.length >= 10 && c.text.length <= 200,
      `${c.id} claim 文字長度 ${c.text.length} 超出建議範圍 10–200`);
  }
  for (const d of case003.documents) {
    for (const key of ['id', 'title', 'source', 'date', 'location', 'body']) {
      assert.ok(isNonEmpty(d[key]), `${d.id} 缺少 ${key}`);
    }
  }
  for (const n of case003.npcs) {
    for (const key of ['id', 'name', 'role', 'scene', 'greeting']) {
      assert.ok(isNonEmpty(n[key]), `${n.id} 缺少 ${key}`);
    }
    assert.ok(Array.isArray(n.dialogues) && n.dialogues.length >= 1, `${n.id} 缺少對話`);
    for (const dlg of n.dialogues) {
      assert.ok(isNonEmpty(dlg.prompt) && isNonEmpty(dlg.reply), `${n.id}/${dlg.id} prompt 或 reply 為空`);
    }
  }
  for (const h of case003.hints) assert.ok(isNonEmpty(h), 'hints 含空字串');
  for (const key of ['adopt', 'conditional', 'hold']) {
    assert.ok(isNonEmpty(case003.ending[key]?.text), `ending.${key}.text 缺失`);
  }
});

test('文件取得路徑：每份文件都被 claim 引用或由 NPC givesDocument 給出（無孤兒文件）', () => {
  const docIds = new Set(case003.documents.map((d) => d.id));
  const reachable = new Set();
  for (const c of case003.claims) {
    for (const id of c.relatedEvidence) {
      assert.ok(docIds.has(id), `${c.id} 引用了不存在的文件 ${id}`);
      reachable.add(id);
    }
  }
  for (const n of case003.npcs) {
    for (const dlg of n.dialogues) {
      if (dlg.givesDocument) {
        assert.ok(docIds.has(dlg.givesDocument), `${n.id}/${dlg.id} 給出不存在的文件 ${dlg.givesDocument}`);
        reachable.add(dlg.givesDocument);
      }
    }
  }
  const orphans = case003.documents.filter((d) => !reachable.has(d.id));
  assert.deepEqual(orphans.map((d) => d.id), [], `孤兒文件：${orphans.map((d) => d.id).join(',')}`);
});

/* ---------- 場景 ---------- */

test('案件自帶場景：tech 場景存在，NPC 與文件位置都在場景清單內', () => {
  const scenes = Object.keys(case003.scenes);
  assert.ok(scenes.includes('tech'), 'case003 應含 tech 場景');
  assert.equal(case003.scenes.tech, '科技企業大樓');
  assert.ok(scenes.includes('hub') && scenes.includes('archive'));
  for (const n of case003.npcs) {
    assert.ok(scenes.includes(n.scene), `${n.name} 的場景 ${n.scene} 不在案件場景清單`);
  }
  for (const d of case003.documents) {
    assert.ok(scenes.includes(d.location), `${d.id} 的 location ${d.location} 不在案件場景清單`);
  }
});

/* ---------- 計分與結局 ---------- */

test('scoring 直接沿用 case006 結構（六權重皆為正）', () => {
  assert.deepEqual(case003.scoring, case006.scoring);
  const keys = ['claimWeight', 'falsePositivePenalty', 'followUpWeight',
    'evidenceLinkWeight', 'decisionWeight', 'evidencePickWeight'];
  for (const key of keys) {
    assert.ok(typeof case003.scoring[key] === 'number' && case003.scoring[key] > 0,
      `scoring.${key} 必須為正數`);
  }
});

test('ending：ideal 為 conditional／minAccuracy 0.7', () => {
  assert.equal(case003.ending.ideal.decision, 'conditional');
  assert.equal(case003.ending.ideal.minAccuracy, 0.7);
});

/* ---------- 委託框架（2026-12-21 拍板） ---------- */

test('委託框架：企業內部控制人委託、僅簡報出場（無對應 NPC）', () => {
  assert.ok(case003.client.role.includes('內部控制'), 'client.role 應為企業內部控制人');
  assert.ok(case003.client.brief.includes('內部控制'), 'client.brief 應說明內部控制人委託背景');
  assert.ok(case003.client.question.includes('報告'), 'client.question 應圍繞報告結論');
  // 內部控制人僅簡報出場：NPC 名單中不得有其角色。
  for (const n of case003.npcs) {
    assert.ok(!n.role.includes('內部控制'), `委託人不應出現在 NPC 清單：${n.name}`);
  }
  // 三個場景角色與常客齊備。
  const names = case003.npcs.map((n) => n.name);
  for (const expect of ['梁安琪', '鄭子衡', '沈宜庭', '圖書館員', '鑑識教官']) {
    assert.ok(names.includes(expect), `缺少角色：${expect}`);
  }
});

/* ---------- 繁體中文 ---------- */

test('全案件文字為繁體：無常見簡體字混入', () => {
  const offenders = [];
  for (const { path, value } of collectStrings(case003)) {
    for (const ch of value) {
      if (SIMPLIFIED_BLACKLIST.includes(ch)) offenders.push(`${path}: ${ch}（${value.slice(0, 30)}…）`);
    }
  }
  assert.deepEqual(offenders, [], `發現簡體字：\n${offenders.join('\n')}`);
});