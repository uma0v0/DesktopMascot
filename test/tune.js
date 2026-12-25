// 姿勢の調整：見本の姿勢、つまみの反映、モデルごとの保存、終了後に元へ戻ること
const { BrowserWindow, app } = require('electron'), fs = require('fs'), path = require('path');
module.exports = async ({ w, js, shot, wait }) => {
  const D = async (x) => JSON.parse(await js(`JSON.stringify(${x})`)), ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n);
  await js("api.send('error','テスト')"); await wait(4000); for (let i = 0; i < 60 && (await js('window.__debug&&__debug.mode').catch(() => 0)) !== 'stand'; i++) await wait(400); await wait(1200);
  const s = BrowserWindow.getAllWindows().find((x) => x !== w), sj = (x) => s.webContents.executeJavaScript(x); s.setSize(480, 900);
  const until = async (x, n = 100) => { for (let i = 0; i < n; i++) { if (await js(x)) return true; await wait(150); } return false; }, a0 = await D('__debug.anchor');
  const H = '__debug.H', V = (b) => `(()=>{const v=${b}.getWorldPosition(new (__debug.camera.position.constructor)());return[v.x,v.y,v.z]})()`, set = async (k, v) => { await sj(`(()=>{const r=document.getElementById('t-${k}');r.value=${v};r.oninput()})();0`); await wait(2500); };
  await sj("document.getElementById('pose-sit').click();0"); ok('座る見本', await until("__debug.mode==='sit'&&__debug.st.sit>.98")); await wait(1500);
  let p = await D('__debug.seatPxNow'); await set('sitHeight', 1); ok('座る高さが変わる', (await D('__debug.seatPxNow')) > p + 5); await set('sitHeight', 0);
  p = await D(V('__debug.hands[0].wrist')); await set('lapHeight', 1); let q = await D(V('__debug.hands[0].wrist')); ok('手の高さが変わる ' + (q[1] - p[1]).toFixed(2), q[1] > p[1] + 0.3);
  await sj("document.getElementById('poses').scrollIntoView();0"); await wait(300); await shot('tune_ui', s);
  await sj("document.getElementById('pose-lie').click();0"); ok('寝そべる見本', await until('__debug.st.lie>.97'));
  p = await D(V('__debug.hands[0].wrist')); await set('chinHeight', -1); q = await D(V('__debug.hands[0].wrist')); ok('頬づえの高さが変わる ' + (q[1] - p[1]).toFixed(2), q[1] < p[1] - 0.3);
  await sj("document.getElementById('tuneReset').click();0"); await wait(500); ok('姿勢だけ自動に戻る', (await sj("document.getElementById('t-chinHeight').value")) === '0' && (await sj("document.getElementById('t-lapHeight').value")) === '1');
  await sj("document.getElementById('pose-peek').click();0"); ok('覗く見本', await until("__debug.mode==='peek'&&__debug.st.peek>.97")); p = (await D('__debug.anchor')).x; await set('peekHide', 1); ok('隠れる量が変わる', Math.abs((await D('__debug.anchor')).x - p) > 20);
  await sj("document.getElementById('tuneDone').click();0"); await wait(1500); const a1 = await D('__debug.anchor'); ok('終えると元の場所に戻る', (await js('__debug.mode')) === 'stand' && Math.abs(a1.x - a0.x) < 2 && Math.abs(a1.y - a0.y) < 2);
  await wait(700); const f = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'))); ok('モデルごとに保存', JSON.stringify(f.tune) === JSON.stringify({ [f.model || 'default']: { lapHeight: 1, peekHide: 1 } }) && !f.seated && !f.peek); console.log('   ', JSON.stringify(f.tune));
  await sj("document.getElementById('pose-lie').click();0"); await until('__debug.st.lie>.9'); s.close(); await wait(1500); ok('設定を閉じても元に戻る', (await js('__debug.mode')) === 'stand');
};
