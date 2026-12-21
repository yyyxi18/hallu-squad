// src/ui/tools.js — Phase A3 鑑識工具 UI：來源追蹤器與內容比對儀（最小可行版）
//
// 兩個分頁：
//   「來源追蹤器」：選一條主張 → traceSource() 的 findings 按類型分群顯示。
//   「內容比對儀」：選主張＋選文件 → 左右並排，共享受詞高亮，顯示重疊比例。
//
// 原則（《遊戲內容場景配置.md》§5）：工具只給查證提示，不顯示「正確／錯誤」判定，
// 不讀寫遊戲狀態、不影響計分。所有文字以 textContent／DOM API 插入，不組 HTML 字串。
// 樣式見 src/ui/tools.css（class 前綴 ft-，由主代理在 index.html 加 <link>）。

import {
  traceSource,
  compareContent,
  FORENSIC_FINDING_TYPES,
  FORENSIC_TYPE_ORDER,
} from '../engine/forensics.js';
import { createOverlay } from './panel.js';
import { skillLevelFor, hasCompletedAnyCase } from '../engine/growth.js';

const TAB_TRACKER = 'tracker';
const TAB_COMPARE = 'compare';

/** 選項文字：主張 id＋摘要。 */
function claimLabel(claim) {
  const text = String(claim.text || '').replace(/^報告主張：/, '');
  const short = text.length > 24 ? `${text.slice(0, 24)}…` : text;
  return `${claim.id}｜${short}`;
}

/** 選項文字：文件 id＋標題。 */
function docLabel(doc) {
  return `${doc.id}｜${doc.title || '（無標題）'}`;
}

/**
 * 依文字本身切詞並標記「屬於共享受詞」的位置，組出帶 <mark> 的片段。
 * 只標記「這端自己切出的詞」落在共享受詞集合裡的位置，避免誤標其他出現處。
 * @param {string} text
 * @param {Set<string>} sharedSet compareContent 的 shared
 * @returns {DocumentFragment}
 */
function renderHighlighted(text, sharedSet) {
  const frag = document.createDocumentFragment();
  if (typeof text !== 'string' || !text) return frag;
  if (!sharedSet || sharedSet.size === 0) {
    frag.append(document.createTextNode(text));
    return frag;
  }

  // 與 forensics.js 的 tokenize 同規則，但保留位置。
  const marks = [];
  const cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
  let m;
  while ((m = cjk.exec(text)) !== null) {
    const start = m.index;
    const run = m[0];
    if (run.length === 1) {
      if (sharedSet.has(run)) marks.push([start, start + 1]);
    } else {
      for (let i = 0; i + 1 < run.length; i += 1) {
        if (sharedSet.has(run.slice(i, i + 2))) marks.push([start + i, start + i + 2]);
      }
    }
  }
  const latin = /[A-Za-z0-9]{2,}/g;
  while ((m = latin.exec(text)) !== null) {
    if (sharedSet.has(m[0].toLowerCase())) marks.push([m.index, m.index + m[0].length]);
  }

  // 重疊區段合併後逐段輸出。
  marks.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [s, e] of marks) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }

  let pos = 0;
  for (const [s, e] of merged) {
    if (s > pos) frag.append(document.createTextNode(text.slice(pos, s)));
    const mark = document.createElement('mark');
    mark.className = 'ft-shared';
    mark.textContent = text.slice(s, e);
    frag.append(mark);
    pos = e;
  }
  if (pos < text.length) frag.append(document.createTextNode(text.slice(pos)));
  return frag;
}

/**
 * 渲染鑑識工具面板（來源追蹤器＋內容比對儀）。
 *
 * @param {HTMLElement} container 掛入的容器（函式會先清空它）
 * @param {object} caseData 案件資料（需含 claims、documents；缺漏時顯示提示不報錯）
 * @param {object} [opts] 彈性選項，主代理整合時可傳回呼：
 *   - onClaimSelect(claimId)：選取主張時呼叫
 *   - onDocSelect(docId)：比對儀選取文件時呼叫
 *   - onClose()：保留給主代理（本模組不主動觸發）
 */
