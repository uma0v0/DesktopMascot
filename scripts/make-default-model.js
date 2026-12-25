// 仮キャラ（オリジナル）のPMXと、テスト用のVMDを書き出す
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const out = process.env.MODEL_OUT || path.join(__dirname, '../app/models/default');
fs.mkdirSync(path.join(out, 'tex'), { recursive: true });

// ---- 骨 ----  座標は「正面が+z」で組み、書き出すときに反転する
const B = [], bi = {};
const bone = (name, pos, parent, o = {}) => { bi[name] = B.length; B.push({ name, pos, parent: parent ? bi[parent] : -1, ...o }); };
bone('全ての親', [0, 0, 0]); bone('センター', [0, 5, 0], '全ての親');
bone('上半身', [0, 5.2, 0], 'センター'); bone('下半身', [0, 5.2, 0], 'センター');
bone('首', [0, 8.1, 0], '上半身'); bone('頭', [0, 8.5, 0], '首');
bone('両目', [0, 14, 0], '頭');
for (const [n, s] of [['左', 1], ['右', -1]]) {
  bone(n + '目', [0, 11.4, 0], '頭', { grant: ['両目', 1] });
  bone(n + '腕', [s * 1.7, 7.4, 0], '上半身'); bone(n + 'ひじ', [s * 2.9, 6.6, 0], n + '腕'); bone(n + '手首', [s * 4, 5.85, 0], n + 'ひじ');
  bone(n + '足', [s * 0.95, 4.2, 0], '下半身'); bone(n + 'ひざ', [s * 0.95, 2.4, 0.08], n + '足'); bone(n + '足首', [s * 0.95, 0.8, 0], n + 'ひざ');
}
for (const [n, s] of [['左', 1], ['右', -1]]) bone(n + '足ＩＫ', [s * 0.95, 0.8, 0], '全ての親', { ik: [n + '足首', n + 'ひざ', n + '足'] });
bone('芽1', [0, 14.6, 0], '頭'); bone('芽2', [0, 15.7, 0], '芽1');
const T = [[1.1, 7.9, 1.5], [1.3, 6.7, 1.95], [1.45, 5.5, 2.1], [1.55, 4.4, 2.15]];
bone('マフラー1', T[0], '上半身'); bone('マフラー2', T[1], 'マフラー1'); bone('マフラー3', T[2], 'マフラー2');

