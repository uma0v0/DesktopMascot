(() => {
const $ = (id) => document.getElementById(id), api = window.api;
const ranges = { shadowOpacity: (v) => Math.round(v * 100) + '%', shadowBlur: (v) => Math.round(v * 100) + '%', shadowDistance: (v) => Math.round(v * 100) + '%', shadowAngle: (v) => v + '°', size: (v) => v + 'px', lieAfter: (v) => v + '秒', brightness: (v) => Math.round(v * 100) + '%' };
const checks = ['outline', 'physics', 'look', 'topmost', 'chime', 'sit', 'lie', 'autostart'];
const maps = [['blink', 'まばたき', 'morphs'], ['smile', '笑顔の目', 'morphs'], ['mouth', '笑顔の口', 'morphs'], ['head', '頭', 'bones'], ['neck', '首', 'bones'], ['eyes', '目', 'bones']];
for (const [k, label] of maps) {
  const row = document.createElement('div'); row.className = 'row';
  const l = document.createElement('label'); l.htmlFor = 'm-' + k; l.textContent = label;
  const s = document.createElement('select'); s.id = 'm-' + k; s.onchange = () => api.send('update', { mapping: { [k]: s.value } });
  row.append(l, s); $('map').append(row);
}
for (const k in ranges) $(k).oninput = (e) => { e.target.nextElementSibling.textContent = ranges[k](+e.target.value); api.send('update', { [k]: +e.target.value }); };
for (const k of checks) $(k).onchange = (e) => api.send('update', { [k]: e.target.checked });
$('shadow').onchange = (e) => api.send('update', { shadow: e.target.value });
$('fps').onchange = (e) => api.send('update', { fps: +e.target.value });
$('pickModel').onclick = () => api.send('pick', 'model'); $('pickMotion').onclick = () => api.send('pick', 'motion');
$('resetModel').onclick = () => api.send('reset', 'model'); $('resetMotion').onclick = () => api.send('reset', 'motion');
let danceOn = true; $('danceToggle').onclick = () => api.send('dance', danceOn ? 'stop' : 'play'); $('danceRewind').onclick = () => api.send('dance', 'rewind');
// 姿勢の調整
const poses = [
  ['stand', '立つ', [['armOpen', '腕の開き'], ['finger', '指の曲げ']]],
  ['sit', '座る', [['sitHeight', '座る高さ'], ['sitTurn', '体の横向き'], ['kneeOpen', 'ひざの開き'], ['lapHeight', '手の高さ'], ['lapForward', '手の前後'], ['lapSpread', '手の間隔']]],
  ['lie', '寝そべる', [['lieHeight', '体の高さ'], ['lieYaw', '体の横向き'], ['lieArch', '上体の起こし'], ['chinHeight', '手の高さ'], ['chinOpen', '手の間隔'], ['elbowOpen', 'ひじの開き'], ['kick', '足の振り'], ['kickSpeed', '足の速さ']]],
  ['peek', '覗く', [['peekHide', '体を隠す量'], ['peekLean', '体の傾き'], ['gripHeight', '手の高さ'], ['gripIn', '手を内側へ']]]
];
const signed = (v) => (Math.abs(v) < 0.005 ? '自動' : (v > 0 ? '+' : '−') + Math.round(Math.abs(v) * 100));
let pose = null, lastModel = null;
for (const [id, label, items] of poses) {
  const b = document.createElement('button'); b.textContent = label; b.id = 'pose-' + id; b.setAttribute('aria-pressed', 'false'); b.onclick = () => choosePose(pose === id ? null : id); $('poses').append(b);
  const box = document.createElement('div'); box.id = 'tune-' + id; $('tunes').append(box);
  for (const [k, name] of items) {
    const row = document.createElement('div'); row.className = 'row';
    const l = document.createElement('label'); l.htmlFor = 't-' + k; l.textContent = name;
    const r = Object.assign(document.createElement('input'), { type: 'range', id: 't-' + k, min: -1, max: 1, step: 0.05, value: 0 }), o = document.createElement('output');
    r.oninput = () => { o.textContent = signed(+r.value); api.send('update', { tune: { [k]: +r.value } }); };
    r.ondblclick = () => { r.value = 0; r.oninput(); };
    row.append(l, r, o); box.append(row);
  }
}
function markPose(id) {
  pose = id; $('tunes').hidden = $('tuneBtns').hidden = !id;
  for (const [p] of poses) { $('pose-' + p).setAttribute('aria-pressed', String(p === id)); $('tune-' + p).hidden = p !== id; }
}
function choosePose(id) { markPose(id); api.send('preview', id); }
$('tuneDone').onclick = () => choosePose(null);
$('tuneReset').onclick = () => api.send('update', { tune: Object.fromEntries(poses.find((p) => p[0] === pose)[2].map(([k]) => [k, 0])) });
api.on('previewEnd', () => markPose(null)); // キャラを直接つかんだとき
function showTune(s) {
  if (lastModel !== s.modelFile) { if (lastModel !== null) markPose(null); lastModel = s.modelFile; }
  for (const [, , items] of poses) for (const [k] of items) { const r = $('t-' + k), v = s.tune[k] || 0; if (document.activeElement !== r || !v) r.value = v; r.nextElementSibling.textContent = signed(v); }
}
// AIと話す
const LOCAL = { ollama: 'http://localhost:11434/v1' };
let aiLists = {}, lastProvider = null, shownPersona = null, personaTimer, personaPending = null, personaDeleteAsked = 0;
const aiNote = (t, bad) => { $('aiNote').hidden = !t; $('aiNote').textContent = t || ''; $('aiNote').classList.toggle('bad', !!bad); };
async function loadModels() {
  $('aiLoad').disabled = true; aiNote('一覧を取得しています…'); const p = $('aiProvider').value, r = await api.ask('aiModels'); $('aiLoad').disabled = false; if (p !== $('aiProvider').value) return;
  if (r.error) return aiNote(r.error, true); aiLists[p] = r.list; aiNote(r.list.length ? 'モデルを選んでください。' : '使えるモデルがありません。', !r.list.length); lastProvider = null; show(await api.get());
}
$('aiProvider').onchange = (e) => { aiNote(''); $('aiKey').value = ''; api.send('update', { ai: { provider: e.target.value } }); };
$('aiUrl').onchange = (e) => api.send('update', { ai: { url: e.target.value } });
let deleteAsked = 0;
$('aiKeySave').onclick = () => {
  const k = $('aiKey').value.trim();
  if (!k && Date.now() - deleteAsked > 6000) { deleteAsked = Date.now(); return aiNote('新しいキーを入力してください。保存済みのキーを消すなら、もう一度押してください。'); }
  deleteAsked = 0; api.send('aiKey', { provider: $('aiProvider').value, key: k }); $('aiKey').value = ''; if (k) setTimeout(loadModels, 200); else aiNote('キーを消しました。'); };
$('aiKey').onkeydown = (e) => { if (e.key === 'Enter') $('aiKeySave').click(); };
$('aiModel').onchange = (e) => { api.send('update', { ai: { model: e.target.value } }); aiNote(''); };
$('aiLoad').onclick = loadModels;
// 書きかけの内容は、入力した時点の性格に対して保存する（途中で切り替えても混ざらない）
function flushPersona() { clearTimeout(personaTimer); if (personaPending) api.send('persona', personaPending); personaPending = null; }
for (const [id, key] of [['persona', 'text'], ['personaName', 'name']]) {
  $(id).oninput = (e) => { personaPending = { op: 'edit', id: shownPersona, ...personaPending, [key]: e.target.value }; clearTimeout(personaTimer); personaTimer = setTimeout(flushPersona, 400); };
  $(id).onblur = flushPersona;
}
const personaOp = (d) => { flushPersona(); personaDeleteAsked = 0; api.send('persona', d); };
$('personaPick').onchange = (e) => personaOp({ op: 'pick', id: e.target.value });
let focusName = false;
$('personaNew').onclick = () => { focusName = true; personaOp({ op: 'create' }); };
$('personaCopy').onclick = () => { focusName = true; personaOp({ op: 'create', copy: true }); };
$('personaDelete').onclick = () => {
  if (Date.now() - personaDeleteAsked > 6000) { personaDeleteAsked = Date.now(); $('personaNote').textContent = 'もう一度「削除」を押すと消えます。元には戻せません。使っているモデルは「標準」に戻ります。'; return; }
  clearTimeout(personaTimer); personaPending = null; personaDeleteAsked = 0; api.send('persona', { op: 'delete', id: shownPersona });
};
addEventListener('beforeunload', flushPersona);
function showPersona(s) {
  const p = s.personas.find((x) => x.id === s.personaId), group = (label, list) => { const g = document.createElement('optgroup'); g.label = label; g.append(...list.map((x) => new Option(x.name, x.id))); return g; }, own = s.personas.filter((x) => !x.fixed);
  if (document.activeElement !== $('personaPick') || shownPersona !== p.id) $('personaPick').replaceChildren(group('最初からあるもの', s.personas.filter((x) => x.fixed)), ...(own.length ? [group('自分で作ったもの', own)] : []));
  $('personaPick').value = p.id; const changed = shownPersona !== p.id; shownPersona = p.id;
  if (changed || document.activeElement !== $('persona')) $('persona').value = personaPending?.text ?? p.text; if (changed || document.activeElement !== $('personaName')) $('personaName').value = personaPending?.name ?? p.name;
  $('persona').readOnly = $('personaName').readOnly = p.fixed; $('personaDelete').disabled = p.fixed;
  if (Date.now() - personaDeleteAsked > 6000) $('personaNote').textContent = p.fixed ? '最初からある性格は書き換えられません。「複製」すると、自分用に直せます。' : p.users > 1 ? `${p.users}個のモデルで使っています。書き換えると全部に反映されます。` : '書き換えは自動で保存されます。';
  if (changed && focusName && !p.fixed) { focusName = false; $('personaName').focus(); $('personaName').select(); }
}
$('aiAuto').onchange = (e) => api.send('update', { ai: { auto: e.target.checked } });
$('aiEvery').onchange = (e) => api.send('update', { ai: { every: +e.target.value } });
$('aiSight').onchange = (e) => api.send('update', { ai: { sight: e.target.value } });
$('sightOk').onchange = (e) => api.send('update', { ai: { sightOk: e.target.checked } });
$('aiAvoid').onchange = (e) => api.send('update', { ai: { avoid: e.target.value } });
$('aiTry').onclick = () => api.send('aiTry'); $('aiForget').onclick = () => { api.send('aiForget'); aiNote('会話を忘れました。ログのファイルは残っています。'); };
$('aiLog').onchange = (e) => api.send('update', { ai: { log: e.target.checked } });
$('aiWeb').onchange = (e) => api.send('update', { ai: { web: e.target.checked } });
$('aiPlace').onchange = (e) => api.send('update', { ai: { place: e.target.value } });
$('openLog').onclick = () => api.send('openLog'); $('openLogDir').onclick = () => api.send('openLogDir');
api.on('goto', (id) => $('sec-' + id)?.scrollIntoView({ block: 'start' }));
function showAI(s) {
  const p = s.ai.provider, model = s.ai.models?.[p] || ''; $('aiProvider').value = p; $('aiBox').hidden = !p; if (!p) { lastProvider = p; return; }
  $('aiUrlRow').hidden = !['ollama', 'custom'].includes(p); if (document.activeElement !== $('aiUrl')) $('aiUrl').value = s.ai.urls?.[p] || ''; $('aiUrl').placeholder = LOCAL[p] || 'https://';
  $('aiKeyRow').hidden = p === 'ollama'; $('aiKey').placeholder = s.hasKey[p] ? '保存済み（変えるときだけ入力）' : p === 'custom' ? '必要なときだけ' : 'ここに貼り付け';
  $('aiKeySave').textContent = s.hasKey[p] ? '変更・削除' : '保存';
  if (lastProvider !== p + model) { lastProvider = p + model; const list = [...new Set([...(model ? [model] : []), ...(aiLists[p] || [])])]; $('aiModel').replaceChildren(new Option(list.length ? '選んでください' : '先に一覧を取得', ''), ...list.map((m) => new Option(m, m))); }
  $('aiModel').value = model; $('aiAuto').checked = s.ai.auto; $('aiEvery').value = [...$('aiEvery').options].map((x) => +x.value).reduce((a, b) => (Math.abs(b - s.ai.every) < Math.abs(a - s.ai.every) ? b : a)); $('aiEvery').disabled = !s.ai.auto;
  showPersona(s);
  $('aiWeb').checked = s.ai.web; $('webBox').hidden = !s.ai.web; if (document.activeElement !== $('aiPlace')) $('aiPlace').value = s.ai.place;
  $('aiLog').checked = s.ai.log; $('logInfo').textContent = s.logNote || 'このPCにだけ、日ごとに保存します。いらない日は、保存フォルダのファイルを消してください。';
  const sight = s.ai.sight; $('aiSight').value = sight; $('sightBox').hidden = sight === 'off'; $('sightOkRow').hidden = sight !== 'image' || s.aiLocal; $('sightOk').checked = !!s.ai.sightOk?.[p];
  if (document.activeElement !== $('aiAvoid')) $('aiAvoid').value = s.ai.avoid;
  $('sightInfo').textContent = s.sightNote || (sight === 'image' ? (s.aiLocal ? '手前の窓だけを切り抜いて渡します。画像はこのPCか家の中のAIにだけ渡し、保存しません。' : '許可するまでは、題名だけで話します。画像はアプリには保存しません。') + '上の言葉に当てはまる窓が1つでも開いている間は、画像を撮りません。' : '手前にあるアプリの名前と題名を、選んだサービスへ送ります。');
  $('aiTry').disabled = !model;
}
let listKey = '';
function show(s) {
  $('error').hidden = !s.error; $('error').textContent = s.error;
  $('modelName').textContent = s.loading ? '読み込み中…' : s.isDefault ? '仮キャラ「ふたば」' : s.modelName; $('resetModel').disabled = s.isDefault;
  $('motionName').textContent = s.motion ? s.motion.split(/[\\/]/).pop() : '標準の待機'; $('resetMotion').disabled = !s.motion;
  danceOn = s.danceOn; $('danceBtns').hidden = !s.motion; $('danceToggle').textContent = danceOn ? '停止' : '再生'; $('danceToggle').disabled = $('danceRewind').disabled = !s.danceReady;
  $('sitError').hidden = !s.sitError; $('sitError').textContent = 'ウィンドウの位置を調べられないため、座れるのはタスクバーだけです: ' + s.sitError;
  $('missing').hidden = !s.missing.length; $('missing').textContent = '見つからない画像: ' + s.missing.join('、');
  $('version').textContent = 'デスクトップマスコット バージョン ' + s.version;
  showTune(s); showAI(s);
  for (const k in ranges) { if (document.activeElement !== $(k)) $(k).value = s[k]; $(k).nextElementSibling.textContent = ranges[k](s[k]); }
  for (const k of checks) $(k).checked = s[k];
  $('shadow').value = s.shadow; $('fps').value = s.fps;
  for (const k of ['shadowOpacity', 'shadowBlur', 'shadowDistance', 'shadowAngle']) $(k).disabled = s.shadow === 'none';
  const lk = s.modelFile + s.morphs.length + JSON.stringify(s.used);
  for (const [k, , list] of maps) {
    const sel = $('m-' + k);
    if (lk !== listKey) sel.replaceChildren(new Option('自動' + (s.used[k] && !s.mapping[k] ? `（${s.used[k]}）` : ''), ''), new Option('使わない', '-'), ...[...new Set(s[list])].map((n) => new Option(n, n)));
    sel.value = s.mapping[k] || '';
  }
  listKey = lk;
}
api.get().then(show); api.on('state', show);
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', () => document.body.classList.remove('over'));
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) api.send('drop', api.pathOf(f)); });
})();
