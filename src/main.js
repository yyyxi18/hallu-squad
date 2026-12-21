// src/main.js — 進入點：案件載入、狀態機路由、頂端導覽列、重新開始
// 狀態機：title（含選案）→ briefing → investigate（hub/school/archive＋證據板＋報告）
//        → followup（教官追問）→ decision（結案決策）→ results（計分）→ ending（結局）
// R3 多案件：案件由註冊表（case-registry）載入，存檔依案件與版本區分；
//        標題畫面可選案，載入失敗回標題並提示。

import {
  createInitialState, loadState, saveState, clearSave, hasSave, setActiveSaveKey, SCENES,
} from './engine/state.js';
import { listCases, latestCaseEntry, browserImportSpecifier } from './engine/case-registry.js';
import { computeScore } from './engine/scoring.js';
import { loadProfile, saveProfile, recordCaseResult, rankFor, addSkillXp, SKILL_XP_PER_ACTION } from './engine/growth.js';
import { renderScene } from './ui/scenes.js';
import { renderProfile } from './ui/profile.js';
import { renderDossier } from './ui/dossier.js';
import { renderBoard } from './ui/board.js';
import { openReport } from './ui/panel.js';
import { openDialogue } from './ui/dialog.js';
import { openInterview } from './ui/interview.js';
import { openReportLab } from './ui/report-gen.js';
import { openToolsOverlay } from './ui/tools.js';
import { openSideQuestsPanel } from './ui/sidequests.js';
import { openStageFlavor } from './ui/stage-flavors.js';
import {
  renderTitle, renderBriefing, renderFollowUp,
  renderDecision, renderResults, renderEnding,
} from './ui/screens.js';

const app = document.getElementById('app');

/** 當前案件：註冊表條目與案件資料；任一為 null 表示尚未成功載入案件 */
let caseEntry = null;
let caseData = null;
/** 案件載入失敗的提示文字（標題畫面顯示） */
let caseLoadError = '';
/** 本案件是否已記錄結案成長（防止 results 重繪時重複記帳） */
let completionRecorded = false;
let state = createInitialState();

/** 用註冊表的瀏覽器 specifier dynamic import 案件模組 */
async function importCaseModule(entry) {
  const mod = await import(browserImportSpecifier(entry));
  const data = mod[entry.exportName] || mod.default;
  if (!data || typeof data !== 'object') {
    throw new Error('案件模組缺少具名匯出：' + entry.exportName);
  }
  return data;
}

/**
 * 載入指定案件：成功時設定 caseEntry／caseData、切換存檔鍵並讀取該案存檔。
 * case001 保留備用關卡（case001.mock.js）作為第二層備援；其他案件載入失敗回 false。
 * @param {string} caseId 註冊表案件 id
 * @returns {Promise<boolean>} 是否成功載入
 */
async function initCase(caseId) {
  const entry = latestCaseEntry(caseId) || latestCaseEntry('case001');
  if (!entry) {
    caseLoadError = '案件註冊表是空的，無法開始調查。';
    return false;
  }
  try {
    caseData = await importCaseModule(entry);
    caseEntry = entry;
    caseLoadError = '';
  } catch {
    if (entry.id === 'case001') {
      try {
        const mod = await import('./data/case001.mock.js');
        caseData = mod.case001 || mod.default;
        caseEntry = entry;
        caseLoadError = '正式案件檔載入失敗，暫用備用關卡。';
      } catch {
        caseData = null;
        caseEntry = null;
        caseLoadError = `案件「${entry.title}」載入失敗，請重新整理或改選其他案件。`;
        return false;
      }
    } else {
      caseData = null;
      caseEntry = null;
      caseLoadError = `案件「${entry.title}」載入失敗，請回標題重新選案。`;
      return false;
    }
  }
  // 存檔依案件與版本區分；進入案件時執行舊鍵遷移（case001 舊玩家進度不遺失）。
  setActiveSaveKey(entry.id, entry.version);
  state = loadState() || createInitialState();
  // ctx.state 是建立 ctx 時以值擷取的；initCase 換了狀態物件後必須同步，
  // 否則 UI 模組（證據板、檔案面板等）會讀到舊的初始狀態（既有 bug：
  // 有存檔時「繼續調查」的板面與決策按鈕全是空的）。
  ctx.state = state;
  completionRecorded = false; // 新案件重新允許記帳（growth.js 另有重複結案守衛）
  return true;
}

/** 標題畫面選案：切換當前案件並重繪（各案存檔獨立、互不覆蓋） */
async function selectCase(caseId) {
  if (caseData && caseData.id === caseId) { render(); return; }
  await initCase(caseId);
  ctx.state = state; // initCase 可能換了新存檔的狀態，同步給 UI 模組
  dossierTab = 'investigation';
  render();
}

