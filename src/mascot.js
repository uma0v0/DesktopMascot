import * as THREE from 'three';
import { MMDLoader } from 'three/examples/jsm/loaders/MMDLoader.js';
import { MMDPhysics } from 'three/examples/jsm/animation/MMDPhysics.js';
import { MMDAnimationHelper } from 'three/examples/jsm/animation/MMDAnimationHelper.js';
import { CCDIKSolver } from 'three/examples/jsm/animation/CCDIKSolver.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';

import { createTalk } from './talk.js';
import { loadVRM } from './vrm.js';

const api = window.api, canvas = document.getElementById('c');
let S, paused = false;

// ---- 描画の準備 ----
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' });
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.localClippingEnabled = true;
const outline = new OutlineEffect(renderer, { defaultThickness: 0.002 });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 1, 1000);
const ambient = new THREE.AmbientLight(0xffffff, 1), key = new THREE.DirectionalLight(0xffffff, 1);
key.position.set(-1, 1.2, 2);
// 影を落とすためだけのライト。明るさには影響しない
const sun = new THREE.DirectionalLight(0xffffff, 0.0001);
sun.castShadow = true; sun.shadow.mapSize.set(512, 512); sun.shadow.blurSamples = 16; sun.shadow.bias = -0.0005;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ depthWrite: false }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = -1;
floor.material.userData.outlineParameters = { visible: false };
// 座っている縁（タスクバーやウィンドウ）の代わりになる見えない板。腰の後ろに垂れたものを隠し、足は手前に残す
const ledge = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ colorWrite: false }));
ledge.renderOrder = -2; ledge.visible = false; ledge.material.userData.outlineParameters = { visible: false };
// 髪など頭に付いたものは、体の前に垂れていても縁より下を描かない
const hairClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
// 寝そべっているときだけ、体の軸より手前にある髪は縁の前へ垂らす。服は縁より下を描かない
const hairFront = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1e6), clothClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6);
// スカートの中に着ている物。座っている間、縁より下で、ももの付け根に近い所は縁に隠れたことにする
const innerClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e6), innerFront = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1e6);
scene.add(ambient, key, sun, sun.target, floor, ledge);

let avatar = null; // VRMのときだけ入る
let mesh, H = 20, bones = {}, rest, saved, ik, grant, physics, mixer, dance, danceOn = true, danceBack = false, calm = false, clipMorphs = new Set();
// 画面上の配置。anchorは足元の中央（画面全体の座標）、curは表示中の身長
let viewW = 1, viewH = 1, cur = 0, backed = 0, backedAt = 0, footPx = 0, seatPx = 0, seatY = 0, seatBase = 0, anchor = { x: 0, y: 0 }, area;
const box = { x: 0, y: 0 };

function setupCamera() {
  const span = H * 1.32, tilt = THREE.MathUtils.degToRad(9), mid = H * 0.54;
  const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.set(0, mid + Math.sin(tilt) * dist, Math.cos(tilt) * dist);
  camera.aspect = 1.5 / 1.32; camera.near = dist * 0.3; camera.far = dist * 3;
  camera.lookAt(0, mid, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
const projY = (y) => (1 - new THREE.Vector3(0, y, 0).project(camera).y) / 2 * viewH;
function layout(now, force) {
  viewW = Math.round(cur * 1.5); viewH = Math.round(cur * 1.32);
  footPx = projY(0); seatPx = projY(seatY);
  // 大きさが変わっている間は引き伸ばして表示し、落ち着いたら描画の細かさを合わせる
  if (force || (backed !== cur && now - backedAt > 140)) {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, 2600 / viewW)); renderer.setSize(viewW, viewH, false);
    backed = cur; backedAt = now;
  }
  canvas.style.width = viewW + 'px'; canvas.style.height = viewH + 'px';
}
function place() {
  box.x = anchor.x - area.win.x - viewW / 2; box.y = anchor.y - area.win.y - footPx;
  canvas.style.transform = `translate(${box.x}px,${box.y}px)`;
}
// モデルごとの微調整。-1〜1で、0なら自動で決めた値のまま
const T = (k) => S.tune?.[k] || 0;
let floorOpacity = 0, mode = 'stand';
function applyState() {
  const onFloor = S.shadow === 'both' || S.shadow === 'floor', onBack = S.shadow === 'both' || S.shadow === 'back' || (S.shadow === 'floor' && mode === 'sit');
  // VRMの材質は、光の足し方がMMDと違う
  ambient.intensity = (avatar ? 0.9 : 3) * S.brightness; key.intensity = (avatar ? 2.5 : 3) * S.brightness;
  if (avatar) for (const m of mesh.material) if (m.isOutline) m.visible = S.outline;
  const a = THREE.MathUtils.degToRad(S.shadowAngle); // 影の伸びる向き（0=右、90=手前）
  floor.visible = onFloor; sun.castShadow = onFloor;
  floorOpacity = S.shadowOpacity * 0.85;
  const lean = 0.04 + S.shadowDistance * 0.36;
  sun.position.set(-Math.cos(a) * lean * H * 2, H * 2, -Math.sin(a) * lean * H * 2);
  sun.target.position.set(0, H * 0.35, 0); sun.position.y += H * 0.35;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -H * 0.95; sc.right = sc.top = H * 0.95; sc.near = H * 0.3; sc.far = H * 5; sc.updateProjectionMatrix();
  sun.shadow.radius = 1 + S.shadowBlur * 24;
  floor.scale.setScalar(H * 4);
  // 背後の影は画面に貼りつく影として合成する
  const d = cur * 0.01 + S.shadowDistance * cur * 0.07, blur = S.shadowBlur * cur * 0.035;
  canvas.style.filter = onBack && S.shadowOpacity > 0 ? `drop-shadow(${(Math.cos(a) * d).toFixed(1)}px ${(Math.abs(Math.sin(a)) * d).toFixed(1)}px ${blur.toFixed(1)}px rgba(0,0,0,${S.shadowOpacity}))` : '';
}

// ---- 読み込み ----
const fileURL = (p) => 'app://mascot/file/' + encodeURIComponent(p);
const manager = new THREE.LoadingManager();
manager.setURLModifier((u) => (u.startsWith('mfile:') ? fileURL(u.slice(6).replace(/\\/g, '/')) : u));
// 画像は、モデル本体の読み込みが終わった後も続けて届く。全部そろったかをここで見張る
let filesPending = false;
manager.onStart = () => { filesPending = true; }; manager.onLoad = () => { filesPending = false; };
const loader = new MMDLoader(manager);
const NAMES = {
  blink: ['まばたき', '瞬き', 'まばたき両目', 'blink'], smile: ['笑い', 'にっこり', '笑い目', 'smile'], mouth: ['にこり', 'にやり', '口角上げ', 'ω'],
  m0: ['あ', 'あ１', 'あ1', 'a'], m1: ['い', 'i'], m2: ['う', 'u'], m3: ['え', 'え１', 'e'], m4: ['お', 'お１', 'o'], wow: ['びっくり', '驚き'], sad: ['困る', '悲しい'],
  head: ['頭', 'head'], neck: ['首', 'neck'], eyes: ['両目', 'eyes']
};
// VRMの表情。「うれしい」には口の形も含まれるので、口だけの笑みは使わない
const VNAMES = { blink: ['blink'], smile: ['happy', 'relaxed'], mouth: [], m0: ['aa'], m1: ['ih'], m2: ['ou'], m3: ['ee'], m4: ['oh'], wow: ['surprised'], sad: ['sad'] };
const pickName = (kind, has) => { const m = S.mapping[kind]; if (m === '-') return null; if (m && has(m)) return m; return ((avatar && VNAMES[kind]) || NAMES[kind]).find(has) || null; };
let used = {};
const legFit = {};

function mapParts() {
  const morphs = mesh.morphTargetDictionary || {}, byName = {};
  for (const b of mesh.skeleton.bones) byName[b.name] ??= b;
  used = {};
  for (const k of ['blink', 'smile', 'mouth', 'm0', 'm1', 'm2', 'm3', 'm4', 'wow', 'sad']) used[k] = pickName(k, (n) => n in morphs);
  for (const k of ['head', 'neck', 'eyes']) used[k] = pickName(k, (n) => n in byName);
  findHands(byName);
  bones = { head: byName[used.head], neck: byName[used.neck], center: byName['センター'], upper: byName['上半身'], lower: byName['下半身'], upper2: byName['上半身2'],
    eyes: used.eyes ? [byName[used.eyes]] : S.mapping.eyes === '-' ? [] : [byName['左目'], byName['右目']].filter(Boolean),
    armL: byName['左腕'], armR: byName['右腕'], elbowL: byName['左ひじ'], elbowR: byName['右ひじ'],
    legs: [['左', 1], ['右', -1]].map(([n, side]) => ({ side, thigh: byName[n + '足'], knee: byName[n + 'ひざ'], foot: byName[n + '足首'], close: 0, ...legFit[n + '足'] })).filter((l) => l.thigh && l.knee) };
}
const capture = () => mesh.skeleton.bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() }));
const restore = (st) => mesh.skeleton.bones.forEach((b, i) => { b.position.copy(st[i].p); b.quaternion.copy(st[i].q); });
const store = (st) => mesh.skeleton.bones.forEach((b, i) => { st[i].p.copy(b.position); st[i].q.copy(b.quaternion); });

