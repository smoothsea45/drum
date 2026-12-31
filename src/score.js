// 악보 그리기: 두 마디를 나란히. 앞마디를 다 치면 그 자리에 다음다음 마디가 온다.
// 자리는 두 마디에 걸쳐 고르다: 마디 사이에 여백을 따로 두면 진행선이 거기서 건너뛴다
import { BAR, PADS, engrave, tails } from './chart.mjs';
import { GLYPH } from './glyphs.mjs';
const P = {};
for (const k in GLYPH) P[k] = new Path2D(GLYPH[k].d);
const INK = '#4b443a', PALE = '#b9ae98', GOLD = '#ffcf3f';

export class Score {
  constructor(canvas, colors) { this.cv = canvas; this.c = canvas.getContext('2d'); this.col = colors; this.cache = new Map();
    this.no = [0, 1].map(() => { const b = document.createElement('b'); b.className = 'no'; canvas.after(b); return b; });
  }
  layout(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.cv.width = w * dpr; this.cv.height = h * dpr; this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.g = h / 9.7; this.top = this.g * 3.45; this.x0 = this.g * 4.6; this.pad = this.g * 1.15; this.bw = (w - this.x0 - this.pad - 6) / 2;
    const { c, g, top } = this;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); this.lines(4, w - 6); this.stick(4); this.stick(w - 6);
    this.glyph('clef', 9, top + 2 * g, INK); this.glyph('four', 9 + g * 1.7, top + g, INK); this.glyph('four', 9 + g * 1.7, top + 3 * g, INK);
    this.at = [-1, -1];
    // 마디 번호는 앞마디의 마지막 꼬리와 뒷마디의 첫 기둥 사이 빈 데에 온다
    this.no.forEach((b, i) => { b.textContent = ''; b.style.fontSize = Math.min(Math.max(11, g * .55), g * 1.1) + 'px'; b.style.transform = `translateX(${this.x0 + this.pad + g * .59 + (i - 1 / 32) * this.bw}px) translateX(-50%)`; });
  }
  set(notes) { this.cache.clear(); this.by = new Map(); this.add(notes); }
  add(notes) {
    const got = new Set();
    for (const n of notes) { const b = Math.floor(n.pos / BAR); if (!this.by.has(b)) this.by.set(b, []); this.by.get(b).push(n); got.add(b); }
    for (const b of got) { this.cache.delete(b); this.read(b); }
  }
  read(b) { if (!this.cache.has(b)) this.cache.set(b, engrave(this.by.get(b) || [])); return this.cache.get(b); }
  // 자리 → 화면 가로
  xOf(slot, p) { return this.x0 + this.pad + (slot + p / BAR) * this.bw; }
  lines(a, b) {
    const { c, g, top } = this;
    c.strokeStyle = '#9a907d'; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < 5; i++) { const y = Math.round(top + i * g) + .5; c.moveTo(a, y); c.lineTo(b, y); }
    c.stroke();
  }
  stick(x) { const { c, g, top } = this; c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, top); c.lineTo(x, top + 4 * g); c.stroke(); }
  glyph(k, x, y, col, s = 1) { const c = this.c; c.save(); c.translate(x, y); c.scale(this.g * s, this.g * s); c.fillStyle = col; c.fill(P[k]); c.restore(); }
  // 한쪽 마디만 갈아 끼운다. no = 적을 마디 번호(0이면 빈 마디)
  show(slot, b, no) {
    const { c, g, h, w } = this, x = this.x0 + slot * this.bw, e = slot ? w - 6 : x + this.bw;
    this.at[slot] = b; this.no[slot].textContent = no || '';
    c.save(); c.beginPath(); c.rect(x + 1, 0, e - x, h); c.clip(); c.clearRect(x + 1, 0, e - x, h);
    this.lines(x, e + 1); this.stick(e);
    if (no) this.bar(b, slot);
    c.restore();
    for (const n of this.by.get(b) || []) if (n.res && n.res !== 'miss') this.mark(n);
  }
  // 친 음은 뒤에 금빛, 놓친 음은 머리만 흐리게. 그 음만 덧그린다
  mark(n) {
    const slot = this.at.indexOf(Math.floor(n.pos / BAR));
    if (slot < 0) return;
    const { c, g, top } = this, x = this.xOf(slot, n.pos % BAR), y = top + PADS[n.pad].y * g;
    if (n.res === 'miss') { this.head(n, x, y, '#cdc3ae'); return; }
    c.globalCompositeOperation = 'destination-over'; c.fillStyle = n.res === 'perfect' ? GOLD : '#ffe08a'; c.beginPath(); c.arc(x, y, g * 1.02, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
  }
  head(q, x, y, col) {
    const { c, g } = this, d = PADS[q.pad], half = g * .59, r = g * .4;
    this.glyph(q.open ? 'cx' : d.head, x - half, y, col);
    if (d.head !== 'x' || q.open) return;
    c.strokeStyle = col; c.lineWidth = g * .16; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x - r, y + r); c.lineTo(x + r, y - r); c.stroke(); c.lineCap = 'butt';
  }
  bar(b, slot) {
    const { c, g, top } = this, m = this.read(b), half = g * .59;
    const y = v => top + v * g, up = top - g * 2.85, down = top + g * 5.5;
    for (const r of m.rests) {
      if (r.len === BAR) { this.glyph('rw', this.xOf(slot, BAR / 2) - half, y(1), PALE); continue; }
      this.glyph(r.len >= 8 ? 'rq' : r.len >= 4 ? 'r8' : r.len >= 2 ? 'r16' : 'r32', this.xOf(slot, r.p) - half, y(2), PALE);
    }
    for (const v of ['up', 'down']) for (const n of m[v]) {
      const x = this.xOf(slot, n.p), sx = v === 'up' ? x + half - .7 : x - half + .7, ys = n.notes.map(q => PADS[q.pad].y);
      for (const q of n.notes) {
        const d = PADS[q.pad];
        if (d.y <= -1) { c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - g * .95, y(-1)); c.lineTo(x + g * .95, y(-1)); c.stroke(); }
        this.head(q, x, y(d.y), q.res === 'miss' ? '#cdc3ae' : this.col[q.pad]);
        if (n.len === 6 || n.len === 3) { c.fillStyle = INK; c.beginPath(); c.arc(x + g * 1.05, y(d.y % 1 ? d.y : d.y - .5), g * .17, 0, 7); c.fill(); }
      }
      c.strokeStyle = INK; c.lineWidth = Math.max(1.1, g * .13); c.beginPath();
      if (v === 'up') { c.moveTo(sx, y(Math.max(...ys)) - g * .12); c.lineTo(sx, up); } else { c.moveTo(sx, y(Math.min(...ys)) + g * .12); c.lineTo(sx, down); }
      c.stroke();
      if (n.flag) this.glyph(v === 'up' ? (n.flag > 1 ? 'f16u' : 'f8u') : (n.flag > 1 ? 'f16d' : 'f8d'), sx - .5, v === 'up' ? up : down, INK, .82);
    }
    c.fillStyle = INK;
    for (const { v, cols } of m.beams) {
      const X = p => this.xOf(slot, p) + (v === 'up' ? half - .7 : -half + .7), dir = v === 'up' ? 1 : -1, y0 = v === 'up' ? up : down, th = g * .48;
      const line = (x1, x2, k) => c.fillRect(x1 - .6, y0 + dir * k * g * .76 - (dir < 0 ? th : 0), x2 - x1 + 1.2, th);
      line(X(cols[0].p), X(cols[cols.length - 1].p), 0);
      for (let k = 1; k < 3; k++) cols.forEach((n, i) => {
        if (tails(n.len) <= k) return;
        const nx = cols[i + 1], pv = cols[i - 1];
        if (nx && tails(nx.len) > k) line(X(n.p), X(nx.p), k);
        else if (!pv || tails(pv.len) <= k) { const s = g * 1.1; if (nx && i === 0) line(X(n.p), X(n.p) + s, k); else line(X(n.p) - s, X(n.p), k); }
      });
    }
  }
}
