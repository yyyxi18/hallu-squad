// src/ui/screens.js — 各階段全螢幕畫面：標題、案件簡報、教官追問、結案決策、計分結算、結局
// 每個函數回傳 HTMLElement，由 main.js 掛入 #app。

import { DECISIONS, VERDICTS } from '../engine/state.js';
import { skillLevelFor } from '../engine/growth.js';
import { computeScore } from '../engine/scoring.js';
import { buildFeedback } from '../engine/feedback.js';
import { feedbackToPlainText, passesFactGuard, parseFeedbackText } from '../data/feedback-polish.js';

function screenShell(className) {
  const div = document.createElement('div');
  div.className = `screen ${className || ''}`;
  return div;
}

/* ---------- 標題畫面（含案件選單） ---------- */

/** 案件 id 轉顯示編號：case001 → 001 */
function caseNumber(caseId) {
  return String(caseId || '').replace(/^case/, '');
}

export function renderTitle(ctx, hasSave, options = {}) {
  const s = screenShell('title-screen');
  const card = document.createElement('div');
  card.className = 'title-card';
  card.innerHTML = `
    <span class="title-symbol" aria-hidden="true"></span>
    <p class="title-kicker">生成式 AI 資訊鑑識遊戲</p>
    <h1 class="title-logo">幻覺調查局</h1>
    <p class="title-sub">查證 AI 生成的內容，做出有證據支持的結論。</p>`;
  const btns = document.createElement('div');
  btns.className = 'title-btns';
  if (hasSave) {
    const cont = document.createElement('button');
    cont.className = 'btn primary big';
    cont.textContent = '▶ 繼續調查';
    cont.addEventListener('click', () => ctx.continueGame());
    btns.append(cont);
  }
  const fresh = document.createElement('button');
  fresh.className = `btn ${hasSave ? 'ghost' : 'primary'} big`;
  fresh.textContent = '開始調查 →';
  fresh.addEventListener('click', () => ctx.newGame());
  btns.append(fresh);
  card.append(btns);

  // 案件選單：由註冊表列出，點擊即以該案件進入（各案存檔獨立）。
  const cases = Array.isArray(options.cases) ? options.cases : [];
  if (cases.length) {
    const section = document.createElement('div');
    section.className = 'title-cases';
    const head = document.createElement('p');
    head.className = 'title-cases-head';
    head.textContent = '選擇案件（目前以高亮案件進入；各案進度分開儲存）';
    section.append(head);
    if (options.error) {
      const err = document.createElement('p');
      err.className = 'title-error';
      err.setAttribute('role', 'alert');
      err.textContent = `⚠️ ${options.error}`;
      section.append(err);
    }
    const list = document.createElement('div');
    list.className = 'title-case-list';
    for (const entry of cases) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `title-case${entry.id === options.selectedId ? ' selected' : ''}`;
      const name = document.createElement('strong');
      name.textContent = `案件 ${caseNumber(entry.id)}｜${entry.title}`;
      const desc = document.createElement('small');
      desc.textContent = entry.description || '';
      const ver = document.createElement('span');
      ver.className = 'title-case-ver';
      ver.textContent = `v${entry.version}`;
      btn.append(name, desc, ver);
      if (entry.id === options.selectedId) btn.setAttribute('aria-current', 'true');
      btn.addEventListener('click', () => options.onSelect?.(entry.id));
      list.append(btn);
    }
    section.append(list);
    card.append(section);
  }

  s.append(card);
  return s;
}

