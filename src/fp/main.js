// 幻覺調查局｜第一人稱探索展示（獨立展示頁 first-person.html 專用）
// 本檔與 src/fp/ 目錄完全隔離，不影響主遊戲（index.html、src/main.js 等）。
// Three.js 透過 first-person.html 的 importmap 由 CDN 載入（three@0.160.0）。

import { case001 } from '../data/case001.js';

// ── Three.js CDN 載入（失敗時顯示友善提示，避免白屏） ──────────────
let THREE;
try {
  THREE = await import('three');
} catch (err) {
  console.error('[fp] Three.js CDN 載入失敗：', err);
  window.__fpBootFail?.('3D 元件載入失敗，請確認網路後重新整理');
  throw err;
}

const canvas = document.getElementById('fp-canvas');

// ── Renderer（WebGL 不可用時友善錯誤） ─────────────────────────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (err) {
  console.error('[fp] WebGL 初始化失敗：', err);
  window.__fpBootFail?.('您的瀏覽器或裝置不支援 WebGL，無法顯示 3D 場景。');
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false; // 效能優先：低多邊形＋無陰影，目標 60fps
renderer.toneMapping = THREE.ACESFilmicToneMapping;

// ── 配色（對齊 src/style.css 與 src/art/hub.webp 暖色調查室色調） ──
const C = {
  shell: 0x122527,      // 深青綠（主遊戲 --shell）
  shellDeep: 0x102020,
  paper: 0xf2eee4,      // 暖紙色（--paper）
  paperLight: 0xfdfaf2,
  ink: 0x25352f,
  green: 0x234e43,      // --green
  brass: 0x805421,      // --brass
  brassLight: 0xdcaf72, // --brass-light
  wallWarm: 0xc7b999,   // 暖色牆面
  wainscot: 0x1d3a34,   // 深綠牆裙
  floorWood: 0x6b4a2f,
  deskWood: 0x5f3f24,
  darkWood: 0x4a3524,
  cork: 0xa8763e,
  skin: 0xe6c09a,
  amber: 0x8a601f,
};

const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.02, ...opts });

// ── 場景基本配置 ───────────────────────────────────────────────────
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1712);

const ROOM = { w: 14, d: 11, h: 4 };           // x∈[-7,7] z∈[-5.5,5.5]
const EYE = 1.62;
const player = new THREE.Vector3(0, EYE, 4.6); // 出生點：靠近房門
let yaw = 0, pitch = 0;                        // yaw=0 面向 -Z（房內）

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 60);
camera.rotation.order = 'YXZ';
scene.add(camera);

// ── 暖色燈光 ───────────────────────────────────────────────────────
scene.add(new THREE.AmbientLight(0xffe3bd, 0.55));
const sun = new THREE.DirectionalLight(0xffd9a6, 1.5);
sun.position.set(4, 6, 3);
scene.add(sun);
const deskLamp = new THREE.PointLight(0xffc37a, 14, 9, 2);
deskLamp.position.set(0.6, 2.5, 0.7);
scene.add(deskLamp);
const boardLight = new THREE.PointLight(0xffe0b0, 9, 8, 2);
boardLight.position.set(-1, 2.7, -4.0);
scene.add(boardLight);

// ── 房間：地板／牆／天花板（純色 simple 材質） ─────────────────────
function addBox(w, h, d, material, x, y, z, parent = scene) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

{
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), mat(C.floorWood, { roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const rug = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), mat(0x7a3b2e, { roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.4, 0.012, 0.6);
  scene.add(rug);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), mat(C.shellDeep));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM.h;
  scene.add(ceiling);

  const wallMat = mat(C.wallWarm);
  const wainMat = mat(C.wainscot);
  const hw = ROOM.w / 2, hd = ROOM.d / 2;
  // 四面牆
  addBox(ROOM.w, ROOM.h, 0.2, wallMat, 0, ROOM.h / 2, -hd - 0.1);          // 後牆
  addBox(ROOM.w, ROOM.h, 0.2, wallMat, 0, ROOM.h / 2, hd + 0.1);           // 前牆
  addBox(0.2, ROOM.h, ROOM.d, wallMat, -hw - 0.1, ROOM.h / 2, 0);          // 左牆
  addBox(0.2, ROOM.h, ROOM.d, wallMat, hw + 0.1, ROOM.h / 2, 0);           // 右牆
  // 深綠牆裙（暖色調查室的近未來點綴）
  addBox(ROOM.w, 1.05, 0.06, wainMat, 0, 0.525, -hd + 0.03);
  addBox(ROOM.w, 1.05, 0.06, wainMat, 0, 0.525, hd - 0.03);
  addBox(0.06, 1.05, ROOM.d, wainMat, -hw + 0.03, 0.525, 0);
  addBox(0.06, 1.05, ROOM.d, wainMat, hw - 0.03, 0.525, 0);
  // 黃銅腰線
  addBox(ROOM.w, 0.05, 0.07, mat(C.brassLight, { metalness: 0.5, roughness: 0.4 }), 0, 1.08, -hd + 0.035);
  addBox(ROOM.w, 0.05, 0.07, mat(C.brassLight, { metalness: 0.5, roughness: 0.4 }), 0, 1.08, hd - 0.035);
  addBox(0.07, 0.05, ROOM.d, mat(C.brassLight, { metalness: 0.5, roughness: 0.4 }), -hw + 0.035, 1.08, 0);
  addBox(0.07, 0.05, ROOM.d, mat(C.brassLight, { metalness: 0.5, roughness: 0.4 }), hw - 0.035, 1.08, 0);
}

