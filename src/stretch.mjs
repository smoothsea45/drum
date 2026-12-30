// 음높이를 그대로 두고 느리게 (WSOLA, 순수). 조각을 겹쳐 잇되 물결이 가장 잘 맞는 자리를 찾는다
export class Stretch {
  // hop = 조각의 반 길이, seek = 앞뒤로 찾아보는 폭(초)
  constructor(chs, sr, rate, from, hop = .03, seek = .012) {
    this.x = chs; this.rate = rate; this.n = chs[0].length;
    this.H = Math.round(sr * hop); this.seek = Math.round(sr * seek);
    this.win = Float32Array.from({ length: this.H * 2 }, (_, i) => .5 - .5 * Math.cos(Math.PI * i / this.H));
    // 조각 안은 원래 빠르기로 흐르니, 조각의 가운데가 제때 오도록 앞을 당겨 둔다(안 그러면 느릴수록 곡이 악보를 앞선다).
    // 물결을 맞추다 보면 늘 조금 앞선 자리를 고르게 되어 그만큼도 뺀다
    this.back = this.H * (1 - rate) + this.seek * .27;
    const s = Math.round(from * sr);
    this.pos = s; this.prev = s - this.H; this.first = true;
    this.tail = chs.map(c => Float32Array.from({ length: this.H }, (_, i) => (c[s + i] || 0) * this.win[this.H + i]));
    this.left = chs.map(() => new Float32Array(0));
  }
  find(want, near) {
    const { H, seek, n } = this, a = this.x[0], b = this.x[1] || a;
    if (want < 0 || want + H >= n || near - seek < 0 || near + seek + H >= n) return near;
    let best = near, top = -Infinity;
    const at = (k, step) => {
      let s = 0, e = 1e-9;
      for (let i = 0; i < H; i += step) { const u = a[want + i] + b[want + i], v = a[k + i] + b[k + i]; s += u * v; e += v * v; }
      return s / Math.sqrt(e);
    };
    for (let d = -seek; d <= seek; d += 4) { const c = at(near + d, 4); if (c > top) { top = c; best = near + d; } }
    const mid = best; top = -Infinity;
    for (let k = mid - 3; k <= mid + 3; k++) { const c = at(k, 2); if (c > top) { top = c; best = k; } }
    return best;
  }
  step() {
    const { H, win, x } = this, k = this.first ? this.prev + H : this.find(this.prev + H, Math.round(this.pos - this.back));
    this.first = false;
    const out = x.map((c, j) => {
      const o = new Float32Array(H), t = this.tail[j];
      for (let i = 0; i < H; i++) { o[i] = t[i] + (c[k + i] || 0) * win[i]; t[i] = (c[k + H + i] || 0) * win[H + i]; }
      return o;
    });
    this.prev = k; this.pos += H * this.rate;
    return out;
  }
  // 다음 n칸
  next(n) {
    const out = this.x.map(() => new Float32Array(n));
    let at = 0;
    while (at < n) {
      if (!this.left[0].length) this.left = this.step();
      const m = Math.min(n - at, this.left[0].length);
      out.forEach((o, j) => { o.set(this.left[j].subarray(0, m), at); this.left[j] = this.left[j].subarray(m); });
      at += m;
    }
    return out;
  }
}
