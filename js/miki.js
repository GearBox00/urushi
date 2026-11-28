// トップの一本の幹（DESIGN.md 8-4 の2・3）。最初の画面は漆黒に金の線、季節の節は生成りに墨の細い線で描く
// 季節が進むと傷が増え、冬に伐られ、芽吹きで切り株の根元から若芽が出る
(() => {
  const C = { kin: '#C9A84C', sumi: '#2A2622', hi: '#6B6257', nama: '#F1EBDD', katsu: '#6B4A2B', me: '#8FA65A' };
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 季節ごとの傷（y は節の高さに対する割合）。long は裏目掻きの長い傷
  const KIZU = {
    hajime: { at: [0.3], drop: C.nama },
    shoka: { at: [0.22, 0.6], drop: C.katsu },
    seika: { at: [0.12, 0.3, 0.48, 0.66, 0.84], drop: C.katsu },
    aki: { at: [0.14, 0.34], drop: C.katsu, long: [0.58, 0.8] },
  };

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // 幹の輪郭：左右2本の細い線と、樹皮の短い筋（決まった並びで描くため、乱数の元を固定）
  function rinkaku(svg, w, y0, y1, color, seed, opacity = 1) {
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const g = el('g', { opacity, stroke: color, fill: 'none', 'stroke-linecap': 'round' }, svg);
    const l = w * 0.18, r = w * 0.82;
    el('line', { x1: l, y1: y0, x2: l, y2: y1, 'stroke-width': 1.2 }, g);
    el('line', { x1: r, y1: y0, x2: r, y2: y1, 'stroke-width': 1.2 }, g);
    for (let y = y0 + 10; y < y1 - 10; y += 26 + rnd() * 30) {
      const x = l + 6 + rnd() * (r - l - 12), len = 8 + rnd() * 14;
      el('line', { x1: x, y1: y, x2: x + (rnd() - 0.5) * 2, y2: Math.min(y1, y + len), 'stroke-width': 0.8, opacity: 0.5 }, g);
    }
    return g;
  }

  // 傷：左を少し長く、右端はそろえて、わずかに斜め（体験の傷と同じ向き）。その下に雫
  function kizu(svg, w, y, line, drop, long) {
    const x0 = long ? w * 0.18 : w * 0.3, x1 = long ? w * 0.82 : w * 0.72;
    el('path', { d: `M${x0} ${y + 2} L${x1} ${y}`, stroke: line, 'stroke-width': 2, 'stroke-linecap': 'round' }, svg);
    if (!drop) return null;
    const r = Math.max(3, w * 0.06), cx = (x0 + x1) / 2;
    return el('ellipse', { cx, cy: y + 3 + r * 1.1, rx: r * 0.75, ry: r * 1.1, fill: drop }, svg);
  }

  function draw(box) {
    const key = box.dataset.kisetsu;
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    box.querySelector('svg')?.remove();
    const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true', focusable: 'false' });
    box.prepend(svg);
    const seed = { hajime: 7, shoka: 11, seika: 23, aki: 37, fuyu: 41, mebuki: 53 }[key];
    const line = key === 'hajime' ? C.kin : C.sumi;

    if (key === 'fuyu') {
      // 伐った幹は、点線で薄く残す（もう立っていない木）。下の端に切り口
      const g = rinkaku(svg, w, 0, h - 6, C.hi, seed, 0.5);
      g.querySelectorAll('line').forEach((l) => l.setAttribute('stroke-dasharray', '3 6'));
      el('line', { x1: w * 0.18, y1: h - 3, x2: w * 0.82, y2: h - 3, stroke: C.sumi, 'stroke-width': 2 }, svg);
      return;
    }
    if (key === 'mebuki') {
      // 右に切り株、左に根元から出た若芽。その下に地面と根
      const ground = 96;
      rinkaku(svg, w, 0, ground, C.sumi, seed);
      el('line', { x1: -8, y1: ground, x2: w + 8, y2: ground, stroke: C.hi, 'stroke-width': 1 }, svg);
      for (let i = 0; i < 4; i++) {
        const x = w * (0.22 + i * 0.19);
        el('path', { d: `M${x.toFixed(1)} ${ground} q ${(i - 1.5) * 5} 40 ${(i - 1.5) * 9} ${70 + i * 18}`, stroke: C.hi, 'stroke-width': 1, fill: 'none', opacity: 0.7 }, svg);
      }
      const bx = -4, top = 30;
      el('path', { d: `M${bx} ${ground} Q ${bx - 3} ${(ground + top) / 2} ${bx + 1} ${top}`, stroke: C.me, 'stroke-width': 1.6, fill: 'none' }, svg);
      for (let i = 0; i < 4; i++) {
        const y = ground - (ground - top) * (0.3 + i * 0.2), sd = i % 2 ? 1 : -1, cx = bx + sd * 6;
        el('ellipse', { cx, cy: y, rx: 6, ry: 2.6, fill: C.me, transform: `rotate(${sd * -30} ${cx} ${y})` }, svg);
      }
      return;
    }
    rinkaku(svg, w, 0, h, line, seed);
    const k = KIZU[key];
    k.at.forEach((f, i) => {
      const d = kizu(svg, w, h * f, line, k.drop);
      if (key === 'hajime' && i === 0 && d) {
        d.classList.add('shizuku');
        const link = box.querySelector('.kizu-link');
        if (link) link.style.top = `${h * f - 20}px`;
      }
    });
    (k.long || []).forEach((f) => kizu(svg, w, h * f, line, C.katsu, true));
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
@keyframes nijimu{0%{transform:scale(.3);fill:${C.nama}}55%{transform:scale(1);fill:${C.nama}}100%{transform:scale(1);fill:#B89A6A}}`;
    document.head.appendChild(st);
  }

  // 季節の節が画面の中ほどに来たら、地の色をその季節に移す（生成りの中で少しずらす程度。DESIGN.md 8-1）
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) document.body.dataset.season = e.target.dataset.season;
  }, { rootMargin: '-50% 0px -50% 0px' });
  document.querySelectorAll('[data-season]:not(body)').forEach((s) => io.observe(s));
})();