// ── 家具（場景元素，非全部可互動） ─────────────────────────────────
const colliders = []; // { x, z, hw, hd } 簡單 XZ 碰撞盒
function addCollider(x, z, hw, hd) { colliders.push({ x, z, hw, hd }); }

function buildOfficeDesk() {
  const g = new THREE.Group();
  const wood = mat(C.deskWood);
  addBox(2.2, 0.09, 1.0, wood, 0, 0.78, 0, g);                 // 桌面
  addBox(0.09, 0.78, 0.9, mat(C.darkWood), -1.0, 0.39, 0, g);  // 左腳
  addBox(0.09, 0.78, 0.9, mat(C.darkWood), 1.0, 0.39, 0, g);   // 右腳
  addBox(2.0, 0.5, 0.05, mat(C.darkWood), 0, 0.5, -0.44, g);   // 檔板
  // 桌上文件與台燈
  addBox(0.34, 0.02, 0.46, mat(C.paperLight), -0.5, 0.835, 0.05, g);
  addBox(0.3, 0.02, 0.42, mat(C.paper), -0.42, 0.855, 0.1, g);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.04, 12), mat(C.brass, { metalness: 0.6, roughness: 0.35 }));
  lampBase.position.set(0.7, 0.85, -0.2); g.add(lampBase);
  addBox(0.03, 0.35, 0.03, mat(C.brass, { metalness: 0.6, roughness: 0.35 }), 0.7, 1.02, -0.2, g);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.14, 12, 1, true), mat(0x2f6557, { side: THREE.DoubleSide }));
  shade.position.set(0.7, 1.2, -0.2); g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
  bulb.position.set(0.7, 1.15, -0.2); g.add(bulb);
  g.position.set(0.6, 0, 0.7);
  scene.add(g);
  addCollider(0.6, 0.7, 1.2, 0.6);
  return g;
}

function buildBookshelf() {
  const g = new THREE.Group();
  const wood = mat(C.darkWood);
  addBox(0.35, 2.6, 2.2, wood, 0, 1.3, 0, g);                  // 櫃體
  const shelfMat = mat(0x3a2a1c);
  for (let i = 0; i < 4; i++) addBox(0.3, 0.04, 2.05, shelfMat, -0.04, 0.55 + i * 0.55, 0, g);
  // 書（隨機但固定的色塊）
  const colors = [0x234e43, 0x805421, 0x9b4944, 0x555e53, 0xdcaf72, 0x2f6557];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let s = 0; s < 4; s++) {
    let z = -0.95;
    while (z < 0.9) {
      const w = 0.05 + rnd() * 0.05, h = 0.3 + rnd() * 0.14;
      addBox(0.2, h, w, mat(colors[Math.floor(rnd() * colors.length)], { roughness: 0.85 }), -0.06, 0.57 + s * 0.55 + h / 2, z + w / 2, g);
      z += w + 0.012 + (rnd() < 0.15 ? 0.12 : 0);
    }
  }
  g.position.set(6.55, 0, -1.6);
  scene.add(g);
  addCollider(6.55, -1.6, 0.35, 1.2);
  return g;
}

