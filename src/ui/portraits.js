// src/ui/portraits.js — 案件 NPC → 人物頭像 webp 對照（對話面板與圓桌訪談共用）。
// 值為 src/art/ 下的檔案主檔名（不含副檔名）；未列在表中的 NPC 使用 emoji 頭像備援。
// 新增案件頭像時：把 webp 放入 src/art/（檔名以案件 id 為前綴）、在下方登記、
// 並確認 server.mjs 的靜態白名單 regex 已涵蓋（case00[1-9]-… 規則已預留）。

export const CASE_PORTRAITS = {
  case002: {
    n1: 'case002-editor',              // 高宛真｜城市新聞社主編
    n2: 'case002-reporter',            // 許立行｜城市新聞社記者
    n3: 'case002-fact-check-editor',   // 葉思妤｜城市新聞社查證編輯
    n4: 'case002-source-contact',      // 郭明哲｜河岸步道管理站聯絡人（僅電話出場）
  },
  case003: {
    n1: 'case003-pr',                  // 梁安琪｜星芸物流公關代表
    n2: 'case003-researcher',          // 鄭子衡｜星芸物流研究部研究員
    n3: 'case003-analyst',             // 沈宜庭｜星芸物流數據分析師
  },
  case004: {
    n1: 'case004-researcher-a',        // 王紹寧｜研究員甲（研究 A 主持人）
    n2: 'case004-researcher-b',        // 林郁珊｜研究員乙（研究 B 主持人）
    n3: 'case004-journal-editor',      // 周文琪｜期刊編輯
  },
  case005: {
    n1: 'case005-director',            // 羅靜怡｜城市管理中心局長（委託人）
    n2: 'case005-policy-analyst',      // 蔡柏翔｜政策分析師
    n3: 'case005-data-steward',        // 范以柔｜公開資料管理員
    n4: 'case005-resident',            // 洪美玲｜市民代表（選訪）
  },
  case006: {
    chef: 'case006-chef',              // 陳主廚
    manager: 'case006-manager',        // 周老師（膳食組）
  },
};

/**
 * 取得案件 NPC 的頭像鍵（src/art/ 檔名主檔名）。
 * @param {object} caseData 案件資料
 * @param {string} npcId NPC id
 * @returns {string|null} 頭像鍵；表中無此 NPC 時回傳 null（使用 emoji 備援）
 */
export function portraitKeyFor(caseData, npcId) {
  const table = CASE_PORTRAITS[caseData && caseData.id];
  return (table && table[npcId]) || null;
}