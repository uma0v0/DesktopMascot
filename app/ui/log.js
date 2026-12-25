const $ = (id) => document.getElementById(id), box = document.querySelector('main');
let days = [], day = '', who = '', turn = 0;
const label = (d) => { const [y, m, n] = d.split('-').map(Number); return `${y}年${m}月${n}日（${'日月火水木金土'[new Date(y, m - 1, n).getDay()]}）`; };
const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '' });
function add(e) {
  const li = make('li', (e.me ? 'me' : '') + (who === e.who ? ' cont' : '')), line = make('div', 'line'), t = make('time', '', e.time);
  if (!e.me && who !== e.who) li.append(make('div', 'name', e.who));
  line.append(make('div', 'b', e.text), t); li.append(line); $('list').append(li); who = e.who; $('empty').hidden = true;
}
function nav() {
  $('day').replaceChildren(...days.map((d) => new Option(label(d), d))); $('day').value = day; $('day').disabled = !days.length;
  const i = days.indexOf(day); $('prev').disabled = i < 0 || i >= days.length - 1; $('next').disabled = i <= 0; // 新しい日が先頭
}
async function open(d) {
  const mine = ++turn, list = d ? await api.ask('logDay', d) : []; if (mine !== turn) return;
  day = d; who = ''; $('list').replaceChildren(); $('empty').hidden = list.length > 0; list.forEach(add); nav(); box.scrollTop = box.scrollHeight;
}
$('day').onchange = (e) => open(e.target.value);
$('prev').onclick = () => open(days[days.indexOf(day) + 1]); $('next').onclick = () => open(days[days.indexOf(day) - 1]);
api.on('log', ({ day: d, entry }) => { // 開いている間に話した分は、その場で足す
  const latest = !day || day === days[0]; if (!days.includes(d)) { days.unshift(d); if (latest) return open(d); return nav(); }
  if (d !== day) return; const end = box.scrollHeight - box.scrollTop - box.clientHeight < 60; add(entry); if (end) box.scrollTop = box.scrollHeight;
});
(async () => { days = await api.ask('logDays'); open(days[0] || ''); })();
