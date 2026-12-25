// VRMの読み込み。姿勢の計算はMMDの骨の名前と、向きのそろった初期姿勢を前提にしているので、
// 同じ名前と位置を持つ見えない骨組みを作り、その動きをVRMの骨へ写す
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// [MMDでの名前, VRMでの名前, 親（先に見つかったもの）]
const BODY = [['上半身', 'spine', ['センター']], ['上半身2', 'chest', ['上半身']], ['首', 'neck', ['上半身2', '上半身']], ['頭', 'head', ['首', '上半身2', '上半身']]];
for (const [n, s] of [['左', 'left'], ['右', 'right']]) {
  BODY.push([n + '肩', s + 'Shoulder', ['上半身2', '上半身']], [n + '腕', s + 'UpperArm', [n + '肩', '上半身2', '上半身']], [n + 'ひじ', s + 'LowerArm', [n + '腕']], [n + '手首', s + 'Hand', [n + 'ひじ']],
    [n + '足', s + 'UpperLeg', ['下半身']], [n + 'ひざ', s + 'LowerLeg', [n + '足']], [n + '足首', s + 'Foot', [n + 'ひざ']]);
  for (const [f, v] of [['人指', 'Index'], ['中指', 'Middle'], ['薬指', 'Ring'], ['小指', 'Little']])
    ['Proximal', 'Intermediate', 'Distal'].forEach((p, i) => BODY.push([n + f + '１２３'[i], s + v + p, i ? [n + f + '１２３'[i - 1]] : [n + '手首']]));
}

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
// ---- 座ったときのスカート ----
// スカートの骨は少ないので、座ると骨と骨の間の布が体の中へ落ちて、中が見える。座っている間だけ、布に細かい格子を
// かぶせ、格子の点を「足に沿った管」の上に置いて布を動かす。骨の付き方がモデルごとに違っても同じように働く
const COLS = 16, ROWS = 7;
function makeDrape({ joints, hipsAt, height, byName, meshes }) {
  const V = () => new THREE.Vector3(), at = (o) => o.getWorldPosition(V()), Q = () => new THREE.Quaternion();
  const legs = ['左', '右'].map((n) => {
    const t = byName[n + '足'], k = byName[n + 'ひざ'], f = byName[n + '足首']; if (!t || !k || !f) return null;
    const a = at(t), b = at(k), g = { t, k, a, b, u1: b.clone().sub(a), u2: at(f).sub(b), dq1: Q(), dq2: Q(), pa: V(), pb: V() };
    g.l1 = g.u1.length(); g.u1.normalize(); g.u2.normalize(); return g;
  });
  if (legs.some((g) => !g) || Math.abs(legs[0].a.x) < 1e-4) return null;
  const isSkirt = new Set(); for (const j of joints) { isSkirt.add(j.bone); for (const c of j.bone.children) isSkirt.add(c); }

  // 布の頂点を探す：つながった面ごとに見て、スカートの骨が付いている面の、腰より下の部分を選ぶ
  const parts = [], body = [], v = V();
  for (const m of meshes) {
    if (!m.isSkinnedMesh || m.userData.hair) continue;
    const g = m.geometry, A = g.attributes, n = A.position.count, si = A.skinIndex, sw = A.skinWeight, flag = m.skeleton.bones.map((b) => isSkirt.has(b)), up = new Int32Array(n).map((_, k) => k), same = new Map();
    const root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, join = (a, b) => { up[root(a)] = root(b); };
    const pos = new Float32Array(n * 3), cloth = new Float32Array(n), used = new Uint8Array(n), ix = g.index;
    for (let k = 0; k < n; k++) {
      m.getVertexPosition(k, v); v.applyMatrix4(m.matrixWorld).toArray(pos, k * 3); for (let c = 0; c < 4; c++) if (flag[si.getComponent(k, c)]) cloth[k] += sw.getComponent(k, c);
      const key = `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`; if (same.has(key)) join(k, same.get(key)); else same.set(key, k);
    }
    const count = ix ? ix.count : n, id = (k) => (ix ? ix.getX(k) : k); for (let k = 0; k < count; k += 3) { join(id(k), id(k + 1)); join(id(k), id(k + 2)); used[id(k)] = used[id(k + 1)] = used[id(k + 2)] = 1; }
    const sum = new Map(); for (let k = 0; k < n; k++) if (used[k]) { const r = root(k), t = sum.get(r) || [0, 0]; t[0]++; if (cloth[k] > 0.3) t[1]++; sum.set(r, t); }
    const pick = []; for (let k = 0; k < n; k++) { if (!used[k]) continue; const t = sum.get(root(k)); if (t[1] >= 6 && t[1] / t[0] > 0.04) pick.push(k); else body.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); }
    if (pick.length) parts.push({ m, pos, cloth, pick });
    else { let lo = Infinity, hi = -Infinity; for (let k = 0; k < n; k++) if (used[k]) { lo = Math.min(lo, pos[k * 3 + 1]); hi = Math.max(hi, pos[k * 3 + 1]); } m.userData.inner = lo > legs[0].b.y && lo < legs[0].a.y && hi < hipsAt.y + height * 0.14; } // 腰まわりだけの服（ドロワーズや短パンなど）。肌は全身なので含まない
  }
  let top = -Infinity, low = Infinity, front = 0, left = 0, right = 0;
  for (const p of parts) for (const k of p.pick) if (p.cloth[k] > 0.3) { const x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2]; top = Math.max(top, y); low = Math.min(low, y); if (z > hipsAt.z + height * 0.03) front++; if (x > height * 0.04) left++; if (x < -height * 0.04) right++; }
  if (!front || !left || !right || top - low < height * 0.05 || low > hipsAt.y) return null; // しっぽやリボンだけなら何もしない
  top = Math.min(top, hipsAt.y + height * 0.06);

  // ももの太さ（中に着ている物を含む）
  const dists = []; for (let k = 0; k < body.length; k += 3) { const g = legs[body[k] * legs[0].a.x > 0 ? 0 : 1]; v.fromArray(body, k).sub(g.a); const s = v.dot(g.u1); if (s < g.l1 * 0.05 || s > g.l1 * 0.6) continue; const d = v.addScaledVector(g.u1, -s).length(); if (d < height * 0.1) dists.push(d); }
  dists.sort((a, b) => a - b); const R = Math.min(Math.max(dists.length > 20 ? dists[Math.floor(dists.length * 0.97)] : 0, height * 0.045), height * 0.075);

  // 格子を作る。各点は、まわりの布の頂点の平均の位置に置き、もとの動き（骨の割合）も覚えておく
  const nodes = [], step = (Math.PI * 2) / COLS, tall = (top - low) / (ROWS - 1), angle = (x, z) => Math.atan2(x - hipsAt.x, z - hipsAt.z);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; nodes.push({ bone: b, r, c, a: c * step, y: top - r * tall, rad: 0, w: 0, from: new Map(), rest: V(), pos: V(), q: Q(), old: V(), oldQ: Q() }); }
  for (const p of parts) {
    const A = p.m.geometry.attributes, bones = p.m.skeleton.bones;
    for (const k of p.pick) {
      const x = p.pos[k * 3], y = p.pos[k * 3 + 1], z = p.pos[k * 3 + 2], rad = Math.hypot(x - hipsAt.x, z - hipsAt.z), an = angle(x, z); if (y > top + tall) continue;
      for (const o of nodes) {
        const dy = (y - o.y) / tall, da = Math.atan2(Math.sin(an - o.a), Math.cos(an - o.a)) / step, w = Math.exp(-(dy * dy + da * da) * 1.6); if (w < 1e-7) continue;
        o.w += w; o.rad += rad * w; if (w > 0.02) for (let i = 0; i < 4; i++) { const b = bones[A.skinIndex.getComponent(k, i)], q = A.skinWeight.getComponent(k, i) * w; if (q > 1e-4) o.from.set(b, (o.from.get(b) || 0) + q); }
      }
    }
  }
  for (const o of nodes) {
    const rad = o.w ? o.rad / o.w : height * 0.1; o.rest.set(hipsAt.x + Math.sin(o.a) * rad, o.y, hipsAt.z + Math.cos(o.a) * rad); o.front = smooth(-0.1, 0.65, Math.cos(o.a)); o.hem = smooth(0.6, 1, o.r / (ROWS - 1));
    const l = [...o.from].sort((a, b) => b[1] - a[1]).slice(0, 8), t = l.reduce((a, b) => a + b[1], 0); o.from = t ? l.map(([b, w]) => ({ w: w / t, bone: b, inv: b.matrixWorld.clone().invert() })) : null;
  }
  for (let c = 0; c < COLS; c++) { const f = nodes.slice(0, COLS).find((o) => o.from)?.from; for (let r = 0; r < ROWS; r++) { const o = nodes[r * COLS + c]; o.from ||= r ? nodes[(r - 1) * COLS + c].from : f; if (!o.from) return null; o.bone.matrixWorld.makeTranslation(o.rest); if (r) { o.up = nodes[(r - 1) * COLS + c]; o.dir = o.rest.clone().sub(o.up.rest); o.len = o.dir.length(); o.dir.normalize(); } } }

  // 布の頂点に、格子に付く重みをもう1組用意し、座っている間だけ差し替える
  const skins = new Map(), swaps = [];
  for (const p of parts) {
    const { m } = p, sk = m.skeleton, g = m.geometry, A = g.attributes;
    if (!skins.has(sk)) { const h = sk.bones[0], G = h.matrixWorld.clone().multiply(sk.boneInverses[0]); skins.set(sk, { base: sk.bones.length, made: new THREE.Skeleton([...sk.bones, ...nodes.map((o) => o.bone)], [...sk.boneInverses, ...nodes.map((o) => new THREE.Matrix4().makeTranslation(-o.rest.x, -o.rest.y, -o.rest.z).multiply(G))]) }); }
    const { base, made } = skins.get(sk), n = A.position.count, ni = new Uint16Array(n * 4), nw = new Float32Array(n * 4);
    for (let k = 0; k < n * 4; k++) { ni[k] = A.skinIndex.getComponent(k >> 2, k & 3); nw[k] = A.skinWeight.getComponent(k >> 2, k & 3); }
    for (const k of p.pick) {
      const y = p.pos[k * 3 + 1]; if (y > top) continue; // 腰より上の服はそのまま
      const fr = Math.min((top - y) / tall, ROWS - 1), r0 = Math.min(Math.floor(fr), ROWS - 2), tr = fr - r0, fa = ((angle(p.pos[k * 3], p.pos[k * 3 + 2]) / step) + COLS) % COLS, c0 = Math.floor(fa) % COLS, c1 = (c0 + 1) % COLS, ta = fa - Math.floor(fa);
      [[r0, c0, (1 - tr) * (1 - ta)], [r0, c1, (1 - tr) * ta], [r0 + 1, c0, tr * (1 - ta)], [r0 + 1, c1, tr * ta]].forEach(([r, c, w], i) => { ni[k * 4 + i] = base + r * COLS + c; nw[k * 4 + i] = w; });
    }
    m.userData.skirt = true; m.bind(made, m.bindMatrix); swaps.push({ g, a: [A.skinIndex, A.skinWeight], b: [new THREE.BufferAttribute(ni, 4), new THREE.BufferAttribute(nw, 4)] });
  }
  let on = false;
  const swap = (v) => { if (on === v) return; on = v; for (const s of swaps) { const [i, w] = v ? s.b : s.a; s.g.setAttribute('skinIndex', i); s.g.setAttribute('skinWeight', w); } };

  const qH = Q(), qA = Q(), qB = Q(), qC = Q(), hipNow = V(), goal = V(), one = V(), rad = V(), base = V(), way = V(), size = V(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), sum = new THREE.Matrix4();
  // 初期姿勢での点 p が、今の足の形ではどこに来るか。向きは qOut に入れる
  const onLeg = (g, p, out, qOut, front, hem) => {
    rad.copy(p).sub(g.a); let s = rad.dot(g.u1);
    if (s > g.l1) { rad.copy(p).sub(g.b); const s2 = Math.max(0, rad.dot(g.u2)); rad.addScaledVector(g.u2, -s2); base.copy(g.u2).multiplyScalar(s2).applyQuaternion(g.dq2).add(g.pb); s = g.l1 + s2; }
    else { rad.addScaledVector(g.u1, -s); base.copy(g.u1).multiplyScalar(s).applyQuaternion(g.dq1).add(g.pa); }
    qOut.copy(g.dq1).slerp(g.dq2, smooth(0.85, 1.15, s / g.l1));
    const r = rad.length(), near = smooth(0, 0.3, s / g.l1); if (r > 1e-6) rad.multiplyScalar(THREE.MathUtils.lerp(r, Math.min(r, R * (1.45 - front * 0.2)), near) / r); // 広がった裾は足に寄せる
    rad.z = THREE.MathUtils.lerp(rad.z, Math.max(rad.z, R * (1.2 - hem * 0.12 + 0.3 * smooth(0.78, 1, s / g.l1) * smooth(1.5, 1.15, s / g.l1))), front * near); // 前の布は、ももの厚みより必ず上に置く
    rad.z = THREE.MathUtils.lerp(rad.z, Math.min(rad.z, -R * 1.45), (1 - smooth(0.25, 0.95, front)) * near * hem); // 横と後ろの裾は、ももの下側まで垂らす
    out.copy(base).add(rad.applyQuaternion(qOut)); return s / g.l1;
  };
  return { R, nodes, count: nodes.length, bones: nodes.map((o) => o.bone), apply(w, turned, mI, root) { // turned: 骨組みの向きの変化
    swap(w > 0.002); if (!on) return;
    turned(byName['下半身'], qH); byName['下半身'].getWorldPosition(hipNow).applyMatrix4(mI);
    for (const g of legs) { turned(g.t, g.dq1); turned(g.k, g.dq2); g.t.getWorldPosition(g.pa).applyMatrix4(mI); g.k.getWorldPosition(g.pb).applyMatrix4(mI); }
    const span = Math.abs(legs[0].a.x);
    for (const o of nodes) {
      // もとの骨での動き。立ち姿からつなぐのに使う
      sum.elements.fill(0); for (const f of o.from) { m0.multiplyMatrices(f.bone.matrixWorld, f.inv); for (let i = 0; i < 16; i++) sum.elements[i] += m0.elements[i] * f.w; }
      m1.multiplyMatrices(mI, sum).multiply(m0.makeTranslation(o.rest)).decompose(o.old, o.oldQ, size);
      if (!o.r) { o.pos.copy(o.old); o.q.copy(o.oldQ); o.slip = 0; continue; }
      // 座ると腰の折れ目のぶん布が余るので、布の長さを使い切る所まで、ももの上を先へ送る
      const left = smooth(-span, span, o.rest.x * Math.sign(legs[0].a.x)); let f = 0; o.slip = o.up.slip;
      for (let n = 0; n < 24; n++, o.slip += o.len * 0.12) {
        way.copy(o.rest); way.y -= o.slip;
        const s0 = onLeg(legs[0], way, goal, qA, o.front, o.hem), s1 = onLeg(legs[1], way, one, qB, o.front, o.hem), s = s0 * left + s1 * (1 - left);
        goal.lerp(one, 1 - left); qA.slerp(qB, 1 - left); f = smooth(-0.12, 0.22, s);
        goal.y -= o.hem * o.front * R * 1.7 * smooth(span * 1.05, span * 0.1, Math.abs(o.rest.x)) * smooth(1, 0.7, s); // 短いスカートは、裾の中央を足の間へ落とす
        one.copy(o.rest).sub(hipsAt).applyQuaternion(qH).add(hipNow); goal.lerp(one, 1 - f * (0.62 + 0.38 * smooth(0, 0.4, o.front))); // 腰に近い所と、おしり側の布は腰に付いていく
        if (goal.distanceTo(o.up.pos) >= o.len || o.front < 0.05) break;
      }
      o.slip *= o.front; way.copy(goal).sub(o.up.pos); const d = way.length() || 1e-6; way.divideScalar(d);
      o.pos.copy(o.up.pos).addScaledVector(way, Math.min(d, o.len * 1.15));
      qC.copy(qH).slerp(qA, f); one.copy(o.dir).applyQuaternion(qC); o.q.setFromUnitVectors(one, way).multiply(qC);
    }
    for (const o of nodes) {
      goal.copy(o.pos); if (o.r) goal.multiplyScalar(0.6).addScaledVector(nodes[o.r * COLS + (o.c + 1) % COLS].pos, 0.2).addScaledVector(nodes[o.r * COLS + (o.c + COLS - 1) % COLS].pos, 0.2); // となりとならして、しわを減らす
      goal.lerp(o.old, 1 - w); qA.copy(o.oldQ).slerp(o.q, w); o.bone.matrixWorld.compose(goal, qA, size.set(1, 1, 1)).premultiply(root.matrixWorld);
    }
  } };
}

