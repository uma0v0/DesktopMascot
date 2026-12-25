// 激しく振ったときの関節の角度と速さを、毎秒60/30/12コマで確かめる
module.exports = async ({ js, wait }) => {
  for (const fps of [60, 30, 12]) for (const [name, path] of Object.entries({
    '左右にゆっくり': 't=>({x:800+200*Math.sin(t*3),y:700})', '左右に激しく': 't=>({x:800+600*Math.sin(t*22),y:700})', '上下に激しく': 't=>({x:800,y:700+400*Math.sin(t*20)})', 'でたらめに飛ばす': 't=>({x:800+600*Math.sin(Math.floor(t*9)*7.3),y:700+350*Math.sin(Math.floor(t*9)*3.1)})' })) {
    const r = JSON.parse(await js(`(()=>{const B=Object.fromEntries(__debug.mesh.skeleton.bones.map(b=>[b.name,b])),N=['左足','右足','左ひざ','右ひざ','左腕','右腕','左ひじ','右ひじ'],R=[];
      __debug.drive(${path},${fps * 6},1/${fps},(i)=>{if(i>${fps})R.push(N.flatMap(n=>{const e=B[n].rotation.clone().reorder('YXZ');return[e.x,e.y,e.z]}))});return JSON.stringify(R)})()`));
    const mm = (k) => { const c = r.map((x) => x[k]); return [Math.min(...c), Math.max(...c)]; }, f = (k) => mm(k).map((v) => v.toFixed(2)).join('〜'); let v = 0, a = 0;
    for (let i = 2; i < r.length; i++) for (let k = 0; k < r[0].length; k++) { v = Math.max(v, Math.abs(r[i][k] - r[i - 1][k]) * fps); a = Math.max(a, Math.abs(r[i][k] - 2 * r[i - 1][k] + r[i - 2][k])); }
    const good = [0, 3].every((k) => mm(k)[0] > -0.78 && mm(k)[1] < 0.38) && mm(2)[0] > -0.15 && mm(2)[1] < 0.53 && mm(5)[0] > -0.53 && mm(5)[1] < 0.15 && [6, 9].every((k) => mm(k)[0] > -0.02 && mm(k)[1] < 1.25) && [8, 11].every((k) => Math.max(...mm(k).map(Math.abs)) < 0.01) && v < 9.5;
    console.log(good ? 'OK' : 'NG', fps + 'fps', name, '| もも前後', f(0), '左右', f(2), '| ひざ', f(6), '| 腕', f(14), '| ひじ', f(19), '| 速さ', v.toFixed(1), 'カクつき', a.toFixed(3));
    await wait(50);
  }
};
