// 復帰：通知が来ない、窓がずれた、グラフィックのリセット、描画の停止
const { screen, powerMonitor } = require('electron');
module.exports = async ({ w, js, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n); let c = { x: 5, y: 5 }, state = 'active', n = 0; screen.getCursorScreenPoint = () => ({ ...c }); powerMonitor.getSystemIdleState = () => state;
  const J = async (x) => { try { return JSON.parse(await js(`JSON.stringify(${x})`)); } catch { return null; } }, body = async () => { const a = await J('({...__debug.anchor,cur:__debug.cur})'); return { x: Math.round(a.x), y: Math.round(a.y - a.cur * 0.45) }; };
  const P = (t, p) => { const b = w.getBounds(); w.webContents.sendInputEvent({ type: t, x: p.x - b.x, y: p.y - b.y, button: 'left', clickCount: 1 }); };
  const drag = async () => { c = { x: 5 + n++, y: 5 }; await wait(700); c = await body(); await wait(1500); const a = await J('__debug.anchor'); P('mouseDown', c); await wait(100); for (let i = 0; i < 12; i++) { c = { x: c.x + (n % 2 ? -15 : 15), y: c.y - 4 }; P('mouseMove', c); await wait(60); } P('mouseUp', c); await wait(400); const b = await J('__debug.anchor'); return Math.abs(b.x - a.x) > 80; };
  const ready = async () => { for (let i = 0; i < 150; i++) { await wait(300); if (await J('!!window.__debug && __debug.mode!=="leave"')) break; } await wait(6000); };
  ok('ふつうに動かせる', await drag());
  powerMonitor.emit('lock-screen'); state = 'locked'; await wait(3500); c = { x: 50, y: 60 }; await wait(400); const t0 = await J('__debug.st.t'); await wait(600); ok('ロック中は止まる', await J('__debug.st.t') === t0); state = 'active'; ok('解除の通知が無くても動かせる', await drag());
  powerMonitor.emit('suspend'); await wait(3500); ok('スリープ復帰の通知が無くても動かせる', await drag());
  const b = w.getBounds(); w.setBounds({ ...b, x: b.x + 60, y: b.y + 40 }); await wait(200); console.log('   ずれ', w.getBounds().x - b.x); await wait(1800); ok('ずれた窓を戻す', Math.abs(w.getBounds().x - b.x) <= 2); ok('その後も動かせる', await drag());
  let loads = 0; w.webContents.on('did-finish-load', () => loads++); const a0 = await J('__debug.anchor');
  await js("__debug.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()"); await wait(5500); await ready(); ok('グラフィックが失われても戻る', loads === 1 && await drag()); 
  await wait(6000); await js('window.requestAnimationFrame=()=>0;0'); for (let i = 0; i < 130 && loads < 2; i++) { c = { x: 20 + (i % 50), y: 30 }; await wait(1000); } await ready(); ok('描画が止まっても戻る', loads === 2 && await drag());
};
