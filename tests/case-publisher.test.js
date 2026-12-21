// tests/case-publisher.test.js — 案件發布管線（R3）單元測試
// 執行：node --test tests/
// 注意：所有寫檔都導向 tmp/ 下的測試目錄，不污染 src/data/cases/。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  publishReviewedCase, nextCaseId, serializeCaseModule, insertRegistryEntry,
} from '../src/engine/case-publisher.js';
import { createReviewSession, decide, listItems } from '../src/engine/review-state.js';
import { CASE_DEFAULT_SCORING } from '../src/data/case-template.js';

// ===== 測試目錄（tmp/ 下，測完清除）=====
const TMP_BASE = fileURLToPath(new URL('tmp/', import.meta.url));
mkdirSync(TMP_BASE, { recursive: true });
const TEST_ROOT = mkdtempSync(join(TMP_BASE, 'publisher-test-'));
process.on('exit', () => {
  try { rmSync(TEST_ROOT, { recursive: true, force: true }); } catch { /* 忽略 */ }
});
const caseDir = join(TEST_ROOT, 'cases');

// ===== 測試用資料 =====
// 草稿規模抓驗證器範圍的中間值（claims 7／documents 5），
// 這樣「剔除一項」後仍落在合法範圍（claims 6–8、documents 4–6）。
const VERDICTS_FIXTURE = ['unsupported', 'fabricated_source', 'outdated', 'leap', 'cherry_pick', 'supported', 'unsupported'];
const EXPLANATIONS_FIXTURE = [
  '原始來源測量的是滿意度，不支持成績主張。',
  '查無此文獻出處，屬虛構來源。',
  '資料年代久遠，已不符合時效。',
  '推論缺少中間證據，屬跳躍推導。',
  '只呈現單一時間點，忽略其他樣本。',
  '來源數據與主張一致，有足夠支持。',
];

/** 產生一份可通過 R0 驗證器與逐項核准檢查的完整草稿（7 claims／5 documents／1 NPC） */
function makeDraft() {
  return {
    id: 'caseDraft',
    status: 'draft',
    topic: '測試發布主題',
    title: '測試發布案件',
    client: { name: '王委託', role: '科長', brief: '委託人簡述內容。', question: '要不要採購這套系統？' },
    claims: VERDICTS_FIXTURE.map((verdict, i) => ({
      id: `c${i + 1}`,
      status: 'draft',
      text: `報告主張第 ${i + 1} 條：系統聲稱有具體可查證的數據變化。`,
      verdict,
      explanation: EXPLANATIONS_FIXTURE[i % EXPLANATIONS_FIXTURE.length],
      relatedEvidence: [`d${(i % 5) + 1}`],
      followUp: {
        q: `第 ${i + 1} 條主張的來源查得到嗎？`,
        options: [
          { text: '查得到原始文件', correct: i % 2 === 0, feedback: '對照原始文件確認。' },
          { text: '查不到來源', correct: i % 2 !== 0, feedback: '來源不存在或不完整。' },
        ],
      },
    })),
    documents: [1, 2, 3, 4, 5].map((i) => ({
      id: `d${i}`,
      status: 'draft',
      title: `測試文件 ${i}`,
      source: '虛構機構發布',
      date: '2024-01',
      location: ['hub', 'school', 'archive'][i % 3],
      body: `第 ${i} 份文件的內文，提供可查證的原始數據。`,
      note: '',
    })),
    npcs: [
      {
        id: 'n1',
        status: 'draft',
        name: '測試教務員',
        role: '學園職員',
        scene: 'hub',
        greeting: '你好，需要什麼協助？',
        dialogues: [
          { id: 'n1d1', status: 'draft', prompt: '報告從哪裡來？', reply: '由廠商委託 AI 整理。' },
          { id: 'n1d2', status: 'draft', prompt: '原始數據在哪？', reply: '在中央資料庫可查。', givesDocument: 'd4', givesClue: '數據版本較舊。' },
        ],
      },
    ],
    hints: ['先確認來源是否存在', '再比對來源是否支持主張'],
    ending: {
      adopt: { text: '數據可查證，採用。' },
      conditional: { text: '補件後採用。' },
      hold: { text: '證據不足，暫緩。' },
      ideal: { decision: 'conditional', minAccuracy: 0.7 },
    },
    scoring: { ...CASE_DEFAULT_SCORING },
  };
}

/** 建立「全部核准」的審閱會話（逐項核准，走完 allDecided） */
function makeApprovedSession() {
  const session = createReviewSession(makeDraft(), { topic: '測試發布主題', source: 'fallback' });
  for (const item of listItems(session.draft)) {
    const result = decide(session, item.path, 'approve');
    assert.ok(result.ok, `預設草稿應可核准 ${item.path}：${result.error}`);
  }
  return session;
}

// ===== 測試 =====

