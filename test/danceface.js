// 踊りの目：途中から始まる指定、ずっと閉じる指定、ふつうの指定、踊りの途中で座ったとき（VMDS に3つ、カンマ区切り）
module.exports = async ({ js, shot, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), J = async (x) => { try { return JSON.parse(await js(`JSON.stringify(${x})`)); } catch { return null; } }, [late, shut, normal] = process.env.VMDS.split(',');
  const load = async (f) => { await js(`api.send('drop',${JSON.stringify(f)})`); await wait(2500); for (let i = 0; i < 150; i++) { await wait(300); const s = await J('({d:!!(window.__debug&&__debug.dance),m:window.__debug&&__debug.mode})'); if (s && s.d && s.m === 'stand') break; } await wait(500); };
  const run = (n) => J(`(()=>{const m=__debug.mesh,d=m.morphTargetDictionary,r=[];__debug.play(3,1/30);for(let i=0;i<${n};i++){__debug.play(1,1/30);r.push([+__debug.dance.t.toFixed(2),Math.max(m.morphTargetInfluences[d['まばたき']]||0,m.morphTargetInfluences[d['笑い']]||0)])}return r})()`), open = (r) => r.filter((x) => x[1] < 0.5).length / r.length;
  await load(late); let r = await run(130); ok(`途中から始まる指定でも、最初は目が開いている ${open(r).toFixed(2)}`, r.filter((x) => x[0] < 1).every((x) => x[1] < 0.5));
  await load(shut); await js('__debug.play(90,1/30);0'); r = await run(300); ok(`ずっと閉じる指定なら、普通のまばたきにする ${open(r).toFixed(2)}`, open(r) > 0.85 && r.some((x) => x[1] > 0.5));
  await load(normal); r = await run(130); ok(`ふつうの指定はそのまま ${open(r).toFixed(2)}`, r.filter((x) => x[0] > 2.05 && x[0] < 2.3).every((x) => x[1] > 0.95) && r.filter((x) => x[0] < 1.6 || x[0] > 2.75).every((x) => x[1] < 0.05));
  await js("api.send('update',{fps:30})"); for (let i = 0; i < 200; i++) { const d = await J('(__debug.play(1,1/30),__debug.dance)'); if (d.t > 2.05 && d.t < 2.25) break; } await js("__debug.setPreview('sit');__debug.play(40,1/30);0"); r = await run(120); ok(`目を閉じた瞬間に座っても開く ${open(r).toFixed(2)}`, open(r) > 0.8 && r.some((x) => x[1] < 0.05));
  await js('__debug.setPreview(null);__debug.play(60,1/30);0'); r = await run(130); ok('立つと踊りの表情に戻る', r.some((x) => x[1] > 0.95));
};
