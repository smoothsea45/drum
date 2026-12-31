// 화면과 입력, 한 판의 흐름
import { BAR, BEAT, LEVELS, PADS, barIn, barsOf, loadOf, mine, posAt, readNotes, sectionsOf, timeOf } from './chart.mjs';
import { WINDOW, WORTH, drift, hit, newPlay, result, sweep } from './judge.mjs';
import { shiftOf, unpack } from './songfile.mjs';
import { Sound } from './audio.js';
import { Kit } from './kit.js';
import { Score } from './score.js';
import { SeekBar } from './seek.js';
import { Edrum } from './edrum.js';
import { Once, PEDAL, assign, padOf } from './midi.mjs';
import { best, keepSong, lastSong, opt, save } from './store.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), fx = $('fx'), g2 = fx.getContext('2d');
const css = getComputedStyle(document.documentElement);
const COL = Object.fromEntries(Object.keys(PADS).map(k => [k, css.getPropertyValue('--' + k).trim()]));
const SPEEDS = [.6, .75, .9, 1], LOOPS = [0, 2, 4, 8], PAUSE = 42, MAP = 70;
const snd = new Sound(), kit = new Kit($('kit')), score = new Score($('score'), COL), map = new SeekBar($('map'));
// 어디서부터, 몇 마디씩 되풀이할지
const sel = { bar: 0, loop: 0 };
let state = 'empty', song = null, P = null, view = {}, sparks = [], paint = 0;

/* ---------- 자리 잡기. 폰이 세로면 화면을 눕혀 그린다: 책상에 놓인 폰은 저절로 돌지 않는다 ---------- */
const probe = document.createElement('div'); probe.id = 'probe'; stage.append(probe);
function layout() {
  const vw = innerWidth, vh = innerHeight, rot = vh > vw, W = rot ? vh : vw, H = rot ? vw : vh;
  stage.classList.toggle('rot', rot); stage.classList.toggle('slim', W < 830);
  stage.style.setProperty('--W', W + 'px');
  Object.assign(stage.style, { width: W + 'px', height: H + 'px', transform: rot ? `translate(${vw}px,0) rotate(90deg)` : 'none' });
  const s = getComputedStyle(probe), px = k => parseFloat(s[k]) || 0, l = px('paddingLeft'), r = px('paddingRight'), t = px('paddingTop'), b = px('paddingBottom');
  // 악보는 읽힐 만큼만, 나머지는 모두 북에 준다. 멈춤·결과 창은 북 위에 잠깐 덮인다.
  // 전자드럼으로 칠 때는 화면이 멀고 화면의 북을 만지지 않으니 악보를 크게 쓴다(음표끼리 붙지 않는 데까지)
  const strip = Math.round(drum.on && !$('sheet').hidden ? Math.min(H * .36, (W - 110) * .24) : Math.max(66, Math.min(98, H * .215))), ky = t + strip + 6;
  Object.assign($('paper').style, { left: l + 4 + 'px', right: r + 4 + 'px', top: t + 3 + 'px' });
  $('sheet').style.height = strip + 'px';
  kit.layout(l * .5, ky, W - (l + r) * .5, H - ky - b * .3);
  const k = kit.at.kick;
  Object.assign($('band').style, { left: k.x + 'px', top: k.y - k.r * .84 + 'px', fontSize: Math.max(15, k.r * .115) + 'px' });
  $('note').style.top = ky + 10 + 'px';
  const dpr = Math.min(2, devicePixelRatio || 1);
  fx.width = W * dpr; fx.height = H * dpr; fx.style.width = W + 'px'; fx.style.height = H + 'px';
  score.layout(W - l - r - 8 - PAUSE, strip, dpr); $('sheet').style.setProperty('--g', score.g + 'px');
  view = { rot, vw, W, H, dpr }; $('lit').style.width = score.bw + 'px';
  if (P) P.bar = -1;
  if (!$('seek').hidden) { map.layout($('map').clientWidth, MAP, dpr); look(true); } else if (state === 'ready') look(true);
}
const toStage = e => view.rot ? [e.clientY, view.vw - e.clientX] : [e.clientX, e.clientY];
addEventListener('resize', layout);

