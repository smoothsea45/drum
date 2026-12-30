// 소리: 북 표본, 곡 틀기(빠르기), 귀에 들리는 시각
import { Stretch } from './stretch.mjs';
const SND = ['kick', 'snare', 'hat', 'open', 'pedal', 'tom1', 'tom2', 'floor', 'crash', 'ride', 'stick'];
// 표본마다의 크기: 원곡에서 분리한 드럼의 크기를 재서 그보다 조금 크게 맞췄다
const GAIN = { kick: .9, snare: .66, hat: .28, open: .24, pedal: .3, ride: .22, crash: .32, tom1: .42, tom2: .42, floor: .44, stick: .7 };
const PAN = { hat: -.35, open: -.35, pedal: -.35, crash: -.25, tom1: -.12, tom2: .12, floor: .3, ride: .4 };

export class Sound {
  constructor() {
    const C = window.AudioContext || window.webkitAudioContext;
    this.ctx = new C({ latencyHint: 'interactive' });
    try { navigator.audioSession.type = 'playback'; } catch { /* 아이폰 말고는 없다 */ }
    const c = this.ctx, lim = this.lim = c.createDynamicsCompressor();
    // 넘치는 것만 막는다. 세게 누르면 북을 칠 때마다 반주가 꺼진다
    lim.threshold.value = -2; lim.ratio.value = 20; lim.attack.value = .001; lim.release.value = .06; lim.knee.value = 0;
    lim.connect(c.destination);
    this.song = c.createGain(); this.kit = c.createGain();
    this.song.connect(lim); this.kit.connect(lim);
    this.buf = {}; this.live = {}; this.d = null; this.lag = 0;
  }
  async load(base) {
    await Promise.all(SND.map(async n => {
      const r = await fetch(base + n + '.wav');
      if (!r.ok) throw new Error('소리를 못 받았습니다: ' + n);
      this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer());
    }));
  }
  wake() { if (this.ctx.state !== 'running') this.ctx.resume(); }
  hit(name, when = 0, vel = 1) {
    const b = this.buf[name];
    if (!b) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = 1 + (Math.random() - .5) * .024;
    g.gain.value = GAIN[name] * vel * (.93 + Math.random() * .14);
    s.connect(g);
    if (PAN[name] && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = PAN[name]; g.connect(p); p.connect(this.kit); } else g.connect(this.kit);
    // 열린 하이햇은 다음 하이햇이 닫는다
    const t = when || c.currentTime;
    if (name === 'hat' || name === 'pedal' || name === 'open') { const o = this.live.open; if (o) { o.gain.cancelScheduledValues(t); o.gain.setTargetAtTime(0, t, .018); this.live.open = null; } }
    if (name === 'open') this.live.open = g;
    s.start(when);
  }
  // 귀에 들리는 시각(초). perf = 이벤트가 일어난 performance 시각(ms)
  heard(perf = performance.now()) {
    const c = this.ctx.currentTime, d = c - performance.now() / 1000;
    if (this.d === null || Math.abs(d - this.d) > .06) this.d = d; else this.d += (d - this.d) * .04;
    return perf / 1000 + this.d - this.out() - this.lag;
  }
  out() { const o = this.ctx.outputLatency || this.ctx.baseLatency || 0; return o > 0 && o < .5 ? o : 0; }
  // 곡을 from초부터 at에 맞춰 튼다. 돌려주는 함수를 부르면 멎는다
  play(buffer, from, rate, at) {
    const c = this.ctx, g = c.createGain(), pre = Math.min(.03, from / rate);
    g.connect(this.song); g.gain.setValueAtTime(0, at - pre); g.gain.linearRampToValueAtTime(1, at - pre + .008);
    const srcs = new Set();
    let timer = 0;
    if (rate === 1) {
      const s = c.createBufferSource(); s.buffer = buffer; s.connect(g); s.start(at - pre, from - pre); srcs.add(s);
    } else {
      const sr = buffer.sampleRate, chs = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      const st = new Stretch(chs, sr, rate, from - pre * rate), n = Math.round(sr * .4), n0 = Math.round((at - pre) * sr), last = Math.ceil((buffer.duration - from) / rate / .4) + 1;
      let k = 0;
      const fill = () => {
        while (k < last && (n0 + k * n) / sr < c.currentTime + 1.6) {
          const b = c.createBuffer(chs.length, n, sr);
          st.next(n).forEach((d, i) => b.copyToChannel(d, i));
          const s = c.createBufferSource(); s.buffer = b; s.connect(g); s.start((n0 + k * n) / sr); srcs.add(s); s.onended = () => srcs.delete(s); k++;
        }
      };
      fill(); timer = setInterval(fill, 150);
    }
    return () => {
      clearInterval(timer);
      const t = c.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .02);
      setTimeout(() => { for (const s of srcs) try { s.stop(); } catch { /* 아직 안 튼 것 */ } g.disconnect(); }, 140);
    };
  }
}
