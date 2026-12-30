// 화면과 입력, 한 판의 흐름
import { BAR, BEAT, LEVELS, PADS, barsOf, mine, posAt, readNotes, sectionsOf, timeOf } from './chart.mjs';
import { drift, hit, newPlay, result, sweep } from './judge.mjs';
import { shiftOf, unpack } from './songfile.mjs';
import { Sound } from './audio.js';
import { Kit } from './kit.js';
import { Score } from './score.js';
import { best, keepSong, lastSong, opt, save } from './store.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), fx = $('fx'), g2 = fx.getContext('2d');
const css = getComputedStyle(document.documentElement);
const COL = Object.fromEntries(Object.keys(PADS).map(k => [k, css.getPropertyValue('--' + k).trim()]));
const SPEEDS = [.6, .75, .9, 1], PAUSE = 42;
const snd = new Sound(), kit = new Kit($('kit')), score = new Score($('score'), COL);
let state = 'empty', song = null, P = null, view = {}, sparks = [], paint = 0;

/* ---------- 자리 잡기. 폰이 세로면 화면을 눕혀 그린다: 책상에 놓인 폰은 저절로 돌지 않는다 ---------- */
const probe = document.createElement('div'); probe.id = 'probe'; stage.append(probe);
function layout() {
  const vw = innerWidth, vh = innerHeight, rot = vh > vw, W = rot ? vh : vw, H = rot ? vw : vh;
  stage.classList.toggle('rot', rot);
  stage.style.setProperty('--W', W + 'px');
  Object.assign(stage.style, { width: W + 'px', height: H + 'px', transform: rot ? `translate(${vw}px,0) rotate(90deg)` : 'none' });
  const s = getComputedStyle(probe), px = k => parseFloat(s[k]) || 0, l = px('paddingLeft'), r = px('paddingRight'), t = px('paddingTop'), b = px('paddingBottom');
  // 악보는 읽힐 만큼만, 나머지는 모두 북에 준다. 멈춤·결과 창은 북 위에 잠깐 덮인다
  const strip = Math.round(Math.max(66, Math.min(98, H * .215))), ky = t + strip + 6;
  Object.assign($('paper').style, { left: l + 4 + 'px', right: r + 4 + 'px', top: t + 3 + 'px', height: state === 'play' ? strip + 'px' : '' });
  kit.layout(l * .5, ky, W - (l + r) * .5, H - ky - b * .3);
  const k = kit.at.kick;
  Object.assign($('band').style, { left: k.x + 'px', top: k.y - k.r * .84 + 'px' });
  $('note').style.top = ky + 10 + 'px';
  const dpr = Math.min(2, devicePixelRatio || 1);
  fx.width = W * dpr; fx.height = H * dpr; fx.style.width = W + 'px'; fx.style.height = H + 'px';
  score.layout(W - l - r - 8 - PAUSE, strip, dpr);
  view = { rot, vw, W, H, dpr }; $('lit').style.width = score.bw + 'px'; if (P) P.bar = -1;
}
const toStage = e => view.rot ? [e.clientY, view.vw - e.clientX] : [e.clientX, e.clientY];
addEventListener('resize', layout);

function go(s) {
  state = s;
  stage.classList.toggle('on', s === 'play');
  $('empty').hidden = s !== 'empty'; $('menu').hidden = s !== 'menu'; $('stop').hidden = s !== 'pause'; $('end').hidden = s !== 'end';
  $('pause').hidden = s !== 'play'; $('parts').hidden = s !== 'play' && s !== 'pause';
  $('score').hidden = $('cur').hidden = $('cur2').hidden = $('lit').hidden = s !== 'play';
  if (s !== 'play') { $('combo').textContent = ''; $('say').textContent = ''; }
  layout();
}
let hush = 0;
function tell(text, ms = 2600) { $('note').textContent = text; $('note').classList.add('on'); clearTimeout(hush); hush = setTimeout(() => $('note').classList.remove('on'), ms); }

