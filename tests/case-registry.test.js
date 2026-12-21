// tests/case-registry.test.js — 案件註冊表共用介面（R3）單元測試
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  CASE_REGISTRY, listCases, findCaseEntry, latestCaseEntry,
  saveKeyFor, parseSaveKey, browserImportSpecifier, nodeCaseUrl,
} from '../src/engine/case-registry.js';

test('註冊表：id 唯一、欄位齊備', () => {
  const ids = CASE_REGISTRY.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const e of CASE_REGISTRY) {
    assert.ok(e.id && e.title && e.path && e.exportName, '欄位齊備：' + e.id);
    assert.ok(Number.isInteger(e.version) && e.version >= 1);
  }
});

test('listCases：回傳副本，外部修改不影響註冊表', () => {
  const list = listCases();
  list[0].title = '被改名';
  assert.notEqual(CASE_REGISTRY[0].title, '被改名');
});

test('findCaseEntry／latestCaseEntry：找到與找不到', () => {
  assert.equal(findCaseEntry('case001')?.title, '被美化的成績');
  assert.equal(findCaseEntry('case999'), null);
  assert.equal(latestCaseEntry('case001')?.id, 'case001');
  assert.equal(latestCaseEntry('case999'), null);
});

test('nodeCaseUrl：指向存在的案件檔，且可 import 出案件物件', async () => {
  const entry = findCaseEntry('case001');
  const url = nodeCaseUrl(entry);
  assert.ok(existsSync(fileURLToPath(url)), '案件檔存在');
  const mod = await import(url);
  const data = mod[entry.exportName];
  assert.equal(data.id, 'case001');
  assert.equal(data.title, entry.title);
});

test('saveKeyFor／parseSaveKey：案件與版本區分、往返一致', () => {
  const key = saveKeyFor('case006', 2);
  assert.equal(key, 'hallucination-investigation-v1:case006@v2');
  assert.deepEqual(parseSaveKey(key), { id: 'case006', version: 2 });
  assert.notEqual(saveKeyFor('case001', 1), saveKeyFor('case006', 1));
  assert.notEqual(saveKeyFor('case001', 1), saveKeyFor('case001', 2));
  assert.equal(parseSaveKey('hallucination-investigation-v1'), null);
  assert.equal(parseSaveKey(123), null);
});

test('browserImportSpecifier：相對於 src/ 可解析到註冊表路徑', () => {
  const spec = browserImportSpecifier(findCaseEntry('case001'));
  assert.equal(spec, '../src/data/case001.js');
});