/* ---------- 案件簡報（委託人敘述） ---------- */
export function renderBriefing(ctx) {
  const s = screenShell('brief-screen');
  const card = document.createElement('div');
  card.className = 'brief-card';
  const c = ctx.caseData.client;
  card.innerHTML = `
    <p class="kicker">案件 ${caseNumber(ctx.caseData.id)}｜${ctx.caseData.title}</p>
    <h2>案件簡報</h2>
    <div class="client-row"><span class="npc-avatar">🧑‍💼</span>
      <div><strong>${c.name}</strong><small>${c.role}</small></div></div>
    <p class="brief-text">${c.brief}</p>
    <p class="brief-question">❓ ${c.question}</p>`;
  const go = document.createElement('button');
  go.className = 'btn primary big';
  go.textContent = '接受委託，開始調查 →';
  go.addEventListener('click', () => ctx.acceptCase());
  card.append(go);
  s.append(card);
  return s;
}

/* ---------- 教官追問 ---------- */
export function renderFollowUp(ctx) {
  const s = screenShell('followup-screen');
  const { caseData, state } = ctx;
  const claimById = Object.fromEntries(caseData.claims.map((c) => [c.id, c]));
  const pending = caseData.claims
    .filter((c) => state.marks[c.id] && !state.followUpAnswers[c.id]);
  const done = caseData.claims.filter((c) => state.followUpAnswers[c.id]);

  const card = document.createElement('div');
  card.className = 'followup-card';
  const heading = document.createElement('header');
  heading.className = 'npc-head';
  const avatar = document.createElement('span');
  avatar.className = 'npc-avatar instructor-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  const headingText = document.createElement('div');
  const head = document.createElement('h2');
  head.textContent = '教官追問';
  const sub = document.createElement('p');
  sub.className = 'task-hint';
  sub.textContent = `已回答 ${done.length} 題｜待回答 ${pending.length} 題（教官：查證要能說得出依據。）`;
  headingText.append(head, sub);
  heading.append(avatar, headingText);
  card.append(heading);

  if (pending.length > 0) {
    const claim = pending[0];
    const q = document.createElement('div');
    q.className = 'bubble npc';
    q.innerHTML = `<strong>鑑識教官</strong><p>關於主張 <b>${claim.id}</b>：「${claim.text}」<br>你標記為「${VERDICTS[state.marks[claim.id]]}」。${claim.followUp ? claim.followUp.q : ''}</p>`;
    card.append(q);
    const opts = document.createElement('div');
    opts.className = 'dialog-options';
    for (const [i, opt] of (claim.followUp ? claim.followUp.options : []).entries()) {
      const btn = document.createElement('button');
      btn.className = 'btn option-btn';
      btn.textContent = opt.text;
      btn.addEventListener('click', () => {
        state.followUpAnswers[claim.id] = { choice: opt.text, correct: opt.correct };
        ctx.save();
        // 顯示教官回應氣泡後再繼續
        const fb = document.createElement('div');
        fb.className = `bubble ${opt.correct ? 'clue' : 'npc'}`;
        fb.innerHTML = `<strong>鑑識教官</strong><p>${opt.feedback}</p>`;
        card.append(fb);
        opts.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        const next = document.createElement('button');
        next.className = 'btn primary';
        next.textContent = '繼續 →';
        next.addEventListener('click', () => ctx.rerender());
        card.append(next);
        ctx.save();
      });
      opts.append(btn);
    }
    card.append(opts);
  } else {
    const doneBox = document.createElement('div');
    doneBox.className = 'bubble clue';
    const correctCount = done.filter((c) => state.followUpAnswers[c.id].correct).length;
    doneBox.innerHTML = `<strong>鑑識教官</strong><p>追問全部完成（答對 ${correctCount} / ${done.length}）。你的調查報告可以送出了——做出你的結案建議吧。</p>`;
    card.append(doneBox);
    const toDecision = document.createElement('button');
    toDecision.className = 'btn primary big';
    toDecision.textContent = '📝 送出結案報告 →';
    toDecision.addEventListener('click', () => {
      state.phase = 'decision';
      ctx.save();
      ctx.rerender();
    });
    card.append(toDecision);
  }
  s.append(card);
  return s;
}

