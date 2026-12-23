// 画面の枠：章の進行、途中からの再開、道具の持ち替え、案内の文、2D／3D の切り替え、音、結果
import { createKaki, KIND_NAME, ROUNDS, PATCH } from './kaki.js';
import { createErabu, createBassai, createMebuki } from './scenes.js';
import { createView2D } from './view2d.js';
import { createOto } from './oto.js';

const $ = (id) => document.getElementById(id);
const load = (src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src; });
const SAVE_KEY = 'urushi-taiken-v1';
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 章（体験の流れ 0〜9章）
const CHAPTERS = ['はじめに', '木を選ぶ', '目立て', '初辺', '盛辺', '末辺', '裏目掻き', '伐採', '芽吹き', '結果'];
const chapterOfRound = (r) => (r === 0 ? 2 : r <= 2 ? 3 : r <= 4 ? 4 : r <= 6 ? 5 : 6);
const RAIN_AFTER_ROUND = 2; // 6回のあいだに一度、雨の日を入れる（初辺の二回目のあと）
// 職人がこの体験と同じ回数を、木を弱らせずに掻いたときの目安（kaki.js の yield と、メサシの増え方から）
const IDEAL_FULL = ROUNDS.reduce((a, r) => a + r.yield * (r.mesashi ? 1.18 : 1), 0);

const TOOL_DEF = {
  kama: { name: 'カマ', sub: '削る', svg: '<path d="M5 43 L23 25" stroke="currentColor" stroke-width="5.5" fill="none"/><path d="M20 25 C21 11 32 3 46 6 C37 9 31 17 30 28 L25 30 Z" fill="currentColor" stroke="none"/>' },
  kanna: { name: 'カンナ', sub: '彫る', svg: '<path d="M5 43 L23 25" stroke="currentColor" stroke-width="5.5" fill="none"/><path d="M22 26 L28 20 C27 11 31 6 36 6 C42 6 43 13 38 15" stroke="currentColor" stroke-width="3.2" fill="none" /><path d="M25 20 L29 17 L46 27 L27 26 Z" fill="currentColor" stroke="none" opacity="0.3"/>' },
  mesashi: { name: 'メサシ', sub: '切り込む', svg: '<path d="M5 43 L23 25" stroke="currentColor" stroke-width="5.5" fill="none"/><path d="M22 26 L28 20 C27 11 31 6 36 6 C42 6 43 13 38 15" stroke="currentColor" stroke-width="3.2" fill="none" opacity="0.3"/><path d="M25 20 L29 17 L46 27 L27 26 Z" fill="currentColor" stroke="none" />' },
  hera: { name: 'ヘラ', sub: 'すくう', svg: '<path d="M5 43 L23 25" stroke="currentColor" stroke-width="5.5" fill="none"/><path d="M21 24 L36 9 L45 8 L46 12 L39 13 L26 29 Z" fill="currentColor" stroke="none"/>' },
  saw: { name: 'チェンソー', sub: '押さえて切る', svg: '<path d="M4 18 H24 V32 H4 Z" fill="currentColor" stroke="none"/><path d="M8 18 V11 H20 V18" fill="none" stroke="currentColor" stroke-width="3"/><path d="M24 22 H43 L46 25 L43 28 H24 Z" fill="currentColor" stroke="none"/>' },
  te: { name: '手', sub: '押して確かめる', svg: '<path d="M15 44 V32 L8 24 C6 21 10 18 13 21 L17 25 V10 C17 6 22 6 22 10 V6 C22 2 27 2 27 6 V9 C27 5 32 5 32 9 V13 C32 10 37 10 37 14 V32 C37 38 34 40 34 44 Z" fill="currentColor" stroke="none"/>' },
  tape: { name: 'テープ', sub: '目印を巻く', svg: '<path fill-rule="evenodd" d="M22 8 A15 15 0 1 1 21.9 8 Z M22 17 A6 6 0 1 0 22.1 17 Z" fill="currentColor" stroke="none"/><path d="M22 34 H44 V38 H22 Z" fill="currentColor" stroke="none"/>' },
};

// マウスで使う画面では「指で」を「マウスで」に言い換える（DESIGN.md 9-7 の6）
const MOUSE = matchMedia('(hover: hover) and (pointer: fine)').matches;
const say = (t) => (MOUSE && t ? t.replace('幹の左側に指を当てたまま押さえると', '幹の左側をマウスで押し続けると').replaceAll('指で', 'マウスで').replaceAll('叩くと', 'クリックすると') : t);
$('introTry').textContent = say($('introTry').textContent);

const oto = createOto();
const sfx = (name, arg) => oto.play(name, arg);
let view = null, view2d = null, view3d = null, mode = '2d';
let chapter = 0, scene = null, kaki = null, mebukiResult = null;
const emptyTotals = () => ({ grams: 0, byKind: { shoka: 0, seika: 0, aki: 0, urame: 0 }, health: 100, idealSum: 0 });
let totals = emptyTotals();
let mainSheet = null, shownResultRound = -1, rainWeather = false;
// 練習（メニューから選んだ場面）。一年の通しの記録には入れず、保存もしない
let practice = null, scene0State = null;
const PRACTICE = [
  { id: 'erabu', label: '木を選ぶ', season: '初夏' },
  { id: 'medate', label: '目立て', season: '初夏', round: 0 },
  { id: 'shohen', label: '初辺', season: '初夏', round: 1 },
  { id: 'sakari', label: '盛辺', season: '盛夏', round: 3 },
  { id: 'suehen', label: '末辺', season: '秋', round: 5 },
  { id: 'urame', label: '裏目掻き', season: '秋', round: 7 },
  { id: 'bassai', label: '伐採', season: '冬' },
  { id: 'mebuki', label: '芽吹き', season: '春' },
];

