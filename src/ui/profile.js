// src/ui/profile.js — 調查員檔案面板：階級徽章、經驗值條、案件圖鑑
// 風格沿用 src/ui/screens.js：vanilla DOM、每個渲染函式直接操作傳入容器。
// 資料來源一律由參數傳入（profile 由 growth.js 的 loadProfile／recordCaseResult 取得，
// caseEntries 由主代理從 case-registry.js 的 CASE_REGISTRY 傳入）；本模組不去抓資料。

import { RANKS, rankFor, SKILLS, skillLevelFor, SKILL_LEVEL_THRESHOLDS, SKILL_MAX_LEVEL } from '../engine/growth.js';
import { DECISIONS } from '../engine/state.js';

/** 各階級的展示圖示 */
const RANK_ICONS = { intern: '🔰', senior: '🎖️', chief: '🏆' };

/** 案件 id 轉顯示編號：case001 → 001 */
function caseNumber(caseId) {
  return String(caseId || '').replace(/^case/, '');
}

/** 結案決策 id 轉中文標籤；未知決策回傳原字串 */
function decisionLabel(id) {
  const hit = DECISIONS.find((d) => d.id === id);
  return hit ? hit.label : (id || '未記錄');
}

/** ISO 日期字串取日期部分；格式不符回傳原字串（空白則回 '—'） */
function formatDate(value) {
  if (!value) return '—';
  const text = String(value);
  const m = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : text;
}

/** 經驗條狀態：{ percent, current, next, remain }；已達最高階時 next 為 null */
function xpProgress(xp) {
  const safe = Number.isFinite(Number(xp)) && Number(xp) > 0 ? Number(xp) : 0;
  const current = rankFor(safe);
  const currentIndex = RANKS.indexOf(current);
  const next = currentIndex >= 0 && currentIndex < RANKS.length - 1 ? RANKS[currentIndex + 1] : null;
  if (!next) return { percent: 100, current, next: null, remain: 0 };
  const span = next.minXp - current.minXp;
  const percent = span > 0 ? Math.round(((safe - current.minXp) / span) * 100) : 100;
  return {
    percent: Math.min(100, Math.max(0, percent)),
    current,
    next,
    remain: Math.max(0, next.minXp - safe),
  };
}

/**
 * 渲染調查員檔案面板到 container（先清空既有內容）。
 * @param {HTMLElement} container 容器元素
 * @param {{xp:number, rank:string, cases:Object}|null|undefined} profile 調查員檔案
 * @param {Array<{id:string,title:string,description?:string,version?:number}>} caseEntries 案件註冊表條目
 * @returns {HTMLElement} container（便於鏈式呼叫）
 */
export function renderProfile(container, profile, caseEntries) {
  if (!container) return container;
  container.replaceChildren();
  container.classList.add('profile-panel');

  const safeProfile = profile && typeof profile === 'object' ? profile : { xp: 0, rank: 'intern', cases: {} };
  const cases = safeProfile.cases && typeof safeProfile.cases === 'object' ? safeProfile.cases : {};
  const entries = Array.isArray(caseEntries) ? caseEntries : [];

  // ---- 標題與階級徽章 ----
  const head = document.createElement('header');
  head.className = 'profile-head';
  const title = document.createElement('h2');
  title.className = 'profile-title';
  title.textContent = '🗂️ 調查員檔案';
  head.append(title);

  const current = rankFor(safeProfile.xp);
  const badge = document.createElement('div');
  badge.className = `profile-rank-badge rank-${current.id}`;
  const badgeIcon = document.createElement('span');
  badgeIcon.className = 'profile-rank-icon';
  badgeIcon.setAttribute('aria-hidden', 'true');
  badgeIcon.textContent = RANK_ICONS[current.id] || '🔰';
  const badgeText = document.createElement('div');
  const badgeName = document.createElement('strong');
  badgeName.textContent = current.name;
  const badgeXp = document.createElement('small');
  badgeXp.textContent = `經驗值 ${safeProfile.xp}`;
  badgeText.append(badgeName, badgeXp);
  badge.append(badgeIcon, badgeText);
  head.append(badge);
  container.append(head);

  // ---- 經驗條：距離下一階級還多少 ----
  const progress = xpProgress(safeProfile.xp);
  const bar = document.createElement('div');
  bar.className = 'profile-xp';
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', progress.next
    ? `距離 ${progress.next.name} 還差 ${progress.remain} 點經驗值`
    : '已達最高階級');
  const barLabel = document.createElement('p');
  barLabel.className = 'profile-xp-label';
  barLabel.textContent = progress.next
    ? `距離「${progress.next.name}」還差 ${progress.remain} 點經驗值`
    : '已達最高階級：首席調查員';
  const track = document.createElement('div');
  track.className = 'profile-xp-track';
  const fill = document.createElement('div');
  fill.className = 'profile-xp-fill';
  fill.style.width = `${progress.percent}%`;
  track.append(fill);
  bar.append(barLabel, track);
  container.append(bar);

  // ---- §9.5 鑑識技能樹：三條技能線與各自能力解鎖狀態 ----
  const skillSection = document.createElement('section');
  skillSection.className = 'profile-skills';
  const skillTitle = document.createElement('h3');
  skillTitle.textContent = '鑑識技能樹';
  skillSection.append(skillTitle);
  const skillGrid = document.createElement('div');
  skillGrid.className = 'skill-grid';
  const skillXpMap = safeProfile.skills && typeof safeProfile.skills === 'object' ? safeProfile.skills : {};
  for (const skill of SKILLS) {
    skillGrid.append(buildSkillCard(skill, Number(skillXpMap[skill.id]) || 0));
  }
  skillSection.append(skillGrid);
  container.append(skillSection);

  // ---- 案件圖鑑 ----
  const listSection = document.createElement('section');
  listSection.className = 'profile-cases';
  const listTitle = document.createElement('h3');
  listTitle.textContent = '案件圖鑑';
  listSection.append(listTitle);

  const list = document.createElement('ul');
  list.className = 'profile-case-list';

  const shownIds = new Set();
  for (const entry of entries) {
    if (!entry || !entry.id) continue;
    shownIds.add(entry.id);
    list.append(buildCaseItem(entry.id, entry.title, cases[entry.id]));
  }
  // 已結案但不在註冊表條目內的案件（例如未來移除的案件）也列入圖鑑。
  for (const caseId of Object.keys(cases)) {
    if (shownIds.has(caseId)) continue;
    list.append(buildCaseItem(caseId, caseId, cases[caseId]));
  }

  if (!list.childElementCount) {
    const empty = document.createElement('li');
    empty.className = 'profile-case-empty';
    empty.textContent = '目前沒有案件資料。';
    list.append(empty);
  }
  listSection.append(list);
  container.append(listSection);
  return container;
}

