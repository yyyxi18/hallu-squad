// tests/board-drag.test.js — Phase A2 證據板拖曳連線：純函式單元測試
// 執行：node --test tests/
// 只測從 src/ui/board.js 抽出的無 DOM 邏輯（canLink／linkExists／makeLink／findDropTarget），
// 不依賴瀏覽器環境。
import test from 'node:test';
import assert from 'node:assert/strict';

import { canLink, linkExists, makeLink, findDropTarget } from '../src/ui/board.js';

/** 既有連線範例：c1–d1 已建立支持連線 */
const links = [
  { a: 'c1', b: 'd1', rel: 'support' },
  { a: 'c2', b: 'd2', rel: 'refute' },
];

// ---------------------------------------------------------------------------
// canLink：能否建立新連線
// ---------------------------------------------------------------------------

test('canLink：不同卡片且無既有連線 → true', () => {
  assert.equal(canLink('c1', 'c2', links), true);
  assert.equal(canLink('d1', 'c3', links), true);
});

test('canLink：同一張卡片 → false', () => {
  assert.equal(canLink('c1', 'c1', links), false);
  assert.equal(canLink('d2', 'd2', []), false);
});

test('canLink：id 缺失（null／undefined／空字串）→ false', () => {
  assert.equal(canLink(null, 'c1', links), false);
  assert.equal(canLink('c1', null, links), false);
  assert.equal(canLink(undefined, 'c1', links), false);
  assert.equal(canLink('c1', undefined, links), false);
  assert.equal(canLink('', 'c1', links), false);
  assert.equal(canLink('c1', '', links), false);
});

test('canLink：同方向已有連線 → false（重複連線）', () => {
  assert.equal(canLink('c1', 'd1', links), false);
});

test('canLink：反方向已有連線 → false（不分方向）', () => {
  assert.equal(canLink('d1', 'c1', links), false);
});

test('canLink：links 為 null／undefined／非陣列不拋例外', () => {
  assert.equal(canLink('c1', 'c2', null), true);
  assert.equal(canLink('c1', 'c2', undefined), true);
  assert.equal(canLink('c1', 'c2', 'not-an-array'), true);
});

// ---------------------------------------------------------------------------
// linkExists：既有連線檢查
// ---------------------------------------------------------------------------

test('linkExists：任一方向命中 → true；未命中 → false', () => {
  assert.equal(linkExists(links, 'c1', 'd1'), true);
  assert.equal(linkExists(links, 'd1', 'c1'), true);
  assert.equal(linkExists(links, 'c1', 'c2'), false);
});

test('linkExists：links 非陣列或 id 缺失 → false，不拋例外', () => {
  assert.equal(linkExists(null, 'c1', 'd1'), false);
  assert.equal(linkExists(undefined, 'c1', 'd1'), false);
  assert.equal(linkExists(links, null, 'd1'), false);
  assert.equal(linkExists(links, 'c1', undefined), false);
});

// ---------------------------------------------------------------------------
// makeLink：建立連線物件
// ---------------------------------------------------------------------------

test('makeLink：合法組合 → 預設建立 support 連線', () => {
  assert.deepEqual(makeLink('c3', 'd3', links), { a: 'c3', b: 'd3', rel: 'support' });
});

test('makeLink：重複連線 → null', () => {
  assert.equal(makeLink('c1', 'd1', links), null);
  assert.equal(makeLink('d1', 'c1', links), null);
});

test('makeLink：同一張卡片 → null', () => {
  assert.equal(makeLink('c1', 'c1', links), null);
});

test('makeLink：自訂 rel 為合法態樣則保留', () => {
  assert.deepEqual(makeLink('c3', 'd3', links, 'refute'), { a: 'c3', b: 'd3', rel: 'refute' });
  assert.deepEqual(makeLink('c3', 'd3', links, 'limit'), { a: 'c3', b: 'd3', rel: 'limit' });
});