// ---------- 保存と再開 ----------
function save(data) { if (practice) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, mode, at: Date.now() })); } catch (e) { /* 保存できない環境では再開なしで続ける */ } }
function readSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* なにもしない */ } }
function saveKaki() { save({ chapter: chapterOfRound(kaki.state().round), kaki: kaki.snapshot() }); }

// ---------- 場面の効果（揺れ・雪煙・雨） ----------
const fx = $('fx'), fctx = fx.getContext('2d');
let puffs = [], rainLines = [];
function shake() {
  if (REDUCED) return;
  $('stage').animate([
    { transform: 'translate(0,0)' }, { transform: 'translate(-7px,5px)' }, { transform: 'translate(6px,-4px)' },
    { transform: 'translate(-4px,3px)' }, { transform: 'translate(2px,-1px)' }, { transform: 'translate(0,0)' },
  ], { duration: 400, easing: 'ease-out' });
  // 雪煙：場面の下の左寄り（木が倒れた側）から
  const W = fx.clientWidth, H = fx.clientHeight;
  for (let i = 0; i < 26; i++) puffs.push({ x: W * (0.15 + Math.random() * 0.5), y: H * (0.68 + Math.random() * 0.12), r: 6 + Math.random() * 14, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 50, life: 1 });
}
function drawFx(dt, raining) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = fx.clientWidth, H = fx.clientHeight;
  if (fx.width !== Math.round(W * dpr) || fx.height !== Math.round(H * dpr)) { fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr); } // 幅か高さが変わったら作り直す
  fctx.setTransform(dpr, 0, 0, dpr, 0, 0); fctx.clearRect(0, 0, W, H);
  if (raining) {
    while (rainLines.length < 70) rainLines.push({ x: Math.random() * W, y: Math.random() * H, l: 10 + Math.random() * 14 });
    fctx.strokeStyle = 'rgba(241,235,221,0.5)'; fctx.lineWidth = 1;
    fctx.beginPath();
    for (const r of rainLines) {
      if (!REDUCED) { r.y += 420 * dt; r.x -= 40 * dt; if (r.y > H) { r.y = -r.l; r.x = Math.random() * W; } }
      fctx.moveTo(r.x, r.y); fctx.lineTo(r.x - r.l * 0.1, r.y + r.l);
    }
    fctx.stroke();
  } else rainLines = [];
  const cst = scene0State;
  if (cst && cst.carrying && ptr && scene && scene.store && mode !== '3d') { // 漆掻きの場面だけ（立体では、立体のヘラに載せて見せる）
    // 運んでいる漆：指の先に、ヘラと乳白の雫を描く
    const r = 5 + Math.min(10, cst.load * 3);
    fctx.strokeStyle = '#6E6358'; fctx.lineWidth = 3; fctx.lineCap = 'round';
    fctx.beginPath(); fctx.moveTo(ptr.x + 14 - r, ptr.y - 18 + r * 0.6); fctx.lineTo(ptr.x - 6, ptr.y + 6); fctx.stroke();
    fctx.fillStyle = '#F1EBDD'; fctx.strokeStyle = 'rgba(42,38,34,0.5)'; fctx.lineWidth = 1;
    fctx.beginPath(); fctx.ellipse(ptr.x + 14, ptr.y - 18, r, r * 0.8, 0, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
  }
  for (const p of puffs) {
    p.life -= dt * 0.8; p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 0.97;
    fctx.fillStyle = `rgba(243,242,238,${Math.max(0, p.life) * 0.85})`;
    fctx.beginPath(); fctx.arc(p.x, p.y, p.r * (1.6 - p.life * 0.6), 0, Math.PI * 2); fctx.fill();
  }
  puffs = puffs.filter((p) => p.life > 0);
}

// ---------- 章の進行 ----------
async function startChapter(ch, saved) {
  chapter = ch; mainSheet = null; shownResultRound = -1; rainWeather = false; practice = null;
  if (view3d) view3d.resetAll();
  if (ch === 1) { scene = createErabu({ sfx }); save({ chapter: 1 }); }
  else if (ch >= 2 && ch <= 6) {
    kaki = createKaki({ sfx, tree: saved && saved.tree ? saved.tree : null });
    if (saved && saved.kaki) await kaki.restore(saved.kaki);
    scene = kaki;
    saveKaki();
  } else if (ch === 7) { if (saved && saved.totals) totals = saved.totals; scene = createBassai({ sfx, saw: (v) => oto.saw(v), shake }); save({ chapter: 7, totals }); }
  else if (ch === 8) { if (saved && saved.totals) totals = saved.totals; scene = createMebuki({ sfx }); save({ chapter: 8, totals }); }
  else if (ch === 9) { if (saved && saved.totals) totals = saved.totals; if (saved && saved.mebuki) mebukiResult = saved.mebuki; showKekka(); save({ chapter: 9, totals, mebuki: mebukiResult }); }
  lastUi = '';
}