// 頂点の過半数が頭とその先の骨に付いている材質を、髪とみなす
function markHair() {
  if (avatar) {
    for (const o of avatar.meshes) for (const m of [o.material].flat()) { m.clipping = true; if (o.userData.hair) { m.clippingPlanes = [hairClip, hairFront]; m.clipIntersection = true; } else if (avatar.drape && o.userData.inner) { m.clippingPlanes = [innerClip, innerFront]; m.clipIntersection = true; } else m.clippingPlanes = [clothClip]; }
    return;
  }
  const list = mesh.skeleton.bones, onHead = list.map((b) => { for (let p = b; p && p.isBone; p = p.parent) if (p.name === (S.mapping.head || '頭') || p.name === '頭') return true; return false; });
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, mats = [mesh.material].flat();
  for (const { start, count, materialIndex } of g.groups) {
    let n = 0, all = 0;
    for (let i = start; i < start + count; i += 3) { const v = g.index.getX(i); let w = 0; for (let k = 0; k < 4; k++) if (onHead[si.getComponent(v, k)]) w += sw.getComponent(v, k); all++; if (w > 0.5) n++; }
    const m = mats[materialIndex]; m.clipping = true;
    // 髪は「縁より下」と「体より奥」の両方に当てはまる所だけを消す
    if (all && n / all > 0.5) { m.clippingPlanes = [hairClip, hairFront]; m.clipIntersection = true; } else m.clippingPlanes = [clothClip];
  }
}
function placeLedge() {
  const w = mode === 'sit' ? Math.max(st.sit, st.lie) : 0, lie = mode === 'sit' && st.lie > 0.3;
  ledge.visible = w > 0.6 && !lie;
  hairClip.constant = clothClip.constant = innerClip.constant = 1e6; hairFront.constant = innerFront.constant = -1e6;
  if (w < 0.05) return;
  // 画面上の縁の線に合わせる。座りきるまでは下から線まで上げていく
  const c = camera.position, z = H * 0.035, line = (plane, y) => { plane.normal.set(0, c.z, -(c.y - y)).normalize(); plane.constant = -plane.normal.y * y; };
  line(hairClip, seatY - (1 - w) * H * 1.2);
  if (lie) {
    line(clothClip, seatY); line(innerClip, seatY);
    const yaw = LIE.yaw + T('lieYaw') * 0.6; // 体の軸を含む縦の面。手前側が正
    hairFront.normal.set(-st.lieSide * Math.cos(yaw), 0, Math.sin(yaw)); hairFront.constant = -hairFront.normal.dot(vT.copy(pelvis).applyMatrix4(mesh.matrixWorld)) - H * 0.02;
  }
  if (!lie && avatar?.drape && st.sit > 0.6 && bones.legs.length > 1) {
    const [a, b] = bones.legs; line(innerClip, seatY); a.thigh.getWorldPosition(vS).add(b.thigh.getWorldPosition(vE)).multiplyScalar(0.5); a.knee.getWorldPosition(vD).add(b.knee.getWorldPosition(vE)).multiplyScalar(0.5);
    vD.sub(vS).setY(0); const l = vD.length(); innerFront.normal.copy(vD.divideScalar(l || 1)); innerFront.constant = -innerFront.normal.dot(vS) - l * 0.72;
  }
  const top = seatY + (c.y - seatY) * z / c.z; ledge.scale.set(H * 6, H * 3, 1); ledge.position.set(0, top - H * 1.5, z);
}

// 腕の向きと長さは、間にねじり用の骨が入っていても正しく測れるよう、初期姿勢の位置から求める
const restPos = new Map();
let skirt = [];
function measureBody() {
  for (const b of mesh.skeleton.bones) restPos.set(b, mesh.worldToLocal(b.getWorldPosition(new THREE.Vector3())));
  if (avatar) { skirt = avatar.skirt; return; }
  const legs = new Set(bones.legs.flatMap((l) => [l.thigh, l.knee, l.foot])), moving = new Set((mesh.geometry.userData.MMD.rigidBodies || []).filter((x) => x.type !== 0).map((x) => x.boneIndex));
  // 下半身から下がる、物理で動く骨のうち、足ではないもの＝スカートやすそ
  skirt = mesh.skeleton.bones.filter((b, i) => { if (!moving.has(i)) return false; for (let p = b.parent; p && p.isBone; p = p.parent) { if (legs.has(p)) return false; if (p === bones.lower) return true; } return false; });
}

// 登場する前に、見えない所で画像の転送と描画の準備を済ませる。跳んでいる途中で固まったり、白いまま出たりするのを防ぐ
async function prepare() {
  const rest = (ms) => new Promise((ok) => setTimeout(ok, ms)), limit = performance.now() + 30000; // 終わらない画像があっても30秒で先へ進む
  await rest(0); while (filesPending && performance.now() < limit) await rest(30);
  const done = new Set();
  for (const m of [mesh.material].flat()) for (const k of avatar ? ['map', 'shadeMultiplyTexture', 'emissiveMap', 'normalMap', 'matcapTexture', 'rimMultiplyTexture'] : ['map', 'matcap', 'gradientMap']) {
    const t = m[k]; if (!t || done.has(t) || !t.image) continue; done.add(t);
    try { if (t.image.decode) await t.image.decode(); renderer.initTexture(t); } catch { /* 読めない画像は白のまま */ }
    if (done.size % 4 === 0) await rest(0);
  }
  for (let i = 0; i < 24; i++) { step(1 / 30, performance.now()); if (i % 6 === 0) await rest(0); } // 髪と服を落ち着かせる
  draw(); await rest(0); draw(); renderer.getContext().finish(); lastAnchor = null;
}

async function loadModel() {
  const url = 'mfile:' + S.modelFile.replace(/\\/g, '/');
  if (/\.vrm$/i.test(S.modelFile)) { avatar = await loadVRM(url, manager); mesh = avatar.root; }
  else { mesh = await new Promise((ok, ng) => loader.load(url, ok, undefined, ng)); mesh.castShadow = true; mesh.frustumCulled = false; }
  if (!avatar) for (const m of [mesh.material].flat()) {
    // 透明ウィンドウでは不透明度の合成式を直さないと、半透明部分が白く光る
    m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    // MMDと同じく、完全に透明な部分は描かない（奥の靴下や服に穴が開くのを防ぐ）。
    // 半透明の材質も含めて、必ずモデルに書かれた材質の順に描く
    m.alphaTest = 0.005; m.transparent = true; m.forceSinglePass = true;
    m.fragmentShader = m.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (diffuseColor.a < 0.005) discard;');
    // 明るい材質が白く飛ばないように、材質ごとに上限をそろえる
    const peak = Math.max(m.color.r, m.color.g, m.color.b) * 6 / Math.PI + Math.max(m.emissive.r, m.emissive.g, m.emissive.b);
    if (peak > 0.95) { m.color.multiplyScalar(0.95 / peak); m.emissive.multiplyScalar(0.95 / peak); }
  }
  markHair();
  if (!avatar) mesh.geometry.computeBoundingBox();
  const top = avatar ? avatar.box.max.y : mesh.geometry.boundingBox.max.y;
  mesh.updateMatrixWorld(true);
  mapParts();
  const headY = bones.head ? bones.head.getWorldPosition(new THREE.Vector3()).y : 0;
  H = avatar ? Math.max(0.1, Math.min(top, headY * 2)) : Math.max(1, headY > 1 ? Math.min(top, headY * 2) : top);
  scene.add(mesh);
  rest = capture(); saved = capture();
  measureBody(); measureChin();
  pelvis.copy(bones.legs[0] ? restPos.get(bones.legs[0].thigh) : new THREE.Vector3(0, H * 0.5, 0)); pelvis.x = 0;
  for (const l of bones.legs) { // ひざがそろう角度を、足の間隔と長さから決める
    const hip = l.thigh.getWorldPosition(new THREE.Vector3()), knee = l.knee.getWorldPosition(new THREE.Vector3());
    l.side = Math.sign(hip.x) || l.side; l.close = clamp(Math.asin(clamp(Math.abs(hip.x) * 0.42 / hip.distanceTo(knee), 0, 0.5)), 0, 0.28);
    legFit[l.thigh.name] = { side: l.side, close: l.close };
  }
  // 腰かける高さ（ももの付け根の少し下）
  seatBase = bones.legs[0] ? Math.max(H * 0.1, bones.legs[0].thigh.getWorldPosition(new THREE.Vector3()).y - H * 0.045) : H * 0.42;
  fitSeat();
  const MMD = avatar ? { rigidBodies: [] } : mesh.geometry.userData.MMD;
  if (!avatar) { ik = new CCDIKSolver(mesh, MMD.iks); grant = new MMDAnimationHelper().createGrantSolver(mesh); }
  if (S.motion && avatar) api.send('error', 'モーション（VMD）はPMX専用です。VRMでは標準の待機を使います');
  else if (S.motion) {
    try {
      const clip = await new Promise((ok, ng) => loader.loadAnimation('mfile:' + S.motion.replace(/\\/g, '/'), mesh, ok, undefined, ng));
      if (!clip.tracks.length) throw new Error('このモデルに合う動きが入っていません');
      fixFace(clip);
      mixer = new THREE.AnimationMixer(mesh); dance = mixer.clipAction(clip); dance.play();
    } catch (e) { api.send('error', 'モーションを読み込めませんでした: ' + (e?.message || e)); }
  }
  if (MMD.rigidBodies.length) {
    await ammoReady;
    pose(0); mesh.updateMatrixWorld(true);
    physics = new MMDPhysics(mesh, MMD.rigidBodies, MMD.constraints, { maxStepNum: 6 });
    physics.warmup(60);
  }
  setupCamera(); cur = target = S.size; area = S.area; anchor = { ...S.anchor };
  layout(performance.now(), true); applyState(); if (!S.peek) clampAnchor(); place();
  await prepare();
  api.send('loaded', { name: S.modelFile.split(/[\\/]/).pop(), morphs: Object.keys(mesh.morphTargetDictionary || {}), bones: mesh.skeleton.bones.map((b) => b.name), used, motion: !!mixer });
}

