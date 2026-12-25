// 仮想画面での動作確認
const { app, BrowserWindow, ipcMain } = require('electron'), fs = require('fs'), path = require('path');
const out = process.env.OUT; app.setPath('userData', path.join(out, 'ud' + Date.now()));
if (process.env.PRESET) { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(path.join(app.getPath('userData'), 'settings.json'), process.env.PRESET); }
if (process.env.LEDGE) { const w = require('../app/windows'), f = [{ id: 7, left: process.env.NARROW ? 560 : 200, top: +process.env.LEDGE, right: process.env.NARROW ? 840 : 1300, bottom: 990 }]; w.list = () => f; w.rect = () => f[0]; }
if (process.env.TASKBAR) app.whenReady().then(() => { // 下に48pxのタスクバーがある画面のふりをする
  const { screen } = require('electron'), cut = (d) => ({ ...d, bounds: d.bounds, id: d.id, workArea: { ...d.workArea, height: d.workArea.height - 48 } });
  for (const k of ['getDisplayNearestPoint', 'getPrimaryDisplay']) { const o = screen[k].bind(screen); screen[k] = (...a) => cut(o(...a)); }
});
require('../app/main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(300); const w = BrowserWindow.getAllWindows()[0];
  w.webContents.on('console-message', (e) => { if (!/deprecated/.test(e.message)) console.log('[page]', e.message.slice(0, 300)); });
  const js = (c) => w.webContents.executeJavaScript(c);
  const shot = async (n, win = w) => fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG());
  for (let i = 0; i < 60 && !(await js('!!window.__debug')); i++) await wait(500);
  if (!process.env.EARLY) for (let i = 0; i < 40 && (await js('__debug.mode')) === "enter"; i++) await wait(300);
  if (!process.env.EARLY) await wait(1500);
  try { await require(process.env.CASE)({ w, js, shot, wait, ipcMain, BrowserWindow, app }); } catch (e) { console.log('FAIL', e); }
  app.exit(0);
});
