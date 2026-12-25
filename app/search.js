// 調べもの：「〇〇を調べて」でWikipedia、「天気」でOpen-Meteo。送るのは調べる言葉か地名（座標）だけ
const CITY = {}; // よく聞かれる都市。都道府県名は県庁所在地で答える
for (const l of `北海道 札幌 43.06 141.35|青森 青森 40.82 140.74|岩手 盛岡 39.70 141.15|宮城 仙台 38.27 140.87|秋田 秋田 39.72 140.10|山形 山形 38.24 140.36|福島 福島 37.75 140.47|茨城 水戸 36.37 140.47|栃木 宇都宮 36.57 139.88|群馬 前橋 36.39 139.06|埼玉 さいたま 35.86 139.65|千葉 千葉 35.61 140.11|東京 東京 35.69 139.69|神奈川 横浜 35.44 139.64|新潟 新潟 37.92 139.04|富山 富山 36.70 137.21|石川 金沢 36.56 136.66|福井 福井 36.06 136.22|山梨 甲府 35.66 138.57|長野 長野 36.65 138.18|岐阜 岐阜 35.42 136.76|静岡 静岡 34.98 138.38|愛知 名古屋 35.18 136.91|三重 津 34.72 136.51|滋賀 大津 35.02 135.86|京都 京都 35.01 135.77|大阪 大阪 34.69 135.50|兵庫 神戸 34.69 135.20|奈良 奈良 34.69 135.80|和歌山 和歌山 34.23 135.17|鳥取 鳥取 35.50 134.24|島根 松江 35.47 133.05|岡山 岡山 34.66 133.92|広島 広島 34.39 132.46|山口 山口 34.18 131.47|徳島 徳島 34.07 134.55|香川 高松 34.34 134.05|愛媛 松山 33.84 132.77|高知 高知 33.56 133.53|福岡 福岡 33.59 130.40|佐賀 佐賀 33.26 130.30|長崎 長崎 32.75 129.88|熊本 熊本 32.80 130.71|大分 大分 33.24 131.61|宮崎 宮崎 31.91 131.42|鹿児島 鹿児島 31.60 130.56|沖縄 那覇 26.21 127.68`.split('|')) {
  const [pref, city, lat, lon] = l.split(' '), p = { name: city, lat: +lat, lon: +lon };
  CITY[pref] ??= p; CITY[city] = p; CITY[city + '市'] = p; CITY[pref + (pref === '東京' ? '都' : /^(京都|大阪)$/.test(pref) ? '府' : '県')] = p;
}
const SKY = { 0: '快晴', 1: '晴れ', 2: '晴れときどきくもり', 3: 'くもり', 45: '霧', 48: '霧', 51: '霧雨', 53: '霧雨', 55: '霧雨', 56: '冷たい霧雨', 57: '冷たい霧雨', 61: '弱い雨', 63: '雨', 65: '強い雨', 66: '冷たい雨', 67: '冷たい雨', 71: '弱い雪', 73: '雪', 75: '強い雪', 77: '雪', 80: 'にわか雨', 81: 'にわか雨', 82: '激しいにわか雨', 85: 'にわか雪', 86: '強いにわか雪', 95: '雷雨', 96: '雷雨', 97: '激しい雷雨', 99: '激しい雷雨' };
const ASK = /(?:調べて|検索して|ググって|ぐぐって)(?!た|い[たるて]|る)/, WEATHER = /天気|気温|降水確率|傘.{0,3}(?:いる|要る|必要|持)|(?:雨|雪)[がはって]{0,2}(?:降|ふ)/;
const TIME = /(?:今日|きょう|明日|あした|あす|明後日|あさって|週末|今週末|土曜日?|日曜日?|今週|一週間|今夜|今朝|朝|昼|夜|夕方|今|いま|午前|午後)/g, HEAD = /^(?:ねえ|ねぇ|ねー|じゃあ|じゃ|えっと|あと|今度は|次は|ちょっと|ネットで|インターネットで|(?:ウィキペディア|Wikipedia|ウィキ)で|[、,\s])+/i;
// 発言から、何を調べるかを決める。調べものでなければ null
function plan(text) {
  const m = ASK.exec(text); let q = '';
  if (m) {
    q = text.slice(0, m.index).split(/[。！!？?\n]/).pop().replace(HEAD, '').replace(/(?:もう少し|もっと|詳しく|くわしく|ちょっと|ネットで|インターネットで|(?:ウィキペディア|Wikipedia|ウィキ)で|\s)+$/i, '').replace(/(?:について|に関して|のこと)?(?:を|も|は|って)?[、\s]*$/, '').replace(/[「」『』"“”]/g, '').trim();
    if (!q) q = (/^(?:ほしい|くれる|ください|くれない|もらえる|よ|ね)*[。：:、\s]+(.+)$/.exec(text.slice(m.index + m[0].length)) || [])[1]?.trim() || '';
    if (!/(?:天気|天気予報|気温|降水確率)$/.test(q)) return { kind: 'wiki', q: /^(?:これ|それ|あれ|ここ|(?:この|その|さっきの).*)?$/.test(q) ? '' : q.slice(0, 60) };
  }
  if (!WEATHER.test(text) || (!m && /(?:いい|良い|よい|悪い|ひどい|すごい)お?天気/.test(text))) return null; // 世間話では調べない
  const s = (m ? q : text).split(/[。！!？?\n]|けど|から|ので/).filter((x) => WEATHER.test(x)).pop()?.replace(HEAD, '') || '', before = s.slice(0, s.search(WEATHER)), place = before.includes('の') || /[都道府県市区町村]/.test(before) || m ? before.replace(TIME, '').split(/[の、,\s]/).map((x) => x.replace(/^(?:は|も|って|に|で|から|まで)+|(?:は|も|って|に|で|から|まで)+$/g, '')).filter(Boolean).pop() || '' : before.replace(TIME, '').replace(/[はもってにでが、\s]+$/g, '');
  return { kind: 'weather', place: place.length > 12 || /^(?:外|ここ|こっち|この(?:辺|へん|あたり)|うち|家|近く|近所|地元)$|[一-龠][ぁ-ん]{2,}$/.test(place) ? '' : place, days: when(text) };
}
function when(t) {
  if (/明後日|あさって/.test(t)) return [2]; if (/明日|あした|あす/.test(t)) return [1]; if (/週末|土曜|日曜/.test(t)) return /土曜/.test(t) ? 'sat' : /日曜/.test(t) ? 'sun' : 'end';
  return /今週(?!末)|一週間/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : [0];
}
async function json(fetch, url, signal) {
  let r; try { r = await fetch(url, { headers: { 'Api-User-Agent': 'DesktopMascot (personal desktop app)' }, signal: AbortSignal.any([signal, AbortSignal.timeout(10000)].filter(Boolean)) }); } catch (e) { throw new Error('つながりませんでした'); }
  if (!r.ok) throw new Error('エラー ' + r.status); return r.json();
}
const found = new Map();
// 地名 → 座標。市区町村名として一致したものだけを使う（「横浜」で青森県の横浜町にならないよう、主な都市は表を先に見る）
async function locate(fetch, name, signal) {
  if (CITY[name]) return CITY[name]; if (found.has(name)) return found.get(name); if (name.length < 2) return null;
  for (const q of /[市区町村]$/.test(name) ? [name] : [name, ...'市区町村'].map((x, i) => (i ? name + x : x))) {
    const list = await json(fetch, 'https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q), signal);
    const hit = (Array.isArray(list) ? list : []).find((f) => { const t = f?.properties?.title || ''; return /[市区町村]$/.test(t) && t.endsWith(q) && /^(?:.{2,3}[都道府県](?:.{1,6}[市郡])?)?$/.test(t.slice(0, -q.length)); });
    const c = hit?.geometry?.coordinates; if (c && Number.isFinite(c[0]) && Number.isFinite(c[1])) { const p = { name: hit.properties.title, lat: c[1], lon: c[0] }; found.set(name, p); return p; }
  }
  return null;
}
async function weather(fetch, p, days, signal) {
  const j = await json(fetch, `https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=8`, signal), d = j.daily;
  if (!d?.time?.length) throw new Error('予報を読めませんでした');
  const dow = (i) => new Date(d.time[i] + 'T00:00:00Z').getUTCDay(), all = d.time.map((_, i) => i), pick = Array.isArray(days) ? days : [...(days !== 'sun' ? [all.find((i) => dow(i) === 6)] : []), ...(days !== 'sat' ? [all.find((i) => dow(i) === 0)] : [])].sort((a, b) => a - b);
  const n = (v) => (Number.isFinite(v) ? Math.round(v) : '?'), name = (i) => ['今日', '明日', 'あさって'][i] || '日月火水木金土'[dow(i)] + '曜日', line = (i) => `${['今日', '明日', 'あさって'][i] || ''}${i > 2 || !Array.isArray(days) ? `${+d.time[i].slice(8)}日(${'日月火水木金土'[dow(i)]})` : ''} ${SKY[d.weather_code[i]] || '不明'} 最高${n(d.temperature_2m_max[i])}℃ 最低${n(d.temperature_2m_min[i])}℃ 降水確率${n(d.precipitation_probability_max[i])}%`;
  const lines = pick.filter((i) => i < d.time.length).map(line), now = pick[0] === 0 && Number.isFinite(j.current?.temperature_2m) ? `今 ${n(j.current.temperature_2m)}℃ ${SKY[j.current.weather_code] || ''}\n` : '';
  // 小さいモデルは数字を並べると文が崩れるので、数字は画面にだけ出し、AIには言葉にしたものを渡す
  const word = (i) => { const c = d.weather_code[i], hi = d.temperature_2m_max[i], lo = d.temperature_2m_min[i], pop = d.precipitation_probability_max[i] ?? 0, snow = (c >= 71 && c <= 77) || c === 85 || c === 86;
    return `${name(i)}は${SKY[c] || '天気不明'}。${hi >= 35 ? '危険なほど暑い' : hi >= 30 ? '暑い' : hi >= 25 ? '少し暑い' : hi >= 18 ? '過ごしやすい' : hi >= 11 ? '少し寒い' : hi >= 6 ? '寒い' : 'とても寒い'}。${lo <= 0 ? '朝晩は氷点下で、道がこおるかもしれない。' : ''}${snow ? '雪で足元がすべりやすい。' : pop >= 50 || c >= 51 ? '傘を持って行くとよい。' : pop >= 30 ? '念のため折りたたみ傘があると安心。' : '傘はいらない。'}`; };
  const words = pick.filter((i) => i < d.time.length);
  return { text: `${p.name.replace(/^.{2,3}[都道府県](?=.)/, '')}の天気。${words.length > 2 ? words.map((i) => `${name(i)}は${SKY[d.weather_code[i]] || '不明'}`).join('、') + '。' : words.map(word).join('')}`, from: `${p.name}\n${now}${lines.join('\n')}\n予報: Open-Meteo` };
}
async function wiki(fetch, q, signal) {
  const j = await json(fetch, 'https://ja.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=0&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exlimit=3&gsrsearch=' + encodeURIComponent(q), signal);
  const l = Object.values(j.query?.pages || {}).filter((p) => p.extract?.trim()).sort((a, b) => a.index - b.index).slice(0, 2); if (!l.length) return null;
  return { text: l.map((p, i) => `【${p.title}】\n${p.extract.replace(/\s+/g, ' ').trim().slice(0, i ? 350 : 700)}`).join('\n\n'), from: 'Wikipedia' + l.map((p) => `「${p.title}」`).join('') + 'より' };
}
// 戻り値 note: AIに渡す文、from: 吹き出しの下に出す出典
async function lookup(fetch, p, home, signal) {
  try {
    if (p.kind === 'wiki') {
      if (!p.q) return { note: '何を調べるのか分からなかった。調べる言葉をたずねる。' };
      const r = await wiki(fetch, p.q, signal); return r ? { note: `Wikipediaで「${p.q}」を調べた結果。聞かれたことに関係する所だけを、短く分かりやすく話す。ここに書かれていないことは足さない。\n${r.text}`, from: r.from } : { note: `Wikipediaで「${p.q}」を調べたが、見つからなかった。そのことを伝える。` };
    }
    const at = p.place ? await locate(fetch, p.place, signal) : home ? await locate(fetch, home.trim(), signal) : null;
    if (!at) return { note: home || p.place ? `「${p.place || home}」という場所が見つからなかった。市区町村の名前で言ってもらう。` : '天気を調べる場所が分からない。どこの天気か、市区町村の名前をたずねる。', needPlace: p.days };
    const r = await weather(fetch, at, p.days, signal); return { note: `調べた結果: ${r.text}\n気温などの数字は、吹き出しの下にもう表示してある。数字は言わず、上の内容を1〜2文、50文字以内のふつうの日本語で伝える。`, from: r.from };
  } catch (e) { if (signal?.aborted) throw e; console.error('[search]', e.message); return { note: `調べようとしたが、失敗した（${e.message}）。調べられなかったと伝え、答えを推測で言わない。` }; }
}
module.exports = { plan, lookup, locate };
