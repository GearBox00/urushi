// 2D版（絵）：生成した幹のイラストの上に、共通の展開図（傷・雫）を丸みに合わせて重ねる
import { PATCH, DIAMETER_CM } from './core.js';

// trunk2d.webp の中の幹の位置（tools/raw/trunk2d.png を測った値。幅1024のうち左端370・右端650）
const IMG_TRUNK = { cx: 510, halfW: 140 };
const SEASON_TINT = { shoka: null, seika: 'rgba(20,34,18,0.55)', aki: 'rgba(168,124,60,0.28)' };

export function createView2D(canvas, game, img) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, R = 0, pxPerCm = 1, vCenter = 25, season = 'shoka';

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    R = Math.min(W * 0.39, H * 0.3, 190);
    cx = W / 2; cy = H * 0.5;
    pxPerCm = R / (DIAMETER_CM / 2);
  }

  function toTree(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const sx = (x - cx) / R;
    if (Math.abs(sx) > 0.98) return null;
    const theta = Math.asin(sx);
    return { u: 0.5 + theta / (2 * Math.PI), v: vCenter + (cy - y) / pxPerCm };
  }

  function render(st) {
    season = st.roundInfo.season;
    vCenter += (st.focusV - vCenter) * 0.08;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // 背景の絵：絵の中の幹が、画面の幹（半径R）に重なるように拡大する
    const k = R / IMG_TRUNK.halfW;
    const iw = img.width * k, ih = img.height * k;
    const dx = cx - IMG_TRUNK.cx * k;
    const dy = (H - ih) / 2;
    ctx.drawImage(img, dx, dy, iw, ih);
    if (SEASON_TINT[season]) {
      // 幹の外だけ季節の色に沈める
      ctx.save(); ctx.fillStyle = SEASON_TINT[season];
      ctx.fillRect(0, 0, cx - R, H); ctx.fillRect(cx + R, 0, W - cx - R, H);
      ctx.restore();
    }
    // 展開図を、幹の丸みに合わせて細い短冊に分けて貼る
    const patch = game.patch;
    const top = cy - (PATCH.vTop - vCenter) * pxPerCm;
    const h = (PATCH.vTop - PATCH.vBottom) * pxPerCm;
    const N = 96;
    for (let i = 0; i < N; i++) {
      const a = i / N, b = (i + 1) / N;
      const ta = (a - 0.5) * Math.PI, tb = (b - 0.5) * Math.PI;
      const xa = cx + R * Math.sin(ta), xb = cx + R * Math.sin(tb);
      if (xb - xa < 0.2) continue;
      ctx.drawImage(patch, a * patch.width, 0, patch.width / N, patch.height, xa, top, xb - xa + 0.4, h);
    }
    // 幹の両端に軽い陰（丸みを出す）
    const g = ctx.createLinearGradient(cx - R, 0, cx + R, 0);
    g.addColorStop(0, 'rgba(42,38,34,0.28)'); g.addColorStop(0.18, 'rgba(42,38,34,0)');
    g.addColorStop(0.82, 'rgba(42,38,34,0)'); g.addColorStop(1, 'rgba(42,38,34,0.32)');
    ctx.fillStyle = g; ctx.fillRect(cx - R, 0, 2 * R, H);
  }

  // 指の操作
  let active = false;
  canvas.addEventListener('pointerdown', (e) => {
    const p = toTree(e.clientX, e.clientY);
    if (!p) return;
    active = game.down(p.u, p.v);
    if (active) { canvas.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!active) return;
    const p = toTree(e.clientX, e.clientY);
    game.move(p ? p.u : null, p ? p.v : null);
  });
  const end = () => { if (active) { active = false; game.up(); } };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return { resize, render, dispose() {} };
}