function nextChapter() {
  if (practice) { practiceEnd(); return; }
  if (chapter === 1) startChapter(2, { tree: scene.chosen ? scene.chosen() : null });
  else if (chapter === 6) { const st = kaki.state(); totals = { grams: st.grams, byKind: st.byKind, health: st.health, idealSum: st.idealSum, tree: st.tree, scars: kaki.snapshot().scars }; startChapter(7); } // 傷の絵は、最後の結果画面で見せるために持ち越す
  else if (chapter === 7) startChapter(8);
  else if (chapter === 8) { mebukiResult = scene.result ? scene.result() : null; startChapter(9); }
}

function kakiNext(opt = {}) {
  const r = kaki.state().round;
  mainSheet = null; rainWeather = false;
  if (practice) { kaki.nextRound(); if (view3d) view3d.front(); return; }
  if (r >= 7) { nextChapter(); return; }
  kaki.nextRound(opt);
  chapter = chapterOfRound(kaki.state().round);
  if (view3d) view3d.front();
  saveKaki();
}

// 漆掻きの1回が終わったときの結果（評価・職人の一言・量・木の元気）
// 回の結果の画面で、毎回同じ説明（季節の性質・四日山）は最初の1回だけ出す（2026-12-05 桜井スキルの見直し #248・#209）
const shownOnce = new Set();
const once = (text) => { if (!text || shownOnce.has(text)) return ''; shownOnce.add(text); return text; };

function kakiResultSheet(st) {
  const r = st.result, round = st.round;
  const redo = { label: 'この回をやり直す', fn: () => { mainSheet = null; kaki.redoRound(); } };
  if (r.kind === 'medate' && practice) {
    return {
      head: '目立てができました（練習）', lines: ['目立ては、これから掻く場所の目印の傷です。この回は漆を採りません。'],
      primary: { label: 'もう一度', fn: () => startPractice(practice) }, secondary: { label: '場面を選ぶ', fn: () => { mainSheet = null; openMenu(); } },
    };
  }
  if (r.kind === 'medate') {
    return {
      head: '目立てができました', lines: ['目立ては、これから掻く場所の目印の傷です。この回は漆を採りません。', '4日後から、この傷の少し上に、漆を採る傷を付けていきます。'],
      primary: { label: '4日後へ（初辺）', fn: () => kakiNext() }, secondary: { label: '目立てをやり直す', fn: redo.fn },
    };
  }
  let next = { label: '4日後へ', fn: () => kakiNext() }, nextText = '4日たつと、同じ木にまた戻ってきます（四日山）。';
  if (round === RAIN_AFTER_ROUND) next = { label: '4日後へ', fn: rainSheet };
  if (round === 6) { next = { label: '裏目掻きへ', fn: () => kakiNext() }; nextText = '辺掻きはここまでです。秋の終わりに、最後の掻き取り（裏目掻き）をします。'; }
  if (round === 7) { next = { label: '冬へ（伐採）', fn: () => kakiNext() }; nextText = 'これで、この木から漆を採るのは終わりです。冬になると、この木を伐ります。'; }
  if (practice) {
    // 練習：同じ季節の次の回があれば進み、なければもう一度
    const sameNext = round < 7 && ROUNDS[round + 1].season === ROUNDS[round].season && ROUNDS[round + 1].kind === ROUNDS[round].kind;
    next = sameNext ? { label: '4日後へ（練習）', fn: () => kakiNext() } : { label: 'もう一度', fn: () => startPractice(practice) };
    nextText = '練習なので、一年の記録には入りません。';
    redo.label = '場面を選ぶ'; redo.fn = () => { mainSheet = null; openMenu(); };
  }
  const j = r.judge;
  const healthText = r.healthDrop >= 10 ? '木の元気が大きく減りました。弱った木からは、漆の出が悪くなります。' : '';
  return {
    rank: j.rank, care: j.care, word: j.word,
    head: round === 7 ? '裏目掻きで採れた漆' : 'この回で採れた漆', num: r.grams,
    lines: [`ここまでの合計 ${r.total.toFixed(1)} g`, healthText, r.note, once(r.quality), round === 6 || round === 7 || practice ? nextText : once(nextText)].filter(Boolean),
    primary: next, secondary: redo,
  };
}

function rainSheet() {
  rainWeather = true;
  mainSheet = {
    head: '雨の日',
    lines: [
      '4日後は雨でした。雨の日、職人は掻きません。',
      '掻けば今日のぶんの漆は採れますが、木が大きく弱ります。',
    ],
    primary: { label: '休む（晴れた次の日へ）', fn: () => { sfx('ok'); kakiNext(); } },
    secondary: { label: '雨でも掻く', fn: () => kakiNext({ rain: true }) },
  };
}