// ---- 動き ----
const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
const turn = (b, x, y, z) => { if (b) b.quaternion.multiply(q.setFromEuler(e.set(x, y, z, 'YXZ'))); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = THREE.MathUtils.clamp;
const st = { t: 0, yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, blinkAt: 2, blink: 0, smile: 0, smileT: 0, tilt: 0, lean: 0, leanV: 0, pet: 0,
  air: 0, sit: 0, pivot: 0.8, vx: 0, vy: 0, energy: 0, fallV: 0, squash: 0, armPhase: 0, legPhase: 0, peek: 0, peekSide: 0, lie: 0, lips: [0, 0, 0, 0, 0], wow: 0, sad: 0, idle: 0, lieSide: 1, lieT: 0, cheer: 0, cheerTo: 0, near: false, watch: 1 };
let cursor = { x: 0, y: 0 }, headPx = { x: 0, y: 0, r: 50 }, dragging = false, grab = null, seat = null, seatRel = 0, target = 0, zoomAt = null, zoomT = 0, lastAnchor = null;

// 手足を1本ずつ、おもりの付いた振り子として揺らす。固さを変えて、左右や先端が少しずつ遅れるようにする
const spring = (k, z) => ({ p: 0, v: 0, k, c: 2 * Math.sqrt(k) * z });
const swing = { armL: spring(62, 0.6), armR: spring(50, 0.6), foreL: spring(36, 0.6), foreR: spring(30, 0.6), legL: spring(46, 0.6), legR: spring(38, 0.6), shinL: spring(28, 0.62), shinR: spring(24, 0.62), lift: spring(46, 0.7), kick: spring(36, 0.7) };
function runSpring(s, goal, dt) { const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; for (let i = 0; i < n; i++) { s.v += ((goal - s.p) * s.k - s.v * s.c) * h; s.p += s.v * h; } }
// 限界に近づくほど動きにくくする。どんなに速く振っても lo〜hi を超えず、端で急に止まらない
const soft = (x, lo, hi) => (x >= 0 ? hi * Math.tanh(x / hi) : lo * Math.tanh(x / lo));
// 関節ごとの角度をなめらかにつなぐ（加速と減速のある動き）
const joints = {};
let frameDt = 0.016;
function ease(name, goal, k = 16) {
  const j = (joints[name] ??= { p: goal, v: 0 }), n = Math.max(1, Math.ceil(frameDt / 0.012)), h = frameDt / n;
  for (let i = 0; i < n; i++) { j.v += ((goal - j.p) * k * k - 2 * k * j.v) * h; j.v = clamp(j.v, -9, 9); j.p += j.v * h; }
  return j.p;
}
function stepSwing(dt) {
  const side = soft(-st.vx * 0.32, -0.8, 0.8), up = soft(st.vy * 0.28, -0.4, 0.95);
  for (const k of ['armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR']) runSpring(swing[k], side, dt);
  runSpring(swing.lift, up, dt); runSpring(swing.kick, soft(-st.vy * 0.16, -0.35, 0.35), dt);
  // 速さが変わっても揺れの位置が飛ばないよう、進んだ分だけ足していく
  st.armPhase += (3.4 + st.energy * 3.2) * dt; st.legPhase += (3.8 + st.energy * 3.6) * dt;
}
function poseArm(name, arm, elbow, side, sw, fore, phase) {
  if (!arm || !elbow) return;
  const d = elbow.position, now = Math.atan2(d.y, Math.abs(d.x)), down = Math.min(0, -1.33 + T('armOpen') * 0.4 - now), amp = 0.08 + st.energy * 0.28, flail = Math.sin(st.armPhase + phase) * amp;
  // 腕の付け根：体に食い込まず、肩より少し上まで。ひじ：内側にだけ曲がる
  const raise = soft(st.air * (0.4 + swing.lift.p + flail + side * sw * 0.75 + st.cheer * 2) + st.sit * 0.12, -0.15, 1.5 + st.cheer * 0.9);
  turn(arm, 0, 0, side * (down + Math.sin(st.t * 1.4) * 0.012 + ease(name + 'Z', raise)));
  const bend = soft(st.air * (0.22 + st.energy * 0.25 - side * fore * 0.5 + Math.sin(st.armPhase + phase - 0.9) * amp * 0.8), 0, 0.9);
  turn(elbow, 0, -side * (0.2 + ease(name + 'E', bend)), 0);
}
function pose(dt) {
  const free = Math.max(st.air, st.sit, st.lie); // 0=立っている、1=足が地面から離れている
  setDriving(!!mixer && free < 0.5);
  if (driving) { restore(saved); if (danceBack) { danceBack = false; calm = true; dance.reset().play(); mixer.update(0); } else mixer.update(danceOn ? dt : 0); store(saved); }
  else {
    restore(rest);
    const br = Math.sin(st.t * 1.4);
    poseArm('aL', bones.armL, bones.elbowL, Math.sign(bones.elbowL?.position.x) || 1, swing.armL.p, swing.foreL.p, 0);
    poseArm('aR', bones.armR, bones.elbowR, Math.sign(bones.elbowR?.position.x) || -1, swing.armR.p, swing.foreR.p, 2.4);
    turn(bones.lower, 0, st.sit * sitTurn() * 0.5, 0); // 腰から下だけを横へ向ける
    turn(bones.upper, br * 0.012 + st.sit * 0.09, Math.sin(st.t * 0.37) * 0.03 + st.sit * 0.34, Math.sin(st.t * 0.53) * 0.018);
    if (bones.center) { bones.center.position.y += (avatar ? br * 0.0002 - 0.001 : (br - 1) * 0.0015) * H * (1 - free) - st.squash * H * 0.05; bones.center.position.x += Math.sin(st.t * 0.53) * H * 0.004 * (1 - free); }
    if (st.lie > 0.001) { // うつ伏せで上体を起こす
      turn(bones.upper, -st.lie * lieArch() * (bones.upper2 ? 1 : 1.7), 0, 0); turn(bones.upper2, -st.lie * lieArch() * 0.7, 0, 0);
    }
    relaxHands();
    turn(bones.neck, 0, -st.sit * 0.1, st.peekSide * st.peek * 0.11); // 顔はこちらへ向け直す
    turn(bones.head, 0, -st.sit * 0.12, Math.sin(st.t * 0.41) * 0.03 + st.tilt * (1 - st.peek) + st.peekSide * st.peek * 0.13);
  }
  // 踊っている間は、振り付けの顔の向きを優先してカーソルを見ない
  st.watch = damp(st.watch, mixer && free < 0.5 ? 0 : 1, 8, dt);
  if (S.look) {
    const k = (1 - st.lie) * st.watch; // 寝ている間の顔の向きはlieHeadで決める
    turn(bones.neck, st.pitch * 0.4 * k, st.yaw * 0.4 * k, 0); turn(bones.head, st.pitch * 0.6 * k, st.yaw * 0.6 * k, 0);
    for (const b of bones.eyes || []) turn(b, st.eyePitch * st.watch, st.eyeYaw * st.watch, 0);
  }
  if (avatar) { const on = S.look && S.mapping.eyes !== '-' ? 1 : 0; avatar.setLook(on * st.eyeYaw / 0.16 * 45, on * st.eyePitch / 0.1 * 30); }
}
// ---- 手 ----
const FINGERS = [['人指', 0.7], ['中指', 0.95], ['薬指', 1.1], ['小指', 1.25]], CURL = [0.24, 0.3, 0.2];
let hands = [];
function findHands(byName) {
  hands = [['左', 1], ['右', -1]].map(([n, side]) => ({
    side, arm: byName[n + '腕'], elbow: byName[n + 'ひじ'], wrist: byName[n + '手首'],
    fingers: FINGERS.flatMap(([f, amount], order) => CURL.map((c, i) => ({ b: byName[n + f + '１２３'[i]] || byName[n + f + (i + 1)], c: c * amount, grip: [0.7, 1.15, 0.7][i], order }))).filter((x) => x.b)
  })).filter((h) => h.arm && h.elbow && h.wrist);
}
// 力を抜いた手：小指側ほど深く曲げ、手首も少しだけ内へ折る
const gripAmount = () => { const k = clamp((st.peek - 0.5) * 2, 0, 1); return k * k * (3 - 2 * k); };
function relaxHands() {
  const grip = gripAmount();
  for (const h of hands) {
    const side = Math.sign(h.elbow.position.x) || h.side, open = 1 - st.sit * 0.62 - st.air * 0.2 - st.lie * 0.6;
    for (const f of h.fingers) turn(f.b, 0, 0, -side * (f.c * (1 + T('finger')) * (open + Math.sin(st.t * 0.9 + f.order * 0.5 + h.side) * 0.06) * (1 - grip) + f.grip * grip));
    turn(h.wrist, 0, 0, -side * (0.1 + st.air * 0.12));
  }
}
// 座ったとき：左右の手をももの上に置く。体格が違っても届くよう、骨の長さから腕の角度を求める
const vS = new THREE.Vector3(), vT = new THREE.Vector3(), vE = new THREE.Vector3(), vD = new THREE.Vector3(), vP = new THREE.Vector3(), vK = new THREE.Vector3(), vH = new THREE.Vector3(), vU = new THREE.Vector3(), vF = new THREE.Vector3();
const qM = new THREE.Quaternion(), qP = new THREE.Quaternion(), qW = new THREE.Quaternion(), qR = new THREE.Quaternion(), qI = new THREE.Quaternion(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();
const local = (o) => mesh.worldToLocal(o);
function setWorld(b, w) { // qW（モデル内での向き）をその骨に与える
  b.parent.getWorldQuaternion(qP); qP.premultiply(qI.copy(qM).invert()).invert();
  b.quaternion.slerp(qP.multiply(qW), w); b.updateMatrixWorld(true);
}
function basis(m, f, palm) { // 指先の向きと手のひらの向きから座標軸を作る
  const x = f.clone().normalize(), y = palm.clone().addScaledVector(x, -palm.dot(x)).normalize(); return m.makeBasis(x, y, x.clone().cross(y));
}
// 手首を target（モデル内の位置）へ運び、指を fingers、手のひらを palm の向きにする
function reach(h, target, pole, fingers, palm, w) {
  const e0 = restPos.get(h.elbow), upper = e0.clone().sub(restPos.get(h.arm)), fore = restPos.get(h.wrist).clone().sub(e0), a = upper.length(), b = fore.length();
  local(h.arm.getWorldPosition(vS)); vD.copy(target).sub(vS);
  const len = clamp(vD.length(), Math.abs(a - b) + (a + b) * 0.12, (a + b) * 0.985); vD.normalize();
  vP.copy(pole).addScaledVector(vD, -pole.dot(vD)).normalize();
  const along = (a * a - b * b + len * len) / (2 * len), out = Math.sqrt(Math.max(0, a * a - along * along));
  vE.copy(vS).addScaledVector(vD, along).addScaledVector(vP, out);
  vU.copy(upper).normalize(); vF.copy(vE).sub(vS).normalize(); qW.setFromUnitVectors(vU, vF); setWorld(h.arm, w);
  // 手のひらの向きを合わせるねじりは、前腕と手首で分け合う
  vU.copy(fore).normalize(); const palm0 = new THREE.Vector3(h.side * vU.y, -Math.abs(vU.x), 0);
  vF.copy(vS).addScaledVector(vD, len).sub(vE).normalize();
  qR.setFromRotationMatrix(basis(m1, vF, palm).multiply(basis(m0, vU, palm0).invert()));
  qW.setFromUnitVectors(vU, vF).slerp(qR, 0.6); setWorld(h.elbow, w);
  qW.setFromRotationMatrix(basis(m1, fingers, palm).multiply(basis(m0, vU, palm0).invert())); setWorld(h.wrist, w);
}
const lapLift = [0, 0], LAP = { k: 0.62, gap: 0.018, slope: 0.08 };
function handsOnLap(w) {
  if (w < 0.002 || bones.legs.length < 2) return;
  const lapK = LAP.k + (avatar ? 0.08 : 0) + T('lapForward') * 0.35; // VRMはゆったりした服が多いので、腕を体から離す
  const seg = bones.legs.map((l) => ({ side: l.side, a: local(l.thigh.getWorldPosition(new THREE.Vector3())), b: local(l.knee.getWorldPosition(new THREE.Vector3())) }));
  const at = (g, k) => g.a.clone().lerp(g.b, k);
  const cloth = skirt.map((b) => local(b.getWorldPosition(new THREE.Vector3())));
  hands.forEach((h, i) => {
    const g = seg.find((x) => x.side === h.side) || seg[i], along = g.b.clone().sub(g.a).normalize(), up = new THREE.Vector3(0, 1, 0).addScaledVector(along, -along.y).normalize();
    const t = at(g, lapK).lerp(at(seg[0], lapK).add(at(seg[1], lapK)).multiplyScalar(0.5), (avatar ? 0.12 : 0.4) - T('lapSpread') * 0.6);
    // 手の下にある布のうち、いちばん高い所より上に置く
    let high = 0;
    for (const c of cloth) { const d = c.clone().sub(t), y = d.dot(up); d.addScaledVector(up, -y); const ahead = d.dot(along); d.addScaledVector(along, -ahead); // 布の骨は裾の手前で終わるので、ひざ側の手は少し手前の布の高さも見る
      if (y > 0 && y < H * 0.17 && d.length() < H * 0.06 && ahead < H * 0.06 && ahead > -H * 0.13) high = Math.max(high, y - Math.max(0, -ahead) * LAP.slope); }
    lapLift[i] = damp(lapLift[i], Math.max(H * 0.036, high + H * LAP.gap) + T('lapHeight') * H * 0.06 + (h.side > 0 ? H * 0.018 : 0), 6, frameDt);
    t.addScaledVector(up, lapLift[i] + Math.sin(st.t * 1.4) * H * 0.001).addScaledVector(along, -H * 0.02);
    vK.set(h.side * (avatar ? 1 : 0.75), avatar ? -0.25 : -0.45, avatar ? 0.12 : -0.55).applyQuaternion(q2.setFromEuler(e2.set(0, sitTurn() * 0.5, 0))); // ひじは外側・下・少し後ろへ逃がす
    reach(h, t, vK, along.clone().multiplyScalar(0.8).add(new THREE.Vector3(-h.side * 0.5, -0.05, 0)).normalize(), up.clone().negate(), w);
  });
}
// 端から覗くとき：柱につかまるように、両手を上下にそろえて画面の端を握る。
// 奥の手は頬の高さで画面の外から指先を出し、手前の手は胸元で握る。ひじは下に落とす
const GRIP = { nearIn: 0.036, farOut: 0.042, z: 0.1, top: -0.014, gap: 0.085 };
function holdEdge(w) {
  if (w < 0.002 || !bones.head) return;
  const inv = q2.copy(qM).invert(), out = st.peekSide, X = (edgeX(out) - anchor.x) * H / cur, chin = bones.head.getWorldPosition(new THREE.Vector3()).y;
  const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(inv);
  for (const h of hands) {
    const near = h.side === -out, sway = Math.sin(st.t * 1.1 + (near ? 0.6 : 0)) * H * 0.0015;
    const t = new THREE.Vector3(X + (near ? -out * H * (GRIP.nearIn + T('gripIn') * 0.05) : out * H * (GRIP.farOut - T('gripIn') * 0.05)), chin + H * ((near ? GRIP.top - GRIP.gap : GRIP.top) + T('gripHeight') * 0.09) + sway, bones.head.getWorldPosition(vH).z + H * GRIP.z);
    // 指の付け根を手前へ向け、手前の手は外側へ、奥の手は内側へ指を巻き込む
    reach(h, local(t), near ? dir(out * 0.1, -1, 0.5) : dir(out * 0.5, -1, 0), dir(near ? out * 0.4 : -out * 0.5, 0.16, 0.85), dir(near ? out : -out, 0, near ? -0.45 : -0.55), w);
  }
}
// 腕を体の前へ回す間は、腕の当たり判定を止める。ネクタイや髪が腕に乗り上げて跳ね上がるのを防ぐ
let armBodies = null, armsGhost = false;
function ghostArms() {
  if (!physics) return;
  armBodies ??= physics.bodies.filter((b) => { if (b.params.type !== 0) return false; for (let p = mesh.skeleton.bones[b.params.boneIndex]; p && p.isBone; p = p.parent) if (hands.some((h) => h.arm === p)) return true; return false; });
  const on = st.peek > 0.03 || st.lie > 0.03; if (on === armsGhost) return; armsGhost = on;
  for (const b of armBodies) b.body.setCollisionFlags(on ? b.body.getCollisionFlags() | 4 : b.body.getCollisionFlags() & ~4);
}
// ---- タスクバーの上で寝そべる ----
// うつ伏せで頭を斜め手前へ向け、ひじを左右に広げてつき、あごの下で手首を寄せて手を花のように開き、ひざから下を交互に振る
const lieArch = () => LIE.arch + T('lieArch') * 0.22;
const LIE = { yaw: 0.88, arch: 0.23, face: 0.1, up: 0.048, handDown: 0.042, handOut: 0.013, handFront: 0.004 };
const chinAt = new THREE.Vector3(), qH = new THREE.Quaternion(), qLie = new THREE.Quaternion(), pelvis = new THREE.Vector3();
function measureChin() { // 頭に付いた頂点のうち、顔の中央でいちばん低く前にある点をあごとみなす
  chinAt.set(0, H * 0.035, H * 0.05); if (!bones.head) return;
  let best = Infinity;
  if (avatar) { for (const p of avatar.headDots) { if (Math.abs(p.x) > H * 0.012 || p.z < H * 0.018 || p.z > H * 0.09 || p.y < -H * 0.02) continue; const score = p.y - p.z * 0.5; if (score < best) { best = score; chinAt.set(0, p.y, p.z); } } return; }
  const g = mesh.geometry, P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, id = mesh.skeleton.bones.indexOf(bones.head), o = restPos.get(bones.head);
  for (let i = 0; i < P.count; i++) {
    if (si.getX(i) !== id || sw.getX(i) < 0.9) continue;
    const x = P.getX(i) - o.x, y = P.getY(i) - o.y, z = P.getZ(i) - o.z; if (Math.abs(x) > H * 0.012 || z < H * 0.018 || z > H * 0.09 || y < -H * 0.02) continue;
    const score = y - z * 0.5; if (score < best) { best = score; chinAt.set(0, y, z); }
  }
}
function lieBody(w) { // 全身を倒す。腰の位置はほとんど変えない
  const d = st.lieSide, k = w * w * (3 - 2 * w);
  qLie.setFromEuler(e2.set(1.5 * k, d * (LIE.yaw + T('lieYaw') * 0.6) * k, 0, 'YXZ')); mesh.quaternion.premultiply(qLie);
  const target = vT.set(-d * H * 0.05, seatY + H * (LIE.up + T('lieHeight') * 0.06), -H * 0.06), from = vP.copy(pelvis);
  mesh.position.applyQuaternion(qLie).add(from.lerp(target, k)).sub(vS.copy(pelvis).applyQuaternion(qLie));
}
function turnWorld(b, goal, w) { b.parent.getWorldQuaternion(qP); b.quaternion.slerp(qP.invert().multiply(goal), w); b.updateMatrixWorld(true); }
function lieHead(w) {
  if (w < 0.002 || !bones.head) return;
  const look = S.look ? 1 : 0, bob = Math.sin(st.lieT * 0.5);
  qH.setFromEuler(e2.set(-0.04 + st.pitch * 0.5 * look, st.lieSide * LIE.face + st.yaw * 0.6 * look, st.lieSide * (0.09 + bob * 0.035) + st.tilt * 0.6, 'YXZ'));
  if (bones.neck) { bones.neck.parent.getWorldQuaternion(qI); turnWorld(bones.neck, qI.clone().slerp(qH, 0.5), w); }
  turnWorld(bones.head, qH, w);
}
function chinRest(w) {
  if (w < 0.002 || !bones.head) return;
  const inv = qM.clone().invert(), q0 = bones.head.getWorldQuaternion(new THREE.Quaternion()), dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(q0).applyQuaternion(inv);
  const chin = chinAt.clone().applyMatrix4(bones.head.matrixWorld);
  for (const h of hands) {
    const t = chin.clone().add(new THREE.Vector3(h.side * H * (LIE.handOut + T('chinOpen') * 0.04), H * (T('chinHeight') * 0.05 - LIE.handDown), H * LIE.handFront).applyQuaternion(q0));
    reach(h, local(t), dir(h.side * (0.75 + T('elbowOpen') * 0.7), -1, 0.25), dir(h.side * 0.72, 0.8, -0.05), dir(-h.side * 0.72, 0.68, 0.25), w);
  }
}
function placeHands() {
  if (st.sit < 0.002 && st.peek < 0.002 && st.lie < 0.002) return;
  mesh.updateMatrixWorld(true); mesh.getWorldQuaternion(qM); lieHead(st.lie); chinRest(st.lie); handsOnLap(st.sit); holdEdge(gripAmount());
}
// 足はふだん接地用のIKで動く。持ち上げたときと座ったときは、IKの結果から直接の角度へなめらかに切り替える
const sitTurn = () => 0.72 * (1 + T('sitTurn')), qb = new THREE.Quaternion(), e2 = new THREE.Euler(), q2 = new THREE.Quaternion();
function setLeg(b, w, x, y = 0, z = 0, roll = 0) {
  if (!b) return;
  qb.copy(rest[mesh.skeleton.bones.indexOf(b)].q).multiply(q.setFromEuler(e.set(x, y, z, 'YXZ')));
  if (roll) qb.multiply(q2.setFromEuler(e2.set(0, roll, 0)));
  b.quaternion.slerp(qb, w);
}
// VRMには接地用のIKがないので、立っている間は足首が元の場所から動かないように、ももとひざの向きを求める
function plantFeet() {
  if (st.air + st.sit + st.lie > 0.999) return;
  mesh.getWorldQuaternion(qM);
  for (const l of bones.legs) {
    if (!l.foot) continue;
    const r0 = restPos.get(l.thigh), r1 = restPos.get(l.knee), r2 = restPos.get(l.foot), a = r0.distanceTo(r1), b = r1.distanceTo(r2);
    local(l.thigh.getWorldPosition(vS)); vD.copy(r2).sub(vS); const len = clamp(vD.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.9999); vD.normalize();
    vP.set(0, 0, 1).addScaledVector(vD, -vD.z).normalize();
    const along = (a * a - b * b + len * len) / (2 * len); vE.copy(vS).addScaledVector(vD, along).addScaledVector(vP, Math.sqrt(Math.max(0, a * a - along * along)));
    qW.setFromUnitVectors(vU.copy(r1).sub(r0).normalize(), vF.copy(vE).sub(vS).normalize()); setWorld(l.thigh, 1);
    qW.setFromUnitVectors(vU.copy(r2).sub(r1).normalize(), vF.copy(vS).addScaledVector(vD, len).sub(vE).normalize()); setWorld(l.knee, 1);
    qW.identity(); setWorld(l.foot, 1);
  }
}
function poseLegs() {
  const w = clamp(st.air + st.sit + st.lie, 0, 1), sum = Math.max(st.air + st.sit + st.lie, 1e-4);
  const s = st.sit / sum, r = st.lie / sum, a = 1 - s - r, amp = 0.09 + st.energy * 0.3;
  bones.legs.forEach((l, i) => {
    const L = i === 0, n = L ? 'lL' : 'lR', ph = st.legPhase + (L ? 0 : Math.PI), kick = Math.sin(ph) * amp;
    const sw = (L ? swing.legL : swing.legR).p, shin = (L ? swing.shinL : swing.shinR).p;
    // 持ち上げたとき。もも：前0.75・後ろ0.35・外0.5・内0.12まで。ひざ：後ろへ折れるだけで、横や逆へは曲がらない
    const tuck = st.cheer * (L ? 0.55 : 0.05);
    const tx = ease(n + 'X', -soft(0.1 + tuck + kick + swing.kick.p, -0.35, 0.75));
    const tz = l.side * ease(n + 'Z', soft(l.side * sw * 0.8 + 0.05, -0.12, 0.5));
    const kx = ease(n + 'K', soft(0.3 + tuck * 1.6 + Math.max(0, Math.sin(ph - 0.8)) * amp * 1.5 + Math.abs(shin) * 0.55 + Math.abs(swing.kick.p) * 0.4, 0, 1.2));
    // 座ったとき。ひざをそろえ、ももを横へ向けて、すねも同じ側へ流す
    const sway = Math.sin(st.t * 1.5 - (L ? 0 : 0.35)) * 0.05;
    // 寝そべったとき。ひざから下を交互に振る。ときどき勢いを変える
    const flap = Math.sin(st.lieT + (L ? 0 : Math.PI)) * (0.42 + Math.sin(st.t * 0.6) * 0.14) * (1 + T('kick'));
    setLeg(l.thigh, w, a * tx + r * (-0.1 + flap * 0.05) + s * -1.4, s * sitTurn() * 0.5, a * tz + r * l.side * 0.03 - s * l.side * (l.close - T('kneeOpen') * 0.25), s * -0.3);
    setLeg(l.knee, w, a * kx + r * (1.2 + flap) + s * (1.32 + sway));
    setLeg(l.foot, w, a * 0.35 + s * 0.2 + r * (0.45 - flap * 0.25));
  });
}

// ---- 座る・落ちる ----
const seatPoint = () => ({ x: anchor.x, y: anchor.y - footPx + seatPx, size: cur });
function setMode(m) { if (m !== 'sit') seatNow = null; if (mode === m) return; mode = m; applyState(); }
function fitSeat() { seatY = seatBase - T('sitHeight') * H * 0.07; }
// ---- 調整中の見本 ---- 設定画面で選んだ姿勢をその場で取り、終わったら元の場所と姿勢に戻る
let preview = null, before = null;
function setPreview(p) {
  if (p === preview || slide || mode === 'leave' || dragging) return;
  if (!p) { const b = before; preview = before = null; anchor = { ...b.anchor }; seat = b.seat; seatRel = b.seatRel; seatNow = null; lastAnchor = null; st.idle = 0; st.peekSide = b.side; setMode(b.mode); return; }
  if (!preview) before = { anchor: { ...anchor }, mode: mode === 'fall' ? 'stand' : mode, seat, seatRel, side: st.peekSide };
  preview = p; seatNow = null; lastAnchor = null; anchor = { ...before.anchor };
  if (before.mode === 'peek') anchor.x = edgeX(before.side) - before.side * cur * 0.7;
  if (p === 'peek') {
    const side = before.mode === 'peek' ? before.side : anchor.x < area.win.x + area.win.width / 2 ? -1 : 1, use = edgeFree(side) ? side : edgeFree(-side) ? -side : 0;
    seat = null; if (use) { st.peekSide = use; anchor.x = peekX(); anchor.y = clamp(anchor.y, area.wa.y + cur * 1.05, area.wa.y + area.wa.height); }
    return setMode(use ? 'peek' : 'stand');
  }
  if (p === 'stand') { seat = null; if (before.mode === 'sit') anchor.y = Math.min(anchor.y, area.wa.y + area.wa.height); return setMode('stand'); }
  if (before.seat && before.seat.width >= cur * 0.9) { seat = before.seat; seatRel = before.seatRel; }
  else { seat = { id: -1, x: anchor.x - 5000, y: Math.min(anchor.y - footPx + seatPx, area.wa.y + area.wa.height), width: 10000 }; seatRel = 5000; }
  setMode('sit');
}
function cancelPreview() { if (!preview) return; preview = before = null; api.send('previewEnd'); }
let seatNow = null;
const canLie = () => !!seat && S.lie && seat.width >= cur * 0.9; // 横に長い姿勢なので、幅のある縁だけ
function followSeat() {
  // 寝そべると横に長いので、縁からはみ出さない所まで寄せる。起きたら元の場所へ戻る
  const m = isLying() ? cur * 0.42 : 10, goal = clamp(seatRel, m, Math.max(m, seat.width - m));
  seatNow = seatNow === null ? goal : damp(seatNow, goal, 6, frameDt);
  anchor.x = seat.x + seatNow; anchor.y = seat.y + footPx - seatPx;
}
const isLying = () => preview ? preview === 'lie' && mode === 'sit' : mode === 'sit' && canLie() && st.idle > S.lieAfter;
async function trySit() {
  const side = edgeNear();
  if (side) { st.peekSide = side; seat = null; setMode('peek'); anchor.y = clamp(anchor.y, area.wa.y + cur * 1.05, area.wa.y + area.wa.height + cur * 0.3); saveAnchor(); return; }
  const found = await api.ask('sit', seatPoint());
  if (dragging) return;
  if (found) { seat = found; seatRel = anchor.x - seat.x; setMode('sit'); } else { seat = null; setMode('stand'); }
  saveAnchor();
}
const saveAnchor = () => preview || api.send('anchor', { ...anchor, seated: mode === 'sit', peek: mode === 'peek' ? st.peekSide : 0 });
function clampAnchor() {
  const a = area.wa; anchor.x = clamp(anchor.x, a.x, a.x + a.width); anchor.y = clamp(anchor.y, a.y + cur * 0.3, a.y + a.height + cur * 0.8);
}
// ---- 登場と退場 ----
let slide = null;
const under = () => area.wa.y + area.wa.height + footPx + 4;
// 上へ跳んで、頂点から落ちて着く。重さが大きさによって変わらないよう、身長を基準に計算する
function jump(to, height, done, onTop) {
  const g = 9.5 * cur, from = anchor.y, peak = Math.min(from, to) - height * cur, t1 = Math.sqrt(2 * (from - peak) / g), t2 = Math.sqrt(2 * (to - peak) / g);
  slide = { t: 0, time: t1 + t2, step(t) { anchor.y = peak + g * (t - t1) ** 2 / 2; st.cheerTo = t < t1 * 1.15 && !this.out ? 1 : 0; if (t > t1 && onTop) { onTop(); onTop = null; } }, done() { anchor.y = to; st.cheerTo = 0; done(); } };
}
function slideX(from, to, time, done) { slide = { t: 0, time, step(t) { const u = 1 - t / this.time; anchor.x = to + (from - to) * u ** 3; }, done() { anchor.x = to; done(); } }; }
async function enter() {
  canvas.style.visibility = 'visible';
  lastAnchor = null; setMode('enter');
  const land = (m) => { setMode(m); st.squash = 1; st.fallV = 0; st.smileT = 1.4; };
  if (S.peek && edgeFree(S.peek)) { st.peekSide = S.peek; st.peek = 1; st.pivot = 0; const to = peekX(); anchor.x = to + S.peek * cur * 0.7; return slideX(anchor.x, to, 0.8, () => { setMode('peek'); saveAnchor(); }); }
  let to = anchor.y, found = null; const p = seatPoint(); anchor.y = under();
  slide = { t: 0, time: 9, step() {}, done() {} }; // 座る場所の返事を待つ間は、画面の下に隠れておく
  if (S.seated) found = await api.ask('sit', { ...p, resume: true });
  if (mode !== 'enter') return; // 待っている間に退場が始まった
  if (found) { seat = found; seatRel = anchor.x - seat.x; to = seat.y + footPx - seatPx; }
  st.sit = 0;
  jump(to, found ? 0.6 : 0.34, () => { if (found && seat) { followSeat(); land('sit'); saveAnchor(); } else land('stand'); }, () => { slide.top = true; slide.sit = !!found; });
}
function leave() {
  if (mode === 'leave') return;
  if (preview) setPreview(null);
  talk.close(); talk.receive({ text: '', done: true });
  release(false); const peeking = mode === 'peek'; seat = null; setMode('leave');
  const end = () => { canvas.style.visibility = 'hidden'; api.send('gone'); };
  if (peeking) slide = { t: 0, time: 0.5, x: anchor.x, step(t) { const u = t / 0.5; anchor.x = this.x + st.peekSide * cur * 0.7 * u * u; }, done: end };
  else { jump(Math.max(under(), anchor.y), 0.16, end); slide.out = true; }
}
function runSlide(dt) {
  const s = slide; s.t += Math.min(dt, mode === 'leave' ? 0.1 : 0.05); s.step(Math.min(s.t, s.time));
  if (s.t >= s.time && slide === s) { slide = null; s.done(); }
}
// ---- 画面の左右の端から覗く ----
const edgeX = (side) => (side < 0 ? area.win.x : area.win.x + area.win.width);
const edgeFree = (side) => (side < 0 ? area.left : area.right); // 隣に別の画面があるときは覗かない
const PEEK_LEAN = 0.245, peekX = () => edgeX(st.peekSide) + st.peekSide * cur * (0.168 + T('peekHide') * 0.14 + Math.sin(st.t * 0.9) * 0.012);
function edgeNear() {
  const range = cur * 0.15;
  if (area.left && (anchor.x - edgeX(-1) < range || cursor.x - edgeX(-1) < 6)) return -1;
  if (area.right && (edgeX(1) - anchor.x < range || edgeX(1) - cursor.x < 6)) return 1;
  return 0;
}
function clipBelow() {
  const cut = st.peek < 0.5 && (mode === 'enter' || mode === 'leave') ? Math.max(0, box.y + viewH - (area.wa.y + area.wa.height - area.win.y)) : 0;
  const v = cut && !(slide && slide.top) ? `inset(-50px -50px ${cut.toFixed(1)}px -50px)` : ''; if (canvas.style.clipPath !== v) canvas.style.clipPath = v;
}
function move(dt, now) {
  if (slide) runSlide(dt);
  // 拡大縮小：カーソルのある場所を中心に、なめらかに変える
  if (Math.abs(cur - target) > 0.3) {
    const old = cur; cur = Math.abs(target - cur) < 1 ? target : damp(cur, target, 16, dt);
    const c = zoomAt && mode === 'stand' ? zoomAt : anchor, k = cur / old;
    anchor.x = c.x + (anchor.x - c.x) * k; anchor.y = c.y + (anchor.y - c.y) * k;
    if (grab) { grab.x *= k; grab.y *= k; }
    layout(now); applyState();
    if (cur === target && mode === 'peek') saveAnchor();
    if (cur === target && mode === 'stand') { clampAnchor(); saveAnchor(); zoomAt = null; }
  } else if (backed !== cur) layout(now);
  if (dragging && grab) { anchor.x = cursor.x - grab.x; anchor.y = cursor.y - grab.y; }
  else if (mode === 'sit' && seat) followSeat();
  else if (mode === 'peek') anchor.x = damp(anchor.x, peekX(), 9, dt);
  else if (mode === 'fall') {
    const ground = area.wa.y + area.wa.height - cur * 0.02;
    st.fallV = Math.min(st.fallV + 3200 * dt, 2600); anchor.y += st.fallV * dt;
    if (anchor.y >= ground) { anchor.y = ground; st.fallV = 0; st.squash = 1; setMode('stand'); clampAnchor(); saveAnchor(); }
  }
  place(); clipBelow();
  const vx = lastAnchor ? (anchor.x - lastAnchor.x) / dt / cur : 0, vy = lastAnchor ? (anchor.y - lastAnchor.y) / dt / cur : 0;
  lastAnchor = { ...anchor };
  const moving = dragging || mode !== 'stand';
  st.vx = damp(st.vx, moving ? clamp(vx, -8, 8) : 0, 17, dt); st.vy = damp(st.vy, moving ? clamp(vy, -8, 8) : 0, 17, dt);
  st.energy = damp(st.energy, clamp((Math.hypot(st.vx, st.vy) - 0.3) * 0.35, 0, 1), Math.hypot(st.vx, st.vy) > 1 ? 6 : 2, dt);
  st.squash = damp(st.squash, 0, 8, dt);
}
// ---- 踊りの表情 ----
let eyesByClip = false, driving = false, faceKept = null;
const byClip = (i) => driving && clipMorphs.has(String(i));
function fixFace(clip) {
  const names = Object.keys(mesh.morphTargetDictionary || {}), face = [];
  for (const t of clip.tracks) {
    const m = t.name.match(/morphTargetInfluences\[(\d+)\]/); if (!m) continue;
    // 指定が途中から始まる表情は、MMDと同じく0から始める（そのままだと、最初からずっとその表情になる）
    if (t.times[0] > 0) { t.times = Float32Array.from([0, ...t.times]); t.values = Float32Array.from([0, ...t.values]); }
    face.push({ t, i: m[1], eye: /^(まばたき|瞬き|笑い|にっこり|なごみ|はぅ|はう|blink)/i.test(names[m[1]] || '') });
  }
  // ほとんどの間、目を閉じる指定になっているなら、目の指定は使わずに普通のまばたきをさせる
  const eyes = face.filter((f) => f.eye), end = Math.max(clip.duration, 0.1), N = 400, lines = eyes.map((f) => f.t.createInterpolant(new Float32Array(1))); let shut = 0;
  for (let n = 0; n < N; n++) { let s = 0; for (const l of lines) s += l.evaluate((n / N) * end)[0]; if (s > 0.5) shut++; }
  if (shut / N > 0.7) { clip.tracks = clip.tracks.filter((t) => !eyes.some((f) => f.t === t)); face.splice(0, face.length, ...face.filter((f) => !f.eye)); }
  for (const f of face) clipMorphs.add(f.i); eyesByClip = face.some((f) => f.eye);
}
// 座ったりつかまれたりして踊りが中断したら、踊りの表情を預かって普段の顔に戻し、再開したら返す
function setDriving(on) {
  if (on === driving) return; const a = mesh.morphTargetInfluences; if (!a) return;
  if (on) { if (faceKept) for (const i of clipMorphs) a[i] = faceKept[i]; } else { faceKept = [...a]; for (const i of clipMorphs) a[i] = 0; }
  driving = on;
}
const setMorph = (n, val) => { if (n && !byClip(mesh.morphTargetDictionary[n])) mesh.morphTargetInfluences[mesh.morphTargetDictionary[n]] = val; };
function step(dt, now) {
  st.t += dt; frameDt = dt;
  move(dt, now);
  talk.step(dt, { x: cursor.x - area.win.x, y: cursor.y - area.win.y }); if (talk.mood === '笑') st.smileT = Math.max(st.smileT, 0.25);
  const lifted = dragging || mode === 'fall' || mode === 'enter' || (mode === 'leave' && st.peek < 0.5), peekTo = dragging ? edgeNear() : mode === 'peek' ? st.peekSide : 0, lying = isLying(), sitting = (mode === 'sit' && !lying) || (dragging && st.near && !peekTo) || !!(slide && slide.sit);
  if (peekTo) st.peekSide = peekTo;
  st.idle = mode === 'sit' ? st.idle + dt : 0; // 座ってから触られていない時間
  if (mode !== 'leave' && mode !== 'enter') st.peek = damp(st.peek, dragging ? (peekTo ? 0.45 : 0) : peekTo ? 1 : 0, 8, dt);
  st.cheer = damp(st.cheer, st.cheerTo, 11, dt);
  st.sit = damp(st.sit, sitting ? 1 : 0, 7, dt); st.air = damp(st.air, lifted && !sitting ? 1 : 0, 9, dt);
  if (lying && st.lie < 0.02) st.lieSide = anchor.x > area.win.x + area.win.width / 2 ? -1 : 1; // 画面の中央側へ頭を向ける
  st.lie = damp(st.lie, lying ? 1 : 0, lying ? 5 : 9, dt); st.lieT += dt * 5.4 * (1 + T('kickSpeed') * 0.75);
  st.pivot = damp(st.pivot, mode === 'sit' ? seatY / H : 0.8 * (1 - st.peek), 10, dt); stepSwing(dt);
  const lx = cursor.x - area.win.x - box.x, ly = cursor.y - area.win.y - box.y; // キャンバス内のカーソル位置
  // 視線
  const near = dragging ? 0 : 1, ax = (lx - headPx.x) / (cur * 0.9), ay = (ly - headPx.y) / (cur * 0.9);
  const yaw = Math.atan(ax) * 0.55 * near, pitch = clamp(Math.atan(ay) * 0.4, -0.35, 0.4) * near;
  st.yaw = damp(st.yaw, yaw, 5, dt); st.pitch = damp(st.pitch, pitch, 5, dt);
  st.eyeYaw = damp(st.eyeYaw, clamp(ax * 0.16, -0.16, 0.16) * near, 12, dt); st.eyePitch = damp(st.eyePitch, clamp(ay * 0.1, -0.08, 0.08) * near, 12, dt);
  // まばたき
  if (st.t > st.blinkAt) { const p = (st.t - st.blinkAt) / 0.16; st.blink = p < 1 ? Math.sin(p * Math.PI) : 0; if (p >= 1) st.blinkAt = st.t + (Math.random() < 0.15 ? 0.12 : 1.8 + Math.random() * 4); }
  // 笑顔（なでる・クリック）
  st.smileT -= dt; st.pet = Math.max(0, st.pet - dt * 60);
  st.smile = damp(st.smile, st.smileT > 0 ? 1 : 0, 10, dt); st.tilt = damp(st.tilt, st.smileT > 0 ? 0.09 : 0, 6, dt);
  // 持ち上げたときの揺れ
  const leanTo = dragging || mode === 'fall' ? -st.vx * 0.09 : mode === 'sit' ? -st.vx * 0.05 : 0;
  st.leanV += (clamp(leanTo, -0.38, 0.38) + st.peekSide * st.peek * (PEEK_LEAN + T('peekLean') * 0.2) - st.lean) * 90 * dt; st.leanV *= Math.exp(-7 * dt); st.lean = clamp(st.lean + st.leanV * dt, -0.5, 0.5);

  pose(dt);
  // 頭のあたりを支点に傾ける
  mesh.rotation.set(0, 0, st.lean);
  mesh.position.set(Math.sin(st.lean) * H * st.pivot, (1 - Math.cos(st.lean)) * H * st.pivot, 0);
  if (Math.abs(st.lean) < 0.001) mesh.position.y = 0;
  floor.material.opacity = floorOpacity * Math.max(0, 1 - (st.air + st.sit + st.peek + st.lie) * 1.5);
  if (st.lie > 0.001) lieBody(st.lie);
  mesh.updateMatrixWorld(true);
  if (avatar) plantFeet(); else ik.update();
  poseLegs(); placeHands(); grant?.update();
  if (physics && S.physics) { mesh.updateMatrixWorld(true); ghostArms(); if (calm) physics.reset(); physics.update(Math.min(dt, 0.09)); }
  calm = false;
  placeLedge();
  if (mesh.morphTargetInfluences) {
    const own = driving && eyesByClip ? 0 : 1; // 踊りが目を動かしている間は、自分のまばたきや笑顔を重ねない
    setMorph(used.blink, own * st.blink * (1 - st.smile)); setMorph(used.smile, own * st.smile * (avatar && talk.talking ? 0.4 : 1)); setMorph(used.mouth, st.smile * (talk.talking ? 0.3 : 1));
    for (let i = 0; i < 5; i++) { st.lips[i] = damp(st.lips[i], talk.mouth === i ? 0.75 : 0, 22, dt); setMorph(used['m' + i], st.lips[i]); }
    st.wow = damp(st.wow, talk.mood === '驚' ? 0.8 : 0, 8, dt); st.sad = damp(st.sad, talk.mood === '悲' ? 0.8 : 0, 8, dt); setMorph(used.wow, st.wow); setMorph(used.sad, st.sad);
  }
  if (avatar) avatar.apply(dt, S.physics, st.sit);
  if (bones.head) {
    bones.head.getWorldPosition(v); v.y += H * 0.05; v.project(camera);
    headPx = { x: (v.x + 1) / 2 * viewW, y: (1 - v.y) / 2 * viewH, r: cur * 0.14 };
  } else headPx = { x: viewW / 2, y: viewH * 0.25, r: cur * 0.14 };
}

// ---- キャラの上にカーソルがあるか（影は対象外） ----
const hitRT = new THREE.WebGLRenderTarget(5, 5), hitBuf = new Uint8Array(100);
let overUI = false, hit = false, hitKey = '', hitAge = 0;
function testHit() {
  if (dragging || performance.now() - zoomT < 700) return;
  if (slide || mode === 'leave') { if (hit) { hit = false; api.send('hit', false); } return; } // 拡大中は、カーソルが外れても操作を受け続ける
  if (talk.hitTest(cursor.x - area.win.x, cursor.y - area.win.y)) { if (!hit) { hit = true; api.send('hit', true); } overUI = true; hitKey = ''; return; }
  overUI = false;
  const cx = Math.floor(cursor.x - area.win.x - box.x), cy = Math.floor(cursor.y - area.win.y - box.y);
  const within = cx >= 0 && cy >= 0 && cx < viewW && cy < viewH;
  let h = false;
  if (within && !(st.lie > 0.5 && cy > seatPx + 1)) { // 縁の下へ垂れた髪はクリックを通し、タスクバーを押せるようにする
    const k = cx + ',' + cy;
    if (k === hitKey && ++hitAge < 6) return;
    hitKey = k; hitAge = 0;
    const fv = floor.visible; floor.visible = false; renderer.shadowMap.autoUpdate = false;
    camera.setViewOffset(viewW, viewH, cx - 2, cy - 2, 5, 5);
    renderer.setRenderTarget(hitRT); renderer.clear(); renderer.render(scene, camera);
    renderer.readRenderTargetPixels(hitRT, 0, 0, 5, 5, hitBuf);
    renderer.setRenderTarget(null); camera.clearViewOffset();
    floor.visible = fv; renderer.shadowMap.autoUpdate = true;
    for (let i = 3; i < 100; i += 4) if (hitBuf[i] > 60) { h = true; break; }
  } else hitKey = '';
  if (h !== hit) { hit = h; api.send('hit', h); }
}

// ---- 操作 ----
let down = null;
canvas.addEventListener('pointerdown', (ev) => { if (ev.button !== 0 || slide || mode === 'leave') return; down = { sx: ev.clientX, sy: ev.clientY, gx: area.win.x + ev.clientX, gy: area.win.y + ev.clientY }; cursor = { x: down.gx, y: down.gy }; canvas.setPointerCapture(ev.pointerId); });
canvas.addEventListener('pointermove', (ev) => {
  if (down && !dragging && Math.hypot(ev.clientX - down.sx, ev.clientY - down.sy) > 5) { 
    cancelPreview(); dragging = true; seat = null; setMode('stand'); grab = { x: down.gx - anchor.x, y: down.gy - anchor.y }; canvas.classList.add('drag'); api.send('drag', true);
  }
});
const release = (click) => {
  if (dragging) {
    if (grab) { anchor.x = cursor.x - grab.x; anchor.y = cursor.y - grab.y; } // 素早く動かして離しても、最後の位置で判定する
    dragging = false; canvas.classList.remove('drag'); api.send('drag', false); grab = null; st.near = false; if (!edgeNear()) clampAnchor(); trySit(); }
  else if (down && click) { st.smileT = 1.4; st.idle = 0; } // 寝ているときに押すと起きる
  down = null;
};
canvas.addEventListener('pointerup', () => release(true));
canvas.addEventListener('pointercancel', () => release(false));
canvas.addEventListener('lostpointercapture', () => release(false));
let sizeTimer;
canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault(); if (dragging || (mode !== 'stand' && mode !== 'sit' && mode !== 'peek')) return;
  const px = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY;
  target = Math.round(clamp(target * Math.exp(-clamp(px, -240, 240) * 0.0009), 160, 1400));
  // 床の近くに立っているときは足元を、浮いているときはカーソルの位置を動かさない
  const grounded = anchor.y > area.wa.y + area.wa.height - cur * 0.12;
  zoomAt = grounded ? null : { x: area.win.x + ev.clientX, y: area.win.y + ev.clientY }; zoomT = performance.now(); if (!isLying()) st.idle = 0;
  clearTimeout(sizeTimer); sizeTimer = setTimeout(() => { sizeTimer = null; api.send('update', { size: target }); }, 250);
}, { passive: false });
canvas.addEventListener('contextmenu', (ev) => { ev.preventDefault(); api.send('menu'); });
api.on('cursor', (c) => {
  // 頭の上で動かし続けると、なでたことになる
  if (hit && !overUI && !dragging && !down && Math.hypot(c.x - area.win.x - box.x - headPx.x, c.y - area.win.y - box.y - headPx.y) < headPx.r) {
    st.pet += Math.hypot(c.x - cursor.x, c.y - cursor.y); if (st.pet > cur * 0.35) { st.smileT = 1.6; st.pet = cur * 0.35; if (!isLying()) st.idle = 0; } // 寝ている間はなでても起きない
  }
  cursor = c;
});
api.on('area', (a) => { area = a; if (mesh) { if (!dragging && mode === 'stand') { clampAnchor(); saveAnchor(); } place(); } });
api.on('seat', (s) => { if (dragging || slide || mode === 'leave') return;
  if (preview) { before.seat = s; if (!s && before.mode === 'sit') before.mode = 'stand'; if (seat && seat.id !== -1) { if (s) seat = s; else setPreview(null); } return; }
  if (s) { seat = s; } else if (seat) { seat = null; st.fallV = 0; setMode('fall'); } });
