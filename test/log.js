// 会話ログ：日ごとに残る、画面の題名は書かない、忘れても残る、オフで止まる
const http = require('http'), fs = require('fs'), path = require('path'), { app, BrowserWindow } = require('electron'), wins = require('../app/windows');
module.exports = async ({ w, js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), dir = path.join(app.getPath('userData'), 'logs'); wins.titles = () => [{ title: '秘密の題名', app: 'x', main: true }];
  const srv = http.createServer((q, r) => { q.resume(); q.on('end', () => { r.setHeader('content-type', 'text/event-stream'); r.end('data: {"choices":[{"delta":{"content":"[笑] やっほー"}}]}\n\n'); }); }).listen(18769);
  const up = async (o) => { await js(`api.send('update',{ai:${JSON.stringify(o)}})`); await wait(250); }, say = async (t) => { await js(`api.send('say',${JSON.stringify(t)})`); await wait(2500); }, read = () => fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
  await up({ provider: 'custom' }); await up({ url: 'http://127.0.0.1:18769/v1', model: 'm', sight: 'title' }); await say('こんにちは'); let t = read(); console.log(JSON.stringify(t));
  ok('日ごとのファイル', /^\d{4}-\d\d-\d\d\.txt$/.test(fs.readdirSync(dir)[0])); ok('両方の言葉が残る', /^\ufeff\[\d\d:\d\d\] あなた: こんにちは\r\n\[\d\d:\d\d\] [^:]+: やっほー\r\n$/.test(t)); ok('題名は書かない', !t.includes('秘密'));
  await js("api.send('aiForget')"); await say('二回目'); ok('忘れてもログは残り、続きに足す', read().startsWith(t) && read().includes('二回目')); t = read(); await up({ log: false }); await say('書かないで'); ok('オフなら書かない', read() === t);
  await js("api.send('update',{ai:{model:''}})"); await wait(300); await js("api.send('ask')"); await wait(4000); const s = BrowserWindow.getAllWindows().find((x) => x !== w); s.setSize(480, 760); await s.webContents.executeJavaScript("document.getElementById('aiTry').scrollIntoView();0"); await wait(500); await shot('log', s); srv.close();
};