function treeLine(t) {
  if (!t) return '';
  const sun = { yoi: '日当たりのよい', futsu: 'ほどほどに日の当たる', kage: '日陰の' }[t.sun] || '';
  return `選んだ木は、太さ約${t.d}cm・${sun}木${t.bark === 'kizu' ? '（樹皮に古い傷）' : ''}でした。`;
}
let trunkImg = null;
// 最後の結果画面の絵：幹の画像の上に、一年で付けた傷を重ねる（保存の中身は data:image/png だけを受け付ける）
function kekkaFigure(scars, done) {
  if (!trunkImg || typeof scars !== 'string' || !scars.startsWith('data:image/png;base64,')) return;
  const im = new Image();
  im.onload = () => {
    const W = 640, sh = Math.round(W * PATCH.h / PATCH.w), H = Math.round(sh * 1.7);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const sx = 370, sw = 280, srcH = sw * H / W; // trunk2d.webp の幹の部分（view2d.js の IMG_TRUNK と同じ）
    g.drawImage(trunkImg, sx, (trunkImg.height - srcH) / 2, sw, srcH, 0, 0, W, H);
    g.fillStyle = 'rgba(164,155,140,0.35)'; g.fillRect(0, 0, W, H);
    g.drawImage(im, 0, (H - sh) / 2, W, sh);
    const sd = g.createLinearGradient(0, 0, W, 0);
    sd.addColorStop(0, 'rgba(42,38,34,0.3)'); sd.addColorStop(0.15, 'rgba(42,38,34,0)'); sd.addColorStop(0.85, 'rgba(42,38,34,0)'); sd.addColorStop(1, 'rgba(42,38,34,0.34)');
    g.fillStyle = sd; g.fillRect(0, 0, W, H);
    done(c);
  };
  im.src = scars;
}

function showKekka() {
  // 背景には、2〜3年後の芽の育った切り株を見せる（操作はしない）
  const m = createMebuki(); m.sheetNext();
  scene = { ...m, pointer: () => false, action() {}, state: () => ({ ...m.state(), title: '結果', message: '', feedback: '', tools: null, action: null, sheet: null, done: false }) };
  const b = totals.byKind;
  const ratio = totals.grams / IDEAL_FULL, meyasu = Math.round(IDEAL_FULL), wari = Math.round(Number(totals.grams.toFixed(1)) / meyasu * 100); // 割合は、画面に見えている数字から出す
  const title = ratio >= 0.85 ? '一人前の掻き子' : ratio >= 0.65 ? '見習いを卒業した掻き子' : ratio >= 0.45 ? '見習いの掻き子' : 'はじめての掻き子';
  const h = totals.health != null ? totals.health : 100;
  const healthLine = h >= 70 ? '木を弱らせすぎずに、一年を掻き通しました。' : h >= 40 ? (ratio >= 0.85 ? '量は採れましたが、木はだいぶ弱りました。' : '目安には届かず、木もだいぶ弱りました。') + '深い傷を減らすと、後の回でもっと採れます。' : '木はすっかり弱ってしまいました。欲張らずに掻くと、一年の合計はかえって増えます。';
  const sproutLine = mebukiResult ? (mebukiResult.perfect ? '芽は、一番元気なものを残せました。' : '芽は、もっと元気なものを残せました。') : '';
  kekkaFigure(totals.scars, (c) => { if (mainSheet && mainSheet.final) { mainSheet.figure = c; lastUi = ''; } });
  mainSheet = {
    rank: title, final: true,
    head: 'この一年で採れた漆', num: totals.grams,
    // 晴れ舞台にする（2026-12-05 桜井スキルの見直し #095・#198）：一年の傷の絵、季節ごとの棒、細かい説明は「くわしく」にたたむ
    bars: ['shoka', 'seika', 'aki', 'urame'].map((k) => ({ label: KIND_NAME[k], value: b[k] || 0 })),
    lines: [
      `職人がこの体験と同じ回数を、木を弱らせずに掻いた目安は約${meyasu}gです。その${wari}%を採りました。`,
      healthLine,
      '本物は6月から10月まで約20回掻くので、1本の木から1年で約200g（牛乳瓶1本分ほど）になります。',
    ].filter(Boolean),
    more: [
      treeLine(totals.tree), sproutLine,
      'いま日本で使われる漆のうち、国産は約5.7%です（2024年）。',
    ].filter(Boolean),
    // 結果の内容に合う読み物へのリンク（体験からサイトへ戻る道。2026-12-01 ユーザー指示）
    links: [
      { lead: '採れた漆は、このあと', label: '一滴が器になるまで', href: '../utsuwa/' },
      { lead: '国産は約5.7%', label: 'いまの国産漆', href: '../ima/' },
      { lead: 'カマ・カンナ・ヘラ', label: '道具と言葉', href: '../dougu/' },
      { lead: '本物の漆にふれるなら', label: '本物にふれる', href: '../fureru/' },
    ],
    primary: { label: '漆について読む', fn: () => { location.href = '../'; } },
    secondary: { label: 'もう一度、はじめから', fn: () => { clearSave(); location.reload(); } },
  };
}

