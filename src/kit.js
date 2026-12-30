// 드럼 세트: 자리와 모양, 어느 북을 쳤나
import { PADS } from './chart.mjs';
// 연주자 자리에서 내려다본 5기통. 자리는 바탕 860×320에 [가운데 x, y, 반지름], 뒤에 적은 것이 위에 놓인다.
// 많이 치는 킥·스네어·하이햇·라이드를 크게 두었다
export const BASE = { w: 860, h: 320 };
const AT = { kick: [452, 276, 128], tom1: [362, 69, 70], tom2: [510, 69, 71], snare: [292, 214, 104], floor: [616, 220, 96], crash: [207, 72, 75], hat: [103, 184, 104], ride: [748, 122, 111] };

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
  }
  // 놓을 자리(무대 좌표). 폭과 높이를 남김없이 쓰고, 북은 늘 동그랗다
  layout(x, y, w, h) {
    const sx = w / BASE.w, sy = h / BASE.h, lo = Math.min(sx, sy), s = lo * (1 + .25 * (Math.max(sx, sy) / lo - 1));
    this.s = s; this.top = y;
    for (const k in AT) {
      const [a, b, r] = AT[k], c = this.at[k] = { x: x + a * sx, y: y + b * sy, r: r * s }, st = this.dom[k].style;
      st.setProperty('--x', c.x + 'px'); st.setProperty('--y', c.y + 'px'); st.setProperty('--r1', c.r + 'px'); st.fontSize = Math.max(11, 13 * s) + 'px';
      for (const l of this.dom[k].querySelectorAll('.lug')) l.style.transform = `rotate(${l.dataset.a}deg) translateY(${-(c.r - 6)}px)`;
    }
    // 위에 겹친 북들: 안내 그림이 그 위로 번지지 않게 도려낸다
    const ks = Object.keys(AT);
    ks.forEach((k, i) => {
      const c = this.at[k];
      c.over = ks.slice(i + 1).map(q => this.at[q]).filter(q => Math.hypot(q.x - c.x, q.y - c.y) < q.r + c.r)
        .map(q => { const p = new Path2D(); p.rect(-50, -50, 4000, 4000); p.arc(q.x, q.y, q.r, 0, 7); return p; });
    });
  }
  // 손가락이 닿은 북. 빈 데를 짚어도 가장 가까운 북이 울린다(악보 위는 바로 밑의 북만)
  find(x, y) {
    let best = null, d = y < this.top ? 1.3 : Infinity;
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
