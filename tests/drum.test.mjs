import test from 'node:test';
import assert from 'node:assert/strict';
import { BAR, LEVELS, PADS, barIn, barsOf, engrave, loadOf, mine, posAt, readNotes, sectionsOf, tails, timeOf } from '../src/chart.mjs';
import { drift, hit, newPlay, result, sweep } from '../src/judge.mjs';
import { pack, shiftOf, unpack } from '../src/songfile.mjs';
import { Stretch } from '../src/stretch.mjs';
import { AirClock, Once, PEDAL, TWICE, assign, fromAir, padOf, struck } from '../src/midi.mjs';

const chart = { title: '시험', bpm: 120, t0: .5, sections: [{ bar: 0, name: '앞' }, { bar: 1, name: '뒤' }],
  notes: [[0, 'ck'], [4, 'h'], [8, 'hs'], [12, 'h'], [14, 's'], [16, 'hk'], [20, 'hk'], [24, 'os'], [32, 'k'], [34, 's'], [36, '1'], [38, 'f']] };

test('악보 읽기: 자리와 시각, 구간', () => {
  const n = readNotes(chart);
  assert.equal(n.length, 17); assert.ok(n.find(x => x.pos === 24 && x.pad === 'hat').open);
  assert.equal(timeOf(chart, 8), 1); assert.equal(posAt(chart, 1), 8);
  assert.equal(barsOf(chart), 2); assert.deepEqual(sectionsOf(chart).map(s => s.to), [1, 2]);
  assert.throws(() => readNotes({ notes: [[0, 'z']] }));
});
test('같은 북을 한때에 두 번 치라고 하지 않는다', () => assert.equal(readNotes({ notes: [[0, 'cck'], [0, 'k']] }).length, 2));
test('단계: 앞 단계의 음은 다음 단계에도 있고, 1단계는 정박의 북만', () => {
  const n = readNotes(chart), at = LEVELS.map((_, l) => n.filter(x => mine(l, x)));
  for (let l = 1; l < 4; l++) { assert.ok(at[l].length > at[l - 1].length); for (const x of at[l - 1]) assert.ok(at[l].includes(x)); }
  assert.ok(at[0].every(x => x.pos % 8 === 0 && !['hat', 'crash', 'ride'].includes(x.pad)));
  assert.equal(at[3].length, n.length);
});
test('마디 새기기: 박마다 길이의 합이 맞고, 손과 발이 갈린다', () => {
  const m = engrave(readNotes(chart).filter(x => x.pos < BAR));
  assert.deepEqual(m.up.map(c => [c.p, c.len]), [[0, 4], [4, 4], [8, 4], [12, 2], [14, 2], [16, 4], [20, 4], [24, 8]]);
  assert.deepEqual(m.down.map(c => [c.p, c.len]), [[0, 8], [16, 4], [20, 4]]);
  assert.equal(m.beams.length, 4); assert.equal(m.rests.length, 0);
  const e = engrave([{ pos: 38, pad: 'snare' }]);
  assert.deepEqual(e.rests.slice(0, 2), [{ p: 0, len: 4 }, { p: 4, len: 2 }]); assert.equal(e.up[0].flag, 2);
  assert.deepEqual(engrave([]).rests, [{ p: 0, len: BAR }]);
  assert.deepEqual([8, 6, 4, 3, 2, 1].map(tails), [0, 1, 1, 2, 2, 3]);
});
const N = [{ t: 1, pad: 'hat' }, { t: 1, pad: 'kick' }, { t: 1.2, pad: 'hat' }];
test('판정: 북마다 가장 가까운 음, 놓치면 연속이 끊긴다', () => {
  const p = newPlay(N);
  assert.equal(hit(p, 'hat', 1.02).grade, 'perfect');
  assert.equal(hit(p, 'hat', 1.12).grade, 'great');
  assert.equal(hit(p, 'snare', 1), null); assert.equal(p.combo, 2);
  assert.equal(sweep(p, 1.1).length, 0); assert.equal(sweep(p, 2).length, 1);
  assert.equal(p.combo, 0); assert.equal(p.best, 2);
  const q = newPlay(N); for (const n of N) hit(q, n.pad, n.t); sweep(q, Infinity);
  assert.equal(result(q).acc, 1); assert.ok(result(q).full);
});
test('소리 맞춤: 고르게 늦을 때만, 충분히 쳤을 때만 고친다', () => {
  const late = Array.from({ length: 40 }, (_, i) => .05 + (i % 5 - 2) * .008);
  assert.ok(Math.abs(drift(late) - .05) < .002);
  assert.equal(drift(late.slice(0, 10)), 0);
  assert.equal(drift(late.map((_, i) => (i % 2 ? .1 : -.1))), 0);
  assert.equal(drift(late.map(d => d - .05)), 0);
});
test('곡 파일: 넣은 악보가 그대로 나오고 소리는 그대로다', () => {
  const mp3 = new Uint8Array(900).map((_, i) => i ? i * 7 : 255), f = pack(mp3, chart);
  assert.deepEqual(unpack(f), chart); assert.deepEqual(f.slice(-900), mp3);
  assert.deepEqual(pack(f, chart).length, f.length);
  assert.equal(unpack(mp3), null);
  assert.throws(() => unpack(pack(mp3, { title: 'x' })));
});
test('mp3 앞의 빈틈이 달라도 첫 소리로 맞춘다', () => {
  const a = new Float32Array(20000); a.fill(.5, 5000);
  assert.ok(Math.abs(shiftOf([a, a], 10000, .48) - .02) < 1e-9);
  assert.equal(shiftOf([a], 10000, 2), 0);
});
test('느리게: 길이만 늘고 음높이와 크기는 그대로, 시작은 원래 소리와 같다', () => {
  const sr = 44100, x = Float32Array.from({ length: sr * 3 }, (_, i) => .5 * Math.sin(2 * Math.PI * 440 * i / sr));
  const s = new Stretch([x, x], sr, .75, .5), [y] = s.next(sr * 2);
  for (let i = 0; i < 800; i++) assert.ok(Math.abs(y[i] - x[sr / 2 + i]) < .02);
  let cross = 0, jump = 0, pk = 0;
  for (let i = 1; i < y.length; i++) { if (y[i - 1] < 0 && y[i] >= 0) cross++; jump = Math.max(jump, Math.abs(y[i] - y[i - 1])); pk = Math.max(pk, Math.abs(y[i])); }
  assert.ok(Math.abs(cross / 2 - 440) < 3, '음높이 ' + cross / 2); assert.ok(jump < .06, '튐 ' + jump); assert.ok(pk < .56 && pk > .45);
  assert.ok(Math.abs(s.pos / sr - .5 - 1.5) < .05);
});