/* ---------- 結案決策 ---------- */
export function renderDecision(ctx) {
  const s = screenShell('decision-screen');
  const { caseData, state } = ctx;
  const docById = Object.fromEntries(caseData.documents.map((d) => [d.id, d]));
  const card = document.createElement('div');
  card.className = 'decision-card';
  card.innerHTML = `<h2>結案決策</h2>
    <p class="task-hint">回答委託人「${caseData.client.name}」的問題：「${caseData.client.question}」選擇你的建議，並勾選支持你結論的證據文件。</p>`;

  const group = document.createElement('div');
  group.className = 'decision-options';
  for (const d of DECISIONS) {
    const btn = document.createElement('button');
    btn.className = `choice-card ${state.decision === d.id ? 'selected' : ''}`;
    btn.innerHTML = `<strong>${d.label}</strong><span>${d.desc}</span>`;
    btn.addEventListener('click', () => {
      state.decision = d.id;
      ctx.save();
      ctx.rerender();
    });
    group.append(btn);
  }
  card.append(group);

  const pickTitle = document.createElement('h3');
  pickTitle.textContent = '支持你結論的證據（可多選）';
  card.append(pickTitle);
  const picks = document.createElement('div');
  picks.className = 'pick-list';
  if (state.collectedDocs.length === 0) {
    picks.innerHTML = '<p class="task-hint">你還沒有取得任何文件。</p>';
  }
  for (const id of state.collectedDocs) {
    const doc = docById[id];
    const label = document.createElement('label');
    label.className = 'pick-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = id;
    cb.checked = state.evidencePicks.includes(id);
    cb.addEventListener('change', () => {
      if (cb.checked && !state.evidencePicks.includes(id)) state.evidencePicks.push(id);
      state.evidencePicks = state.evidencePicks.filter((p) => p !== id || cb.checked);
      ctx.save();
    });
    label.append(cb, document.createTextNode(` 📄 ${doc ? doc.title : id}`));
    picks.append(label);
  }
  card.append(picks);

  // §9.5 證據論證能力（訪談技巧 Lv2）：結案決策畫面顯示證據覆蓋率。
  const dProfile = typeof ctx.getProfile === 'function' ? ctx.getProfile() : null;
  const dInterviewXp = dProfile && dProfile.skills ? Number(dProfile.skills.interview) || 0 : 0;
  if (skillLevelFor(dInterviewXp) >= 2) {
    const dClaims = Array.isArray(caseData.claims) ? caseData.claims : [];
    const dLinks = Array.isArray(state.links) ? state.links : [];
    const covered = dClaims.filter((c) => c && dLinks.some((l) => l && (l.a === c.id || l.b === c.id))).length;
    const abilityHint = document.createElement('p');
    abilityHint.className = 'ability-hint ability-hint-interview';
    abilityHint.textContent = `⚖️ 證據論證：${covered}/${dClaims.length} 條主張已在證據板上連接證據。結案前可補齊未覆蓋主張的證據鏈。`;
    card.append(abilityHint);
  }

  const submit = document.createElement('button');
  submit.className = 'btn primary big';
  submit.textContent = '送出結案報告';
  submit.disabled = !state.decision;
  submit.addEventListener('click', () => {
    state.phase = 'results';
    ctx.save();
    ctx.rerender();
  });
  card.append(submit);
  s.append(card);
  return s;
}

/* ---------- 計分結算 ---------- */

/**
 * 嘗試請後端潤飾結案回饋的語氣（僅文字層）。後端不存在（GitHub Pages 靜態版）、
 * 非 200、逾時或前端事實守衛未通過時，靜默維持固定回饋原文，不顯示錯誤。
 * @param {HTMLElement} fbHead 回饋標題（通過時掛上「模型潤飾」徽章）
 * @param {HTMLElement} fbNote 回饋備註（通過時更新說明的文字）
 * @param {string} originalText 固定回饋原文（feedbackToPlainText 輸出）
 * @param {(polished:{summary:string, sections:Array})=>void} applyPolished 替換文字的回呼
 */
