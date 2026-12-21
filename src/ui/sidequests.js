// src/ui/sidequests.js — §8 支線任務板 UI。
//
// 從調查局（hub）的「支線任務板」熱點開啟。面板內可瀏覽六條支線、進入單條
// 支線操作（三種機制：collect 找回紀錄／quiz 選擇判別／sort 排序歸檔），
// 完成後獲得對應技能經驗（§9.5）並記錄完成狀態。
//
// 所有文字以 DOM API（textContent）插入，不組 HTML 字串；完成狀態與獎勵
// 寫入僅經 engine/sidequests.js 與 ctx.awardSkill，本模組不直接存取 localStorage。

import { createOverlay } from './panel.js';
import { SIDEQUESTS } from '../data/sidequests.js';
import {
  loadSideQuestProgress, saveSideQuestProgress,
  isSideQuestCompleted, completeSideQuest, countCompletedSideQuests,
} from '../engine/sidequests.js';
import { SKILLS, skillLevelFor } from '../engine/growth.js';

/** 由技能 id 取技能名稱（找不到時退回 id）。 */
function skillName(id) {
  const s = SKILLS.find((x) => x.id === id);
  return s ? s.name : id;
}

/** 建立按鈕。 */
function makeBtn(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** Fisher–Yates 洗牌（回傳新陣列，不更動原陣列）。 */
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 支線任務板主面板。 */
export function openSideQuestsPanel(ctx) {
  createOverlay('📋 支線任務板', (body) => {
    renderList(body, ctx);
  }, ctx);
}

/** 清單view：六條支線卡片＋完成計數。 */
function renderList(body, ctx) {
  body.textContent = '';
  const progress = loadSideQuestProgress(localStorage);
  const done = countCompletedSideQuests(progress);

  const intro = document.createElement('p');
  intro.className = 'sq-intro';
  intro.textContent = `已完成 ${done} / ${SIDEQUESTS.length} 條支線。支線獎勵為對應技能的調查經驗（§9.5），完成後解鎖進階鑑識能力。`;
  body.append(intro);

  const list = document.createElement('div');
  list.className = 'sq-list';
  for (const sq of SIDEQUESTS) {
    list.append(buildSideQuestCard(sq, ctx, body, isSideQuestCompleted(progress, sq.id)));
  }
  body.append(list);
}

/** 單張支線卡片。已完成的卡片仍可用來重溫，但不再給獎勵。 */
function buildSideQuestCard(sq, ctx, body, completed) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'sq-card' + (completed ? ' done' : '');
  const head = document.createElement('span');
  head.className = 'sq-card-head';
  const title = document.createElement('span');
  title.className = 'sq-card-title';
  title.textContent = `${sq.icon} ${sq.title}`;
  head.append(title);
  if (completed) {
    const badge = document.createElement('span');
    badge.className = 'sq-card-badge';
    badge.textContent = '✅ 已完成';
    head.append(badge);
  }
  const summary = document.createElement('span');
  summary.className = 'sq-card-summary';
  summary.textContent = sq.summary;
  const goal = document.createElement('span');
  goal.className = 'sq-card-goal';
  goal.textContent = `🎯 ${sq.goal}`;
  const reward = document.createElement('span');
  reward.className = 'sq-card-reward';
  reward.textContent = `獎勵：「${skillName(sq.reward.skill)}」技能經驗 +${sq.reward.skillXp}`;
  card.append(head, summary, goal, reward);
  card.addEventListener('click', () => renderActivity(body, ctx, sq));
  return card;
}

