// 드럼 악보 (순수). 자리 pos = 32분음표 번호, 한 마디 = 32
export const BAR = 32, BEAT = 8;
// 채: 화면의 북 하나씩. y = 오선에서의 높이(맨 윗줄 0, 아래로 한 칸 1), head = 음표 머리
export const PADS = {
  crash: { name: '크래시', y: -1, head: 'x' },
  hat: { name: '하이햇', y: -.5, head: 'x' },
  ride: { name: '라이드', y: 0, head: 'x' },
  tom1: { name: '탐 1', y: .5, head: 'head' },
  tom2: { name: '탐 2', y: 1, head: 'head' },
  snare: { name: '스네어', y: 1.5, head: 'head' },
  floor: { name: '플로어 탐', y: 2.5, head: 'head' },
  kick: { name: '킥', y: 3.5, head: 'head', foot: true },
};
// 곡 파일에 적는 글자
const CODE = { k: 'kick', s: 'snare', h: 'hat', o: 'hat', c: 'crash', r: 'ride', 1: 'tom1', 2: 'tom2', f: 'floor' };
const CYM = { crash: 1, hat: 1, ride: 1 };

export const LEVELS = [
  { name: '킥·스네어', say: '정박에 킥과 스네어만' },
  { name: '+ 하이햇', say: '하이햇과 심벌을 정박에' },
  { name: '8비트', say: '반 박까지 모두' },
  { name: '악보 그대로', say: '원래 악보 전부' },
];
// 이 단계에서 직접 치는 음인가
export function mine(level, n) {
  const p = n.pos % BEAT;
  if (level >= 3) return true;
  if (level === 2) return p % 4 === 0;
  return p === 0 && (level === 1 || !CYM[n.pad]);
}
// 곡 파일의 악보 → 음 목록. chart.notes = [[자리, '글자들'], …]
export function readNotes(chart) {
  const out = [], seen = new Set();
  for (const [pos, codes] of chart.notes) for (const c of codes) {
    const pad = CODE[c];
    if (!pad) throw new Error('모르는 글자 ' + c);
    if (seen.has(pos + pad)) continue;
    seen.add(pos + pad);
    out.push({ pos, pad, open: c === 'o' });
  }
  return out.sort((a, b) => a.pos - b.pos);
}
export const timeOf = (chart, pos) => chart.t0 + pos * 60 / chart.bpm / BEAT;
export const posAt = (chart, t) => (t - chart.t0) * chart.bpm / 60 * BEAT;
export const barsOf = chart => Math.floor(chart.notes[chart.notes.length - 1][0] / BAR) + 1;
// 구간: [{name, bar, to}]
export function sectionsOf(chart) {
  const n = barsOf(chart), s = chart.sections;
  return s.map((x, i) => ({ ...x, to: i + 1 < s.length ? s[i + 1].bar : n }));
}

// 마디마다 손이 바쁜 정도: 칠 때마다 1, 잘게 들어가거나 여럿을 함께 치거나 손이 다른 북으로 건너가면 더
export function loadOf(notes, bars) {
  const w = Array(bars).fill(0), at = new Map();
  for (const n of notes) { if (!at.has(n.pos)) at.set(n.pos, []); at.get(n.pos).push(n.pad); }
  let last = -99, hand = [];
  for (const p of [...at.keys()].sort((a, b) => a - b)) {
    const pads = at.get(p), gap = p - last, now = pads.filter(k => !PADS[k].foot);
    w[Math.floor(p / BAR)] += 1 + .35 * (pads.length - 1) + (gap <= 2 ? .9 : gap <= 3 ? .6 : 0) + (gap <= 4 && now.length && !now.some(k => hand.includes(k)) ? .5 : 0);
    if (now.length) hand = now;
    last = p;
  }
  return w;
}
// 되풀이할 때는 같은 마디들이 뒤로 계속 이어진 긴 악보로 본다: 그 v번째가 실제로는 몇째 마디인가
export const barIn = (v, from, span) => span ? from + (v - from) % span : v;

// 한 마디를 읽을 수 있는 악보로: 위(손)와 아래(발) 두 성부, 박마다 묶는다
const LEN = [8, 6, 4, 3, 2, 1];
export function engrave(notes) {
  const cols = { up: new Map(), down: new Map() };
  for (const n of notes) {
    const v = PADS[n.pad].foot ? cols.down : cols.up, p = n.pos % BAR;
    if (!v.has(p)) v.set(p, []);
    v.get(p).push(n);
  }
  const out = { up: [], down: [], rests: [], beams: [] };
  if (!notes.length) { out.rests.push({ p: 0, len: BAR }); return out; }
  for (const v of ['up', 'down']) for (let b = 0; b < BAR; b += BEAT) {
    const on = [...cols[v].keys()].filter(p => p >= b && p < b + BEAT).sort((x, y) => x - y);
    if (!on.length) {
      if (v === 'up' && ![...cols.down.keys()].some(p => p >= b && p < b + BEAT)) out.rests.push({ p: b, len: BEAT });
      continue;
    }
    if (v === 'up') for (let p = b, gap = on[0] - b; gap > 0;) { const l = [4, 2, 1].find(x => x <= gap); out.rests.push({ p, len: l }); p += l; gap -= l; }
    const beat = on.map((p, i) => {
      const room = (on[i + 1] ?? b + BEAT) - p;
      return { p, len: LEN.find(l => l <= room), notes: cols[v].get(p) };
    });
    out[v].push(...beat);
    const tied = beat.filter(c => c.len < BEAT);
    if (tied.length > 1) out.beams.push({ v, cols: tied });
    else for (const c of tied) c.flag = tails(c.len);
  }
  return out;
}
// 음표 꼬리 수
export const tails = len => len >= 8 ? 0 : len >= 4 ? 1 : len >= 2 ? 2 : 3;