/* ---------- 치기 ---------- */
function strike(pad, perf) {
  snd.wake();
  const now = P && state === 'play' ? real(perf) : 0;
  snd.hit(pad === 'hat' && now && nearOpen(now) ? 'open' : pad);
  kit.bump(pad);
  let col = '#ffffff';
  if (now) {
    const r = hit(P.judge, pad, now);
    if (r) {
      score.mark(r.note); col = r.grade === 'perfect' ? '#ffd75a' : '#fff';
      cheer(r.grade === 'perfect' ? '정확' : r.grade === 'great' ? '좋음' : r.dt < 0 ? '빠름' : '늦음', r.grade === 'perfect' ? '#b07400' : r.grade === 'great' ? '#3a7a52' : '#7b6f5b');
    }
  }
  sparks.push({ pad, t: performance.now(), col });
}
function nearOpen(t) {
  let b = null, d = .3;
  for (let i = P.hatI; i < P.hats.length; i++) { const n = P.hats[i]; if (n.t < t - .3) { P.hatI = i + 1; continue; } if (n.t > t + .3) break; if (Math.abs(n.t - t) < d) { d = Math.abs(n.t - t); b = n; } }
  return b?.open;
}
function cheer(text, col) { $('say').textContent = text; $('say').style.color = col; $('combo').textContent = P.judge.combo > 3 ? P.judge.combo : ''; }

const kitEl = $('kit');
kitEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const [x, y] = toStage(e), pad = kit.find(x, y), now = performance.now(), t = e.timeStamp;
  if (pad) strike(pad, t > now - 120 && t <= now ? t : now);
});
kitEl.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
// 브라우저는 손가락을 뗄 때에야 소리를 켜게 해 준다
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => snd.wake(), true);
stage.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
const KEYS = { Space: 'kick', KeyB: 'kick', KeyF: 'snare', KeyG: 'snare', KeyD: 'hat', KeyS: 'hat', KeyE: 'crash', KeyR: 'crash', KeyY: 'tom1', KeyU: 'tom2', KeyJ: 'floor', KeyK: 'ride', KeyL: 'ride' };
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape' && state === 'play') { pause(); return; }
  const k = KEYS[e.code];
  if (k) { e.preventDefault(); strike(k, performance.now()); }
});

/* ---------- 한 판 ---------- */
// 곡 시각을 빠르기로 나눈 '실제 초'. 판정과 안내가 모두 이 시각을 쓴다
const real = perf => snd.heard(perf) - P.at + P.base;

function begin(bar, keep) {
  P?.halt?.();
  const { chart, buffer } = song, rate = SPEEDS[opt.speed], beat = 60 / chart.bpm / rate, from = timeOf(chart, bar * BAR);
  const all = song.notes.map(n => ({ ...n, t: timeOf(chart, n.pos) / rate }));
  const judge = keep || newPlay(all.filter(n => n.pos >= bar * BAR && mine(opt.level, n)));
  if (!keep) score.set(judge.notes);
  const at = snd.ctx.currentTime + .25 + beat * 4;
  for (let i = 4; i > 0; i--) snd.hit('stick', at - i * beat, .9);
  P = { judge, at, base: from / rate, rate, beat, bar0: keep ? P.bar0 : bar, from: bar, first: bar, bar: -1, turn: null, hats: all.filter(n => n.pad === 'hat'), hatI: 0,
    auto: all.filter(n => n.pos >= bar * BAR && !mine(opt.level, n)), ai: 0, last: Math.min(all[all.length - 1].t + 2.2, buffer.duration / rate) };
  snd.lag = opt.lag / 1000;
  P.halt = snd.play(buffer, from, rate, at);
  go('play');
}
function feed() { // 안 치는 북은 제때 저절로 울린다
  if (state !== 'play') return;
  const c = snd.ctx.currentTime;
  for (; P.ai < P.auto.length; P.ai++) {
    const n = P.auto[P.ai], when = P.at + n.t - P.base;
    if (when > c + .25) break;
    if (when > c - .02 && opt.fill) snd.hit(n.open ? 'open' : n.pad, Math.max(when, c), .72);
  }
}
setInterval(feed, 60);