function attachFeedbackPolish(fbHead, fbNote, originalText, applyPolished) {
  if (typeof fetch !== 'function') return;
  fetch('/api/feedback-polish', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: originalText }),
    signal: AbortSignal.timeout(30000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data || data.source !== 'model' || typeof data.text !== 'string') return;
      const polishedText = data.text.trim();
      if (!polishedText || polishedText === originalText) return;
      // 前端側同樣的事實守衛：數字／證據 id／區塊結構必須與原文一致才替換。
      const parsed = parseFeedbackText(polishedText);
      if (!parsed || !passesFactGuard(originalText, polishedText)) return;
      applyPolished(parsed);
    })
    .catch(() => { /* 後端未啟動或逾時：靜默使用固定回饋原文。 */ });
}

export function renderResults(ctx) {
  const s = screenShell('results-screen');
  const result = computeScore(ctx.caseData, ctx.state);
  const card = document.createElement('div');
  card.className = 'results-card';
  card.innerHTML = `<h2>結算報告</h2>
    <p class="score-big">總分 <b>${result.total}</b> / ${result.max}
      <small>（主張準確率 ${Math.round(result.accuracy * 100)}%）</small></p>`;

  // 成長系統：本次結案的經驗值與晉升提示（重複結案時 main.js 不填入提示）。
  if (ctx.growthNotification) {
    const g = ctx.growthNotification;
    const banner = document.createElement('p');
    banner.className = 'growth-banner';
    banner.textContent = g.rankUp
      ? `🎉 晉升！目前階級：${g.rankName}｜本次結案 +${g.xpGained} 點經驗值`
      : `📈 本次結案 +${g.xpGained} 點經驗值`;
    card.append(banner);
  }

  const table = document.createElement('table');
  table.className = 'score-table';
  table.innerHTML = `<thead><tr><th>項目</th><th>你的判斷</th><th>正解</th><th>得分</th></tr></thead>`;
  const tb = document.createElement('tbody');
  for (const r of result.claimRows) {
    const tr = document.createElement('tr');
    tr.className = r.correct ? 'ok' : 'bad';
    tr.innerHTML = `<td>主張 ${r.id}<br><small>${r.text}</small></td>
      <td>${r.markLabel}${r.note ? `<br><small>${r.note}</small>` : ''}</td>
      <td>${r.verdictLabel}<br><small>教官：${r.explanation}</small></td>
      <td>${r.points > 0 ? '+' : ''}${r.points}</td>`;
    tb.append(tr);
  }
  for (const r of result.followUpRows) {
    const tr = document.createElement('tr');
    tr.className = r.correct ? 'ok' : 'bad';
    tr.innerHTML = `<td>追問 ${r.id}</td><td>${r.choice}</td>
      <td>${r.correct ? '回答正確' : '回答有誤'}</td><td>${r.points > 0 ? '+' : ''}${r.points}</td>`;
    tb.append(tr);
  }
  for (const r of result.linkRows) {
    const tr = document.createElement('tr');
    tr.className = r.points > 0 ? 'ok' : '';
    tr.innerHTML = `<td>連線 ${r.a} ↔ ${r.b}</td><td>${r.relLabel}</td>
      <td>${r.verdictText}</td><td>${r.points > 0 ? '+' : ''}${r.points}</td>`;
    tb.append(tr);
  }
  const d = result.decision;
  const dtr = document.createElement('tr');
  dtr.className = d.correct ? 'ok' : 'bad';
  dtr.innerHTML = `<td>結案決策</td><td>${d.label}</td><td>${d.correct ? '與教官評估一致' : `教官建議：${d.idealDecision}`}</td><td>${d.points > 0 ? '+' : ''}${d.points}</td>`;
  tb.append(dtr);
  for (const p of result.pickRows.items) {
    const tr = document.createElement('tr');
    tr.className = p.correct ? 'ok' : '';
    tr.innerHTML = `<td>結案證據 ${p.id}</td><td>${p.title}</td>
      <td>${p.correct ? '確實支持你的結論' : '與結論支持度不足'}</td><td>${p.points > 0 ? '+' : ''}${p.points}</td>`;
    tb.append(tr);
  }
  table.append(tb);
  card.append(table);

  // 個人化結案回饋：由既有計分結果組合文字（固定規則，不呼叫模型）；
  // 另嘗試呼叫後端潤飾語氣，僅當事實守衛通過才替換顯示文字（失敗靜默維持原文）。
  const feedback = buildFeedback(ctx.caseData, ctx.state, result);
  const fbCard = document.createElement('section');
  fbCard.className = 'feedback-card';
  fbCard.setAttribute('aria-label', '個人化結案回饋');
  const fbHead = document.createElement('h3');
  fbHead.textContent = '🔍 個人化結案回饋';
  const fbSummary = document.createElement('p');
  fbSummary.className = 'fb-summary';
  fbSummary.textContent = feedback.summary;
  fbCard.append(fbHead, fbSummary);
  const fbItemEls = [];
  for (const section of feedback.sections) {
    const box = document.createElement('div');
    box.className = 'fb-section';
    const st = document.createElement('strong');
    st.textContent = section.title;
    const ul = document.createElement('ul');
    for (const item of section.items) {
      const li = document.createElement('li');
      li.className = `fb-${item.tone}`;
      li.textContent = item.text;
      fbItemEls.push(li);
      ul.append(li);
    }
    box.append(st, ul);
    fbCard.append(box);
  }
  const fbNote = document.createElement('p');
  fbNote.className = 'fb-note';
  fbNote.textContent = feedback.note;
  fbCard.append(fbNote);
  attachFeedbackPolish(fbHead, fbNote, feedbackToPlainText(feedback), (polished) => {
    // 模型潤飾：只替換文字（結構已通過守衛），計分與判定不變。
    fbSummary.textContent = polished.summary;
    const flat = polished.sections.flatMap((sec) => sec.items);
    flat.forEach((text, i) => { if (fbItemEls[i]) fbItemEls[i].textContent = text; });
    const badge = document.createElement('span');
    badge.className = 'iv-badge model';
    badge.textContent = '模型潤飾';
    fbHead.append(badge);
    fbNote.textContent = '回饋文字經模型潤飾語氣；分數、證據引用與判定均由固定規則決定，'
      + '潤飾結果已通過數字與證據 id 核對，不會影響計分。';
  });
  card.append(fbCard);

  const toEnding = document.createElement('button');
  toEnding.className = 'btn primary big';
  toEnding.textContent = '查看結局 →';
  toEnding.addEventListener('click', () => {
    ctx.state.phase = 'ending';
    ctx.save();
    ctx.rerender();
  });
  card.append(toEnding);
  s.append(card);
  return s;
}

/* ---------- 結局 ---------- */
export function renderEnding(ctx) {
  const s = screenShell('ending-screen');
  const result = computeScore(ctx.caseData, ctx.state);
  const ending = ctx.caseData.ending[ctx.state.decision] || { text: '（沒有結局文字）' };
  const card = document.createElement('div');
  card.className = 'ending-card';
  card.innerHTML = `
    <p class="kicker">案件 ${caseNumber(ctx.caseData.id)} 結案</p>
    <h2>🎬 結局</h2>
    ${result.best ? '<p class="best-badge">🏆 最佳結局</p>' : ''}
    <p class="ending-text">${ending.text}</p>
    <p class="score-big">總分 <b>${result.total}</b> / ${result.max}</p>
    <p class="task-hint">記住：查證的目的不是說「AI 都在騙人」，而是分清哪些有據、哪些還須補強。</p>`;
  const again = document.createElement('button');
  again.className = 'btn primary big';
  again.textContent = '重新開始';
  again.addEventListener('click', () => ctx.newGame());
  card.append(again);
  s.append(card);
  return s;
}
