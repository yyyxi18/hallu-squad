// src/main.js — 進入點：資料載入、狀態機路由、頂端導覽列、重新開始
// 狀態機：title → briefing → investigate（hub/school/archive＋證據板＋報告）
//        → followup（教官追問）→ decision（結案決策）→ results（計分）→ ending（結局）

import {
  createInitialState, loadState, saveState, clearSave, SCENES,
} from './engine/state.js';
import { renderScene } from './ui/scenes.js';
import { renderDossier } from './ui/dossier.js';
import { renderBoard } from './ui/board.js';
import { openReport } from './ui/panel.js';
import { openDialogue } from './ui/dialog.js';
import { openInterview } from './ui/interview.js';
import { openReportLab } from './ui/report-gen.js';
import {
  renderTitle, renderBriefing, renderFollowUp,
  renderDecision, renderResults, renderEnding,
} from './ui/screens.js';

/** 載入案件資料：先載入正式版 case001.js，載入失敗時改用備用關卡 */
async function loadCaseData() {
  try {
    const mod = await import('./data/case001.js');
    return mod.case001 || mod.default;
  } catch {
    const mod = await import('./data/case001.mock.js');
    return mod.case001 || mod.default;
  }
}

const app = document.getElementById('app');
const caseData = await loadCaseData();
let state = loadState() || createInitialState();
const hadSave = !!loadState();

/** 遊戲上下文：傳給各 UI 模組 */
const ctx = {
  caseData,
  state,
  save: () => saveState(state),
  rerender: () => render(),
  refreshDossier: () => {
    const previous = app.querySelector('.dossier');
    if (previous) previous.replaceWith(renderDossier(ctx, dossierTab, selectDossierTab));
  },
  openReport: () => { openReport(ctx); },
  showBriefing: () => { state.phase = 'briefing'; ctx.save(); render(); },
  gotoScene: (scene) => { state.scene = scene; state.view = 'scene'; ctx.save(); render(); },
  gotoBoard: () => { state.view = 'board'; ctx.save(); render(); },
  talkTo: (npcId) => {
    const npc = caseData.npcs.find((n) => n.id === npcId);
    if (npc) openDialogue(ctx, npc);
  },
  openInterview: () => openInterview(ctx),
  openReportLab: () => openReportLab(ctx),
  openTerminal: () => openTerminalPanel(),
  shelfFlavor: () => shelfFlavor(),
  continueGame: () => render(),
  newGame: () => {
    clearSave();
    dossierTab = 'investigation';
    state = createInitialState();
    state.phase = 'briefing';
    state.started = true;
    ctx.state = state;
    ctx.save();
    render();
  },
  acceptCase: () => {
    state.phase = 'investigate';
    state.scene = 'hub';
    state.started = true;
    ctx.save();
    render();
  },
};

function openTerminalPanel() {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <section class="panel terminal-panel" role="dialog" aria-label="搜尋終端機">
      <header class="panel-head"><h2>🖥️ 搜尋終端機｜檢索說明</h2></header>
      <div class="panel-body">
        <p class="doc-meta">中央資料庫終端機操作三步驟：</p>
        <p class="doc-para">① 搜尋：用「作者＋年份＋標題」搜尋，比模糊關鍵字更準確。</p>
        <p class="doc-para">② 看結果：查不到時，換相近關鍵字二次檢索確認。</p>
        <p class="doc-para">③ 記過程：查不到的文獻也要把檢索過程記下來——這是鑑識紀錄。</p>
        <p class="doc-note">💡 注意：查不到來源不等於證明它一定不存在，但無法引用。原始文件請由圖書館員調閱。</p>
      </div>
    </section>`;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const close = () => overlay.remove();
  const btn = document.createElement('button');
  btn.className = 'btn ghost panel-close';
  btn.textContent = '✕ 關閉';
  btn.addEventListener('click', close);
  overlay.querySelector('.panel-head').append(btn);
  document.addEventListener('keydown', function onKey(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
  });
  app.append(overlay);
}

function shelfFlavor() {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <section class="panel" role="dialog" aria-label="書架">
      <header class="panel-head"><h2>📚 書架</h2></header>
      <div class="panel-body">
        <p class="doc-para">架上大多是過期報刊與存量資料。圖書館員說：「要用這裡的資料，先問我——很多舊資料直接拿來做今天的結論會出問題。」</p>
      </div>
    </section>`;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const btn = document.createElement('button');
  btn.className = 'btn ghost panel-close';
  btn.textContent = '✕ 關閉';
  btn.addEventListener('click', () => overlay.remove());
  overlay.querySelector('.panel-head').append(btn);
  app.append(overlay);
}

let dossierTab = 'investigation';

function selectDossierTab(tab) {
  dossierTab = tab;
  ctx.refreshDossier();
  app.querySelector(`[data-tab="${tab}"]`)?.focus({ preventScroll: true });
}

function renderMasthead() {
  const header = document.createElement('header');
  header.className = 'app-header';
  const title = document.createElement('div');
  title.className = 'brand';
  title.textContent = '幻覺調查局';
  const caseId = document.createElement('span');
  caseId.className = 'masthead-case';
  caseId.textContent = `案件 ${caseData.id.replace(/^case/, '')} / ${caseData.title}`;

  const restart = document.createElement('button');
  restart.type = 'button';
  restart.className = 'btn small ghost restart-btn';
  restart.textContent = '重新開始';
  restart.addEventListener('click', () => {
    if (confirm('確定要重新開始？目前的調查進度會清除。')) ctx.newGame();
  });
  header.append(title, caseId, restart);
  return header;
}

function renderWorkspace() {
  const workspace = document.createElement('main');
  workspace.className = 'workspace';
  const stageColumn = document.createElement('div');
  stageColumn.className = state.view === 'board' ? 'scene-column board-mode' : 'scene-column';

  const nav = document.createElement('nav');
  nav.className = 'scene-nav';
  nav.setAttribute('aria-label', '場景導覽');
  for (const [id, label] of Object.entries(SCENES)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-btn';
    button.textContent = label;
    if (state.view === 'scene' && state.scene === id) button.setAttribute('aria-current', 'location');
    button.addEventListener('click', () => ctx.gotoScene(id));
    nav.append(button);
  }
  stageColumn.append(nav, state.view === 'board' ? renderBoard(ctx) : renderScene(ctx));
  workspace.append(stageColumn, renderDossier(ctx, dossierTab, selectDossierTab));
  return workspace;
}

function render() {
  app.textContent = '';

  if (state.phase === 'title') {
    app.append(renderTitle(ctx, hadSave && state.started));
    return;
  }
  app.append(renderMasthead());
  if (state.phase === 'briefing') {
    app.append(renderBriefing(ctx));
    return;
  }
  if (state.phase === 'followup') {
    app.append(renderFollowUp(ctx));
    return;
  }
  if (state.phase === 'decision') {
    app.append(renderDecision(ctx));
    return;
  }
  if (state.phase === 'results') {
    app.append(renderResults(ctx));
    return;
  }
  if (state.phase === 'ending') {
    app.append(renderEnding(ctx));
    return;
  }

  app.append(renderWorkspace());
}

render();
