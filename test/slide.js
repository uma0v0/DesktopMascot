// 登場と退場：下から出て、下へ沈んでから終了すること
const { ipcMain, app, screen } = require('electron'), fs = require('fs'), path = require('path');
module.exports = async ({ w, js, shot, wait }) => {
  const D = async (x) => JSON.parse(await js(`JSON.stringify(${x})`)), ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n);
  const film = async (tag, end) => { const ys = []; for (let i = 0; i < 500; i++) { const d = await D('({y:Math.round(__debug.anchor.y),m:__debug.mode})').catch(() => null); if (!d) break; ys.push(d.y); if (ys.length % 3 === 1 && ys.length < 18) await shot(tag + (ys.length - 1) / 3); if (end(d)) break; await wait(30); } return ys; };
  const up = await film('in', (d) => d.m === 'stand' || d.m === 'sit'); console.log('    登場', up.join(' ')); ok('下から上がる', up[0] > up.at(-1) + 200);
  await wait(1500); const before = await D('__debug.anchor'); let gone = false, quit = false; ipcMain.on('m:gone', () => { gone = true; }); app.quit = () => { quit = true; };
  const { Menu } = require('electron'); w.webContents.send('r:leave'); const down = await film('out', () => gone); console.log('    退場', down.join(' ')); ok('下へ沈んで終わる', gone && down.at(-1) > before.y + 200);
  const s = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'))); ok('次回の位置は変わらない', Math.abs(s.anchor.y - before.y) < 1);
};
