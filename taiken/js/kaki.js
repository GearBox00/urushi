// 漆掻き（目立て・辺掻き6回・裏目掻き）の手順・判定・量の計算と、傷や雫の描画（2D版と3D版で共通）
// 座標は「幹の展開図」で持つ。u は幹の周りの位置（0〜1、正面の中心が 0.5）、v は地面からの高さ（cm）。
// 数字の出典：00.書類関連/05.メモ/20261121_漆の調査まとめ.md（2章、青森県マニュアルほか）
// 遊びの決まり：00.書類関連/05.メモ/20261121_桜井スキルでの点検.md、README「面白さの調整」「操作の作り替え」
//
// 1回の流れ（2026-11-22 作り替え）
//   削る（カマ）：見えている幹の幅の7割ほどを、自由に削れる。ゆっくり動かすほど深く削れる
//   彫る（カンナ）：その日に彫れる枠（前の傷のすぐ上・色違い）の中で、カマで削った所だけ彫れる。
//                   深く削った所ほど、ちょうどよい深さに彫れる速さの幅が広い（彫りやすい）
//   切り込む（メサシ）：盛辺から
//   すくう（ヘラ）：すくった漆はヘラに載る。タカッポ（漆をためる筒）まで運ぶと入り、そこで量を数える

export const DIAMETER_CM = 12;                 // 掻き始めの目安の太さ（10〜15cm）
export const CIRC_CM = Math.PI * DIAMETER_CM;  // 幹の周り
export const PX_PER_CM = 27.2;
// 展開図のうち、傷を付ける正面の半周・高さ20〜30cmだけを1枚の絵にする
export const PATCH = { u0: 0.25, u1: 0.75, vTop: 30, vBottom: 20 };
PATCH.w = Math.round((PATCH.u1 - PATCH.u0) * CIRC_CM * PX_PER_CM);
PATCH.h = Math.round((PATCH.vTop - PATCH.vBottom) * PX_PER_CM);

// 実際は約20回あるところを、目立て＋6回＋裏目掻きに縮めている。
// len：使っていない（枠の長さは、すぐ下の溝から決める。FRAME を参照）
// yield：ちょうどよく掻いたときの量（g）。1本で1年に約180〜200g、約20回・2面から逆算した目安
export const ROUNDS = [
  { kind: 'medate', season: 'shoka', seasonName: '初夏', name: '目立て', nth: '', v: 24, len: 3, yield: 0 },
  { kind: 'hen', season: 'shoka', seasonName: '初夏', name: '初辺', nth: '一回目', v: 24.5, len: 3.5, yield: 3.0 },
  { kind: 'hen', season: 'shoka', seasonName: '初夏', name: '初辺', nth: '二回目', v: 25.0, len: 4, yield: 3.5 },
  { kind: 'hen', season: 'seika', seasonName: '盛夏', name: '盛辺', nth: '三回目', v: 25.5, len: 5, yield: 6.5, mesashi: true },
  { kind: 'hen', season: 'seika', seasonName: '盛夏', name: '盛辺', nth: '四回目', v: 26.0, len: 6, yield: 7.0, mesashi: true },
  { kind: 'hen', season: 'aki', seasonName: '秋', name: '末辺', nth: '五回目', v: 26.5, len: 7, yield: 4.5, mesashi: true },
  { kind: 'hen', season: 'aki', seasonName: '秋', name: '末辺', nth: '六回目', v: 27.0, len: 8, yield: 4.0, mesashi: true },
  { kind: 'urame', season: 'aki', seasonName: '秋', name: '裏目掻き', nth: '', v: 28.6, len: 9, yield: 5.0 },
];

export const KIND_NAME = { shoka: '初漆', seika: '盛漆', aki: '末漆', urame: '裏目漆' };
const QUALITY = {
  shoka: '初漆は乾きが早い漆です。量は多くありません。',
  seika: '盛漆は量が最も多く、質も良い漆です。よく伸びます。',
  aki: '末漆は量が減り、色が黒っぽくなります。',
  urame: '裏目漆は、下地などに使われます。',
};
const kindOf = (r) => (r.kind === 'urame' ? 'urame' : r.season);

// 季節ごとの雫の性質（調査まとめの「初漆は乾きが早い」「盛漆は量が多い」「末漆は量が減る」を、遊びの違いに置き換えた値）
const DROP = {
  shoka: { brownAt: 1.2, brownDur: 4.5, nMul: 1, slow: 1, slide: 0 },
  seika: { brownAt: 3.5, brownDur: 10, nMul: 1.5, slow: 0.85, slide: 0.32 },
  aki: { brownAt: 4, brownDur: 12, nMul: 0.8, slow: 1.7, slide: 0 },
  urame: { brownAt: 5, brownDur: 14, nMul: 0.9, slow: 1.9, slide: 0 },
};
const SLIDE_LOST = 1.4; // これ以上流れ落ちた雫は、すくえない（下へこぼれた）

// 木の元気（0〜100）。深い溝・雨の日の掻き取り・切り込みすぎで減り、減るほど漆の出が悪くなる（体験の中の決まり）
const HEALTH = { good: 4, shallow: 1, deep: 14, rain: 18, spill: 6 };
const healthYield = (h) => 0.45 + 0.55 * (h / 100);

