// 自分から話す間隔と、途中で話しかけたときの優先
const http = require('http'), { BrowserWindow, powerMonitor } = require('electron');
module.exports = async ({ w, js, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), at = []; let slow = false; powerMonitor.getSystemIdleTime = () => 0;
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => { const c = JSON.parse(b).messages.at(-1).content, self = c.startsWith('（相手は'); at.push([Date.now(), self]); r.setHeader('content-type', 'text/event-stream'); const t = self ? ['[笑]', 'ねえねえ、', 'ちょっと', '休憩しない？'] : ['[普]', 'うん、聞いてるよ']; for (const x of t) { r.write('data: ' + JSON.stringify({ choices: [{ delta: { content: x } }] }) + '\n\n'); if (self && slow) await wait(1500); } r.end(); }); }).listen(18766);
  await js("api.send('update',{ai:{provider:'custom'}})"); await wait(200); await js("api.send('update',{ai:{url:'http://127.0.0.1:18766/v1',model:'m',auto:true,every:0.5}})"); await wait(200); await js("api.send('ask')"); await wait(900); ok('30秒を選べる', (await js('api.get()')).ai.every === 0.5);
  const t0 = Date.now(); while (at.length < 2 && Date.now() - t0 < 110000) await wait(300); const g = at.length > 1 ? (at[1][0] - at[0][0]) / 1000 : 0; ok('間隔 ' + g.toFixed(0) + '秒', g > 22 && g < 45 && at.every((x) => x[1]));
  slow = true; const n = at.length; while (at.length === n && Date.now() - t0 < 170000) await wait(100); await wait(1800); await js("api.send('ask')"); await wait(400); await js("(()=>{const i=document.querySelector('#ask input');i.value='ねえ';document.getElementById('ask').requestSubmit()})();0"); await wait(3500);
  ok('話の途中でも送れる', at.at(-1)[1] === false && (await js('__debug.talk.text')).startsWith('うん、聞いて')); await wait(5000); ok('古い返事が割り込まない', !(await js('__debug.talk.text')).includes('休憩'));
  await js("api.send('update',{ai:{auto:false}})"); const m = at.length; await wait(40000); ok('オフなら話さない', at.length === m); srv.close();
};
