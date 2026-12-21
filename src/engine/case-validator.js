// src/engine/case-validator.js — 案件自動驗證器（發布閘門）
// 依據：src/data/schema.md 與 教師審閱機制設計.md §5。
// 純邏輯、無 DOM、不呼叫模型，前後端共用（R0）。
//
// 三層檢查：
//   structure  結構層（error）：必填欄位、常數值、數量範圍、followUp 恰好一個 correct
//   reference  參照完整性層（error）：id 唯一、relatedEvidence／givesDocument 存在、孤兒文件
//   pedagogy   教育合理性層（warning）：文字長度、verdict 與解釋關鍵字、日期格式、與既有案件相似
//
// 孤兒文件判定（實作註記，見設計稿 §5.2）：
//   文件未被任何 claim 的 relatedEvidence 引用、也未被任何 NPC 對話的 givesDocument 給出
//   → 錯誤。case001 的 d6 由陳老師 t3 給出，屬「可達」，不報錯。
//
// 用法：
//   import { validateCase } from './case-validator.js';
//   const { ok, errors, warnings, summary } = validateCase(caseData, { baselineClaims });
//   ok === true 表示無 error（可進入發布流程）；warnings 不擋發布、列表呈現給教師。

import { VERDICT_IDS, DECISIONS } from './state.js';

/** 場景 id 常數（與 schema.md、state.js SCENES 一致） */
export const LOCATIONS = ['hub', 'school', 'archive'];
/** 拍板決定（設計稿 §9）：claims 6–8 條 */
export const CLAIM_COUNT_RANGE = [6, 8];
/** 拍板決定（設計稿 §9）：documents 4–6 份 */
export const DOCUMENT_COUNT_RANGE = [4, 6];

const DECISION_IDS = DECISIONS.map((d) => d.id);

const SCORING_KEYS = [
  'claimWeight',
  'falsePositivePenalty',
  'followUpWeight',
  'evidenceLinkWeight',
  'decisionWeight',
  'evidencePickWeight',
];

// 教育合理性層的粗篩關鍵字（只警告、不擋發布，最終判斷在教師）。
const VERDICT_KEYWORDS = {
  fabricated_source: ['來源', '出處', '文獻', '查無', '不存在', '虛構', '無法驗證'],
  unsupported: ['支持', '測量', '指標', '原文'],
  outdated: ['過期', '年代', '舊', '時效', '歷史', '年'],
  leap: ['跳躍', '推論', '推導', '缺少', '缺乏', '關聯'],
  cherry_pick: ['片面', '以偏概全', '樣本', '忽略', '單點', '最高值', '只呈現'],
  supported: ['支持', '一致', '佐證', '有據', '超出'],
};

const CLAIM_TEXT_MIN = 10;
const CLAIM_TEXT_MAX = 200;
const DATE_PATTERN = /^\d{4}(-\d{1,2})?$/;
const SIMILARITY_THRESHOLD = 0.6;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isArr = (v) => Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

/** 字元 bigram 集合（供相似度警告用） */
function bigrams(text) {
  const set = new Set();
  for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2));
  return set;
}

/**
 * 驗證案件資料。永不 throw：任何畸形輸入都以 error 回報。
 * @param {object} caseData 案件資料（schema.md 結構）
 * @param {object} [options]
 * @param {string[]} [options.baselineClaims] 既有案件主張文字，用於「抄既有案件」相似度警告
 * @returns {{ok:boolean, errors:Array, warnings:Array, summary:object}}
 *   Issue = { layer:'structure'|'reference'|'pedagogy', code:string, path:string, message:string }
 */
