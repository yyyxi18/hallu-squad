// src/ui/stage-flavors.js — 場景熱點風味面板（Phase B）
// 熱點內容依案件而異：文件實際由 NPC 對話給出（givesDocument），
// 熱點面板負責主題定位與指引（該問誰、該注意什麼），不直接給出文件。
// 文案內提到的 NPC 姓名／編號與各案件資料一致；案件內容變更時須同步更新。

/** id → { title, html }；html 為靜字面（無使用者輸入），沿用面板 innerHTML 模式 */
export const STAGE_FLAVORS = {
  /* ── case002 城市新聞社（news）── */
  'editorial-desk': {
    title: '中央編輯臺',
    html: `<p class="doc-para">編輯臺上放著待發的 AI 快訊草稿，標題是「河岸步道全線封閉七天」。草稿由作業檯 AI 自記者採訪素材摘出，標題此後沒有人手改過。</p>
<p class="doc-note">→ 草稿的來源與改稿條件，問主編高宛真；原始訪談逐字稿，問記者許立行。</p>`,
  },
  'news-bulletin': {
    title: '新聞稿公布欄',
    html: `<p class="doc-para">公布欄貼著 2024 年的舊報導「全線封閉七天」，旁邊是這次的 AI 草稿。兩個「全線封閉」指的是不同年份的工程——舊報導的工期確實是七天。</p>
<p class="doc-note">→ 舊報導與歷史快訊，問查證編輯葉思妤。</p>`,
  },
  'media-cabinet': {
    title: '媒體檔案櫃',
    html: `<p class="doc-para">後牆的媒體檔案櫃存著新聞社的歷史紀錄：2024 年河岸步道整建完工時，準時的歷史快訊也在這裡。</p>
<p class="doc-note">→ 歷史快訊「整建完工」，問葉思妤。</p>`,
  },

  /* ── case003 科技企業大樓（tech）── */
  'product-display': {
    title: '產品展示臺',
    html: `<p class="doc-para">展示臺陳列星芸物流今年試行的 AI 排程系統。系統上線後，報告裡的準時率曲線便開始變化——但上線時間點之外，同期還有其他變更。</p>
<p class="doc-note">→ 系統導入的對外說法，問公關代表梁安琪；廠商測試報告，問數據分析師沈宜庭。</p>`,
  },
  'analytics-screen': {
    title: '分析報表螢幕',
    html: `<p class="doc-para">大螢幕顯示導入 AI 前後的準時率對照圖（80% → 96%）。讀圖時請留意數字的口徑：起點與終點各是多少、增加了幾個「百分點」，與「相對增幅」是不同的算法。</p>
<p class="doc-note">→ 圖背後的配送原表，問沈宜庭；《AI 排程試行研究》摘要，問研究員鄭子衡。</p>`,
  },
  'research-desk': {
    title: '研究員工作區',
    html: `<p class="doc-para">工作區桌上放著《AI 排程試行研究》摘要與試行期間的同步變更紀錄。摘要與變更紀錄要對著讀——期間的一項人事變更，可能影響結果解讀。</p>
<p class="doc-note">→ 研究摘要與變更紀錄，問研究員鄭子衡。</p>`,
  },

  /* ── case004 中央資料庫．操作區（archive-case004）── */
  'reading-table': {
    title: '雙人閱覽桌',
    html: `<p class="doc-para">閱覽桌上攤著兩份論文：研究 A 與研究 B。兩份 AI 摘要看起來互相矛盾，但兩篇全文可能都成立——參與者、介入方式、測量時點、評量指標，也許根本不同。</p>
<p class="doc-note">→ 先向王紹寧、林郁珊分別取得兩篇全文，再回來逐欄比較四個維度。</p>`,
  },
  'journal-shelf': {
    title: '期刊版本架',
    html: `<p class="doc-para">版本架上是同一篇論文的 preprint 與正式版。兩個版本的數據與結論可能有差異——引用前，先確認自己讀的是哪一個版本。</p>
<p class="doc-note">→ 版本差異與出版時程，問期刊編輯周文琪。</p>`,
  },

  /* ── case005 城市管理中心（city）── */
  'meeting-table': {
    title: '會議室長桌',
    html: `<p class="doc-para">會議室中央的長桌上，放著局長要簽字的 AI 政策簡報：「晚間乘車人次下降 50%，可見需求減半，縮減班次是順應需求的決定。」</p>
<p class="doc-note">→ 簡報的產製過程與摘要紀錄，問政策分析師蔡柏翔。</p>`,
  },
  'stats-screen': {
    title: '公開統計螢幕｜東區 17 路晚間乘車統計',
    html: `<p class="doc-para">2026 年 9 月（施工前）：晚間乘車人次 1,200；晚間班次 60 班；每班乘車人次 20。</p>
<p class="doc-para">2026 年 10 月（施工月，部分減班）：晚間乘車人次 600；晚間班次 30 班；每班乘車人次 20。</p>
<p class="doc-para">2026 年 11 月（恢復班次後）：晚間乘車人次 1,140；晚間班次 60 班；每班乘車人次 19。</p>
<p class="doc-note">註記：本表每月 5 日更新；乘車人次口徑為晚間 18:00–24:00 之電子票證乘車筆數；班次欄來自行車排班紀錄。<br>→ 正式原表文件，向公開資料管理員范以柔調閱。</p>`,
  },
  'policy-cabinet': {
    title: '政策檔案櫃',
    html: `<p class="doc-para">右側的政策檔案櫃存著減班通告與相關公文——施工月的減班安排就在其中。</p>
<p class="doc-note">→ 施工期間減班通告，向公開資料管理員范以柔調閱。</p>`,
  },
  'feedback-desk': {
    title: '意見收件桌',
    html: `<p class="doc-para">會議室外的意見收件桌堆著市民陳情書：有人把減班歸咎於施工，已遞交意見；也有夜班通勤者另有不同的聲音。</p>
<p class="doc-note">→ 市民轉乘紀錄，問市民代表洪美玲。</p>`,
  },
};

/** 開啟熱點風味面板；id 不存在時靜默忽略（開發中提示）。 */
export function openStageFlavor(id) {
  const flavor = STAGE_FLAVORS[id];
  if (!flavor) return;
  const app = document.getElementById('app');
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <section class="panel" role="dialog" aria-label="${flavor.title}">
      <header class="panel-head"><h2>${flavor.title}</h2></header>
      <div class="panel-body">${flavor.html}</div>
    </section>`;
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  const btn = document.createElement('button');
  btn.className = 'btn ghost panel-close';
  btn.textContent = '✕ 關閉';
  btn.addEventListener('click', () => overlay.remove());
  overlay.querySelector('.panel-head').append(btn);
  app.append(overlay);
}