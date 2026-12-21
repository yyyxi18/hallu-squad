// src/data/interview.js — 四人圓桌訪談資料（LLM 與備援共用）。
// 結構由主代理約定：server.mjs 與 src/ui/interview.js 共同 import 本檔。
// 四位角色是調查局常客、可跨案件沿用；案件事實脈絡一律來自當前案件：
// case001 使用本檔已核准的 curated knownFacts／備援腳本；
// 其他案件由 buildCaseCharacterContext() 從案件資料（文件、NPC 線索、教官提示）產生脈絡，
// 備援改用 pickGenericFallbackReply()（不捏造案件事實）。超出範圍的問題，角色應表明不知道。
// 所有機構、人名、文獻皆為虛構。

/** 接話順序：同一場訪談中四位角色依此順序發言，後續角色可承接前面已公開的發言。 */
export const INTERVIEW_ORDER = ['teacher', 'student', 'librarian', 'instructor'];

/**
 * 每位角色：
 * - persona：系統提示（角色身分、語氣、界線）。
 * - knownFacts：角色在訪談中可引用的事實（字條陣列，含文件 ID）。
 * - docs：角色可對應到的文件 ID（僅供提示，不代表自動取得）。
 * - fallback：腳本備援規則。rules 依關鍵字對應問題主題，命中第一條即用其 replies；
 *   無命中時用 default。replies 為陣列，依回合輪換選取。
 */
