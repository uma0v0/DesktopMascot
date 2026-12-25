// 開いているウィンドウの位置を調べる（読み取りだけ。ほかのアプリは操作しない）
let U = null, error = '';
function init() {
  if (U || error || process.platform !== 'win32') return U;
  try {
    const koffi = require('koffi'), user32 = koffi.load('user32.dll'), dwm = koffi.load('dwmapi.dll');
    const RECT = koffi.struct('MASCOT_RECT', { left: 'int', top: 'int', right: 'int', bottom: 'int' });
    U = {
      koffi, RECT,
      GetTopWindow: user32.func('intptr_t __stdcall GetTopWindow(intptr_t h)'),
      GetWindow: user32.func('intptr_t __stdcall GetWindow(intptr_t h, uint32_t cmd)'),
      FindWindowW: user32.func('intptr_t __stdcall FindWindowW(str16 c, str16 t)'),
      GetWindowTextW: user32.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *s, int n)'),
      GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32_t *p)'),
      OpenProcess: koffi.load('kernel32.dll').func('intptr_t __stdcall OpenProcess(uint32_t a, int b, uint32_t p)'),
      CloseHandle: koffi.load('kernel32.dll').func('int __stdcall CloseHandle(intptr_t h)'),
      ImageName: koffi.load('kernel32.dll').func('int __stdcall QueryFullProcessImageNameW(intptr_t h, uint32_t f, _Out_ uint16_t *s, _Inout_ uint32_t *n)'),
      IsWindow: user32.func('int __stdcall IsWindow(intptr_t h)'),
      IsWindowVisible: user32.func('int __stdcall IsWindowVisible(intptr_t h)'),
      IsIconic: user32.func('int __stdcall IsIconic(intptr_t h)'),
      GetWindowLongW: user32.func('int32_t __stdcall GetWindowLongW(intptr_t h, int i)'),
      GetWindowTextLengthW: user32.func('int __stdcall GetWindowTextLengthW(intptr_t h)'),
      GetWindowRect: user32.func('int __stdcall GetWindowRect(intptr_t h, _Out_ MASCOT_RECT *r)'),
      DwmRect: dwm.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t h, uint32_t a, _Out_ MASCOT_RECT *r, uint32_t n)'),
      DwmInt: dwm.func('int32_t __stdcall DwmGetWindowAttribute(intptr_t h, uint32_t a, _Out_ uint32_t *r, uint32_t n)')
    };
  } catch (e) { error = String(e?.message || e); console.error('[windows]', error); }
  return U;
}
function rawRect(h) {
  const r = {};
  if (U.DwmRect(h, 9, r, 16) === 0 && r.right > r.left) return r; // 影を除いた見た目どおりの枠
  return U.GetWindowRect(h, r) ? r : null;
}
const shown = (h) => { if (!U.IsWindowVisible(h) || U.IsIconic(h)) return false; const c = [0]; return !(U.DwmInt(h, 14, c, 4) === 0 && c[0]); };
// 手前から順に並べた一覧（物理ピクセル）
function list(own) {
  if (!init()) return [];
  const out = [];
  try {
    for (let h = U.GetTopWindow(0), n = 0; h && n < 2000; h = U.GetWindow(h, 2), n++) {
      if (own.has(String(h)) || !shown(h)) continue;
      const ex = U.GetWindowLongW(h, -20);
      if (ex & 0x20 || ex & 0x80 || !U.GetWindowTextLengthW(h)) continue; // クリックが通るもの、補助の小窓、名前なし
      const r = rawRect(h); if (r && r.right - r.left > 1 && r.bottom - r.top > 1) out.push({ id: h, ...r });
    }
  } catch (e) { error = String(e?.message || e); }
  return out;
}
function rect(id) { try { return init() && U.IsWindow(id) && shown(id) ? rawRect(id) : null; } catch { return null; } }
// タスクバーが自分より手前に来ているか
function taskbarAbove(own) {
  if (!init()) return false;
  try { const bar = U.FindWindowW('Shell_TrayWnd', null); if (!bar) return false;
    for (let h = U.GetWindow(own, 3), n = 0; h && n < 300; h = U.GetWindow(h, 3), n++) if (h === bar) return true;
  } catch (e) { error = String(e?.message || e); }
  return false;
}
const wide = (b, n) => String.fromCharCode(...b.subarray(0, n));
function titleOf(h) { const b = new Uint16Array(512); return wide(b, Math.max(0, U.GetWindowTextW(h, b, 512))); }
function appOf(h) {
  const p = [0]; U.GetWindowThreadProcessId(h, p); const k = p[0] && U.OpenProcess(0x1000, 0, p[0]); if (!k) return '';
  try { const b = new Uint16Array(1024), n = [1024]; return U.ImageName(k, 0, b, n) ? wide(b, n[0]).split('\\').pop().replace(/\.exe$/i, '') : ''; } finally { U.CloseHandle(k); }
}
// 見えているウィンドウの題名とアプリ名（手前から順）
// 座れない小窓や名前のない窓も含める（main: ふつうの窓か）。最後まで調べられなければ空を返し、画面を見ない側に倒す
function titles(own) {
  if (!init()) return [];
  const out = [];
  try {
    for (let h = U.GetTopWindow(0), n = 0; h && n < 5000; h = U.GetWindow(h, 2), n++) {
      if (own.has(String(h)) || !shown(h)) continue;
      const r = rawRect(h); if (!r || r.right - r.left <= 1 || r.bottom - r.top <= 1) continue;
      const title = titleOf(h); out.push({ ...r, title, app: appOf(h), main: !!title && !(U.GetWindowLongW(h, -20) & 0xa0) });
    }
    return out;
  } catch (e) { console.error('[titles]', e); return []; }
}
module.exports = { titles, taskbarAbove, list, rect, init, get error() { return error; } };
