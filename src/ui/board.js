// src/ui/board.js — 證據板
// 職責：claim/文件卡片版面、每張 claim 卡的標記下拉（五種錯誤＋有足夠支持）、
// 卡片間 SVG 連線（支持/反駁/限制三態，點擊線循環切換、可刪除）。
// 建立連線有兩種方式：（1）拖曳一張卡片到另一張卡片上放開（Pointer Events）；
// （2）點擊兩張卡片的「連線」按鈕（保留作為可及性備援）。
// 拖曳判定抽成無 DOM 的純函式（canLink／makeLink／findDropTarget），供單元測試。

import { VERDICTS, VERDICT_IDS, RELS, REL_LABELS } from '../engine/state.js';
import { openDoc } from './panel.js';

const CARD_W = 300;
const CARD_H = 118;
const GAP_Y = 168;
const COL_CLAIM_X = 24;
const COL_DOC_X = 545;
const BOARD_W = COL_DOC_X + CARD_W + COL_CLAIM_X;

// ---------------------------------------------------------------------------
// 純邏輯（無 DOM）：拖曳連線的判定規則，供 tests/board-drag.test.js 測試。
// ---------------------------------------------------------------------------

/**
 * 判斷兩張卡片能否建立新連線。
 * 拒絕：同一張卡、id 缺失、以及已存在任何方向的同對連線（重複連線）。
 * @param {string|null|undefined} a 卡片 id（主張或文件）
 * @param {string|null|undefined} b 卡片 id（主張或文件）
 * @param {Array<{a:string,b:string,rel:string}>} links 現有連線清單
 * @returns {boolean} 可否建立
 */
export function canLink(a, b, links) {
  if (!a || !b || a === b) return false;
  return !linkExists(links, a, b);
}

/**
 * 判斷兩張卡片之間是否已有連線（不分方向）。
 * @param {Array<{a:string,b:string,rel:string}>|null|undefined} links
 * @param {string} a @param {string} b
 * @returns {boolean}
 */
export function linkExists(links, a, b) {
  if (!Array.isArray(links) || !a || !b) return false;
  return links.some((l) => l && ((l.a === a && l.b === b) || (l.a === b && l.b === a)));
}

/**
 * 建立新連線物件；不符合 canLink 條件時回傳 null（不丟例外）。
 * @param {string} a @param {string} b @param {Array} links
 * @param {string} [rel='support'] 連線態樣，非 RELS 其一時回落 'support'
 * @returns {{a:string,b:string,rel:string}|null}
 */
export function makeLink(a, b, links, rel = 'support') {
  if (!canLink(a, b, links)) return null;
  return { a, b, rel: RELS.includes(rel) ? rel : 'support' };
}

/**
 * 拖曳放開時的位置命中測試：找出包含該點的卡片。
 * @param {number} x 指針 x（視窗座標）
 * @param {number} y 指針 y（視窗座標）
 * @param {Array<{id:string,left:number,top:number,width:number,height:number}>} cardRects
 *        每張卡片的視窗矩形（可由 getBoundingClientRect() 取得）；
 *        多張重疊時依陣列順序取第一張。格式不合法的項目跳過。
 * @returns {string|null} 命中卡片的 id；皆未命中或輸入不合法時回傳 null
 */
export function findDropTarget(x, y, cardRects) {
  if (!Array.isArray(cardRects)) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (const r of cardRects) {
    if (!r) continue;
    const { left, top, width, height } = r;
    if (![left, top, width, height].every(Number.isFinite)) continue;
    if (x >= left && x <= left + width && y >= top && y <= top + height) return r.id ?? null;
  }
  return null;
}

/** 建立一張卡片容器 */
function makeCard(kind, id, extraClass) {
  const card = document.createElement('div');
  card.className = `board-card ${kind} ${extraClass || ''}`.trim();
  card.dataset.cardId = id;
  card.style.width = `${CARD_W}px`;
  card.style.minHeight = `${CARD_H}px`;
  return card;
}

