// src/data/case-template.js — 案件草稿骨架模板與組裝函式（R1）
// 依據：教師審閱機制設計.md §3.1 與 §9 拍板決定（案件檔 .js、R1 做骨架模板檔）。
// 純資料、無 DOM、前後端共用（與 interview.js／report.js 同模式）。
//
// 鐵律：
// - 模型失敗時只產「骨架模板」（【待教師填寫】佔位），不產「看似有據」的內容
//   ——案件草稿與展示用 AI 報告 Lab 不同，備援只給結構不給內容。
// - 草稿一律標記 status: "draft"，不進遊戲載入路徑；發布需過 R0 驗證器＋教師審閱（R2／R3）。
// - scoring 權重由程式固定（模板預設值），模型不得更動。

import { VERDICT_IDS, DECISIONS } from '../engine/state.js';
import { LOCATIONS } from '../engine/case-validator.js';

/** 骨架佔位文字（看到它就知道要教師或模型填寫） */
export const CASE_TODO = '【待教師填寫】';

/** 固定的計分權重（與 case001 一致；模型不得更動） */
export const CASE_DEFAULT_SCORING = Object.freeze({
  claimWeight: 10,
  falsePositivePenalty: 5,
  followUpWeight: 3,
  evidenceLinkWeight: 3,
  decisionWeight: 10,
  evidencePickWeight: 2,
});

const DECISION_IDS = DECISIONS.map((d) => d.id);

/** 生成端點用的系統提示（模型只輸出 JSON 物件） */
export const CASE_DRAFT_PERSONA =
  '你是《幻覺調查局》的案件設計師。根據教師給的主題，產生一個用於調查學習的虛構案件草稿。'
  + '所有機構、人名、文獻必為虛構；不得引用或抄寫任何既有案件的內容；一律用繁體中文。'
  + '案件結構：一份 AI 生成的報告內含多條主張，玩家訪談 NPC、調閱原始文件來查證。'
  + '只輸出一個 JSON 物件，不要輸出其他文字、不要包 markdown 碼。';

/**
 * 建立案件草稿骨架（每次呼叫回傳新物件，可安全修改）。
 * 結構完整但內容全為佔位：未過驗證前不得發布。
 */
