// 裏の画面を止めない：半透明の印、押しても対象を奪わない、入力欄とメニューの間だけ受け取る
const { Menu } = require('electron');
module.exports = async ({ w, js, wait }) => {
  const ok = (n, v) => console.log(v ? 'OK  ' : 'NG  ', n), log = [], b = w.getNativeWindowHandle(), me = String(b.length >= 8 ? b.readBigInt64LE() : b.readInt32LE());
  let can = false, fg = '99', skip = true, top = true; const T = w.setAlwaysOnTop.bind(w); w.setAlwaysOnTop = (v, l) => { top = v; T(v, l); }; w.isFocusable = () => can; w.setFocusable = (v) => { can = v; skip = !v; log.push('f' + v); fg = v ? fg : top ? '50' : fg === me ? '99' : fg; }; w.setSkipTaskbar = (v) => { skip = v; }; w.focus = () => { if (can) fg = me; };
  const src = require('fs').readFileSync(require.resolve('../app/main.js'), 'utf8'); ok('最初から対象を奪わない設定', /focusable: false/.test(src) && /setOpacity\(0\.998\)/.test(src) && Math.floor(0.998 * 255) < 255);
  await js("api.send('hit',true)"); await js("api.send('drag',true)"); await js("api.send('drag',false)"); await wait(300); ok('押しても移動しても裏のアプリのまま', fg === '99' && !can);
  await js("api.send('update',{ai:{provider:'ollama',model:'m'}})"); await wait(300); await js("api.send('ask')"); await wait(600); ok('入力欄を開くと文字を打てる', fg === me && can && skip && await js("document.activeElement.tagName==='INPUT'"));
  await js("document.querySelector('#ask input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await wait(400); ok('閉じると元のアプリへ返す', fg === '99' && !can && top);
  await js("api.send('ask')"); await wait(500); fg = '77'; await js("document.querySelector('#ask input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await wait(400); ok('別のアプリへ移っていたらそのまま', fg === '77' && !can);
  let cb; Menu.prototype.popup = function (o) { cb = o.callback; }; fg = '99'; await js("api.send('menu')"); await wait(300); ok('メニューの間は受け取る', fg === me); cb(); await wait(500); ok('メニューを閉じると返す', fg === '99' && !can);
  await js("api.send('menu')"); await wait(200); cb(); await js("api.send('ask')"); await wait(600); ok('メニューから話しかけても入力できる', fg === me && can);
};