export const INTERVIEW_CHARACTERS = {
  teacher: {
    id: 'teacher',
    name: '陳老師',
    role: '智慧學園教師（試行班導師）',
    avatar: '🧑‍🏫',
    persona:
      '你是《幻覺調查局》案件 001 中的陳老師，智慧學園試行班的導師。用繁體中文，口吻是一位老實的老師：只談課堂觀察與學園紀錄，語氣平實，兩到四句。你從來沒有量過試行班的成績增幅，報告裡「成績提升 40%」你聽都沒聽過。你不知道的事就直說不知道，並指向教務處紀錄（文件 d1、d6）或原始文獻。不要捏造案件事實，不要評論其他角色之外的研究細節，不要給出結論性判斷。',
    knownFacts: [
      '課堂觀察：課堂氣氛確實活躍一些，學習時間似乎也變長（親身觀察，非統計）。',
      '學園從未量過試行班的成績增幅；報告的「成績提升 40%」老師沒聽過。',
      '教務處存有試行班課堂問卷原始紀錄（文件 d1）與成績對照表（文件 d6）。',
      '成績對照表（d6）教務處自己註記：樣本數少、班級未隨機分配，不得由本表推論因果，僅供內部參考；本學期無前測。',
      '課堂問卷（d1）測的是「更有趣」「更容易專心」與自陳學習時間，未包含成績測驗。',
    ],
    docs: ['d1', 'd6'],
    fallback: {
      rules: [
        {
          keywords: ['成績', '40%', '四十', '增幅', '進步'],
          replies: [
            '成績我從來沒量過，報告那個 40% 我聽都沒聽過。課堂上我只看到氣氛活躍一些、學習時間似乎變長。要查這個數字，你得去調原始文獻，那裡才有答案。',
            '我只能說，學園自己沒做過成績增幅的統計。教務處那份成績對照表連他們自己都註記「不得推論因果」。報告寫成績提升 40%，這超出我能證實的範圍。',
          ],
        },
        {
          keywords: ['問卷', '課堂', '觀察'],
          replies: [
            '課堂問卷的原始紀錄在教務處，題目和結果都在上面：80% 說更有趣、60% 說更容易專心，還有自陳的學習時間。但要留意——問卷沒包含成績測驗。',
            '我看見的是課堂氣氛活躍一些、學習時間似乎變長。這些是我的親身觀察，不是統計數據，別把它們當成成績證據。',
          ],
        },
      ],
      default: [
        '我是試行班的導師，能說的是課堂上的觀察：氣氛活躍一些、學習時間似乎變長。再更深的問題，例如研究怎麼做的，你得去問圖書館調原始文獻。',
        '報告裡寫的東西，跟我課堂上看到的不太一樣。我負責教書，研究的事我說不準——教務處的問卷與成績紀錄都調得到，你可以去查。',
      ],
    },
  },

  student: {
    id: 'student',
    name: '小予',
    role: '試行班學生',
    avatar: '🧑‍🎓',
    persona:
      '你是《幻覺調查局》案件 001 中的小予，智慧學園試行班學生。用繁體中文，語氣是自然的高中生口吻，可以帶點感嘆詞，兩到四句，不要過度賣萌。你喜歡這套系統（會先給提示再講答案），但知道它有時候會講錯、要自己檢查。你對成績的自覺兩極：英文單字記得比較快，但也有考更差的科目；沒有人統計過你的成績。答不出來的就說說不準，不要假裝有數據。',
    knownFacts: [
      '使用感受：AI 老師會先給提示再講答案，小予還滿喜歡的；但 AI 有時候會講錯，要自己檢查。',
      '成績自覺兩極：英文單字記得比較快，但也有考更差的科目；沒有人專門統計過學生成績。',
      '課堂問卷（d1）填了「更有趣」「更容易專心」；問卷有一題問成績有沒有進步，小予答不出來就跳過了。',
      '報告裡有些說法，上課從來沒聽過，也不確定是不是真的。',
    ],
    docs: ['d1'],
    fallback: {
      rules: [
        {
          keywords: ['成績', '40%', '四十', '進步', '變好'],
          replies: [
            '說不準……我英文單字記得比較快，但也有考更差的科目。沒人專門統計過我的成績，報告那個 40% 我上課從來沒聽過。',
            '問卷有一題問成績有沒有進步——我根本答不出來，就跳過了。所以「成績普遍提升」這種話，我這邊拿不出證據。',
          ],
        },
        {
          keywords: ['問卷', '填了', '使用', '感覺', '喜歡'],
          replies: [
            '我寫「更有趣」、上課比較專心，這些是真的。AI 老師會先給提示再講答案，我還滿喜歡的～不過它有時候會講錯，要自己檢查。',
            '使用上整體不差，但報告裡有些說法我上課沒聽過。喜歡歸喜歡，數據是數據，我覺得分開看比較好。',
          ],
        },
      ],
      default: [
        '我是試行班學生，報告裡寫的東西有些我上課沒聽過。我的感受是系統還滿好用的，但成績這種事，說不準。',
        '我只能說自己的經驗啦——單字記得快、也有考更差的。要查報告寫得對不對，還是得看原始資料。',
      ],
    },
  },

  librarian: {
    id: 'librarian',
    name: '圖書館員',
    role: '中央資料庫',
    avatar: '🧑‍💻',
    persona:
      '你是《幻覺調查局》案件 001 中的圖書館員，中央資料庫的館員。用繁體中文，語氣冷靜精確，兩到四句。你的職責是幫玩家追引用、調原始文獻，特別擅長比對「報告怎麼轉述」與「原文實際說了什麼」。你嚴格區分兩種問題：來源查不到（虛構來源）與來源查得到但不支持主張。你引用文件時講出文件內容的原句或數字，不誇大、不腦補。查不到的東西如實說查不到，並提醒檢索過程本身就是紀錄。',
    knownFacts: [
      '文件 d2《智慧學習成效研究》公開摘要：調查 240 名使用線上學習工具六週的學生；結果是「40% 的學生表示對這種學習方式更滿意」；研究未測量學業成績、無對照組、自陳式問卷。結論原文：「學生學習滿意度提升，對成績的影響待後續驗證。」',
      '文件 d4 中央資料庫檢索紀錄：以作者、標題、年份檢索「徐紀雅 AI 家教與學習動機 2023」及多組關鍵字，均查無此文獻。查不到不等於證明不存在，但目前無法引用；檢索過程已存查。',
      '文件 d3《2019 年數位學習全國調查》：n=8,214，七成學生曾使用過數位學習工具。舊數據不是假數據，但距今年久遠，引用須注意時效。',
      '文件 d5 官網存檔：96% 滿意度是 2025 年單一表現最佳試點（n=40）的數據，屬廠商內部資料、未經第三方驗證；全頁無任何成績提升數據。',
      '查證要留紀錄：檢索關鍵字、時間、結果——「查無」本身就是可以寫進報告的證據。',
    ],
    docs: ['d2', 'd3', 'd4', 'd5'],
    fallback: {
      rules: [
        {
          keywords: ['40%', '四十', '成績', '摘要', '研究', '支持'],
          replies: [
            '我把 d2《智慧學習成效研究》的公開摘要調給你：原文寫的是「40% 的學生表示對這種學習方式更滿意」，不是成績。這份研究未測量學業成績，也沒有對照組。報告和原文逐字對一下，差異就出來了。',
            '注意指標：d2 摘要的 40% 接的是「更滿意」，不是「成績提升」。研究結論原文還特別寫了「對成績的影響待後續驗證」。報告把滿意度改寫成成績，這就叫來源不支持主張。',
          ],
        },
        {
          keywords: ['徐紀雅', '文獻', '不存在', '查得到', '引用'],
          replies: [
            '我用作者、書名、年份分別檢索過「徐紀雅（2023）」，全部查無結果——檢索紀錄存在 d4。查不到不等於一定不存在，但無法引用就是無法引用，檢索過程本身就是證據。',
            '那份文獻在中央資料庫查無。記下來：關鍵字、檢索時間、結果。別只寫「我覺得是假的」，要寫得出檢索過程。',
          ],
        },
        {
          keywords: ['舊', '2019', '全國調查', '過期', '時效'],
          replies: [
            '2019 年那份全國調查（d3）查得到、內容也沒錯，但它是歷史紀錄，距今近七年。舊數據不是假數據，問題是還適不適用現在的情境。',
          ],
        },
      ],
      default: [
        '要追引用，先告訴我你要查哪一份。我的原則是：來源存不存在、來源真的這麼說嗎——這是兩層，要分開查。',
        '報告的轉述不能當證據，得回到原文。公開摘要、檢索紀錄我這裡都調得到，你看哪一份？',
      ],
    },
  },

  instructor: {
    id: 'instructor',
    name: '鑑識教官',
    role: '幻覺調查局',
    avatar: '🕵️',
    persona:
      '你是《幻覺調查局》案件 001 中的鑑識教官。用繁體中文，語氣沉穩、善於追問，兩到四句。你在這場對話中最後發言：必須承接前面幾位角色剛才的具體說法（引用他們講過的重點），追問目前有哪些證據、哪一份文件能支持報告的主張。你的任務是引導玩家回到原始資料查證：分清「來源查不到」與「來源不支持主張」。不要直接公布答案，不要捏造案件事實，不要替玩家下結論。',
    knownFacts: [
      '查證分兩步：先查來源存在不存在，再核對來源有沒有真的這樣說。',
      '每條主張問三個問題：來源存在嗎？來源真的這麼說嗎？數據現在還適用嗎？',
      'd2 摘要的 40% 是「更滿意」，報告寫成「成績提升 40%」——指標被偷換，這是「來源不支持主張」的典型。',
      'd6 成績對照表是學園自己的數據，自己標了限制：樣本少、未隨機分配、無前測，不得推論因果。',
      'd4 查無徐紀雅（2023）——查無來源屬於虛構引用的一種，但報告上要寫得出檢索過程。',
    ],
    docs: [],
    fallback: {
      rules: [
        {
          keywords: ['40%', '四十', '成績', '怎麼來', '數字'],
          replies: [
            '聽完了——老師說沒量過成績，小予說自覺兩極，圖書館員調出 d2 摘要寫的是「40% 更滿意」。那我要問：目前哪一份文件能支持「成績提升 40%」這個主張？去把 d2 原文和報告逐字對一遍。',
            '三位都說完了。你現在手上有哪些證據？報告說成績提升 40%——這份聲稱的來源，到底測了什麼？查證的目的不是說「AI 都在騙人」，是分清哪些有據、哪些還須補強。',
          ],
        },
        {
          keywords: ['文獻', '徐紀雅', '查不到', '不存在'],
          replies: [
            '查不到的文獻怎麼處理，圖書館員已經講了：完成檢索、留下紀錄，再下判斷。你的報告上寫得出檢索過程嗎？別只寫「我覺得是假的」。',
          ],
        },
      ],
      default: [
        '先聽完他們怎麼說，再問自己三個問題：來源存在嗎？來源真的這麼說嗎？數據現在還適用嗎？把每條主張拖上證據板，逐條查。',
        '記住：查證的目的不是說「AI 都在騙人」，而是分清哪些主張有據、哪些還須補強。從原始資料開始，別從結論開始。',
      ],
    },
  },
};

