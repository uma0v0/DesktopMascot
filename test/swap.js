// モデルの切り替え：下へ消える → 読み込み → 画像がそろってから出てくる
const { BrowserWindow, ipcMain, session } = require('electron'), fs = require('fs'), path = require('path');
module.exports = async ({ w, js, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), log = [], t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1);
  const dir = path.join(process.env.OUT, 'swap'); fs.rmSync(dir, { recursive: true, force: true }); fs.cpSync(path.join(__dirname, '../app/models/default'), dir, { recursive: true });
  // 画像だけ4秒遅らせる
  let texAt = 0; const rf = fs.promises.readFile; fs.promises.readFile = async (f, ...a) => { if (String(f).startsWith(dir) && /\.png$/.test(f)) { log.push('画像の読み込み開始'); await wait(4000); texAt = Date.now(); log.push('画像の読み込み完了'); } return rf(f, ...a); };
  ipcMain.prependListener('m:gone', () => log.push('消えた')); w.webContents.on('did-start-loading', () => log.push('切り替え開始'));
  const peek = () => js(`(()=>{const d=window.__debug,c=document.getElementById('c');return JSON.stringify({v:!!c&&getComputedStyle(c).visibility==='visible',m:d&&d.mode,y:d&&d.anchor.y})})()`).then(JSON.parse).catch(() => null);
  const y0 = (await peek()).y; await js(`api.send('drop',${JSON.stringify(path.join(dir, 'default.pmx'))})`);
  let low = 0, seen = null, early = false, d, reloaded = false;
  for (let i = 0; i < 900; i++) { d = await peek(); if (log.includes('切り替え開始')) reloaded = true; if (d && !reloaded && d.y) low = Math.max(low, d.y - y0); if (d && reloaded && d.v) { if (!texAt) early = true; if (!seen) { seen = d; log.push('登場'); } } if (reloaded && seen && d && d.m === 'stand') break; await wait(25); }
  console.log('    ' + log.join(' → ')); ok('先に下へ消える ' + Math.round(low) + 'px', low > 200 && log.indexOf('消えた') >= 0 && log.indexOf('消えた') < log.indexOf('切り替え開始')); ok('画像がそろうまで出てこない', !early && !!texAt); ok('下から出る', seen && seen.m === 'enter' && seen.y > y0 + 200); ok('元の位置に着く', d.m === 'stand' && Math.abs(d.y - y0) < 2);
  // 消える途中で選び直す
  await wait(500); log.length = 0; reloaded = false; await js("api.send('reset','model')"); await wait(60); await js(`api.send('drop',${JSON.stringify(path.join(dir, 'default.pmx'))})`); await wait(9000); for (let i = 0; i < 100 && (await peek())?.m !== 'stand'; i++) await wait(200);
  ok('途中で選び直しても最後の選択になる', log.filter((x) => x === '切り替え開始').length === 1 && log.includes('画像の読み込み完了'));
  // 壊れたファイル
  fs.writeFileSync(path.join(dir, 'bad.pmx'), 'x'); await js(`api.send('drop',${JSON.stringify(path.join(dir, 'bad.pmx'))})`); await wait(6000); for (let i = 0; i < 100 && (await peek())?.m !== 'stand'; i++) await wait(200);
  const s = BrowserWindow.getAllWindows().find((x) => x !== w); ok('壊れたファイルは仮キャラに戻る', !!s && (await peek()).v && (await s.webContents.executeJavaScript("document.getElementById('modelName').textContent")).includes('ふたば'));
};
