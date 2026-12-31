// 전자드럼 잇기(USB-MIDI). 꽂힌 기기를 가리지 않고 모두 듣는다
import { struck } from './midi.mjs';

export class Edrum {
  // hit(번호, 세기, 친 시각 ms): 북을 침, change(): 꽂히거나 빠짐
  constructor(hit, change) { this.hit = hit; this.change = change; this.ports = new Map(); this.why = ''; }
  get on() { return this.ports.size > 0; }
  get name() { return [...this.ports.values()].map(p => p.name).filter(Boolean).join(', '); }
  // 이미 허락받은 화면이면 묻지 않고 잇는다
  async again() { try { if ((await navigator.permissions.query({ name: 'midi' })).state === 'granted') await this.open(); } catch { /* 물어보면 된다 */ } }
  async open() {
    if (this.access) return;
    this.why = '';
    try {
      if (!navigator.requestMIDIAccess) throw new Error('none');
      this.access = await navigator.requestMIDIAccess(); // 쥐고 있어야 신호가 끊기지 않는다
      this.access.onstatechange = () => this.scan();
      this.scan();
    } catch (e) { this.why = e.message === 'none' ? 'none' : /NotAllowed|Security/.test(e.name) ? 'denied' : 'fail'; this.change(); }
  }
  scan() {
    const was = this.on, now = new Map([...this.access.inputs.values()].filter(p => p.state !== 'disconnected' && !/^midi through/i.test(p.name)).map(p => [p.id, p]));
    if (now.size === this.ports.size && [...now.keys()].every(k => this.ports.has(k))) return;
    this.ports = now;
    for (const p of now.values()) p.onmidimessage = e => this.take(e);
    this.change(was);
  }
  take(e) {
    const s = struck(e.data), now = performance.now(), t = e.timeStamp > now - 400 && e.timeStamp <= now ? e.timeStamp : now; // 화면이 바빠 늦게 받아도 친 때로 친다
    if (s) this.hit(s.note, s.vel, t);
  }
}