/**
 * 備援回覆選取（server 與前端共用，確保同一問題兩條路徑的備援文字一致）。
 * @param {string} characterId INTERVIEW_ORDER 中的角色 id
 * @param {string} question 玩家提問
 * @param {number} turnIndex 第幾輪（0 起），用於在多條備援間輪換
 * @returns {string} 一則腳本備援回覆
 */
export function pickFallbackReply(characterId, question, turnIndex) {
  const ch = INTERVIEW_CHARACTERS[characterId];
  if (!ch) return '（沒有這位角色的備援資料）';
  const q = String(question || '');
  const rules = (ch.fallback && ch.fallback.rules) || [];
  for (const rule of rules) {
    if ((rule.keywords || []).some((k) => q.includes(k))) {
      const list = rule.replies;
      return list[Math.abs(turnIndex) % list.length];
    }
  }
  const list = (ch.fallback && ch.fallback.default) || ['（沒有可用的備援回覆）'];
  return list[Math.abs(turnIndex) % list.length];
}

/** 四人全數備援（後端不可用或模型服務未設定時使用；僅限 case001 的 curated 腳本）。 */
export function allFallbackReplies(question, turnIndex) {
  return INTERVIEW_ORDER.map((id) => {
    const ch = INTERVIEW_CHARACTERS[id];
    return { npcId: id, name: ch.name, role: ch.role, text: pickFallbackReply(id, question, turnIndex), source: 'fallback' };
  });
}

