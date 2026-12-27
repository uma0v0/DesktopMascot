// モーション：踊っている間はカーソルを見ない、停止・再生・最初に戻す（VMD に渡したモーションを使う）
const { BrowserWindow } = require('electron');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), J = async (x) => { try { return JSON.parse(await js(`JSON.stringify(${x})`)); } catch { return null; } }, V = process.env.VMD;
  const ready = async (d) => { for (let i = 0; i < 150; i++) { await wait(300); const s = await J('({d:!!__debug.dance,m:__debug.mode})'); if (s && s.d === d && s.m === 'stand') return true; } return false; }, D = () => J('__debug.dance');
  const face = async () => { const r = []; for (const x of [-900, 900]) r.push(await J(`(()=>{const b=__debug.box,h=__debug.headPx;__debug.cursor={x:b.x+h.x+(${x}),y:b.y+h.y};__debug.play(60,1/30);const q=__debug.bones.head.quaternion;return q.y})()`)); return Math.abs(r[1] - r[0]); };
  await ready(false); ok('ふだんはカーソルを見る', await face() > 0.05);
  await js(`api.send('drop',${JSON.stringify(V)})`); ok('踊りだす', await ready(true)); await js("api.send('settings')"); await wait(200);
  await js("api.send('update',{ai:{model:''}});api.send('ask')"); await wait(4000); const s = BrowserWindow.getAllWindows().find((x) => x !== w), U = (x) => s.webContents.executeJavaScript(x), press = async (i) => { await U(`document.getElementById('${i}').click()`); await wait(400); };
  ok('ボタンが出る', await U("!document.getElementById('danceBtns').hidden && document.getElementById('danceToggle').textContent==='停止' && !document.getElementById('danceToggle').disabled"));
  await press('danceToggle'); const a = await D(); ok('踊っている間はカーソルを見ない', await face() < 0.005); await wait(1200); const b = await D(); ok('停止 ' + a.t.toFixed(2), !b.on && a.t === b.t && a.t > 0 && await U("document.getElementById('danceToggle').textContent") === '再生');
  const m = await J('__debug.mesh.morphTargetInfluences[__debug.mesh.morphTargetDictionary["まばたき"]]'); await js("api.send('update',{brightness:0.9})"); await wait(500); ok('止めたまま設定を変えても表情が残る ' + m, m > 0.4 && await J('__debug.mesh.morphTargetInfluences[__debug.mesh.morphTargetDictionary["まばたき"]]') === m);
  await press('danceRewind'); const c = await D(); ok('止めたまま最初に戻す', c.t === 0 && !c.on && Math.abs(await J('__debug.bones.head.quaternion.y')) < 0.01); s.setSize(480, 760); await U('scrollTo(0,0)'); await wait(400); await shot('dance', s);
  await press('danceToggle'); await wait(900); const d = await D(); ok('再生で動きだす ' + d.t.toFixed(2), d.on && d.t > 0); await wait(600); await js("__debug.play(60,1/30);0"); const e0 = (await D()).t; await press('danceRewind'); const e1 = await D(); ok(`再生中に最初に戻す ${e0.toFixed(2)}→${e1.t.toFixed(2)}`, e1.on && e1.t < 1.5 && await J('__debug.mesh.skeleton.bones.every(b=>Number.isFinite(b.quaternion.x))'));
  await press('resetMotion'); ok('標準の待機に戻す', await ready(false)); await wait(500); ok('ボタンが消え、またカーソルを見る', await U("document.getElementById('danceBtns').hidden") && await face() > 0.05);
};
