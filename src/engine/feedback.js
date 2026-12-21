// src/engine/feedback.js — 個人化結案回饋（純邏輯：無 DOM、無隨機、不改狀態）
// 完全由既有計分結果（computeScore 的 result）與遊戲狀態（state）組合文字，
// 不新增端點、不呼叫模型；固定規則骨幹，同一份狀態必產生相同回饋。
// 核心學習點：「相同結論、不同證據，分數不同」。

import { DECISIONS } from './state.js';

/**
 * 產生個人化結案回饋。
 * @param {object} caseData 案件資料（case001）
 * @param {object} state 遊戲狀態
 * @param {object} result computeScore 的回傳結果
 * @returns {{summary:string, note:string,
 *            sections:Array<{title:string, items:Array<{text:string, tone:'good'|'warn'|'info'}>}>}}
 */
export function buildFeedback(caseData, state, result) {
  const sections = [];
  const docById = Object.fromEntries(caseData.documents.map((d) => [d.id, d]));
  const titleOf = (id) => (docById[id] ? docById[id].title : id);

  // ---------- 1. 結案決策 ----------
  const decisionItems = [];
  const d = result.decision;
  const idealLabel = (DECISIONS.find((x) => x.id === d.idealDecision) || {}).label || d.idealDecision;
  if (d.chosen === null) {
    decisionItems.push({ text: '你沒有送出結案決策。', tone: 'warn' });
  } else if (d.correct) {
    decisionItems.push({ text: `你的結案決策「${d.label}」與教官評估一致。`, tone: 'good' });
  } else {
    decisionItems.push({
      text: `你選擇「${d.label}」，但教官的評估是「${idealLabel}」。`,
      tone: 'warn',
    });
    const idealEnding = caseData.ending?.[d.idealDecision];
    if (idealEnding?.text) {
      decisionItems.push({ text: `教官的考量：${idealEnding.text}`, tone: 'info' });
    }
  }
  const minAcc = caseData.ending?.ideal?.minAccuracy;
  if (typeof minAcc === 'number' && result.accuracy < minAcc) {
    decisionItems.push({
      text: `要達成最佳結局，除了決策正確，主張準確率還要達 ${Math.round(minAcc * 100)}%；你這次是 ${Math.round(result.accuracy * 100)}%。`,
      tone: 'warn',
    });
  } else if (d.correct && result.best) {
    decisionItems.push({ text: '決策與準確率都達標，解鎖最佳結局。', tone: 'good' });
  }
  if (decisionItems.length) sections.push({ title: '結案決策', items: decisionItems });

  // ---------- 2. 相同結論、不同證據 ----------
  // 正確證據集合＝玩家「標對的主張」的 relatedEvidence 聯集（與計分同一規則）。
  const picked = result.pickRows.items;
  const correctPicks = picked.filter((p) => p.correct);
  const wrongPicks = picked.filter((p) => !p.correct);
  const missed = result.pickRows.correctSet.filter((id) => !picked.some((p) => p.id === id));

  const evidenceItems = [];
  if (picked.length === 0) {
    evidenceItems.push({ text: '你結案時沒有勾選任何證據文件——結論缺少可查核的支撐。', tone: 'warn' });
  } else {
    if (correctPicks.length) {
      evidenceItems.push({
        text: `勾選且確實支持結論：${correctPicks.map((p) => `${p.id}《${p.title}》`).join('、')}（每份 ${caseData.scoring.evidencePickWeight} 分）。`,
        tone: 'good',
      });
    }
    for (const p of wrongPicks) {
      evidenceItems.push({
        text: `勾選了 ${p.id}《${p.title}》，但它不在你標對主張的相關證據裡，不計分——「有找到文件」不等於「文件支持主張」。`,
        tone: 'warn',
      });
    }
    if (missed.length) {
      evidenceItems.push({
        text: `漏選了能支持結論的證據：${missed.map((id) => `${id}《${titleOf(id)}》`).join('、')}。`,
        tone: 'info',
      });
    }
  }
  evidenceItems.push({
    text: '相同結論、不同證據，分數不同：結案分數依你勾選的證據計算，而不只看結論對不對。',
    tone: 'info',
  });
  sections.push({ title: '相同結論、不同證據', items: evidenceItems });

  // ---------- 3. 主張標記表現 ----------
  const claimItems = [];
  const correctClaims = result.claimRows.filter((r) => r.correct);
  for (const r of result.claimRows) {
    if (r.correct) {
      claimItems.push({ text: `✓ ${r.id} 標為「${r.verdictLabel}」，正確。`, tone: 'good' });
    } else if (r.mark === null) {
      claimItems.push({ text: `✗ ${r.id} 未標記，正解是「${r.verdictLabel}」。`, tone: 'warn' });
    } else {
      claimItems.push({
        text: `✗ ${r.id}：你標「${r.markLabel}」，正解是「${r.verdictLabel}」。${r.explanation}`,
        tone: 'warn',
      });
    }
  }
  claimItems.unshift({
    text: `${result.claimRows.length} 條主張中標對 ${correctClaims.length} 條（準確率 ${Math.round(result.accuracy * 100)}%）。`,
    tone: correctClaims.length === result.claimRows.length ? 'good' : 'info',
  });
  sections.push({ title: '主張標記表現', items: claimItems });

  // ---------- 4. 證據連線與教官追問 ----------
  const processItems = [];
  const goodLinks = result.linkRows.filter((r) => r.points > 0);
  const partialLinks = result.linkRows.filter((r) => r.points > 0 && r.points < caseData.scoring.evidenceLinkWeight);
  if (result.linkRows.length === 0) {
    processItems.push({ text: '你沒有建立任何證據連線——「主張 ↔ 文件」的連線是查證的核心動作，下次別忘了畫。', tone: 'warn' });
  } else {
    processItems.push({
      text: `建立了 ${result.linkRows.length} 條連線，其中 ${goodLinks.length} 條得分${partialLinks.length ? `（${partialLinks.length} 條文件關聯正確、但連線態樣不是「支持」，只拿到半分）` : ''}。`,
      tone: goodLinks.length === result.linkRows.length ? 'good' : 'info',
    });
  }
  const fuAnswered = result.followUpRows.length;
  const fuCorrect = result.followUpRows.filter((r) => r.correct).length;
  if (fuAnswered > 0) {
    processItems.push({
      text: `教官追問答對 ${fuCorrect} / ${fuAnswered} 題。`,
      tone: fuCorrect === fuAnswered ? 'good' : 'info',
    });
  }
  if (processItems.length) sections.push({ title: '證據連線與追問', items: processItems });

  // ---------- 5. 下一步建議 ----------
  const tips = [];
  const missedClaims = result.claimRows.filter((r) => !r.correct);
  if (missedClaims.length) {
    tips.push(`重玩時優先補強標錯或未標的主張：${missedClaims.map((r) => r.id).join('、')}。`);
  }
  if (wrongPicks.length || missed.length) {
    tips.push('結案勾選證據前，先確認「這份文件真的支持你標對的主張」，而不只是「這份文件我看過」。');
  }
  if (partialLinks.length) {
    tips.push('文件關聯正確時，連線態樣選「支持」才能拿滿分；態樣本身也是判斷的一環。');
  }
  if (!tips.length) {
    tips.push('結論、證據與判斷互相支撐——保持這個查證習慣，換一份報告也用同一套方法。');
  }
  sections.push({ title: '下一步建議', items: tips.map((text) => ({ text, tone: 'info' })) });

  const summary = `總分 ${result.total} / ${result.max}，主張準確率 ${Math.round(result.accuracy * 100)}%，`
    + (d.chosen === null ? '尚未做出結案決策。'
      : d.correct ? `結案決策「${d.label}」與教官評估一致。`
        : `結案決策「${d.label}」與教官評估「${idealLabel}」不同。`);
  const note = '本回饋由你的標記、連線、勾選與決策即時組合而成（固定規則，不受模型影響）。';

  return { summary, note, sections };
}