/** 單條支線的操作view：intro＋機制區＋返回鍵。 */
function renderActivity(body, ctx, sq) {
  body.textContent = '';
  const activity = document.createElement('div');
  activity.className = 'sq-activity';
  const back = makeBtn('← 返回任務板', 'btn ghost sq-back', () => renderList(body, ctx));
  const title = document.createElement('h3');
  title.className = 'sq-title';
  title.textContent = `${sq.icon} ${sq.title}`;
  const goal = document.createElement('p');
  goal.className = 'sq-goal';
  goal.textContent = `🎯 ${sq.goal}`;
  const intro = document.createElement('p');
  intro.className = 'sq-intro';
  intro.textContent = sq[sq.type].intro;
  const area = document.createElement('div');
  area.className = 'sq-area';
  activity.append(back, title, goal, intro, area);
  body.append(activity);

  if (sq.type === 'collect') renderCollect(area, body, ctx, sq);
  else if (sq.type === 'quiz') renderQuiz(area, body, ctx, sq);
  else if (sq.type === 'sort') renderSort(area, body, ctx, sq);
}

/** 完成時顯示結算（獎勵或「已過」提示）＋返回鍵。 */
function showComplete(area, body, ctx, sq, completeText) {
  const progress = loadSideQuestProgress(localStorage);
  const already = isSideQuestCompleted(progress, sq.id);
  const box = document.createElement('div');
  box.className = 'sq-complete' + (already ? ' already' : '');
  const h4 = document.createElement('h4');
  if (already) {
    h4.textContent = '✅ 此支線已完成';
    box.append(h4);
    const p = document.createElement('p');
    p.textContent = completeText;
    const note = document.createElement('p');
    note.className = 'sq-complete-note';
    note.textContent = '獎勵已於首次完成時獲得，重溫不再重複給付。';
    box.append(p, note);
  } else {
    const result = ctx.awardSkill(sq.reward.skill, sq.reward.skillXp);
    const next = completeSideQuest(progress, sq.id);
    saveSideQuestProgress(localStorage, next);
    const name = skillName(sq.reward.skill);
    h4.textContent = '✅ 支線完成！';
    box.append(h4);
    const p = document.createElement('p');
    p.textContent = completeText;
    box.append(p);
    const reward = document.createElement('p');
    reward.className = 'sq-complete-reward';
    reward.textContent = `獲得「${name}」技能經驗 +${sq.reward.skillXp}`;
    box.append(reward);
    if (result && result.levelUp) {
      const lv = document.createElement('p');
      lv.className = 'sq-complete-levelup';
      lv.textContent = `🎉 「${name}」升級至 Lv.${skillLevelFor(result.profile.skills[sq.reward.skill])}！`;
      box.append(lv);
    }
  }
  area.append(box, makeBtn('← 返回任務板', 'btn primary sq-back', () => renderList(body, ctx)));
}

/** 機制一：collect — 點各地點卡片找回目標紀錄，全部找回即完成。 */
function renderCollect(area, body, ctx, sq) {
  let done = false;
  const collected = new Set();
  const total = sq.collect.locations.length;
  const grid = document.createElement('div');
  grid.className = 'sq-collect-grid';
  for (const loc of sq.collect.locations) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'sq-loc-card';
    const label = document.createElement('span');
    label.className = 'sq-loc-label';
    label.textContent = `📍 ${loc.scene}・${loc.label}`;
    const find = document.createElement('span');
    find.className = 'sq-loc-find';
    find.hidden = true;
    find.textContent = loc.find;
    const note = document.createElement('span');
    note.className = 'sq-loc-note';
    note.hidden = true;
    note.textContent = `💡 ${loc.note}`;
    card.append(label, find, note);
    card.addEventListener('click', () => {
      if (done || collected.has(loc.id)) return;
      collected.add(loc.id);
      find.hidden = false;
      note.hidden = false;
      card.classList.add('done');
      card.disabled = true;
      if (collected.size === total) {
        done = true;
        showComplete(area, body, ctx, sq, sq.collect.complete);
      }
    });
    grid.append(card);
  }
  area.append(grid);
}