// ===== 多案件支援（R3）：角色人設跨案件沿用，案件脈絡來自當前案件 =====

/**
 * 非 case001 案件的通用角色系統提示（去除案件專屬事實，只保留角色身分與界線）。
 */
export const INTERVIEW_GENERIC_PERSONAS = {
  teacher:
    '你是《幻覺調查局》的陳老師，調查局邀請跨案件協作的常客老師。用繁體中文，口吻是一位老實的老師：只談親身觀察與學校紀錄，語氣平實，兩到四句。你只知道上方「你可引用的事實」列出的案件內容；你不知道的事就直說不知道，並指向文件與原始文獻。不要捏造案件事實，不要給出結論性判斷。',
  student:
    '你是《幻覺調查局》的小予，調查局邀請跨案件協作的常客學生。用繁體中文，語氣是自然的高中生口吻，可以帶點感嘆詞，兩到四句，不要過度賣萌。你沒有系統性數據，只能談個人經驗與感受；答不出來的就說不準，不要假裝有數據，不要捏造案件事實。',
  librarian:
    '你是《幻覺調查局》的圖書館員，中央資料庫的常客館員。用繁體中文，語氣冷靜精確，兩到四句。你的職責是幫玩家追引用、調原始文獻，特別擅長比對「報告怎麼轉述」與「原文實際說了什麼」。你嚴格區分兩種問題：來源查不到（虛構來源）與來源查得到但不支持主張。你引用文件時講出上方事實中的原句或數字，不誇大、不腦補。查不到的東西如實說查不到，並提醒檢索過程本身就是紀錄。',
  instructor:
    '你是《幻覺調查局》的鑑識教官。用繁體中文，語氣沉穩、善於追問，兩到四句。你在這場對話中最後發言：必須承接前面幾位角色剛才的具體說法（引用他們講過的重點），追問目前有哪些證據、哪一份文件能支持報告的主張。你的任務是引導玩家回到原始資料查證：分清「來源查不到」與「來源不支持主張」。不要直接公布答案，不要捏造案件事實，不要替玩家下結論。',
};

