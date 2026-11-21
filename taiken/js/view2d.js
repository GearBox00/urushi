// 2D版（絵）：場面の中身（world）を canvas に描き、指の位置を場面の座標に直して返す
import { PATCH, DIAMETER_CM } from './kaki.js';

// 色はすべて DESIGN.md から
const C = {
  nama: '#F1EBDD', katsu: '#6B4A2B', ame: '#A8692E', sumi: '#2A2622', hi: '#6E6358', shu: '#B5442C',
  season: {
    shoka: { bg: '#E9EEDC', main: '#7FA05A' }, seika: { bg: '#22301E', main: '#4F6E3A' }, aki: { bg: '#EADFC8', main: '#A87C3C' },
    fuyu: { bg: '#F3F2EE', main: '#8A8F94' }, mebuki: { bg: '#EEF1E2', main: '#A7BF6A' },
  },
};
// trunk2d.webp の中の幹の位置（tools/raw/trunk2d.png を測った値。幅1024のうち左端370・右端650）
const IMG_TRUNK = { cx: 510, halfW: 140, x0: 370, x1: 650 };
const SEASON_TINT = { seika: 'rgba(20,34,18,0.55)', aki: 'rgba(168,124,60,0.28)' };
const UI_FONT = '"BIZ UDPGothic", sans-serif';

