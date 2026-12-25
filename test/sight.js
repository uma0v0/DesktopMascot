// 画面の話：オフ・題名・画像、見ない言葉、外部サービスの許可、画像を読めないモデル
const http = require('http'), { BrowserWindow, powerMonitor, app } = require('electron'), wins = require('../app/windows'), fs = require('fs'), path = require('path');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), reqs = []; let refuse = false, T = [{ title: '猫の動画 - YouTube', app: 'chrome' }, { title: 'メモ', app: 'notepad' }]; powerMonitor.getSystemIdleTime = () => 0; wins.titles = () => T.map((w) => ({ main: true, left: 100, top: 200, right: 900, bottom: 700, ...w }));
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { const j = JSON.parse(b); reqs.push(j); if (refuse && b.includes('image_url')) { r.statusCode = 400; return r.end('{"error":{"message":"no vision"}}'); } r.setHeader('content-type', 'text/event-stream'); r.end('data: {"choices":[{"delta":{"content":"[笑] 猫だ！"}}]}\n\n'); }); }).listen(18768);
  const set = async (o) => { await js(`api.send('update',{ai:${JSON.stringify(o)}})`); await wait(250); }, sys = () => reqs.at(-1).messages[0].content, last = () => reqs.at(-1).messages.at(-1).content, img = () => Array.isArray(last()) && last()[1].image_url.url;
  const say = async (t) => { const n = reqs.length; await js(`api.send('say',${JSON.stringify(t)})`); for (let i = 0; i < 80 && reqs.length === n; i++) await wait(100); await wait(900); };
  await set({ provider: 'custom' }); await set({ url: 'http://127.0.0.1:18768/v1', model: 'm' });
  await say('画面見て'); ok('最初はオフ', !img() && !sys().includes('猫の動画') && sys().includes('見えていない'));
  await set({ sight: 'title' }); await say('やあ'); ok('題名だけ', !img() && sys().includes('猫の動画') && sys().includes('chrome'));
  await set({ sight: 'image' }); await say('やあ'); ok('関係ない話には画像を付けない', !img()); await say('この画面どう思う？'); const u = img(); ok('聞かれたら画像を見る', !!u && u.startsWith('data:image/jpeg;base64,/9j/')); if (u) fs.writeFileSync(path.join(process.env.OUT, 'seen.jpg'), Buffer.from(u.split(',')[1], 'base64')); ok('見たことを表示する', await js("!document.querySelector('#bubble .eye').hidden"));
  const { nativeImage } = require('electron'), size = () => { const u = img(); return u ? nativeImage.createFromBuffer(Buffer.from(u.split(',')[1], 'base64')).getSize() : {}; }; let z = size(); ok('使っている窓だけを切り抜く ' + z.width + 'x' + z.height, z.width === 800 && z.height === 500);
  { const o = T; T = [{ title: '大', app: 'a', left: -8, top: -8, right: 1608, bottom: 1008 }]; await say('画面見て'); z = size(); ok('最大化した窓は画面内に収めて縮める ' + z.width + 'x' + z.height, z.width === 1280 && z.height === 800); T = [{ title: '外', app: 'a', left: 5000, top: 0, right: 5600, bottom: 400 }]; await say('画面見て'); ok('画面の外の窓は題名だけ', !img() && sys().includes('外')); T = o; }
  await say('ありがとう'); ok('画像を会話の記録に残さない', !JSON.stringify(reqs.at(-1)).includes('base64'));
  T = [{ title: '猫の動画', app: 'chrome' }, { title: 'マイパスワード一覧', app: 'notepad' }]; await say('画面見て'); ok('見せたくない窓が開いていれば撮らない', !img() && sys().includes('猫の動画') && !sys().includes('パスワード一覧'));
  T = [{ title: '〇〇銀行 ログイン', app: 'chrome' }]; await say('画面見て'); ok('手前がそれなら題名も送らない', !img() && !sys().includes('銀行')); T = [{ title: '猫の動画', app: 'chrome' }];
  T.unshift({ title: '', app: '1Password', main: false }); await say('画面見て'); ok('名前のない小窓でも撮らない', !img() && sys().includes('猫の動画')); T.shift();
  T.push(...Array.from({ length: 40 }, () => ({ title: 'a', app: 'b' })), { title: 'KeePass', app: 'k' }); await say('画面見て'); ok('奥の窓でも撮らない', !img()); T.length = 1;
  await set({ model: 'x:cloud' }); await say('画面見て'); ok('外部は許可するまで送らない', !img()); await set({ sightOk: true }); await say('画面見て'); ok('許可すれば送る', !!img()); await set({ model: 'm' });
  refuse = true; const n = reqs.length; await say('画面見て'); await wait(800); ok('画像を読めないモデルでも話せる', reqs.length === n + 2 && !img() && (await js('__debug.talk.text')).includes('猫だ')); refuse = false;
await set({ auto: true, every: 0.5 }); const m = reqs.length; for (let i = 0; i < 230 && reqs.length === m; i++) await wait(200); ok('自分から画面の話をする', reqs.length > m && !!img() && last()[0].text.includes('付いている画面を見て')); await set({ auto: false });
  await wait(600); ok('画像を保存しない', !fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8').includes('/9j/')); srv.close();
};
