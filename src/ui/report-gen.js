// src/ui/report-gen.js — AI 報告模擬 Lab 面板（多案件：示範主題隨案件）
// 職責：玩家輸入主題（可附證據板選取的主張與文件作為參考資料），
//       生成一份「看似有據」的示範報告，體驗報告生成的容易與查核的必要。
// 資料流：POST /api/report-generate，請求 { caseId, topic, claims, docs }，
//       回應 { report, source, note? }。
//       後端未啟動、非 200 或逾時（25 秒）→ 改用 ../data/report.js 的本地模板，
//       一律標示來源（模型回覆／⚠ 備援）。
// 安全：生成內容僅供展示，不寫入證據板與計分狀態；所有文字以 textContent 插入。
// 上次生成結果存於模組層（分頁重載即清空），不進 localStorage。

import { createOverlay } from './panel.js';
import {
  REPORT_DISCLAIMER,
  SAMPLE_REPORT_TOPICS,
  buildTemplateReport,
} from '../data/report.js';

/** 主題上限字數（與後端契約一致）。 */
const MAX_TOPIC = 200;
/** 前端逾時（毫秒）。 */
const REQUEST_TIMEOUT_MS = 25000;
/** 後端不可按時顯示的說明。 */
const FALLBACK_NOTE = '後端無法使用，報告改由本地模板生成。';

/**
 * 示範主題：case001 保留原展示主題；其他案件由案件主張動態生成。
 * @param {object} caseData 當前案件
 * @returns {string[]}
 */
function buildSampleTopics(caseData) {
  if (caseData && caseData.id === 'case001') return SAMPLE_REPORT_TOPICS;
  const topics = (caseData && Array.isArray(caseData.claims) ? caseData.claims : [])
    .slice(0, 3)
    .map((c) => String(c.text || '').replace(/^報告主張：/, ''));
  return topics.length ? topics : SAMPLE_REPORT_TOPICS;
}
/** 上次生成結果（模組層快取，重開面板沿用；不進存檔）。 */
let lastResult = null;

/** 來源徽章設定：模型＝沉穩色、備援＝琥珀色警示。 */
const SOURCE_BADGE = {
  model: { text: '模型回覆', cls: 'model' },
  fallback: { text: '⚠ 備援', cls: 'fallback' },
};

/** 建立來源徽章；來源不明回傳 null。 */
function badgeFor(source) {
  const b = SOURCE_BADGE[source];
  if (!b) return null;
  const span = document.createElement('span');
  span.className = `iv-badge ${b.cls}`;
  span.textContent = b.text;
  return span;
}

/**
 * 開啟 AI 報告模擬 Lab 面板。
 * @param {object} ctx { caseData, state, save(), rerender(), gotoBoard() }
 */