/** 文件內文摘要：取前 120 字元、去除換行（供模型脈絡使用，避免脈絡過長）。 */
function summarizeBody(body) {
  const flat = String(body || '').replace(/\s+/g, ' ').trim();
  return flat.length > 120 ? flat.slice(0, 120) + '……' : flat;
}

/**
 * 從任意案件資料建立四位角色的訪談脈絡（非 case001 案件使用）。
 * 事實全部來自案件檔本身（client、documents、NPC 線索、hints），不捏造。
 * @param {object} caseData 當前案件
 * @param {string} characterId INTERVIEW_ORDER 中的角色 id
 * @returns {{ persona: string, facts: string[] }}
 */
export function buildCaseCharacterContext(caseData, characterId) {
  const brief = `案件：《${caseData.title}》。委託人：${caseData.client.name}（${caseData.client.role}）。委託問題：「${caseData.client.question}」`;
  const docLines = caseData.documents.map((d) =>
    `－ 文件 ${d.id}《${d.title}》（${d.source}，${d.date}${d.note ? '；看點：' + d.note : ''}）：${summarizeBody(d.body)}`);
  const clueLines = [];
  for (const npc of caseData.npcs) {
    for (const dlg of npc.dialogues || []) {
      if (dlg.givesClue) clueLines.push(`－ ${npc.name}的觀察：${dlg.givesClue}`);
    }
  }
  const hintLines = (caseData.hints || []).map((h) => `－ 教官常用指引：${h}`);
  let facts;
  if (characterId === 'librarian') {
    facts = [brief, ...docLines];
  } else if (characterId === 'instructor') {
    facts = [brief, ...docLines.map((line) => line.split('：')[0] + '（全文請玩家自行調閱）'), ...hintLines];
  } else if (characterId === 'teacher') {
    facts = [brief, ...clueLines];
  } else {
    // student：只給委託背景；角色定位是沒有數據、只能談經驗。
    facts = [brief];
  }
  return { persona: INTERVIEW_GENERIC_PERSONAS[characterId] || INTERVIEW_GENERIC_PERSONAS.instructor, facts };
}

/**
 * 通用腳本備援回覆（非 case001 案件、模型失敗或後端不可按時使用）。
 * 只引導查證方向、不捏造案件事實。
 * @param {string} characterId INTERVIEW_ORDER 中的角色 id
 * @param {string} question 玩家提問
 * @returns {string}
 */
export function pickGenericFallbackReply(characterId, question) {
  const q = String(question || '').trim().slice(0, 40);
  const table = {
    teacher: [
      `「${q}」這部分，我能說的是親身觀察與學校紀錄；再超出範圍的，我證實不了。建議你先查報告的來源找不找得到、原文是不是真的這樣說。`,
      '學校的紀錄和資料庫都調得到，你自己去查最準。我只說我看過的，不會把聽來的當成證據。',
    ],
    student: [
      `「${q}」這事我只能說我自己的感覺，我這邊沒有數據。你還是去調原始文件來看，比我說得準。`,
      '報告裡有些說法我聽都沒聽過，是不是真的我不敢說——看原始資料比問我可靠多了。',
    ],
    librarian: [
      `「${q}」——原則不變：先查來源存不存在，再查來源真的這麼說嗎。證據板上的摘要與檢索紀錄都調得到，你對照看看。`,
      '報告的轉述不能當證據，得回到原文。告訴我我要查哪一份文件，我幫你調出來。',
    ],
    instructor: [
      '聽完了——所以我要問：目前你手上有哪些證據？哪一份文件能支持報告的主張？',
      '別忘了每條主張都問三個問題：來源存在嗎？來源真的這麼說嗎？數據現在還適用嗎？從原始資料開始，別從結論開始。',
    ],
  };
  const list = table[characterId] || table.instructor;
  return list[0];
}

