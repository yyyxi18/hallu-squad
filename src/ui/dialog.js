// src/ui/dialog.js — NPC 對話樹 UI
// 職責：選項樹對話（玩家選提問 → NPC 回應 → 可能給文件/線索）。
// once: true 的對話只用過一次；教官另提供分級提示（經 llm.js 接口）。

import { createOverlay } from './panel.js';
import { openDoc } from './panel.js';
import { askInstructor } from '../llm.js';
import { portraitKeyFor } from './portraits.js';

const AVATARS = {
  principal: '🧑‍💼', teacher: '🧑‍🏫', student: '🧑‍🎓',
  librarian: '🧑‍💻', instructor: '🕵️', chef: '👨‍🍳',
};

/** 頭像：先按 id，再按角色身分（多案件 NPC），最後才用預設表情。 */
function avatarFor(npc) {
  if (AVATARS[npc.id]) return AVATARS[npc.id];
  const role = String(npc.role || '');
  if (role.includes('委託')) return '🧑‍💼';
  if (role.includes('主廚')) return '👨‍🍳';
  if (role.includes('膳食') || role.includes('機組') || role.includes('組員')) return '🧑‍🍳';
  return '🙂';
}

/** 對話氣泡 */
function bubble(name, text, cls) {
  const div = document.createElement('div');
  div.className = `bubble ${cls || ''}`;
  const who = document.createElement('strong');
  who.textContent = name;
  const p = document.createElement('p');
  p.textContent = text;
  div.append(who, p);
  return div;
}

/**
 * 開啟 NPC 對話。
 * @param {object} ctx { caseData, state, save(), rerender() }
 * @param {object} npc npcs 裡的一位角色
 */
export function openDialogue(ctx, npc) {
  const { state, caseData } = ctx;
  const docById = Object.fromEntries(caseData.documents.map((d) => [d.id, d]));

  createOverlay('', (body, close) => {
    // 角色頭標
    const headRow = document.createElement('div');
    headRow.className = 'npc-head';
    const ava = document.createElement('span');
    ava.className = 'npc-avatar';
    if (npc.id === 'instructor') {
      ava.classList.add('instructor-avatar');
    } else {
      const portraitKey = portraitKeyFor(caseData, npc.id);
      if (portraitKey) {
        ava.dataset.portrait = portraitKey;
        ava.style.setProperty('--portrait', `url('./art/${portraitKey}.webp')`);
      }
      ava.textContent = avatarFor(npc);
    }
    ava.setAttribute('aria-hidden', 'true');
    const nameBox = document.createElement('div');
    const nm = document.createElement('strong');
    nm.textContent = npc.name;
    const role = document.createElement('small');
    role.textContent = npc.role;
    nameBox.append(nm, role);
    headRow.append(ava, nameBox);
    body.append(headRow);

    const log = document.createElement('div');
    log.className = 'dialog-log';
    body.append(log);

    // 問句選項區
    const options = document.createElement('div');
    options.className = 'dialog-options';
    body.append(options);

    log.append(bubble(npc.name, npc.greeting, 'npc'));

    function renderOptions() {
      options.textContent = '';
      const remaining = (npc.dialogues || []).filter((d) =>
        !(d.once && state.usedDialogues.includes(d.id)));
      if (remaining.length === 0) {
        const end = document.createElement('p');
        end.className = 'doc-meta';
        end.textContent = '（目前沒有更多想問的了）';
        options.append(end);
      }
      for (const d of remaining) {
        const btn = document.createElement('button');
        btn.className = 'btn option-btn';
        btn.textContent = d.prompt;
        btn.addEventListener('click', () => choose(d));
        options.append(btn);
      }
      // 教官專屬：分級提示（走 llm.js 接口）
      if (npc.id === 'instructor') {
        const hintBtn = document.createElement('button');
        hintBtn.className = 'btn ghost option-btn';
        hintBtn.textContent = state.hintsUsed > 0 ? '💡 再給我一點提示' : '💡 給我一點提示';
        hintBtn.addEventListener('click', async () => {
          hintBtn.disabled = true;
          hintBtn.textContent = '教官思考中…';
          const text = await askInstructor(caseData, state);
          state.hintsUsed += 1;
          ctx.save();
          hintBtn.disabled = false;
          hintBtn.textContent = '💡 再給我一點提示';
          log.append(bubble(npc.name, text, 'instructor-hint'));
          log.scrollTop = log.scrollHeight;
        });
        options.append(hintBtn);
      }
    }

    function choose(d) {
      log.append(bubble('你', d.prompt, 'player'));
      log.append(bubble(npc.name, d.reply, 'npc'));
      if (d.once) {
        state.usedDialogues.push(d.id);
        if (typeof ctx.awardSkill === 'function') ctx.awardSkill('interview');
      }
      if (d.givesClue && !state.clues.includes(d.givesClue)) {
        state.clues.push(d.givesClue);
        log.append(bubble('線索', `💡 ${d.givesClue}`, 'clue'));
      }
      if (d.givesDocument && !state.collectedDocs.includes(d.givesDocument)) {
        state.collectedDocs.push(d.givesDocument);
        const doc = docById[d.givesDocument];
        if (doc) {
          const btn = document.createElement('button');
          btn.className = 'btn small primary';
          btn.textContent = `📄 取得文件《${doc.title}》`;
          btn.addEventListener('click', () => openDoc(ctx, doc));
          log.append(btn);
        }
      }
      ctx.save();
      renderOptions();
      ctx.refreshDossier();
      log.scrollTop = log.scrollHeight;
    }

    const foot = document.createElement('footer');
    foot.className = 'dialog-foot';
    const leave = document.createElement('button');
    leave.className = 'btn ghost';
    leave.textContent = '離開對話';
    leave.addEventListener('click', () => { close(); ctx.rerender(); });
    foot.append(leave);
    body.append(foot);

    renderOptions();
  }, ctx);
}
