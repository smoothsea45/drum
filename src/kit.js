// 드럼 세트: 자리와 모양, 어느 북을 쳤나
import { PADS } from './chart.mjs';
// 연주자 자리에서 내려다본 5기통. 바탕 800×268, 뒤에 적은 것이 위에 놓인다
export const BASE = { w: 800, h: 268 };
const AT = { kick: [406, 234, 104], tom1: [340, 70, 55], tom2: [462, 70, 58], snare: [252, 182, 75], floor: [574, 182, 80], crash: [210, 66, 60], hat: [100, 128, 72], ride: [706, 106, 84] };
const PEDAL = [42, 216, 112, 44];

export class Kit {
  constructor(el) {
    this.el = el; this.dom = {}; this.at = {};
    for (const k in AT) {
      const d = document.createElement('div'), cym = PADS[k].head === 'x';
      d.className = `p ${cym ? 'cym' : 'drum'} ${k}`; d.style.setProperty('--c', `var(--${k})`);
      if (!cym) for (let i = 0; i < 8; i++) { const l = document.createElement('i'); l.className = 'lug'; l.dataset.a = i * 45 + 22.5; d.append(l); }
      const s = document.createElement('span'); s.textContent = PADS[k].name; d.append(s);
      el.append(d); this.dom[k] = d;
    }
    const p = document.createElement('div'); p.className = 'ped'; p.textContent = '하이햇 페달'; el.append(p); this.dom.pedal = p;
  }
  // 놓을 자리(무대 좌표)
  layout(x, y, w, h) {
    const s = Math.min(w / BASE.w, h / BASE.h), ox = x + (w - BASE.w * s) / 2, oy = y + h - BASE.h * s;
    this.s = s;
    Object.assign(this.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    for (const k in AT) {
      const [a, b, r] = AT[k], c = this.at[k] = { x: ox + a * s, y: oy + b * s, r: r * s }, st = this.dom[k].style;
      st.setProperty('--x', c.x - x + 'px'); st.setProperty('--y', c.y - y + 'px'); st.setProperty('--r1', c.r + 'px'); st.fontSize = Math.max(11, 13 * s) + 'px';
      for (const l of this.dom[k].querySelectorAll('.lug')) l.style.transform = `rotate(${l.dataset.a}deg) translateY(${-(c.r - 6)}px)`;
    }
    const [a, b, pw, ph] = PEDAL, c = this.ped = { x: ox + a * s, y: oy + b * s, w: pw * s, h: ph * s }, st = this.dom.pedal.style;
    st.setProperty('--x', c.x - x + 'px'); st.setProperty('--y', c.y - y + 'px'); st.setProperty('--w', c.w + 'px'); st.setProperty('--h', c.h + 'px');
  }
  // 손가락이 닿은 북. 겹친 데는 가운데에 더 가까운 쪽
  find(x, y) {
    const p = this.ped;
    if (x > p.x - 4 && x < p.x + p.w + 4 && y > p.y - 2 && y < p.y + p.h + 20) return 'pedal';
    let best = null, d = 1.14;
    for (const k in this.at) { const c = this.at[k], q = Math.hypot(x - c.x, y - c.y) / c.r; if (q < d) { d = q; best = k; } }
    return best;
  }
  bump(k, soft) {
    const d = this.dom[k];
    if (!d.animate) return;
    const cym = d.classList.contains('cym'), b = soft ? 1.04 : 1.16;
    d.animate(cym ? [{ transform: `rotate(${soft ? 1 : 3}deg) scale(${soft ? .995 : .975})`, filter: `brightness(${b})` }, { transform: `rotate(${soft ? -.5 : -1.6}deg)`, filter: 'brightness(1.03)', offset: .4 }, { transform: 'none', filter: 'none' }]
      : [{ transform: `scale(${soft ? .985 : .945})`, filter: `brightness(${b})` }, { transform: 'none', filter: 'none' }], { duration: cym ? 320 : 150, easing: 'ease-out' });
  }
}