/** 遊戲上下文：傳給各 UI 模組 */
const ctx = {
  get caseData() { return caseData; },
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
  openProfile: () => openProfilePanel(),
  openTools: () => openToolsOverlay(ctx),
  openSideQuests: () => openSideQuestsPanel(ctx),
  /** 讀取跨案件調查員檔案（含技能）；供 UI 判斷解鎖與能力。 */
  getProfile: () => loadProfile(localStorage),
  /**
   * 記錄一次技能經驗（§9.5）。回傳 {profile, gained, levelUp}。
   * 唯一寫入 profile 技能的入口，避免各 UI 模組自行存取 localStorage。
   */
  awardSkill: (skillId, amount = SKILL_XP_PER_ACTION) => {
    const result = addSkillXp(loadProfile(localStorage), skillId, amount);
    saveProfile(localStorage, result.profile);
    return result;
  },
  /** 內容比對儀使用回呼：新「主張×文件」配對記數據分析經驗（防重複）。 */
  onCompare: (claimId, docId) => {
    if (!claimId || !docId || !state.comparedPairs) return;
    const pairId = `${claimId}::${docId}`;
    if (state.comparedPairs.includes(pairId)) return;
    state.comparedPairs.push(pairId);
    ctx.save();
    ctx.awardSkill('data', SKILL_XP_PER_ACTION);
  },
  /** 結算畫面的成長提示（main.js 記錄後填入；null 表示不顯示） */
  growthNotification: null,
  shelfFlavor: () => shelfFlavor(),
  stageFlavor: (id) => openStageFlavor(id),
  continueGame: () => render(),
  selectCase,
  backToTitle: () => {
    // 回標題選案（不清除存檔；各案進度保留，可繼續）。
    state.phase = 'title';
    ctx.save();
    render();
  },
  newGame: () => {
    clearSave();
    dossierTab = 'investigation';
    completionRecorded = false;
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

/** 調查員檔案面板：階級、經驗值與案件圖鑑（跨案件共用一份 profile）。 */
function openProfilePanel() {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const section = document.createElement('section');
  section.className = 'panel profile-panel';
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-label', '調查員檔案');
  const head = document.createElement('header');
  head.className = 'panel-head';
  const h2 = document.createElement('h2');
  h2.textContent = '🪪 調查員檔案';
  const close = () => overlay.remove();
  const btn = document.createElement('button');
  btn.className = 'btn ghost panel-close';
  btn.textContent = '✕ 關閉';
  btn.addEventListener('click', close);
  head.append(h2, btn);
  const body = document.createElement('div');
  body.className = 'panel-body';
  renderProfile(body, loadProfile(localStorage), listCases());
  section.append(head, body);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.addEventListener('keydown', function onKey(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
  });
  overlay.append(section);
  app.append(overlay);
}

/**
 * 進入結算時記錄一次成長（經驗值、階級、案件圖鑑）。
 * 重複進入 results（重繪、重新整理、回標題再回來）時，由 completionRecorded
 * 與 growth.js 的重複結案守衛雙重擋下，不會重複給經驗。
 */
function maybeRecordCompletion() {
  if (completionRecorded || !caseData || state.phase !== 'results') return;
  completionRecorded = true;
  const result = computeScore(caseData, state);
  const { profile, xpGained, rankUp } = recordCaseResult(loadProfile(localStorage), {
    caseId: caseData.id,
    accuracy: result.accuracy,
    decision: state.decision,
  });
  saveProfile(localStorage, profile);
  ctx.growthNotification = (xpGained > 0 || rankUp)
    ? { xpGained, rankUp, rankName: rankFor(profile.xp).name }
    : null;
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

  const pickCase = document.createElement('button');
  pickCase.type = 'button';
  pickCase.className = 'btn small ghost restart-btn';
  pickCase.textContent = '選擇案件';
  pickCase.addEventListener('click', () => ctx.backToTitle());

  const restart = document.createElement('button');
  restart.type = 'button';
  restart.className = 'btn small ghost restart-btn';
  restart.textContent = '重新開始';
  restart.addEventListener('click', () => {
    if (confirm('確定要重新開始？目前的調查進度會清除。')) ctx.newGame();
  });
  // 按鈕包在一格，避免 grid 子元素掉到第二行（頂列跑版根因）。
  const profileBtn = document.createElement('button');
  profileBtn.type = 'button';
  profileBtn.className = 'btn small ghost restart-btn';
  profileBtn.textContent = '調查員檔案';
  profileBtn.addEventListener('click', () => ctx.openProfile());
  const actions = document.createElement('div');
  actions.className = 'masthead-actions';
  actions.append(profileBtn, pickCase, restart);
  header.append(title, caseId, actions);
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
  // 案件可自帶場景清單（caseData.scenes）；未定義時用全域 SCENES。
  const scenes = ctx.caseData?.scenes || SCENES;
  for (const [id, label] of Object.entries(scenes)) {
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
    app.append(renderTitle(ctx, hasSave() && state.started, {
      cases: listCases(),
      selectedId: caseData ? caseData.id : '',
      error: caseLoadError,
      onSelect: (id) => { selectCase(id); },
    }));
    return;
  }
  if (!caseData) return; // 案件尚未載入：停在標題畫面（caseLoadError 已於標題提示）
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
    maybeRecordCompletion();
    app.append(renderResults(ctx));
    return;
  }
  if (state.phase === 'ending') {
    app.append(renderEnding(ctx));
    return;
  }

  app.append(renderWorkspace());
}

await initCase('case001');
render();