function pause() { if (state !== 'play') return; P.halt(); P.stopAt = real(); go('pause'); }
function resume() { const pos = posAt(song.chart, P.stopAt * P.rate); begin(Math.max(P.first, Math.min(song.bars - 1, Math.floor(pos / BAR))), P.judge); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function finish() {
  P.halt(); sweep(P.judge, Infinity);
  const r = result(P.judge), key = `${song.chart.title}|${opt.level}|${opt.speed}`, whole = P.bar0 === 0, pc = Math.round(r.acc * 100);
  const top = whole && r.acc > 0 && pc > (best[key] || 0);
  if (top) best[key] = pc;
  const d = drift(P.judge.dts);
  if (d) { opt.lag = Math.max(-150, Math.min(350, Math.round(opt.lag + d * 1000))); tell(`소리와 화면을 ${Math.abs(Math.round(d * 1000))}ms 맞췄습니다`, 4000); }
  save(); menu();
  $('acc').textContent = pc + '%'; $('best').textContent = r.full && r.total ? '하나도 안 놓침' : top ? '새 기록' : best[key] ? `최고 ${best[key]}%` : '';
  $('sum').textContent = `${opt.level + 1}단계 ${LEVELS[opt.level].name} · ${SPEEDS[opt.speed] * 100}%\n정확 ${r.count.perfect} · 좋음 ${r.count.great} · 어긋남 ${r.count.good} · 놓침 ${r.count.miss}\n가장 길게 이어 친 것 ${r.best}번`;
  // 웬만큼 쳤을 때만 다음을 앞세운다
  const up = opt.level < 3, well = r.acc >= .7;
  $('next').hidden = !up && opt.speed === 3; $('next').textContent = up ? `다음: ${LEVELS[opt.level + 1].name}` : '더 빠르게';
  $('next').classList.toggle('go', well); $('retry').classList.toggle('go', !well || $('next').hidden);
  go('end');
}

/* ---------- 매 프레임 ---------- */
function frame() {
  requestAnimationFrame(frame);
  const t = performance.now(), { dpr, W, H } = view;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (paint) g2.clearRect(0, 0, W, H);
  paint = 0;
  if (state === 'play') {
    const now = real(), { chart, bars } = song, pos = posAt(chart, now * P.rate), bar = Math.max(P.from, Math.floor(pos / BAR)), on = (bar - P.from) % 2;
    const gone = sweep(P.judge, now);
    if (gone.length) { gone.forEach(n => score.mark(n)); cheer('놓침', '#a8907a'); }
    // 마디를 넘는 순간에는 밝은 칸만 옮기고, 지난 자리에 다음 마디를 그리는 일은 조금 뒤로 미룬다: 넘어갈 때 끊기지 않게
    if (P.bar < 0) { score.show(on, bar, bars); score.show(1 - on, bar + 1, bars); }
    if (P.bar !== bar) { if (P.bar >= 0) P.turn = now + .16; P.bar = bar; $('lit').style.transform = `translateX(${PAUSE + score.x0 + on * score.bw}px)`; }
    if (P.turn && now > P.turn) { P.turn = null; score.show(1 - on, bar + 1, bars); }
    const wait = P.base - now;
    // 오른쪽 끝으로 나가는 선과 왼쪽에서 들어오는 선이 겹쳐, 줄이 바뀔 때도 눈이 미리 건너갈 수 있다
    const p = pos - bar * BAR, x = score.xOf(on, p), x2 = on ? score.xOf(-1, p) : bar > P.from ? score.xOf(2, p) : -99;
    $('cur').style.transform = `translateX(${PAUSE + Math.max(0, x)}px)`;
    $('cur2').style.transform = `translateX(${x2 > 0 && x2 < score.w ? PAUSE + x2 : -99}px)`;
    if (wait > 0) { const n = Math.ceil(wait / P.beat); if (n <= 4 && P.count !== n) { P.count = n; $('combo').textContent = n; } } else if (P.count) { P.count = 0; $('combo').textContent = ''; }
    parts(pos);
    if (opt.guide) guide(now);
    if (now > P.last) finish();
  }
  sparks = sparks.filter(s => t - s.t < 260);
  for (const s of sparks) {
    const c = kit.at[s.pad], u = (t - s.t) / 260;
    g2.globalAlpha = (1 - u) ** 1.5; g2.strokeStyle = s.col; g2.lineWidth = 7 * (1 - u) + 1; ring(c, 1 + u * .22); paint = 1;
  }
  g2.globalAlpha = 1;
}
const ring = (c, k) => { g2.beginPath(); g2.arc(c.x, c.y, c.r * k, 0, 7); g2.stroke(); };
// 칠 북에 원이 차오른다: 북 테두리에 닿을 때 친다
function guide(now) {
  const lead = Math.max(.42, Math.min(.9, P.beat * 1.5)), seen = {};
  for (let i = P.judge.i; i < P.judge.notes.length; i++) {
    const n = P.judge.notes[i], u = (n.t - now) / lead;
    if (u > 1) break;
    if (n.res || u < -.25 || (seen[n.pad] = (seen[n.pad] || 0) + 1) > 2) continue;
    const c = kit.at[n.pad], k = u > 0 ? 1 - u * .82 : 1, a = u < 0 ? 1 + u * 4 : Math.min(1, (1 - u) * 1.7);
    g2.save();
    for (const p of c.over) g2.clip(p, 'evenodd');
    g2.fillStyle = g2.strokeStyle = COL[n.pad];
    g2.globalAlpha = a * .3; g2.beginPath(); g2.arc(c.x, c.y, c.r * k, 0, 7); g2.fill();
    g2.globalAlpha = a; g2.lineWidth = 9; g2.strokeStyle = '#fff'; ring(c, k - 4 / c.r);
    g2.lineWidth = 5; g2.strokeStyle = COL[n.pad]; ring(c, k - 4 / c.r);
    g2.restore(); paint = 1;
  }
}
function parts(pos) {
  const bar = pos / BAR;
  song.parts.forEach((s, i) => {
    const p = Math.max(0, Math.min(1, (bar - s.bar) / (s.to - s.bar))), on = bar >= s.bar && bar < s.to, q = Math.round(p * 200) / 200;
    if (s.p !== q) { s.p = q; s.el.style.setProperty('--p', q); }
    if (s.on !== on) { s.on = on; s.el.classList.toggle('now', on); }
  });
}

/* ---------- 고르는 화면 ---------- */
function seg(el, items, get, set) {
  el.replaceChildren(...items.map((x, i) => { const b = document.createElement('button'); b.innerHTML = x; b.onclick = () => { set(i); save(); menu(); }; b.setAttribute('aria-pressed', get() === i); return b; }));
}
function menu() {
  if (!song) return;
  const { chart } = song, d = Math.round(song.buffer.duration), sp = SPEEDS[opt.speed];
  $('title').textContent = chart.title; $('info').textContent = `BPM ${Math.round(chart.bpm * sp)} · ${d / 60 | 0}분 ${d % 60}초`;
  seg($('levels'), LEVELS.map((l, i) => { const b = best[`${chart.title}|${i}|${opt.speed}`]; return `${i + 1} ${l.name}${b ? `<small>${b}%</small>` : ''}`; }), () => opt.level, i => { opt.level = i; });
  seg($('speeds'), SPEEDS.map(s => s === 1 ? '원래 빠르기' : Math.round(s * 100) + '%'), () => opt.speed, i => { opt.speed = i; });
  $('vSong').value = opt.song; $('vKit').value = opt.kit; $('guide').checked = opt.guide; $('fill').checked = opt.fill; $('lag').textContent = opt.lag + 'ms';
  snd.song.gain.value = opt.song / 100; snd.kit.gain.value = opt.kit / 100; snd.lag = opt.lag / 1000;
}
async function take(bytes, fresh) {
  let chart;
  try { chart = unpack(bytes); } catch (e) { tell(e.message); return; }
  if (!chart) { tell('악보가 없는 파일입니다. 게임용 곡 파일(…_drum.mp3)을 골라 주세요', 4500); return; }
  $('pick').disabled = true; $('pick').textContent = '여는 중…';
  try {
    const buffer = await snd.ctx.decodeAudioData(bytes.slice().buffer), chs = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    if (Number.isFinite(chart.mark)) chart.t0 += shiftOf(chs, buffer.sampleRate, chart.mark, chart.markLevel);
    song = { chart, buffer, notes: readNotes(chart), bars: barsOf(chart), parts: sectionsOf(chart) };
    $('parts').replaceChildren(...song.parts.map(s => {
      const b = s.el = document.createElement('button'); b.style.setProperty('--n', s.to - s.bar); b.innerHTML = '<i></i><b></b>'; b.lastChild.textContent = s.name;
      b.onclick = () => { snd.wake(); begin(s.bar); }; return b;
    }));
    if (fresh) keepSong(bytes).catch(() => tell('이 기기에 곡을 남기지 못했습니다. 다음에 다시 넣어 주세요', 4000));
    menu(); go('menu');
  } catch (e) { console.error(e); tell('음원을 열지 못했습니다'); }
  $('pick').disabled = false; $('pick').textContent = '곡 파일 넣기';
}
$('pick').onclick = $('swap').onclick = () => { snd.wake(); $('file').click(); };
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) take(new Uint8Array(await f.arrayBuffer()), true); };