// ---------- 練習とメニュー ----------
function startPractice(item) {
  practice = item; mainSheet = null; shownResultRound = -1; rainWeather = false;
  $('intro').hidden = true; $('menu').hidden = true;
  if (view3d) view3d.resetAll();
  if (item.round != null) {
    kaki = createKaki({ sfx }); kaki.practiceAt(item.round); scene = kaki; chapter = chapterOfRound(item.round);
  } else if (item.id === 'erabu') { scene = createErabu({ sfx }); chapter = 1; }
  else if (item.id === 'bassai') { scene = createBassai({ sfx, saw: (v) => oto.saw(v), shake }); chapter = 7; }
  else if (item.id === 'mebuki') { scene = createMebuki({ sfx }); chapter = 8; }
  lastUi = '';
}
function practiceEnd() {
  const item = practice, last = scene0State, old = scene;
  // 終わった場面を、そのまま背景に残す
  scene = { ...old, state: () => ({ ...last, sheet: null, done: false, action: null, tools: null }), update() {}, pointer: () => false };
  mainSheet = {
    head: `${item.label}の練習が終わりました`, lines: ['練習なので、一年の記録には入りません。'],
    primary: { label: 'もう一度', fn: () => startPractice(item) },
    secondary: { label: '場面を選ぶ', fn: () => { mainSheet = null; openMenu(); } },
  };
  lastUi = '';
}
function openMenu() {
  const saved = readSave();
  const list = $('menuList');
  list.replaceChildren(...PRACTICE.map((it) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'menu-item'; b.dataset.id = it.id;
    b.innerHTML = `<span class="m-season">${it.season}</span><span class="m-name">${it.label}</span>`;
    b.addEventListener('click', () => startPractice(it));
    return b;
  }));
  const resume = $('menuResume');
  resume.hidden = !(saved && saved.chapter >= 1 && saved.chapter <= 9);
  resume.onclick = async () => { $('menu').hidden = true; if (saved.mode === '3d' && mode !== '3d') await setMode('3d'); await startChapter(saved.chapter, saved); };
  $('menuBegin').onclick = async () => { $('menu').hidden = true; clearSave(); totals = emptyTotals(); mebukiResult = null; await startChapter(1); };
  $('menu').hidden = false;
}
$('menuOpen').addEventListener('click', openMenu);
$('menuOpen2').addEventListener('click', () => { $('intro').hidden = true; openMenu(); });
$('menuClose').addEventListener('click', () => { $('menu').hidden = true; if (chapter === 0) $('intro').hidden = false; });

// ---------- タカッポ（漆をためる筒） ----------
let ptr = null; // 場面の上の指の位置（運んでいる漆を描くため）
function inTaka(clientX, clientY) {
  const box = $('takaBox');
  if (box.hidden) return false;
  const r = box.getBoundingClientRect();
  return clientX >= r.left - 12 && clientX <= r.right + 12 && clientY >= r.top - 12 && clientY <= r.bottom + 12;
}
function tryStore(clientX, clientY) {
  if (!scene || !scene.store || !inTaka(clientX, clientY)) return false;
  const st = scene.state();
  if (!st.carrying) return false;
  scene.store();
  lastUi = '';
  return true;
}
function updateTaka(st) {
  const box = $('takaBox');
  const show = !!(scene && scene.store) && !(st.round === 0 && !st.demo);
  box.hidden = !show;
  if (!show) return;
  const aim = st.demo ? 3 : st.ideal || 1;
  const max = Math.max(aim * 1.4, (st.roundGrams || 0) * 1.1, 0.1);
  $('takaFill').style.height = `${Math.min(100, ((st.roundGrams || 0) / max) * 100)}%`;
  $('takaAim').style.bottom = `${(aim / max) * 100}%`;
  $('takaG').textContent = (st.roundGrams || 0).toFixed(1);
  box.classList.toggle('ready', !!st.carrying);
}

// ---------- 画面の更新 ----------
let lastUi = '', countFrom = null;
function currentSheet(st) {
  if (mainSheet) return mainSheet;
  if (scene === kaki && st.result && shownResultRound !== st.round) {
    mainSheet = kakiResultSheet(st); shownResultRound = st.round;
    sfx(st.result.judge && st.result.judge.ratio >= 0.7 ? 'ok' : 'press', true);
    return mainSheet;
  }
  if (st.sheet) return { head: st.sheet.head, lines: st.sheet.lines, primary: { label: st.sheet.primary, fn: () => scene.sheetNext() }, secondary: st.sheet.secondary ? { label: st.sheet.secondary, fn: () => scene.sheetSecond() } : null };
  return null;
}

