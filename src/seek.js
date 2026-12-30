// 곡 전체를 훑는 막대(그림만): 마디마다 어려운 정도를 세우고, 고른 자리와 되풀이할 데를 보인다
const INK = '#3a342b', HARD = '#c43d3f', PAD = 10, TOP = 20, FOOT = 41, RAIL = 47, NAMES = 55;

export class SeekBar {
  constructor(cv) { this.cv = cv; this.c = cv.getContext('2d'); this.load = [1]; this.parts = []; this.font = getComputedStyle(cv).fontFamily; }
  layout(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; this.cv.width = w * dpr; this.cv.height = h * dpr; }
  set(load, parts) {
    this.load = load; this.parts = parts; this.max = Math.max(1, ...load);
    this.hard = [...load].sort((a, b) => a - b)[load.length >> 1] * 1.4; // 여느 마디보다 이만큼 바쁘면 어려운 데
  }
  x(b) { return PAD + b * (this.w - PAD * 2) / this.load.length; }
  // 짚은 자리의 마디. 구간 이름을 짚으면 그 구간의 첫 마디
  at(x, y) {
    const n = this.load.length, b = Math.max(0, Math.min(n - 1, Math.floor((x - PAD) / (this.w - PAD * 2) * n)));
    return y >= NAMES - 2 ? this.parts.find(s => b >= s.bar && b < s.to)?.bar ?? b : b;
  }
  onName(y) { return y >= NAMES - 2; }
  text(s, x, y, col, weight = 600, px = 11) { const c = this.c; c.font = `${weight} ${px}px ${this.font}`; c.fillStyle = col; c.fillText(s, x, y); return c.measureText(s).width; }
  draw(bar, span) {
    const { c, w, h, load, dpr } = this, n = load.length, u = this.x(1) - this.x(0), end = this.x(Math.min(n, bar + span)), x = this.x(bar);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.lineCap = 'round';
    if (span) { c.fillStyle = '#ffdf85'; c.fillRect(x, TOP - 2, Math.max(3, end - x), RAIL - TOP + 2); }
    load.forEach((v, b) => {
      const y = 3 + (FOOT - TOP - 3) * v / this.max, on = span ? b >= bar && b < bar + span : b >= bar;
      c.fillStyle = v >= this.hard ? HARD : on ? '#85795f' : '#c9bea5';
      c.fillRect(this.x(b), FOOT - y, Math.max(1, u - (u > 3 ? 1 : .4)), y);
    });
    const rail = (a, b, col) => { c.strokeStyle = col; c.lineWidth = 4; c.beginPath(); c.moveTo(a, RAIL); c.lineTo(b, RAIL); c.stroke(); };
    rail(PAD, w - PAD, '#d8ccb0');
    if (span) rail(x, Math.max(x + 1, end), '#e0a92c');
    for (const s of this.parts) {
      const here = bar >= s.bar && bar < s.to;
      c.fillStyle = '#b5aa90'; c.fillRect(this.x(s.bar), RAIL - 2, 1, 4);
      this.text(s.name, this.x(s.bar), h - 5, here ? INK : '#8b8069', here ? 800 : 600);
    }
    // 고른 자리: 마디 번호와 손잡이
    const text = span ? `${bar + 1}–${Math.min(n, bar + span)}마디` : `${bar + 1}마디`;
    c.font = `800 12px ${this.font}`;
    const tw = c.measureText(text).width + 14, tx = Math.max(0, Math.min(w - tw, x - tw / 2));
    if (load.some(v => v >= this.hard) && tx + tw < w - 112) { c.textAlign = 'right'; this.text('붉은 곳이 어려운 곳', w - PAD, 13, HARD); c.textAlign = 'left'; }
    c.fillStyle = INK; c.fillRect(x - 1, 10, 2, RAIL - 10);
    c.beginPath(); if (c.roundRect) c.roundRect(tx, 0, tw, 17, 5); else c.rect(tx, 0, tw, 17); c.fill();
    this.text(text, tx + 7, 12.8, '#fff', 800, 12);
    c.beginPath(); c.arc(x, RAIL, 8, 0, 7); c.fillStyle = INK; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke();
  }
}
