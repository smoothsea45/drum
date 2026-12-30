// 곡 파일 = 악보를 품은 mp3 (순수). 악보는 ID3 꼬리표의 TXXX 'drumchart'에 JSON으로 넣는다.
// 그래서 어디서나 보통 mp3로 열리고, 저장소에는 곡을 올리지 않아도 된다.
const KEY = 'drumchart';
const safe = n => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const unsafe = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
const isTag = b => b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33;

export function pack(mp3, chart) {
  const enc = new TextEncoder(), body = [];
  const frame = (id, data) => body.push(...enc.encode(id), ...safe(data.length), 0, 0, ...data);
  frame('TIT2', [3, ...enc.encode(chart.title)]);
  frame('TXXX', [3, ...enc.encode(KEY), 0, ...enc.encode(JSON.stringify(chart))]);
  const old = isTag(mp3) ? 10 + unsafe(mp3, 6) : 0, sound = mp3.subarray(old);
  const out = new Uint8Array(10 + body.length + sound.length);
  out.set([0x49, 0x44, 0x33, 4, 0, 0, ...safe(body.length)]); out.set(body, 10); out.set(sound, 10 + body.length);
  return out;
}
// 악보가 없으면 null
export function unpack(b) {
  if (!isTag(b)) return null;
  const end = 10 + unsafe(b, 6), dec = new TextDecoder();
  for (let i = 10; i + 10 < end;) {
    const id = dec.decode(b.subarray(i, i + 4)), n = unsafe(b, i + 4);
    if (!/^[A-Z0-9]{4}$/.test(id) || n <= 0) break;
    if (id === 'TXXX') {
      const s = dec.decode(b.subarray(i + 11, i + 10 + n)), z = s.indexOf('\0');
      if (s.slice(0, z) === KEY) return check(JSON.parse(s.slice(z + 1)));
    }
    i += 10 + n;
  }
  return null;
}
function check(c) {
  if (!c || !(c.bpm > 30 && c.bpm < 400) || !Number.isFinite(c.t0) || !Array.isArray(c.notes) || !c.notes.length || !Array.isArray(c.sections)) throw new Error('악보를 읽을 수 없습니다');
  return c;
}
// mp3는 브라우저마다 앞쪽 빈틈이 다르게 풀린다. 첫 소리의 자리를 견주어 그 차이를 돌려준다
export function shiftOf(chs, sr, mark, level = .02) {
  const n = Math.min(chs[0].length, sr * 5 | 0);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const c of chs) v += c[i];
    if (Math.abs(v / chs.length) > level) { const d = i / sr - mark; return Math.abs(d) < .2 ? d : 0; }
  }
  return 0;
}