api.on('leave', leave);
api.on('preview', setPreview);
api.on('home', (a) => { if (slide || mode === 'leave') return; cancelPreview(); anchor = { ...a }; seat = null; setMode('stand'); lastAnchor = null; });
setInterval(async () => { // 縁の近くまで運ぶと、離す前に座る姿勢になる
  if (!dragging) return; const n = await api.ask('near', seatPoint()); st.near = dragging && n;
}, 90);
// ---- 会話 ----
const talk = createTalk(api, () => ({ x: box.x + headPx.x, y: box.y + headPx.y, r: headPx.r, area: { x: area.wa.x - area.win.x, y: area.wa.y - area.win.y, width: area.wa.width, height: area.wa.height } }));
api.on('talk', (m) => { if (mode !== 'leave') talk.receive(m); });
api.on('ask', () => talk.open());
canvas.addEventListener('dblclick', () => { if (!slide && mode !== 'leave') api.send('ask'); });
api.on('motion', (c) => { if (c === 'rewind') danceBack = true; else danceOn = c === 'play'; });
api.on('pause', (p) => { paused = p; });
// グラフィックがリセットされたら、戻るのを待ってから読み込み直す
let lostT = 0; canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); lostT = setTimeout(() => api.send('lost'), 5000); });
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lostT); api.send('lost'); });
api.on('state', (n) => { S = n; if (mesh) { if (!sizeTimer) target = S.size; fitSeat(); layout(performance.now()); mapParts(); for (const [n, i] of Object.entries(mesh.morphTargetDictionary || {})) if (!byClip(i)) mesh.morphTargetInfluences[i] = 0; applyState(); } });