test('publishReviewedCase：未全部決議時拒絕發布，且不寫檔', () => {
  const session = createReviewSession(makeDraft(), { topic: '測試發布主題' });
  // 只核准前兩項
  decide(session, 'title', 'approve');
  decide(session, 'client', 'approve');
  const result = publishReviewedCase(session, { writeDir: caseDir, pathPrefix: 'tmp/test' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'review-incomplete');
  assert.ok(result.message.includes('待審'));
  assert.ok(result.progress.pending > 0);
  assert.equal(existsSync(join(caseDir, 'case001.js')), false, '拒絕時不應寫檔');
});

test('publishReviewedCase：R0 驗證有 error 時拒絕發布，且不寫檔', () => {
  const session = makeApprovedSession();
  // 全數核准後故意破壞參照（模擬改寫錯誤），驗證器應擋下
  session.draft.claims[0].relatedEvidence = ['d99'];
  const result = publishReviewedCase(session, { writeDir: caseDir, pathPrefix: 'tmp/test' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'validation-errors');
  assert.ok(result.errors.length >= 1);
  assert.ok(result.errors.some((e) => e.code === 'E_REF_DANGLING_EVIDENCE'));
  assert.equal(existsSync(join(caseDir, 'case001.js')), false, '驗證失敗時不應寫檔');
});

test('publishReviewedCase：全數決議＋驗證通過時產出案件檔與註冊表條目', async () => {
  const session = makeApprovedSession();
  const result = publishReviewedCase(session, {
    writeDir: caseDir,
    pathPrefix: 'tmp/test-cases',
    existingEntries: [{ id: 'case001', version: 1, title: '被美化的成績' }],
    publishedAt: '2026-12-22T00:00:00.000Z',
  });
  assert.equal(result.ok, true);
  assert.equal(result.id, 'case002', '序號遞增：既有 case001 → case002');
  assert.equal(result.version, 1);
  // 條目欄位齊備
  assert.deepEqual(Object.keys(result.entry).sort(),
    ['description', 'exportName', 'id', 'path', 'title', 'version']);
  assert.equal(result.entry.path, 'tmp/test-cases/case002.js');
  assert.equal(result.entry.exportName, 'case002');
  assert.equal(result.entry.title, '測試發布案件');
  assert.equal(result.entry.description, '要不要採購這套系統？');
  // 案件檔確實寫入且可 import
  const filePath = join(caseDir, 'case002.js');
  assert.ok(existsSync(filePath), '案件檔已寫入');
  const source = readFileSync(filePath, 'utf8');
  assert.ok(source.includes('來源主題：測試發布主題'), '檔頭含來源主題');
  assert.ok(source.includes('發布日期：2026-12-22'), '檔頭含發布日期');
  assert.ok(source.includes('虛構') && source.includes('審閱'), '檔頭含虛構與審閱聲明');
  const mod = await import(new URL('file://' + filePath).href);
  const caseData = mod.case002;
  assert.equal(caseData.id, 'case002', '發布 id 已寫入案件');
  assert.equal(caseData.title, '測試發布案件');
  assert.equal(caseData.claims.length, 7);
  assert.equal(caseData.documents.length, 5);
  assert.equal(caseData.npcs.length, 1);
  assert.equal(caseData.topic, undefined, 'topic 不進發布案件');
  assert.equal(caseData.claims[0].status, undefined, 'status: draft 標記已清除');
  assert.equal(caseData.documents[0].status, undefined);
  assert.equal(caseData.npcs[0].dialogues[0].status, undefined);
  assert.deepEqual(caseData.scoring, CASE_DEFAULT_SCORING, '計分權重為程式固定值');
});

test('publishReviewedCase：同 id 重新發布時 version 遞增、檔名不加版本號', async () => {
  const session = makeApprovedSession();
  const existing = [{ id: 'case002', version: 1, title: '舊版' }];
  const first = publishReviewedCase(session, { id: 'case002', writeDir: caseDir, pathPrefix: 'tmp/test-cases', existingEntries: existing });
  assert.equal(first.ok, true);
  assert.equal(first.version, 2);
  assert.equal(first.entry.path, 'tmp/test-cases/case002.js', '檔名不含版本號');
  // 第二次發布：版號再遞增，寫入同一檔名
  decide(session, 'title', 'approve', '改版標題');
  const second = publishReviewedCase(session, { id: 'case002', writeDir: caseDir, pathPrefix: 'tmp/test-cases', existingEntries: [...existing, first.entry] });
  assert.equal(second.ok, true);
  assert.equal(second.version, 3);
  assert.equal(second.entry.path, first.entry.path, '同 id 寫入同一檔案');
  const mod = await import(new URL('file://' + join(caseDir, 'case002.js')).href + '?v=2');
  assert.equal(mod.case002.title, '改版標題');
});

test('publishReviewedCase：剔除項目不進入發布案件', () => {
  const session = makeApprovedSession();
  // 剔除 d5 前先確認它沒有被引用：把指向 d5 的主張改引用 d1，避免孤兒／懸空引用干擾
  session.draft.claims.forEach((c) => {
    if (c.relatedEvidence.includes('d5')) c.relatedEvidence = ['d1'];
  });
  decide(session, 'title', 'approve', '剔除測試案件');
  decide(session, 'documents[4]', 'reject');
  const result = publishReviewedCase(session, { writeDir: caseDir, pathPrefix: 'tmp/test-cases' });
  assert.equal(result.ok, true);
  assert.equal(result.caseData.documents.length, 4, '被剔除的文件不進入案件');
  assert.equal(result.caseData.documents.some((d) => d.id === 'd5'), false);
});

test('publishReviewedCase：畸形輸入不 throw，一律回 ok:false', () => {
  for (const bad of [null, undefined, '字串', 42, {}, { draft: 5 }, { draft: {} }, []]) {
    const result = publishReviewedCase(bad, { writeDir: caseDir });
    assert.equal(result.ok, false, JSON.stringify(bad ?? null) + ' 應回 ok:false');
    assert.equal(typeof result.message, 'string');
  }
  // id 格式錯誤
  const session = makeApprovedSession();
  const badId = publishReviewedCase(session, { id: 'foobar', writeDir: caseDir });
  assert.equal(badId.ok, false);
  assert.equal(badId.reason, 'invalid-id');
});

test('nextCaseId：依既有條目序號遞增', () => {
  assert.equal(nextCaseId([]), 'case001');
  assert.equal(nextCaseId([{ id: 'case001' }]), 'case002');
  assert.equal(nextCaseId([{ id: 'case003' }, { id: 'case010' }]), 'case011');
  assert.equal(nextCaseId([{ id: '其他案' }, null]), 'case001');
});

test('serializeCaseModule：輸出可 import 的 ESM 具名匯出', async () => {
  const source = serializeCaseModule({ id: 'case900', title: '序列化測試' }, 'case900', { topic: '主題X', version: 5 });
  assert.ok(source.startsWith('//'));
  const filePath = join(TEST_ROOT, 'serialized-case900.js');
  writeFileSync(filePath, source);
  const mod = await import(new URL('file://' + filePath).href);
  assert.equal(mod.case900.id, 'case900');
  rmSync(filePath);
});

test('insertRegistryEntry：在 CASE_REGISTRY 標記後插入條目，其餘內容不動', () => {
  const sample = [
    'export const CASE_REGISTRY = [',
    '  {',
    "    id: 'case001',",
    '  },',
    '];',
    '',
    'export function listCases() {}',
    '',
  ].join('\n');
  const entry = { id: 'case002', version: 1, title: "含'單引號\"的標題", path: 'src/data/cases/case002.js', exportName: 'case002', description: '簡介' };
  const updated = insertRegistryEntry(sample, entry);
  assert.ok(updated, '應成功插入');
  assert.ok(updated.startsWith('export const CASE_REGISTRY = [\n  {\n'));
  assert.ok(updated.includes('id: "case002"'));
  assert.ok(updated.includes('version: 1'));
  assert.ok(updated.includes(`title: "含'單引號\\"的標題"`), '字串以 JSON 跳脫、保持合法 JS');
  assert.ok(updated.endsWith('export function listCases() {}\n'), '插入點之後內容不動');
  // 用真實註冊表檔驗證插入結果語法正確
  const registrySource = readFileSync(new URL('../src/engine/case-registry.js', import.meta.url), 'utf8');
  const real = insertRegistryEntry(registrySource, entry);
  assert.ok(real);
  const checkFile = join(TEST_ROOT, 'registry-check.js');
  writeFileSync(checkFile, real);
  assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', checkFile]));
  rmSync(checkFile);
  // 找不到標記或 id 不合格式時回 null
  assert.equal(insertRegistryEntry('const x = 1;', entry), null);
  assert.equal(insertRegistryEntry(sample, { id: 'bad' }), null);
});

test('insertRegistryEntry：同 id 已存在時整段替換、不產生重複條目', async () => {
  const { insertRegistryEntry } = await import('../src/engine/case-publisher.js');
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../src/engine/case-registry.js', import.meta.url), 'utf8');
  const entry = { id: 'case001', version: 2, title: '被美化的成績（改版）', path: 'src/data/case001.js', exportName: 'case001', description: '改版' };
  const updated = insertRegistryEntry(source, entry);
  assert.notEqual(updated, null);
  const matches = updated.match(/id:\s*["']case001["']/g) || [];
  assert.equal(matches.length, 1, 'case001 條目應僅一筆');
  assert.ok(updated.includes('version: 2'), '版號應更新為 2');
  assert.ok(!updated.includes('被美化的成績\',') || updated.includes('被美化的成績（改版）'), '舊標題應被替換');
});