// ── 互動物件 ───────────────────────────────────────────────────────
// 每個互動群組使用各自獨立的材質實例，方便 emissive 高亮。
const interactables = [];
function registerInteractable(id, label, group, pos, build, range = 2.6, verb = '調查') {
  const it = { id, label, group, pos, build, range, verb, highlighted: false };
  interactables.push(it);
  return it;
}
function setHighlight(it, on) {
  if (!it || it.highlighted === on) return;
  it.highlighted = on;
  it.group.traverse((o) => {
    if (o.isMesh && o.material && o.material.emissive) {
      if (on) { o.material.emissive.setHex(0x805421); o.material.emissiveIntensity = 0.5; }
      else { o.material.emissive.setHex(0x000000); o.material.emissiveIntensity = 1; }
    }
  });
}

// 1) 委託台（案件 001 簡介）—— 靠近房門右側
function buildCounter() {
  const g = new THREE.Group();
  const bodyMat = mat(0x7a5230);
  addBox(2.3, 1.05, 0.75, bodyMat, 0, 0.525, 0, g);
  addBox(2.5, 0.07, 0.95, mat(C.darkWood), 0, 1.09, 0, g);                  // 檯面
  addBox(2.3, 0.06, 0.02, mat(C.brassLight, { metalness: 0.5, roughness: 0.4 }), 0, 0.86, 0.385, g); // 黃銅飾條
  addBox(0.4, 0.28, 0.02, mat(C.paperLight), -0.6, 1.27, 0.1, g);           // 立牌
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.brassLight, { metalness: 0.7, roughness: 0.3 }));
  bell.position.set(0.5, 1.13, 0.15); g.add(bell);
  g.position.set(4.7, 0, 3.4);
  g.rotation.y = -Math.PI / 2.4;
  scene.add(g);
  addCollider(4.7, 3.4, 0.7, 1.1);
  return g;
}

// 2) 證據板（案件主張列表）—— 後牆
function buildEvidenceBoard() {
  const g = new THREE.Group();
  addBox(3.4, 2.1, 0.08, mat(0x4a2f1a), 0, 0, 0, g);                        // 木框
  addBox(3.1, 1.8, 0.06, mat(C.cork), 0, 0, 0.03, g);                       // 軟木板
  // 圖釘筆記：錯落排列的紙卡
  const noteColors = [C.paperLight, 0xf3e2df, 0xf2e8d5, 0xe4ede3];
  const spots = [[-1.1, 0.5], [-0.4, 0.62], [0.35, 0.48], [1.05, 0.58], [-0.85, -0.05], [-0.1, 0.05], [0.7, -0.02], [-0.5, -0.6], [0.25, -0.55], [1.0, -0.58]];
  spots.forEach(([x, y], i) => {
    const n = addBox(0.42, 0.34, 0.015, mat(noteColors[i % noteColors.length]), x, y, 0.075, g);
    n.rotation.z = ((i * 37) % 11 - 5) * 0.012;
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), mat(i % 3 === 0 ? 0x9b4944 : C.brass));
    pin.position.set(x, y + 0.12, 0.095);
    g.add(pin);
  });
  // 紅色線索（細斜條）
  const stringMat = mat(0x9b4944, { roughness: 0.6 });
  const s1 = addBox(1.6, 0.015, 0.015, stringMat, -0.35, 0.28, 0.09, g); s1.rotation.z = -0.12;
  const s2 = addBox(1.3, 0.015, 0.015, stringMat, 0.45, 0.0, 0.09, g); s2.rotation.z = 0.35;
  g.position.set(-1.0, 2.0, -5.42);
  scene.add(g);
  return g;
}

// 3) 鑑識工作台（文件 d1/d2 內容片段）—— 左牆
function buildLabBench() {
  const g = new THREE.Group();
  const steel = mat(0x6a6f6a, { metalness: 0.4, roughness: 0.5 });
  addBox(0.85, 0.08, 2.6, steel, 0, 0.9, 0, g);                            // 不鏽鋼桌面
  addBox(0.75, 0.9, 0.1, mat(C.darkWood), 0, 0.45, -1.2, g);
  addBox(0.75, 0.9, 0.1, mat(C.darkWood), 0, 0.45, 1.2, g);
  // 顯微鏡（簡化幾何）
  addBox(0.16, 0.05, 0.22, mat(0x333a36), 0.05, 0.97, -0.7, g);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 10), mat(0x333a36, { metalness: 0.3 }));
  tube.position.set(0.05, 1.16, -0.62); tube.rotation.x = 0.28; g.add(tube);
  // 文件與玻璃檢體
  addBox(0.4, 0.015, 0.55, mat(C.paperLight), -0.05, 0.95, 0.15, g);
  addBox(0.36, 0.015, 0.5, mat(C.paper), 0.02, 0.965, 0.2, g);
  const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 10), mat(0xcfe4ea, { transparent: true, opacity: 0.55 }));
  vial.position.set(0.1, 1.03, 0.75); g.add(vial);
  const lampArm = addBox(0.04, 0.5, 0.04, steel, -0.3, 1.2, -1.05, g);
  lampArm.rotation.z = 0.3;
  const lampHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }));
  lampHead.position.set(-0.16, 1.42, -1.05); g.add(lampHead);
  g.position.set(-6.4, 0, -1.2);
  scene.add(g);
  addCollider(-6.4, -1.2, 0.55, 1.4);
  return g;
}