export function validateCase(caseData, options = {}) {
  const errors = [];
  const warnings = [];
  // 案件可自帶 scenes（如 case002 的學園中央廚房）；合法場景＝基础场景＋案件自帶場景。
  const validScenes = new Set([...LOCATIONS, ...Object.keys(caseData?.scenes || {})]);
  const validSceneList = [...validScenes];
  const err = (layer, code, path, message) => errors.push({ layer, code, path, message });
  const warn = (layer, code, path, message) => warnings.push({ layer, code, path, message });

  const finish = () => ({
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
      claims: isArr(caseData?.claims) ? caseData.claims.length : 0,
      documents: isArr(caseData?.documents) ? caseData.documents.length : 0,
      npcs: isArr(caseData?.npcs) ? caseData.npcs.length : 0,
    },
  });

  if (!isObj(caseData)) {
    err('structure', 'E_CASE_NOT_OBJECT', '(root)', '案件資料必須為物件');
    return finish();
  }

  // ── 結構層：頂層欄位 ──────────────────────────────────────────
  if (!nonEmpty(caseData.id)) err('structure', 'E_STRUCT_ID', 'id', 'id 必須為非空字串');
  if (!nonEmpty(caseData.title)) err('structure', 'E_STRUCT_TITLE', 'title', 'title 必須為非空字串');

  if (!isObj(caseData.client)) {
    err('structure', 'E_STRUCT_CLIENT', 'client', 'client 必須為物件');
  } else {
    for (const key of ['name', 'role', 'brief', 'question']) {
      if (!nonEmpty(caseData.client[key])) {
        err('structure', 'E_STRUCT_CLIENT_FIELD', `client.${key}`, `client.${key} 必須為非空字串`);
      }
    }
  }

  const claims = isArr(caseData.claims) ? caseData.claims : null;
  const documents = isArr(caseData.documents) ? caseData.documents : null;
  const npcs = isArr(caseData.npcs) ? caseData.npcs : null;

  if (!claims) err('structure', 'E_STRUCT_CLAIMS', 'claims', 'claims 必須為陣列');
  if (!documents) err('structure', 'E_STRUCT_DOCUMENTS', 'documents', 'documents 必須為陣列');
  if (!npcs) err('structure', 'E_STRUCT_NPCS', 'npcs', 'npcs 必須為陣列');

  if (claims) {
    const [lo, hi] = CLAIM_COUNT_RANGE;
    if (claims.length < lo || claims.length > hi) {
      err('structure', 'E_STRUCT_CLAIM_COUNT', 'claims', `claims 數量 ${claims.length} 超出範圍 ${lo}–${hi}`);
    }
  }
  if (documents) {
    const [lo, hi] = DOCUMENT_COUNT_RANGE;
    if (documents.length < lo || documents.length > hi) {
      err('structure', 'E_STRUCT_DOCUMENT_COUNT', 'documents', `documents 數量 ${documents.length} 超出範圍 ${lo}–${hi}`);
    }
  }
  if (npcs && npcs.length < 1) {
    err('structure', 'E_STRUCT_NPCS_EMPTY', 'npcs', 'npcs 至少需要一個 NPC');
  }

  if (!isArr(caseData.hints) || caseData.hints.length < 1 || caseData.hints.some((h) => !nonEmpty(h))) {
    err('structure', 'E_STRUCT_HINTS', 'hints', 'hints 必須為至少一條非空字串的陣列');
  }

  // ending
  if (!isObj(caseData.ending)) {
    err('structure', 'E_STRUCT_ENDING', 'ending', 'ending 必須為物件');
  } else {
    for (const key of ['adopt', 'conditional', 'hold']) {
      const part = caseData.ending[key];
      if (!isObj(part) || !nonEmpty(part.text)) {
        err('structure', 'E_STRUCT_ENDING_TEXT', `ending.${key}.text`, `ending.${key}.text 必須為非空字串`);
      }
    }
    const ideal = caseData.ending.ideal;
    if (!isObj(ideal)) {
      err('structure', 'E_STRUCT_IDEAL', 'ending.ideal', 'ending.ideal 必須為物件');
    } else {
      if (!DECISION_IDS.includes(ideal.decision)) {
        err('structure', 'E_STRUCT_IDEAL_DECISION', 'ending.ideal.decision',
          `ending.ideal.decision 必須為 ${DECISION_IDS.join('|')}，目前為 ${JSON.stringify(ideal.decision)}`);
      }
      if (typeof ideal.minAccuracy !== 'number' || !Number.isFinite(ideal.minAccuracy)
        || ideal.minAccuracy < 0 || ideal.minAccuracy > 1) {
        err('structure', 'E_STRUCT_IDEAL_ACCURACY', 'ending.ideal.minAccuracy',
          'ending.ideal.minAccuracy 必須為 0–1 的數字');
      }
    }
  }

  // scoring：六個權重皆為正數（scoring.js 直接依賴）
  if (!isObj(caseData.scoring)) {
    err('structure', 'E_STRUCT_SCORING', 'scoring', 'scoring 必須為物件');
  } else {
    for (const key of SCORING_KEYS) {
      const v = caseData.scoring[key];
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
        err('structure', 'E_STRUCT_SCORING_WEIGHT', `scoring.${key}`,
          `scoring.${key} 必須為正數，目前為 ${JSON.stringify(v)}`);
      }
    }
  }

  // ── 結構層：claims 逐條 ──────────────────────────────────────
  if (claims) {
    claims.forEach((claim, i) => {
      const at = `claims[${i}]`;
      if (!isObj(claim)) { err('structure', 'E_STRUCT_CLAIM_TYPE', at, 'claim 必須為物件'); return; }
      if (!nonEmpty(claim.id)) err('structure', 'E_STRUCT_CLAIM_ID', `${at}.id`, 'claim.id 必須為非空字串');
      if (!nonEmpty(claim.text)) err('structure', 'E_STRUCT_CLAIM_TEXT', `${at}.text`, 'claim.text 必須為非空字串');
      if (!VERDICT_IDS.includes(claim.verdict)) {
        err('structure', 'E_STRUCT_VERDICT', `${at}.verdict`,
          `claim.verdict 必須為 ${VERDICT_IDS.join('|')}，目前為 ${JSON.stringify(claim.verdict)}`);
      }
      if (!nonEmpty(claim.explanation)) {
        err('structure', 'E_STRUCT_CLAIM_EXPLANATION', `${at}.explanation`, 'claim.explanation 必須為非空字串');
      }
      if (!isArr(claim.relatedEvidence) || claim.relatedEvidence.length < 1) {
        err('structure', 'E_STRUCT_RELATED_EVIDENCE', `${at}.relatedEvidence`,
          'claim.relatedEvidence 必須為至少一個文件 id 的陣列');
      } else if (claim.relatedEvidence.some((d) => !nonEmpty(d))) {
        err('structure', 'E_STRUCT_RELATED_EVIDENCE_ITEM', `${at}.relatedEvidence`,
          'claim.relatedEvidence 內不得有空值');
      }
      // followUp：q 非空、options ≥ 2、恰好一個 correct、每項 text/feedback 非空
      const fu = claim.followUp;
      if (!isObj(fu)) {
        err('structure', 'E_STRUCT_FOLLOWUP', `${at}.followUp`, 'claim.followUp 必須為物件');
      } else {
        if (!nonEmpty(fu.q)) err('structure', 'E_STRUCT_FOLLOWUP_Q', `${at}.followUp.q`, 'followUp.q 必須為非空字串');
        if (!isArr(fu.options) || fu.options.length < 2) {
          err('structure', 'E_STRUCT_FOLLOWUP_OPTIONS', `${at}.followUp.options`, 'followUp.options 必須為至少兩項的陣列');
        } else {
          let correctCount = 0;
          fu.options.forEach((opt, j) => {
            const optAt = `${at}.followUp.options[${j}]`;
            if (!isObj(opt)) { err('structure', 'E_STRUCT_OPTION_TYPE', optAt, '選項必須為物件'); return; }
            if (!nonEmpty(opt.text)) err('structure', 'E_STRUCT_OPTION_TEXT', `${optAt}.text`, '選項 text 必須為非空字串');
            if (typeof opt.correct !== 'boolean') {
              err('structure', 'E_STRUCT_OPTION_CORRECT', `${optAt}.correct`, '選項 correct 必須為布林值');
            } else if (opt.correct) correctCount += 1;
            if (!nonEmpty(opt.feedback)) err('structure', 'E_STRUCT_OPTION_FEEDBACK', `${optAt}.feedback`, '選項 feedback 必須為非空字串');
          });
          if (correctCount !== 1) {
            err('structure', 'E_STRUCT_OPTION_CORRECT_COUNT', `${at}.followUp.options`,
              `followUp.options 必須恰好一個 correct:true，目前有 ${correctCount} 個`);
          }
        }
      }
    });
  }

  // ── 結構層：documents 逐份 ───────────────────────────────────
  if (documents) {
    documents.forEach((doc, i) => {
      const at = `documents[${i}]`;
      if (!isObj(doc)) { err('structure', 'E_STRUCT_DOC_TYPE', at, 'document 必須為物件'); return; }
      if (!nonEmpty(doc.id)) err('structure', 'E_STRUCT_DOC_ID', `${at}.id`, 'document.id 必須為非空字串');
      for (const key of ['title', 'source', 'body']) {
        if (!nonEmpty(doc[key])) err('structure', 'E_STRUCT_DOC_FIELD', `${at}.${key}`, `document.${key} 必須為非空字串`);
      }
      if (!nonEmpty(doc.date)) err('structure', 'E_STRUCT_DOC_DATE', `${at}.date`, 'document.date 必須為非空字串');
      if (!validScenes.has(doc.location)) {
        err('structure', 'E_STRUCT_DOC_LOCATION', `${at}.location`,
          `document.location 必須為 ${validSceneList.join('|')}，目前為 ${JSON.stringify(doc.location)}`);
      }
      if (doc.note !== undefined && doc.note !== null && typeof doc.note !== 'string') {
        err('structure', 'E_STRUCT_DOC_NOTE', `${at}.note`, 'document.note 若存在必須為字串');
      }
    });
  }

  // ── 結構層：npcs 與對話 ──────────────────────────────────────
  if (npcs) {
    npcs.forEach((npc, i) => {
      const at = `npcs[${i}]`;
      if (!isObj(npc)) { err('structure', 'E_STRUCT_NPC_TYPE', at, 'NPC 必須為物件'); return; }
      if (!nonEmpty(npc.id)) err('structure', 'E_STRUCT_NPC_ID', `${at}.id`, 'NPC id 必須為非空字串');
      if (!nonEmpty(npc.name)) err('structure', 'E_STRUCT_NPC_NAME', `${at}.name`, 'NPC name 必須為非空字串');
      if (!nonEmpty(npc.role)) err('structure', 'E_STRUCT_NPC_ROLE', `${at}.role`, 'NPC role 必須為非空字串');
      if (!validScenes.has(npc.scene)) {
        err('structure', 'E_STRUCT_NPC_SCENE', `${at}.scene`,
          `NPC scene 必須為 ${validSceneList.join('|')}，目前為 ${JSON.stringify(npc.scene)}`);
      }
      if (!nonEmpty(npc.greeting)) err('structure', 'E_STRUCT_NPC_GREETING', `${at}.greeting`, 'NPC greeting 必須為非空字串');
      if (!isArr(npc.dialogues) || npc.dialogues.length < 1) {
        err('structure', 'E_STRUCT_NPC_DIALOGUES', `${at}.dialogues`, 'NPC 至少需要一則 dialogues');
        return;
      }
      npc.dialogues.forEach((dlg, j) => {
        const dAt = `${at}.dialogues[${j}]`;
        if (!isObj(dlg)) { err('structure', 'E_STRUCT_DIALOGUE_TYPE', dAt, '對話節點必須為物件'); return; }
        if (!nonEmpty(dlg.id)) err('structure', 'E_STRUCT_DIALOGUE_ID', `${dAt}.id`, '對話 id 必須為非空字串');
        if (!nonEmpty(dlg.prompt)) err('structure', 'E_STRUCT_DIALOGUE_PROMPT', `${dAt}.prompt`, '對話 prompt 必須為非空字串');
        if (!nonEmpty(dlg.reply)) err('structure', 'E_STRUCT_DIALOGUE_REPLY', `${dAt}.reply`, '對話 reply 必須為非空字串');
        if (dlg.givesDocument !== undefined && dlg.givesDocument !== null && !nonEmpty(dlg.givesDocument)) {
          err('structure', 'E_STRUCT_GIVES_DOCUMENT', `${dAt}.givesDocument`, 'givesDocument 若存在必須為非空字串（文件 id）');
        }
        // schema.md：givesClue 為「一段線索文字」（非 id），存在時必須為非空字串
        if (dlg.givesClue !== undefined && dlg.givesClue !== null && !nonEmpty(dlg.givesClue)) {
          err('structure', 'E_STRUCT_GIVES_CLUE', `${dAt}.givesClue`, 'givesClue 若存在必須為非空字串（線索文字）');
        }
        if (dlg.once !== undefined && typeof dlg.once !== 'boolean') {
          err('structure', 'E_STRUCT_DIALOGUE_ONCE', `${dAt}.once`, 'once 若存在必須為布林值');
        }
      });
    });
  }

  // ── 參照完整性層 ─────────────────────────────────────────────
  // id 唯一性：claims、documents、npcs、dialogues 全部 id 在案件內不得重複。
  const idRegistry = new Map();
  const registerId = (id, kind, path) => {
    if (!nonEmpty(id)) return; // 空 id 已在結構層報錯
    if (idRegistry.has(id)) {
      err('reference', 'E_REF_DUPLICATE_ID', path,
        `id「${id}」重複出現（已用於${idRegistry.get(id).kind}：${idRegistry.get(id).path}）`);
    } else {
      idRegistry.set(id, { kind, path });
    }
  };
  if (claims) claims.forEach((c, i) => isObj(c) && registerId(c.id, 'claim', `claims[${i}].id`));
  if (documents) documents.forEach((d, i) => isObj(d) && registerId(d.id, 'document', `documents[${i}].id`));
  if (npcs) {
    npcs.forEach((n, i) => {
      if (!isObj(n)) return;
      registerId(n.id, 'npc', `npcs[${i}].id`);
      if (isArr(n.dialogues)) {
        n.dialogues.forEach((dlg, j) => isObj(dlg) && registerId(dlg.id, 'dialogue', `npcs[${i}].dialogues[${j}].id`));
      }
    });
  }

  const docIds = new Set();
  if (documents) documents.forEach((d) => isObj(d) && nonEmpty(d.id) && docIds.add(d.id));

  // relatedEvidence 指向存在的文件
  if (claims) {
    claims.forEach((claim, i) => {
      if (!isObj(claim) || !isArr(claim.relatedEvidence)) return;
      claim.relatedEvidence.forEach((docId, j) => {
        if (nonEmpty(docId) && !docIds.has(docId)) {
          err('reference', 'E_REF_DANGLING_EVIDENCE', `claims[${i}].relatedEvidence[${j}]`,
            `claim「${claim.id}」引用的文件「${docId}」不存在`);
        }
      });
    });
  }

  // givesDocument 指向存在的文件
  const givenDocs = new Set();
  if (npcs) {
    npcs.forEach((npc, i) => {
      if (!isObj(npc) || !isArr(npc.dialogues)) return;
      npc.dialogues.forEach((dlg, j) => {
        if (!isObj(dlg) || !nonEmpty(dlg.givesDocument)) return;
        if (!docIds.has(dlg.givesDocument)) {
          err('reference', 'E_REF_DANGLING_GIVES_DOCUMENT', `npcs[${i}].dialogues[${j}].givesDocument`,
            `NPC「${npc.id}」給出的文件「${dlg.givesDocument}」不存在`);
        } else {
          givenDocs.add(dlg.givesDocument);
        }
      });
    });
  }

  // 孤兒文件：未被任何 claim 引用、也未被任何 NPC 給出（設計稿 §5.2 之實作放寬）
  if (claims && documents) {
    const referencedDocs = new Set();
    claims.forEach((claim) => {
      if (isObj(claim) && isArr(claim.relatedEvidence)) {
        claim.relatedEvidence.forEach((docId) => nonEmpty(docId) && referencedDocs.add(docId));
      }
    });
    documents.forEach((doc, i) => {
      if (!isObj(doc) || !nonEmpty(doc.id)) return;
      if (!referencedDocs.has(doc.id) && !givenDocs.has(doc.id)) {
        err('reference', 'E_REF_ORPHAN_DOCUMENT', `documents[${i}].id`,
          `文件「${doc.id}」既未被任何 claim 的 relatedEvidence 引用、也未被 NPC 給出（孤兒文件）`);
      }
    });
  }

  // ── 教育合理性層（警告，不擋發布） ──────────────────────────
  if (claims) {
    claims.forEach((claim, i) => {
      if (!isObj(claim)) return;
      const at = `claims[${i}]`;
      if (nonEmpty(claim.text)) {
        if (claim.text.length < CLAIM_TEXT_MIN || claim.text.length > CLAIM_TEXT_MAX) {
          warn('pedagogy', 'W_PED_CLAIM_TEXT_LENGTH', `${at}.text`,
            `claim 文字長度 ${claim.text.length} 超出建議範圍 ${CLAIM_TEXT_MIN}–${CLAIM_TEXT_MAX}`);
        }
      }
      if (nonEmpty(claim.explanation) && VERDICT_IDS.includes(claim.verdict)) {
        const keywords = VERDICT_KEYWORDS[claim.verdict] || [];
        if (keywords.length > 0 && !keywords.some((k) => claim.explanation.includes(k))) {
          warn('pedagogy', 'W_PED_VERDICT_EXPLANATION', `${at}.explanation`,
            `verdict「${claim.verdict}」的解釋未提及相關關鍵字（${keywords.slice(0, 3).join('／')}…），請教師確認是否恰當`);
        }
      }
    });
    if (claims.length >= 2 && claims.every((c) => isObj(c) && c.verdict)) {
      const verdicts = new Set(claims.map((c) => c.verdict));
      if (verdicts.size === 1) {
        warn('pedagogy', 'W_PED_UNIFORM_VERDICT', 'claims',
          `所有 claim 皆為同一 verdict「${[...verdicts][0]}」，教學覆蓋率可能不足`);
      }
    }
  }

  if (documents) {
    documents.forEach((doc, i) => {
      if (!isObj(doc) || !nonEmpty(doc.date)) return;
      if (!DATE_PATTERN.test(doc.date)) {
        warn('pedagogy', 'W_PED_DOC_DATE_FORMAT', `documents[${i}].date`,
          `文件日期「${doc.date}」格式異常（建議 YYYY 或 YYYY-MM）`);
      }
    });
  }

  // 與既有案件相似度（可選 baselineClaims）：避免生成內容抄既有案件
  if (isArr(options.baselineClaims) && options.baselineClaims.length > 0 && claims) {
    const baselines = options.baselineClaims.filter(nonEmpty).map(bigrams);
    claims.forEach((claim, i) => {
      if (!isObj(claim) || !nonEmpty(claim.text)) return;
      const grams = bigrams(claim.text);
      if (grams.size === 0) return;
      for (const base of baselines) {
        let shared = 0;
        for (const g of grams) if (base.has(g)) shared += 1;
        const ratio = shared / grams.size;
        if (ratio > SIMILARITY_THRESHOLD) {
          warn('pedagogy', 'W_PED_SIMILAR_CLAIM', `claims[${i}].text`,
            `claim 文字與既有案件主張重疊率 ${(ratio * 100).toFixed(0)}%，可能抄自既有案件`);
          break;
        }
      }
    });
  }

  return finish();
}