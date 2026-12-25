// 座ったまま、覗いたまま終了したあとの再起動
module.exports = async ({ js, wait, shot }) => {
  for (let i = 0; i < 160 && (await js('__debug.mode')) === 'enter'; i++) await wait(300); await wait(2500); const d = JSON.parse(await js('JSON.stringify({m:__debug.mode,a:__debug.anchor,b:__debug.box,sit:__debug.st.sit,peek:__debug.st.peek,clip:document.getElementById("c").style.clipPath})')), want = process.env.WANT;
  const ok = d.m === want && !d.clip && (want !== 'sit' || Math.abs(d.a.y - d.b.footPx + d.b.seatPx - +process.env.LEDGE) < 1) && (want !== 'peek' || d.a.x > 1600); console.log(ok ? 'OK  ' : 'NG  ', want + 'で再開', JSON.stringify(d)); await shot('re_' + want);
};
