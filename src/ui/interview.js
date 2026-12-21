// src/ui/interview.js — 圓桌訪談面板（多案件：卡司依案件而定）
// 職責：玩家在單一對話串中提問，案件的四位角色（case001 為陳老師、小予、圖書館員與鑑識教官；
//       其他案件為案件自己的 NPC）在同一場對話中依序回覆，後續角色承接前面已公開的發言；
//       玩家可在同一串繼續追問。
// 資料流：POST /api/interview-round，請求 { caseId, question, history }，
//       回應 { turn, replies: [{npcId, name, role, text, source}], note? }。
//       後端未啟動、非 200 或逾時（25 秒）→ 改用 ../data/interview.js 的腳本備援
//       （case001 用已核准腳本；其他案件用案件 NPC 的台詞腳本，不捏造案件事實），
//       每則回覆一律標示來源（模型回覆／⚠ 備援）。
//       另有「依證據板生成追問問題」：POST /api/interview-questions，
//       請求 { caseId, claims, docs }（證據板選取的主張與文件 id），
//       回應 { questions, source, note? }；後端不可按時改用 buildTemplateQuestions 本地模板。
// 對話歷史存於 ctx.state.interviewHistory（{speaker, name, text, source} 陣列），
//       重開面板沿用同一場對話；超過 40 筆丟最舊的（保留至少最後一輪）。
// 安全：所有回覆與使用者文字一律以 textContent 插入，不組含使用者文字的 innerHTML。

import { createOverlay } from './panel.js';
import { portraitKeyFor } from './portraits.js';
import {
  interviewCastFor,
  allFallbackRepliesFor,
  pickFallbackReplyFor,
  buildTemplateQuestions,
} from '../data/interview.js';

/** 單則提問上限字數（與後端契約一致）。 */
const MAX_QUESTION = 200;
/** 前端逾時（毫秒）。 */
const REQUEST_TIMEOUT_MS = 25000;
/** 對話歷史保留上限（丟最舊的，保留至少最後一輪）。 */
const HISTORY_LIMIT = 40;
/** 本地備援時顯示的說明。 */
const FALLBACK_NOTE = '模型服務未使用或無法連線，本輪回覆為腳本備援。';

/** 來源徽章設定：模型＝沉穩色、備援＝琥珀色警示。 */
const SOURCE_BADGE = {
  model: { text: '模型回覆', cls: 'model' },
  fallback: { text: '⚠ 備援', cls: 'fallback' },
};

/**
 * 示範問題：case001 保留原展示問題；其他案件由案件主張動態生成（不殘留其他案件文字）。
 * @param {object} caseData 當前案件
 * @returns {string[]}
 */
function buildSampleQuestions(caseData) {
  if (caseData && caseData.id === 'case001') {
    return [
      '報告說成績提高 40%，這個數字是怎麼來的？',
      '你能從這份摘要告訴我小予的期末成績嗎？',
      '徐紀雅教授那本文獻，資料庫裡查得到嗎？',
    ];
  }
  const questions = [];
  const first = caseData && Array.isArray(caseData.claims) ? caseData.claims[0] : null;
  if (first) {
    questions.push(`報告主張 ${first.id}：「${first.text.replace(/^報告主張：/, '').slice(0, 30)}…」——這個數字是怎麼來的？`);
  }
  const suspect = caseData && Array.isArray(caseData.claims)
    ? caseData.claims.find((c) => c.verdict === 'fabricated_source') : null;
  if (suspect) {
    questions.push(`主張 ${suspect.id} 引用的文獻，資料庫裡查得到嗎？`);
  }
  questions.push('證據板上的文件實際測了哪些指標？又沒測哪些？');
  return questions.slice(0, 3);
}

/** 建立來源徽章；來源不明回傳 null。 */
function badgeFor(source) {
  const b = SOURCE_BADGE[source];
  if (!b) return null;
  const span = document.createElement('span');
  span.className = `iv-badge ${b.cls}`;
  span.textContent = b.text;
  return span;
}

