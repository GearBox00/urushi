// 漆掻きの手順・判定・量の計算と、傷や雫の描画（2D版と3D版で共通）
// 座標は「幹の展開図」で持つ。u は幹の周りの位置（0〜1、正面の中心が 0.5）、v は地面からの高さ（cm）。
// 数字の出典：00.書類関連/05.メモ/20261121_漆の調査まとめ.md（2章、青森県マニュアルほか）

export const DIAMETER_CM = 12;                 // 掻き始めの目安の太さ（10〜15cm）
export const CIRC_CM = Math.PI * DIAMETER_CM;  // 幹の周り
export const PX_PER_CM = 27.2;
// 展開図のうち、傷を付ける正面の半周・高さ20〜30cmだけを1枚の絵にする
export const PATCH = { u0: 0.25, u1: 0.75, vTop: 30, vBottom: 20 };
PATCH.w = Math.round((PATCH.u1 - PATCH.u0) * CIRC_CM * PX_PER_CM); // 512前後
PATCH.h = Math.round((PATCH.vTop - PATCH.vBottom) * PX_PER_CM);     // 272

const MEDATE_V = 24;     // 目立ての高さ（片側24cm）
const MEDATE_LEN = 3;    // 目立ての傷の長さ（約3cm）
const STEP_V = 0.5;      // 前の傷の約5mm上に彫る
// 回を追うごとに長くする（逆三角形）。実際は約20回あるところを6回に縮めている
const TARGET_LEN = [3.5, 4, 5, 6, 7, 8];
// 1回・片面で採れる量の上限（g）。1本で1年に約180〜200g、約20回・2面から逆算した目安
const YIELD_G = [3.0, 3.5, 6.5, 7.0, 4.5, 4.0];

export const ROUNDS = [
  { season: 'shoka', seasonName: '初夏', name: '初辺', nth: '一回目' },
  { season: 'shoka', seasonName: '初夏', name: '初辺', nth: '二回目' },
  { season: 'seika', seasonName: '盛夏', name: '盛辺', nth: '三回目' },
  { season: 'seika', seasonName: '盛夏', name: '盛辺', nth: '四回目' },
  { season: 'aki',   seasonName: '秋',   name: '末辺', nth: '五回目' },
  { season: 'aki',   seasonName: '秋',   name: '末辺', nth: '六回目' },
];
const QUALITY = {
  shoka: '初漆は乾きが早く、いま一番好まれる漆です。量は多くありません。',
  seika: '盛漆は量が最も多く、質も良い漆です。よく伸びます。',
  aki:   '末漆は量が減り、色が黒っぽくなります。',
};

export const TOOLS = { kama: 'カマ', kanna: 'カンナ', hera: 'ヘラ' };
const PHASE_TOOL = { kezuru: 'kama', horu: 'kanna', nijimu: 'hera', sukuu: 'hera' };

const COL = {
  scrape: 'rgba(160,138,108,0.92)', scrapeEdge: 'rgba(42,38,34,0.35)',
  groove: '#2A2622', grooveLip: 'rgba(107,74,43,0.9)',
  oldScar: '#4A3524', oldCrust: 'rgba(107,74,43,0.85)',
  nama: [241, 235, 221], katsu: [107, 74, 43],
  guide: 'rgba(241,235,221,0.95)', guideDark: 'rgba(42,38,34,0.75)', shu: '#B5442C',
};

export const xOfU = (u) => (u - 0.5) * CIRC_CM;      // 正面の中心からの横の距離（cm）
export const uOfX = (x) => 0.5 + x / CIRC_CM;
export const pxOf = (u, v) => [(u - PATCH.u0) / (PATCH.u1 - PATCH.u0) * PATCH.w, (PATCH.vTop - v) * PX_PER_CM];
const pxX = (xCm) => pxOf(uOfX(xCm), 0)[0];
const pxY = (v) => (PATCH.vTop - v) * PX_PER_CM;
const mix = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));
const rand = (a, b) => a + Math.random() * (b - a);

