// トップの右端に立つ一本の幹（DESIGN.md 4-1）。季節ごとに傷が増え、冬に伐られ、芽吹きで若芽が出る
(() => {
  const C = { hi: '#6E6358', sumi: '#2A2622', nama: '#F1EBDD', katsu: '#6B4A2B', kirikuchi: '#D9CDB2', me: '#A7BF6A', line: 'rgba(110,99,88,0.4)' };
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 季節ごとの傷（y は節の高さに対する割合。urame は裏目掻きの長い傷）
  const KIZU = {
    shoka: { at: [0.16, 0.52, 0.8], drop: C.nama },
    seika: { at: [0.1, 0.27, 0.44, 0.61, 0.78, 0.94], drop: C.nama, big: true },
    aki: { at: [0.12, 0.3, 0.48], drop: C.katsu, urame: [0.68, 0.84] },
  };

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // 樹皮：縦の細い筋を、決まった並びで描く（毎回同じ形になるよう、乱数の元を固定）
  function bark(svg, w, y0, y1, seed, opacity) {
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const g = el('g', { opacity }, svg);
    el('rect', { x: 0, y: y0, width: w, height: y1 - y0, fill: C.hi }, g);
    el('rect', { x: 0, y: y0, width: Math.max(3, w * 0.12), height: y1 - y0, fill: C.sumi, opacity: 0.25 }, g); // 左の陰
    const n = Math.max(3, Math.round(w / 9));
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5 + (rnd() - 0.5) * 0.6) * (w / n);
      let y = y0, d = `M${x.toFixed(1)} ${y0}`;
      while (y < y1) { y = Math.min(y1, y + 40 + rnd() * 60); d += ` L${(x + (rnd() - 0.5) * 3).toFixed(1)} ${y.toFixed(1)}`; }
      el('path', { d, stroke: C.sumi, 'stroke-opacity': 0.3, 'stroke-width': 1, fill: 'none' }, g);
    }
    return g;
  }

  // 傷：左を少し長く、右端はそろえて、わずかに斜め（体験の傷と同じ向き）
  function kizu(svg, w, y, drop, opt = {}) {
    const x0 = opt.long ? w * 0.04 : w * 0.18, x1 = opt.long ? w * 0.96 : w * 0.84;
    el('path', { d: `M${x0} ${y + 2} L${x1} ${y}`, stroke: C.sumi, 'stroke-width': 2.5, 'stroke-linecap': 'round' }, svg);
    if (!drop) return null;
    const r = Math.max(3.5, w * (opt.big ? 0.11 : 0.09));
    const cx = (x0 + x1) / 2;
    return el('ellipse', { cx, cy: y + 2 + r * 1.1, rx: r * 0.8, ry: r * 1.1, fill: drop }, svg);
  }

  function draw(box) {
    const key = box.dataset.kisetsu;
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    box.querySelector('svg')?.remove();
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true', focusable: 'false' });
    box.prepend(svg);
    const seed = { shoka: 11, seika: 23, aki: 37, fuyu: 41, mebuki: 53 }[key];

    if (key === 'fuyu') {
      // 伐った幹は薄く残す（もう立っていない木）。下の端に切り口
      bark(svg, w, 0, h - 8, seed, 0.25);
      el('rect', { x: 0, y: h - 8, width: w, height: 8, fill: C.kirikuchi }, svg);
      return;
    }
    if (key === 'mebuki') {
      // 右に切り株、左に根元から出た若芽。その下に地面と根
      const ground = 96, sx = w * 0.36;
      bark(svg, w - sx, 8, ground, seed, 1).setAttribute('transform', `translate(${sx} 0)`);
      el('rect', { x: sx, y: 0, width: w - sx, height: 8, fill: C.kirikuchi }, svg);
      el('line', { x1: 0, y1: ground, x2: w, y2: ground, stroke: C.hi, 'stroke-width': 1 }, svg);
      for (let i = 0; i < 4; i++) {
        const x = sx + (w - sx) * (0.15 + i * 0.25);
        el('path', { d: `M${x.toFixed(1)} ${ground} q ${(i - 1.5) * 5} 40 ${(i - 1.5) * 9} ${70 + i * 18}`, stroke: C.hi, 'stroke-width': 1.5, fill: 'none', opacity: 0.6 }, svg);
      }
      const bx = sx * 0.5, top = 24;
      el('path', { d: `M${bx} ${ground} Q ${bx - 3} ${(ground + top) / 2} ${bx + 1} ${top}`, stroke: C.me, 'stroke-width': 2, fill: 'none' }, svg);
      for (let i = 0; i < 5; i++) {
        const y = ground - (ground - top) * (0.3 + i * 0.16), sd = i % 2 ? 1 : -1, len = sx * 0.42;
        const cx = bx + sd * len * 0.5;
        el('ellipse', { cx, cy: y, rx: len * 0.55, ry: 3, fill: C.me, transform: `rotate(${sd * -30} ${cx} ${y})` }, svg);
      }
      return;
    }
    bark(svg, w, 0, h, seed, 1);
    const k = KIZU[key];
    // 秋は、夏までの傷が褐色に固まっている
    k.at.forEach((f, i) => {
      const d = kizu(svg, w, h * f, k.drop, { big: k.big });
      if (key === 'shoka' && i === 0 && d) {
        d.classList.add('shizuku');
        const link = box.querySelector('.kizu-link');
        if (link) link.style.top = `${h * f - 20}px`;
      }
    });
    (k.urame || []).forEach((f) => kizu(svg, w, h * f, C.katsu, { long: true }));
  }

  const boxes = [...document.querySelectorAll('.miki')];
  const all = () => boxes.forEach(draw);
  all();
  new ResizeObserver(all).observe(document.body);
  document.fonts && document.fonts.ready.then(all);

  // 最初の傷の雫だけ、にじむ動き（DESIGN.md 5章の1）
  if (!reduce) {
    const st = document.createElement('style');
    st.textContent = `.shizuku{transform-box:fill-box;transform-origin:50% 0;animation:nijimu 8s ease-in-out infinite}
@keyframes nijimu{0%{transform:scale(.3);fill:${C.nama}}55%{transform:scale(1);fill:${C.nama}}100%{transform:scale(1);fill:${C.katsu}}}`;
    document.head.appendChild(st);
  }

  // 季節の節が画面の中ほどに来たら、地の色をその季節に移す（DESIGN.md 4-1 の7）
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) document.body.dataset.season = e.target.dataset.season;
  }, { rootMargin: '-50% 0px -50% 0px' });
  document.querySelectorAll('.kisetsu[data-season]').forEach((s) => io.observe(s));
})();
