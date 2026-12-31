// 전자드럼 잇기. 선(USB-MIDI)이면 꽂힌 기기를 모두 듣고, 블루투스면 고른 하나를 듣는다
import { AIR, AirClock, fromAir, struck } from './midi.mjs';
const wait = ms => new Promise(r => setTimeout(r, ms));

export class Edrum {
  // hit(번호, 세기, 친 시각 ms): 북을 침, change(앞서 이어져 있었나): 이어지거나 끊김
  constructor(hit, change) { this.hit = hit; this.change = change; this.ports = new Map(); this.why = this.step = ''; this.dev = this.ear = null; }
  get on() { return this.ports.size > 0 || !!this.ear; }
  get name() { return [...[...this.ports.values()].map(p => p.name), this.ear && this.dev.name].filter(Boolean).join(', '); }

  /* 선 */
  // 이미 허락받은 화면이면 묻지 않고 잇는다
  async again() { try { if ((await navigator.permissions.query({ name: 'midi' })).state === 'granted') await this.open(); } catch { /* 물어보면 된다 */ } }
  async open() {
    this.why = '';
    if (this.access) return;
    this.step = 'ask';
    try {
      if (!navigator.requestMIDIAccess) throw new Error('none');
      this.access = await navigator.requestMIDIAccess(); // 쥐고 있어야 신호가 끊기지 않는다
      this.access.onstatechange = () => this.scan();
      this.scan();
    } catch (e) { this.why = e.message === 'none' ? 'none' : /NotAllowed|Security/.test(e.name) ? 'denied' : 'fail'; }
    this.step = '';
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

  /* 블루투스 */
  // 고르는 창은 브라우저가 띄운다. all = 악기라고 알리지 않는 기기까지 모두 보인다
  async air(all) {
    this.why = ''; this.step = 'pick';
    let dev = null;
    try {
      if (!navigator.bluetooth) throw new Error('none');
      dev = await navigator.bluetooth.requestDevice(all ? { acceptAllDevices: true, optionalServices: [AIR.service] } : { filters: [{ services: [AIR.service] }] });
      if (dev !== this.dev) { this.drop(); this.dev = dev; dev.addEventListener('gattserverdisconnected', () => this.lost(dev)); }
      this.step = 'join'; this.change(this.on);
      await Promise.race([this.join(dev), wait(20000).then(() => { throw new Error('slow'); })]);
    } catch (e) {
      this.why = e.message === 'none' ? 'none' : !dev ? 'unpicked' : e.name === 'NotFoundError' ? 'other' : 'far';
      if (dev) this.drop();
    }
    this.step = '';
  }
  async join(dev) {
    const io = await (await (await dev.gatt.connect()).getPrimaryService(AIR.service)).getCharacteristic(AIR.io), clock = new AirClock();
    if (this.dev !== dev) return;
    await io.readValue().catch(() => { /* 먼저 한 번 읽는 것이 블루투스 MIDI의 인사다. 안 받아도 된다 */ });
    await io.startNotifications();
    if (this.dev !== dev) return;
    const was = this.on, hear = e => {
      const now = performance.now(), v = e.target.value;
      for (const m of fromAir(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))) { const t = clock.at(m.ms, now), s = struck(m.data); if (s) this.hit(s.note, s.vel, t); }
    };
    this.ear?.(); io.addEventListener('characteristicvaluechanged', hear); this.ear = () => io.removeEventListener('characteristicvaluechanged', hear);
    this.change(was);
  }
  drop() { const d = this.dev; this.ear?.(); this.ear = this.dev = null; d?.gatt.disconnect(); }
  // 껐다 켜거나 멀어졌다 돌아오면 다시 묻지 않고 잇는다. 3분까지만 기다린다
  async lost(dev) {
    if (dev !== this.dev || !this.ear) return;
    this.ear(); this.ear = null; this.step = 'back'; this.change(true);
    for (const end = performance.now() + 180000; this.dev === dev && !this.ear && performance.now() < end;) await this.join(dev).catch(() => wait(1500));
    if (this.step === 'back') { this.step = ''; this.change(this.on); }
  }
}
