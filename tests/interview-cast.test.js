// tests/interview-cast.test.js — 訪談卡司（多案件）測試
// 涵蓋：interviewCastFor 對 case001 用已核准常客角色、對 case006 用案件自己的 NPC；
//       卡司人設與可引用事實只含當前案件內容；案件 NPC 腳本備援不捏造事實；
//       allFallbackRepliesFor 與 pickFallbackReplyFor 依案件切換來源。
// 執行：node --test tests/*.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import { case001 } from '../src/data/case001.js';
import { case006 } from '../src/data/cases/case006.js';
import {
  INTERVIEW_ORDER,
  INTERVIEW_CHARACTERS,
  interviewCastFor,
  npcAvatar,
  buildNpcPersona,
  buildNpcFacts,
  pickCaseNpcFallbackReply,
  pickFallbackReplyFor,
  allFallbackRepliesFor,
} from '../src/data/interview.js';

/* ---------- case001：維持已核准的四位常客角色 ---------- */

test('interviewCastFor(case001)：四位常客角色，人設與事實與 curated 內容一致', () => {
  const cast = interviewCastFor(case001);
  assert.equal(cast.length, 4);
  assert.deepEqual(cast.map((m) => m.npcId), INTERVIEW_ORDER);
  for (const member of cast) {
    const ch = INTERVIEW_CHARACTERS[member.npcId];
    assert.equal(member.name, ch.name);
    assert.equal(member.role, ch.role);
    assert.equal(member.avatar, ch.avatar);
    assert.equal(member.persona, ch.persona);
    assert.equal(member.facts, ch.knownFacts);
  }
});

/* ---------- case006：卡司來自案件自己的 NPC ---------- */

test('interviewCastFor(case006)：使用案件 NPC（陳主廚、周老師、圖書館員、鑑識教官）', () => {
  const cast = interviewCastFor(case006);
  assert.equal(cast.length, case006.npcs.length);
  assert.deepEqual(cast.map((m) => m.npcId), case006.npcs.map((n) => n.id));
  assert.deepEqual(cast.map((m) => m.name), ['陳主廚', '周老師', '圖書館員', '鑑識教官']);
  for (const member of cast) {
    const npc = case006.npcs.find((n) => n.id === member.npcId);
    assert.equal(member.role, npc.role);
    assert.ok(member.avatar && member.avatar.length > 0, `${member.npcId} 缺少頭像`);
  }
});

test('interviewCastFor(case006)：人設與可引用事實只含當前案件內容，不殘留 case001 文字', () => {
  for (const member of interviewCastFor(case006)) {
    assert.ok(member.persona.includes('被美化營養午餐報告'), `${member.npcId} 人設未含案件標題`);
    assert.ok(member.persona.includes(member.name), `${member.npcId} 人設未含角色名`);
    assert.ok(member.persona.includes('繁體中文'), `${member.npcId} 人設未要求繁體中文`);
    const joined = member.facts.join('\n');
    assert.ok(joined.includes('被美化營養午餐報告'), `${member.npcId} 事實未含案件標題`);
    // 不得殘留 case001 的成績案件文字。
    assert.ok(!joined.includes('成績提升 40%'), `${member.npcId} 事實殘留 case001 內容`);
    assert.ok(!member.persona.includes('試行班'), `${member.npcId} 人設殘留 case001 內容`);
  }
});

test('buildNpcFacts：NPC 可引用自己的台詞與會交付的文件摘要', () => {
  const npc = case006.npcs.find((n) => n.id === 'manager');
  const joined = buildNpcFacts(case006, npc).join('\n');
  // 周老師交付 d1（午餐問卷），摘要應入列。
  assert.ok(joined.includes('d1'), '周老師的事實未含其交付文件');
  // 陳主廚沒有交付文件，只有台詞與線索。
  const chefJoined = buildNpcFacts(case006, case006.npcs.find((n) => n.id === 'chef')).join('\n');
  assert.ok(!chefJoined.includes('你交付的文件'), '陳主廚的事實不應含文件交付摘要');
  assert.ok(chefJoined.includes('營養均衡'), '陳主廚的事實未含其台詞／線索');
});

test('npcAvatar：教官、圖書館員與既有角色一致，其他依身分判斷', () => {
  assert.equal(npcAvatar({ id: 'instructor' }), '🕵️');
  assert.equal(npcAvatar({ id: 'librarian' }), '🧑‍💻');
  assert.equal(npcAvatar({ id: 'chef', role: '學園中央廚房主廚' }), '👨‍🍳');
  assert.equal(npcAvatar({ id: 'chair', role: '委託人' }), '🧑‍💼');
  assert.equal(npcAvatar({ id: 'manager', role: '學園中央廚房膳食組' }), '🧑‍🍳');
  assert.equal(npcAvatar({ id: 'x', role: '路人' }), '🙂');
});

/* ---------- 案件 NPC 腳本備援：不捏造案件事實 ---------- */

test('pickCaseNpcFallbackReply：問題與台詞相關時回覆對應台詞', () => {
  const npc = case006.npcs.find((n) => n.id === 'chef');
  // c1 的問句含「系統上線後，廚房實際看到什麼變化？」
  const text = pickCaseNpcFallbackReply(case006, npc, '系統上線後，廚房實際看到什麼變化？');
  assert.ok(text.includes('含鹽量') || text.includes('南瓜'), '未命中對應台詞');
});

test('pickCaseNpcFallbackReply：問題完全不相關時婉拒引導，不捏造事實', () => {
  const npc = case006.npcs.find((n) => n.id === 'chef');
  const text = pickCaseNpcFallbackReply(case006, npc, '今天天氣如何？');
  assert.ok(typeof text === 'string' && text.length > 0 && text.length < 200, '備援回覆異常');
  assert.ok(text.includes('查閱文件') || text.includes('其他角色'), '未引導玩家查證');
});

/* ---------- 備援回覆與 allFallbackRepliesFor 依案件切換 ---------- */

test('pickFallbackReplyFor：case001 用 curated 腳本，case006 用 NPC 台詞腳本', () => {
  const c1 = pickFallbackReplyFor(case001, 'teacher', '報告說成績提高 40%，這個數字是怎麼來的？', 0);
  assert.ok(typeof c1 === 'string' && c1.length > 0, 'case001 備援異常');
  const c2 = pickFallbackReplyFor(case006, 'chef', '系統上線後，廚房實際看到什麼變化？', 0);
  assert.ok(typeof c2 === 'string' && c2.length > 0, 'case006 備援異常');
  assert.notEqual(c1, c2);
});

test('allFallbackRepliesFor：case006 回覆四位案件 NPC，來源標為 fallback，內容與案件相關', () => {
  const replies = allFallbackRepliesFor(case006, '報告裡那個 35% 是怎麼算出來的？', 0);
  assert.equal(replies.length, 4);
  assert.deepEqual(replies.map((r) => r.npcId), case006.npcs.map((n) => n.id));
  for (const r of replies) {
    assert.equal(r.source, 'fallback');
    assert.ok(typeof r.text === 'string' && r.text.length > 0, `${r.npcId} 備援文字異常`);
    assert.ok(r.text.length < 300, `${r.npcId} 備援文字過長`);
  }
});

test('allFallbackRepliesFor：case001 回覆四位常客角色（向後相容）', () => {
  const replies = allFallbackRepliesFor(case001, '報告說成績提高 40%，這個數字是怎麼來的？', 0);
  assert.deepEqual(replies.map((r) => r.npcId), INTERVIEW_ORDER);
  for (const r of replies) assert.equal(r.source, 'fallback');
});