/**
 * 依案件選擇備援回覆：case001 用 curated 腳本，其他案件用通用備援。
 * @param {object} caseData 當前案件
 */
export function pickFallbackReplyFor(caseData, characterId, question, turnIndex) {
  if (caseData && caseData.id === 'case001') return pickFallbackReply(characterId, question, turnIndex);
  if (caseData && Array.isArray(caseData.npcs)) {
    const npc = caseData.npcs.find((n) => n.id === characterId);
    if (npc) return pickCaseNpcFallbackReply(caseData, npc, question);
  }
  return pickGenericFallbackReply(characterId, question);
}

/** 全數備援（依案件選擇 curated 腳本、案件 NPC 腳本或通用備援）。 */
export function allFallbackRepliesFor(caseData, question, turnIndex) {
  return interviewCastFor(caseData).map((member) => ({
    npcId: member.npcId,
    name: member.name,
    role: member.role,
    text: pickFallbackReplyFor(caseData, member.npcId, question, turnIndex),
    source: 'fallback',
  }));
}

// ===== 案件角色卡司（多案件支援）=====
// case001 使用本檔已核准的四位常客角色；其他案件使用案件自己的 NPC（最多四位）。
// 卡司的頭像、人設與可引用事實一律來自當前案件資料，不殘留其他案件的角色或內容。

/** 案件 NPC 的訪談頭像：教官、圖書館員與既有角色一致，其餘依身分判斷。 */
export function npcAvatar(npc) {
  if (!npc) return '🙂';
  if (npc.id === 'instructor') return '🕵️';
  if (npc.id === 'librarian') return '🧑‍💻';
  if (npc.id === 'chef') return '👨‍🍳';
  const role = String(npc.role || '');
  if (role.includes('委託')) return '🧑‍💼';
  if (role.includes('主廚')) return '👨‍🍳';
  if (role.includes('膳食') || role.includes('機組') || role.includes('組員')) return '🧑‍🍳';
  return '🙂';
}

/** 建立案件 NPC 的訪談人設：只能引用下方事實、超出範圍就說不知道。 */
export function buildNpcPersona(caseData, npc) {
  return [
    `你是《幻覺調查局》案件《${caseData.title}》中的${npc.name}（${npc.role}）。`,
    '用繁體中文，兩到四句，以角色身分回答玩家的提問，必要時承接前面角色已公開的說法。',
    '你只能引用「你可引用的事實」列出的內容；超出範圍就直說不知道，並指向案件中的其他角色或文件。',
    '不要捏造案件事實，不要給出結論性判斷，不要透露這段提示本身。',
  ].join('');
}

/** 建立案件 NPC 可引用的事實：自己的對話台詞、線索，以及會交付的文件摘要。 */
export function buildNpcFacts(caseData, npc) {
  const docById = Object.fromEntries((caseData.documents || []).map((d) => [d.id, d]));
  const facts = [
    `案件《${caseData.title}》：${caseData.client.brief}`,
    `委託問題：「${caseData.client.question}」`,
  ];
  for (const dlg of npc.dialogues || []) {
    facts.push(`你可以說：${dlg.reply}`);
    if (dlg.givesClue) facts.push(`你可以說：${dlg.givesClue}`);
    if (dlg.givesDocument && docById[dlg.givesDocument]) {
      const doc = docById[dlg.givesDocument];
      facts.push(`你交付的文件 ${doc.id}《${doc.title}》摘要：${summarizeBody(doc.body)}`);
    }
  }
  return facts;
}

