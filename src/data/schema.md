# 案件資料結構（case001.js / case001.mock.js 必符合）

```js
export const case001 = {
  id: "case001",
  title: "被美化的成績",
  client: {
    name: "校長", role: "智慧學園",
    brief: "一段委託背景敘述（委託調查 AI 學習系統評估報告）",
    question: "學校要不要採用這套 AI 學習系統？",
  },

  // 可選：案件自帶場景清單與名稱。未定義時用全域 SCENES（hub/school/archive）。
  // 每個 key 對應場景圖 src/art/<key>.webp；document.location 與 npc.scene 可使用這些 key。
  // case002 example：
  // scenes: { hub: "幻覺調查局", canteen: "學園中央廚房", archive: "中央資料庫" },

  // AI 評估報告的主張，每條都要能被標記
  claims: [
    {
      id: "c1",
      text: "報告中的主張原文（一句話）",
      verdict: "fabricated_source" 
      // | "unsupported" 來源不支持主張
      // | "outdated" 資料過期
      // | "leap" 推論跳躍
      // | "cherry_pick" 片面選證
      // | "supported" 有足夠支持（正確主張，誤標會扣分）
      ,
      explanation: "結案時教官解釋用的正確理由",
      // 關聯的證據文件 id（玩家應拖到證據板的文件）
      relatedEvidence: ["d2"],
      // 教官追問：玩家標完這條後出現
      followUp: {
        q: "追問句",
        options: [
          { text: "選項文字", correct: true,  feedback: "選後教官回應" },
          { text: "選項文字", correct: false, feedback: "選後教官回應" },
        ],
      },
    },
    // ... 6-8 條
  ],

  // 可調閱的原始資料文件
  documents: [
    {
      id: "d1",
      title: "文件標題",
      source: "出處（誰發布）",
      date: "2024-03",
      location: "hub" | "school" | "archive" | 案件自帶場景 key（如 "canteen"）, // 在哪個場景取得
      body: "文件內文（可含 \\n 段落，純文字）",
      note: "選填：圖書館員/老師提示的看點",
    },
    // ... >= 4 份
  ],

  // 場景 NPC（對話樹：玩家選提問，好問題給文件/線索，壞問題給罐頭回應）
  npcs: [
    {
      id: "principal", name: "校長", role: "委託人", scene: "school",
      greeting: "初見臺詞",
      dialogues: [
        {
          id: "ask_report",
          prompt: "玩家可點的提問選項（如：『這份報告是誰寫的？』）",
          reply: "NPC 回應",
          givesDocument: "d1",   // 可選：給文件
          givesClue: "可選：一段線索文字",
          once: true,
        },
        // 同一 NPC 多條
      ],
    },
    // 校長、老師、學生、圖書館員、教官（教官 dialogue 由引擎在追問流程用，資料檔仍提供提示臺詞 hints: [..]）
  ],

  // 教官general提示（卡關時用，分級）
  hints: ["方向性提示1", "方向性提示2", "直接一點的提示3"],

  // 結案判定
  ending: {
    // 依玩家決策 decision: "adopt" | "conditional" | "hold"
    // 與分數區間給出結局文字
    adopt:      { text: "結局敘述..." },
    conditional:{ text: "..." },
    hold:       { text: "..." },
    // 理想結局判定：引擎以 decision 與正確標記者比例決定呈現哪個結局為「最佳」
    ideal: { decision: "conditional", minAccuracy: 0.7 },
  },

  scoring: {
    claimWeight: 10,        // 每條 claim 標記正確得分
    falsePositivePenalty: 4,// 把 supported 誤標為錯誤的扣分
    followUpWeight: 3,      // 追問答對
    evidenceLinkWeight: 3,  // 證據板正確關聯
    decisionWeight: 10,     // 結案決策與 ideal 一致
    evidencePickWeight: 2,  // 結案時選對支持證據（每條）
  },
};
```

標記類型常數（引擎用，內容 agent 直接引用字串）：
`fabricated_source` 虛構來源、`unsupported` 來源不支持主張、`outdated` 資料過期、`leap` 推論跳躍、`cherry_pick` 片面選證、`supported` 有足夠支持。

場景 id 常數：`hub`（幻覺調查局）、`school`（智慧學園）、`archive`（中央資料庫）。