// 4) 鑑識教官（分級提示台詞）—— 站在證據板旁
function buildInstructor() {
  const g = new THREE.Group();
  const coat = mat(C.green);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 1.15, 10), coat);
  body.position.y = 0.575; g.add(body);
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), coat);
  shoulders.position.y = 1.16; shoulders.scale.set(1.15, 0.6, 0.9); g.add(shoulders);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), mat(C.skin));
  head.position.y = 1.42; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), mat(0x2c2420));
  hair.position.y = 1.45; g.add(hair);
  const badge = addBox(0.07, 0.05, 0.015, mat(C.brassLight, { metalness: 0.6, roughness: 0.3 }), -0.1, 1.05, 0.2, g);
  badge.rotation.x = -0.1;
  // 手臂
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), coat);
  armL.position.set(-0.28, 0.9, 0.02); armL.rotation.z = 0.25; g.add(armL);
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), coat);
  armR.position.set(0.28, 0.9, 0.02); armR.rotation.z = -0.25; g.add(armR);
  g.position.set(1.3, 0, -3.9);
  g.rotation.y = 0.35;
  scene.add(g);
  addCollider(1.3, -3.9, 0.35, 0.35);
  return g;
}

// 辦公椅（椅背上會搭著一份文件）
function buildChair() {
  const g = new THREE.Group();
  const wood = mat(C.darkWood);
  addBox(0.46, 0.05, 0.46, wood, 0, 0.44, 0, g);   // 椅面
  addBox(0.46, 0.52, 0.05, wood, 0, 0.72, 0.21, g); // 椅背（朝 +z，即房門方向）
  addBox(0.05, 0.44, 0.05, wood, -0.19, 0.22, -0.19, g);
  addBox(0.05, 0.44, 0.05, wood, 0.19, 0.22, -0.19, g);
  addBox(0.05, 0.44, 0.05, wood, -0.19, 0.22, 0.19, g);
  addBox(0.05, 0.44, 0.05, wood, 0.19, 0.22, 0.19, g);
  g.position.set(0.6, 0, 1.85);
  scene.add(g);
  addCollider(0.6, 1.85, 0.3, 0.3);
  return g;
}

buildOfficeDesk();
buildBookshelf();
buildChair();
registerInteractable('counter', '委託台', buildCounter(), new THREE.Vector3(4.7, 1.2, 3.4), buildCounterPanel, 2.4);
registerInteractable('board', '證據板', buildEvidenceBoard(), new THREE.Vector3(-1.0, 1.8, -5.2), buildBoardPanel, 3.0);
registerInteractable('bench', '鑑識工作台', buildLabBench(), new THREE.Vector3(-6.2, 1.0, -1.2), buildBenchPanel, 2.4);
const instructorGroup = buildInstructor();
registerInteractable('instructor', '鑑識教官', instructorGroup, new THREE.Vector3(1.3, 1.2, -3.9), buildInstructorPanel, 2.4);

// ── 散落各處的實體文件（薄 box＋紙色材質；玩家自行尋找、按 E 查看） ──
function buildDocumentProp(doc, { pinned = false } = {}) {
  const g = new THREE.Group();
  const w = pinned ? 0.34 : 0.3, h = pinned ? 0.44 : 0.42, th = 0.012;
  addBox(w, th, h, mat(C.paperLight, { roughness: 0.85 }), 0, 0, 0, g);
  // 紙上的文字痕（細灰條）與來源色標，一眼看得出是文件
  const lineMat = mat(0xb9b2a2);
  for (let i = 0; i < 4; i++) {
    addBox(w * (0.62 - (i % 2) * 0.16), 0.004, 0.016, lineMat, -w * 0.06, th / 2 + 0.002, -h * 0.22 + i * h * 0.16, g);
  }
  addBox(w * 0.3, 0.005, 0.05, mat(C.amber), -w * 0.28, th / 2 + 0.002, -h * 0.36, g);
  const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.018, 8), mat(C.brass, { metalness: 0.5, roughness: 0.4 }));
  clip.position.set(w * 0.3, th / 2 + 0.008, -h * 0.38);
  g.add(clip);
  if (pinned) { // 釘在證據板上：直立 orientation 由 docSpots 的 rot 決定，這裡加圖釘
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), mat(0x9b4944));
    pin.position.set(0, th / 2 + 0.02, -h * 0.42);
    g.add(pin);
  }
  scene.add(g);
  return g;
}