export function renderTools(container, caseData, opts = {}) {
  if (!container || typeof container.append !== 'function') return;
  container.textContent = '';

  const claims = Array.isArray(caseData && caseData.claims)
    ? caseData.claims.filter((c) => c && typeof c.id === 'string')
    : [];
  const documents = Array.isArray(caseData && caseData.documents)
    ? caseData.documents.filter((d) => d && typeof d.id === 'string')
    : [];

  // §9.2 工具解鎖＋§9.5 技能等級：由調查員檔案讀取（此處不寫狀態）。
  // 未提供 getProfile 時（例如單元測試）比對儀維持可用，向後相容。
  const profile = typeof opts.getProfile === 'function' ? opts.getProfile() : null;
  const compareUnlocked = !opts.getProfile || hasCompletedAnyCase(profile);
  const skillXpOf = (id) => {
    const n = profile && profile.skills ? Number(profile.skills[id]) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const sourceLevel = skillLevelFor(skillXpOf('source'));
  const dataLevel = skillLevelFor(skillXpOf('data'));

  let activeTab = TAB_TRACKER;
  let selectedClaimId = claims.length ? claims[0].id : null;
  let selectedDocId = null;

  const root = document.createElement('div');
  root.className = 'ft-root';

  // ---- 免責聲明：提示型工具，不判定對錯 ----
  const disclaimer = document.createElement('p');
  disclaimer.className = 'ft-disclaimer';
  disclaimer.textContent =
    '🔎 本工具只提供查證提示，不判定對錯、不影響計分；最終標記仍由你在證據板決定。';
  root.append(disclaimer);

  // ---- 分頁列 ----
  const tabs = document.createElement('div');
  tabs.className = 'ft-tabs';
  tabs.setAttribute('role', 'tablist');
  const panel = document.createElement('div');
  panel.className = 'ft-panel';

  const tabDefs = [
    { key: TAB_TRACKER, label: '🔎 來源追蹤器' },
    { key: TAB_COMPARE, label: compareUnlocked ? '🧬 內容比對儀' : '🔒 內容比對儀' },
  ];
  const tabButtons = new Map();
  for (const def of tabDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ft-tab';
    btn.setAttribute('role', 'tab');
    btn.textContent = def.label;
    btn.addEventListener('click', () => {
      if (activeTab === def.key) return;
      activeTab = def.key;
      render();
    });
    tabs.append(btn);
    tabButtons.set(def.key, btn);
  }
  root.append(tabs, panel);

  function render() {
    for (const [key, btn] of tabButtons) {
      const on = key === activeTab;
      btn.classList.toggle('ft-tab-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }
    panel.textContent = '';
    if (!claims.length) {
      const empty = document.createElement('p');
      empty.className = 'ft-empty';
      empty.textContent = '這個案件沒有主張資料，無法使用鑑識工具。';
      panel.append(empty);
      return;
    }
    if (activeTab === TAB_TRACKER) renderTracker();
    else renderCompare();
  }

  /** 主張下拉選單（共用）。 */
  function claimSelect(onChange) {
    const select = document.createElement('select');
    select.className = 'ft-select';
    for (const c of claims) {
      const option = document.createElement('option');
      option.value = c.id;
      option.textContent = claimLabel(c);
      if (c.id === selectedClaimId) option.selected = true;
      select.append(option);
    }
    select.addEventListener('change', () => {
      selectedClaimId = select.value;
      if (typeof opts.onClaimSelect === 'function') opts.onClaimSelect(selectedClaimId);
      onChange();
    });
    return select;
  }

  function selectedClaim() {
    return claims.find((c) => c.id === selectedClaimId) || null;
  }

  // ---- 分頁一：來源追蹤器 ----
  function renderTracker() {
    const wrap = document.createElement('div');
    wrap.className = 'ft-tracker';

    const bar = document.createElement('div');
    bar.className = 'ft-bar';
    const label = document.createElement('label');
    label.className = 'ft-bar-label';
    label.textContent = '選一條主張：';
    bar.append(label, claimSelect(renderTrackerBody));
    wrap.append(bar);

    const body = document.createElement('div');
    body.className = 'ft-tracker-body';
    wrap.append(body);
    panel.append(wrap);

    function renderTrackerBody() {
      body.textContent = '';
      const claim = selectedClaim();
      if (!claim) {
        const empty = document.createElement('p');
        empty.className = 'ft-empty';
        empty.textContent = '請先選一條主張。';
        body.append(empty);
        return;
      }

      // 主張原文（讓玩家對照提示看）。
      const claimText = document.createElement('p');
      claimText.className = 'ft-claim-text';
      claimText.textContent = String(claim.text || '');
      body.append(claimText);

      // §9.5 交叉查證能力（來源追蹤 Lv2）：顯示主張證據文件的同源文件數。
      if (sourceLevel >= 2) {
        const evIds = Array.isArray(claim.relatedEvidence) ? claim.relatedEvidence : [];
        const evDocs = documents.filter((d) => evIds.includes(d.id));
        const sources = new Set(evDocs.map((d) => d.source).filter(Boolean));
        if (sources.size) {
          let sameCount = 0;
          for (const d of documents) {
            if (d.source && sources.has(d.source) && !evIds.includes(d.id)) sameCount += 1;
          }
          const ab = document.createElement('p');
          ab.className = 'ft-ability ft-ability-source';
          ab.textContent = `🔍 交叉查證：這份主張的證據文件出處為「${[...sources].join('、')}」；本案另有 ${sameCount} 份文件出自相同出處，值得交叉比對。`;
          body.append(ab);
        }
      }

      const findings = traceSource(claim, documents);
      const hintNote = document.createElement('p');
      hintNote.className = 'ft-hint-note';
      hintNote.textContent = '以下是自動比對出的查證線索（提示），不是結論。';
      body.append(hintNote);

      if (!findings.length) {
        const none = document.createElement('p');
        none.className = 'ft-empty';
        none.textContent =
          '來源追蹤器沒有發現明顯的線索。這不代表來源沒問題——查證仍以你實際檢索與比對為準。';
        body.append(none);
        return;
      }

      // 按類型分群顯示。
      for (const type of FORENSIC_TYPE_ORDER) {
        const group = findings.filter((f) => f.type === type);
        if (!group.length) continue;
        const section = document.createElement('section');
        section.className = `ft-group ft-group-${type}`;
        const head = document.createElement('h4');
        head.className = 'ft-group-head';
        head.textContent = `${FORENSIC_FINDING_TYPES[type] || type}（${group.length}）`;
        section.append(head);
        const list = document.createElement('ul');
        list.className = 'ft-finding-list';
        for (const f of group) {
          const item = document.createElement('li');
          item.className = 'ft-finding';
          const badge = document.createElement('span');
          badge.className = 'ft-badge';
          badge.textContent = '提示';
          item.append(badge);
          const msg = document.createElement('span');
          msg.className = 'ft-finding-msg';
          msg.textContent = f.message;
          item.append(msg);
          if (f.docId) {
            const ref = document.createElement('span');
            ref.className = 'ft-finding-ref';
            ref.textContent = `📄 ${f.docId}`;
            item.append(ref);
          }
          list.append(item);
        }
        section.append(list);
        body.append(section);
      }
    }
    renderTrackerBody();
  }

  // ---- 分頁二：內容比對儀 ----
  function renderCompare() {
    // §9.2：完成第一個案件前鎖定內容比對儀。
    if (!compareUnlocked) {
      const locked = document.createElement('div');
      locked.className = 'ft-locked';
      const head = document.createElement('h4');
      head.className = 'ft-locked-head';
      head.textContent = '🔒 內容比對儀尚未解鎖';
      const text = document.createElement('p');
      text.className = 'ft-locked-text';
      text.textContent = '解鎖條件：完成第一個案件並結案。解鎖後即可用比對儀檢查主張與原始文件的用詞重疊。';
      locked.append(head, text);
      panel.append(locked);
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'ft-compare';

    const bar = document.createElement('div');
    bar.className = 'ft-bar';
    const claimLabelEl = document.createElement('label');
    claimLabelEl.className = 'ft-bar-label';
    claimLabelEl.textContent = '主張：';
    const docLabelEl = document.createElement('label');
    docLabelEl.className = 'ft-bar-label';
    docLabelEl.textContent = '文件：';
    bar.append(claimLabelEl, claimSelect(renderCompareBody));
    if (documents.length) {
      const docSelect = document.createElement('select');
      docSelect.className = 'ft-select';
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '（請選擇文件）';
      docSelect.append(placeholder);
      for (const d of documents) {
        const option = document.createElement('option');
        option.value = d.id;
        option.textContent = docLabel(d);
        if (d.id === selectedDocId) option.selected = true;
        docSelect.append(option);
      }
      docSelect.addEventListener('change', () => {
        selectedDocId = docSelect.value || null;
        if (selectedDocId && typeof opts.onDocSelect === 'function') {
          opts.onDocSelect(selectedDocId);
        }
        renderCompareBody();
      });
      bar.append(docLabelEl, docSelect);
    }
    wrap.append(bar);

    const body = document.createElement('div');
    body.className = 'ft-compare-body';
    wrap.append(body);
    panel.append(wrap);

    function renderCompareBody() {
      body.textContent = '';
      if (!documents.length) {
        const empty = document.createElement('p');
        empty.className = 'ft-empty';
        empty.textContent = '這個案件沒有可調閱的文件。';
        body.append(empty);
        return;
      }
      const claim = selectedClaim();
      const doc = documents.find((d) => d.id === selectedDocId);
      if (!claim || !doc) {
        const empty = document.createElement('p');
        empty.className = 'ft-empty';
        empty.textContent = claim
          ? '請再選一份文件，兩段文字會並排顯示，共享受詞以黃色高亮。'
          : '請先選一條主張。';
        body.append(empty);
        return;
      }

      const result = compareContent(claim.text, doc.body);
      if (typeof opts.onCompare === 'function') opts.onCompare(claim.id, doc.id);
      const sharedSet = new Set(result.shared);

      const panes = document.createElement('div');
      panes.className = 'ft-panes';

      // 左：主張原文。
      const claimPane = document.createElement('article');
      claimPane.className = 'ft-pane';
      const claimHead = document.createElement('h4');
      claimHead.className = 'ft-pane-head';
      claimHead.textContent = `AI 報告主張（${claim.id}）`;
      const claimBody = document.createElement('div');
      claimBody.className = 'ft-pane-text';
      claimBody.append(renderHighlighted(String(claim.text || ''), sharedSet));
      claimPane.append(claimHead, claimBody);

      // 右：原始文件。
      const docPane = document.createElement('article');
      docPane.className = 'ft-pane';
      const docHead = document.createElement('h4');
      docHead.className = 'ft-pane-head';
      docHead.textContent = `原始文件（${docLabel(doc)}）`;
      const docMeta = document.createElement('p');
      docMeta.className = 'ft-doc-meta';
      docMeta.textContent = `出處：${doc.source || '未提供'}｜日期：${doc.date || '未提供'}`;
      const docBody = document.createElement('div');
      docBody.className = 'ft-pane-text';
      docBody.append(renderHighlighted(String(doc.body || ''), sharedSet));
      docPane.append(docHead, docMeta, docBody);

      panes.append(claimPane, docPane);
      body.append(panes);

      // 重疊摘要（只報比例與共用詞，不判定對錯）。
      const summary = document.createElement('p');
      summary.className = 'ft-summary';
      const percent = Math.round(result.ratio * 100);
      if (result.shared.length) {
        summary.textContent = `兩段文字的重疊比例：${percent}%（以主張端用詞計算）。黃色高亮為共享受詞：`;
      } else {
        summary.textContent =
          '兩段文字沒有任何共享受詞——值得追問：這份文件真的是這段主張的來源嗎？';
      }
      body.append(summary);

      if (result.shared.length) {
        const chips = document.createElement('div');
        chips.className = 'ft-chips';
        for (const word of result.shared.slice(0, 24)) {
          const chip = document.createElement('span');
          chip.className = 'ft-chip';
          chip.textContent = word;
          chips.append(chip);
        }
        if (result.shared.length > 24) {
          const more = document.createElement('span');
          more.className = 'ft-chip ft-chip-more';
          more.textContent = `…另有 ${result.shared.length - 24} 個`;
          chips.append(more);
        }
        body.append(chips);
      }

      // §9.5 邏輯推理能力（數據分析 Lv2）：列出主張用了、但文件完全沒提到的用詞。
      if (dataLevel >= 2 && Array.isArray(result.claimOnly) && result.claimOnly.length) {
        const ab = document.createElement('p');
        ab.className = 'ft-ability ft-ability-data';
        const shown = result.claimOnly.slice(0, 10).join('、');
        const extra = result.claimOnly.length > 10 ? `…等共 ${result.claimOnly.length} 個` : '';
        ab.textContent = `🧩 邏輯推理：主張用了、但這份文件完全沒提到的用詞：${shown}${extra}。值得追問：這些推論從何而來？`;
        body.append(ab);
      }
    }
    renderCompareBody();
  }

  container.append(root);
  render();
}

/**
 *  convenience：以全螢幕重疊層開啟鑑識工具（主代理可在場景熱點直接呼叫）。
 * @param {object} ctx { caseData, onClose?, ... } 與 createOverlay 的 ctx 同形
 * @returns {{overlay: HTMLElement, close: Function}}
 */
export function openToolsOverlay(ctx = {}) {
  return createOverlay('🧰 鑑識工作臺', (body) => {
    renderTools(body, ctx.caseData, {
      onClose: ctx.onClose,
      getProfile: typeof ctx.getProfile === 'function' ? ctx.getProfile : null,
      state: ctx.state || null,
      onCompare: typeof ctx.onCompare === 'function' ? ctx.onCompare : null,
    });
  }, ctx);
}