/** 玩家氣泡。 */
function playerMessage(text) {
  const wrap = document.createElement('div');
  wrap.className = 'iv-msg iv-msg-player';
  const bubble = document.createElement('div');
  bubble.className = 'bubble player';
  const who = document.createElement('strong');
  who.textContent = '你';
  const p = document.createElement('p');
  p.textContent = text;
  bubble.append(who, p);
  wrap.append(bubble);
  return wrap;
}

/** 角色氣泡：名牌＋來源徽章＋本文。entry：{ npcId, name, text, source }；castById 供缺名時查卡司。 */
function npcMessage(entry, castById) {
  const ch = castById[entry.npcId];
  const wrap = document.createElement('div');
  wrap.className = 'iv-msg iv-msg-npc';
  wrap.dataset.npc = entry.npcId;
  const bubble = document.createElement('div');
  bubble.className = 'bubble npc';
  const head = document.createElement('div');
  head.className = 'iv-bubble-head';
  const nm = document.createElement('strong');
  nm.textContent = entry.name || (ch && ch.name) || entry.npcId;
  head.append(nm);
  const roleText = entry.role || (ch && ch.role);
  if (roleText) {
    const role = document.createElement('span');
    role.className = 'iv-role';
    role.textContent = roleText;
    head.append(role);
  }
  const badge = badgeFor(entry.source);
  if (badge) head.append(badge);
  const p = document.createElement('p');
  p.textContent = entry.text;
  bubble.append(head, p);
  wrap.append(bubble);
  return wrap;
}

/** 「生成中…」佔位氣泡。 */
function pendingMessage(npcId, castById) {
  const ch = castById[npcId];
  const wrap = document.createElement('div');
  wrap.className = 'iv-msg iv-msg-npc is-pending';
  wrap.dataset.npc = npcId;
  const bubble = document.createElement('div');
  bubble.className = 'bubble npc';
  const head = document.createElement('div');
  head.className = 'iv-bubble-head';
  const nm = document.createElement('strong');
  nm.textContent = (ch && ch.name) || npcId;
  head.append(nm);
  const p = document.createElement('p');
  p.className = 'iv-pending-text';
  p.textContent = '生成中…';
  bubble.append(head, p);
  wrap.append(bubble);
  return wrap;
}

/**
 * 開啟四人圓桌訪談面板。
 * @param {object} ctx { caseData, state, save(), rerender(), gotoBoard() }
 */
