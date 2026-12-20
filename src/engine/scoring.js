// src/engine/scoring.js — 固定規則計分引擎（無 randomness）
// 依 case.scoring 權重計算：claim 標記、supported 誤標扣分、教官追問、
// 證據連線與 claim.relatedEvidence 匹配、結案決策、結案選證據。
// 本檔為純邏輯，不碰 DOM，可單獨以 node 做 smoke test。

import { VERDICTS, REL_LABELS, DECISIONS } from './state.js';

/**
 * 計算總分與逐項明細。
 * @param {object} caseData 案件資料（case001）
 * @param {object} state 遊戲狀態
 * @returns {{total:number, max:number, accuracy:number, best:boolean,
 *            claimRows:Array, followUpRows:Array, linkRows:Array,
 *            decision:object, pickRows:object}}
 */
export function computeScore(caseData, state) {
  const w = caseData.scoring;
  const claimRows = [];
  const followUpRows = [];
  const linkRows = [];

  // 1. Claim 標記：標對得分；把「有足夠支持」誤標為錯誤類型的額外扣分
  for (const claim of caseData.claims) {
    const mark = state.marks[claim.id] || null;
    const correct = mark === claim.verdict;
    let points = 0;
    let note = '';
    if (mark === null) {
      note = '未標記';
    } else if (correct) {
      points += w.claimWeight;
    } else {
      note = '誤標';
      // 誤標「有足夠支持」的主張 → 扣分（避免亂標）
      if (claim.verdict === 'supported') {
        points -= w.falsePositivePenalty;
        note += `（誤報為錯誤類型，扣 ${w.falsePositivePenalty}）`;
      }
    }
    claimRows.push({
      id: claim.id,
      text: claim.text,
      mark,
      markLabel: mark ? VERDICTS[mark] : '（未標記）',
      verdict: claim.verdict,
      verdictLabel: VERDICTS[claim.verdict],
      correct,
      points,
      explanation: claim.explanation,
      note,
    });
  }

  // 2. 教官追問：每個已回答的追問依 correct 計分
  for (const claim of caseData.claims) {
    const ans = state.followUpAnswers[claim.id];
    if (!ans) continue;
    followUpRows.push({
      id: claim.id,
      question: claim.followUp ? claim.followUp.q : '',
      choice: ans.choice,
      correct: !!ans.correct,
      points: ans.correct ? w.followUpWeight : 0,
    });
  }

  // 3. 證據連線：連線兩端需為「一張 claim 卡＋一份文件卡」，
  //    文件在該 claim 的 relatedEvidence 內且連線為「支持」→ 得分；
  //    在 relatedEvidence 內但連線態樣非支持 → 半分；完全不符 → 0。
  const claimById = Object.fromEntries(caseData.claims.map((c) => [c.id, c]));
  const docById = Object.fromEntries(caseData.documents.map((d) => [d.id, d]));
  for (const link of state.links) {
    const aIsClaim = !!claimById[link.a];
    const bIsClaim = !!claimById[link.b];
    const claimId = aIsClaim ? link.a : bIsClaim ? link.b : null;
    const docId = aIsClaim ? link.b : bIsClaim ? link.a : null;
    let points = 0;
    let verdictText = '不符';
    if (claimId && docId && claimById[claimId].relatedEvidence.includes(docId)) {
      if (link.rel === 'support') {
        points = w.evidenceLinkWeight;
        verdictText = '正確支持連線';
      } else {
        points = w.evidenceLinkWeight / 2;
        verdictText = '文件關聯正確，但連線態樣非「支持」';
      }
    }
    linkRows.push({
      a: link.a, b: link.b, rel: link.rel,
      relLabel: REL_LABELS[link.rel],
      claimId, docId, points, verdictText,
    });
  }

  // 4. 結案決策：與 ideal.decision 一致得分
  const ideal = caseData.ending.ideal;
  const decisionCorrect = state.decision != null && state.decision === ideal.decision;
  const decisionPoints = decisionCorrect ? w.decisionWeight : 0;
  const decisionLabel = DECISIONS.find((d) => d.id === state.decision);

  // 5. 結案選證據：正確集合＝玩家「標對的 claim」的 relatedEvidence 聯集；
  //    每選對一份得 evidencePickWeight，選到不Support結論的檔案不加分。
  const correctSet = new Set();
  for (const claim of caseData.claims) {
    if (state.marks[claim.id] === claim.verdict) {
      for (const d of claim.relatedEvidence) correctSet.add(d);
    }
  }
  const pickRows = {
    correctSet: [...correctSet],
    items: state.evidencePicks.map((id) => ({
      id,
      title: docById[id] ? docById[id].title : id,
      correct: correctSet.has(id),
      points: correctSet.has(id) ? w.evidencePickWeight : 0,
    })),
    points: state.evidencePicks.reduce(
      (sum, id) => sum + (correctSet.has(id) ? w.evidencePickWeight : 0), 0),
  };

  // 6. 彙總
  const claimPoints = claimRows.reduce((s, r) => s + r.points, 0);
  const followUpPoints = followUpRows.reduce((s, r) => s + r.points, 0);
  const linkPoints = linkRows.reduce((s, r) => s + r.points, 0);
  const total = claimPoints + followUpPoints + linkPoints + decisionPoints + pickRows.points;

  // 理論滿分（與玩家狀態無關，供結算畫面顯示總分母）：
  // 全部 claim 標對＋全部追問答對＋全部關聯配對各建一次支持連線＋決策正確＋全部相關文件各選一次
  const linkPairMax = new Set();
  const pickMaxSet = new Set();
  for (const claim of caseData.claims) {
    for (const d of claim.relatedEvidence) {
      linkPairMax.add(`${claim.id}|${d}`);
      pickMaxSet.add(d);
    }
  }
  const max =
    caseData.claims.length * w.claimWeight +
    caseData.claims.filter((c) => c.followUp).length * w.followUpWeight +
    linkPairMax.size * w.evidenceLinkWeight +
    w.decisionWeight +
    pickMaxSet.size * w.evidencePickWeight;

  const markedCount = claimRows.filter((r) => r.mark !== null).length;
  const accuracy = markedCount === 0 ? 0
    : claimRows.filter((r) => r.correct).length / caseData.claims.length;

  // 最佳結局：決策符合 ideal 且準確率達標
  const best = decisionCorrect && accuracy >= (ideal.minAccuracy || 0);

  return {
    total, max, accuracy, best,
    claimRows, followUpRows, linkRows,
    decision: {
      chosen: state.decision,
      label: decisionLabel ? decisionLabel.label : '（未選）',
      idealDecision: ideal.decision,
      correct: decisionCorrect,
      points: decisionPoints,
    },
    pickRows,
  };
}