/** 單一案件圖鑑項目：已結案顯示準確率／決策／日期，未結案顯示「未結案」 */
function buildCaseItem(caseId, titleText, record) {
  const li = document.createElement('li');
  li.className = `profile-case-item${record ? ' done' : ''}`;

  const name = document.createElement('strong');
  name.className = 'profile-case-name';
  name.textContent = `案件 ${caseNumber(caseId)}｜${titleText || caseId}`;

  const status = document.createElement('span');
  status.className = `profile-case-status${record ? ' done' : ''}`;
  if (record) {
    const accuracyPct = Math.round((Number(record.accuracy) || 0) * 100);
    status.textContent = `✅ 已結案｜準確率 ${accuracyPct}%｜決策：${decisionLabel(record.decision)}｜${formatDate(record.completedAt)}`;
  } else {
    status.textContent = '⬜ 未結案';
  }

  li.append(name, status);
  return li;
}

/**
 * 單一技能卡片：等級、經驗進度條與能力解鎖狀態（§9.5）。
 * @param {{id:string,name:string,ability:string,abilityDesc:string}} skill
 * @param {number} xp 該技能累計經驗
 */
function buildSkillCard(skill, xp) {
  const safeXp = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const level = skillLevelFor(safeXp);
  const card = document.createElement('div');
  card.className = `skill-card level-${level}`;

  const head = document.createElement('div');
  head.className = 'skill-head';
  const name = document.createElement('strong');
  name.className = 'skill-name';
  name.textContent = skill.name;
  const lvl = document.createElement('span');
  lvl.className = 'skill-level';
  lvl.textContent = level >= SKILL_MAX_LEVEL ? 'Lv.MAX 精通' : `Lv.${level}`;
  head.append(name, lvl);
  card.append(head);

  // 等級進度（往下一級門檻）。
  const curThreshold = SKILL_LEVEL_THRESHOLDS[level];
  const nextThreshold = level < SKILL_MAX_LEVEL ? SKILL_LEVEL_THRESHOLDS[level + 1] : null;
  let percent = 100;
  let remainText = '已達精通';
  if (nextThreshold !== null) {
    const span = nextThreshold - curThreshold;
    percent = span > 0 ? Math.round(((safeXp - curThreshold) / span) * 100) : 100;
    percent = Math.min(100, Math.max(0, percent));
    remainText = `還差 ${Math.max(0, nextThreshold - safeXp)} 點經驗`;
  }
  const track = document.createElement('div');
  track.className = 'skill-track';
  const fill = document.createElement('div');
  fill.className = 'skill-fill';
  fill.style.width = `${percent}%`;
  track.append(fill);
  const xpLabel = document.createElement('small');
  xpLabel.className = 'skill-xp';
  xpLabel.textContent = `技能經驗 ${safeXp}｜${remainText}`;
  card.append(track, xpLabel);

  // 能力（Lv2 解鎖；僅為查證提示，不影響計分）。
  const ability = document.createElement('p');
  ability.className = `skill-ability${level >= 2 ? ' unlocked' : ''}`;
  ability.textContent = level >= 2
    ? `✨ 已解鎖「${skill.ability}」：${skill.abilityDesc}`
    : `🔒 Lv2 解鎖「${skill.ability}」：${skill.abilityDesc}`;
  card.append(ability);

  return card;
}