function updateUi(st) {
  const sheet = currentSheet(st);
  const inKaki = !!kaki && scene === kaki;
  const gramsNow = inKaki || chapter === 0 ? st.grams || 0 : practice ? 0 : totals.grams;
  const health = inKaki ? st.health : null;
  updateTaka(st);
  scene0State = st;
  const key = JSON.stringify([st.season, st.title, st.message, st.feedback, st.feedbackLevel, st.tools, st.tool, st.needTool, st.action && st.action.label, gramsNow.toFixed(1), health, st.round, !!st.result, sheet && sheet.head, sheet && sheet.lines, mode, oto.on, chapter, !!practice]);
  if (key === lastUi) return;
  lastUi = key;
  document.body.dataset.season = st.season;
  $('season').textContent = st.seasonName;
  $('round').textContent = chapter === 0 && !practice ? '漆をとってみる' : st.title + (practice ? '（練習）' : '');
  $('grams').textContent = gramsNow.toFixed(1);
  $('takaSum').hidden = !(gramsNow > 0) || chapter === 0 || !!(sheet && sheet.final); // 合計は、漆を採ったあとだけ（DESIGN.md 11-1 の7）
  // 一年の進みと、一人前（最後の称号の基準：目安の85%）まであと何g（通しの漆掻きの章だけ。2026-12-05 桜井スキルの見直し #023 目の前のご褒美）
  const showToshi = inKaki && !practice;
  $('toshi').hidden = !showToshi;
  if (showToshi) {
    const dots = $('toshiDots');
    if (dots.childElementCount !== ROUNDS.length) dots.replaceChildren(...ROUNDS.map(() => document.createElement('i')));
    [...dots.children].forEach((d, i) => { d.className = i < st.round || (i === st.round && st.result) ? 'done' : i === st.round ? 'now' : ''; });
    dots.setAttribute('aria-label', `一年${ROUNDS.length}回のうち${st.round + 1}回目`);
    const ato = IDEAL_FULL * 0.85 - gramsNow;
    $('toshiAto').textContent = ato > 0 ? `一人前まで あと${ato.toFixed(1)} g` : '一人前の量に届きました';
  }
  // 木の元気（漆掻きの章だけ）
  $('health').hidden = health == null;
  if (health != null) { $('healthBar').style.width = `${health}%`; $('health').classList.toggle('low', health < 30); }
  $('msg').textContent = say(mode === '3d' || !st.message ? st.message : st.message.replace(/立体では、[^。]*。/g, '')); // 立体の操作は、立体のときだけ案内する
  const fb = $('feedback');
  fb.textContent = st.feedback; fb.dataset.level = st.feedbackLevel || '';
  const act = $('action');
  act.hidden = !st.action; act.textContent = st.action ? st.action.label : '';
  $('sound').setAttribute('aria-pressed', String(oto.on));
  $('sound').textContent = oto.on ? '音：入' : '音：切';
  renderTools(st);
  const el = $('sheet');
  if (!sheet) { el.hidden = true; el._sheet = null; return; }
  const fresh = el._sheet !== sheet;
  el.hidden = false;
  el.classList.toggle('final', !!sheet.final);
  $('sRank').hidden = !sheet.rank;
  if (sheet.care) {
    // 回の結果：「採れた量」と「木へのいたわり」を並べる（文字は textContent で入れる）
    const row = (label, value, level) => { const d = document.createElement('span'); d.className = 's-rank-item'; if (level) d.dataset.level = level;
      const l = document.createElement('small'); l.textContent = label; const v = document.createElement('b'); v.textContent = value; d.append(l, v); return d; };
    $('sRank').replaceChildren(row('採れた量', sheet.rank), row('木へのいたわり', sheet.care.label, sheet.care.level));
  } else $('sRank').textContent = sheet.rank || '';
  $('sWord').hidden = !sheet.word; $('sWord').textContent = sheet.word ? `「${sheet.word}」` : '';
  $('sHead').textContent = sheet.head;
  $('sNum').hidden = sheet.num == null;
  if (fresh && sheet.num != null) countFrom = { t: performance.now(), to: sheet.num };
  if (sheet.num == null) countFrom = null;
  $('sLines').replaceChildren(...sheet.lines.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; }));
  // 最後の結果画面だけの部品：傷の絵、季節ごとの棒、「くわしく」（文字はすべて textContent）
  $('sFig').hidden = !sheet.figure;
  if (sheet.figure && $('sFig').firstChild !== sheet.figure) {
    const cap = document.createElement('figcaption'); cap.textContent = 'この一年で付けた傷';
    sheet.figure.setAttribute('role', 'img'); sheet.figure.setAttribute('aria-label', 'この一年で幹に付けた傷の絵');
    $('sFig').replaceChildren(sheet.figure, cap);
  }
  $('sBars').hidden = !sheet.bars;
  if (sheet.bars) {
    const max = Math.max(...sheet.bars.map((x) => x.value), 0.1);
    $('sBars').replaceChildren(...sheet.bars.map((x) => { const r = document.createElement('div'); r.className = 's-bar';
      const l = document.createElement('span'); l.className = 's-bar-label'; l.textContent = x.label;
      const t = document.createElement('span'); t.className = 's-bar-track'; const f = document.createElement('i'); f.style.height = `${(x.value / max) * 92}%`; t.append(f);
      const v = document.createElement('span'); v.className = 's-bar-value'; v.textContent = `${x.value.toFixed(1)} g`;
      r.append(t, l, v); return r; }));
  }
  $('sMore').hidden = !(sheet.more && sheet.more.length);
  if (sheet.more) $('sMoreLines').replaceChildren(...sheet.more.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; }));
  // 関連する読み物（文字はすべて textContent で入れる）
  const links = sheet.links || [];
  $('sLinks').hidden = !links.length;
  $('sLinks').replaceChildren(...(links.length ? [Object.assign(document.createElement('p'), { className: 's-links-head', textContent: '関連する読み物' })] : []),
    ...links.map((l) => { const a = document.createElement('a'); a.className = 's-link'; a.href = l.href;
      const s1 = document.createElement('span'); s1.className = 's-link-lead'; s1.textContent = l.lead;
      const s2 = document.createElement('span'); s2.className = 's-link-label'; s2.textContent = l.label;
      a.append(s1, s2); return a; }));
  $('sPrimary').textContent = sheet.primary.label;
  $('sSecondary').hidden = !sheet.secondary;
  $('sSecondary').textContent = sheet.secondary ? sheet.secondary.label : '';
  el._sheet = sheet;
}
// 採れた量を、0から0.6秒で数え上げる（DESIGN.md 5-1）
function tickCount() {
  if (!countFrom) return;
  const t = REDUCED ? 1 : Math.min(1, (performance.now() - countFrom.t) / 600);
  $('sGrams').textContent = (countFrom.to * (1 - Math.pow(1 - t, 3))).toFixed(1);
  if (t >= 1) countFrom = null;
}