test('어려운 정도: 잘게 치고, 손이 건너가고, 함께 칠수록 크다', () => {
  const bar = (b, list) => list.map(([p, pad]) => ({ pos: b * BAR + p, pad }));
  const w = loadOf([
    ...bar(0, [[0, 'kick'], [8, 'snare'], [16, 'kick'], [24, 'snare']]),
    ...bar(1, [0, 2, 4, 6, 8, 10, 12, 14].map(p => [p, 'snare'])),
    ...bar(2, [0, 2, 4, 6, 8, 10, 12, 14].map((p, i) => [p, i % 2 ? 'tom1' : 'snare'])),
    ...bar(3, [[0, 'kick'], [0, 'crash'], [8, 'snare'], [8, 'hat'], [16, 'kick'], [24, 'snare']]),
  ], 5);
  assert.equal(w.length, 5); assert.equal(w[0], 4); assert.equal(w[4], 0);
  assert.ok(w[1] > w[0]); assert.ok(w[2] > w[1]); assert.ok(w[3] > w[0]);
});
test('되풀이: 이어진 번호가 실제 마디로 돌아온다', () => {
  assert.deepEqual([87, 88, 89, 90, 91].map(v => barIn(v, 87, 2)), [87, 88, 87, 88, 87]);
  assert.equal(barIn(120, 87, 0), 120);
});
test('전자드럼: 북을 친 신호만 고르고, 표준 번호는 여덟 북을 모두 안다', () => {
  assert.deepEqual(struck([0x99, 38, 127]), { note: 38, vel: 1 }); assert.equal(struck([0x90, 36, 64]).note, 36);
  for (const d of [[0x89, 38, 64], [0x99, 38, 0], [0xb9, 4, 90], [0xf8], [0xfe]]) assert.equal(struck(d), null);
  const all = new Set(Array.from({ length: 128 }, (_, n) => padOf(n)).filter(Boolean));
  assert.deepEqual([...all].sort(), Object.keys(PADS).sort());
  assert.equal(padOf(PEDAL), null); assert.equal(padOf(60), null);
});
test('전자드럼: 짚어 준 북이 표준을 이기고, 표준대로 되돌리면 적은 것이 사라진다', () => {
  const a = assign({}, 60, 'tom2'), b = assign(a, 38, 'hat');
  assert.equal(padOf(60, b), 'tom2'); assert.equal(padOf(38, b), 'hat'); assert.equal(padOf(36, b), 'kick');
  assert.deepEqual(assign(b, 38, 'snare'), { 60: 'tom2' }); assert.deepEqual(a, { 60: 'tom2' });
});
test('전자드럼: 한 번 쳤는데 연거푸 울린 것은 한 번이고, 빠른 연타는 모두 센다', () => {
  const o = new Once(), n = ts => ts.filter(t => o.pass('snare', t)).length;
  assert.equal(n([0, 6, 14]), 1); assert.equal(n([100, 150, 200, 250]), 4); // 150에서 32분음표 = 50ms
  assert.ok(o.pass('hat', 251)); assert.ok(TWICE < 50);
});
test('블루투스 묶음: 기기가 적은 시각과 신호를 풀고, 생략한 종류와 되돌아간 시각을 안다', () => {
  const f = a => fromAir(Uint8Array.from(a)).map(m => [m.ms, ...m.data]);
  assert.deepEqual(f([0x85, 0x8a, 0x99, 38, 100]), [[650, 0x99, 38, 100]]);
  assert.deepEqual(f([0x85, 0x8a, 0x99, 38, 100, 0x8c, 42, 90, 36, 80]), [[650, 0x99, 38, 100], [652, 0x99, 42, 90], [652, 0x99, 36, 80]]);
  assert.deepEqual(f([0x85, 0xff, 0x99, 38, 100, 0x82, 0x99, 42, 90]), [[767, 0x99, 38, 100], [770, 0x99, 42, 90]]);
  assert.deepEqual(f([0xbf, 0xff, 0x99, 38, 100, 0x81, 0x89, 38, 0])[1], [1, 0x89, 38, 0]); // 8191 다음은 0
});
test('블루투스 묶음: 시계·음색·기기 설정이 끼어도 북 신호를 놓치지 않고, 빈 묶음에 넘어지지 않는다', () => {
  const f = a => fromAir(Uint8Array.from(a)).map(m => m.data);
  assert.deepEqual(f([0x80, 0x81, 0x99, 38, 100, 0x81, 0xf8, 0x82, 42, 90]), [[0x99, 38, 100], [0x99, 42, 90]]);
  assert.deepEqual(f([0x80, 0x81, 0xc9, 5, 0x81, 0x99, 36, 70]), [[0xc9, 5], [0x99, 36, 70]]);
  assert.deepEqual(f([0x80, 0x81, 0xf0, 1, 2, 3, 0x81, 0xf7, 0x82, 0x99, 36, 70]), [[0x99, 36, 70]]);
  assert.deepEqual(f([0x80, 1, 2, 3, 0x81, 0xf7, 0x82, 0x99, 36, 70]), [[0x99, 36, 70]]); // 앞 묶음에서 이어진 설정
  for (const a of [[], [0x80], [0x80, 0x81], [0x80, 0x81, 0x99], [0x80, 0x81, 0x99, 38]]) assert.deepEqual(f(a), []);
});
// 폰은 48.75ms마다 모아 받는다. 가끔은 다시 보내느라 더 늦는다
function airHits(stamp, n = 200) {
  let seed = 7, t = 1000; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = [];
  for (let i = 0; i < n; i++) { t += [100, 200, 200, 400, 800][rnd() * 5 | 0] + rnd() * 20 - 10; const got = Math.ceil(t / 48.75) * 48.75 + 3 + rnd() * 3 + (i % 37 === 20 ? 150 : 0); out.push({ t, now: got, ms: stamp(t) }); }
  return out;
}
test('블루투스 시각: 들쭉날쭉한 지연을 걷어 내 친 간격이 살아난다', () => {
  const c = new AirClock(), off = airHits(t => Math.floor(t * 1.00005 + 5000) % 8192).map(h => ({ raw: h.now - h.t, fix: c.at(h.ms, h.now) - h.t })).slice(12);
  const span = k => { const a = off.map(o => o[k]).sort((x, y) => x - y); return a[a.length * .95 | 0] - a[a.length * .05 | 0]; };
  assert.ok(span('raw') > 40, '그대로 ' + span('raw')); assert.ok(span('fix') < 12, '고친 뒤 ' + span('fix'));
  assert.ok(off.every(o => o.fix <= o.raw + 1e-9 && o.fix > -3 && o.fix < 40));
});
test('블루투스 시각: 시각을 적지 않거나 엉터리로 적는 기기면 받은 때를 그대로 쓴다', () => {
  for (const stamp of [() => 0, t => t / 10 & 8191, t => t * 3 & 8191]) { const c = new AirClock(); for (const h of airHits(stamp)) assert.equal(c.at(h.ms, h.now), h.now); }
});