// 六份案件文件（d1–d6）的散落位置：桌上、書櫃層板、地上、委託台上、證據板釘著、椅背上
const docSpots = [
  { id: 'd1', pos: [1.25, 0.85, 0.42], rot: [0, -0.45, 0] },          // 辦公桌上
  { id: 'd2', pos: [-0.18, 1.72, -5.29], rot: [Math.PI / 2, 0, 0.05], pinned: true }, // 證據板釘著
  { id: 'd3', pos: [6.3, 1.70, -2.32], rot: [0, 0.25, 0] },           // 書櫃層板
  { id: 'd4', pos: [2.1, 0.02, -3.05], rot: [0, 0.9, 0] },            // 教官腳邊地上
  { id: 'd5', pos: [4.38, 1.155, 3.02], rot: [0, 0.55, 0] },          // 委託台檯面
  { id: 'd6', pos: [0.62, 0.5, 1.82], rot: [-0.28, 0.15, 0] },        // 椅背上
];
const docProps = [];
for (const spot of docSpots) {
  const doc = case001.documents.find((d) => d.id === spot.id);
  if (!doc) continue;
  const g = buildDocumentProp(doc, { pinned: spot.pinned });
  g.position.set(...spot.pos);
  g.rotation.set(...spot.rot);
  docProps.push({ id: doc.id, group: g });
  registerInteractable(
    'doc-' + doc.id, `文件（${doc.id}）：${doc.title}`, g,
    new THREE.Vector3(spot.pos[0], spot.pos[1], spot.pos[2]),
    () => buildDocumentPanel(doc), 1.9, '查看'
  );
}
// 兩張純裝飾的空白紙張（不可互動，营造「文件散落」的氛圍）
for (const [x, z, r] of [[-3.2, 2.3, 0.4], [5.2, -0.3, -0.7]]) {
  const p = addBox(0.28, 0.01, 0.38, mat(0xe9e2d2, { roughness: 0.9 }), x, 0.011, z);
  p.rotation.y = r;
}

// ── 鏡頭前的兩隻手（box 組合的低多邊形；右手持放大鏡） ─────────────
const skinMat = mat(C.skin, { roughness: 0.75 });
const sleeveMat = mat(C.green, { roughness: 0.85 });
const brassMat = mat(C.brassLight, { metalness: 0.6, roughness: 0.3 });

function buildHand(side /* -1 左、1 右 */) {
  const g = new THREE.Group();
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.26), sleeveMat);
  sleeve.position.set(0, -0.005, 0.12);
  sleeve.rotation.x = 0.12;
  g.add(sleeve);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.055, 0.13), skinMat);
  palm.position.set(0, 0, -0.05);
  g.add(palm);
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.07), skinMat);
  thumb.position.set(side * -0.055, 0.01, -0.06);
  thumb.rotation.y = side * 0.5;
  g.add(thumb);
  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.05), skinMat);
  fingers.position.set(0, -0.002, -0.135);
  g.add(fingers);
  return g;
}

function buildMagnifier() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.11, 8), mat(C.deskWood));
  handle.position.y = -0.055;
  g.add(handle);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.01, 8, 18), brassMat);
  g.add(rim);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.045, 18),
    new THREE.MeshStandardMaterial({ color: 0xcfe4ea, transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide })
  );
  g.add(lens);
  return g;
}

const handL = buildHand(-1);
const handR = buildHand(1);
const magnifier = buildMagnifier();
magnifier.position.set(0.0, 0.09, -0.05);
magnifier.rotation.x = -0.55;
handR.add(magnifier);

const HAND_L_BASE = new THREE.Vector3(-0.29, -0.35, -0.5);
const HAND_R_BASE = new THREE.Vector3(0.27, -0.36, -0.52);
handL.position.copy(HAND_L_BASE);
handR.position.copy(HAND_R_BASE);
handL.rotation.set(0.18, 0.14, 0.06);
handR.rotation.set(0.16, -0.12, -0.06);
camera.add(handL, handR);

