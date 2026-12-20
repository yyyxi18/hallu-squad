// src/ui/board.js — 證據板
// 職責：claim/文件卡片版面、每張 claim 卡的標記下拉（五種錯誤＋有足夠支持）、
// 卡片間 SVG 連線（支持/反駁/限制三態，點擊線循環切換、可刪除）。
// 從兩張卡片的「連線」按鈕建立關聯。

import { VERDICTS, VERDICT_IDS, RELS, REL_LABELS } from '../engine/state.js';
import { openDoc } from './panel.js';

const CARD_W = 300;
const CARD_H = 118;
const GAP_Y = 168;
const COL_CLAIM_X = 24;
const COL_DOC_X = 545;
const BOARD_W = COL_DOC_X + CARD_W + COL_CLAIM_X;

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
  hint.textContent = '依序點兩張卡片的「連線」建立關聯。點線可切換支持、反駁或限制。';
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
      if (!exists) state.links.push({ a: linkingFrom, b: cardId, rel: 'support' });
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

  // 排卡片
  state.boardClaims.forEach((cid, i) => {
    const claim = claimById[cid];
    if (!claim) return;
    const card = makeClaimCard(claim);
    const p = position('claim', i);
    card.style.left = `${p.x}px`;
    card.style.top = `${p.y}px`;
    field.append(card);
  });
  state.boardDocs.forEach((did, i) => {
    const doc = docById[did];
    if (!doc) return;
    const card = makeDocCard(doc);
    const p = position('doc', i);
    card.style.left = `${p.x}px`;
    card.style.top = `${p.y}px`;
    field.append(card);
  });

  wrap.append(field);
  requestAnimationFrame(drawLinks);
  return wrap;
}
