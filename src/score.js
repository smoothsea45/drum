// 악보 그리기: 두 마디를 나란히. 앞마디를 다 치면 그 자리에 다음다음 마디가 온다
import { BAR, PADS, engrave, tails } from './chart.mjs';
import { GLYPH } from './glyphs.mjs';
const P = {};
for (const k in GLYPH) P[k] = new Path2D(GLYPH[k].d);
const INK = '#4b443a', PALE = '#b9ae98', GOLD = '#ffcf3f';

export class Score {
  constructor(canvas, colors) { this.cv = canvas; this.c = canvas.getContext('2d'); this.col = colors; this.cache = new Map(); }
  layout(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.cv.width = w * dpr; this.cv.height = h * dpr; this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.g = h / 12.4; this.top = this.g * 4.5; this.x0 = this.g * 4.6; this.bw = (w - this.x0 - 6) / 2;
  }
  set(notes) { this.cache.clear(); this.by = new Map(); for (const n of notes) { const b = Math.floor(n.pos / BAR); if (!this.by.has(b)) this.by.set(b, []); this.by.get(b).push(n); } }
  read(b) { if (!this.cache.has(b)) this.cache.set(b, engrave(this.by.get(b) || [])); return this.cache.get(b); }
  // 자리 → 화면 가로
  xOf(slot, p) { return this.x0 + slot * this.bw + this.g * 1.5 + p / BAR * (this.bw - this.g * 1.9); }
  glyph(k, x, y, col, s = 1) { const c = this.c; c.save(); c.translate(x, y); c.scale(this.g * s, this.g * s); c.fillStyle = col; c.fill(P[k]); c.restore(); }
  // bars = [왼쪽 마디, 오른쪽 마디], on = 지금 치는 쪽
  draw(bars, on, total) {
    const { c, g, top, w, h, dpr } = this;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    c.fillStyle = '#fff6d6'; c.fillRect(this.x0 + on * this.bw, 0, this.bw, h);
    c.strokeStyle = '#9a907d'; c.lineWidth = 1; c.beginPath();
    for (let i = 0; i < 5; i++) { const y = Math.round(top + i * g) + .5; c.moveTo(4, y); c.lineTo(w - 6, y); }
    c.stroke();
    c.strokeStyle = INK; c.lineWidth = 1.4; c.beginPath();
    for (const x of [4, this.x0 + this.bw, w - 6]) { c.moveTo(x, top); c.lineTo(x, top + 4 * g); }
    c.stroke();
    this.glyph('clef', 10, top + 2 * g, INK);
    this.glyph('four', 10 + g * 1.9, top + g, INK); this.glyph('four', 10 + g * 1.9, top + 3 * g, INK);
    bars.forEach((b, s) => { if (b >= 0 && b < total) this.bar(b, s); });
  }
  bar(b, slot) {
    const { c, g, top } = this, m = this.read(b), half = g * .59;
    const y = v => top + v * g, up = top - g * 3.5, down = top + g * 6.7;
    c.fillStyle = '#a2977f'; c.font = `700 ${Math.round(g * 1.05)}px sans-serif`; c.fillText(b + 1, this.x0 + slot * this.bw + 3, top - g * 3);
    for (const r of m.rests) {
      if (r.len === BAR) { this.glyph('rw', this.xOf(slot, BAR / 2) - half, y(1), PALE); continue; }
      this.glyph(r.len >= 8 ? 'rq' : r.len >= 4 ? 'r8' : r.len >= 2 ? 'r16' : 'r32', this.xOf(slot, r.p) - half, y(2), PALE);
    }
    for (const v of ['up', 'down']) for (const n of m[v]) {
      const x = this.xOf(slot, n.p), sx = v === 'up' ? x + half - .7 : x - half + .7, ys = n.notes.map(q => PADS[q.pad].y);
      for (const q of n.notes) {
        const d = PADS[q.pad], hx = d.head === 'x';
        const col = q.res === 'miss' ? '#cdc3ae' : this.col[q.pad];
        if (q.res && q.res !== 'miss') { c.fillStyle = q.res === 'perfect' ? GOLD : '#ffe9a6'; c.beginPath(); c.arc(x, y(d.y), g * 1.02, 0, 7); c.fill(); }
        if (d.y <= -1) { c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - g * .95, y(-1)); c.lineTo(x + g * .95, y(-1)); c.stroke(); }
        this.glyph(q.open ? 'cx' : d.head, x - half, y(d.y), col);
        if (hx && !q.open) { c.strokeStyle = col; c.lineWidth = g * .16; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - g * .42, y(d.y) - g * .38); c.lineTo(x + g * .42, y(d.y) + g * .38); c.moveTo(x - g * .42, y(d.y) + g * .38); c.lineTo(x + g * .42, y(d.y) - g * .38); c.stroke(); c.lineCap = 'butt'; }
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
