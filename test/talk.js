// 偽のAIサーバーを相手に、設定 → 話しかける → 吹き出しと口 → 消える、までを通す
const http = require('http'), { BrowserWindow, app, screen } = require('electron'), fs = require('fs'), path = require('path');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), reqs = []; let mode = 'ok', c = { x: 5, y: 5 }; screen.getCursorScreenPoint = () => ({ ...c }); let ig; const o = w.setIgnoreMouseEvents.bind(w); w.setIgnoreMouseEvents = (v) => { ig = v; o(v); };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => { reqs.push({ u: q.url, a: q.headers.authorization, b: b && JSON.parse(b) });
    if (q.url === '/v1/models') return r.end('{"data":[{"id":"mock-chat"},{"id":"mock-embed"}]}'); if (mode === 'bad') { r.statusCode = 401; return r.end('{"error":{"message":"bad"}}'); }
    r.setHeader('content-type', 'text/event-stream'); await wait(1200); for (const t of ['[笑]', 'こんにちは！', '今日はクリスマスイブだね。', 'あったかい飲みものでも飲みながら、のんびりしよう？']) { r.write('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n'); await wait(300); } r.end('data: [DONE]\n\n'); }); }).listen(18765);
  await js("api.send('ask')"); await wait(4000); const s = BrowserWindow.getAllWindows().find((x) => x !== w), sj = (x) => s.webContents.executeJavaScript(x); ok('未設定なら設定画面へ案内', !!s && /サービスとモデル/.test(await js("document.getElementById('bubble').textContent"))); s.setSize(480, 820);
  const setv = (id, v, e = 'change') => sj(`(()=>{const x=document.getElementById('${id}');x.value=${JSON.stringify(v)};x.dispatchEvent(new Event('${e}'))})();0`);
  await setv('aiProvider', 'custom'); await wait(500); await setv('aiUrl', 'http://127.0.0.1:18765/v1'); await wait(500); await sj("document.getElementById('aiKey').value='SECRET-123';document.getElementById('aiKeySave').click();0"); await wait(2000);
  ok('モデル一覧', (await sj("[...document.getElementById('aiModel').options].map(o=>o.value).join()")) === ',mock-chat'); await setv('aiModel', 'mock-chat'); await sj("document.getElementById('personaNew').click();0"); await wait(600); await setv('persona', 'ねこの口調', 'input'); await wait(1200); await sj("document.getElementById('sec-ai').scrollIntoView();0"); await wait(300); await shot('ai_ui', s);
  const all = JSON.stringify(await js('api.get()')) + JSON.stringify(await sj('api.get()')); ok('キーが画面側へ渡らない', !all.includes('SECRET') && !all.includes('aiKeys'));
  const file = fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8'); ok('キーを平文で保存しない', !file.includes('SECRET')); s.close(); await wait(500);
  for (let i = 0; i < 60 && (await js("__debug.talk.text")); i++) await wait(400);
  await js("api.send('ask')"); await wait(1200); ok('入力欄が開いて入力できる', await js("document.activeElement===document.querySelector('#ask input')"));
  const r = JSON.parse(await js("(()=>{const b=document.getElementById('ask').getBoundingClientRect();return JSON.stringify([b.left+b.width/2,b.top+b.height/2,b.left,b.right,b.top,b.bottom,innerWidth,innerHeight])})()")); const wb = w.getBounds(); c = { x: Math.round(wb.x + r[0]), y: Math.round(wb.y + r[1]) }; await wait(1200); ok('入力欄はクリックを受ける', ig === false); ok('画面内に収まる', r[2] >= 0 && r[3] <= r[6] && r[4] >= 0 && r[5] <= r[7]); c = { x: 5, y: 5 };
  await js("(()=>{const i=document.querySelector('#ask input');i.value='こんにちは';document.getElementById('ask').requestSubmit()})();0"); await wait(600); ok('考え中の表示', await js("document.getElementById('bubble').classList.contains('wait')")); let lips = 0, smile = 0;
  for (let i = 0; i < 60; i++) { const d = JSON.parse(await js("JSON.stringify([Math.max(...__debug.st.lips),__debug.st.smile,__debug.talk.text])")); lips = Math.max(lips, d[0]); smile = Math.max(smile, d[1]); if (i === 28) await shot('talk'); if (d[2].endsWith('しよう？')) break; await wait(150); }
  ok('返事が全部出る', (await js('__debug.talk.text')) === 'こんにちは！今日はクリスマスイブだね。あったかい飲みものでも飲みながら、のんびりしよう？'); await shot('talk2'); ok('口が動く ' + lips.toFixed(2), lips > 0.2 || !(await js('__debug.used.m0'))); ok('笑う ' + smile.toFixed(2), smile > 0.5);
  const q = reqs.at(-1); ok('性格と時刻を送る', q.a === 'Bearer SECRET-123' && q.b.messages[0].content.includes('ねこの口調') && /\d+時|\d+:\d+/.test(q.b.messages[0].content));
  await js("(()=>{const i=document.querySelector('#ask input');i.value='ありがとう';document.getElementById('ask').requestSubmit()})();0"); await wait(4500); ok('前の会話を覚えている', reqs.at(-1).b.messages.length === 4 && reqs.at(-1).b.messages[2].content.startsWith('[笑] こんにちは！'));
  for (let i = 0; i < 80 && !(await js("!document.getElementById('bubble').classList.contains('on')")); i++) await wait(400); ok('しばらくすると消える', await js("!document.getElementById('bubble').classList.contains('on')"));
  // 入力欄の自動終了
  const isOpen = () => js('__debug.talk.isOpen'), submit = (t) => js(`(()=>{const i=document.querySelector('#ask input');i.value='${t}';document.getElementById('ask').requestSubmit()})();0`), until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return (Date.now() - t) / 1000; await wait(200); } return 0; };
  await js("api.send('ask')"); await wait(800); await submit('やあ'); await until(async () => (await js('__debug.talk.text')).endsWith('しよう？'), 20000); ok('返事が出た直後は開いている', await isOpen());
  await js("(()=>{const i=document.querySelector('#ask input');i.value='書きかけ';i.dispatchEvent(new Event('input'))})();0"); await wait(12500); ok('書きかけなら閉じない', await isOpen());
  await js("(()=>{const i=document.querySelector('#ask input');i.value='';i.dispatchEvent(new Event('input'))})();0"); const sec = await until(async () => !(await isOpen()), 16000); ok('しばらくすると閉じる ' + sec.toFixed(1) + '秒', sec > 8 && sec < 13);
  await js("api.send('ask')"); await wait(800); const sec2 = await until(async () => !(await isOpen()), 26000); ok('開いただけでも閉じる ' + sec2.toFixed(1) + '秒', sec2 > 16);
  await js("api.send('ask')"); await wait(800);
  mode = 'bad'; await js("(()=>{const i=document.querySelector('#ask input');i.value='x';document.getElementById('ask').requestSubmit()})();0"); await wait(1800); ok('エラーを日本語で知らせる', /APIキーが違う/.test(await js('__debug.talk.text'))); srv.close();
};
