// 大きさ・影などがモデルごとに残ること、縁に座ったまま切り替えても座り直すこと
const { app } = require('electron'), fs = require('fs'), path = require('path');
module.exports = async ({ js, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), dir = path.join(process.env.OUT, 'pm'); fs.rmSync(dir, { recursive: true, force: true }); fs.cpSync(path.join(__dirname, '../app/models/default'), dir, { recursive: true });
  const A = path.join(dir, 'default.pmx'), get = async () => js('api.get()'), set = async (o) => { await js(`api.send('update',${JSON.stringify(o)})`); await wait(700); };
  const go = async (f) => { await js(f ? `api.send('drop',${JSON.stringify(f)})` : "api.send('reset','model')"); await wait(1500); for (let i = 0; i < 200; i++) { const s = await get().catch(() => null), m = await js('window.__debug&&__debug.mode').catch(() => 0); if (s && s.model === (f || '') && (m === 'stand' || m === 'sit')) break; await wait(200); } await wait(800); };
  await set({ size: 400, brightness: 0.8, shadow: 'floor', tune: { armOpen: 0.5 } });
  await go(A); let s = await get(); ok('初めてのモデルは今の設定を引き継ぐ', s.size === 400 && s.brightness === 0.8); ok('姿勢の調整は引き継がない', !s.tune.armOpen); if (process.env.LEDGE) ok('同じ縁に座り直す', (await js('__debug.mode')) === 'sit');
  await set({ size: 700, brightness: 1.3, shadow: 'none', outline: false }); await go(''); s = await get(); ok('元のモデルの設定に戻る', s.size === 400 && s.brightness === 0.8 && s.shadow === 'floor' && s.outline === true && s.tune.armOpen === 0.5);
  if (process.env.LEDGE) ok('大きさが変わっても座り直す', (await js('__debug.mode')) === 'sit');
  await go(A); s = await get(); ok('もう一方の設定も残っている', s.size === 700 && s.brightness === 1.3 && s.shadow === 'none' && s.outline === false); ok('表示の大きさも合う', Math.abs((await js('__debug.cur')) - 700) < 2);
  await set({ topmost: false }); await go(''); s = await get(); ok('共通の設定は変わらない', s.topmost === false && !('looks' in s));
  await wait(600); const f = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'))); ok('ファイルに両方残る', f.looks.default.size === 400 && f.looks[A].size === 700);
};