function go(s) {
  state = s;
  stage.classList.toggle('on', s === 'play' || s === 'ready'); stage.classList.toggle('wire', s === 'link');
  $('empty').hidden = s !== 'empty'; $('menu').hidden = s !== 'menu'; $('stop').hidden = s !== 'pause'; $('end').hidden = s !== 'end'; $('link').hidden = s !== 'link';
  $('sheet').hidden = s === 'empty' || s === 'end' || s === 'link'; $('seek').hidden = s !== 'menu' && s !== 'pause';
  $('pause').ariaLabel = s === 'play' || s === 'ready' ? '멈춤' : '치기';
  if (s !== 'play') { $('combo').textContent = s === 'ready' ? '준비' : ''; $('say').textContent = s === 'ready' ? '북을 치면 시작' : ''; $('say').style.color = ''; }
  layout();
}
let hush = 0;
function tell(text, ms = 2600) { $('note').textContent = text; $('note').classList.add('on'); clearTimeout(hush); hush = setTimeout(() => $('note').classList.remove('on'), ms); }

/* ---------- 치기 ---------- */
// vel = 전자드럼으로 친 세기. 전자드럼은 제 소리를 내니 게임 소리는 켠 때만 겹친다
function strike(pad, perf, vel) {
  snd.wake();
  const now = P && state === 'play' ? real(perf) : 0;
  if (!vel || opt.own) snd.hit(pad === 'hat' && now && nearOpen(now) ? 'open' : pad, 0, vel ? .35 + .75 * vel : 1);
  kit.bump(pad);
  if (state === 'ready') fire();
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
  if (pad && state === 'link' && got) point(pad);
  else if (pad) strike(pad, t > now - 120 && t <= now ? t : now);
});
kitEl.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
// 브라우저는 손가락을 뗄 때에야 소리를 켜게 해 준다
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => snd.wake(), true);
stage.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
const KEYS = { Space: 'kick', KeyB: 'kick', KeyF: 'snare', KeyG: 'snare', KeyD: 'hat', KeyS: 'hat', KeyE: 'crash', KeyR: 'crash', KeyY: 'tom1', KeyU: 'tom2', KeyJ: 'floor', KeyK: 'ride', KeyL: 'ride' };
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape' && (state === 'play' || state === 'ready')) { $('pause').click(); return; }
  const k = KEYS[e.code];
  if (k) { e.preventDefault(); strike(k, performance.now()); }
});