export function buildCaseTemplate() {
  return {
    id: 'caseDraft',
    status: 'draft',
    topic: '',
    title: CASE_TODO,
    client: { name: CASE_TODO, role: CASE_TODO, brief: CASE_TODO, question: CASE_TODO },
    claims: Array.from({ length: 6 }, (_, i) => ({
      id: `c${i + 1}`,
      status: 'draft',
      text: CASE_TODO,
      verdict: '',
      explanation: '',
      relatedEvidence: [],
      followUp: { q: CASE_TODO, options: [] },
    })),
    documents: Array.from({ length: 4 }, (_, i) => ({
      id: `d${i + 1}`,
      status: 'draft',
      title: CASE_TODO,
      source: CASE_TODO,
      date: '',
      location: '',
      body: CASE_TODO,
      note: '',
    })),
    npcs: Array.from({ length: 5 }, (_, i) => ({
      id: `n${i + 1}`,
      status: 'draft',
      name: CASE_TODO,
      role: CASE_TODO,
      scene: '',
      greeting: CASE_TODO,
      dialogues: [
        { id: `n${i + 1}d1`, status: 'draft', prompt: CASE_TODO, reply: CASE_TODO, once: true },
      ],
    })),
    hints: [CASE_TODO, CASE_TODO, CASE_TODO],
    ending: {
      adopt: { text: CASE_TODO },
      conditional: { text: CASE_TODO },
      hold: { text: CASE_TODO },
      ideal: { decision: '', minAccuracy: 0.7 },
    },
    scoring: { ...CASE_DEFAULT_SCORING },
  };
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * 把模型輸出的物件組裝成草稿案件：
 * - id 全部由程式重新指派（c1…／d1…／n1…／nXdY），不採信模型自編的 id
 * - 文件先組裝並取得 d-id 集合，claims 的 relatedEvidence 與 NPC 的 givesDocument
 *   只保留指向存在文件的參照（無效參照直接捨棄）
 * - verdict／scene／location／ideal.decision 不在常數範圍內一律留空（由驗證器與教師處理）
 * - scoring 一律採模板預設值，模型輸出忽略
 * - 數量上限：claims 8 條、documents 6 份、npcs 6 位、每位 dialogues 6 則、hints 5 條
 * @param {object} parsed 模型輸出的 JSON 物件（已解析）
 * @param {string} topic 教師給的主題（存入草稿供審閱面板顯示）
 */
export function assembleCaseDraft(parsed, topic = '') {
  const draft = buildCaseTemplate();
  const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};

  draft.topic = str(topic, 200);
  draft.title = str(obj.title, 40) || CASE_TODO;

  // client
  const client = obj.client && typeof obj.client === 'object' ? obj.client : {};
  draft.client = {
    name: str(client.name, 40) || CASE_TODO,
    role: str(client.role, 40) || CASE_TODO,
    brief: str(client.brief, 400) || CASE_TODO,
    question: str(client.question, 120) || CASE_TODO,
  };

  // documents（先組裝，取得 id 集合供參照過濾）；模型未提供時保留模板佔位槽
  const rawDocs = Array.isArray(obj.documents) && obj.documents.length ? obj.documents.slice(0, 6) : null;
  if (rawDocs) {
    draft.documents = rawDocs.map((d, i) => {
    const doc = d && typeof d === 'object' ? d : {};
    return {
      id: `d${i + 1}`,
      status: 'draft',
      title: str(doc.title, 80) || CASE_TODO,
      source: str(doc.source, 80) || CASE_TODO,
      date: str(doc.date, 20),
      location: LOCATIONS.includes(doc.location) ? doc.location : '',
      body: str(doc.body, 800) || CASE_TODO,
      note: str(doc.note, 200),
    };
    });
  }
  const docIds = new Set(draft.documents.map((d) => d.id));

  // claims；模型未提供時保留模板佔位槽
  const rawClaims = Array.isArray(obj.claims) && obj.claims.length ? obj.claims.slice(0, 8) : null;
  if (rawClaims) {
    draft.claims = rawClaims.map((c, i) => {
    const claim = c && typeof c === 'object' ? c : {};
    const fu = claim.followUp && typeof claim.followUp === 'object' ? claim.followUp : {};
    const options = Array.isArray(fu.options)
      ? fu.options.slice(0, 4).map((o) => {
        const opt = o && typeof o === 'object' ? o : {};
        return { text: str(opt.text, 160), correct: opt.correct === true, feedback: str(opt.feedback, 200) };
      })
      : [];
    return {
      id: `c${i + 1}`,
      status: 'draft',
      text: str(claim.text, 300) || CASE_TODO,
      verdict: VERDICT_IDS.includes(claim.verdict) ? claim.verdict : '',
      explanation: str(claim.explanation, 300),
      relatedEvidence: Array.isArray(claim.relatedEvidence)
        ? [...new Set(claim.relatedEvidence.filter((id) => typeof id === 'string' && docIds.has(id)))]
        : [],
      followUp: { q: str(fu.q, 160), options },
    };
    });
  }

  // npcs；模型未提供時保留模板佔位槽
  const rawNpcs = Array.isArray(obj.npcs) && obj.npcs.length ? obj.npcs.slice(0, 6) : null;
  if (rawNpcs) {
    draft.npcs = rawNpcs.map((n, i) => {
    const npc = n && typeof n === 'object' ? n : {};
    const npcId = `n${i + 1}`;
    const dialogues = Array.isArray(npc.dialogues)
      ? npc.dialogues.slice(0, 6).map((dlg, j) => {
        const d = dlg && typeof dlg === 'object' ? dlg : {};
        const out = {
          id: `${npcId}d${j + 1}`,
          status: 'draft',
          prompt: str(d.prompt, 160) || CASE_TODO,
          reply: str(d.reply, 400) || CASE_TODO,
        };
        const gives = str(d.givesDocument, 20);
        if (gives && docIds.has(gives)) out.givesDocument = gives;
        const clue = str(d.givesClue, 200);
        if (clue) out.givesClue = clue;
        if (d.once === true) out.once = true;
        return out;
      })
      : [];
    return {
      id: npcId,
      status: 'draft',
      name: str(npc.name, 40) || CASE_TODO,
      role: str(npc.role, 60) || CASE_TODO,
      scene: LOCATIONS.includes(npc.scene) ? npc.scene : '',
      greeting: str(npc.greeting, 300) || CASE_TODO,
      dialogues: dialogues.length
        ? dialogues
        : [{ id: `${npcId}d1`, status: 'draft', prompt: CASE_TODO, reply: CASE_TODO, once: true }],
    };
    });
  }

  // hints
  const hints = Array.isArray(obj.hints)
    ? obj.hints.map((h) => str(h, 200)).filter(Boolean).slice(0, 5)
    : [];
  draft.hints = hints.length ? hints : [CASE_TODO, CASE_TODO, CASE_TODO];

  // ending
  const ending = obj.ending && typeof obj.ending === 'object' ? obj.ending : {};
  const part = (key) => str(ending[key]?.text, 400) || CASE_TODO;
  const ideal = ending.ideal && typeof ending.ideal === 'object' ? ending.ideal : {};
  draft.ending = {
    adopt: { text: part('adopt') },
    conditional: { text: part('conditional') },
    hold: { text: part('hold') },
    ideal: {
      decision: DECISION_IDS.includes(ideal.decision) ? ideal.decision : '',
      minAccuracy: typeof ideal.minAccuracy === 'number' && ideal.minAccuracy >= 0 && ideal.minAccuracy <= 1
        ? ideal.minAccuracy
        : 0.7,
    },
  };

  // scoring：一律採模板預設值（模型輸出忽略）
  draft.scoring = { ...CASE_DEFAULT_SCORING };
  return draft;
}

// ===== 逐項再生（R2）用的單項淨化函式 =====
// 與 assembleCaseDraft 同一套字數／常數／參照過濾規則，但只處理單一項目，
// id 由呼叫端（server.mjs）指定、文件 id 參照以「當前草稿」的文件集合過濾。