export function createGame(onChange) {
  const scars = document.createElement('canvas');   // 残る傷（削った跡・溝）
  scars.width = PATCH.w; scars.height = PATCH.h;
  const patch = document.createElement('canvas');   // 毎コマ作り直す合成（傷＋案内＋雫）
  patch.width = PATCH.w; patch.height = PATCH.h;
  const sctx = scars.getContext('2d');
  const pctx = patch.getContext('2d');

  const s = {
    round: 0, phase: 'kezuru', tool: 'kama', grams: 0, roundGrams: 0,
    grooveV: MEDATE_V + STEP_V, target: TARGET_LEN[0],
    cells: null, stroke: null, groove: null, drops: [], smears: [],
    time: 0, phaseTime: 0, message: '', feedback: '', feedbackLevel: '', result: null, pointer: null,
  };

  // 目立ての傷を最初から付けておく（目立ては漆を採らない回）
  drawOldScar(MEDATE_V, MEDATE_LEN);

  function drawOldScar(v, len) {
    const x0 = pxX(-len / 2), x1 = pxX(len / 2), y = pxY(v);
    sctx.save();
    sctx.lineCap = 'round';
    sctx.strokeStyle = COL.oldCrust; sctx.lineWidth = 9;
    sctx.beginPath(); sctx.moveTo(x0, y + 2); sctx.lineTo(x1, y + 2); sctx.stroke();
    sctx.strokeStyle = COL.oldScar; sctx.lineWidth = 4;
    sctx.beginPath(); sctx.moveTo(x0, y); sctx.lineTo(x1, y); sctx.stroke();
    sctx.restore();
  }

  function band() { // 削る範囲（前の傷の上、溝を彫る所を含む）
    const half = s.target / 2 + 0.8;
    return { x0: -half, x1: half, v0: s.grooveV - 0.45, v1: s.grooveV + 0.75 };
  }

  function startRound() {
    s.phase = 'kezuru'; s.tool = s.tool || 'kama';
    s.grooveV = MEDATE_V + STEP_V * (s.round + 1);
    s.target = TARGET_LEN[s.round];
    s.cells = Array.from({ length: 4 }, () => new Array(14).fill(false));
    s.groove = null; s.stroke = null; s.drops = []; s.smears = []; s.roundGrams = 0; s.result = null;
    s.phaseTime = 0; s.feedback = ''; s.feedbackLevel = '';
    s.message = 'カマで、前の傷のすぐ上の樹皮を削ります。白い枠の中を、指で何度かなぞってください。';
    changed();
  }

  function changed() { onChange && onChange(state()); }

  function state() {
    const r = ROUNDS[s.round];
    return {
      round: s.round, roundInfo: r, phase: s.phase, tool: s.tool, needTool: PHASE_TOOL[s.phase],
      grams: s.grams, message: s.message, feedback: s.feedback, feedbackLevel: s.feedbackLevel,
      result: s.result, focusV: s.grooveV + 0.3, lastSpeed: s.lastSpeed,
    };
  }

  function setTool(t) { s.tool = t; if (s.feedbackLevel === 'tool') { s.feedback = ''; s.feedbackLevel = ''; } changed(); }

  function wrongTool() {
    const need = PHASE_TOOL[s.phase];
    if (!need || s.tool === need) return false;
    s.feedback = `いまは「${TOOLS[need]}」を使います。下の道具から持ち替えてください。`;
    s.feedbackLevel = 'tool';
    changed();
    return true;
  }

  // ---- 指の操作（u, v は幹の上の位置。幹の外なら null） ----
  function down(u, v) {
    if (u == null || s.phase === 'done') return false;
    if (u < PATCH.u0 || u > PATCH.u1) return false;
    if (wrongTool()) return true;
    s.pointer = { u, v };
    const x = xOfU(u);
    if (s.phase === 'kezuru') { scrapeAt(x, v); return true; }
    if (s.phase === 'horu') {
      if (Math.abs(v - s.grooveV) > 0.7) {
        s.feedback = '点線に沿って、横になぞってください。'; s.feedbackLevel = 'info'; changed(); return true;
      }
      s.stroke = { minX: x, maxX: x, lastX: x, t0: s.time };
      return true;
    }
    if (s.phase === 'nijimu' || s.phase === 'sukuu') { s.stroke = { lastX: x, lastV: v }; heraAt(x, v); return true; }
    return false;
  }

  function move(u, v) {
    if (u == null) { s.pointer = null; return; }
    s.pointer = { u, v };
    if (!s.stroke && s.phase !== 'kezuru') return;
    const x = xOfU(u);
    if (s.phase === 'kezuru' && s._down) scrapeAt(x, v);
    else if (s.phase === 'horu' && s.stroke) carveTo(x);
    else if ((s.phase === 'nijimu' || s.phase === 'sukuu') && s.stroke) heraAt(x, v);
  }

  function up() {
    s.pointer = null;
    if (s.phase === 'horu' && s.stroke) finishCarve();
    s.stroke = null;
  }

  // ---- 削る（カマ） ----
  function scrapeAt(x, v) {
    const b = band();
    if (x < b.x0 - 0.6 || x > b.x1 + 0.6 || v < b.v0 - 0.6 || v > b.v1 + 0.6) return;
    const [px, py] = [pxX(x), pxY(v)];
    sctx.save();
    sctx.fillStyle = COL.scrape;
    sctx.beginPath(); sctx.ellipse(px, py, 0.55 * PX_PER_CM, 0.38 * PX_PER_CM, 0, 0, Math.PI * 2); sctx.fill();
    // カマの刃の筋
    sctx.strokeStyle = COL.scrapeEdge; sctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      sctx.beginPath(); sctx.moveTo(px - 12, py + i * 3 + rand(-1, 1)); sctx.lineTo(px + 12, py + i * 3 + rand(-1, 1)); sctx.stroke();
    }
    sctx.restore();
    const ci = Math.floor((x - b.x0) / (b.x1 - b.x0) * 14);
    const ri = Math.floor((b.v1 - v) / (b.v1 - b.v0) * 4);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r = ri + dr, c = ci + dc;
      if (r >= 0 && r < 4 && c >= 0 && c < 14 && (dr === 0 || dc === 0)) s.cells[r][c] = true;
    }
    const done = s.cells.flat().filter(Boolean).length / 56;
    if (done >= 0.8) {
      s.phase = 'horu'; s.phaseTime = 0; s._down = false;
      s.message = `カンナで、横に溝を彫ります。点線に沿って、ゆっくりなぞってください。長さの目安は${s.target}cmです。`;
      s.feedback = ''; s.feedbackLevel = '';
    }
    changed();
  }

  // ---- 彫る（カンナ） ----
  function carveTo(x) {
    const st = s.stroke;
    const y = pxY(s.grooveV);
    sctx.save();
    sctx.lineCap = 'round';
    sctx.strokeStyle = COL.groove; sctx.lineWidth = 3.5;
    sctx.beginPath(); sctx.moveTo(pxX(st.lastX), y); sctx.lineTo(pxX(x), y); sctx.stroke();
    sctx.restore();
    st.lastX = x; st.minX = Math.min(st.minX, x); st.maxX = Math.max(st.maxX, x);
  }

  function finishCarve() {
    const st = s.stroke;
    const len = st.maxX - st.minX;
    const dur = Math.max(0.05, s.time - st.t0);
    if (len < 1) {
      s.feedback = '短すぎて溝になりませんでした。点線に沿って、横に長めになぞってください。'; s.feedbackLevel = 'info';
      changed(); return;
    }
    const speed = len / dur; // cm/秒。ゆっくり＝深く、速い＝浅い
    s.lastSpeed = speed;
    let depth, depthF;
    if (speed > 10) { depth = 'shallow'; depthF = 0.35; }
    else if (speed < 2.5) { depth = 'deep'; depthF = 1.05; }
    else { depth = 'good'; depthF = 1; }
    const lenF = Math.max(0.3, Math.min(1.25, len / s.target));
    s.groove = { x0: st.minX, x1: st.maxX, v: s.grooveV, depth, yield: YIELD_G[s.round] * depthF * lenF };
    // 溝のふちを整える
    const y = pxY(s.grooveV);
    sctx.save(); sctx.lineCap = 'round';
    sctx.strokeStyle = COL.grooveLip; sctx.lineWidth = depth === 'shallow' ? 1.5 : 2.5;
    sctx.beginPath(); sctx.moveTo(pxX(st.minX), y + 3); sctx.lineTo(pxX(st.maxX), y + 3); sctx.stroke();
    if (depth === 'deep') { sctx.strokeStyle = COL.groove; sctx.lineWidth = 5.5; sctx.beginPath(); sctx.moveTo(pxX(st.minX), y); sctx.lineTo(pxX(st.maxX), y); sctx.stroke(); }
    sctx.restore();

    const lenText = len < s.target * 0.7 ? '溝が少し短めです。' : len > s.target * 1.5 ? '溝が長すぎます。' : '';
    if (depth === 'shallow') { s.feedback = lenText + '浅いようです。漆があまり出ません。次はもう少しゆっくり彫ってみてください。'; s.feedbackLevel = 'warn'; }
    else if (depth === 'deep') { s.feedback = lenText + '深すぎます。深すぎると木を傷めます。'; s.feedbackLevel = 'danger'; }
    else { s.feedback = lenText + 'ちょうどよい深さです。'; s.feedbackLevel = lenText ? 'warn' : 'good'; }

    spawnDrops();
    s.phase = 'nijimu'; s.phaseTime = 0;
    s.message = '乳白色の漆が、溝からにじんできます。少し待ってから、ヘラに持ち替えてすくいます。';
    changed();
  }

  // ---- にじむ ----
  function spawnDrops() {
    const g = s.groove;
    const n = Math.max(3, Math.round((g.x1 - g.x0) / 0.42));
    const slow = g.depth === 'shallow' ? 1.8 : 1;
    s.drops = [];
    for (let i = 0; i < n; i++) {
      const x = g.x0 + (g.x1 - g.x0) * ((i + 0.5) / n) + rand(-0.08, 0.08);
      s.drops.push({
        x, v: g.v - 0.16 + rand(-0.04, 0.03),
        maxR: rand(0.16, 0.26) * (g.depth === 'shallow' ? 0.6 : g.depth === 'deep' ? 1.15 : 1),
        delay: rand(0.2, 2.6) * slow, grow: rand(2.2, 3.2) * slow, age: 0,
        vol: g.yield / n, sag: g.depth === 'deep' ? rand(0, 0.35) : 0, taken: false,
      });
    }
  }

  function dropR(d) { return d.maxR * Math.max(0, Math.min(1, (d.age - d.delay) / d.grow)); }
  // 満ちてから約4秒は乳白、その後14秒ほどで褐色に
  function dropBrown(d) { return Math.max(0, Math.min(1, (d.age - d.delay - d.grow - 4) / 14)); }

  // ---- すくう（ヘラ） ----
  function heraAt(x, v) {
    if (s.phase === 'nijimu') { s.phase = 'sukuu'; s.message = 'ヘラで溝に沿ってなぞり、漆をすくいます。待ちすぎると、空気に触れて固まりはじめます。'; }
    const st = s.stroke;
    if (st) { s.smears.push({ x0: st.lastX, v0: st.lastV, x1: x, v1: v, life: 1 }); st.lastX = x; st.lastV = v; }
    let got = 0;
    for (const d of s.drops) {
      if (d.taken) continue;
      const r = dropR(d);
      if (r <= 0.02) continue;
      if (Math.abs(d.x - x) < 0.5 && Math.abs(d.v - v) < 0.6) {
        d.taken = true;
        got += d.vol * (r / d.maxR) * (1 - 0.65 * dropBrown(d));
      }
    }
    if (got > 0) { s.grams += got; s.roundGrams += got; changed(); }
    checkEnd();
  }

  function checkEnd() {
    if (s.phase !== 'sukuu') return;
    const left = s.drops.filter((d) => !d.taken);
    if (left.length === 0) finishRound();
  }

  function finishRound(forced) {
    const r = ROUNDS[s.round];
    s.phase = 'done';
    const wasted = s.drops.filter((d) => !d.taken).length;
    const last = s.round >= ROUNDS.length - 1;
    s.result = {
      grams: s.roundGrams, total: s.grams, quality: QUALITY[r.season],
      note: wasted && forced ? `すくい残した雫が${wasted}つありました。` : '',
      last,
      next: last ? 'このあとは裏目掻き、そして伐採へと続きます（試作はここまで）。' : '4日たつと、同じ木にまた戻ってきます（四日山）。',
    };
    s.message = `${r.name}の${r.nth}が終わりました。`;
    changed();
  }

  function finishNow() { if (s.phase === 'sukuu' || s.phase === 'nijimu') finishRound(true); }

  function nextRound() {
    if (s.round >= ROUNDS.length - 1) return;
    // 今回の溝は、乾いた古い傷として残す
    if (s.groove) drawOldScar(s.groove.v, s.groove.x1 - s.groove.x0);
    s.round++;
    startRound();
  }

  // ---- 毎コマの更新と描画 ----
  function update(dt) {
    s.time += dt; s.phaseTime += dt;
    for (const d of s.drops) d.age += dt;
    for (const m of s.smears) m.life -= dt * 0.6;
    s.smears = s.smears.filter((m) => m.life > 0);
    render();
  }

  function render() {
    pctx.clearRect(0, 0, PATCH.w, PATCH.h);
    pctx.drawImage(scars, 0, 0);
    const dark = ROUNDS[s.round].season === 'seika';
    // 案内（削る枠・彫る点線）
    pctx.save();
    pctx.setLineDash([6, 5]); pctx.lineWidth = 1.5;
    pctx.strokeStyle = dark ? COL.guide : COL.guide;
    if (s.phase === 'kezuru') {
      const b = band();
      pctx.strokeRect(pxX(b.x0), pxY(b.v1), pxX(b.x1) - pxX(b.x0), pxY(b.v0) - pxY(b.v1));
      pctx.strokeStyle = COL.guideDark; pctx.setLineDash([2, 9]);
      pctx.strokeRect(pxX(b.x0) + 1, pxY(b.v1) + 1, pxX(b.x1) - pxX(b.x0) - 2, pxY(b.v0) - pxY(b.v1) - 2);
    }
    if (s.phase === 'horu') {
      const y = pxY(s.grooveV), x0 = pxX(-s.target / 2), x1 = pxX(s.target / 2);
      pctx.strokeStyle = COL.guide; pctx.lineWidth = 2;
      pctx.beginPath(); pctx.moveTo(x0, y); pctx.lineTo(x1, y); pctx.stroke();
      pctx.setLineDash([]); pctx.lineWidth = 2;
      for (const x of [x0, x1]) { pctx.beginPath(); pctx.moveTo(x, y - 9); pctx.lineTo(x, y + 9); pctx.stroke(); }
    }
    pctx.restore();
    // ヘラの跡
    pctx.save(); pctx.lineCap = 'round';
    for (const m of s.smears) {
      pctx.strokeStyle = `rgba(241,235,221,${0.35 * m.life})`; pctx.lineWidth = 6;
      pctx.beginPath(); pctx.moveTo(pxX(m.x0), pxY(m.v0)); pctx.lineTo(pxX(m.x1), pxY(m.v1)); pctx.stroke();
    }
    pctx.restore();
    // 雫
    for (const d of s.drops) {
      if (d.taken) continue;
      const r = dropR(d) * PX_PER_CM;
      if (r <= 0.3) continue;
      const c = mix(COL.nama, COL.katsu, dropBrown(d));
      const cx = pxX(d.x), cy = pxY(d.v) + d.sag * PX_PER_CM * Math.min(1, (d.age - d.delay) / d.grow);
      pctx.save();
      pctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      pctx.beginPath(); pctx.ellipse(cx, cy, r, r * 1.12, 0, 0, Math.PI * 2); pctx.fill();
      if (d.sag > 0.05) { pctx.fillRect(cx - r * 0.45, cy - r * 0.2, r * 0.9, d.sag * PX_PER_CM * 0.5); }
      pctx.strokeStyle = 'rgba(42,38,34,0.35)'; pctx.lineWidth = 1; pctx.stroke();
      pctx.fillStyle = 'rgba(255,255,255,0.75)';
      pctx.beginPath(); pctx.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.28, r * 0.18, -0.6, 0, Math.PI * 2); pctx.fill();
      pctx.restore();
    }
  }

  // 削る操作は「押している間」だけ有効
  const api = {
    patch, state, setTool, update, nextRound, finishNow,
    down(u, v) { s._down = true; return down(u, v); },
    move(u, v) { move(u, v); },
    up() { s._down = false; up(); },
    restartRound() { s.grams -= s.roundGrams; startRound(); },
    get time() { return s.time; },
  };
  startRound();
  return api;
}