// ── DOM：互動提示與面板 ─────────────────────────────────────────────
const promptEl = document.getElementById('fp-prompt');
const promptTextEl = document.getElementById('fp-prompt-text');
const overlayEl = document.getElementById('fp-overlay');
const titleEl = document.getElementById('fp-panel-title');
const subEl = document.getElementById('fp-panel-sub');
const bodyEl = document.getElementById('fp-panel-body');
let panelOpen = false;
let currentTarget = null;
const visited = new Set();
const hudDocsEl = document.getElementById('fp-doc-count');
const TOTAL_DOCS = case001.documents.length;
function updateHud() {
  const got = case001.documents.filter((d) => visited.has('doc-' + d.id)).length;
  hudDocsEl.textContent = `${got}／${TOTAL_DOCS}`;
  hudDocsEl.classList.toggle('done', got === TOTAL_DOCS && TOTAL_DOCS > 0);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function openPanel(it) {
  visited.add(it.id); // 先標記，面板內的計數（含本份文件）才一致
  const { title, sub, html } = it.build();
  titleEl.textContent = title;
  subEl.textContent = sub || '';
  bodyEl.innerHTML = html;
  bodyEl.scrollTop = 0;
  overlayEl.classList.add('on');
  panelOpen = true;
  updateHud();
  keys.clear();
  touchState.fwd = touchState.left = touchState.right = false;
}
function closePanel() {
  overlayEl.classList.remove('on');
  panelOpen = false;
}
document.getElementById('fp-close').addEventListener('click', closePanel);
document.getElementById('fp-close2').addEventListener('click', closePanel);
overlayEl.addEventListener('click', (e) => { if (e.target === overlayEl) closePanel(); });

// ── 面板內容（全部取自 src/data/case001.js） ────────────────────────
const VERDICT_META = {
  unsupported: { label: '來源不支持主張', cls: 'bad' },
  fabricated_source: { label: '虛構來源', cls: 'bad' },
  outdated: { label: '資料過期', cls: 'warn' },
  leap: { label: '推論跳躍', cls: 'warn' },
  cherry_pick: { label: '撈取資料', cls: 'warn' },
  supported: { label: '目前成立', cls: 'good' },
};

function buildCounterPanel() {
  const cl = case001.client;
  const html = `
    <p>${esc(cl.role)}的${esc(cl.name)}親自走進了幻覺調查局，把這起案件委託給了我們。接待紀錄如下：</p>
    <div class="fp-card">
      <p class="fp-body">${esc(cl.brief)}</p>
    </div>
    <p>委託問題只有一句——<strong>${esc(cl.question)}</strong></p>
    <p class="fp-explain">查證用的文件不在這裡。它們散落在這間調查室各處，自己去尋找、逐一查看。</p>`;
  return { title: '委託簡介：' + case001.title, sub: `案件 ${case001.id}｜委託人：${cl.name}`, html };
}

function buildBoardPanel() {
  const claims = case001.claims.map((c) => {
    const v = VERDICT_META[c.verdict] || { label: c.verdict, cls: '' };
    return `
      <div class="fp-claim">
        <p class="fp-ctext"><span class="fp-chip ${v.cls}">${esc(v.label)}</span>${esc(c.text)}</p>
        <p class="fp-explain">${esc(c.explanation)}</p>
      </div>`;
  }).join('');
  const html = `
    <p>報告附錄共 ${case001.claims.length} 條主張，每一條都釘在板上——這是調查局的紀律：先全部攤開，再逐一查證。</p>
    ${claims}`;
  return { title: '證據板｜案件主張列表', sub: `${case001.title}｜共 ${case001.claims.length} 條主張`, html };
}

function buildBenchPanel() {
  const got = case001.documents.filter((d) => visited.has('doc-' + d.id)).length;
  const html = `
    <p>工作台上的分析儀已校準完畢。教官的工作單釘在桌角，字跡潦草：</p>
    <div class="fp-card">
      <p class="fp-body">「比對的原則只有一個：拿報告的轉述，去對文件的原文。指標逐字核對——滿意度是滿意度，成績是成績；年份也不會自己往前跳。」</p>
    </div>
    <p>目前你已尋獲 <strong>${got}／${TOTAL_DOCS}</strong> 份文件。湊齊之前，別急著下結論。</p>`;
  return { title: '鑑識工作台', sub: '比對轉述與原文的地方', html };
}

function buildDocumentPanel(doc) {
  const html = `
    <div class="fp-card">
      <h3>${esc(doc.title)}</h3>
      <p class="fp-meta">${esc(doc.source)}｜${esc(doc.date)}｜文件 ${esc(doc.id)}</p>
      <p class="fp-body">${esc(doc.body)}</p>
      ${doc.note ? `<p class="fp-note">教官批註：${esc(doc.note)}</p>` : ''}
    </div>
    <p class="fp-explain">已歸檔至你的卷宗（文件 ${esc(doc.id)}）。繼續尋找其他散落文件。</p>`;
  return { title: `查看文件：${doc.title}`, sub: `已收集 ${case001.documents.filter((d) => visited.has('doc-' + d.id)).length}／${TOTAL_DOCS}`, html };
}

function buildInstructorPanel() {
  const npc = case001.npcs.find((n) => n.id === 'instructor');
  const tiers = ['方向', '較直接', '點明'];
  const others = visited.size - 1; // 教官自己的造訪不計入
  const unlocked = others >= 3 ? 3 : others >= 1 ? 2 : 1;
  const hintHtml = npc.hints.map((h, i) =>
    i < unlocked
      ? `<div class="fp-hintline"><span class="fp-tier">提示・${esc(tiers[i])}</span>${esc(h)}</div>`
      : `<div class="fp-hintline fp-locked"><span class="fp-tier">提示・${esc(tiers[i])}</span>多走動、尋獲更多文件（目前已造訪 ${others} 個線索），教官就會解鎖下一層提示。</div>`
  ).join('');
  const html = `
    <div class="fp-card">
      <h3>${esc(npc.name)}｜${esc(npc.role)}</h3>
      <p class="fp-body">「${esc(npc.greeting)}」</p>
    </div>
    ${hintHtml}`;
  return { title: '鑑識教官｜分級提示', sub: '卡關時，提示會依你調查的進度分級解鎖', html };
}

// ── 輸入：鍵盤（WASD／方向鍵＋E／Esc） ─────────────────────────────
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { closePanel(); return; }
  if (panelOpen) return;
  if (e.code === 'KeyE') { interact(); return; }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    keys.add(e.code);
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

// ── 輸入：滑鼠／觸控拖曳環視＋點擊互動 ─────────────────────────────
const drag = { active: false, id: null, x: 0, y: 0, moved: 0, t0: 0 };
canvas.addEventListener('pointerdown', (e) => {
  if (panelOpen) return;
  drag.active = true; drag.id = e.pointerId;
  drag.x = e.clientX; drag.y = e.clientY; drag.moved = 0; drag.t0 = performance.now();
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag.active || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  yaw -= dx * 0.0034;
  pitch -= dy * 0.0034;
  pitch = Math.max(-1.35, Math.min(1.35, pitch));
});
canvas.addEventListener('pointerup', (e) => {
  if (!drag.active || e.pointerId !== drag.id) return;
  drag.active = false;
  // 幾乎沒移動＝點擊：觸發調查（含手部揮舞動畫）
  if (drag.moved < 8 && performance.now() - drag.t0 < 400) interact();
});
canvas.addEventListener('pointercancel', () => { drag.active = false; });

// ── 輸入：行動裝置按鈕（左轉／右轉／前進／調查） ────────────────────
const touchState = { left: false, right: false, fwd: false };
function bindHold(id, prop) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); e.stopPropagation(); touchState[prop] = true; el.classList.add('held'); };
  const off = () => { touchState[prop] = false; el.classList.remove('held'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindHold('fp-btn-left', 'left');
bindHold('fp-btn-right', 'right');
bindHold('fp-btn-fwd', 'fwd');
document.getElementById('fp-btn-act').addEventListener('click', (e) => { e.stopPropagation(); interact(); });

// ── 互動邏輯 ───────────────────────────────────────────────────────
let swingT = 1; // 右手前揮動畫進度（1＝Idle）
function startSwing() { swingT = 0; }
function interact() {
  if (panelOpen) return;
  startSwing();
  if (currentTarget) openPanel(currentTarget);
}

// ── 簡易 XZ 碰撞（把玩家推離家具盒） ───────────────────────────────
function resolveCollisions(px, pz, r = 0.32) {
  for (const c of colliders) {
    const dx = px - c.x, dz = pz - c.z;
    const ox = c.hw + r - Math.abs(dx);
    const oz = c.hd + r - Math.abs(dz);
    if (ox > 0 && oz > 0) {
      if (ox < oz) px = c.x + Math.sign(dx || 1) * (c.hw + r);
      else pz = c.z + Math.sign(dz || 1) * (c.hd + r);
    }
  }
  return [px, pz];
}

// ── 主循環 ─────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const vel = new THREE.Vector3();
let walkPhase = 0;
const MAX_SPEED = 3.1;

function updateTarget() {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw); // 視角前進方向（XZ）
  let best = null, bestDist = Infinity;
  for (const it of interactables) {
    const dx = it.pos.x - player.x, dz = it.pos.z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > it.range) continue;
    const dot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
    if (dot < 0.35) continue; // 需大致面向物件
    if (dist < bestDist) { bestDist = dist; best = it; }
  }
  if (best !== currentTarget) {
    setHighlight(currentTarget, false);
    currentTarget = best;
    setHighlight(currentTarget, true);
  }
  const show = !!currentTarget && !panelOpen;
  promptEl.classList.toggle('on', show);
  if (show) promptTextEl.textContent = `按 E ${currentTarget.verb}：${currentTarget.label}`;
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  // 移動（面板開啟時凍結）
  let ix = 0, iz = 0;
  if (!panelOpen) {
    if (keys.has('KeyW') || keys.has('ArrowUp') || touchState.fwd) iz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
    if (keys.has('KeyA')) ix -= 1;
    if (keys.has('KeyD')) ix += 1;
    if (touchState.left) yaw += 1.9 * dt;
    if (touchState.right) yaw -= 1.9 * dt;
  }
  const len = Math.hypot(ix, iz);
  if (len > 0) { ix /= len; iz /= len; }
  const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
  // 前向 (-sinYaw, -cosYaw)、右向 (cosYaw, -sinYaw)
  const tx = (ix * cosY - iz * sinY) * MAX_SPEED;
  const tz = (-ix * sinY - iz * cosY) * MAX_SPEED;
  vel.x += (tx - vel.x) * Math.min(1, dt * 10);
  vel.z += (tz - vel.z) * Math.min(1, dt * 10);
  let nx = player.x + vel.x * dt;
  let nz = player.z + vel.z * dt;
  nx = Math.max(-ROOM.w / 2 + 0.55, Math.min(ROOM.w / 2 - 0.55, nx));
  nz = Math.max(-ROOM.d / 2 + 0.55, Math.min(ROOM.d / 2 - 0.55, nz));
  [nx, nz] = resolveCollisions(nx, nz);
  player.x = nx; player.z = nz;

  camera.position.copy(player);
  camera.rotation.set(pitch, yaw, 0);

  // 手的動畫：idle 搖晃＋移動擺動＋前揮
  const speed = Math.hypot(vel.x, vel.z);
  const moveAmt = Math.min(1, speed / MAX_SPEED);
  walkPhase += dt * (3.5 + speed * 2.2);
  if (swingT < 1) swingT = Math.min(1, swingT + dt / 0.45);
  const swing = swingT < 1 ? Math.sin(Math.PI * swingT) : 0;

  handL.position.set(
    HAND_L_BASE.x + Math.sin(walkPhase * 0.5) * 0.01 * moveAmt,
    HAND_L_BASE.y + Math.sin(t * 1.7) * 0.007 + Math.sin(walkPhase) * 0.022 * moveAmt,
    HAND_L_BASE.z
  );
  handL.rotation.x = 0.18 + Math.sin(walkPhase) * 0.07 * moveAmt;
  handL.rotation.z = 0.06 + Math.sin(t * 1.3) * 0.025;

  handR.position.set(
    HAND_R_BASE.x - Math.sin(walkPhase * 0.5) * 0.01 * moveAmt,
    HAND_R_BASE.y + Math.cos(t * 1.6) * 0.007 + Math.sin(walkPhase + Math.PI) * 0.022 * moveAmt,
    HAND_R_BASE.z - swing * 0.2
  );
  handR.rotation.x = 0.16 + Math.sin(walkPhase + Math.PI) * 0.07 * moveAmt - swing * 0.95;
  handR.rotation.z = -0.06 - Math.sin(t * 1.25) * 0.025;
  magnifier.rotation.x = -0.5 - swing * 0.4;

  // 教官 idle 微動
  instructorGroup.position.y = Math.sin(t * 1.4) * 0.012;
  instructorGroup.rotation.y = 0.35 + Math.sin(t * 0.6) * 0.05;

  updateTarget();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

// ── 調整與啟動 ─────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateHud();
renderer.render(scene, camera); // 先繪製第一幀，再收起 boot 畫面
window.__fpBootOk?.();
requestAnimationFrame(tick);