// 削れる範囲：見えている幹の幅の7割（正面から左右に約44度＝幹の中心から左右 4.6cm）
export const SCRAPE = { x0: -4.6, x1: 4.6, cell: 0.25 };
const SC_COLS = Math.round((SCRAPE.x1 - SCRAPE.x0) / SCRAPE.cell);
const SC_ROWS = Math.round((PATCH.vTop - PATCH.vBottom) / SCRAPE.cell);
// 削る深さ：動かす速さ（cm/秒）で決まる。ゆっくり＝深い
const scrapeDepthOf = (speed) => (speed < 3 ? 1 : speed < 8 ? 0.7 : 0.4);
// 彫る：ちょうどよい深さになる速さの幅（cm/秒）。削った深さ（平均）で変わる
const carveWindow = (d) => (d >= 0.85 ? [1.8, 12] : d >= 0.55 ? [2.5, 10] : [3.5, 7]);
// その日に彫れる枠：すぐ下の溝より左へ約1cm長く、右端は下の溝にそろえる（傷の並びの片側が斜めになる。2026-11-22 ユーザー指示）
// 目立ては幹の右寄りに短く置き、回を重ねるごとに左へ伸びていく。高さは溝の上下0.3cm
const FRAME = { grow: 1.0, half: 0.3, medate: [2.0, 4.5] };
// 前の溝から、その日の枠の左右の端を決める
const nextFrame = (prev) => [Math.max(-4.6, prev[0] - FRAME.grow), prev[1]];

export const TOOL_NAME = { kama: 'カマ', kanna: 'カンナ', mesashi: 'メサシ', hera: 'ヘラ' };
const PHASE_TOOL = { mesashi: 'mesashi', nijimu: 'hera', sukuu: 'hera' };

const COL = {
  groove: '#2A2622', grooveLip: 'rgba(107,74,43,0.9)',
  oldScar: '#4A3524', oldCrust: 'rgba(107,74,43,0.85)',
  nama: [241, 235, 221], katsu: [107, 74, 43],
  frame: 'rgba(168,105,46,1)', frameFill: 'rgba(168,105,46,0.32)', // 飴色：その日に彫れる枠
  area: 'rgba(241,235,221,0.55)',
};

export const xOfU = (u) => (u - 0.5) * CIRC_CM; // 正面の中心からの横の距離（cm）
export const uOfX = (x) => 0.5 + x / CIRC_CM;
const pxX = (xCm) => ((uOfX(xCm) - PATCH.u0) / (PATCH.u1 - PATCH.u0)) * PATCH.w;
const pxY = (v) => (PATCH.vTop - v) * PX_PER_CM;
const mix = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// 指の速さは、実際の時計で測る（描き直しの回数で測ると、処理の遅い端末で速さを読み違えるため）
const now = () => performance.now() / 1000;

