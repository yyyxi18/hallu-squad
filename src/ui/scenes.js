import { SCENES } from '../engine/state.js';

function hotspot(id, label, x, y, activate) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hotspot';
  button.dataset.id = id;
  button.style.setProperty('--x', x + '%');
  button.style.setProperty('--y', y + '%');
  const marker = document.createElement('span');
  marker.className = 'hotspot-marker';
  marker.setAttribute('aria-hidden', 'true');
  const name = document.createElement('span');
  name.textContent = label;
  button.append(marker, name);
  button.addEventListener('click', activate);
  return button;
}

export function renderScene(ctx) {
  const scene = ctx.state.scene;
  const stage = document.createElement('section');
  stage.className = 'stage stage-' + scene;
  stage.setAttribute('aria-label', SCENES[scene] + '場景');

  const image = document.createElement('img');
  image.className = 'scene-art';
  image.alt = '';
  image.src = 'src/art/' + scene + '.webp';
  image.draggable = false;
  stage.append(image);

  if (scene === 'hub') {
    stage.append(
      hotspot('commission', '案件簡報', 40, 62, ctx.showBriefing),
      hotspot('workbench', 'AI 評估報告', 54, 74, ctx.openReport),
      hotspot('evidence-board', '證據板', 76, 37, ctx.gotoBoard),
      hotspot('instructor', '鑑識教官', 32, 51, () => ctx.talkTo('instructor')),
      hotspot('roundtable', '四人圓桌訪談', 58, 28, ctx.openInterview),
      hotspot('report-lab', 'AI 報告模擬 Lab', 18, 30, ctx.openReportLab),
    );
  } else if (scene === 'school') {
    stage.append(
      hotspot('principal', '林校長', 70, 45, () => ctx.talkTo('principal')),
      hotspot('teacher', '陳老師', 43, 36, () => ctx.talkTo('teacher')),
      hotspot('student', '小予', 24, 64, () => ctx.talkTo('student')),
      hotspot('whiteboard', 'AI 評估報告', 68, 68, ctx.openReport),
    );
  } else {
    stage.append(
      hotspot('librarian', '圖書館員', 46, 54, () => ctx.talkTo('librarian')),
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
