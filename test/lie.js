// 座る → 触らないと寝そべる → 押すと起きる → また寝そべる → 設定でオフ → 引っぱり上げる
const { screen } = require('electron');
module.exports = async ({ js, shot, wait }) => {
  const D = async (x) => JSON.parse(await js(`JSON.stringify(${x})`)), ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), S = '({m:__debug.mode,lie:__debug.st.lie,sit:__debug.st.sit,air:__debug.st.air,rx:__debug.mesh.rotation.x,a:__debug.anchor,b:__debug.box})';
  let c = { x: 700, y: 300 }; screen.getCursorScreenPoint = () => ({ ...c });
  const until = async (f, n = 100) => { let d; for (let i = 0; i < n; i++) { d = await D(S); if (f(d)) return d; await wait(200); } return d; };
  let d = await until((d) => d.m === 'sit' && d.sit > 0.9 && d.lie < 0.05); ok('はじめは座る', d.m === 'sit' && d.sit > 0.9);
  const y = process.env.LEDGE ? +process.env.LEDGE : 952;
  if (process.env.NARROW) { await js('__debug.st.idle=1000;0'); await wait(3000); d = await D(S); ok('幅の狭い縁では座ったまま', d.lie < 0.02 && d.sit > 0.9); return; }
  d = await until((d) => d.lie > 0.97, 200); ok('触らないと寝そべる', d.lie > 0.97 && d.sit < 0.05); ok('縁の高さに合う', Math.abs(d.a.y - d.b.footPx + d.b.seatPx - y) < 1.5); await shot('lie_full');
  if (process.env.LEDGE) return;
  { // 垂れた髪の上は通し、体の上はつかめる
    c = { x: Math.round(d.a.x), y: 980 }; await wait(2500); ok('縁の下はクリックを通す', !(await js('__debug.hit')));
    let got = false; for (let k = -3; k < 4 && !got; k++) { c = { x: Math.round(d.a.x + k * 25), y: 925 }; await wait(1200); got = await js('__debug.hit'); } ok('体はつかめる', got); c = { x: 700, y: 300 }; }
  const f = []; for (let i = 0; i < 40; i++) { f.push(await js('__debug.bones2.legs[0].knee.quaternion.x')); await wait(150); } ok('足が動く ' + (Math.max(...f) - Math.min(...f)).toFixed(2), Math.max(...f) - Math.min(...f) > 0.15);
  const ev = (t, x, y) => js(`document.getElementById('c').dispatchEvent(new PointerEvent('${t}',{clientX:${x},clientY:${y},button:0,pointerId:1,bubbles:true}));0`);
  await js('HTMLElement.prototype.setPointerCapture=()=>{};0'); await ev('pointerdown', 700, 880); await ev('pointerup', 700, 880); d = await until((d) => d.lie < 0.05 && d.sit > 0.9); ok('押すと起きて座る', d.lie < 0.05 && d.sit > 0.9);
  d = await until((d) => d.lie > 0.97, 200); ok('また寝そべる', d.lie > 0.97);
  await js("api.send('update',{lie:false})"); d = await until((d) => d.lie < 0.03 && d.sit > 0.95); ok('オフなら座る', d.lie < 0.03 && d.sit > 0.95);
  await js("api.send('update',{lie:true})"); d = await until((d) => d.lie > 0.95); ok('オンで寝そべる', d.lie > 0.95);
  await ev('pointerdown', 700, 880); await ev('pointermove', 720, 880); for (let y = 880; y > 600; y -= 40) { c = { x: 720, y }; await wait(60); }
  d = await until((d) => d.air > 0.95 && d.lie < 0.002); ok('持ち上げると普通の姿勢に戻る', d.air > 0.95 && Math.abs(d.rx) < 0.01);
};
