// 調べもの：会話の中での流れ
const http = require('http'), { net, BrowserWindow } = require('electron');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), reqs = [], out = [], real = net.fetch.bind(net); let slow = 0;
  net.fetch = async (u, o) => { if (!/wikipedia|open-meteo|gsi/.test(u)) return real(u, o); out.push(u); if (slow) await new Promise((r, x) => { const t = setTimeout(r, slow); o.signal.addEventListener('abort', () => { clearTimeout(t); x(new Error('a')); }); }); const t = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `2026-12-${24 + i}`);
    return { ok: true, json: async () => (u.includes('meteo') ? { current: { temperature_2m: 8, weather_code: 1 }, daily: { time: t, weather_code: t.map(() => 63), temperature_2m_max: t.map(() => 9), temperature_2m_min: t.map(() => 2), precipitation_probability_max: t.map(() => 80) } } : { query: { pages: { 1: { index: 1, title: 'ネコ', extract: 'ネコは哺乳類。秘密の印ZZZ' } } } }) }; };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { reqs.push(JSON.parse(b)); r.setHeader('content-type', 'text/event-stream'); r.end('data: {"choices":[{"delta":{"content":"[笑] 明日は雨みたい。傘を持っていってね！"}}]}\n\n'); }); }).listen(18771);
  const up = async (o) => { await js(`api.send('update',{ai:${JSON.stringify(o)}})`); await wait(250); }, last = () => reqs.at(-1).messages.at(-1).content, eye = () => js("(e=>e.hidden?'':e.textContent)(document.querySelector('#bubble .eye'))"), say = async (t) => { const n = reqs.length; await js(`api.send('say',${JSON.stringify(t)})`); for (let i = 0; i < 80 && reqs.length === n; i++) await wait(100); await wait(1200); };
  await up({ provider: 'custom' }); await up({ url: 'http://127.0.0.1:18771/v1', model: 'm' });
  await say('こんにちは'); ok('ふだんは何も送らない', !out.length && last() === 'こんにちは' && reqs.at(-1).messages[0].content.includes('調べたふり'));
  await say('明日の天気は？'); ok('場所を聞く', !out.length && last().includes('市区町村')); await say('横浜だよ'); ok('答えた場所で調べる', out.length === 1 && out[0].includes('latitude=35.44') && last().includes('横浜') && (await eye()).includes('明日 雨 最高9℃')); await wait(2500); await shot('search');
  await say('ありがとう'); ok('出典の表示は残らない', (await eye()) === '' && out.length === 1);
  await say('猫を調べて'); ok('Wikipediaを渡す', last().includes('秘密の印ZZZ') && (await eye()) === 'Wikipedia「ネコ」より'); await say('へえ'); ok('結果は記録に残さない', !JSON.stringify(reqs.at(-1)).includes('ZZZ') && JSON.stringify(reqs.at(-1)).includes('猫を調べて'));
  await up({ place: '大阪' }); await say('今日の天気は？'); ok('登録した場所を使う', out.at(-1).includes('latitude=34.69'));
  slow = 4000; const n = reqs.length; await js("api.send('say','犬を調べて')"); await wait(900); ok('調べている間の表示', (await eye()) === '調べています'); await js("api.send('aiForget')"); await wait(800); ok('途中でやめられる', !(await js("document.querySelector('#bubble').classList.contains('on')")) && reqs.length === n); slow = 0; await say('やあ'); ok('やめた後も話せる', reqs.length === n + 1);
  await up({ web: false }); const k = out.length; await say('猫を調べて'); ok('オフなら調べない', out.length === k && last() === '猫を調べて'); await up({ web: true });
  await js("api.send('update',{ai:{model:''}})"); await wait(300); await js("api.send('ask')"); await wait(4000); const s = BrowserWindow.getAllWindows().find((x) => x !== w); s.setSize(480, 760); await s.webContents.executeJavaScript("document.getElementById('aiAuto').scrollIntoView();0"); await wait(500); await shot('searchset', s); srv.close();
};