let toolKey = '';
function renderTools(st) {
  const nav = $('tools');
  const k = (st.tools || []).join(',');
  if (k !== toolKey) {
    toolKey = k;
    nav.replaceChildren(...(st.tools || []).map((t) => {
      const d = TOOL_DEF[t];
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tool'; b.dataset.tool = t;
      b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${d.svg}</svg><span>${d.name}</span><small>${d.sub}</small>`;
      b.addEventListener('click', () => { scene.setTool(t); lastUi = ''; });
      return b;
    }));
    nav.style.setProperty('--n', Math.max(1, (st.tools || []).length)); // 並べ方は CSS で決める（スマホは横、PCは縦）
  }
  nav.hidden = !st.tools || chapter === 0;
  for (const b of nav.querySelectorAll('.tool')) {
    b.setAttribute('aria-pressed', String(b.dataset.tool === st.tool));
    b.classList.toggle('need', b.dataset.tool === st.needTool && st.tool !== st.needTool);
  }
}

$('sPrimary').addEventListener('click', () => { const s = $('sheet')._sheet; if (s) { s.primary.fn(); lastUi = ''; } });
$('sSecondary').addEventListener('click', () => { const s = $('sheet')._sheet; if (s && s.secondary) { s.secondary.fn(); lastUi = ''; } });
$('action').addEventListener('click', () => { scene.action(); lastUi = ''; });
$('sound').addEventListener('click', () => { oto.unlock(); oto.setOn(!oto.on); lastUi = ''; });
// 音は、最初に画面に触れてから鳴らせる（ブラウザの決まり）
window.addEventListener('pointerdown', () => oto.unlock(), { once: true });

// ---------- 指の操作（2D・3D 共通） ----------
const stage = $('stage');
let drag = null;
const stagePos = (e) => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
stage.addEventListener('pointerdown', (e) => {
  if (!scene || !view) return;
  ptr = stagePos(e);
  if (tryStore(e.clientX, e.clientY)) { e.preventDefault(); return; }
  if (scene.tap) { // 歩ける林
    drag = { kind: 'walk', x0: e.clientX, y0: e.clientY, lastX: e.clientX, moved: false };
    stage.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  const p = view.hit(e.clientX, e.clientY);
  const used = scene.pointer('down', p);
  if (used) drag = { kind: 'scene' };
  else if (mode === '3d' && view3d.canOrbit()) drag = { kind: 'orbit', x: e.clientX };
  else return;
  stage.setPointerCapture(e.pointerId); e.preventDefault();
});
stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (drag.kind === 'orbit') { view3d.orbit(e.clientX - drag.x); drag.x = e.clientX; return; }
  if (drag.kind === 'walk') {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 10) drag.moved = true;
    if (drag.moved && mode === '3d') scene.turn(-(e.clientX - drag.lastX) * 0.006); // 右へなぞると右を向く
    drag.lastX = e.clientX; return;
  }
  ptr = stagePos(e);
  if (tryStore(e.clientX, e.clientY)) return; // ヘラをタカッポの上まで運んだ
  scene.pointer('move', inTaka(e.clientX, e.clientY) ? null : view.hit(e.clientX, e.clientY));
});
const end = (e) => {
  if (drag && drag.kind === 'walk') { if (!drag.moved && scene.tap) scene.tap(view.hit(drag.x0, drag.y0)); drag = null; return; }
  if (e && e.clientX != null) tryStore(e.clientX, e.clientY);
  if (drag && drag.kind === 'scene') scene.pointer('up', null);
  drag = null;
};
stage.addEventListener('pointerup', end);
stage.addEventListener('pointercancel', end);

// ---------- 2D／3D の切り替え ----------
// 立体の部品と画像を読む。通信に失敗したら、少し待って2回までやり直す
// ブラウザは import の失敗を覚えてしまい、やり直しても同じ失敗を返す。先に fetch で受け取れることを確かめてから import する
const LOAD_WAIT = [800, 2500];
const PARTS = ['./view3d.js', './view3d_mori.js', 'three'];
async function getPart(name) { const r = await fetch(import.meta.resolve(name)); if (!r.ok) throw new Error(`${name} ${r.status}`); await r.arrayBuffer(); }
async function load3D() {
  for (let n = 0; ; n++) {
    try {
      await Promise.all(PARTS.map(getPart));
      const { createView3D, IMAGES } = await import('./view3d.js');
      const imgs = await Promise.all(IMAGES.map((k) => load(`img/3d/${k}.webp`)));
      return { createView3D, imgs: Object.fromEntries(IMAGES.map((k, i) => [k, imgs[i]])) };
    } catch (e) {
      if (n >= LOAD_WAIT.length) throw e;
      if (want === '3d') $('loading').textContent = '読み込みをやり直しています';
      await new Promise((ok) => setTimeout(ok, LOAD_WAIT[n]));
    }
  }
}
let want = '2d', loading3D = null; // want：最後に押された方。読み込み中に「絵」を押したら、絵のままにする
function pressMode(m) { for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m)); $('toRittai').hidden = m === '3d'; }
async function setMode(m) {
  want = m; pressMode(m);
  $('loading').hidden = true;
  if (m === '3d' && !view3d) {
    // 読み終わるまでは絵のまま遊べる。そろってから立体へ切り替える
    $('loading').textContent = '立体を読み込んでいます'; $('loading').hidden = false;
    try {
      loading3D = loading3D || load3D();
      const { createView3D, imgs } = await loading3D;
      if (want !== '3d') return;
      if (!view3d) { $('v3d').hidden = false; view3d = createView3D($('v3d'), imgs); }
    } catch (e) {
      loading3D = null; console.error(e);
      if (want !== '3d') return;
      want = '2d'; pressMode('2d'); $('v3d').hidden = true;
      $('loading').textContent = '立体の表示を読み込めませんでした。通信の状態を確かめて、もう一度お試しください。';
      return;
    }
    $('loading').hidden = true;
  }
  mode = m;
  $('c2d').hidden = m !== '2d';
  $('v3d').hidden = m !== '3d';
  view = m === '3d' ? view3d : view2d;
  view.resize();
  lastUi = '';
}
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
$('toRittai').addEventListener('click', () => setMode('3d'));
window.addEventListener('resize', () => view && view.resize());
// 「はじめに」を閉じたときなど、場面の大きさが変わったら描き直す
new ResizeObserver(() => { if (view) view.resize(); }).observe(stage);

// ---------- はじめに（0章）：後ろの幹から雫がにじみ、すぐにすくえる ----------
function showIntro() {
  const saved = readSave();
  const intro = $('intro');
  intro.hidden = false;
  const resume = $('resume');
  if (saved && saved.chapter >= 1 && saved.chapter <= 9) {
    resume.hidden = false;
    const r = saved.kaki ? saved.kaki.round : null;
    const where = saved.chapter >= 2 && saved.chapter <= 6 && r != null && r > 0
      ? ['', '初辺 一回目', '初辺 二回目', '盛辺 三回目', '盛辺 四回目', '末辺 五回目', '末辺 六回目', '裏目掻き'][r]
      : CHAPTERS[saved.chapter];
    resume.textContent = `続きから（${where}）`;
    resume.onclick = async () => { intro.hidden = true; if (saved.mode === '3d' && mode !== '3d') await setMode('3d'); await startChapter(saved.chapter, saved); };
    $('begin').classList.replace('primary', 'textbtn'); $('begin').textContent = 'はじめから';
  } else resume.hidden = true;
  $('begin').onclick = async () => { clearSave(); intro.hidden = true; totals = emptyTotals(); mebukiResult = null; await startChapter(1); };
}

// ---------- 毎コマ ----------
let prev = performance.now(), lastAmb = '';
function loop(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  if (scene) {
    scene.update(dt);
    const st = scene.state();
    if (st.done) { nextChapter(); }
    else {
      if (view) view.render(scene.world(), st);
      updateUi(st);
      tickCount();
      const raining = rainWeather || (scene === kaki && st.rain);
      drawFx(dt, raining);
      const amb = raining ? 'rain' : st.season;
      if (amb !== lastAmb) { lastAmb = amb; oto.ambience(amb); }
    }
  }
  requestAnimationFrame(loop);
}

(async () => {
  const [trunk, happa, kusa, tsuchi, yuki] = await Promise.all(['trunk2d', 'happa', 'ji_kusa', 'ji_tsuchi', 'ji_yuki'].map((n) => load(`img/${n}.webp`)));
  trunkImg = trunk;
  view2d = createView2D($('c2d'), trunk, { happa, kusa, tsuchi, yuki });
  await setMode('2d');
  scene = createKaki({ sfx, demo: true });
  showIntro();
  requestAnimationFrame(loop);
  if (location.hash === '#rittai') setMode('3d'); // トップの林の絵から来たときは、立体で始める
})();

// 確認用（ブラウザから状態を読む・章へ飛ぶ）
window.__urushi = {
  state: () => scene && scene.state(), chapter: () => chapter, scene: () => scene, setMode,
  view: () => view, view3d: () => view3d, go: (ch, saved) => { $('intro').hidden = true; return startChapter(ch, saved); },
  totals: () => totals, sheet: () => ($('sheet')._sheet && !$('sheet').hidden ? $('sheet')._sheet.head : null),
  sheetObj: () => $('sheet')._sheet, oto, startPractice: (id) => startPractice(PRACTICE.find((x) => x.id === id)), openMenu, practice: () => practice,
};
