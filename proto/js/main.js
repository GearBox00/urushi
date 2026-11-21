// 画面の枠：道具の持ち替え、案内の文、2D／3D の切り替え、結果
import { createGame, TOOLS } from './core.js';
import { createView2D } from './view2d.js';

const $ = (id) => document.getElementById(id);
const load = (src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ng; i.src = src; });

let view = null, view2d = null, view3d = null, mode = '2d';
const game = createGame(updateUi);

function updateUi(st) {
  document.body.dataset.season = st.roundInfo.season;
  $('season').textContent = st.roundInfo.seasonName;
  $('round').textContent = `${st.roundInfo.name}　${st.roundInfo.nth}`;
  $('grams').textContent = st.grams.toFixed(1);
  $('msg').textContent = st.message;
  const fb = $('feedback');
  fb.textContent = st.feedback; fb.dataset.level = st.feedbackLevel || '';
  for (const b of document.querySelectorAll('.tool')) {
    b.setAttribute('aria-pressed', String(b.dataset.tool === st.tool));
    b.classList.toggle('need', b.dataset.tool === st.needTool && st.tool !== st.needTool);
  }
  $('finish').hidden = st.phase !== 'sukuu';
  const res = $('result');
  if (st.result) {
    res.hidden = false;
    $('rGrams').textContent = st.result.grams.toFixed(1);
    $('rTotal').textContent = st.result.total.toFixed(1);
    $('rQuality').textContent = st.result.quality;
    $('rNote').textContent = st.result.note;
    $('rNext').textContent = st.result.next;
    $('next').hidden = st.result.last;
  } else res.hidden = true;
}

for (const b of document.querySelectorAll('.tool')) b.addEventListener('click', () => game.setTool(b.dataset.tool));
$('finish').addEventListener('click', () => game.finishNow());
$('next').addEventListener('click', () => game.nextRound());
$('again').addEventListener('click', () => game.restartRound());

async function setMode(m) {
  mode = m;
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  $('c2d').hidden = m !== '2d';
  $('v3d').hidden = m !== '3d';
  if (m === '3d' && !view3d) {
    $('loading').hidden = false;
    try {
      const [{ createView3D }, bark] = await Promise.all([import('./view3d.js'), load('img/bark3d.webp')]);
      view3d = createView3D($('v3d'), game, bark);
    } catch (e) {
      $('loading').textContent = '立体の表示を読み込めませんでした。通信の状態を確かめて、もう一度お試しください。';
      console.error(e); return;
    }
    $('loading').hidden = true;
  }
  view = m === '3d' ? view3d : view2d;
  view.resize();
}
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
window.addEventListener('resize', () => view && view.resize());

let prev = performance.now();
function loop(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  game.update(dt);
  if (view) view.render(game.state());
  requestAnimationFrame(loop);
}

(async () => {
  const trunk = await load('img/trunk2d.webp');
  view2d = createView2D($('c2d'), game, trunk);
  updateUi(game.state());
  await setMode('2d');
  requestAnimationFrame(loop);
})();

// 確認用（ブラウザから状態を読む）
window.__urushi = { game, state: () => game.state(), setMode, TOOLS, view3d: () => view3d };