// ---- 形 ----
const V = [], mats = [], morph = { まばたき: [], 笑い: [], にこり: [] };
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
function grid(nu, nv, fn) { // fn(u,v) => {p,n,uv,w}
  const base = V.length, f = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) V.push(fn(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; f.push([a, c, b], [b, c, d]); }
  return f;
}
const one = (n) => [[bi[n], 1]];
function ellipsoid(c, r, w, nu = 32, nv = 20) {
  return grid(nu, nv, (u, v) => { const a = u * 2 * Math.PI, t = v * Math.PI; const d = [Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a)];
    const p = c.map((x, i) => x + d[i] * r[i]); return { p, n: norm(d.map((x, i) => x / r[i])), uv: [u, v], w: typeof w === 'function' ? w(p) : one(w) }; });
}
function tube(pts, rad, wfn, nu = 20, nv = 24) { // 端の丸い管
  const seg = pts.length - 1, L = [0]; for (let i = 0; i < seg; i++) L.push(L[i] + Math.hypot(...pts[i + 1].map((x, k) => x - pts[i][k])));
  const len = L[seg];
  return grid(nu, nv, (u, v) => {
    const s = v * (len + rad(0) + rad(1)) - rad(0), t = Math.min(Math.max(s, 0), len); let i = 0; while (i < seg - 1 && t > L[i + 1]) i++;
    const k = (t - L[i]) / (L[i + 1] - L[i]), c = pts[i].map((x, j) => x + (pts[i + 1][j] - x) * k), dir = norm(pts[i + 1].map((x, j) => x - pts[i][j]));
    const R = rad(t / len), over = s < 0 ? s / R : s > len ? (s - len) / R : 0, co = Math.sqrt(Math.max(0, 1 - over * over));
    const x1 = norm([dir[1], -dir[0], 0.0001]), z1 = [x1[1] * dir[2] - x1[2] * dir[1], x1[2] * dir[0] - x1[0] * dir[2], x1[0] * dir[1] - x1[1] * dir[0]];
    const a = u * 2 * Math.PI, n = norm([0, 1, 2].map((j) => (x1[j] * Math.cos(a) + z1[j] * Math.sin(a)) * co + dir[j] * over));
    return { p: c.map((x, j) => x + n[j] * R), n, uv: [u, v], w: wfn(t / len) };
  });
}
const mix = (names, stops) => (t) => { for (let i = 0; i < stops.length; i++) if (t < stops[i] + 0.08) { const k = Math.min(Math.max((t - stops[i] + 0.08) / 0.16, 0), 1); return [[bi[names[i]], 1 - k], [bi[names[i + 1]], k]]; } return one(names[names.length - 1]); };
const add = (name, color, faces, o = {}) => {
  for (const f of faces) { // 面の向きを法線にそろえる
    const [a, b, c] = f.map((i) => V[i].p), u = b.map((x, i) => x - a[i]), w = c.map((x, i) => x - a[i]);
    const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], n = f.reduce((s, i) => s.map((x, k) => x + V[i].n[k]), [0, 0, 0]);
    if (g[0] * n[0] + g[1] * n[1] + g[2] * n[2] < 0) f.reverse();
  }
  mats.push({ name, color, faces, edge: 1, ...o });
};
const HC = [0, 11.4, 0], HR = [3.65, 3.3, 3.2];
if (!process.env.HUMAN) {

add('肌', [1, 0.93, 0.85], [...ellipsoid(HC, HR, '頭', 48, 32),
  ...['左', '右'].flatMap((n, k) => { const s = k ? -1 : 1; return ellipsoid([s * 4.2, 5.7, 0], [0.62, 0.62, 0.55], n + '手首', 20, 14); })]);
add('服', [0.36, 0.62, 0.66], [
  ...grid(36, 24, (u, v) => { // 裾の広がった服
    const a = u * 2 * Math.PI, y = 8.2 - v * 4.9, r = v < 0.12 ? 0.9 + v * 5 : 1.5 + Math.pow((v - 0.12) / 0.88, 1.3) * 1.05, k = Math.min(Math.max((y - 4.6) / 1.2, 0), 1);
    return { p: [Math.sin(a) * r, y, Math.cos(a) * r * 0.88], n: norm([Math.sin(a), 0.28, Math.cos(a)]), uv: [u, v], w: [[bi['上半身'], k], [bi['下半身'], 1 - k]] }; }),
  ...ellipsoid([0, 3.35, 0], [2.5, 0.35, 2.2], '下半身', 32, 8),
  ...['左', '右'].flatMap((n, k) => { const s = k ? -1 : 1; return tube([[s * 1.2, 7.5, 0], [s * 2.9, 6.6, 0], [s * 4, 5.85, 0]], (t) => 0.62 + t * 0.12, mix([n + '腕', n + 'ひじ'], [0.55])); })]);
if (process.env.HIDDEN) add('隠れた肌', [1, 1, 1], ['左', '右'].flatMap((n, k) => { const s = k ? -1 : 1; return tube([[s * 0.95, 3.2, 0.1], [s * 0.95, 1.5, 0.1]], () => 0.6, mix([n + '足', n + 'ひざ'], [0.5])); }), { tex: 1, bright: true }); // テスト用: 完全に透明な面
add('足', [0.98, 0.9, 0.82], ['左', '右'].flatMap((n, k) => { const s = k ? -1 : 1; return tube([[s * 0.95, 3.9, 0], [s * 0.95, 0.9, 0]], () => 0.58, mix([n + '足', n + 'ひざ'], [0.5])); }));
add('くつ', [0.55, 0.36, 0.28], ['左', '右'].flatMap((n, k) => { const s = k ? -1 : 1; return ellipsoid([s * 1, 0.62, 0.32], [0.88, 0.62, 1.2], n + '足首', 24, 16); }));
const scarf = [...grid(40, 14, (u, v) => { const a = u * 2 * Math.PI, b = v * 2 * Math.PI, r = 0.55; const n = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
  return { p: [Math.sin(a) * 1.35 + n[0] * r, 8 + n[1] * r, Math.cos(a) * 1.3 + n[2] * r], n, uv: [u * 6, v], w: one('上半身') }; }),
...tube(T, () => 0.42, mix(['マフラー1', 'マフラー2', 'マフラー3'], [0.33, 0.68]), 16, 24)];
add('マフラー', [1, 1, 1], scarf, { tex: 0 });
add('芽', [0.5, 0.74, 0.36], [...tube([[0, 14.4, 0], [0, 15.8, 0]], () => 0.14, mix(['芽1', '芽2'], [0.7]), 10, 10), ...[1, -1].flatMap((s) => ellipsoid([s * 0.85, 16.05, 0], [0.95, 0.3, 0.5], '芽2', 20, 12))]);
if (process.env.HAIR) add('髪', [0.85, 0.3, 0.35], [...tube([[0, 12, -2.6], [0, 7, -3], [0, 1, -3]], () => 1.5, () => one('頭')), ...[1, -1].flatMap((s) => tube([[s * 3.5, 11, 0.6], [s * 3, 6, 1.6], [s * 2.6, 1.5, 1.8]], () => 0.5, () => one('頭')))]); // テスト用: 長い髪
// 顔のパーツは頭の表面に沿わせる
const onHead = (x, y, lift) => { const dx = x / HR[0], dy = (y - HC[1]) / HR[1]; return HC[2] + HR[2] * Math.sqrt(Math.max(0.05, 1 - dx * dx - dy * dy)) + lift; };
function disc(cx, cy, rx, ry, lift, w, arc) {
  const start = V.length;
  const f = grid(28, 5, (u, v) => { const a = u * 2 * Math.PI, x = cx + Math.sin(a) * v * rx, y = cy + Math.cos(a) * v * ry; return { p: [x, y, onHead(x, y, lift)], n: [0, 0, 1], uv: [u, v], w: one(w) }; });
  if (arc) for (let i = start; i < V.length; i++) { const [x, y, z] = V[i].p, rel = (x - cx) / rx, ny = cy + (y - cy) * 0.1, sy = ny + 0.42 * (1 - rel * rel * 2) - 0.1;
    morph['まばたき'].push([i, [0, ny - 0.1 - y - 0.12 * (1 - rel * rel), 0]]); morph['笑い'].push([i, [0, sy - y, onHead(x, sy, lift) - z]]); }
  return f;
}
const flat = { edge: 0, flat: true };
add('ほお', [1, 0.66, 0.62], [1, -1].flatMap((s) => disc(s * 2.25, 10.25, 0.55, 0.32, 0.05, '頭')), flat);
add('目', [0.2, 0.15, 0.16], [1, -1].flatMap((s) => disc(s * 1.35, 11.15, 0.42, 0.72, 0.1, s > 0 ? '左目' : '右目', true)), flat);
add('目の光', [1, 1, 1], [1, -1].flatMap((s) => { const n0 = V.length, f = disc(s * 1.35 + 0.13, 11.45, 0.14, 0.18, 0.15, s > 0 ? '左目' : '右目');
  for (let i = n0; i < V.length; i++) for (const m of ['まばたき', '笑い']) morph[m].push([i, [0, 0, -0.6]]); return f; }), flat);
{ const n0 = V.length, W = 0.42; const f = grid(20, 3, (u, v) => { const x = (u * 2 - 1) * W, y = 10.15 + (u * 2 - 1) ** 2 * 0.16 - v * 0.1; return { p: [x, y, onHead(x, y, 0.05)], n: [0, 0, 1], uv: [u, v], w: one('頭') }; });
  for (let i = n0; i < V.length; i++) { const x = V[i].p[0] / W, low = V[i].uv[1]; morph['にこり'].push([i, [0, -low * 0.42 * (1 - x * x), 0]]); }
  add('口', [0.62, 0.27, 0.25], f, flat); }

} else { // テスト用: 指のある人の体型
  B.length = 0; for (const k in bi) delete bi[k]; const D = [Math.cos(0.65), -Math.sin(0.65)];
  bone('全ての親', [0, 0, 0]); bone('センター', [0, 9, 0], '全ての親'); bone('上半身', [0, 11.5, 0], 'センター'); bone('上半身2', [0, 13, 0], '上半身'); bone('下半身', [0, 11.5, 0], 'センター');
  bone('首', [0, 16, 0], '上半身2'); bone('頭', [0, 16.8, 0], '首');
  const at = (s, x) => [s * (1.45 + D[0] * x), 15.3 + D[1] * x, 0], F = [['人指', 0.33], ['中指', 0.11], ['薬指', -0.11], ['小指', -0.32]], NUM = ['１', '２', '３'];
  for (const [n, s] of [['左', 1], ['右', -1]]) {
    bone(n + '腕', at(s, 0), '上半身2'); bone(n + 'ひじ', at(s, 2.9), n + '腕'); bone(n + '手首', at(s, 5.5), n + 'ひじ');
    for (const [f, z] of F) for (let k = 0; k < 3; k++) { const p = at(s, 6.3 + k * 0.32); bone(n + f + NUM[k], [p[0], p[1], z], k ? n + f + NUM[k - 1] : n + '手首'); }
    bone(n + '足', [s * 0.95, 10, 0], '下半身'); bone(n + 'ひざ', [s * 0.95, 5.4, 0.08], n + '足'); bone(n + '足首', [s * 0.95, 0.9, 0], n + 'ひざ');
  }
  for (const [n, s] of [['左', 1], ['右', -1]]) bone(n + '足ＩＫ', [s * 0.95, 0.9, 0], '全ての親', { ik: [n + '足首', n + 'ひざ', n + '足'] });
  const LR = [['左', 1], ['右', -1]], skin = [0.98, 0.86, 0.78];
  add('顔', skin, [...ellipsoid([0, 18.3, 0], [1.35, 1.6, 1.4], '頭'), ...tube([[0, 15.6, 0], [0, 17, 0]], () => 0.45, () => one('首'))]);
  add('髪', [0.35, 0.25, 0.3], [...ellipsoid([0, 18.6, -0.3], [1.6, 1.65, 1.5], '頭'), ...tube([[0, 18, -1.1], [0, 8.5, -1.5]], () => 0.8, () => one('頭'))]);
  add('服', [0.36, 0.62, 0.66], [...ellipsoid([0, 14.2, 0], [1.5, 1.9, 0.95], '上半身2'), ...ellipsoid([0, 11.9, 0], [1.15, 1.7, 0.8], '上半身'), ...LR.flatMap(([n, s]) => tube([at(s, -0.1), at(s, 2.9), at(s, 5.2)], (t) => 0.5 - t * 0.12, mix([n + '腕', n + 'ひじ'], [0.55]), 16, 40))]);
  add('手', skin, LR.flatMap(([n, s]) => { const c = at(s, 5.9), f = ellipsoid([0, 0, 0], [0.55, 0.17, 0.46], n + '手首', 16, 10); for (const v of V.slice(-17 * 11)) { const [x, y, z] = v.p, [a, b, d] = v.n; v.p = [c[0] + x * D[0] * 1 - y * D[1] * s * 1, c[1] + x * s * D[1] + y * D[0], z]; v.n = [a * D[0] - b * D[1] * s, a * s * D[1] + b * D[0], d]; }
    return [...f, ...F.flatMap(([q, z]) => { const p = [6.2, 6.62, 6.94, 7.24].map((x) => { const u = at(s, x); return [u[0], u[1], z]; }); return tube(p, () => 0.105, mix(NUM.map((k) => n + q + k), [0.4, 0.71]), 10, 20); })]; }));
  add('足', [0.3, 0.3, 0.34], LR.flatMap(([n, s]) => [...tube([[s * 0.95, 10, 0], [s * 0.95, 5.4, 0.08], [s * 0.95, 0.9, 0]], (t) => 0.82 - t * 0.38, mix([n + '足', n + 'ひざ'], [0.505]), 20, 44), ...ellipsoid([s * 0.95, 0.45, 0.6], [0.5, 0.45, 1.25], n + '足首', 16, 10)]));
  add('スカート', [0.85, 0.35, 0.42], grid(48, 16, (u, v) => { const a = u * 2 * Math.PI, y = 11.6 - v * 3.6, r = 1.15 + v * 1.15, x = Math.sin(a) * r, z = Math.cos(a) * r * 0.85, k = Math.min(1, v * 1.2) * (z > 0 ? 0.9 : 0.4), L = Math.min(Math.max(x / 1.2 + 0.5, 0), 1); return { p: [x, y, z], n: norm([Math.sin(a), 0.3, Math.cos(a)]), uv: [u, v], w: k > 0.45 ? [[bi[L > 0.5 ? '左足' : '右足'], k], [bi['下半身'], 1 - k]] : one('下半身') }; }));
}