export function createView2D(canvas, img) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, world = null, season = 'shoka', vCenter = 25;
  const geo = {}; // 最後に描いたときの位置合わせ（指の位置を直すのに使う）

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }

  // ---------- 指の位置 → 場面の座標 ----------
  function hit(clientX, clientY) {
    if (!world) return null;
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    if (world.kind === 'trunk') {
      const sx = (x - geo.cx) / geo.R;
      if (Math.abs(sx) > 0.98) return null;
      return { u: 0.5 + Math.asin(sx) / (2 * Math.PI), v: vCenter + (geo.cy - y) / geo.ppc };
    }
    if (world.kind === 'forest') {
      for (const t of geo.trees || []) if (x >= t.x0 - 6 && x <= t.x1 + 6 && y <= t.base) return { id: t.id };
      return null;
    }
    if (world.kind === 'top') return { x: world.cx + (x - W / 2) / geo.k, z: world.cz + (y - H / 2) / geo.k };
    if (world.kind === 'base') return { s: (x - W / 2) / geo.ppc, h: (geo.gy - y) / geo.ppc };
    return null;
  }

  function render(w, st) {
    world = w; season = st.season;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (w.kind === 'trunk') drawTrunk(w);
    else if (w.kind === 'forest') drawForest(w);
    else if (w.kind === 'top') { if (w.key === 'muki') drawMuki(w); else if (w.key === 'fallen') drawFallen(w); else drawMebuki(w); }
    else if (w.kind === 'base') drawBase(w);
  }

  // ---------- 幹（漆掻き） ----------
  function drawTrunk(w) {
    vCenter += (w.focusV - vCenter) * 0.08;
    const R = Math.min(W * 0.39, H * 0.3, 190), cx = W / 2, cy = H * 0.5, ppc = R / (DIAMETER_CM / 2);
    Object.assign(geo, { R, cx, cy, ppc });
    const k = R / IMG_TRUNK.halfW;
    ctx.drawImage(img, cx - IMG_TRUNK.cx * k, (H - img.height * k) / 2, img.width * k, img.height * k);
    if (SEASON_TINT[season]) {
      ctx.fillStyle = SEASON_TINT[season];
      ctx.fillRect(0, 0, cx - R, H); ctx.fillRect(cx + R, 0, W - cx - R, H);
    }
    const top = cy - (PATCH.vTop - vCenter) * ppc, h = (PATCH.vTop - PATCH.vBottom) * ppc, N = 96;
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N;
      const xa = cx + R * Math.sin((a - 0.5) * Math.PI), xb = cx + R * Math.sin((b - 0.5) * Math.PI);
      if (xb - xa < 0.2) continue;
      ctx.drawImage(w.patch, a * w.patch.width, 0, w.patch.width / N, w.patch.height, xa, top, xb - xa + 0.4, h);
    }
    roundShade(cx, R, 0, H);
  }

  function roundShade(cx, R, y0, h) {
    const g = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
    g.addColorStop(0, 'rgba(42,38,34,0.28)'); g.addColorStop(0.18, 'rgba(42,38,34,0)');
    g.addColorStop(0.82, 'rgba(42,38,34,0)'); g.addColorStop(1, 'rgba(42,38,34,0.32)');
    ctx.fillStyle = g; ctx.fillRect(cx - R, y0, 2 * R, h);
  }

  // 生成した幹の絵の、幹の部分だけを切り出して貼る
  function trunkStrip(x, y, w, h) {
    const srcH = Math.min(img.height, (h / w) * (IMG_TRUNK.x1 - IMG_TRUNK.x0));
    ctx.drawImage(img, IMG_TRUNK.x0, 0, IMG_TRUNK.x1 - IMG_TRUNK.x0, srcH, x, y, w, h);
  }

  // ---------- 林（木を選ぶ） ----------
  function drawForest(w) {
    const S = C.season[season];
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
    const gy = H * 0.8;
    ctx.fillStyle = S.main; ctx.globalAlpha = 0.35; ctx.fillRect(0, gy - H * 0.12, W, H); ctx.globalAlpha = 1;
    const list = [...w.trees].sort((a, b) => a.z - b.z);
    geo.trees = [];
    for (const t of list) {
      const f = 1 - -t.z * 0.2;
      const base = gy + t.z * H * 0.08;
      const tw = Math.max(6, t.d * (W / 95) * f);
      const x = W / 2 + t.x * W * 0.28 * f - tw / 2;
      trunkStrip(x, 0, tw, base);
      roundShade(x + tw / 2, tw / 2, 0, base);
      ctx.strokeStyle = C.sumi; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.ellipse(x + tw / 2, base, tw * 0.7, 4, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      if (w.picked === t.id) {
        ctx.strokeStyle = t.d >= 10 ? C.sumi : C.hi; ctx.lineWidth = 2;
        ctx.strokeRect(x - 4, 8, tw + 8, base - 8);
        label(`約${t.d}cm`, x + tw / 2, base + 18, 'center');
      }
      geo.trees.unshift({ id: t.id, x0: x, x1: x + tw, base: base + 8 });
    }
  }

  function label(text, x, y, align = 'left', color = C.sumi, size = 12) {
    ctx.font = `${size}px ${UI_FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = season === 'seika' ? C.nama : color; ctx.fillText(text, x, y);
  }

  // ---------- 上から見た図の共通 ----------
  function topSetup(w) {
    geo.k = Math.min(W, H) / (2 * w.span);
    const S = C.season[season];
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
  }
  const TX = (w, x) => W / 2 + (x - w.cx) * geo.k;
  const TZ = (w, z) => H / 2 + (z - w.cz) * geo.k;

  function bareTree(x, y, r) { // 冬の木を上から：幹の点と、四方の枝
    ctx.strokeStyle = C.hi; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + r;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 2.4, y + Math.sin(a) * r * 2.4); ctx.stroke();
    }
    ctx.fillStyle = C.hi; ctx.beginPath(); ctx.arc(x, y, r * 0.6, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- 倒す向き ----------
  function drawMuki(w) {
    topSetup(w);
    const x0 = TX(w, 0), z0 = TZ(w, 0);
    ctx.setLineDash([5, 6]); ctx.strokeStyle = C.hi; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x0, z0, w.zoneR * geo.k, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    label('人を入れない範囲（木の高さの2倍）', x0, z0 - w.zoneR * geo.k + 14, 'center', C.hi);
    // 開いている向き（2つ）を、薄い扇形で見せる
    for (const g of w.gaps || []) {
      ctx.fillStyle = C.season.fuyu.main; ctx.globalAlpha = 0.14;
      ctx.beginPath(); ctx.moveTo(x0, z0); ctx.arc(x0, z0, w.treeH * 1.15 * geo.k, g.from, g.to); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 置き場（片付けのときに枝を運ぶ所）
    const pl = { x: 3.2, z: 1.3 };
    ctx.setLineDash([3, 4]); ctx.strokeStyle = C.sumi; ctx.lineWidth = 1;
    ctx.strokeRect(TX(w, pl.x) - 9, TZ(w, pl.z) - 9, 18, 18); ctx.setLineDash([]);
    label('置き場', TX(w, pl.x) + 13, TZ(w, pl.z));
    for (const o of w.others) bareTree(TX(w, o.x), TZ(w, o.z), Math.max(3, o.d * 0.35));
    if (w.dir != null) {
      const ex = TX(w, Math.cos(w.dir) * w.treeH), ez = TZ(w, Math.sin(w.dir) * w.treeH);
      ctx.strokeStyle = w.dirOk ? C.sumi : C.shu; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, z0); ctx.lineTo(ex, ez); ctx.stroke();
      const a = w.dir;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(a + 2.5) * 16, ez + Math.sin(a + 2.5) * 16); ctx.lineTo(ex, ez);
      ctx.lineTo(ex + Math.cos(a - 2.5) * 16, ez + Math.sin(a - 2.5) * 16); ctx.stroke();
      label('倒れる所', ex + Math.cos(a) * 18, ez + Math.sin(a) * 18 + 4, Math.cos(a) < 0 ? 'right' : 'left', w.dirOk ? C.sumi : C.shu);
    }
    ctx.fillStyle = C.sumi; ctx.beginPath(); ctx.arc(x0, z0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.nama; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x0, z0, 3, 0, Math.PI * 2); ctx.stroke();
    label('この木', x0 + 12, z0 - 12);
  }

  // ---------- 片付け ----------
  function bundle(x, y, s, grabbed) {
    ctx.strokeStyle = C.hi; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(x - s, y + i * s * 0.12); ctx.lineTo(x + s, y + i * s * 0.08 - s * 0.1); ctx.stroke();
    }
    ctx.strokeStyle = C.katsu; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y - s * 0.45); ctx.lineTo(x, y + s * 0.45); ctx.stroke();
    if (grabbed) { ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.5; ctx.strokeRect(x - s - 5, y - s * 0.6, 2 * s + 10, s * 1.2); }
  }

  function drawFallen(w) {
    topSetup(w);
    for (const o of w.others) bareTree(TX(w, o.x), TZ(w, o.z), Math.max(3, o.d * 0.35));
    const p = w.pile;
    ctx.setLineDash([4, 5]); ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.2;
    ctx.strokeRect(TX(w, p.x - p.r), TZ(w, p.z - p.r), 2 * p.r * geo.k, 2 * p.r * geo.k); ctx.setLineDash([]);
    label('置き場', TX(w, p.x), TZ(w, p.z - p.r) - 10, 'center');
    // 倒れた幹
    const c = Math.cos(w.dir), s = Math.sin(w.dir);
    ctx.strokeStyle = C.hi; ctx.lineCap = 'butt'; ctx.lineWidth = Math.max(6, 0.14 * geo.k);
    ctx.beginPath(); ctx.moveTo(TX(w, c * 0.3), TZ(w, s * 0.3)); ctx.lineTo(TX(w, c * 8), TZ(w, s * 8)); ctx.stroke();
    ctx.fillStyle = C.nama; ctx.strokeStyle = C.hi; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(TX(w, 0), TZ(w, 0), Math.max(5, 0.08 * geo.k), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    label('切り株', TX(w, 0) + 10, TZ(w, 0) - 12);
    let stack = 0;
    for (const b of w.bundles) {
      if (b.carried) { bundle(TX(w, p.x), TZ(w, p.z) + 10 - stack * 7, 0.45 * geo.k, false); stack++; }
    }
    for (const b of w.bundles) if (!b.carried) bundle(TX(w, b.x), TZ(w, b.z), 0.55 * geo.k, w.grab === b.id);
  }

  // ---------- 芽吹き ----------
  function drawMebuki(w) {
    topSetup(w);
    const G = w.G;
    ctx.fillStyle = 'rgba(107,74,43,0.32)';
    ctx.fillRect(TX(w, G.x0), TZ(w, G.z0), G.size * G.n * geo.k, G.size * G.n * geo.k);
    const main = C.season.mebuki.main, cs = G.size * geo.k;
    ctx.strokeStyle = main; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) {
      if (!w.grass[j * G.n + i]) continue;
      const x = TX(w, G.x0 + i * G.size), y = TZ(w, G.z0 + j * G.size);
      for (let q = 0; q < 5; q++) {
        const bx = x + ((i * 7 + q * 13) % 10) / 10 * cs, by = y + ((j * 11 + q * 7) % 10) / 10 * cs;
        ctx.beginPath(); ctx.moveTo(bx, by + 4); ctx.lineTo(bx + (q % 2 ? 3 : -3), by - 5); ctx.stroke();
      }
    }
    // 切り株
    const sx = TX(w, 0), sz = TZ(w, 0), sr = Math.max(9, 0.07 * geo.k);
    ctx.fillStyle = C.nama; ctx.beginPath(); ctx.arc(sx, sz, sr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.hi; ctx.lineWidth = 2; ctx.stroke();
    ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(sx, sz, sr * 0.55, 0, Math.PI * 2); ctx.stroke();
    for (const q of w.sprouts) sprout(w, q);
  }

  function sprout(w, q) {
    const x = TX(w, q.x), y = TZ(w, q.z);
    if (q.cut) { ctx.fillStyle = C.hi; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); return; }
    const big = w.years > 1;
    const r = (big ? 0.24 : 0.14) * geo.k;
    const shake = q.hit > 0 ? Math.sin(q.hit * 40) * 3 : 0;
    ctx.save(); ctx.translate(x + shake + q.bend * r * 0.9, y + q.bend * r * 0.4);
    ctx.scale(1, 1 - q.bend * 0.55);
    const n = big ? 7 : 2;
    ctx.fillStyle = C.season.seika.main; ctx.strokeStyle = C.sumi; ctx.lineWidth = 0.8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + q.id;
      ctx.save(); ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(r * 0.55, 0, r * 0.5, r * 0.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = C.katsu; ctx.beginPath(); ctx.arc(0, 0, big ? 3 : 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (q.tagged) {
      ctx.strokeStyle = C.sumi; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = C.nama; ctx.lineWidth = 4; ctx.stroke();
    }
  }

  // ---------- 根元（受け口・追い口・倒れる） ----------
  function drawBase(w) {
    const S = C.season[season];
    ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H);
    const ppc0 = Math.min(W / 40, H / 70);
    const zoom = w.felled ? 1 : 1 - 0.93 * w.fall; // 切り口の場面では、切り株に寄って見せる
    const ppc = ppc0 * zoom;
    const gy = H * (0.82 - (w.felled ? 0 : 0.1 * w.fall));
    Object.assign(geo, { ppc, gy });
    const X = (s) => W / 2 + s * ppc, Y = (h) => gy - h * ppc;
    const D = w.D, R = D / 2;
    // 地面
    ctx.fillStyle = C.season.fuyu.main; ctx.globalAlpha = 0.25; ctx.fillRect(0, gy, W, H - gy); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.hi; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();

    const uh = w.uke.h || 0, ud = w.uke.depth * D, od = w.oi.depth * D, oh = w.oi.h || uh + 2;
    const cutH = w.uke.depth > 0 ? uh : 0;
    const hingeS = -R + ud;

    // 切り株（切った高さより下）
    if (cutH > 0) {
      trunkStrip(X(-R), Y(cutH), D * ppc, cutH * ppc);
      roundShade(X(0), R * ppc, Y(cutH), cutH * ppc);
    }
    // 上の部分（倒れるときは、つるを軸に回る）
    const topH = 800;
    ctx.save();
    if (w.felled) ctx.globalAlpha = 0; // 倒した木は運び出したので描かない
    if (w.fall > 0) { ctx.translate(X(hingeS), Y(uh)); ctx.rotate(-w.fall * Math.PI / 2 * 0.98); ctx.translate(-X(hingeS), -Y(uh)); }
    ctx.save();
    ctx.beginPath();
    // 受け口（くさび）を取り除いた形で切り抜く
    ctx.moveTo(X(-R), Y(topH)); ctx.lineTo(X(R), Y(topH)); ctx.lineTo(X(R), Y(cutH));
    ctx.lineTo(X(-R), Y(cutH));
    if (ud > 0) { ctx.lineTo(X(-R), Y(uh)); ctx.lineTo(X(-R + ud), Y(uh)); ctx.lineTo(X(-R), Y(uh + ud * 0.9)); }
    ctx.closePath(); ctx.clip('evenodd');
    trunkStrip(X(-R), Y(topH), D * ppc, (topH - cutH) * ppc);
    roundShade(X(0), R * ppc, Y(topH), (topH - cutH) * ppc);
    ctx.restore();
    ctx.restore();

    if (w.fall === 0) {
      // 受け口の切り口
      if (ud > 0) {
        ctx.fillStyle = S.bg; ctx.beginPath();
        ctx.moveTo(X(-R), Y(uh)); ctx.lineTo(X(-R + ud), Y(uh)); ctx.lineTo(X(-R), Y(uh + ud * 0.9)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = C.sumi; ctx.lineWidth = 2; ctx.stroke();
        label('受け口', X(-R) - 8, Y(uh + ud * 0.45), 'right');
      }
      // 追い口の切り口
      if (od > 0) {
        ctx.strokeStyle = C.sumi; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(X(R), Y(oh)); ctx.lineTo(X(R - od), Y(oh)); ctx.stroke();
        label('追い口', X(R) + 8, Y(oh), 'left');
      }
      // つる（切り残し）
      if (ud > 0 && w.step === 'oi') {
        const hx0 = X(-R + ud), hx1 = X(R - od);
        ctx.strokeStyle = w.fail > 0 ? C.shu : C.ame; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(hx0, Y(uh + 1)); ctx.lineTo(Math.max(hx0, hx1), Y(uh + 1)); ctx.stroke();
        label('つる', (hx0 + hx1) / 2, Y(uh) + 16, 'center', w.fail > 0 ? C.shu : C.sumi);
      }
      // 伐る高さの目安
      if (w.step === 'uke' && w.uke.depth === 0) {
        ctx.setLineDash([4, 5]); ctx.strokeStyle = C.hi; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(X(-R - 6), Y(20)); ctx.lineTo(X(R + 6), Y(20)); ctx.stroke(); ctx.setLineDash([]);
        label('この線より下で伐る', X(R + 7), Y(20), 'left', C.hi);
      }
      if (w.sawing) saw(w.sawing === 'uke' ? X(-R + ud) : X(R - od), w.sawing === 'uke' ? Y(uh) : Y(oh), w.sawing === 'uke' ? -1 : 1);
    }
    if (w.felled) {
      // 切り口（上から少し見下ろした楕円）から、白い樹液がにじむ
      const cy = Y(cutH), rx = R * ppc, ry = rx * 0.32;
      ctx.fillStyle = '#D9CDB2'; ctx.strokeStyle = C.hi; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(X(0), cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 0.8; ctx.globalAlpha = 0.5;
      for (const k of [0.35, 0.65]) { ctx.beginPath(); ctx.ellipse(X(0), cy, rx * k, ry * k, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.nama; ctx.strokeStyle = 'rgba(42,38,34,0.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9, rr = 0.82 - (i % 3) * 0.06;
        const x = X(0) + Math.cos(a) * rx * rr, y = cy + Math.sin(a) * ry * rr;
        ctx.beginPath(); ctx.ellipse(x, y, 3.5, 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      label('切り口から、白い樹液がにじむ', X(0), cy - ry - 18, 'center');
    }
  }

  function saw(x, y, side) { // チェンソー（刃を幹に当てた形）
    ctx.save(); ctx.translate(x, y); ctx.scale(side, 1);
    ctx.fillStyle = C.hi; ctx.strokeStyle = C.sumi; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.rect(-6, -5, 70, 10); ctx.fill(); ctx.stroke();       // 刃（ガイドバー）
    ctx.fillStyle = C.ame; ctx.beginPath(); ctx.rect(60, -16, 44, 30); ctx.fill(); ctx.stroke(); // 本体
    ctx.restore();
  }

  return { resize, render, hit };
}