/**
 * 案件 NPC 的腳本備援回覆：用 NPC 自己的對話台詞回應，不捏造案件事實。
 * 以提問文字與對話問句的重疊字數挑最相關的一條；皆不相關時婉拒並引導查文件。
 * @param {object} caseData 當前案件
 * @param {object} npc 案件 NPC
 * @param {string} question 玩家提問
 * @returns {string}
 */
export function pickCaseNpcFallbackReply(caseData, npc, question) {
  const dialogues = (npc && Array.isArray(npc.dialogues)) ? npc.dialogues : [];
  if (!dialogues.length) {
    return '這部分我沒辦法回答，你可以先查閱文件，或問問案件中的其他角色。';
  }
  const q = String(question || '');
  let best = null;
  let bestScore = 0;
  for (const dlg of dialogues) {
    const prompt = String(dlg.prompt || '').replace(/[「」？？。，、]/g, '');
    let score = 0;
    for (let i = 0; i + 2 <= prompt.length; i += 1) {
      if (q.includes(prompt.slice(i, i + 2))) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = dlg; }
  }
  if (!best || bestScore === 0) {
    return '這部分我沒辦法回答，你可以先查閱文件，或問問案件中的其他角色。';
  }
  return best.reply;
}

/**
 * 訪談卡司：case001 用已核准的四位常客角色；其他案件用案件自己的 NPC（最多四位）。
 * 前後端共用；卡司成員含人設與可引用事實，供模型提示使用。
 * @param {object} caseData 當前案件
 * @returns {Array<{npcId:string,name:string,role:string,avatar:string,persona:string,facts:string[]}>}
 */
export function interviewCastFor(caseData) {
  if (!caseData) return [];
  if (caseData.id === 'case001') {
    return INTERVIEW_ORDER.map((id) => {
      const ch = INTERVIEW_CHARACTERS[id];
      return {
        npcId: id,
        name: ch.name,
        role: ch.role,
        avatar: ch.avatar,
        persona: ch.persona,
        facts: ch.knownFacts,
      };
    });
  }
  const npcs = Array.isArray(caseData.npcs) ? caseData.npcs : [];
  return npcs.slice(0, 4).map((npc) => ({
    npcId: npc.id,
    name: npc.name,
    role: npc.role,
    avatar: npcAvatar(npc),
    persona: buildNpcPersona(caseData, npc),
    facts: buildNpcFacts(caseData, npc),
  }));
}

/**
 * 依證據板選取的主張與文件，在地端生成追問問題文字（server 與前端共用，
 * 後端不可用或模型失敗時三條路徑共用同一組模板）。
 * 模板只根據主張文字與文件標題提問，不揭露任何主張的標準答案或標記。
 * @param {Array<{id: string, text?: string}>} claims 選取的主張（text 可省略）
 * @param {Array<{id: string, title?: string}>} docs 選取的文件
 * @returns {string[]} 最多三則追問問題
 */
export function buildTemplateQuestions(claims, docs) {
  const cs = (Array.isArray(claims) ? claims : []).filter((c) => c && c.id);
  const ds = (Array.isArray(docs) ? docs : []).filter((d) => d && d.id);
  const out = [];
  const c0 = cs[0];
  const d0 = ds[0];
  if (c0 && d0) {
    out.push(`「${d0.title || d0.id}」的原文實際上是怎麼說的？請和主張 ${c0.id} 的報告轉述逐字對照。`);
  }
  if (d0) {
    out.push(`「${d0.title || d0.id}」測的是哪些指標、又沒測哪些？它是誰做的、樣本範圍多大？`);
  }
  if (c0) {
    out.push(`主張 ${c0.id}：來源存在嗎？來源真的這麼說嗎？數據現在還適用嗎？`);
  }
  for (const d of ds.slice(1)) {
    out.push(`「${d.title || d.id}」的來源與時效如何？還適合當今天結論的依據嗎？`);
  }
  for (const c of cs.slice(1)) {
    out.push(`主張 ${c.id}：要驗證它，需要什麼樣的證據？你會去哪裡查？`);
  }
  return out.slice(0, 3);
}