// ---- 画像 ----
function png(w, h, px) {
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); const o = Buffer.alloc(8); o.writeUInt32BE(d.length); o.writeUInt32BE(~c >>> 0, 4); return Buffer.concat([o.subarray(0, 4), b, o.subarray(4)]); };
  const raw = Buffer.alloc(h * (w * 4 + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(out, 'tex/しま模様.png'), png(32, 64, (_x, y) => (Math.floor(y / 8) % 3 === 2 ? [250, 235, 205, 255] : [214, 92, 74, 255])));
fs.writeFileSync(path.join(__dirname, '../app/tray.png'), png(32, 32, (x, y) => {
  const c = (cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  if (c(11, 19, 1.8, 3) || c(21, 19, 1.8, 3)) return [51, 38, 41, 255];
  if (c(16, 19, 13, 11.5)) return [255, 237, 217, 255];
  return c(11.5, 5, 4.6, 2.4) || c(20.5, 5, 4.6, 2.4) || (Math.abs(x - 16) < 1.5 && y > 4 && y < 10) ? [110, 176, 80, 255] : [0, 0, 0, 0];
}));

// ---- PMX ----
const buf = [], u8 = (x) => buf.push(Buffer.from([x & 255])), i32 = (x) => { const b = Buffer.alloc(4); b.writeInt32LE(x); buf.push(b); }, u16 = (x) => { const b = Buffer.alloc(2); b.writeUInt16LE(x); buf.push(b); };
const f32 = (...a) => { for (const x of a) { const b = Buffer.alloc(4); b.writeFloatLE(x); buf.push(b); } }, i16 = (x) => { const b = Buffer.alloc(2); b.writeInt16LE(x); buf.push(b); };
const text = (s) => { const b = Buffer.from(s, 'utf8'); i32(b.length); buf.push(b); }, vec = (p) => f32(p[0], p[1], -p[2]);
buf.push(Buffer.from('PMX ')); f32(2); u8(8); [1, 0, 4, 1, 1, 2, 1, 1].forEach(u8);
['ふたば', 'Futaba', '仮キャラ（オリジナル）', ''].forEach(text);
i32(V.length); for (const v of V) { vec(v.p); vec(v.n); f32(...v.uv); if (v.w.length === 1) { u8(0); i16(v.w[0][0]); } else { u8(1); i16(v.w[0][0]); i16(v.w[1][0]); f32(v.w[0][1]); } f32(1); }
i32(mats.reduce((s, m) => s + m.faces.length * 3, 0)); for (const m of mats) for (const f of m.faces) { i32(f[2]); i32(f[1]); i32(f[0]); }
i32(process.env.HIDDEN ? 2 : 1); text('tex\\しま模様.png'); if (process.env.HIDDEN) { text('tex\\clear.png'); fs.writeFileSync(path.join(out, 'tex/clear.png'), png(8, 8, () => [255, 255, 255, 0])); }
i32(mats.length); for (const m of mats) { text(m.name); text(''); const c = m.color; f32(...c.map((x) => x * (process.env.HIDDEN ? 1 : m.flat ? 0.5 : 0.7)), 1); f32(0, 0, 0, 5); f32(...c.map((x) => x * 0.5)); u8(m.edge ? 0x1e : 0x01); f32(0.28, 0.18, 0.16, 1, 0.8); u8(m.tex ?? 255); u8(255); u8(0); u8(1); u8(m.flat ? 9 : 1); text(''); i32(m.faces.length * 3); }
i32(B.length); for (const b of B) { text(b.name); text(''); vec(b.pos); i16(b.parent); i32(0); u16(0x1a | (b.grant ? 0x100 : 0) | (b.ik ? 0x24 : 0)); f32(0, 1, 0); if (b.grant) { i16(bi[b.grant[0]]); f32(b.grant[1]); }
  if (b.ik) { i16(bi[b.ik[0]]); i32(20); f32(2); i32(2); i16(bi[b.ik[1]]); u8(1); f32(-Math.PI, 0, 0, -0.008, 0, 0); i16(bi[b.ik[2]]); u8(0); } }
i32(3); for (const [n, list] of Object.entries(morph)) { text(n); text(''); u8(n === 'にこり' ? 3 : 2); u8(1); i32(list.length); for (const [i, d] of list) { i32(i); vec(d); } }
i32(0);
const R = process.env.HUMAN ? [] : [['頭', 0, [3.3, 0, 0], HC, 0], ['上半身', 2, [1.75, 2.6, 0], [0, 6, 0], 0],
  ...[0, 1, 2].map((i) => ['マフラー' + (i + 1), 2, [0.3, 0.7, 0], T[i].map((x, k) => (x + T[i + 1][k]) / 2), 1]),
  ['芽1', 2, [0.15, 0.8, 0], [0, 15.1, 0], 1], ['芽2', 0, [0.5, 0, 0], [0, 16.05, 0], 1]];
i32(R.length); for (const [n, shape, size, pos, type] of R) { text(n); text(''); i16(bi[n]); u8(type ? 1 : 0); u16(type ? 0x0001 : 0xffff); if (n.startsWith('芽')) { buf.pop(); u16(0); } u8(shape); f32(...size); vec(pos); f32(0, 0, 0); f32(type ? 0.6 : 1, 0.7, 0.9, 0, 0.5); u8(type); }
const J = process.env.HUMAN ? [] : [[1, 2, T[0], 0.7, 0], [2, 3, T[1], 0.6, 0], [3, 4, T[2], 0.6, 0], [0, 5, [0, 14.6, 0], 0.25, 160], [5, 6, [0, 15.7, 0], 0.3, 90]];
i32(J.length); J.forEach(([a, b, p, lim, k], i) => { text('j' + i); text(''); u8(0); u8(a); u8(b); vec(p); f32(0, 0, 0, 0, 0, 0, 0, 0, 0, -lim, -lim * 0.4, -lim, lim, lim * 0.4, lim, 0, 0, 0, k, k, k); });
fs.writeFileSync(path.join(out, 'default.pmx'), Buffer.concat(buf));

// ---- テスト用VMD（手を振る） ----
if (process.argv[2]) {
  const { TextEncoder: _ } = require('util'); const sj = { 左腕: [0x8d, 0xb6, 0x98, 0x72], 頭: [0x93, 0xaa] }, o = [];
  const pad = (b, n) => Buffer.concat([Buffer.from(b), Buffer.alloc(n - b.length)]);
  o.push(pad(Buffer.from('Vocaloid Motion Data 0002'), 30), Buffer.alloc(20));
  const fr = []; for (let i = 0; i <= 4; i++) { fr.push(['左腕', i * 15, (i % 2 ? 1.5 : 1.1)]); fr.push(['頭', i * 15, i % 2 ? 0.15 : -0.15]); }
  const n = Buffer.alloc(4); n.writeUInt32LE(fr.length); o.push(n);
  for (const [b, f, a] of fr) { const h = Buffer.alloc(32); h.writeUInt32LE(f); h.writeFloatLE(Math.sin(a / 2), 24); h.writeFloatLE(Math.cos(a / 2), 28); const ip = Buffer.alloc(64); for (let k = 0; k < 64; k++) ip[k] = k % 16 < 8 ? 20 : 107; o.push(pad(sj[b], 15), h, ip); }
  o.push(Buffer.alloc(16)); fs.writeFileSync(process.argv[2], Buffer.concat(o));
}
console.log('vertices', V.length, 'bones', B.length);
