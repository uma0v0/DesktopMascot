// 吹き出しと入力欄。文字が出ている間だけ口を動かす
const css = `
.talk{position:absolute;font:14px/1.6 "Yu Gothic UI","Meiryo UI","Noto Sans CJK JP",sans-serif;color:#2f2a2b;box-sizing:border-box;visibility:hidden;opacity:0;transition:opacity .16s}
.talk.on{visibility:visible;opacity:1}
#bubble{width:max-content;max-width:300px;min-width:52px;padding:10px 14px;background:#fff;border:1.5px solid #cfc8bd;border-radius:14px;box-shadow:0 4px 14px rgba(0,0,0,.22);cursor:pointer;overflow-wrap:anywhere;white-space:pre-wrap}
#bubble .body{max-height:230px;overflow:hidden auto}
#bubble::after{content:"";position:absolute;bottom:14px;width:11px;height:11px;background:#fff;border:solid #cfc8bd;border-width:0 1.5px 1.5px 0}
#bubble.left::after{right:-7px;transform:rotate(-45deg)}#bubble.right::after{left:-7px;transform:rotate(135deg)}
#bubble .eye{margin-top:4px;font-size:11px;color:#756d67}#bubble .eye.data{margin-top:6px;padding-top:6px;border-top:1px solid #e6e0d7;font-size:12.5px;color:#4a4341}
#bubble.err{color:#8c2f1f}#bubble.wait .body::after{content:"…";animation:w 1.2s steps(4) infinite;display:inline-block;overflow:hidden;width:1.1em}@keyframes w{from{width:0}}
#ask{display:flex;gap:6px;width:300px;padding:6px;background:#fff;border:1.5px solid #2f7078;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.22)}
#ask input{flex:1;min-width:0;border:0;outline:0;font:inherit;color:inherit;background:none;padding:4px 6px}#ask button{border:0;border-radius:8px;background:#2f7078;color:#fff;font:inherit;padding:4px 12px;cursor:pointer}#ask button:disabled{opacity:.45;cursor:default}
@media (prefers-reduced-motion:reduce){#bubble.wait .body::after{animation:none;width:auto}.talk{transition:none}}`;
const ROWS = ['あかさたなはまやらわがざだばぱぁゃ', 'いきしちにひみりぎじぢびぴぃ', 'うくすつぬふむゆるぐずづぶぷぅゅっ', 'えけせてねへめれげぜでべぺぇ', 'おこそとのほもよろをごぞどぼぽぉょ'];
function vowel(ch) {
  const k = ch >= 'ァ' && ch <= 'ヶ' ? String.fromCharCode(ch.charCodeAt(0) - 96) : ch, i = ROWS.findIndex((r) => r.includes(k));
  if (i >= 0) return i; if (/[、。！？!?…\s「」・,.]/.test(ch) || ch === 'ん') return -1; return ch.charCodeAt(0) % 5; // 漢字や英字は見た目だけ動かす
}
export function createTalk(api, place) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  const bubble = Object.assign(document.createElement('div'), { id: 'bubble', className: 'talk' }), body = Object.assign(document.createElement('div'), { className: 'body' }); bubble.setAttribute('role', 'status'); const eye = Object.assign(document.createElement('div'), { className: 'eye', textContent: '画面を見て話しています', hidden: true }); bubble.append(body, eye);
  const form = Object.assign(document.createElement('form'), { id: 'ask', className: 'talk' }), input = Object.assign(document.createElement('input'), { type: 'text', maxLength: 500, placeholder: '話しかける…', autocomplete: 'off' }), send = Object.assign(document.createElement('button'), { textContent: '送る' });
  input.setAttribute('aria-label', '話しかける言葉'); form.append(input, send); document.body.append(bubble, form);
  let full = '', shown = 0, acc = 0, waiting = false, finished = true, hideIn = 0, open = false, closeIn = 0, auto = false, composing = false, mouth = -1, mood = '普', moodT = 0, clock = performance.now();
  const show = (on) => bubble.classList.toggle('on', on);
  const hide = () => { show(false); full = body.textContent = ''; shown = 0; mouth = -1; finished = true; waiting = false; };
  const close = () => { if (!open) return; open = false; form.classList.remove('on'); input.blur(); api.send('asked'); };
  bubble.onclick = () => { if (getSelection().toString()) return; if (shown < full.length) { shown = full.length; body.textContent = full; } else if (finished) hide(); };
  form.onsubmit = (e) => { e.preventDefault(); const t = input.value.trim(); if (!t || ((waiting || !finished) && !auto)) return; input.value = ''; closeIn = 10; api.send('say', t); };
  input.onkeydown = (e) => { if (e.key === 'Escape' && !e.isComposing) close(); };
  // 書きかけは消さない。変換中も入力中とみなす
  input.addEventListener('compositionstart', () => { composing = true; }); input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('input', () => { closeIn = 10; });
  return {
    open() { open = true; closeIn = 20; form.classList.add('on'); setTimeout(() => input.focus(), 30); }, close,
    get isOpen() { return open; },
    // 返事の途中経過。wait=考え中、text=ここまでの文、done=終わり
    receive(m) {
      if (m.done && !m.text) { hide(); send.disabled = false; return; }
      eye.hidden = !m.saw && !m.from; eye.textContent = m.from || '画面を見て話しています'; eye.classList.toggle('data', !!m.from?.includes('\n'));
      if (m.wait) { hide(); waiting = true; finished = false; bubble.className = 'talk on wait'; }
      else { if (m.text !== full && !m.text.startsWith(full.slice(0, shown))) shown = 0; waiting = !m.text && !m.done; full = m.text; bubble.className = 'talk on' + (m.error ? ' err' : '') + (waiting ? ' wait' : ''); finished = !!m.done; hideIn = 3.5 + (full.length + (m.from || '').length * 0.5) * 0.11; mood = m.mood || '普'; if (m.done && !m.error) moodT = Math.min(8, 1.5 + full.length * 0.07); if (m.error) { shown = full.length; body.textContent = full; } }
      auto = !!m.auto && !m.done; send.disabled = !finished && !auto;
    },
    hitTest(x, y) { return [[bubble, bubble.classList.contains('on')], [form, open]].some(([el, on]) => { if (!on) return false; const r = el.getBoundingClientRect(); return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6; }); },
    step(_dt, pointer) {
      const t = performance.now(), dt = Math.min((t - clock) / 1000, 1); clock = t; // 描画が遅くても、読む速さは変えない
      if (shown < full.length) { acc += dt * 15; while (acc >= 1 && shown < full.length) { acc--; mouth = vowel(full[shown]); shown++; } body.textContent = full.slice(0, shown); body.scrollTop = 1e6; } else mouth = -1;
      moodT -= dt;
      const over = pointer && this.hitTest(pointer.x, pointer.y);
      if (finished && shown >= full.length && bubble.classList.contains('on') && !over && (hideIn -= dt) <= 0) hide();
      // 入力欄は、返事が出終わってからしばらく触らなければ閉じる
      if (open) { if (!finished || shown < full.length) closeIn = 10; else if (over) closeIn = Math.max(closeIn, 5); else if (!input.value && !composing && (closeIn -= dt) <= 0) close(); }
      if (!open && !bubble.classList.contains('on')) return;
      // 頭の横の、広い側に置く
      const p = place(), side = p.x > p.area.x + p.area.width / 2 ? 'left' : 'right', put = (el, bottom) => {
        const w = el.offsetWidth, h = el.offsetHeight, x = side === 'left' ? p.x - p.r - 14 - w : p.x + p.r + 14;
        const L = Math.min(Math.max(x, p.area.x + 6), p.area.x + p.area.width - w - 6), Y = Math.min(Math.max(bottom - h, p.area.y + 6), p.area.y + p.area.height - h - 6);
        el.style.left = Math.round(L) + 'px'; el.style.top = Math.round(Y) + 'px'; return Y;
      };
      bubble.classList.toggle('left', side === 'left'); bubble.classList.toggle('right', side === 'right');
      let base = p.y + 14; if (open) { const top = put(form, base + 46); base = Math.min(base, top - 10); } put(bubble, base);
    },
    get mouth() { return mouth; }, get talking() { return shown < full.length; }, get mood() { return moodT > 0 || (shown < full.length && !finished) ? mood : '普'; }, get text() { return body.textContent; }, get busy() { return waiting || !finished; }
  };
}
