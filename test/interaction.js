// 移動・拡大・座る・揺れの確認（ウィンドウの一覧は偽物を使う）
const { screen, BrowserWindow } = require('electron'), wins = require('../app/windows');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), D = async (x) => JSON.parse(await js(`JSON.stringify(${x})`));
  let c = { x: 5, y: 5 }, fake = [{ id: 7, left: 300, top: 500, right: 1000, bottom: 900 }]; screen.getCursorScreenPoint = () => ({ ...c });
  wins.list = () => fake; wins.rect = (id) => fake.find((f) => f.id === id) || null;
  let ig; const o = w.setIgnoreMouseEvents.bind(w); w.setIgnoreMouseEvents = (v) => { ig = v; o(v); };
  const pt = async (f) => { const a = await D('({...__debug.anchor,cur:__debug.cur})'); return { x: Math.round(a.x), y: Math.round(a.y - a.cur * f) }; };
  const P = (t, p, e = {}) => { const b = w.getBounds(); w.webContents.sendInputEvent({ type: t, x: p.x - b.x, y: p.y - b.y, button: 'left', clickCount: 1, ...e }); };
  const snap = async (n) => { const b = await D('__debug.box'); console.log('   ', n, JSON.stringify(await D('({m:__debug.mode,air:+__debug.st.air.toFixed(2),sit:+__debug.st.sit.toFixed(2),en:+__debug.st.energy.toFixed(2),leg:+__debug.swing.legL.p.toFixed(2),lift:+__debug.swing.lift.p.toFixed(2),lean:+__debug.st.lean.toFixed(2)})'))); await shot(n); require('fs').writeFileSync(process.env.OUT + '/' + n + '.json', JSON.stringify(b)); };
  c = await pt(0.45); await wait(900); ok('体の上はつかめる', ig === false);
  c = { x: 100, y: 100 }; await wait(900); ok('何もない所は通す', ig === true);
  const g0 = await D('__debug.anchor'); c = await pt(0.5); await wait(900); P('mouseWheel', c, { deltaX: 0, deltaY: 240 }); await wait(1500); ok('床では足元がずれない', Math.abs((await D('__debug.anchor')).y - g0.y) < 1);
  await js("api.send('update',{size:500})"); await wait(1200);
  await js('Object.assign(__debug.anchor,{x:800,y:800})'); await wait(300);
  // 拡大：カーソル位置の体が動かないこと、途中で大きさが戻らないこと
  await js("api.send('update',{size:500})"); await wait(1200);
  c = await pt(0.5); await wait(900); const a0 = await D('({...__debug.anchor,cur:__debug.cur})'), r0 = (a0.y - c.y) / a0.cur, sizes = [];
  for (let i = 0; i < 6; i++) { P('mouseWheel', c, { deltaX: 0, deltaY: 120 }); for (let k = 0; k < 3; k++) { await wait(40); sizes.push(Math.round(await D('__debug.cur'))); } }
  await wait(1800); const a1 = await D('({...__debug.anchor,cur:__debug.cur})');
  console.log('    大きさ', sizes.join(' '), '→', a1.cur); ok('なめらかに単調に拡大', sizes.every((v, i) => !i || v >= sizes[i - 1]) && a1.cur > 800);
  ok('カーソルの下の部位がずれない ' + r0.toFixed(3) + ' → ' + ((a1.y - c.y) / a1.cur).toFixed(3), Math.abs((a1.y - c.y) / a1.cur - r0) < 0.02 || a1.y >= 900); await snap('zoom');
  await js("api.send('update',{size:420})"); await wait(1500);
  // 持って揺らす
  c = await pt(0.75); await wait(600); P('mouseDown', c); P('mouseMove', { x: c.x + 12, y: c.y }, { modifiers: ['leftButtonDown'] }); await wait(500);
  const go = async (x, y, ms) => { const s = { ...c }, n = Math.round(ms / 16); for (let i = 1; i <= n; i++) { c = { x: Math.round(s.x + (x - s.x) * i / n), y: Math.round(s.y + (y - s.y) * i / n) }; await wait(16); } };
  await go(700, 400, 500); await wait(900); await snap('hang');
  // 激しく振っている間の全コマで、関節の角度を記録する
  await js(`window.__rec=[];(()=>{const B=Object.fromEntries(__debug.mesh.skeleton.bones.map(b=>[b.name,b]));let last=-1;const f=()=>{if(!window.__rec)return;const t=__debug.st.t;if(t!==last&&__debug.st.air>.98){last=t;__rec.push([t,...['左足','右足','左ひざ','右ひざ','左腕','右腕','左ひじ','右ひじ'].flatMap(n=>{const e=B[n].rotation.clone().reorder('YXZ');return[e.x,e.y,e.z]})])}requestAnimationFrame(f)};f()})()`);
  for (let i = 0; i < 6; i++) { await go(1300, i % 2 ? 300 : 600, 110); await go(300, i % 2 ? 650 : 350, 110); }
  await go(700, 400, 200); await wait(600);
  { const R = await D('__rec'); await js('window.__rec=null'); const col = (k) => R.map((r) => r[1 + k]), mm = (k) => [Math.min(...col(k)), Math.max(...col(k))].map((v) => +v.toFixed(2));
    let vmax = 0; for (let i = 1; i < R.length; i++) for (let k = 1; k < R[0].length; k++) vmax = Math.max(vmax, Math.abs(R[i][k] - R[i - 1][k]) / (R[i][0] - R[i - 1][0]));
    console.log('    コマ数', R.length, 'もも前後', mm(0), mm(3), 'もも左右', mm(2), mm(5), 'ひざ', mm(6), mm(9), 'ひざ横', mm(8), mm(11), '腕', mm(14), mm(17), '最大角速度', vmax.toFixed(1));
    ok('もも・ひざが限界内', mm(0)[0] > -0.8 && mm(0)[1] < 0.4 && mm(2)[1] < 0.55 && mm(2)[0] > -0.17 && mm(5)[0] > -0.55 && mm(5)[1] < 0.17 && mm(6)[0] >= -0.02 && mm(9)[0] >= -0.02 && mm(6)[1] < 1.25 && Math.max(...mm(8).map(Math.abs)) < 0.01); ok('急に飛ばない', vmax < 9.5); }
  await snap('hang');
  for (let i = 0; i < 3; i++) { await go(1000, 400, 260); if (i === 2) await snap('right'); await go(600, 400, 260); if (i === 2) await snap('left'); }
  await go(700, 250, 200); await go(700, 600, 260); await snap('down'); await wait(900);
  // 縁に座る
  await go(650, 330, 400); await wait(400); let s = await D('__debug.box'), a = await D('__debug.anchor'); const hip = a.y - s.footPx + s.seatPx; await go(650, 330 + Math.round(515 - hip), 300); await wait(1200);
  await snap('near'); P('mouseUp', c); await wait(1500); await snap('sit'); s = await D('__debug.box'); a = await D('__debug.anchor'); ok('腰が縁に乗る', (await D('__debug.mode')) === 'sit' && Math.abs(a.y - s.footPx + s.seatPx - 500) < 1);
  fake = [{ id: 7, left: 500, top: 560, right: 1200, bottom: 960 }]; await wait(700); const b = await D('__debug.anchor'); ok('ウィンドウと一緒に動く', Math.abs(b.x - a.x - 200) < 1 && Math.abs(b.y - a.y - 60) < 1);
  P('mouseWheel', c = await pt(0.7), { deltaX: 0, deltaY: 240 }); await wait(1500); s = await D('__debug.box'); a = await D('__debug.anchor'); ok('座ったまま拡大しても縁からずれない', Math.abs(a.y - s.footPx + s.seatPx - 560) < 1);
  fake = []; await wait(150); await wait(3000); ok('ウィンドウが消えたら降りて立つ', (await D('__debug.mode')) === 'stand'); await snap('landed');
  // 手前の別ウィンドウに隠れた縁には座らない
};
