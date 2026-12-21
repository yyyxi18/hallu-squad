import { SCENES } from '../engine/state.js';

/** 案件可自帶場景清單與名稱（caseData.scenes）；未定義時用全域 SCENES（case001）。 */
function sceneMeta(ctx) {
  return (ctx.caseData && ctx.caseData.scenes) || SCENES;
}

function hotspot(id, label, x, y, activate) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hotspot';
  button.dataset.id = id;
  button.style.setProperty('--x', x + '%');
  button.style.setProperty('--y', y + '%');
  button.style.setProperty('--dx', x - 50);
  button.style.setProperty('--dy', y - 50);
  const marker = document.createElement('span');
  marker.className = 'hotspot-marker';
  marker.setAttribute('aria-hidden', 'true');
  const name = document.createElement('span');
  name.textContent = label;
  button.append(marker, name);
  button.addEventListener('click', activate);
  return button;
}

/** 已知 NPC 的固定站位；其他 NPC 依順序取預設站位（多案件支援：NPC 由案件資料決定） */
const NPC_POSITIONS = {
  instructor: [32, 51],
  principal: [70, 45], teacher: [43, 36], student: [24, 64],
  librarian: [46, 54],
};
const NPC_FALLBACK_POSITIONS = [
  [24, 60], [46, 40], [68, 55], [35, 35], [58, 62], [20, 42], [40, 70], [62, 38],
];

/**
 * 案件可自帶 npc.pos（[x%, y%]）指定熱點位置；未指定時用 id 對照表，
 * 再沒有就用備援座標。廚房角色的 pos 以背景圖中的站位為準。
 */
function npcHotspots(ctx, scene) {
  const npcs = (ctx.caseData && ctx.caseData.npcs) || [];
  const inScene = npcs.filter((n) => n.scene === scene);
  return inScene.map((npc, i) => {
    const [x, y] = Array.isArray(npc.pos) ? npc.pos
      : (NPC_POSITIONS[npc.id] || NPC_FALLBACK_POSITIONS[i % NPC_FALLBACK_POSITIONS.length]);
    return hotspot(npc.id, npc.name, x, y, () => ctx.talkTo(npc.id));
  });
}

export function renderScene(ctx) {
  const scenes = sceneMeta(ctx);
  // 存檔的場景不在目前案件的場景清單時（例如換案件），回到調查局。
  const scene = scenes[ctx.state.scene] ? ctx.state.scene : 'hub';
  const stage = document.createElement('section');
  stage.className = 'stage stage-' + scene;
  stage.setAttribute('aria-label', (scenes[scene] || scene) + '場景');

  const image = document.createElement('img');
  image.className = 'scene-art';
  image.alt = '';
  const art = scene === 'canteen' ? 'canteen-v2' : scene;
  image.src = 'src/art/' + art + '.webp';
  image.draggable = false;
  stage.append(image);

  const castSize = ((ctx.caseData && ctx.caseData.npcs) || []).length;
  if (scene === 'hub') {
    stage.append(
      hotspot('commission', '案件簡報', 40, 62, ctx.showBriefing),
      hotspot('workbench', 'AI 評估報告', 54, 74, ctx.openReport),
      hotspot('evidence-board', '證據板', 76, 37, ctx.gotoBoard),
      ...npcHotspots(ctx, 'hub'),
      hotspot('roundtable', castSize === 4 ? '四人圓桌訪談' : '圓桌訪談', 58, 28, ctx.openInterview),
      hotspot('report-lab', 'AI 報告模擬 Lab', 18, 30, ctx.openReportLab),
      hotspot('forensic-tools', '鑑識工作臺', 64, 58, ctx.openTools),
    );
  } else if (scene === 'canteen') {
    // case006 學園中央廚房：與主廚、膳食組教師對話；公布欄貼著廠商的 AI 評估報告。
    stage.append(
      ...npcHotspots(ctx, 'canteen'),
      hotspot('notice-board', 'AI 評估報告公布欄', 80, 33, ctx.openReport),
    );
  } else if (scene === 'school') {
    stage.append(
      ...npcHotspots(ctx, 'school'),
      hotspot('whiteboard', 'AI 評估報告', 68, 68, ctx.openReport),
    );
  } else {
    stage.append(
      ...npcHotspots(ctx, 'archive'),
      hotspot('terminal', '搜尋終端機', 73, 68, ctx.openTerminal),
      hotspot('shelves', '書架', 25, 41, ctx.shelfFlavor),
    );
  }

  const hint = document.createElement('p');
  hint.className = 'stage-hint';
  hint.textContent = '點擊標記，查看物件或與角色對話';
  stage.append(hint);
  return stage;
}
