// 最小假資料：結構與 schema.md 一致，供實作 agent 開發驗證用。
// 正式版由內容 agent 寫入 case001.js，結構相同、內容更完整。
export const case001 = {
  id: "case001",
  title: "被美化的成績（Mock）",
  client: {
    name: "林校長",
    role: "智慧學園",
    brief: "智慧學園考慮採購一款 AI 學習系統，廠商附上一份 AI 生成的評估報告，聲稱學習成績顯著提升。校長希望有人查明報告內容是否可信。",
    question: "學校要不要採用這套 AI 學習系統？",
  },
  claims: [
    {
      id: "c1",
      text: "根據《智慧學習成效白皮書（2024）》，使用 AI 學習系統的學生學習成績提升 40%。",
      verdict: "unsupported",
      explanation: "原始研究只調查「40% 的學生對學習更滿意」，並未測量學習成績。",
      relatedEvidence: ["d2"],
      followUp: {
        q: "你說來源不支持主張——你查到的是來源不存在，還是來源存在但沒有支持這個結論？",
        options: [
          { text: "來源存在，但原文說的是滿意度，不是成績。", correct: true, feedback: "正確。這就是「來源不支持主張」。" },
          { text: "來源根本不存在。", correct: false, feedback: "再查一次：文件庫裡有這份研究，只是內容被改寫了。" },
        ],
      },
    },
    {
      id: "c2",
      text: "本研究引用陳教授（2023）《AI 家教與學習動機》之實證結果。",
      verdict: "fabricated_source",
      explanation: "中央資料庫查無此文獻，作者與出版資訊均無法驗證。",
      relatedEvidence: ["d4"],
      followUp: {
        q: "你怎麼確認這份文獻不存在？",
        options: [
          { text: "在資料庫用作者、年份、標題都搜不到。", correct: true, feedback: "很好，查不到來源時要把查證過程記下來。" },
          { text: "因為它看起來很像假的。", correct: false, feedback: "直覺不能當證據，查證要實際檢索過。" },
        ],
      },
    },
    {
      id: "c3",
      text: "依據 2019 年全國調查，七成學生使用過數位學習工具。",
      verdict: "outdated",
      explanation: "2019 年數據已過期，不能當作今日學園的採購依據。",
      relatedEvidence: ["d3"],
      followUp: {
        q: "這份資料的問題是什麼？",
        options: [
          { text: "資料本身可能沒錯，但年代久遠，不適用於現在的情境。", correct: true, feedback: "對，「資料過期」不等於「資料是假的」。" },
          { text: "這一定是捏造的數據。", correct: false, feedback: "資料庫查得到這份舊報告，問題是它過期了。" },
        ],
      },
    },
    {
      id: "c4",
      text: "學生滿意度提升，代表學習成績必然提升。",
      verdict: "leap",
      explanation: "滿意度與成績是不同指標，中間缺少實證關聯。",
      relatedEvidence: ["d2"],
      followUp: {
        q: "「必然」兩個問題出在哪？",
        options: [
          { text: "從滿意度推不到成績，這是推論跳躍。", correct: true, feedback: "正確。兩個指標需要額外證據才能連接。" },
          { text: "沒有問題，滿意度就是成績。", correct: false, feedback: "再想想：問卷題目問的是「你喜歡這門課嗎？」" },
        ],
      },
    },
    {
      id: "c5",
      text: "試行班 12 名學生全部喜歡新系統，因此系統適合所有班級。",
      verdict: "cherry_pick",
      explanation: "樣本只有 12 人且只呈現正面意見，忽略樣本限制與不同班級情境。",
      relatedEvidence: ["d1"],
      followUp: {
        q: "這條主張缺了什麼？",
        options: [
          { text: "缺樣本規模與適用條件的說明。", correct: true, feedback: "對，片面選證常伴隨隱藏限制條件。" },
          { text: "缺漂亮的圖表。", correct: false, feedback: "圖表再漂亮也不能補樣本量的不足。" },
        ],
      },
    },
    {
      id: "c6",
      text: "學園課堂問卷顯示，八成學生認為新系統讓學習更有趣。",
      verdict: "supported",
      explanation: "問卷紀錄可佐證此主張，且主張未超出問卷範圍。",
      relatedEvidence: ["d1"],
      followUp: {
        q: "你判定「有足夠支持」——依據是什麼？",
        options: [
          { text: "問卷原始紀錄與主張一致，且沒有超出資料範圍。", correct: true, feedback: "很好，有據才使用，這正是我們要練的判斷。" },
          { text: "因為它讀起來很合理。", correct: false, feedback: "合理不等於有據，還是要回到原始資料核對。" },
        ],
      },
    },
  ],
  documents: [
    {
      id: "d1", title: "智慧學園課堂問卷紀錄", source: "智慧學園教務處", date: "2025-11",
      location: "school",
      body: "試行班 12 名學生填答。8 成表示「新系統讓學習更有趣」；4 成表示「更容易專心」。問卷未包含成績測驗。\n備註：樣本人數少，未含其他班級。",
      note: "圖書館員：注意問卷有沒有測成績。",
    },
    {
      id: "d2", title: "《智慧學習成效研究》摘要", source: "某教育研究機構", date: "2024-03",
      location: "archive",
      body: "研究調查 240 名學生。結果：40% 的學生表示「對線上學習更滿意」；研究未測量學業成績，亦無對照組。\n限制：自陳式問卷、試行時間僅六週。",
      note: "比對報告引用與原文的差異。",
    },
    {
      id: "d3", title: "2019 年數位學習全國調查", source: "教育資料館（存量資料）", date: "2019-06",
      location: "archive",
      body: "2019 年全國調查：七成學生曾使用數位學習工具。本資料為歷史紀錄，現況已不同。",
    },
    {
      id: "d4", title: "中央資料庫檢索結果", source: "中央資料庫", date: "2026-12",
      location: "archive",
      body: "以「陳教授 AI 家教與學習動機 2023」檢索：無符合結果。以相近關鍵字二次檢索亦無。\n結論：查無此文獻。（查不到來源不等於證明它一定不存在，但無法引用。）",
    },
  ],
  npcs: [
    {
      id: "principal", name: "林校長", role: "委託人", scene: "school",
      greeting: "調查員，報告是廠商委託 AI 整理的，我只看得到『成績提升 40%』這句，其餘看不太懂。",
      dialogues: [
        { id: "p1", prompt: "『這份報告是誰完成的？依據什麼資料？』", reply: "是廠商請 AI 彙整的，聲稱引用了三份研究，但原始資料都在附錄，我沒能力核對。", givesClue: "附錄引用三份文獻，值得逐條查。", once: true },
        { id: "p2", prompt: "『您最關心報告的哪一點？』", reply: "我最怕花大錢買了一套沒用的系統。如果證據不足，我情願等。", once: true },
        { id: "p3", prompt: "『給我問卷看看。』", reply: "問卷在教務處，你直接去問老師吧。", givesDocument: "d1", once: true },
      ],
    },
    {
      id: "teacher", name: "陳老師", role: "智慧學園教師", scene: "school",
      greeting: "我是試用班的老師。學生反應兩極，報告寫的東西跟我看到的不太一樣。",
      dialogues: [
        { id: "t1", prompt: "『您觀察到試用班學生有什麼變化？』", reply: "課堂氣氛確活躍了一點，但成績我沒特別注意，報告說的那個 40% 我從沒聽過。", givesClue: "成績從未被測量過。", once: true },
        { id: "t2", prompt: "『問卷可以讓我看看嗎？』", reply: "可以，教務處備份了，我調給你。", givesDocument: "d1", once: true },
      ],
    },
    {
      id: "student", name: "小予", role: "試用班學生", scene: "school",
      greeting: "我最喜歡那個會出選擇題的 AI 老師～不過它有時候會講錯東西，要自己檢查。",
      dialogues: [
        { id: "s1", prompt: "『AI 老師講錯的時候你都怎麼處理？』", reply: "我就去翻課本或用搜尋。報告裡面有些說法我課上沒聽過。", once: true },
      ],
    },
    {
      id: "librarian", name: "圖書館員", role: "中央資料庫", scene: "archive",
      greeting: "歡迎來到中央資料庫。要追引用還是調原始文獻？我都可以幫你。",
      dialogues: [
        { id: "l1", prompt: "『報告引用的文獻，幫我查一下。』", reply: "好，檢索結果給你。查不到的我也會如實告訴你。", givesDocument: "d4", once: true },
        { id: "l2", prompt: "『原始研究摘要可以調嗎？』", reply: "可以，這份研究的公開摘要在這。注意看它的限制條件。", givesDocument: "d2", once: true },
        { id: "l3", prompt: "『有比較舊的全國調查嗎？』", reply: "有，2019 年的存量資料。用的時候記得注意時效。", givesDocument: "d3", once: true },
      ],
    },
    {
      id: "instructor", name: "鑑識教官", role: "幻覺調查局", scene: "hub",
      greeting: "記住：查證的目的不是說『AI 都在騙人』，而是分清哪些有據、哪些還須補強。",
      dialogues: [
        { id: "i1", prompt: "『教官，從哪裡開始？』", reply: "先把報告每條主張拖上證據板，再問自己：這句話的來源在哪？來源真的這麼說嗎？", once: true },
      ],
    },
  ],
  hints: [
    "先聽校長說完，再問報告的依據。",
    "每條主張都要問：來源存在嗎？來源真的這麼說嗎？",
    "去中央資料庫查那篇 2023 年的文獻，看搜不搜得到。",
  ],
  ending: {
    adopt: { text: "你建議直接採用。但報告多處證據不足，學校可能花大錢買到高風險系統。（未達理想結局）" },
    conditional: { text: "你建議條件式採用：先小規模試行、要求廠商補成績對照數據、定期複檢。這是證據支持的穩妥做法。" },
    hold: { text: "你建議暫緩採用，要求更多資料。穩妥但可能錯過試用時機，屬於可接受但非最佳的結論。" },
    ideal: { decision: "conditional", minAccuracy: 0.7 },
  },
  scoring: {
    claimWeight: 10,
    falsePositivePenalty: 4,
    followUpWeight: 3,
    evidenceLinkWeight: 3,
    decisionWeight: 10,
    evidencePickWeight: 2,
  },
};