/** 淨化標題：回傳字串（可能為空字串，由審閱面板要求教師填寫） */
export function sanitizeTitleInput(parsed) {
  const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  return title.slice(0, 40);
}

/** 淨化 client 區塊 */
export function sanitizeClientInput(parsed) {
  const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  return {
    name: str(obj.name, 40) || CASE_TODO,
    role: str(obj.role, 40) || CASE_TODO,
    brief: str(obj.brief, 400) || CASE_TODO,
    question: str(obj.question, 120) || CASE_TODO,
  };
}

/** 淨化單條 claim；id 由呼叫端指定，relatedEvidence 只保留 ctx.docIds 內的 id */
export function sanitizeClaimInput(parsed, { id = '', docIds = new Set() } = {}) {
  const claim = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const fu = claim.followUp && typeof claim.followUp === 'object' ? claim.followUp : {};
  const options = Array.isArray(fu.options)
    ? fu.options.slice(0, 4).map((o) => {
      const opt = o && typeof o === 'object' ? o : {};
      return { text: str(opt.text, 160), correct: opt.correct === true, feedback: str(opt.feedback, 200) };
    })
    : [];
  return {
    id,
    status: 'draft',
    text: str(claim.text, 300) || CASE_TODO,
    verdict: VERDICT_IDS.includes(claim.verdict) ? claim.verdict : '',
    explanation: str(claim.explanation, 300),
    relatedEvidence: Array.isArray(claim.relatedEvidence)
      ? [...new Set(claim.relatedEvidence.filter((d) => typeof d === 'string' && docIds.has(d)))]
      : [],
    followUp: { q: str(fu.q, 160), options },
  };
}

/** 淨化單份文件 */
export function sanitizeDocumentInput(parsed, { id = '' } = {}) {
  const doc = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  return {
    id,
    status: 'draft',
    title: str(doc.title, 80) || CASE_TODO,
    source: str(doc.source, 80) || CASE_TODO,
    date: str(doc.date, 20),
    location: LOCATIONS.includes(doc.location) ? doc.location : '',
    body: str(doc.body, 800) || CASE_TODO,
    note: str(doc.note, 200),
  };
}

/** 淨化單個 NPC（含對話）；givesDocument 只保留 ctx.docIds 內的 id */
export function sanitizeNpcInput(parsed, { id = '', docIds = new Set() } = {}) {
  const npc = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const dialogues = Array.isArray(npc.dialogues)
    ? npc.dialogues.slice(0, 6).map((dlg, j) => {
      const d = dlg && typeof dlg === 'object' ? dlg : {};
      const out = {
        id: `${id}d${j + 1}`,
        status: 'draft',
        prompt: str(d.prompt, 160) || CASE_TODO,
        reply: str(d.reply, 400) || CASE_TODO,
      };
      const gives = str(d.givesDocument, 20);
      if (gives && docIds.has(gives)) out.givesDocument = gives;
      const clue = str(d.givesClue, 200);
      if (clue) out.givesClue = clue;
      if (d.once === true) out.once = true;
      return out;
    })
    : [];
  return {
    id,
    status: 'draft',
    name: str(npc.name, 40) || CASE_TODO,
    role: str(npc.role, 60) || CASE_TODO,
    scene: LOCATIONS.includes(npc.scene) ? npc.scene : '',
    // 可選的熱點位置 [x%, y%]：僅在兩值皆為 0–100 的數字時保留（多案件定位用）。
    ...(Array.isArray(npc.pos) && npc.pos.length === 2
      && npc.pos.every((v) => Number.isFinite(v) && v >= 0 && v <= 100)
      ? { pos: [npc.pos[0], npc.pos[1]] } : {}),
    greeting: str(npc.greeting, 300) || CASE_TODO,
    dialogues: dialogues.length
      ? dialogues
      : [{ id: `${id}d1`, status: 'draft', prompt: CASE_TODO, reply: CASE_TODO, once: true }],
  };
}

/** 淨化結局區塊 */
export function sanitizeEndingInput(parsed) {
  const ending = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const part = (key) => str(ending[key]?.text, 400) || CASE_TODO;
  const ideal = ending.ideal && typeof ending.ideal === 'object' ? ending.ideal : {};
  return {
    adopt: { text: part('adopt') },
    conditional: { text: part('conditional') },
    hold: { text: part('hold') },
    ideal: {
      decision: DECISION_IDS.includes(ideal.decision) ? ideal.decision : '',
      minAccuracy: typeof ideal.minAccuracy === 'number' && ideal.minAccuracy >= 0 && ideal.minAccuracy <= 1
        ? ideal.minAccuracy
        : 0.7,
    },
  };
}

/** 淨化提示陣列（最多 5 條） */
export function sanitizeHintsInput(parsed) {
  const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  const hints = Array.isArray(obj.hints)
    ? obj.hints.map((h) => str(h, 200)).filter(Boolean).slice(0, 5)
    : [];
  return hints.length ? hints : [CASE_TODO, CASE_TODO, CASE_TODO];
}