// 時報：毎時1回だけ、話の途中は待つ、過ぎたら言わない、オフで言わない
const http = require('http'), { BrowserWindow } = require('electron');
module.exports = async ({ w, js, wait, shot }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), R = Date; let shift = 0; const real = R.now.bind(R);
  global.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(real() + shift); } static now() { return real() + shift; } };
  const at = (h, m, s = 0) => { const d = new R(2027, 0, 5, h, m, s); shift = d.getTime() - real(); }, said = [], send = w.webContents.send.bind(w.webContents); w.webContents.send = (c, m) => { if (c === 'r:talk' && /時/.test(m.text || '')) said.push(m.text); send(c, m); };
  at(9, 59, 57); await wait(1500); ok('時間前は言わない', !said.length); await wait(5000); ok('0分に言う ' + said, said.join() === '10時だよ' && (await js('__debug.talk.text')).startsWith('10時')); await shot('chime'); await wait(4000); ok('1回だけ', said.length === 1);
  at(11, 30); await wait(2500); ok('過ぎた時報は言わない', said.length === 1); at(0, 0); await wait(2500); ok('0時 ' + said.at(-1), said.at(-1) === '0時だよ');
  const srv = http.createServer((q, r) => { q.resume(); r.setHeader('content-type', 'text/event-stream'); r.write('data: {"choices":[{"delta":{"content":"[笑] お話し中"}}]}\n\n'); setTimeout(() => r.end(), 6000); }).listen(18772);
  await js("api.send('update',{ai:{provider:'custom'}})"); await wait(200); await js("api.send('update',{ai:{url:'http://127.0.0.1:18772/v1',model:'m'}})"); await wait(200); at(12, 59, 58); const n = said.length; await js("api.send('say','やあ')"); await wait(6000); ok('話の途中は待つ', said.length === n && (await js('__debug.talk.text')).includes('お話し中')); await wait(20000); ok('話が終わったら言う ' + said.at(-1), said.at(-1) === '13時だよ'); srv.close();
  await js("api.send('update',{chime:false})"); await wait(300); at(14, 0); await wait(2500); ok('オフなら言わない', said.at(-1) === '13時だよ'); await js("api.send('update',{chime:true})"); await wait(2500); ok('オンにした直後に遅れて言わない', said.at(-1) === '13時だよ');
};
