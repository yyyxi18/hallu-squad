// src/ui/panel.js — 文件檢視器 panel 與 AI 報告檢視
// 職責：重疊 panel（可捲動、可反白選取），顯示文件 title/source/date/多段內文；
// 報告檢視列出所有 claim，可一鍵「加入證據板」。

import { VERDICTS } from '../engine/state.js';

/**
 * 建立全螢幕重疊層並掛入 #app（含關閉按鈕、點背景與 Esc 關閉）。
 * @param {string} titleText panel 標題
 * @param {(body:HTMLElement, close:Function)=>void} bodyBuilder 組內容
 * @param {object} ctx 遊戲上下文
 */
export function createOverlay(titleText, bodyBuilder, ctx) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', titleText);

  const head = document.createElement('header');
  head.className = 'panel-head';
  const h2 = document.createElement('h2');
  h2.textContent = titleText;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn ghost panel-close';
  closeBtn.textContent = '✕ 關閉';
  head.append(h2, closeBtn);

  const body = document.createElement('div');
  body.className = 'panel-body';

  function close() {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (ctx && ctx.onClose) ctx.onClose();
  }
  function onKey(e) { if (e.key === 'Escape') close(); }
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);

  bodyBuilder(body, close);
  panel.append(head, body);
  overlay.append(panel);
  document.getElementById('app').append(overlay);
  return { overlay, close };
}

/**
 * 開啟文件檢視器 panel。
 * @param {object} ctx { caseData, state, save(), rerender() }
 * @param {object} doc documents 裡的一份文件
 */
export function openDoc(ctx, doc) {
  createOverlay(`📄 ${doc.title}`, (body, close) => {
    const meta = document.createElement('p');
    meta.className = 'doc-meta';
    meta.textContent = `出處：${doc.source}｜日期：${doc.date}`;
    body.append(meta);

    // 內文以段落呈現（支援 \n 多段），DOM 文字可自由反白選取
    String(doc.body || '').split(/\n+/).forEach((para) => {
      if (!para.trim()) return;
      const p = document.createElement('p');
      p.className = 'doc-para';
      p.textContent = para;
      body.append(p);
    });

    if (doc.note) {
      const note = document.createElement('p');
      note.className = 'doc-note';
      note.textContent = `💡 ${doc.note}`;
      body.append(note);
    }

    if (ctx.state.collectedDocs.includes(doc.id) && !ctx.state.boardDocs.includes(doc.id)) {
      const add = document.createElement('button');
      add.className = 'btn primary';
      add.textContent = '📌 加入證據板';
      add.addEventListener('click', () => {
        ctx.state.boardDocs.push(doc.id);
        ctx.save();
        close();
        ctx.rerender();
      });
      body.append(add);
    }
  }, ctx);
}

/**
 * 開啟 AI 報告檢視：逐條 claim，可加入證據板。
 */
export function openReport(ctx) {
  const { caseData, state } = ctx;
  createOverlay(`🗂️ AI 評估報告《${caseData.title}》`, (body, close) => {
    const intro = document.createElement('p');
    intro.className = 'doc-meta';
    intro.textContent = '以下為廠商委託 AI 彙整的報告主張，請逐條查證後標記。';
    body.append(intro);

    for (const claim of caseData.claims) {
      const card = document.createElement('article');
      card.className = 'claim-card';
      const txt = document.createElement('p');
      txt.className = 'claim-text';
      txt.textContent = claim.text;
      const foot = document.createElement('div');
      foot.className = 'claim-foot';
      const mark = state.marks[claim.id];
      const status = document.createElement('span');
      status.className = 'claim-status';
      status.textContent = mark
        ? `已標記：${VERDICTS[mark]}`
        : (state.boardClaims.includes(claim.id) ? '已上證據板（未標記）' : '尚未處理');
      foot.append(status);
      if (!state.boardClaims.includes(claim.id)) {
        const add = document.createElement('button');
        add.className = 'btn small primary';
        add.textContent = '加入證據板';
        add.addEventListener('click', () => {
          state.boardClaims.push(claim.id);
          ctx.save();
          close();
          ctx.rerender();
        });
        foot.append(add);
      }
      card.append(txt, foot);
      body.append(card);
    }
  }, ctx);
}