export function openReportLab(ctx) {
  createOverlay('🧪 AI 報告模擬 Lab', (body, close) => {
    const wrap = document.createElement('div');
    wrap.className = 'report-lab-wrap';
    let busy = false;

    // ---- 0. 免責聲明 ----
    const disclaimer = document.createElement('p');
    disclaimer.className = 'doc-note report-lab-disclaimer';
    disclaimer.textContent = REPORT_DISCLAIMER;
    wrap.append(disclaimer);

    // ---- 1. 主題輸入 ----
    const askBox = document.createElement('div');
    askBox.className = 'interview-ask';
    const row = document.createElement('div');
    row.className = 'interview-ask-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'interview-input';
    input.maxLength = MAX_TOPIC;
    input.placeholder = '輸入報告主題（最多 200 字）…';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'btn primary';
    sendBtn.textContent = '生成報告';
    row.append(input, sendBtn);
    const count = document.createElement('div');
    count.className = 'interview-count';
    function updateCount() { count.textContent = `${input.value.length}/${MAX_TOPIC}`; }
    input.addEventListener('input', () => {
      if (input.value.length > MAX_TOPIC) input.value = input.value.slice(0, MAX_TOPIC);
      updateCount();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); generate(input.value); }
    });
    sendBtn.addEventListener('click', () => generate(input.value));

    const samples = document.createElement('div');
    samples.className = 'interview-samples';
    const sampleLabel = document.createElement('span');
    sampleLabel.className = 'task-hint';
    sampleLabel.textContent = '示範主題：';
    samples.append(sampleLabel);
    const sampleBtns = [];
    for (const t of buildSampleTopics(ctx.caseData)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn small interview-sample-btn';
      btn.textContent = t;
      btn.addEventListener('click', () => { input.value = t; updateCount(); generate(t); });
      samples.append(btn);
      sampleBtns.push(btn);
    }
    askBox.append(row, count, samples);

    // ---- 1b. 參考資料說明（證據板選取）----
    const refNote = document.createElement('p');
    refNote.className = 'task-hint report-lab-refnote';
    wrap.append(askBox, refNote);

    function refreshRefNote() {
      const claimIds = (Array.isArray(ctx.state.boardClaims) ? ctx.state.boardClaims : [])
        .filter((id) => ctx.caseData.claims.some((c) => c.id === id));
      const docIds = (Array.isArray(ctx.state.boardDocs) ? ctx.state.boardDocs : [])
        .filter((id) => ctx.caseData.documents.some((d) => d.id === id));
      if (!claimIds.length && !docIds.length) {
        refNote.textContent = '目前沒有參考資料：模型會生成一段「看似有據但沒有依據」的報告——這正是教學點。也可以先到證據板放入主張與文件，再回來生成有依據的版本。';
      } else {
        refNote.textContent = `本次將引用證據板選取內容作為參考資料：主張 ${claimIds.length} 條、文件 ${docIds.length} 份（各最多 4 個，超出部分忽略）。`;
      }
    }
    refreshRefNote();

    // ---- 2. 生成結果區 ----
    const resultWrap = document.createElement('div');
    resultWrap.className = 'report-lab-result';
    wrap.append(resultWrap);

    /** 把報告文字渲染為標題＋段落＋來源徽章＋備註。 */
    function renderReport(result) {
      resultWrap.textContent = '';
      const head = document.createElement('div');
      head.className = 'report-lab-result-head';
      const title = document.createElement('strong');
      title.textContent = '生成的報告：';
      const badge = badgeFor(result.source);
      head.append(title);
      if (badge) head.append(badge);
      resultWrap.append(head);

      const paper = document.createElement('article');
      paper.className = 'report-lab-paper';
      const paras = String(result.report || '').split(/\n+/);
      for (let i = 0; i < paras.length; i += 1) {
        const text = paras[i].trim();
        if (!text) continue;
        const p = document.createElement('p');
        // 第一行視為報告標題。
        if (i === 0 || paras.slice(0, i).every((x) => !x.trim())) {
          p.className = 'report-lab-paper-title';
          p.textContent = text;
        } else {
          p.className = 'report-lab-paper-para';
          p.textContent = text;
        }
        paper.append(p);
      }
      resultWrap.append(paper);

      if (result.note) {
        const note = document.createElement('p');
        note.className = 'doc-note';
        note.textContent = result.note;
        resultWrap.append(note);
      }
      const tip = document.createElement('p');
      tip.className = 'task-hint';
      tip.textContent = '試著挑其中一條主張，到證據板核對：來源存在嗎？來源真的這麼說嗎？';
      resultWrap.append(tip);
    }

    if (lastResult) {
      input.value = lastResult.topic || '';
      updateCount();
      renderReport(lastResult);
    }

    // ---- 3. 底部按鈕 ----
    const foot = document.createElement('footer');
    foot.className = 'interview-foot';
    const toBoard = document.createElement('button');
    toBoard.type = 'button';
    toBoard.className = 'btn';
    toBoard.textContent = '📋 回到證據板核對';
    toBoard.addEventListener('click', () => { close(); ctx.gotoBoard(); });
    const leave = document.createElement('button');
    leave.type = 'button';
    leave.className = 'btn ghost';
    leave.textContent = '關閉 Lab';
    leave.addEventListener('click', () => { close(); ctx.rerender(); });
    foot.append(toBoard, leave);
    wrap.append(foot);

    body.append(wrap);
    updateCount();

    /** 生成中鎖定輸入直到回覆完成。 */
    function setBusy(on) {
      busy = on;
      input.disabled = on;
      sendBtn.disabled = on;
      for (const btn of sampleBtns) btn.disabled = on;
    }

    /** 生成一份報告：請求後端（失敗用本地模板）→ 渲染並快取。 */
    async function generate(rawTopic) {
      if (busy) return;
      const topic = String(rawTopic || '').trim().slice(0, MAX_TOPIC);
      if (!topic) { input.focus(); return; }

      const claimIds = (Array.isArray(ctx.state.boardClaims) ? ctx.state.boardClaims : [])
        .filter((id) => ctx.caseData.claims.some((c) => c.id === id))
        .slice(0, 4);
      const docIds = (Array.isArray(ctx.state.boardDocs) ? ctx.state.boardDocs : [])
        .filter((id) => ctx.caseData.documents.some((d) => d.id === id))
        .slice(0, 4);

      setBusy(true);
      resultWrap.textContent = '';
      const pending = document.createElement('p');
      pending.className = 'iv-pending-text report-lab-pending';
      pending.textContent = '報告生成中…';
      resultWrap.append(pending);

      let result = null;
      try {
        const response = await fetch('/api/report-generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ caseId: ctx.caseData.id, topic, claims: claimIds, docs: docIds }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) {
          const data = await response.json();
          if (data && typeof data.report === 'string' && data.report.trim()) {
            result = {
              topic,
              report: data.report.trim().slice(0, 4000),
              source: data.source === 'model' ? 'model' : 'fallback',
              note: typeof data.note === 'string' ? data.note.trim() : '',
            };
          }
        }
      } catch {
        // 後端未啟動（如線上靜態版）、fetch 例外或逾時：改用本地模板。
      }
      if (!result) {
        const claims = claimIds.map((id) => {
          const c = ctx.caseData.claims.find((x) => x.id === id);
          return { id, text: c.text };
        });
        const docs = docIds.map((id) => {
          const d = ctx.caseData.documents.find((x) => x.id === id);
          return { id, title: d.title };
        });
        result = {
          topic,
          report: buildTemplateReport(topic, claims, docs),
          source: 'fallback',
          note: FALLBACK_NOTE,
        };
      }

      lastResult = result;
      renderReport(result);
      setBusy(false);
      if (body.isConnected) input.focus();
    }
  }, ctx);
}