export function createKaki(opts = {}) {
  const sfx = opts.sfx || (() => {});
  const scars = document.createElement('canvas'); // 残る傷（削った跡・溝）
  scars.width = PATCH.w; scars.height = PATCH.h;
  const patch = document.createElement('canvas'); // 毎コマ作り直す合成（傷＋案内＋雫）
  patch.width = PATCH.w; patch.height = PATCH.h;
  const sctx = scars.getContext('2d');
  const pctx = patch.getContext('2d');
  let guideKey = '';
  let guide3d = null; // 立体で使う案内の絵（立体を開いたときだけ作る）
  const GUIDE_K = 3;
  const depth = new Float32Array(SC_COLS * SC_ROWS); // 削った深さ（0＝削っていない）

  const s = {
    round: 0, phase: 'work', tool: 'kama', grams: 0, roundGrams: 0, health: 100, rain: false, demo: !!opts.demo,
    byKind: { shoka: 0, seika: 0, aki: 0, urame: 0 }, idealSum: 0, ideal: 0, load: 0, loadDrops: 0,
    tree: opts.tree || null, mul: opts.tree ? opts.tree.mul : 1,
    grooveV: 24, target: 3, stroke: null, groove: null, drops: [], smears: [], slits: [], issues: new Set(),
    time: 0, message: '', feedback: '', feedbackLevel: '', result: null, down: false, lastScrape: null, respawn: 0,
  };
  if (opts.tree) s.health = opts.tree.health; // 樹皮に古い傷がある木は、はじめから少し弱っている
  const R = () => ROUNDS[s.round];
  const dropCfg = () => DROP[kindOf(R())];

  // ---- 削った深さの格子 ----
  const colOf = (x) => Math.floor((x - SCRAPE.x0) / SCRAPE.cell);
  const rowOf = (v) => Math.floor((PATCH.vTop - v) / SCRAPE.cell);
  const depthAt = (x, v) => {
    const c = colOf(x), r = rowOf(v);
    if (c < 0 || c >= SC_COLS || r < 0 || r >= SC_ROWS) return 0;
    return depth[r * SC_COLS + c];
  };
  const frame = () => ({ x0: s.fx0, x1: s.fx1, v0: s.grooveV - FRAME.half, v1: s.grooveV + FRAME.half });
  const inFrame = (x, v) => { const f = frame(); return x >= f.x0 && x <= f.x1 && v >= f.v0 - 0.15 && v <= f.v1 + 0.15; };
  // 枠の中で、溝の高さの行がどれだけ削れているか（0〜1）
  const frameScraped = () => {
    const f = frame(); let n = 0, k = 0;
    for (let x = f.x0 + 0.125; x < f.x1; x += SCRAPE.cell) { n++; if (depthAt(x, s.grooveV) > 0) k++; }
    return n ? k / n : 0;
  };

  // 彫った溝：両端は刃が抜けて細くなる。上の縁は濃く、下の縁に光（DESIGN.md 9-4 の2）
  function carved(x0, x1, y, h, dark, inner) {
    const e = Math.min(10, (x1 - x0) / 3), t = y - h / 2, b = y + h / 2;
    const shape = () => { sctx.beginPath(); sctx.moveTo(x0, y); sctx.quadraticCurveTo(x0 + e * 0.4, t, x0 + e, t); sctx.lineTo(x1 - e, t); sctx.quadraticCurveTo(x1 - e * 0.4, t, x1, y); sctx.quadraticCurveTo(x1 - e * 0.4, b, x1 - e, b); sctx.lineTo(x0 + e, b); sctx.quadraticCurveTo(x0 + e * 0.4, b, x0, y); };
    sctx.save();
    sctx.fillStyle = inner; shape(); sctx.fill();
    sctx.save(); shape(); sctx.clip(); sctx.fillStyle = dark; sctx.fillRect(x0, t, x1 - x0, h * 0.6); sctx.restore();
    sctx.strokeStyle = '#EAD9B8'; sctx.lineWidth = 1.2; sctx.beginPath(); sctx.moveTo(x0 + e * 0.6, b + 0.6); sctx.lineTo(x1 - e * 0.6, b + 0.6); sctx.stroke();
    sctx.restore();
  }

  function drawOldScar(v, xs) {
    // xs：溝を彫った区間（[x0, x1] の並び）
    for (const [x0c, x1c] of xs) carved(pxX(x0c), pxX(x1c), pxY(v), 8, COL.oldScar, COL.oldCrust);
  }

  function setPhase(ph) { s.phase = ph; if (PHASE_TOOL[ph]) s.tool = PHASE_TOOL[ph]; } // 手順が進んだら道具も持ち替える

  function startRound() {
    const r = R();
    s.phase = 'work'; s.tool = 'kama';
    s.grooveV = r.v;
    const [a, b] = s.round === 0 ? FRAME.medate : nextFrame(s.prevSeg || FRAME.medate);
    s.fx0 = a; s.fx1 = b; s.target = b - a; s.prevSegAtStart = s.prevSeg;
    depth.fill(0);
    s.groove = null; s.stroke = null; s.drops = []; s.smears = []; s.slits = []; s.issues = new Set(); s.lastScrape = null;
    s.roundGrams = 0; s.result = null; s.feedback = ''; s.feedbackLevel = ''; s.load = 0; s.loadDrops = 0;
    s.healthAtStart = s.health;
    s.ideal = r.yield * (r.mesashi ? 1.18 : 1) * healthYield(s.health) * s.mul;
    const c = document.createElement('canvas'); c.width = PATCH.w; c.height = PATCH.h;
    c.getContext('2d').drawImage(scars, 0, 0); s._roundStart = c; // やり直し用に、回の頭の傷を控える
    const lead = s.rain ? '雨の中で掻きます。' : '';
    if (r.kind === 'medate') s.message = lead + 'これから掻く場所に、目印の短い傷を付けます。カマで、色の付いた枠のまわりの樹皮を削ってから、カンナに持ち替えて枠の中を彫ります。ゆっくり削るほど深く削れ、深く削った所ほど彫りやすくなります。';
    else s.message = lead + guide('horu',
      `前の溝より1cmほど長く彫ります（枠の長さ ${s.target.toFixed(1)}cm）。カマで樹皮を削り、カンナに持ち替えて、色の付いた枠の中を彫ります。カンナは、カマで削った所だけ彫れます。`,
      `カマで削って、枠の中を彫ります（${s.target.toFixed(1)}cm）。`);
  }

  function state() {
    const r = R();
    const canFinishScoop = (s.phase === 'sukuu' || s.phase === 'nijimu') && s.load === 0;
    const finishLabel = s.phase === 'mesashi' && s.slits.length ? '切り込みを終える' : canFinishScoop && s.phase === 'sukuu' ? 'すくい終える' : '';
    const need = s.phase === 'work' ? (frameScraped() < 0.5 ? 'kama' : 'kanna') : PHASE_TOOL[s.phase];
    return {
      season: r.season, seasonName: r.seasonName, title: r.nth ? `${r.name}　${r.nth}` : r.name,
      tools: r.mesashi ? ['kama', 'kanna', 'mesashi', 'hera'] : r.kind === 'medate' ? ['kama', 'kanna'] : ['kama', 'kanna', 'hera'],
      tool: s.tool, needTool: need, phase: s.phase, round: s.round,
      message: s.demo ? '' : s.message, feedback: s.feedback, feedbackLevel: s.feedbackLevel,
      action: finishLabel && !s.demo ? { label: finishLabel } : null,
      grams: s.grams, roundGrams: s.roundGrams, load: s.load, byKind: { ...s.byKind }, result: s.result, lastSpeed: s.lastSpeed,
      health: s.health, rain: s.rain, idealSum: s.idealSum, ideal: s.ideal, frameScraped: frameScraped(), frame: frame(),
      carrying: s.load > 0, demo: s.demo, tree: s.tree,
      simTime: s.time, // 場面の中で進んだ時間（秒）。画面のコマが遅いと実際の時計より遅れる（点検で待つのに使う）
    };
  }

  function setTool(t) {
    s.tool = t;
    if (s.feedbackLevel === 'tool') { s.feedback = ''; s.feedbackLevel = ''; }
  }

  function info(text, level = 'info') { s.feedback = text; s.feedbackLevel = level; }
  // 案内は、その場面に初めて来たときだけ詳しく、2回目からは「いま何をするか」の一行にする（2026-12-05 桜井スキルの見直し #227・#248）
  const taught = new Set();
  const guide = (key, full, short) => { if (taught.has(key)) return short; taught.add(key); return full; };

  // ---- 指の操作（p = {u, v}。幹の外なら null）。使った操作なら true を返す ----
  function pointer(type, p) {
    if (type === 'up') {
      s.down = false; s.lastScrape = null;
      if (s.stroke && s.stroke.kind === 'carve') finishCarve();
      s.stroke = null;
      return true;
    }
    if (!p) return false;
    const { u, v } = p;
    const x = xOfU(u);
    if (type === 'down') {
      if (s.phase === 'done' || u < PATCH.u0 || u > PATCH.u1) return false;
      s.down = true;
      if (s.phase === 'work') {
        if (s.tool === 'kama') { s.lastScrape = { x, v, t: now() }; scrapeAt(x, v, 0.7); return true; }
        if (s.tool === 'kanna') { s.stroke = { kind: 'carve', minX: x, maxX: x, lastX: x, t0: now(), cells: new Set(), warned: false }; carveTo(x, v); return true; }
        info('いまは、カマで削ってから、カンナで彫ります。', 'tool'); return true;
      }
      if (s.phase === 'mesashi') { if (s.tool !== 'mesashi') { info('いまは「メサシ」で切り込みを入れます。', 'tool'); return true; } slitAt(x, v); return true; }
      if (s.phase === 'nijimu' || s.phase === 'sukuu') {
        if (s.tool !== 'hera') { info('いまは「ヘラ」ですくいます。', 'tool'); return true; }
        s.stroke = { kind: 'hera', lastX: x, lastV: v }; heraAt(x, v); return true;
      }
      return true;
    }
    if (type === 'move' && s.down) {
      if (s.phase === 'work' && s.tool === 'kama' && s.lastScrape) scrapeTo(x, v);
      else if (s.phase === 'work' && s.stroke && s.stroke.kind === 'carve') carveTo(x, v);
      else if ((s.phase === 'nijimu' || s.phase === 'sukuu') && s.stroke && s.stroke.kind === 'hera') heraAt(x, v);
    }
    return true;
  }

  // ---- 削る（カマ）：動かす速さで深さが変わる ----
  function scrapeTo(x, v) {
    const from = s.lastScrape;
    const dt = Math.max(0.008, now() - from.t);
    const dist = Math.hypot(x - from.x, v - from.v);
    const speed = dist / dt;
    const d = scrapeDepthOf(speed);
    const n = Math.max(1, Math.ceil(dist / 0.2));
    for (let i = 1; i <= n; i++) scrapeAt(from.x + ((x - from.x) * i) / n, from.v + ((v - from.v) * i) / n, d);
    s.lastScrape = { x, v, t: now() };
    s.lastScrapeDepth = d;
  }
  function scrapeAt(x, v, d) {
    if (x < SCRAPE.x0 || x > SCRAPE.x1) { if (s.feedbackLevel !== 'area') info('削れるのは、幹の正面の範囲（点線の内側）です。', 'area'); return; }
    if (v < PATCH.vBottom + 0.3 || v > PATCH.vTop - 0.3) return;
    if (s.feedbackLevel === 'area') { s.feedback = ''; s.feedbackLevel = ''; }
    // 削った跡：深いほど明るく平らに（樹皮の下の色）、浅いほど筋が残る
    const px = pxX(x), py = pxY(v);
    sctx.save();
    sctx.fillStyle = d >= 1 ? 'rgba(201,178,140,0.95)' : d >= 0.7 ? 'rgba(176,153,118,0.92)' : 'rgba(150,130,104,0.75)';
    sctx.beginPath(); sctx.ellipse(px, py, 0.42 * PX_PER_CM, 0.3 * PX_PER_CM, 0, 0, Math.PI * 2); sctx.fill();
    sctx.strokeStyle = d >= 1 ? 'rgba(42,38,34,0.12)' : 'rgba(42,38,34,0.32)'; sctx.lineWidth = 1;
    const lines = d >= 1 ? 1 : d >= 0.7 ? 2 : 4;
    for (let i = 0; i < lines; i++) {
      const yy = py + (i - lines / 2) * 3 + rand(-1, 1);
      sctx.beginPath(); sctx.moveTo(px - 8, yy); sctx.lineTo(px + 8, yy + rand(-1, 1)); sctx.stroke();
    }
    sctx.restore();
    let fresh = false;
    const c0 = colOf(x - 0.35), c1 = colOf(x + 0.35), r0 = rowOf(v + 0.25), r1 = rowOf(v - 0.25);
    for (let r = Math.max(0, r0); r <= Math.min(SC_ROWS - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(SC_COLS - 1, c1); c++) {
      const k = r * SC_COLS + c;
      if (depth[k] < d) { if (depth[k] === 0) fresh = true; depth[k] = d; }
    }
    if (fresh) sfx('kama', d);
  }

  // ---- 彫る（カンナ）：枠の中で、削った所だけ彫れる ----
  function carveTo(x, v) {
    const st = s.stroke;
    const from = st.lastX;
    st.minX = Math.min(st.minX, x); st.maxX = Math.max(st.maxX, x);
    st.lastX = x;
    if (Math.abs(v - s.grooveV) > FRAME.half + 0.5) { if (!st.warned) { info('色の付いた枠の中を、横になぞって彫ります。'); st.warned = true; } return; }
    const n = Math.max(1, Math.ceil(Math.abs(x - from) / 0.1));
    let any = false;
    for (let i = 0; i <= n; i++) {
      const xx = from + ((x - from) * i) / n;
      if (!inFrame(xx, s.grooveV)) continue;
      const d = depthAt(xx, s.grooveV);
      if (d <= 0) { if (!st.warned) { info('カマで削っていない所は、彫れません。先にカマで削ります。'); st.warned = true; } continue; }
      const c = colOf(xx);
      if (!st.cells.has(c)) { st.cells.add(c); any = true; }
    }
    if (any) {
      sfx('kanna-step');
      const y = pxY(s.grooveV);
      sctx.save(); sctx.strokeStyle = COL.groove; sctx.lineWidth = 3.5; sctx.lineCap = 'butt';
      for (const c of st.cells) { const cx = SCRAPE.x0 + (c + 0.5) * SCRAPE.cell; sctx.beginPath(); sctx.moveTo(pxX(cx - 0.13), y); sctx.lineTo(pxX(cx + 0.13), y); sctx.stroke(); }
      sctx.restore();
    }
  }

  // 彫った升目を、つながった区間の並びにする
  const segmentsOf = (cells) => {
    const cs = [...cells].sort((a, b) => a - b), out = [];
    for (const c of cs) {
      const x0 = SCRAPE.x0 + c * SCRAPE.cell, x1 = x0 + SCRAPE.cell;
      if (out.length && Math.abs(out[out.length - 1][1] - x0) < 1e-6) out[out.length - 1][1] = x1; else out.push([x0, x1]);
    }
    return out;
  };

  function finishCarve() {
    const st = s.stroke, r = R();
    const len = st.cells.size * SCRAPE.cell;
    if (len < 0.75) {
      if (!st.warned) info('短すぎて溝になりませんでした。色の付いた枠の中の、削った所を横になぞってください。');
      return;
    }
    const segs = segmentsOf(st.cells);
    s.prevSeg = [segs[0][0], segs[segs.length - 1][1]]; // 次の回の枠は、この溝から決める
    const avgScrape = [...st.cells].reduce((a, c) => a + depthAt(SCRAPE.x0 + (c + 0.5) * SCRAPE.cell, s.grooveV), 0) / st.cells.size;
    if (r.kind === 'medate') {
      s.groove = { segs, v: s.grooveV, len };
      sfx('kanna', 'good');
      finishRound();
      return;
    }
    const dur = Math.max(0.05, now() - st.t0);
    const speed = (st.maxX - st.minX) / dur; // cm/秒。ゆっくり＝深く、速い＝浅い
    s.lastSpeed = speed;
    const [lo, hi] = carveWindow(avgScrape);
    let dep, depthF;
    if (speed > hi) { dep = 'shallow'; depthF = 0.4; }
    else if (speed < lo) { dep = 'deep'; depthF = 1.25; }
    else { dep = 'good'; depthF = 1; }
    sfx('kanna', dep);
    const lenF = Math.max(0.3, Math.min(1.1, len / s.target));
    const before = s.health;
    s.health = Math.max(10, s.health - HEALTH[dep] - (s.rain ? HEALTH.rain : 0));
    s.groove = { segs, v: s.grooveV, len, depth: dep, avgScrape, base: r.yield * depthF * lenF * healthYield(before) * s.mul, flow: 1 };
    if (dep !== 'good') s.issues.add(dep);
    if (s.rain) s.issues.add('rain');
    if (avgScrape < 0.55) s.issues.add('kezuri');
    if (len < s.target * 0.7) s.issues.add('short');
    const y = pxY(s.grooveV);
    for (const [x0, x1] of segs) carved(pxX(x0), pxX(x1), y, dep === 'shallow' ? 5 : dep === 'deep' ? 10 : 7, COL.groove, COL.grooveLip);

    // 手応えの文は短い一言に（#227）
    const lenText = len < s.target * 0.7 ? '溝が短め。' : '';
    const kezuriText = avgScrape < 0.55 ? '削りが浅く、カンナが引っかかった。' : avgScrape >= 0.85 ? 'カンナがすっと入った。' : '';
    if (dep === 'shallow') info(lenText + kezuriText + '浅い溝。漆は少なめ。', 'warn');
    else if (dep === 'deep') info(lenText + kezuriText + '深い溝。多く出るが、木が弱る。', 'danger');
    else info(lenText + kezuriText + 'ちょうどよい深さ。', lenText ? 'warn' : 'good');
    if (s.rain) { s.feedback += '雨の中で掻いたため、木が弱りました。'; s.feedbackLevel = 'danger'; }

    if (r.mesashi) {
      setPhase('mesashi');
      s.message = guide('mesashi', 'メサシ（カンナの尖った刃）で、溝の中に小さな切り込みを入れます。溝を指で軽く押すと、そこに切り込みが入ります。3\u2060〜\u20604か所が目安です。', '溝を押して、切り込みを3\u2060〜\u20604か所入れます。');
    } else startNijimu();
  }

  // ---- 切り込み（メサシ） ----
  const onGroove = (x) => s.groove && s.groove.segs.some(([a, b]) => x >= a - 0.3 && x <= b + 0.3);
  function slitAt(x, v) {
    const g = s.groove;
    if (Math.abs(v - g.v) > 0.9 || !onGroove(x)) { info('溝の上を押してください。'); return; }
    if (s.slits.some((sx) => Math.abs(sx - x) < 0.35)) return;
    s.slits.push(x);
    sfx('mesashi');
    const y = pxY(g.v);
    sctx.save(); sctx.strokeStyle = COL.groove; sctx.lineWidth = 2.2; sctx.lineCap = 'round';
    sctx.beginPath(); sctx.moveTo(pxX(x), y - 6); sctx.lineTo(pxX(x), y + 7); sctx.stroke(); sctx.restore();
    const n = s.slits.length;
    if (n <= 3) info(`切り込み　${n}か所`, n === 3 ? 'good' : 'info');
    else if (n === 4) info('切り込み　4か所。これで十分です。', 'good');
    else info(`切り込み　${n}か所。切りすぎです。漆が流れすぎて、下へこぼれてしまいます。`, 'danger');
  }

  function startNijimu() {
    const g = s.groove, n = s.slits.length;
    g.flow = 1 + 0.06 * Math.min(n, 4) - (n > 4 ? 0.14 * (n - 4) : 0);
    g.spill = n > 4;
    if (g.spill) { s.health = Math.max(10, s.health - HEALTH.spill); s.issues.add('spill'); }
    spawnDrops();
    setPhase('nijimu');
    const k = kindOf(R());
    // 季節ごとの「いまどうすくうか」は一行で。詳しい季節の説明は回の結果の画面に出す
    const now = { shoka: '乾きが早いので、満ちたらすぐすくいます。', seika: '量が多いので、こぼれる前にすくいます。', aki: 'にじむのが遅いので、満ちるのを待ってすくいます。', urame: 'ゆっくりにじむので、満ちるのを待ってすくいます。' }[k];
    s.message = guide('sukuu', '乳白色の漆がにじんできます。' + now + 'すくった漆はヘラに載ります。左下のタカッポ（漆をためる筒）まで運ぶと、たまります。', now + 'タカッポへ運びます。');
  }

  // ---- にじむ：彫った区間に沿って雫を出す ----
  function spawnDrops() {
    const g = s.groove, cfg = dropCfg();
    const total = g.base * Math.max(0.3, g.flow);
    const n = Math.max(3, Math.round((g.len / 0.42) * cfg.nMul));
    const slow = (g.depth === 'shallow' ? 1.8 : 1) * cfg.slow;
    // 区間の長さに比例して雫を配る
    const xs = [];
    for (let i = 0; i < n; i++) {
      let t = ((i + 0.5) / n) * g.len;
      for (const [a, b] of g.segs) { if (t <= b - a) { xs.push(a + t); break; } t -= b - a; }
    }
    s.drops = xs.map((x0) => ({
      x: x0 + rand(-0.06, 0.06), v: g.v - 0.16 + rand(-0.04, 0.03),
      maxR: rand(0.16, 0.26) * (g.depth === 'shallow' ? 0.6 : g.depth === 'deep' ? 1.15 : 1) * (cfg.nMul > 1 ? 0.9 : 1),
      delay: rand(0.2, 2.6) * slow, grow: rand(2.2, 3.2) * slow, age: 0,
      vol: total / n, sag: g.spill ? rand(0.5, 1.0) : 0, slide: 0, taken: false, lost: false,
    }));
  }

  const dropR = (d) => d.maxR * Math.max(0, Math.min(1, (d.age - d.delay) / d.grow));
  const dropBrown = (d) => { const c = dropCfg(); return Math.max(0, Math.min(1, (d.age - d.delay - d.grow - c.brownAt) / c.brownDur)); };
  const dropV = (d) => d.v - d.sag * Math.min(1, Math.max(0, (d.age - d.delay) / d.grow)) - d.slide;

  // ---- すくう（ヘラ）：すくった漆はヘラに載る ----
  function heraAt(x, v) {
    if (s.phase === 'nijimu') setPhase('sukuu');
    const st = s.stroke;
    if (st) { s.smears.push({ x0: st.lastX, v0: st.lastV, x1: x, v1: v, life: 1 }); st.lastX = x; st.lastV = v; }
    let got = 0, browns = 0, cnt = 0;
    for (const d of s.drops) {
      if (d.taken || d.lost) continue;
      const r = dropR(d);
      if (r <= 0.02) continue;
      if (Math.abs(d.x - x) < 0.5 && Math.abs(dropV(d) - v) < 0.65) {
        d.taken = true;
        const b = dropBrown(d);
        got += d.vol * (r / d.maxR) * (1 - 0.65 * b);
        browns += b; cnt++;
      }
    }
    if (got > 0) {
      s.load += got; s.loadDrops += cnt;
      s.brownSum = (s.brownSum || 0) + browns; s.brownCnt = (s.brownCnt || 0) + cnt;
      sfx('drop', cnt);
      if (!s.demo) info(`ヘラに漆が載りました。タカッポまで運んで入れます。`, 'info');
    }
  }

  // タカッポに入れる（main.js が、ヘラを筒の上へ運んだときに呼ぶ）。ここで量を数える
  function store() {
    if (s.load <= 0) return 0;
    const g = s.load;
    s.grams += g; s.roundGrams += g; s.byKind[kindOf(R())] += g;
    s.load = 0; s.loadDrops = 0;
    sfx('store');
    if (!s.demo) info(`タカッポに ${g.toFixed(1)} g 入りました。`, 'good');
    checkEnd();
    return g;
  }

  function checkEnd() {
    if (s.phase !== 'sukuu' && s.phase !== 'nijimu') return;
    if (s.load > 0) return;
    if (s.drops.length && s.drops.every((d) => d.taken || d.lost)) {
      if (s.demo) { s.respawn = 1.2; return; }
      finishRound();
    }
  }

  // ---- 1回の評価と、職人の一言 ----
  function judge() {
    const r = R();
    if (r.kind === 'medate') return null;
    const ratio = s.ideal > 0 ? s.roundGrams / s.ideal : 0;
    const late = (s.brownCnt ? s.brownSum / s.brownCnt : 0) > 0.35;
    const lost = s.drops.filter((d) => d.lost).length;
    let rank = ratio >= 0.9 ? '見事' : ratio >= 0.7 ? '上々' : ratio >= 0.45 ? 'まずまず' : 'もう一息';
    let word;
    if (s.issues.has('rain')) word = '雨の日は休むもんだ。木をいたわれ。';
    else if (s.issues.has('deep')) word = '欲張ったな。今日は多く採れたが、木が弱った。';
    else if (s.issues.has('spill')) word = '切り込みすぎだ。流れた漆は戻らない。';
    else if (lost >= 2) word = '流れ落ちたぶんがもったいない。盛夏は手早くすくう。';
    else if (late) word = '待ちすぎだ。漆が固まりかけている。';
    else if (s.issues.has('kezuri')) word = '削りが浅い。カマはゆっくり、深めに当てると、カンナが素直に入る。';
    else if (s.issues.has('shallow')) word = '浅い。木はいたわれたが、もう少し刃を入れていい。';
    else if (s.issues.has('short')) word = '溝が短い。傷は回ごとに1cmずつ長くして、片側を斜めにそろえる。';
    else if (ratio >= 0.9) word = 'いい掻きだ。その調子で回っていこう。';
    else word = '悪くない。もう少し満ちるのを待ってもいい。';
    // 評価は「採れた量」と「木へのいたわり」の2つに分けて見せる（量で褒めて、木のことで叱る食い違いを無くす。2026-12-05 桜井スキルの見直し #095）
    const care = s.issues.has('deep') || s.issues.has('rain') ? { label: '傷めた', level: 'danger' } : s.issues.has('spill') ? { label: 'やや傷めた', level: 'warn' } : { label: 'いたわった', level: 'good' };
    return { rank, word, ratio, lost, late, care };
  }

  function finishRound(forced) {
    const r = R();
    setPhase('done');
    const wasted = s.drops.filter((d) => !d.taken && !d.lost).length;
    const lost = s.drops.filter((d) => d.lost).length;
    s.idealSum += s.ideal;
    s.result = {
      kind: r.kind, grams: s.roundGrams, total: s.grams, health: s.health, healthDrop: s.healthAtStart - s.health,
      quality: r.kind === 'medate' ? '' : QUALITY[kindOf(r)],
      note: [wasted && forced ? `すくい残した雫が${wasted}つありました。` : '', lost ? `流れ落ちた雫が${lost}つありました。` : ''].filter(Boolean).join(''),
      judge: judge(), rain: s.rain,
    };
    s.message = `${r.name}${r.nth ? 'の' + r.nth : ''}が終わりました。`;
  }

  function action() {
    if (s.phase === 'mesashi' && s.slits.length) startNijimu();
    else if ((s.phase === 'sukuu' || s.phase === 'nijimu') && s.load === 0) finishRound(true);
  }

  function nextRound(o = {}) {
    if (s.groove) drawOldScar(s.groove.v, s.groove.segs);
    s.round = Math.min(s.round + 1, ROUNDS.length - 1);
    s.rain = !!o.rain;
    s.brownSum = 0; s.brownCnt = 0;
    startRound();
  }

  // ---- 途中から再開するための保存と復元 ----
  function snapshot() {
    return { round: s.round, grams: s.grams, byKind: { ...s.byKind }, health: s.health, idealSum: s.idealSum, rain: s.rain, prevSeg: s.prevSeg, tree: s.tree, scars: scars.toDataURL('image/png') };
  }
  async function restore(snap) {
    sctx.clearRect(0, 0, PATCH.w, PATCH.h);
    // 保存データの絵は、この体験が書き出した PNG の形式だけ読み込む（書き換えられた保存データへの備え）
    if (snap && typeof snap.scars === 'string' && snap.scars.startsWith('data:image/png;base64,')) {
      await new Promise((ok) => { const i = new Image(); i.onload = () => { sctx.drawImage(i, 0, 0); ok(); }; i.onerror = ok; i.src = snap.scars; });
    }
    s.round = snap ? snap.round : 0;
    s.grams = snap ? snap.grams : 0;
    s.byKind = snap ? { ...snap.byKind } : { shoka: 0, seika: 0, aki: 0, urame: 0 };
    s.health = snap && snap.health != null ? snap.health : 100;
    s.idealSum = snap && snap.idealSum != null ? snap.idealSum : 0;
    s.rain = !!(snap && snap.rain);
    s.prevSeg = snap && snap.prevSeg ? snap.prevSeg : null;
    s.tree = snap && snap.tree && typeof snap.tree.mul === 'number' ? snap.tree : null;
    s.mul = s.tree ? Math.max(0.5, Math.min(1.5, s.tree.mul)) : 1;
    startRound();
  }

  // ---- 練習：選んだ回から始める（それより前の回の傷は、ちょうどよく掻いた形で描いておく） ----
  function practiceAt(round) {
    sctx.clearRect(0, 0, PATCH.w, PATCH.h);
    let seg = FRAME.medate;
    for (let i = 0; i < round; i++) { if (i > 0) seg = nextFrame(seg); drawOldScar(ROUNDS[i].v, [seg]); }
    s.prevSeg = round > 0 ? seg : null;
    s.round = round; s.grams = 0; s.byKind = { shoka: 0, seika: 0, aki: 0, urame: 0 }; s.health = 100; s.idealSum = 0; s.rain = false;
    startRound();
  }

  // ---- 「はじめに」の見本：溝から雫がにじみ、ヘラですくってタカッポへ運べる（何度でも） ----
  function startDemo() {
    drawOldScar(24, [[-0.75, 1.75]]); // 右端は次の溝とそろえる
    s.round = 1; startRound();
    s.groove = { segs: [[-1.75, 1.75]], v: 24.5, len: 3.5, depth: 'good', base: 3, flow: 1 };
    drawOldScar(24.5, s.groove.segs);
    spawnDrops(); setPhase('nijimu');
  }

  // ---- 毎コマの更新と描画 ----
  function update(dt) {
    s.time += dt;
    const cfg = dropCfg();
    for (const d of s.drops) {
      d.age += dt;
      if (cfg.slide && !d.taken && !d.lost && d.age > d.delay + d.grow + 0.6) {
        d.slide += cfg.slide * dt;
        if (d.slide > SLIDE_LOST) { d.lost = true; sfx('lost'); checkEnd(); }
      }
    }
    if (s.respawn > 0) { s.respawn -= dt; if (s.respawn <= 0) { spawnDrops(); setPhase('nijimu'); } }
    for (const m of s.smears) m.life -= dt * 0.6;
    s.smears = s.smears.filter((m) => m.life > 0);
    draw();
  }

  function draw() {
    pctx.clearRect(0, 0, PATCH.w, PATCH.h);
    drawGlow(); pctx.drawImage(scars, 0, 0); drawGuide(pctx); drawDrops();
    const gk = [s.phase, s.tool, s.fx0, s.grooveV, s.smears.length ? Math.floor(s.time * 12) : ''].join();
    if (guide3d && gk !== guideKey) { guideKey = gk; const g = guide3d.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, guide3d.width, guide3d.height); g.setTransform(GUIDE_K, 0, 0, GUIDE_K, 0, 0); drawGuide(g); } // 立体では、案内だけを別の絵にして重ねる
  }

  function drawGlow() {
    {
      // その日に掻く所のまわりを、ほのかに明るくする（触る所を一目で分かるように。2026-12-05 桜井スキルの見直し #030）
      const f = frame(), fx = (pxX(f.x0) + pxX(f.x1)) / 2, fy = (pxY(f.v0) + pxY(f.v1)) / 2;
      const rx = Math.max(60, (pxX(f.x1) - pxX(f.x0)) * 0.75), ry = rx * 0.45;
      pctx.save(); pctx.translate(fx, fy); pctx.scale(1, ry / rx);
      const g = pctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(241,235,221,0.3)'); g.addColorStop(0.6, 'rgba(241,235,221,0.14)'); g.addColorStop(1, 'rgba(241,235,221,0)');
      pctx.fillStyle = g; pctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      pctx.restore();
    }
  }

  function drawGuide(pctx) {
    if (s.phase === 'work') {
      // 削れる範囲（点線）
      pctx.save(); pctx.setLineDash([5, 6]); pctx.strokeStyle = 'rgba(241,235,221,0.85)'; pctx.lineWidth = 1.6;
      for (const x of [SCRAPE.x0, SCRAPE.x1]) { pctx.beginPath(); pctx.moveTo(pxX(x), 0); pctx.lineTo(pxX(x), PATCH.h); pctx.stroke(); }
      if (s.tool === 'kama') { pctx.setLineDash([]); pctx.fillStyle = 'rgba(241,235,221,0.95)'; pctx.font = "700 13px 'Zen Kaku Gothic New', sans-serif"; pctx.textAlign = 'left'; pctx.textBaseline = 'top'; const lw = pctx.measureText('削れる範囲').width; pctx.fillStyle = '#2A2622'; pctx.fillRect(pxX(SCRAPE.x0), 0, lw + 12, 20); pctx.fillStyle = '#F1EBDD'; pctx.fillText('削れる範囲', pxX(SCRAPE.x0) + 6, 3); } // 点線の意味を書く
      pctx.restore();
      // その日に彫れる枠（飴色）
      const f = frame();
      pctx.save();
      pctx.fillStyle = COL.frameFill; pctx.fillRect(pxX(f.x0), pxY(f.v1), pxX(f.x1) - pxX(f.x0), pxY(f.v0) - pxY(f.v1));
      pctx.strokeStyle = COL.frame; pctx.lineWidth = 3; pctx.setLineDash([9, 3]);
      pctx.strokeRect(pxX(f.x0), pxY(f.v1), pxX(f.x1) - pxX(f.x0), pxY(f.v0) - pxY(f.v1));
      pctx.restore();
    }
    pctx.save(); pctx.lineCap = 'round';
    for (const m of s.smears) {
      pctx.strokeStyle = `rgba(241,235,221,${0.35 * m.life})`; pctx.lineWidth = 6;
      pctx.beginPath(); pctx.moveTo(pxX(m.x0), pxY(m.v0)); pctx.lineTo(pxX(m.x1), pxY(m.v1)); pctx.stroke();
    }
    pctx.restore();
  }

  function drawDrops() {
    for (const d of s.drops) {
      if (d.taken || d.lost) continue;
      const r = dropR(d) * PX_PER_CM;
      if (r <= 0.3) continue;
      const c = mix(COL.nama, COL.katsu, dropBrown(d));
      const cx = pxX(d.x), cy = pxY(dropV(d));
      pctx.save();
      pctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      if (cy - pxY(d.v) > 1) pctx.fillRect(cx - r * 0.4, pxY(d.v), r * 0.8, cy - pxY(d.v));
      pctx.beginPath(); pctx.ellipse(cx, cy, r, r * 1.12, 0, 0, Math.PI * 2); pctx.fill();
      pctx.strokeStyle = 'rgba(42,38,34,0.35)'; pctx.lineWidth = 1; pctx.stroke();
      pctx.fillStyle = 'rgba(255,255,255,0.75)';
      pctx.beginPath(); pctx.ellipse(cx - r * 0.35, cy - r * 0.4, r * 0.28, r * 0.18, -0.6, 0, Math.PI * 2); pctx.fill();
      pctx.restore();
    }
  }

  if (opts.demo) startDemo(); else startRound();
  return {
    patch, state, setTool, pointer, update, action, nextRound, snapshot, restore, store, practiceAt,
    world: () => ({
      kind: 'trunk', patch, focusV: s.grooveV + 0.3, rain: s.rain, scars, down: s.down, tool: s.tool, load: s.load, newV: s.grooveV, guideKey,
      guide: () => { if (!guide3d) { guide3d = document.createElement('canvas'); guide3d.width = PATCH.w * GUIDE_K; guide3d.height = PATCH.h * GUIDE_K; draw(); } return guide3d; },
      drops: () => s.drops.filter((d) => !d.taken && !d.lost).map((d) => ({ x: d.x, v: dropV(d), v0: d.v, r: dropR(d), brown: dropBrown(d) })),
    }),
    // 点検用：雫の位置（cm）・いまの高さ・大きさ。画面の動きには使わない
    debugDrops: () => s.drops.map((d) => ({ x: +d.x.toFixed(2), v: +dropV(d).toFixed(2), r: +dropR(d).toFixed(3), taken: !!d.taken, lost: !!d.lost })),
    redoRound() {
      s.grams -= s.roundGrams; s.byKind[kindOf(R())] -= s.roundGrams;
      s.health = s.healthAtStart; s.idealSum -= s.ideal; s.prevSeg = s.prevSegAtStart;
      s.brownSum = 0; s.brownCnt = 0;
      if (s._roundStart) { sctx.clearRect(0, 0, PATCH.w, PATCH.h); sctx.drawImage(s._roundStart, 0, 0); }
      startRound();
    },
  };
}