test('makeLink：自訂 rel 不合法 → 回落 support', () => {
  assert.deepEqual(makeLink('c3', 'd3', links, '???'), { a: 'c3', b: 'd3', rel: 'support' });
});

// ---------------------------------------------------------------------------
// findDropTarget：拖曳放開位置命中測試
// ---------------------------------------------------------------------------

const rects = [
  { id: 'c1', left: 24, top: 16, width: 300, height: 118 },
  { id: 'd1', left: 545, top: 16, width: 300, height: 118 },
  { id: 'd2', left: 545, top: 184, width: 300, height: 118 },
];

test('findDropTarget：點在卡片內 → 該卡 id', () => {
  assert.equal(findDropTarget(100, 50, rects), 'c1');
  assert.equal(findDropTarget(600, 100, rects), 'd1');
  assert.equal(findDropTarget(700, 250, rects), 'd2');
});

test('findDropTarget：點在所有卡片外 → null', () => {
  assert.equal(findDropTarget(450, 400, rects), null);
  assert.equal(findDropTarget(-10, -10, rects), null);
});

test('findDropTarget：邊界點（含）算命中', () => {
  assert.equal(findDropTarget(24, 16, rects), 'c1');            // 左上角
  assert.equal(findDropTarget(324, 134, rects), 'c1');          // 右下角
  assert.equal(findDropTarget(545, 16, rects), 'd1');           // 左邊緣
});

test('findDropTarget：空陣列／非陣列 → null', () => {
  assert.equal(findDropTarget(100, 50, []), null);
  assert.equal(findDropTarget(100, 50, null), null);
  assert.equal(findDropTarget(100, 50, undefined), null);
  assert.equal(findDropTarget(100, 50, 'nope'), null);
});

test('findDropTarget：座標非有限數 → null', () => {
  assert.equal(findDropTarget(NaN, 50, rects), null);
  assert.equal(findDropTarget(100, Infinity, rects), null);
});

test('findDropTarget：格式不合法的項目跳過、不影響其他命中', () => {
  const mixed = [
    { id: 'bad', left: NaN, top: 0, width: 100, height: 100 },
    null,
    { id: 'c1', left: 24, top: 16, width: 300, height: 118 },
  ];
  assert.equal(findDropTarget(100, 50, mixed), 'c1');
});

test('findDropTarget：多張重疊時依陣列順序取第一張', () => {
  const overlap = [
    { id: 'first', left: 0, top: 0, width: 200, height: 200 },
    { id: 'second', left: 50, top: 50, width: 200, height: 200 },
  ];
  assert.equal(findDropTarget(100, 100, overlap), 'first');
});

test('findDropTarget：項目無 id → 回傳 null', () => {
  assert.equal(findDropTarget(100, 50, [{ left: 0, top: 0, width: 200, height: 200 }]), null);
});

// ---------------------------------------------------------------------------
// 情境整合：模擬拖曳決策流程（純函式組合）
// ---------------------------------------------------------------------------

test('情境：從 c1 拖到 d1（已有連線）→ 不建立；拖到 c2 → 建立', () => {
  // 拖曳放開在 d1：命中測試找到 d1，canLink 拒絕重複連線
  const target = findDropTarget(600, 100, rects);
  assert.equal(target, 'd1');
  assert.equal(canLink('c1', target, links), false);
  assert.equal(makeLink('c1', target, links), null);

  // 拖曳放開在 c2：可建立
  const target2 = findDropTarget(100, 220, [
    ...rects,
    { id: 'c2', left: 24, top: 184, width: 300, height: 118 },
  ]);
  assert.equal(target2, 'c2');
  assert.deepEqual(makeLink('c1', target2, links), { a: 'c1', b: 'c2', rel: 'support' });
});

test('情境：放開在空白處 → 命中 null，不建立任何連線', () => {
  const target = findDropTarget(450, 500, rects);
  assert.equal(target, null);
});