/** 機制二：quiz — 讀線索後選擇正確答案；答錯給提示可再選。 */
function renderQuiz(area, body, ctx, sq) {
  let done = false;
  const quiz = sq.quiz;
  if (Array.isArray(quiz.clues) && quiz.clues.length) {
    const clues = document.createElement('div');
    clues.className = 'sq-clues';
    for (const c of quiz.clues) {
      const p = document.createElement('p');
      p.className = 'sq-clue';
      p.textContent = `🔎 ${c}`;
      clues.append(p);
    }
    area.append(clues);
  }
  const q = document.createElement('p');
  q.className = 'sq-question';
  q.textContent = quiz.question;
  const opts = document.createElement('div');
  opts.className = 'sq-options';
  const feedback = document.createElement('p');
  feedback.className = 'sq-feedback';
  feedback.hidden = true;
  area.append(q, opts, feedback);

  const buttons = quiz.options.map((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sq-option';
    btn.textContent = opt.text;
    btn.addEventListener('click', () => {
      if (done || btn.disabled) return;
      if (opt.correct) {
        done = true;
        for (const b of buttons) b.disabled = true;
        btn.classList.add('correct');
        feedback.hidden = false;
        feedback.classList.remove('ok', 'no');
        feedback.classList.add('ok');
        feedback.textContent = `💡 ${opt.why}`;
        showComplete(area, body, ctx, sq, quiz.complete);
      } else {
        btn.classList.add('wrong');
        btn.disabled = true;
        feedback.hidden = false;
        feedback.classList.remove('ok', 'no');
        feedback.classList.add('no');
        feedback.textContent = `💡 ${opt.why} 再試一次。`;
      }
    });
    opts.append(btn);
    return btn;
  });
}

/** 機制三：sort — 把文件依發布時間由舊到新點擊排列；排錯可重排。 */
function renderSort(area, body, ctx, sq) {
  let done = false;
  const items = sq.sort.items;
  const correctIds = items.map((it) => it.id);
  const display = shuffle(items.map((it, order) => ({ it, order })));
  const seq = [];
  const grid = document.createElement('div');
  grid.className = 'sq-sort-grid';
  const feedback = document.createElement('p');
  feedback.className = 'sq-feedback';
  feedback.hidden = true;

  const buttons = display.map(({ it, order }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sq-sort-card';
    btn.dataset.order = String(order);
    const label = document.createElement('span');
    label.className = 'sq-sort-label';
    label.textContent = it.label;
    const year = document.createElement('span');
    year.className = 'sq-sort-year';
    year.textContent = it.year;
    const badge = document.createElement('span');
    badge.className = 'sq-sort-badge';
    badge.hidden = true;
    btn.append(label, year, badge);
    btn.addEventListener('click', () => {
      if (done || btn.disabled) return;
      seq.push(it);
      btn.disabled = true;
      btn.classList.add('picked');
      badge.textContent = String(seq.length);
      badge.hidden = false;
      if (seq.length === items.length) {
        const clickedIds = seq.map((x) => x.id);
        const ok = correctIds.every((id, idx) => id === clickedIds[idx]);
        if (ok) {
          done = true;
          feedback.hidden = false;
          feedback.classList.remove('ok', 'no');
          feedback.classList.add('ok');
          feedback.textContent = '✅ 歸檔順序正確！';
          showComplete(area, body, ctx, sq, sq.sort.complete);
        } else {
          feedback.hidden = false;
          feedback.classList.remove('ok', 'no');
          feedback.classList.add('no');
          feedback.textContent = '❌ 順序不對，已清空——再排一次。';
          resetSort();
        }
      }
    });
    grid.append(btn);
    return btn;
  });

  function resetSort() {
    seq.length = 0;
    for (const btn of buttons) {
      btn.disabled = false;
      btn.classList.remove('picked');
      const badge = btn.querySelector('.sq-sort-badge');
      if (badge) { badge.hidden = true; badge.textContent = ''; }
    }
  }

  const reset = makeBtn('重新排列', 'btn ghost sq-sort-reset', () => {
    if (done) return;
    feedback.hidden = true;
    resetSort();
  });
  area.append(grid, feedback, reset);
}