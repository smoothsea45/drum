// 전자드럼이 보내는 신호 읽기 (순수)
// 북마다의 번호: 전자드럼이 두루 따르는 표준 타악기 번호. 어긋나는 기기는 사용자가 맞춘 own이 이긴다
const NOTES = { kick: [35, 36], snare: [37, 38, 40], hat: [22, 26, 42, 46], crash: [49, 52, 55, 57], ride: [51, 53, 59], tom1: [48, 50], tom2: [45, 47], floor: [41, 43, 58] };
const STD = Object.fromEntries(Object.entries(NOTES).flatMap(([pad, ns]) => ns.map(n => [n, pad])));
export const PEDAL = 44; // 하이햇을 발로 닫는 소리: 손으로 치는 음이 아니라 판정에 넣지 않는다
export const padOf = (note, own = {}) => own[note] || STD[note] || null;
// 사용자가 짚어 준 북을 적는다. 표준과 같으면 적을 것이 없다
export function assign(own, note, pad) { const o = { ...own }; if (STD[note] === pad) delete o[note]; else o[note] = pad; return o; }

// 북을 친 신호만 고른다. 떼는 신호·페달 깊이·기기 시계는 버린다. vel = 세기 0~1
export const struck = d => (d[0] & 0xf0) === 0x90 && d[2] > 0 ? { note: d[1], vel: d[2] / 127 } : null;
// 한 번 쳤는데 연거푸 울린 것을 거른다: 같은 북에서 이만큼(ms) 안에 다시 온 것. 32분음표도 이보다 두 배 뜸하다
export const TWICE = 25;
export class Once {
  constructor() { this.at = {}; }
  pass(pad, t) { if (t - this.at[pad] < TWICE) return false; this.at[pad] = t; return true; }
}

/* ---------- 블루투스 MIDI ---------- */
export const AIR = { service: '03b80e5a-ede8-4b33-a751-6ce34ec4c700', io: '7772e5db-3868-4112-a1a9-f2669d106bf3' };
// 한 묶음을 풀어 [{ms: 기기가 적은 시각(13비트), data: 신호}]로. 묶음 = 시각의 높은 자리 + (낮은 자리 + 신호)…, 같은 종류가 이어지면 앞의 것을 생략한다
export function fromAir(p) {
  const out = [];
  let hi = p[0] & 63, lo = 0, st = 0, i = 1;
  while (i < p.length) {
    if (p[i] & 128) {
      const l = p[i++] & 127;
      if (l < lo) hi = hi + 1 & 63;
      lo = l;
      if (p[i] & 128) { if (p[i] < 0xf8) st = p[i]; i++; } // 0xf8부터는 사이에 끼는 시계라 종류를 바꾸지 않는다
      continue;
    }
    const n = st >> 5 === 6 ? 1 : 2; // 음색·눌림은 한 바이트만 딸린다
    if (st < 0x80 || st >= 0xf0 || i + n > p.length) { i++; continue; } // 기기 설정 따위
    out.push({ ms: hi << 7 | lo, data: [st, ...p.slice(i, i + n)] }); i += n;
  }
  return out;
}
// 블루투스는 신호를 모아 보내 들쭉날쭉 늦는다(안드로이드는 50ms까지도). 기기가 적은 시각의 간격을 믿고, 요즘 가장 덜 늦은 신호에 견주어 친 때를 되짚는다.
// 시각을 제대로 적지 않는 기기면(간격이 받은 간격과 다르면) 받은 때를 그대로 쓴다
export class AirClock {
  constructor() { this.now = this.ms = null; this.sure = 0; this.lag = 0; this.lags = []; }
  at(ms, now) {
    if (this.now !== null) {
      const gap = now - this.now, d = gap - (ms - this.ms), e = d - 8192 * Math.round(d / 8192); // 앞 신호보다 얼마나 더 늦게 왔나
      if (Math.abs(e) >= 80 && this.sure < 4) { this.sure = 0; this.lags = []; } else if (Math.abs(e) < 80 && gap > 150) this.sure++;
      this.lag += e;
    }
    this.now = now; this.ms = ms;
    this.lags.push(this.lag); if (this.lags.length > 16) this.lags.shift();
    const late = this.lag - Math.min(...this.lags);
    if (late > 400) { this.sure = 0; this.lags = [this.lag]; return now; }
    return this.sure < 4 ? now : now - late;
  }
}