/**
 * 渲染證據板視圖，回傳 HTMLElement。
 * @param {object} ctx { caseData, state, save(), rerender(), openDoc() }
 */
export function renderBoard(ctx) {
  const { caseData, state } = ctx;
  const claimById = Object.fromEntries(caseData.claims.map((c) => [c.id, c]));
  const docById = Object.fromEntries(caseData.documents.map((d) => [d.id, d]));

  const wrap = document.createElement('div');
  wrap.className = 'board-wrap';

  // 工具列：加入文件、送出階段報告
  const toolbar = document.createElement('div');
  toolbar.className = 'board-toolbar';
  const docPicker = document.createElement('select');
  docPicker.className = 'select';
  docPicker.setAttribute('aria-label', '選擇要放上證據板的文件');
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = state.collectedDocs.length ? '＋ 放入已取得的文件…' : '（尚未取得任何文件）';
  docPicker.append(placeholder);
  for (const id of state.collectedDocs) {
    if (state.boardDocs.includes(id)) continue;
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = `📄 ${docById[id] ? docById[id].title : id}`;
    docPicker.append(opt);
  }
  docPicker.disabled = docPicker.options.length <= 1;
  docPicker.addEventListener('change', () => {
    if (!docPicker.value) return;
    state.boardDocs.push(docPicker.value);
    ctx.save();
    ctx.rerender();
  });
  toolbar.append(docPicker);

  const labeledCount = Object.keys(state.marks).length;
  const submitBtn = document.createElement('button');
  submitBtn.className = 'btn primary';
  submitBtn.textContent = '送出階段報告 →';
  const canSubmit = labeledCount >= 3;
  submitBtn.disabled = !canSubmit;
  submitBtn.title = canSubmit ? '' : '至少標記 3 條主張後才能送出';
  submitBtn.addEventListener('click', () => {
    state.phase = 'followup';
    ctx.save();
    ctx.rerender();
  });
  toolbar.append(submitBtn);
  const counter = document.createElement('span');
  counter.className = 'task-hint';
  counter.textContent = `已標記 ${labeledCount} / ${caseData.claims.length} 條主張`;
  toolbar.append(counter);
  wrap.append(toolbar);

  // 版面：左欄 claim、右欄文件，絕對定位以便畫線
  const field = document.createElement('div');
  field.className = 'board-field';
  const nRows = Math.max(state.boardClaims.length, state.boardDocs.length, 1);
  const fieldH = Math.max(nRows * GAP_Y + 40, 420);
  field.style.height = `${fieldH}px`;

  // SVG 連線層（尺寸對應內容區，避免捲動時連線被裁切）
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'board-svg');
  svg.setAttribute('width', String(BOARD_W));
  svg.setAttribute('height', String(fieldH));
  field.append(svg);

  let linkingFrom = null; // 處於連線模式的卡片 id
  const hint = document.createElement('p');
  hint.className = 'board-hint';
  hint.textContent = '把一張卡片拖曳到另一張卡片上放開即可建立連線；也可依序點兩張卡片的「連線」。點線可切換支持、反駁或限制，右鍵刪除。';
  wrap.append(hint);

  function position(kind, index) {
    return {
      x: kind === 'claim' ? COL_CLAIM_X : COL_DOC_X,
      y: 16 + index * GAP_Y,
    };
  }

  function centerOf(cardId) {
    const kind = cardId.startsWith('c') && claimById[cardId] ? 'claim' : 'doc';
    const idx = kind === 'claim'
      ? state.boardClaims.indexOf(cardId)
      : state.boardDocs.indexOf(cardId);
    const p = position(kind, idx);
    return { x: p.x + CARD_W / 2, y: p.y + CARD_H / 2, edge: kind };
  }

  function drawLinks() {
    svg.textContent = '';
    for (const link of state.links) {
      if (!claimById[link.a] && !claimById[link.b]) continue;
      const ca = centerOf(link.a);
      const cb = centerOf(link.b);
      const x1 = ca.edge === 'claim' ? ca.x + CARD_W / 2 - 8 : ca.x - CARD_W / 2 + 8;
      const x2 = cb.edge === 'claim' ? cb.x + CARD_W / 2 - 8 : cb.x - CARD_W / 2 + 8;
      const cls = `link ${link.rel}`;
      // 寬透明線好點擊
      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      hit.setAttribute('x1', x1); hit.setAttribute('y1', ca.y);
      hit.setAttribute('x2', x2); hit.setAttribute('y2', cb.y);
      hit.setAttribute('class', `${cls} hit`);
      const vis = hit.cloneNode();
      vis.setAttribute('class', cls);
      const mid = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      mid.setAttribute('x', (x1 + x2) / 2);
      mid.setAttribute('y', (ca.y + cb.y) / 2 - 8);
      mid.setAttribute('class', `${cls} label`);
      mid.textContent = REL_LABELS[link.rel];
      hit.addEventListener('click', () => {
        // 點擊循環三態
        link.rel = RELS[(RELS.indexOf(link.rel) + 1) % RELS.length];
        ctx.save();
        drawLinks();
      });
      hit.addEventListener('contextmenu', (e) => {
        e.preventDefault(); // 右鍵刪除連線
        state.links = state.links.filter((l) => l !== link);
        ctx.save();
        drawLinks();
      });
      svg.append(vis, hit, mid);
    }
  }

  function makeClaimCard(claim) {
    const card = makeCard('claim', claim.id);
    const badge = document.createElement('span');
    badge.className = 'card-badge';
    badge.textContent = `主張 ${claim.id}`;
    const txt = document.createElement('p');
    txt.className = 'card-text';
    txt.textContent = claim.text;
    const row = document.createElement('div');
    row.className = 'card-row';
    const sel = document.createElement('select');
    sel.className = 'select small';
    sel.setAttribute('aria-label', `為主張 ${claim.id} 選擇標記`);
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = '選擇標記…';
    sel.append(ph);
    for (const vid of VERDICT_IDS) {
      const opt = document.createElement('option');
      opt.value = vid;
      opt.textContent = VERDICTS[vid];
      sel.append(opt);
    }
    sel.value = state.marks[claim.id] || '';
    sel.addEventListener('change', () => {
      if (sel.value) state.marks[claim.id] = sel.value;
      else delete state.marks[claim.id];
      ctx.save();
      ctx.refreshDossier();
      card.classList.toggle('marked', !!sel.value);
      // 即時更新計數與送出按鈕狀態，避免玩家標滿 3 條後按鈕仍 disabled
      const n = Object.keys(state.marks).length;
      if (typeof counter !== 'undefined') counter.textContent = `已標記 ${n} / ${caseData.claims.length} 條主張`;
      if (typeof submitBtn !== 'undefined') {
        const can = n >= 3;
        submitBtn.disabled = !can;
        submitBtn.title = can ? '' : '至少標記 3 條主張後才能送出';
      }
    });
    const linkBtn = document.createElement('button');
    linkBtn.className = 'btn small ghost';
    linkBtn.textContent = '連線';
    linkBtn.setAttribute('aria-label', `以主張 ${claim.id} 建立連線`);
    linkBtn.addEventListener('click', () => toggleLink(claim.id, linkBtn));
    row.append(sel, linkBtn);
    card.append(badge, txt, row);
    if (state.marks[claim.id]) card.classList.add('marked');
    return card;
  }

  function makeDocCard(doc) {
    const card = makeCard('doc', doc.id);
    const badge = document.createElement('span');
    badge.className = 'card-badge doc';
    badge.textContent = `文件 ${doc.id}`;
    const txt = document.createElement('p');
    txt.className = 'card-text';
    txt.textContent = `${doc.title}（${doc.source}，${doc.date}）`;
    const row = document.createElement('div');
    row.className = 'card-row';
    const view = document.createElement('button');
    view.className = 'btn small ghost';
    view.textContent = '閱讀';
    view.addEventListener('click', () => openDoc(ctx, doc));
    const linkBtn = document.createElement('button');
    linkBtn.className = 'btn small ghost';
    linkBtn.textContent = '連線';
    linkBtn.setAttribute('aria-label', `以文件 ${doc.id} 建立連線`);
    linkBtn.addEventListener('click', () => toggleLink(doc.id, linkBtn));
    row.append(view, linkBtn);
    card.append(badge, txt, row);
    return card;
  }

  function toggleLink(cardId, btn) {
    if (linkingFrom === cardId) {
      linkingFrom = null;
      btn.classList.remove('linking');
      hint.textContent = '已取消連線。';
      return;
    }
    if (linkingFrom && linkingFrom !== cardId) {
      // 已存在同對卡片連線則不重複建立
      const exists = state.links.some((l) =>
        (l.a === linkingFrom && l.b === cardId) || (l.a === cardId && l.b === linkingFrom));
      if (!exists) {
        state.links.push({ a: linkingFrom, b: cardId, rel: 'support' });
        if (typeof ctx.awardSkill === 'function') ctx.awardSkill('source');
      }
      const prev = document.querySelector('.board-card.linking');
      if (prev) prev.classList.remove('linking');
      linkingFrom = null;
      ctx.save();
      drawLinks();
      hint.textContent = '已建立支持連線。點線可切換關係，按右鍵可刪除。';
      return;
    }
    const prev = document.querySelector('.board-card.linking');
    if (prev) prev.classList.remove('linking');
    linkingFrom = cardId;
    btn.classList.add('linking');
    hint.textContent = '已選取起點，請再點另一張卡片完成連線。';
  }

  // ---- 拖曳建立連線（Pointer Events；點擊「連線」按鈕流程保留） ----
  const DRAG_THRESHOLD = 6; // 移動未達此像素視為一般點擊，不建立連線
  const cardEls = new Map(); // 卡片 id → 卡片元素

  /** 收集所有卡片的視窗矩形，供 findDropTarget 命中測試 */
  function collectCardRects() {
    const rects = [];
    for (const [id, el] of cardEls) {
      const r = el.getBoundingClientRect();
      rects.push({ id, left: r.left, top: r.top, width: r.width, height: r.height });
    }
    return rects;
  }

  function clearDropHighlights() {
    for (const [, el] of cardEls) el.classList.remove('drop-target', 'drop-invalid');
  }

  function cardLabel(cardId) {
    return claimById[cardId] ? `主張 ${cardId}` : `文件 ${cardId}`;
  }

  /**
   * 替卡片掛拖曳行為：按住並移動超過門檻後拖出跟手的幽靈元素，
   * 目標卡片即時高亮（綠框＝可建立、紅虛線＝不可），放開建立連線；
   * 目標無效或放開在空白處則取消，不留殘留狀態。
   */
  function attachDrag(card, cardId) {
    cardEls.set(cardId, card);
    let pressed = false;  // 指針按在本卡上（尚未超過門檻）
    let dragging = false; // 已超過門檻，正式進入拖曳
    let activePointerId = null; // 本次拖曳的指針 ID（多點觸控時隔離不同指針）
    let ghost = null;
    let startX = 0;
    let startY = 0;
    let winMove = null; // 拖曳期間掛在 window 的事件接聽器
    let winUp = null;
    let winCancel = null;

    function detachWindow() {
      if (winMove) window.removeEventListener('pointermove', winMove);
      if (winUp) window.removeEventListener('pointerup', winUp);
      if (winCancel) window.removeEventListener('pointercancel', winCancel);
      winMove = winUp = winCancel = null;
    }

    function cleanup() {
      detachWindow();
      if (ghost) { ghost.remove(); ghost = null; }
      card.classList.remove('dragging');
      clearDropHighlights();
      pressed = false;
      dragging = false;
      activePointerId = null;
    }

    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // 卡片內的控制項（連線／閱讀按鈕、標記下拉）不觸發拖曳
      if (e.target instanceof Element && e.target.closest('button, select, input, a')) return;
      pressed = true;
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      // 拖曳事件改掛 window：不依賴 setPointerCapture 的事件轉譯
      // （headless／部分環境下 capture 不轉譯，游標離開卡片後事件就斷了），
      // window 層級一律收得到完整事件流，拖曳也更穩健。
      detachWindow();
      winMove = (ev) => handleMove(ev);
      winUp = (ev) => finish(ev, true);
      winCancel = (ev) => finish(ev, false);
      window.addEventListener('pointermove', winMove);
      window.addEventListener('pointerup', winUp);
      window.addEventListener('pointercancel', winCancel);
    });

    function handleMove(e) {
      if (!pressed || e.pointerId !== activePointerId) return;
      if (!dragging) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD) return;
        dragging = true;
        e.preventDefault(); // 避免拖曳時反白選取文字
        card.classList.add('dragging');
        ghost = document.createElement('div');
        ghost.className = 'board-drag-ghost';
        ghost.textContent = `🔗 ${cardLabel(cardId)}`;
        document.body.append(ghost);
      }
      ghost.style.left = `${e.clientX}px`;
      ghost.style.top = `${e.clientY}px`;
      // 目標高亮：綠實線框＝可建立；紅虛線框＝同卡或已有相同連線
      clearDropHighlights();
      const targetId = findDropTarget(e.clientX, e.clientY, collectCardRects());
      if (targetId && targetId !== cardId) {
        const el = cardEls.get(targetId);
        if (el) el.classList.add(canLink(cardId, targetId, state.links) ? 'drop-target' : 'drop-invalid');
      }
    }

    function finish(e, commit) {
      if (!pressed || e.pointerId !== activePointerId) return;
      const wasDragging = dragging;
      const targetId = (wasDragging && commit)
        ? findDropTarget(e.clientX, e.clientY, collectCardRects())
        : null;
      cleanup();
      if (!wasDragging) return; // 未達門檻：視為一般點擊，不建立連線
      if (!commit) { hint.textContent = '已取消拖曳連線。'; return; }
      if (targetId && targetId !== cardId && canLink(cardId, targetId, state.links)) {
        const link = makeLink(cardId, targetId, state.links);
        if (link) {
          state.links.push(link);
          if (typeof ctx.awardSkill === 'function') ctx.awardSkill('source');
          ctx.save();
          drawLinks();
          hint.textContent = `已建立「${cardLabel(cardId)}」與「${cardLabel(targetId)}」的支持連線。點線可切換關係，按右鍵可刪除。`;
          return;
        }
      }
      hint.textContent = targetId
        ? '同一張卡片或已有相同連線，無法建立，已取消拖曳。'
        : '放開的位置沒有卡片，已取消拖曳連線。';
    }

  }

  // 排卡片
  state.boardClaims.forEach((cid, i) => {
    const claim = claimById[cid];
    if (!claim) return;
    const card = makeClaimCard(claim);
    const p = position('claim', i);
    card.style.left = `${p.x}px`;
    card.style.top = `${p.y}px`;
    attachDrag(card, cid);
    field.append(card);
  });
  state.boardDocs.forEach((did, i) => {
    const doc = docById[did];
    if (!doc) return;
    const card = makeDocCard(doc);
    const p = position('doc', i);
    card.style.left = `${p.x}px`;
    card.style.top = `${p.y}px`;
    attachDrag(card, did);
    field.append(card);
  });

  wrap.append(field);
  requestAnimationFrame(drawLinks);
  return wrap;
}
