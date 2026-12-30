// 판정과 점수 (순수). 시각은 초, dt < 0 = 빨리 침
export const WINDOW = { perfect: .045, great: .085, good: .13 };
export const WORTH = { perfect: 1, great: .75, good: .45, miss: 0 };

export function newPlay(notes) {
  return { notes: notes.map(n => ({ ...n, res: null })), i: 0, combo: 0, best: 0, sum: 0, done: 0, stray: 0, count: { perfect: 0, great: 0, good: 0, miss: 0 }, dts: [] };
}
// 그 북의 음 가운데 가장 가까운 것
export function hit(p, pad, t) {
  let pick = null, d = WINDOW.good;
  for (let i = p.i; i < p.notes.length; i++) {
    const n = p.notes[i];
    if (n.t - t > WINDOW.good) break;
    if (n.res || n.pad !== pad) continue;
    if (Math.abs(n.t - t) <= d) { d = Math.abs(n.t - t); pick = n; }
  }
  if (!pick) { p.stray++; return null; }
  const grade = d <= WINDOW.perfect ? 'perfect' : d <= WINDOW.great ? 'great' : 'good';
  pick.res = grade; p.count[grade]++; p.done++; p.sum += WORTH[grade]; p.dts.push(t - pick.t);
  p.best = Math.max(p.best, ++p.combo);
  return { note: pick, grade, dt: t - pick.t };
}
// 지나가 버린 음을 닫는다
export function sweep(p, t) {
  const out = [];
  while (p.i < p.notes.length && p.notes[p.i].t < t - WINDOW.good) {
    const n = p.notes[p.i++];
    if (!n.res) { n.res = 'miss'; p.count.miss++; p.done++; p.combo = 0; out.push(n); }
  }
  return out;
}
export function result(p) {
  const acc = p.notes.length ? p.sum / p.notes.length : 0;
  return { acc, mean: median(p.dts), full: !p.count.miss, best: p.best, count: { ...p.count }, total: p.notes.length };
}
export function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}
// 소리와 화면의 어긋남을 친 기록에서 짐작한다. 고르게 치우쳤을 때만 고친다
export function drift(dts) {
  if (dts.length < 24) return 0;
  const m = median(dts), spread = median(dts.map(d => Math.abs(d - m)));
  return Math.abs(m) > .018 && spread < .045 ? m : 0;
}
