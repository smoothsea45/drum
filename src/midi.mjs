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