/* ---------- 전자드럼 ---------- */
// 잇는 화면에서는 친 북이 화면에서 밝아진다. 다른 북이 밝아졌으면 맞는 북을 눌러 바로잡는다
const drum = new Edrum(tap, was => {
  got = null; met.clear();
  if (was && !drum.on) { if (state === 'play') pause(); else if (state === 'ready') go(back); tell('전자드럼 연결이 끊겼습니다', 4000); }
  else if (!was && drum.on && state !== 'link') tell('전자드럼이 이어졌습니다');
  menu(); layout(); told();
});
const met = new Set(), once = new Once();
let got = null, back = 'empty', hold = null;
function tap(note, vel, t) {
  const pad = padOf(note, opt.pads);
  if (state === 'link') { met.add(note); got = { note, vel, pad }; told(); }
  if (pad && once.pass(pad, t)) strike(pad, t, vel);
}
function point(pad) { opt.pads = assign(opt.pads, got.note, pad); Object.assign(got, { pad, set: true }); save(); kit.bump(pad); told(); }
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent);
const WHY = {
  none: !isSecureContext ? ['받은 파일로는 이을 수 없습니다', '인터넷 주소로 열어 주세요']
    : apple ? ['아이폰 사파리는 전자드럼을 못 받습니다', '블루투스용 브라우저 앱으로 열어야 합니다'] : ['이 브라우저는 전자드럼을 못 받습니다', '크롬으로 열어 주세요'],
  denied: ['MIDI 허락이 막혀 있습니다', '주소창 왼쪽 단추에서 MIDI를 허용하고 다시 눌러 주세요'],
  fail: ['전자드럼을 찾지 못했습니다', '브라우저를 껐다 켜고 다시 해 주세요'],
  unpicked: ['아직 잇지 않았습니다', "전자드럼을 켜고 드럼 앱은 끄세요. 목록이 비었으면 '모두 보기'"],
  other: ['전자드럼이 아닌 기기입니다', '다시 눌러 다른 것을 고르세요'],
  far: ['이어지지 않았습니다', '전자드럼을 껐다 켜고, 드럼 앱을 끈 뒤 다시 누르세요'],
};
const STEP = { ask: ['잇는 중…', "브라우저가 물으면 '허용'을 눌러 주세요"], pick: ['전자드럼을 고르세요', '방금 뜬 목록에서 누르면 됩니다'], join: ['잇는 중…', '몇 초 걸립니다'], back: ['전자드럼 연결이 끊겼습니다', '전원을 켜면 저절로 다시 이어집니다'] };
function told() {
  if (state !== 'link') return;
  const on = drum.on, ok = new Set([...met].map(n => padOf(n, opt.pads)));
  for (const k in kit.dom) kit.dom[k].classList.toggle('ok', ok.has(k));
  const [a, b] = !on ? STEP[drum.step] || WHY[drum.why] || ['전자드럼을 USB로 꽂아 주세요', '전원을 켜면 저절로 이어집니다']
    : !got ? ['이어졌습니다', '북을 하나씩 쳐 보세요. 친 북이 화면에서 밝아집니다']
    : got.pad ? [PADS[got.pad].name, got.set ? '맞췄습니다. 다음 북을 쳐 보세요' : '다른 북이 밝아졌으면 화면에서 맞는 북을 누르세요']
    : got.note === PEDAL ? ['하이햇 페달', '게임에서는 쓰지 않습니다'] : ['처음 보는 북', '화면에서 어느 북인지 누르세요'];
  $('got').textContent = a; $('hint').textContent = b;
  $('num').textContent = got ? `${got.note}번 · 세기 ${Math.round(got.vel * 100)}` : drum.name;
  $('chip').style.background = got?.pad ? COL[got.pad] : '#cfc4aa'; $('own').checked = opt.own;
  $('ownBox').hidden = $('reset').hidden = !on; $('usb').hidden = on || !navigator.requestMIDIAccess; $('air').hidden = on || !navigator.bluetooth; $('all').hidden = on || drum.why !== 'unpicked' || !!drum.step;
  $('unlink').textContent = on ? '확인' : '닫기'; $('unlink').classList.toggle('go', on); $('air').classList.toggle('go', touch);
}
async function reach(f) { const asked = f(); told(); await asked; told(); }
// 폰은 선 없이 블루투스로, 컴퓨터는 USB로 먼저 잇는다
function link() {
  if (state !== 'link') back = state;
  got = null; met.clear(); go('link'); snd.wake();
  if (drum.on || drum.step) told(); else reach(() => touch && navigator.bluetooth ? drum.air() : drum.open());
}
$('usb').onclick = () => reach(() => drum.open()); $('air').onclick = () => reach(() => drum.air()); $('all').onclick = () => reach(() => drum.air(true));
for (const b of document.querySelectorAll('.plug')) b.onclick = link;
$('unlink').onclick = () => { go(back); menu(); };
$('reset').onclick = () => { opt.pads = {}; save(); got = null; met.clear(); told(); };
$('own').onchange = e => { opt.own = e.target.checked; save(); };
// 전자드럼으로 칠 때는 채를 들 틈을 준다: 북을 치면 세기 시작한다
function launch(f) { if (!drum.on) { f(); return; } hold = f; back = state; go('ready'); }
function fire() { const f = hold; hold = null; f?.(); }
// 치는 동안 화면을 만지지 않아도 꺼지지 않게
let lamp = null;
async function awake(on) { const was = lamp; lamp = on ? navigator.wakeLock?.request('screen').catch(() => null) : null; (await was)?.release(); }

/* ---------- 한 판 ---------- */
// 곡 시각을 빠르기로 나눈 '실제 초'. 판정과 안내가 모두 이 시각을 쓴다
const real = perf => snd.heard(perf) - P.at + P.base;