export async function loadVRM(url, manager) {
  const loader = new GLTFLoader(manager); loader.register((p) => new VRMLoaderPlugin(p, { autoUpdateHumanBones: false }));
  const gltf = await loader.loadAsync(url), vrm = gltf.userData.vrm; if (!vrm) throw new Error('not a VRM');
  VRMUtils.removeUnnecessaryVertices(gltf.scene); VRMUtils.combineSkeletons(gltf.scene); VRMUtils.rotateVRM0(vrm); // 旧形式は後ろ向きなので前へ向ける
  const root = new THREE.Group(); root.add(vrm.scene); root.updateMatrixWorld(true);
  const raw = (n) => vrm.humanoid.getRawBoneNode(n), at = (o) => o.getWorldPosition(new THREE.Vector3()), byName = {}, links = [], done = new Map();
  const make = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; (parent || root).add(b); b.position.copy(pos); if (parent) b.position.sub(at(parent)); b.updateMatrixWorld(true); byName[name] = b; return b; };
  // 写し先の骨。proxyの向きの変化を、VRMの骨の初期の向きに重ねる
  const link = (bone, proxy) => {
    let up = bone.parent; while (up && !done.has(up)) up = up.parent;
    links.push({ bone, proxy, over: up ? done.get(up) : null, rest: bone.getWorldQuaternion(new THREE.Quaternion()), parentInv: bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert() }); done.set(bone, proxy);
  };
  const hips = raw('hips'), hipsAt = at(hips), center = make('センター', hipsAt), lower = make('下半身', hipsAt, center); link(hips, lower);
  const hipsParentInv = hips.parent.matrixWorld.clone().invert();
  for (const [name, v, parents] of BODY) { const b = raw(v), p = parents.map((n) => byName[n]).find(Boolean); if (b && p) link(b, make(name, at(b), p)); }

  // 顔の表情を、MMDのモーフと同じ形で扱えるようにする
  const ex = vrm.expressionManager, names = ex ? Object.keys(ex.expressionMap).filter((n) => !/^look(Up|Down|Left|Right)$/.test(n)) : [];
  root.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i])); root.morphTargetInfluences = names.map(() => 0);
  root.skeleton = { bones: [center, lower, ...links.slice(1).map((l) => l.proxy)] };

  const meshes = [], materials = new Set(), head = raw('head'), v = new THREE.Vector3(), box = new THREE.Box3(), headDots = [], headInv = head.matrixWorld.clone().setPosition(0, 0, 0).invert();
  const underHead = (b) => { for (let p = b; p; p = p.parent) if (p === head) return true; return false; };
  vrm.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    m.frustumCulled = false; m.castShadow = true;
    const list = [m.material].flat(); list.forEach((x) => materials.add(x));
    const g = m.geometry, P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, sk = m.isSkinnedMesh ? m.skeleton.bones.map((b) => [underHead(b), b === head]) : null, loose = !sk && underHead(m);
    let n = 0, all = 0;
    for (let i = 0; i < P.count; i++) {
      let w = loose ? 1 : 0, own = 0; if (sk) for (let k = 0; k < 4; k++) { const s = sk[si.getComponent(i, k)], x = sw.getComponent(i, k); if (s && s[0]) w += x; if (s && s[1]) own += x; }
      m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (Number.isFinite(v.y)) box.expandByPoint(v); all++; if (w > 0.5) n++; if (own > 0.9) headDots.push(v.clone().sub(at(head)));
    }
    m.userData.hair = all > 0 && n / all > 0.5;
  }
  // スカートやすその揺れる骨（腰から下がるもの）
  const spine = raw('spine'), hang = new Set(); for (const j of vrm.springBoneManager?.joints || []) for (let p = j.bone.parent; p; p = p.parent) { if (p === spine) break; if (p === hips) { hang.add(j); break; } }
  root.material = [...materials]; vrm.springBoneManager?.setInitState();
  const drape = hang.size ? makeDrape({ joints: hang, hipsAt, height: box.max.y, byName, meshes }) : null;

  const qW = new THREE.Quaternion(), qB = new THREE.Quaternion(), qO = new THREE.Quaternion(), mI = new THREE.Matrix4();
  const turned = (proxy, out) => out.copy(qW).multiply(proxy.getWorldQuaternion(qB)); // モデル内での向きの変化
  return {
    vrm, root, byName, meshes, box, headDots, skirt: drape ? drape.bones : [...hang].map((j) => j.bone), drape,
    setLook(yaw, pitch) { if (vrm.lookAt) { vrm.lookAt.yaw = yaw; vrm.lookAt.pitch = pitch; } },
    // 骨組みの姿勢をVRMへ写し、表情と揺れものを進める
    apply(dt, sway, sit) {
      root.updateMatrixWorld(true); root.getWorldQuaternion(qW).invert(); mI.copy(root.matrixWorld).invert();
      hips.position.copy(lower.getWorldPosition(v)).applyMatrix4(mI).applyMatrix4(hipsParentInv);
      for (const l of links) {
        const d = turned(l.proxy, new THREE.Quaternion()); l.bone.quaternion.copy(l.parentInv);
        if (l.over) l.bone.quaternion.multiply(turned(l.over, qO).invert());
        l.bone.quaternion.multiply(d).multiply(l.rest);
      }
      if (ex) { names.forEach((n, i) => ex.setValue(n, root.morphTargetInfluences[i])); }
      vrm.lookAt?.update(dt); ex?.update();
      root.updateMatrixWorld(true); vrm.nodeConstraintManager?.update();
      if (sway) vrm.springBoneManager?.update(dt); else vrm.springBoneManager?.reset();
      if (drape) { root.updateMatrixWorld(true); drape.apply(sit, turned, mI, root); }
      for (const m of materials) m.update?.(dt);
    }
  };
}