// ---- メインループ ----
const draw = () => (S.outline && !avatar ? /* VRMの縁取りはモデル自身が持っている */ outline.render(scene, camera) : renderer.render(scene, camera));
let last = 0, beat = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (now - beat > 1000) { beat = now; if (!renderer.getContext().isContextLost()) api.send('alive'); }
  if (paused) { last = now; return; }
  const fps = dragging || mode === 'fall' || slide || cur !== target || st.air > 0.02 || (mode === 'sit' && Math.abs(st.vx) + Math.abs(st.vy) > 0.05) ? 60 : S.fps;
  if (now - last < 1000 / fps - 3) return;
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  step(dt, now); draw(); testHit();
}
const ammoReady = window.Ammo().then((lib) => { window.Ammo = lib; });
(async () => {
  S = await api.get();
  try { await loadModel(); } catch (err) { console.error(err?.stack || err); api.send('error', 'モデルを読み込めませんでした: ' + (/\.vrm$/i.test(S.modelFile) ? 'VRMファイルではないか、壊れています' : /Unknown model|magic/.test(err?.message || err) ? 'PMX/PMDファイルではないか、壊れています' : err?.message || err)); return; }
  window.__debug = {
    // テスト用：持ったまま動かした状態を、実時間を待たずに計算する
    drive(path, n, dt, each) { const save = { dragging, grab, cursor }; dragging = true; grab = { x: 0, y: 0 }; for (let i = 0; i < n; i++) { cursor = path(i * dt); step(dt, i * dt * 1000); each(i); } ({ dragging, grab, cursor } = save); },
    st, mesh, avatar, get dance() { return dance && { t: dance.time, on: danceOn, len: dance.getClip().duration }; }, get headPx() { return headPx; }, get hit() { return hit; }, get used() { return used; }, bones, physics, renderer, swing, joints, get anchor() { return anchor; }, get mode() { return mode; }, hands, bones2: bones, get cur() { return cur; }, camera, outline, scene, skirt, lapLift, LAP, GRIP, LIE, chinAt, H,
    // テスト用：座る場所を与え、描画を止めたまま時間を進める
    sitOn(s) { seat = s; seatRel = anchor.x - s.x; slide = null; setMode('sit'); st.idle = 1e4; }, isLying: () => isLying(), talk, setPreview, get preview() { return preview; }, get seatPxNow() { return seatPx; }, play(n, dt) { for (let i = 0; i < n; i++) step(dt, st.t * 1000); }, drawNow: () => draw(), set cursor(c) { cursor = c; }, get arms() { return [armBodies?.length, armsGhost]; }, get box() { return { ...box, viewW, viewH, footPx, seatPx }; } };
  enter(); place(); clipBelow();
  requestAnimationFrame((t) => { last = t; loop(t); });
})();