/* ---------- 전체화면 ---------- */
const root = document.documentElement, touch = matchMedia('(pointer:coarse)').matches;
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement) || navigator.standalone || matchMedia('(display-mode:fullscreen),(display-mode:standalone)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function full() {
  if (isFull()) return true;
  const ask = root.requestFullscreen || root.webkitRequestFullscreen;
  // 어떤 앱 속 화면은 부탁을 받고도 답이 없다
  try { await Promise.race([ask.call(root, { navigationUI: 'hide' }), wait(900)]); } catch { return false; }
  try { await Promise.race([screen.orientation.lock('landscape'), wait(600)]); } catch { /* 못 눕히는 폰은 화면을 돌려 그린다 */ }
  return isFull();
}
for (const b of document.querySelectorAll('.full')) b.onclick = async () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (!await full()) tell(/iPhone|iPod/.test(navigator.userAgent) ? "아이폰은 '홈 화면에 추가'로 열어야 전체화면이 됩니다" : '여기서는 전체화면이 안 됩니다. 크롬으로 열어 주세요', 4500);
};
async function start() {
  snd.wake();
  if (touch) await full();
  begin(0);
}
$('start').onclick = $('retry').onclick = $('again').onclick = start;
$('pause').onclick = () => state === 'pause' ? resume() : pause();
$('resume').onclick = async () => { snd.wake(); if (touch) await full(); resume(); };
$('quit').onclick = $('home').onclick = () => { P?.halt?.(); P = null; menu(); go('menu'); };
$('next').onclick = () => { if (opt.level < 3) opt.level++; else opt.speed = Math.min(3, opt.speed + 1); save(); start(); };
$('vSong').oninput = e => { opt.song = +e.target.value; snd.song.gain.value = opt.song / 100; save(); };
$('vKit').oninput = e => { opt.kit = +e.target.value; snd.kit.gain.value = opt.kit / 100; save(); };
$('guide').onchange = e => { opt.guide = e.target.checked; save(); };
$('fill').onchange = e => { opt.fill = e.target.checked; save(); };
for (const b of document.querySelectorAll('[data-lag]')) b.onclick = e => { e.preventDefault(); opt.lag = Math.max(-150, Math.min(350, opt.lag + +b.dataset.lag)); save(); menu(); };

go('empty'); snd.kit.gain.value = opt.kit / 100; requestAnimationFrame(frame);
snd.load('assets/snd/').catch(e => tell(e.message, 6000));
lastSong().then(b => b && take(b, false)).catch(() => {});
window.__drum = { get state() { return state; }, get P() { return P; }, get song() { return song; }, snd, kit, opt, take, begin, real, strike };