function begin(bar, keep) {
  P?.halt?.();
  const { chart, buffer, bars } = song, rate = SPEEDS[opt.speed], beat = 60 / chart.bpm / rate, from = timeOf(chart, bar * BAR), span = keep ? 0 : Math.min(sel.loop, bars - bar);
  const at = snd.ctx.currentTime + .25 + beat * 4;
  for (let i = 4; i > 0; i--) snd.hit('stick', at - i * beat, .9);
  P = { judge: keep || newPlay([]), keep: !!keep, at, base: from / rate, rate, beat, bar0: keep ? P.bar0 : bar, from: bar, span, laid: 0, ends: [], told: 0, bar: -1, turn: null, hats: [], hatI: 0, auto: [], ai: 0,
    last: span ? Infinity : Math.min(timeOf(chart, song.notes[song.notes.length - 1].pos) / rate + 2.2, buffer.duration / rate) };
  score.set(keep ? keep.notes : []);
  lay(); if (span) lay();
  Object.assign($('prog').firstChild.style, { left: bar / bars * 100 + '%', width: span / bars * 100 + '%' });
  snd.lag = opt.lag / 1000;
  P.halt = snd.play(buffer, from, rate, at, span * BAR / BEAT * beat);
  go('play'); awake(true);
}
// 칠 음을 적는다. 되풀이할 때는 한 바퀴씩 뒤에 이어 적는다
function lay() {
  const { chart } = song, off = P.laid++ * P.span * BAR, a = P.from * BAR, b = P.span ? a + P.span * BAR : Infinity, fresh = [];
  for (const n of song.notes) {
    if (n.pos < a || n.pos >= b) continue;
    const m = { ...n, pos: n.pos + off, t: timeOf(chart, n.pos + off) / P.rate, res: null };
    if (m.pad === 'hat') P.hats.push(m);
    if (!mine(opt.level, n)) P.auto.push(m); else if (!P.keep) fresh.push(m);
  }
  P.judge.notes.push(...fresh); P.ends.push(P.judge.notes.length);
  score.add(fresh);
}
// 한 바퀴가 끝날 때마다 얼마나 맞았는지 알린다
function turns(v, now) {
  const k = Math.floor((v - P.from) / P.span);
  if (k + 2 > P.laid) lay();
  if (k <= P.told || now < timeOf(song.chart, (P.from + k * P.span) * BAR) / P.rate + WINDOW.good + .03) return;
  const a = P.judge.notes.slice(P.ends[k - 2] || 0, P.ends[k - 1]);
  P.told = k;
  if (a.length) tell(`${k}번째 ${Math.round(a.reduce((s, n) => s + WORTH[n.res], 0) / a.length * 100)}%`, 1500);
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

// 고르게 빠르거나 늦게 들어왔으면 그만큼 시계를 옮긴다
function tune() {
  const d = drift(P.judge.dts);
  if (!d) return;
  P.judge.dts = []; opt.lag = Math.max(-150, Math.min(350, Math.round(opt.lag + d * 1000))); save();
  tell(`소리와 화면을 ${Math.abs(Math.round(d * 1000))}ms 맞췄습니다`, 4000);
}
const barNow = () => Math.max(P.from, Math.min(song.bars - 1, Math.floor(posAt(song.chart, P.stopAt * P.rate) / BAR)));
function pause() {
  if (state !== 'play') return;
  P.halt(); P.stopAt = real(); tune(); awake(false);
  sel.bar = P.span ? P.from : barNow(); sel.loop = P.span; P.key = key();
  menu(); go('pause');
}
// 멈춘 그대로면 치던 판을 잇고, 옮겼거나 되풀이하던 중이면 그 자리에서 새로 시작한다
const key = () => [sel.bar, sel.loop, opt.speed].join(), moved = () => state !== 'pause' || P.key !== key();
function resume() { const keep = moved() || P.span ? null : P.judge; launch(() => begin(sel.bar, keep)); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function finish() {
  P.halt(); sweep(P.judge, Infinity); awake(false);
  const r = result(P.judge), key = `${song.chart.title}|${opt.level}|${opt.speed}`, whole = P.bar0 === 0 && !P.span, pc = Math.round(r.acc * 100);
  const top = whole && r.acc > 0 && pc > (best[key] || 0);
  if (top) best[key] = pc;
  tune(); save(); menu();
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
    const now = real(), gone = sweep(P.judge, now), wait = P.base - now;
    if (gone.length) { gone.forEach(n => score.mark(n)); cheer('놓침', '#a8907a'); }
    const pos = sheet(now);
    if (P.span) turns(P.bar, now);
    if (wait > 0) { const n = Math.ceil(wait / P.beat); if (n <= 4 && P.count !== n) { P.count = n; $('combo').textContent = n; } } else if (P.count) { P.count = 0; $('combo').textContent = ''; }
    $('prog').lastChild.style.transform = `scaleX(${Math.max(0, Math.min(1, (barIn(P.bar, P.from, P.span) + Math.max(0, pos / BAR - P.bar)) / song.bars))})`;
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
// 지금 시각의 악보와 진행선
function sheet(now) {
  const { chart, bars } = song, pos = posAt(chart, now * P.rate), v = Math.max(P.from, Math.floor(pos / BAR)), on = (v - P.from) % 2;
  const show = (slot, b) => score.show(slot, b, P.span || b < bars ? barIn(b, P.from, P.span) + 1 : 0);
  // 마디를 넘는 순간에는 밝은 칸만 옮기고, 지난 자리에 다음 마디를 그리는 일은 조금 뒤로 미룬다: 넘어갈 때 끊기지 않게
  if (P.bar < 0) { show(on, v); show(1 - on, v + 1); }
  if (P.bar !== v) { if (P.bar >= 0) P.turn = now + .16; P.bar = v; $('lit').style.transform = `translateX(${PAUSE + score.x0 + on * score.bw}px)`; }
  if (P.turn && now > P.turn) { P.turn = null; show(1 - on, v + 1); }
  // 오른쪽 끝으로 나가는 선과 왼쪽에서 들어오는 선이 겹쳐, 줄이 바뀔 때도 눈이 미리 건너갈 수 있다
  const p = pos - v * BAR, x = score.xOf(on, p), x2 = on ? score.xOf(-1, p) : v > P.from ? score.xOf(2, p) : -99;
  $('cur').style.transform = `translateX(${PAUSE + Math.max(0, x)}px)`;
  $('cur2').style.transform = `translateX(${x2 > 0 && x2 < score.w ? PAUSE + x2 : -99}px)`;
  return pos;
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

/* ---------- 어디서부터: 곡 전체를 훑는 막대 ---------- */
// 위 악보에는 고른 자리를 미리 보인다. 멈춘 그대로면 치던 자리가 그대로 있다
function look(fresh) {
  const m = moved();
  if (fresh || m !== look.was) score.set(m ? song.notes.filter(n => mine(opt.level, n)).map(n => ({ ...n, res: null })) : P.judge.notes);
  look.was = m;
  if (m) {
    score.show(0, sel.bar, sel.bar + 1); score.show(1, sel.bar + 1, sel.bar + 1 < song.bars ? sel.bar + 2 : 0);
    $('lit').style.transform = `translateX(${PAUSE + score.x0}px)`; $('cur').style.transform = $('cur2').style.transform = 'translateX(-99px)';
  } else { P.bar = -1; sheet(P.stopAt); }
  map.draw(sel.bar, sel.loop);
  $('loop').textContent = sel.loop ? sel.loop + '마디 반복' : '반복 안 함'; $('loop').classList.toggle('set', !!sel.loop);
  $('start').textContent = sel.bar || sel.loop ? '여기부터' : '시작'; $('resume').textContent = m ? '여기부터' : '계속';
}
function move(bar) {
  bar = Math.max(0, Math.min(song.bars - 1, bar));
  if (bar !== sel.bar) { sel.bar = bar; look(); }
}
const mapEl = $('map');
let grip = null;
function drag(e, down) {
  const [x, y] = toStage(e), mx = x - $('paper').offsetLeft - mapEl.offsetLeft, my = y - $('paper').offsetTop - mapEl.offsetTop;
  if (down) grip = map.onName(my) ? mx : -1e3; // 이름을 짚은 손가락은 조금 떨려도 그 구간의 처음에 머문다
  if (down || Math.abs(mx - grip) > 10) { if (!down) grip = -1e3; move(map.at(mx, down ? my : 0)); }
}
mapEl.addEventListener('pointerdown', e => { e.preventDefault(); try { mapEl.setPointerCapture(e.pointerId); } catch { /* 없어도 된다 */ } drag(e, true); });
mapEl.addEventListener('pointermove', e => { if (grip !== null) drag(e); });
for (const e of ['pointerup', 'pointercancel']) mapEl.addEventListener(e, () => { grip = null; });
for (const b of document.querySelectorAll('[data-nudge]')) b.onclick = () => move(sel.bar + +b.dataset.nudge);
$('loop').onclick = () => { sel.loop = LOOPS[(LOOPS.findIndex(n => n >= sel.loop) + 1) % LOOPS.length]; look(); };
$('spd').onclick = () => { opt.speed = (opt.speed + 1) % SPEEDS.length; save(); menu(); look(); };

/* ---------- 고르는 화면 ---------- */
function seg(el, items, get, set) {
  el.replaceChildren(...items.map((x, i) => { const b = document.createElement('button'); b.innerHTML = x; b.onclick = () => { set(i); save(); menu(); look(true); }; b.setAttribute('aria-pressed', get() === i); return b; }));
}
function menu() {
  if (!song) return;
  const { chart } = song, d = Math.round(song.buffer.duration), sp = SPEEDS[opt.speed];
  $('title').textContent = chart.title; $('info').textContent = `BPM ${Math.round(chart.bpm * sp)} · ${d / 60 | 0}분 ${d % 60}초`;
  seg($('levels'), LEVELS.map((l, i) => { const b = best[`${chart.title}|${i}|${opt.speed}`]; return `${i + 1} ${l.name}${b ? `<small>${b}%</small>` : ''}`; }), () => opt.level, i => { opt.level = i; });
  seg($('speeds'), SPEEDS.map(s => s === 1 ? '원래 빠르기' : Math.round(s * 100) + '%'), () => opt.speed, i => { opt.speed = i; });
  map.set(loadOf(song.notes.filter(n => mine(opt.level, n)), song.bars), song.parts); $('spd').textContent = '빠르기 ' + Math.round(sp * 100) + '%';
  for (const b of document.querySelectorAll('#menu .plug')) b.textContent = drum.on ? '전자드럼 ✓' : '전자드럼 연결';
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
    if (fresh) keepSong(bytes).catch(() => tell('이 기기에 곡을 남기지 못했습니다. 다음에 다시 넣어 주세요', 4000));
    home();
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
async function start(bar) { snd.wake(); if (touch) await full(); sel.bar = bar; launch(() => begin(bar)); }
// 곡 화면으로. 연습하던 자리가 있으면 남겨 둔다: 단계를 바꿔 같은 데를 다시 칠 수 있게
function home() {
  if (!P || state !== 'pause' || !moved()) Object.assign(sel, { bar: P?.bar0 || 0, loop: P?.span || 0 });
  P?.halt?.(); P = null; menu(); go('menu');
}
const carry = async () => { snd.wake(); if (touch) await full(); resume(); };
$('start').onclick = () => start(sel.bar);
$('retry').onclick = () => start(P.bar0);
$('again').onclick = () => { sel.loop = 0; start(0); };
$('resume').onclick = carry;
$('pause').onclick = () => state === 'play' ? pause() : state === 'ready' ? go(back) : state === 'pause' ? carry() : start(sel.bar);
$('quit').onclick = $('home').onclick = home;
$('next').onclick = () => { if (opt.level < 3) opt.level++; else opt.speed = Math.min(3, opt.speed + 1); save(); start(P.bar0); };
$('vSong').oninput = e => { opt.song = +e.target.value; snd.song.gain.value = opt.song / 100; save(); };
$('vKit').oninput = e => { opt.kit = +e.target.value; snd.kit.gain.value = opt.kit / 100; save(); };
$('guide').onchange = e => { opt.guide = e.target.checked; save(); };
$('fill').onchange = e => { opt.fill = e.target.checked; save(); };
for (const b of document.querySelectorAll('[data-lag]')) b.onclick = e => { e.preventDefault(); opt.lag = Math.max(-150, Math.min(350, opt.lag + +b.dataset.lag)); save(); menu(); };

go('empty'); snd.kit.gain.value = opt.kit / 100; requestAnimationFrame(frame);
snd.load('assets/snd/').catch(e => tell(e.message, 6000));
lastSong().then(b => b && take(b, false)).catch(() => {});
drum.again();
window.__drum = { sel, map, score, get state() { return state; }, get P() { return P; }, get song() { return song; }, snd, kit, opt, drum, take, begin, real, strike };