export function openInterview(ctx) {
  // state 可能尚無此欄位，先確認存在再推入。
  if (!Array.isArray(ctx.state.interviewHistory)) ctx.state.interviewHistory = [];

  // 卡司依案件而定：case001 為四位常客角色，其他案件為案件自己的 NPC（前後端共用同一來源）。
  const cast = interviewCastFor(ctx.caseData);
  const castIds = cast.map((member) => member.npcId);
  const castById = Object.fromEntries(cast.map((member) => [member.npcId, member]));
  const title = cast.length === 4 ? '🛋️ 四人圓桌訪談' : '🛋️ 圓桌訪談';

  createOverlay(title, (body, close) => {
    const history = ctx.state.interviewHistory;
    let busy = false;

    const wrap = document.createElement('div');
    wrap.className = 'interview-wrap';

    // ---- 1. 角色名牌列 ----
    const plates = document.createElement('div');
    plates.className = 'interview-plates';
    const plateStatus = {};
    for (const member of cast) {
      const plate = document.createElement('div');
      plate.className = 'iv-plate';
      const ava = document.createElement('span');
      ava.className = 'iv-plate-avatar';
      const portraitKey = portraitKeyFor(ctx.caseData, member.npcId);
      if (portraitKey) {
        ava.dataset.portrait = portraitKey;
        ava.style.setProperty('--portrait', `url('./art/${portraitKey}.webp')`);
      }
      ava.textContent = member.avatar;
      ava.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span');
      nm.className = 'iv-plate-name';
      nm.textContent = member.name;
      const role = document.createElement('span');
      role.className = 'iv-plate-role';
      role.textContent = member.role;
      const status = document.createElement('span');
      status.className = 'iv-plate-status';
      status.textContent = '準備中…';
      plate.append(ava, nm, role, status);
      plates.append(plate);
      plateStatus[member.npcId] = status;
    }
    wrap.append(plates);

    /** 名牌狀態：有來源→徽章；否則「準備中…」。 */
    function setPlate(id, source) {
      const status = plateStatus[id];
      status.textContent = '';
      const badge = badgeFor(source);
      if (badge) status.append(badge);
      else status.textContent = '準備中…';
    }
    // 重開面板時，名牌狀態沿用歷史中各角色最後一則回覆的來源。
    for (const id of castIds) {
      let last = null;
      for (const h of history) if (h && h.speaker === id) last = h;
      if (last && last.source) setPlate(id, last.source);
    }

    // ---- 2. 對話串 ----
    const log = document.createElement('div');
    log.className = 'interview-log';
    log.setAttribute('role', 'log');
    log.setAttribute('aria-live', 'polite');
    let emptyHint = null;
    if (history.length === 0) {
      emptyHint = document.createElement('p');
      emptyHint.className = 'doc-meta';
      emptyHint.textContent = `尚未提問。輸入問題或點下面的示範問題，${cast.length}位角色會在同一場對話中依序回覆。`;
      log.append(emptyHint);
    } else {
      for (const h of history) {
        if (!h || typeof h.text !== 'string') continue;
        if (h.speaker === 'player') log.append(playerMessage(h.text));
        else if (castIds.includes(h.speaker)) {
          log.append(npcMessage({ npcId: h.speaker, name: h.name, text: h.text, source: h.source }, castById));
        }
      }
    }
    wrap.append(log);

    function scrollLog() { log.scrollTop = log.scrollHeight; }

    // ---- 3. 提問區 ----
    const askBox = document.createElement('div');
    askBox.className = 'interview-ask';
    const row = document.createElement('div');
    row.className = 'interview-ask-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'interview-input';
    input.maxLength = MAX_QUESTION;
    input.placeholder = '輸入想問四位角色的問題（最多 200 字）…';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'btn primary';
    sendBtn.textContent = '送出';
    row.append(input, sendBtn);
    const count = document.createElement('div');
    count.className = 'interview-count';
    function updateCount() { count.textContent = `${input.value.length}/${MAX_QUESTION}`; }
    input.addEventListener('input', () => {
      if (input.value.length > MAX_QUESTION) input.value = input.value.slice(0, MAX_QUESTION);
      updateCount();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ask(input.value); }
    });
    sendBtn.addEventListener('click', () => ask(input.value));

    const SAMPLE_QUESTIONS = buildSampleQuestions(ctx.caseData);
    const samples = document.createElement('div');
    samples.className = 'interview-samples';
    const sampleLabel = document.createElement('span');
    sampleLabel.className = 'task-hint';
    sampleLabel.textContent = '示範問題：';
    samples.append(sampleLabel);
    const sampleBtns = [];
    for (const q of SAMPLE_QUESTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small interview-sample-btn';
      btn.textContent = q;
      btn.addEventListener('click', () => { input.value = q; updateCount(); ask(q); });
      samples.append(btn);
      sampleBtns.push(btn);
    }
    askBox.append(row, count, samples);

    // ---- 3b. 依證據板選取生成追問問題 ----
    const suggestWrap = document.createElement('div');
    suggestWrap.className = 'interview-suggest';
    const suggestBtn = document.createElement('button');
    suggestBtn.type = 'button';
    suggestBtn.className = 'btn small interview-suggest-btn';
    suggestBtn.textContent = '💡 依證據板生成追問問題';
    suggestBtn.title = '讀取證據板上已選取的主張與文件，生成可以問四位角色的問題';
    const suggestNote = document.createElement('span');
    suggestNote.className = 'task-hint';
    suggestWrap.append(suggestBtn, suggestNote);
    askBox.append(suggestWrap);

    let suggestRow = null;
    function clearSuggestions() {
      if (suggestRow && suggestRow.parentNode) suggestRow.remove();
      suggestRow = null;
    }

    /** 將生成的問題渲染為按鈕列；點擊填入輸入框，不自動送出。 */
    function renderSuggestions(questions, source, note) {
      clearSuggestions();
      const rowEl = document.createElement('div');
      rowEl.className = 'interview-samples';
      const label = document.createElement('span');
      label.className = 'task-hint';
      label.textContent = source === 'model' ? '追問問題（模型生成）：' : '追問問題（模板）：';
      rowEl.append(label);
      const badge = badgeFor(source === 'model' ? 'model' : 'fallback');
      if (badge) rowEl.append(badge);
      for (const q of questions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn small interview-sample-btn';
        btn.textContent = q;
        btn.addEventListener('click', () => { input.value = q; updateCount(); input.focus(); });
        rowEl.append(btn);
      }
      suggestRow = rowEl;
      suggestWrap.append(rowEl);
      suggestNote.textContent = note || '';
    }

    suggestBtn.addEventListener('click', async () => {
      if (busy) return;
      const claimIds = (Array.isArray(ctx.state.boardClaims) ? ctx.state.boardClaims : [])
        .filter((id) => ctx.caseData.claims.some((c) => c.id === id));
      const docIds = (Array.isArray(ctx.state.boardDocs) ? ctx.state.boardDocs : [])
        .filter((id) => ctx.caseData.documents.some((d) => d.id === id));
      if (!claimIds.length && !docIds.length) {
        clearSuggestions();
        suggestNote.textContent = '請先到證據板放入主張或文件，再生成追問問題。';
        return;
      }
      suggestBtn.disabled = true;
      clearSuggestions();
      suggestNote.textContent = '生成中…';

      let questions = null;
      let source = '';
      let note = '';
      try {
        const response = await fetch('/api/interview-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caseId: ctx.caseData.id, claims: claimIds, docs: docIds }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) {
          const data = await response.json();
          if (data && Array.isArray(data.questions)) {
            const list = data.questions
              .filter((q) => typeof q === 'string' && q.trim())
              .map((q) => q.trim().slice(0, MAX_QUESTION))
              .slice(0, 3);
            if (list.length) {
              questions = list;
              source = data.source === 'model' ? 'model' : 'fallback';
              note = typeof data.note === 'string' ? data.note.trim() : '';
            }
          }
        }
      } catch {
        // 後端未啟動（如線上靜態版）、fetch 例外或逾時：改用本地模板。
      }
      if (!questions) {
        const claims = claimIds.map((id) => {
          const c = ctx.caseData.claims.find((x) => x.id === id);
          return { id, text: c.text };
        });
        const docs = docIds.map((id) => {
          const d = ctx.caseData.documents.find((x) => x.id === id);
          return { id, title: d.title };
        });
        questions = buildTemplateQuestions(claims, docs);
        source = 'fallback';
        note = '後端無法使用，改用本地模板問題。';
      }
      renderSuggestions(questions, source, note);
      suggestBtn.disabled = false;
    });

    wrap.append(askBox);

    // ---- 4. 底部按鈕 ----
    const foot = document.createElement('footer');
    foot.className = 'interview-foot';
    const toBoard = document.createElement('button');
    toBoard.type = 'button';
    toBoard.className = 'btn';
    toBoard.textContent = '📋 回到證據板';
    toBoard.addEventListener('click', () => { close(); ctx.gotoBoard(); });
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'btn ghost';
    leave.textContent = '離開訪談';
    leave.addEventListener('click', () => { close(); ctx.rerender(); });
    foot.append(toBoard, leave);
    wrap.append(foot);

    body.append(wrap);
    updateCount();
    scrollLog();

    /** 送出後鎖定輸入直到回覆完成。 */
    function setBusy(on) {
      busy = on;
      input.disabled = on;
      sendBtn.disabled = on;
      suggestBtn.disabled = on;
      for (const btn of sampleBtns) btn.disabled = on;
    }

    /** 一輪提問：玩家入列 → 四人佔位 → 請求後端（失敗用備援）→ 回覆入列並存檔。 */
    async function ask(rawQuestion) {
      if (busy) return;
      const question = String(rawQuestion || '').trim().slice(0, MAX_QUESTION);
      if (!question) { input.focus(); return; }

      // turnIndex＝現有 history 中 speaker==='player' 的筆數（第一輪為 0）。
      const turnIndex = history.filter((h) => h && h.speaker === 'player').length;
      // 請求用 history：只帶既有對話（不含本題），僅保留契約允許的 speaker。
      const requestHistory = history
        .filter((h) => h && (h.speaker === 'player' || castIds.includes(h.speaker)))
        .map((h) => ({ speaker: h.speaker, text: String(h.text || '').slice(0, 600) }));

      setBusy(true);
      if (emptyHint && emptyHint.parentNode) emptyHint.remove();

      // 玩家提問先入列並上畫面。
      history.push({ speaker: 'player', name: '你', text: question, source: '' });
      log.append(playerMessage(question));
      input.value = '';
      updateCount();

      // 各角色的「生成中…」佔位；名牌回到「準備中…」。
      const placeholders = {};
      for (const member of cast) {
        const ph = pendingMessage(member.npcId, castById);
        log.append(ph);
        placeholders[member.npcId] = ph;
        setPlate(member.npcId, null);
      }
      scrollLog();

      let replies = null;
      let note = '';
      try {
        const response = await fetch('/api/interview-round', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caseId: ctx.caseData.id, question, history: requestHistory }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) {
          const data = await response.json();
          if (data && Array.isArray(data.replies)) {
            note = typeof data.note === 'string' ? data.note.trim() : '';
            // 依卡司核對角色是否齊全；缺件或文字空白者改用該角色備援。
            const byId = new Map();
            for (const r of data.replies) {
              if (r && typeof r === 'object' && castIds.includes(r.npcId)) byId.set(r.npcId, r);
            }
            if (cast.every((member) => byId.has(member.npcId))) {
              replies = cast.map((member) => {
                const r = byId.get(member.npcId);
                const text = String(r.text || '').trim();
                return {
                  npcId: member.npcId,
                  name: r.name || member.name,
                  role: r.role || member.role,
                  text: text || pickFallbackReplyFor(ctx.caseData, member.npcId, question, turnIndex),
                  source: text && r.source === 'model' ? 'model' : 'fallback',
                };
              });
            }
          }
        }
      } catch {
        // 後端未啟動、fetch 例外或逾時：改用本地腳本備援。
      }
      if (!replies) {
        replies = allFallbackRepliesFor(ctx.caseData, question, turnIndex);
        if (!note) note = FALLBACK_NOTE;
      }

      // 以實際回覆取代佔位，更新名牌徽章，並寫回歷史。
      for (const reply of replies) {
        const ph = placeholders[reply.npcId];
        const msg = npcMessage(reply, castById);
        if (ph && ph.parentNode) ph.replaceWith(msg);
        else log.append(msg);
        setPlate(reply.npcId, reply.source);
        history.push({
          speaker: reply.npcId,
          name: reply.name,
          text: reply.text,
          source: reply.source,
        });
      }
      if (note) {
        const noteEl = document.createElement('p');
        noteEl.className = 'doc-note iv-note';
        noteEl.textContent = note;
        log.append(noteEl);
      }

      // 丟最舊的歷史（保留至少最後一輪）。
      if (history.length > HISTORY_LIMIT) {
        history.splice(0, history.length - HISTORY_LIMIT);
      }
      ctx.save();
      setBusy(false);
      scrollLog();
      if (body.isConnected) input.focus();
    }
  }, ctx);
}