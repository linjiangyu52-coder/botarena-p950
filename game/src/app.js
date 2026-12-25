// BotArena screens: arena (live duel), replay, leaderboard, version lab, developer.
// All five are driven by the deterministic engine in engine.js — the same seed and
// the same two bots always produce exactly the same duel log and hash.

import {
  BOTS, botById, runDuel, runLeague, compareVersions,
  explainOrder, exportDuelLog, importDuelLog, START_CAPACITY,
} from './engine.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fillBotSelect(select, selectedId) {
  select.innerHTML = BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(b.name)} — ${esc(b.motto)}</option>`).join('');
}

// Flatten a duel into 60 steps (leg 1 then leg 2), normalised to bot A / bot B.
function duelSteps(duel) {
  const steps = [];
  duel.legs.forEach((leg, legIndex) => {
    leg.log.forEach((entry) => {
      const aSeat = legIndex === 0 ? 0 : 1;
      steps.push({
        leg: legIndex + 1,
        order: entry.order,
        bidA: aSeat === 0 ? entry.bidSeat0 : entry.bidSeat1,
        bidB: aSeat === 0 ? entry.bidSeat1 : entry.bidSeat0,
        winner: entry.winnerSeat === null ? null : (entry.winnerSeat === aSeat ? 'A' : 'B'),
        capacityA: entry.capacityAfter[aSeat],
        capacityB: entry.capacityAfter[1 - aSeat],
        scoreA: entry.scoreAfter[aSeat] + (legIndex === 1 ? duel.legs[0].score[0] : 0),
        scoreB: entry.scoreAfter[1 - aSeat] + (legIndex === 1 ? duel.legs[0].score[1] : 0),
      });
    });
  });
  return steps;
}

function botCard(bot, seatLabel, bid, won, capacity, score, revealed) {
  const bidHtml = !revealed
    ? '<div class="bid pass">✉ sealed</div>'
    : bid === null
      ? '<div class="bid pass">pass</div>'
      : `<div class="bid">${bid}</div>`;
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<div class="bot-card${won ? ' winner' : ''}">
    ${won ? '<div class="won-stamp">WON</div>' : ''}
    <div class="seat">${esc(seatLabel)}</div>
    <h3>${esc(bot.name)}</h3>
    <p class="motto">${esc(bot.motto)}</p>
    <div class="envelope"><div class="flap">sealed bid</div>${bidHtml}</div>
    <div class="meter">Capacity left: <strong>${capacity} / ${START_CAPACITY}</strong>
      <div class="bar"><div class="fill${capacity <= 5 ? ' low' : ''}" style="width:${pct}%"></div></div>
    </div>
    <div class="score-line">Running score <strong>${score}</strong></div>
  </div>`;
}

// The stage shared by arena and replay: two envelopes facing one order slip.
function renderStage(el, duel, stepIndex) {
  const botA = botById(duel.botA);
  const botB = botById(duel.botB);
  const steps = duelSteps(duel);
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const cost = step.order.size * 3;
  const verdict = stepIndex < 0
    ? 'Envelopes sealed. Step forward to open the first pair.'
    : esc(explainOrder(step, botA.name, botB.name));
  const before = stepIndex <= 0
    ? { capacityA: START_CAPACITY, capacityB: START_CAPACITY, scoreA: 0, scoreB: 0 }
    : steps[stepIndex - 1];
  const shown = stepIndex < 0 ? before : step;
  el.innerHTML = `<div class="stage">
    ${botCard(botA, `Bot A · seat ${step.leg === 1 ? 0 : 1}${step.leg === 1 ? ' (tie priority)' : ''}`,
      step.bidA, stepIndex >= 0 && step.winner === 'A', shown.capacityA, shown.scoreA, stepIndex >= 0)}
    <div class="order-slip">
      <div class="leg">Leg ${step.leg} of 2 · seats ${step.leg === 1 ? 'as dealt' : 'swapped'}</div>
      <div class="big">Order ${step.order.index + 1} / 30</div>
      <div class="row">
        <span>Size<strong>${step.order.size} units</strong></span>
        <span>Ceiling<strong>${step.order.ceiling} pts</strong></span>
        <span>Cost<strong>${cost} pts</strong></span>
      </div>
      <div class="verdict">${verdict}</div>
    </div>
    ${botCard(botB, `Bot B · seat ${step.leg === 1 ? 1 : 0}${step.leg === 2 ? ' (tie priority)' : ''}`,
      step.bidB, stepIndex >= 0 && step.winner === 'B', shown.capacityB, shown.scoreB, stepIndex >= 0)}
  </div>
  <p class="duel-total">Duel total so far — ${esc(botA.name)} <strong>${shown.scoreA}</strong>
    : <strong>${shown.scoreB}</strong> ${esc(botB.name)}
    ${stepIndex >= steps.length - 1 ? `· final: <strong>${duel.winner === 'draw' ? 'draw' : `${esc(duel.winner === 'A' ? botA.name : botB.name)} wins the duel`}</strong>` : ''}
  </p>`;
  return steps;
}

function renderLedger(el, duel, stepIndex) {
  const botA = botById(duel.botA);
  const botB = botById(duel.botB);
  const steps = duelSteps(duel);
  const rows = steps.map((s, i) => `<tr class="${i === stepIndex ? 'current' : i > stepIndex ? 'future' : ''}">
    <td>L${s.leg} · #${s.order.index + 1}</td><td>${s.order.size}u</td><td>ceil ${s.order.ceiling}</td>
    <td>${esc(botA.name)}: ${s.bidA ?? 'pass'}</td><td>${esc(botB.name)}: ${s.bidB ?? 'pass'}</td>
    <td>${s.winner === null ? 'unfilled' : `won by ${esc(s.winner === 'A' ? botA.name : botB.name)}`}</td>
    <td>${s.scoreA} : ${s.scoreB}</td></tr>`).join('');
  el.innerHTML = `<table>${rows}</table>`;
}

function setHead(duel) {
  $('head-seed').textContent = duel.seed;
  $('head-hash').textContent = duel.hash;
}

// ---- Arena ----
const arena = { duel: null, step: -1, timer: null };
function arenaDeal() {
  arena.duel = runDuel(botById($('arena-a').value), botById($('arena-b').value),
    Number($('arena-seed').value) || 0);
  arena.step = -1;
  arenaRender();
}
function arenaRender() {
  renderStage($('arena-stage'), arena.duel, arena.step);
  renderLedger($('arena-ledger'), arena.duel, arena.step);
  $('arena-progress').textContent = `order ${Math.max(0, arena.step + 1)} / 60`;
  setHead(arena.duel);
}
function arenaPlayToggle() {
  if (arena.timer) {
    clearInterval(arena.timer); arena.timer = null; $('arena-play').textContent = '▶ Play'; return;
  }
  $('arena-play').textContent = '⏸ Pause';
  arena.timer = setInterval(() => {
    if (arena.step >= 59) { arenaPlayToggle(); return; }
    arena.step++; arenaRender();
  }, 900);
}

// ---- Replay ----
const replay = { duel: null, step: 0 };
function replayOpen() {
  replay.duel = runDuel(botById($('replay-a').value), botById($('replay-b').value),
    Number($('replay-seed').value) || 0);
  replay.step = 0;
  $('replay-slider').value = 0;
  replayRender();
}
function replayRender() {
  const steps = renderStage($('replay-stage'), replay.duel, replay.step);
  const step = steps[replay.step];
  $('replay-why').textContent =
    `Leg ${step.leg}, order ${step.order.index + 1} (size ${step.order.size}, ceiling ${step.order.ceiling}): `
    + explainOrder(step, botById(replay.duel.botA).name, botById(replay.duel.botB).name);
  $('replay-seed-big').textContent = replay.duel.seed;
  $('replay-hash-big').textContent = replay.duel.hash;
  $('replay-progress').textContent = `order ${replay.step + 1} / 60`;
  $('replay-slider').value = replay.step;
  setHead(replay.duel);
}

// ---- Leaderboard ----
function leagueRun() {
  const seed = Number($('league-seed').value) || 0;
  const { standings, results } = runLeague(BOTS, seed);
  $('league-table').innerHTML = `<table class="standings">
    <tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th>
    <th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th></tr>
    ${standings.map((r, i) => `<tr><td><span class="rank-seal">${i + 1}</span></td>
      <td>${esc(r.bot.name)} <span class="hint">${esc(r.bot.motto)}</span></td>
      <td class="num">${r.played}</td><td class="num">${r.wins}</td><td class="num">${r.draws}</td>
      <td class="num">${r.losses}</td><td class="num"><strong>${r.points}</strong></td>
      <td class="num">${r.average.toFixed(1)}</td></tr>`).join('')}
  </table>`;
  $('league-results').innerHTML = `<table>${results.map((r) => `<tr>
    <td>${esc(botById(r.a).name)} vs ${esc(botById(r.b).name)}</td>
    <td><strong>${r.totalA} : ${r.totalB}</strong></td>
    <td class="mono">hash ${r.hash}</td></tr>`).join('')}</table>`;
}

// ---- Version lab ----
function labRun() {
  const botX = botById($('lab-x').value);
  const botY = botById($('lab-y').value);
  const opponents = ['sprint', 'marge', 'ledger'].map(botById);
  const seeds = $('lab-seeds').value.split(',').map((s) => Number(s.trim())).filter(Number.isFinite);
  const cmp = compareVersions(botX, botY, opponents, seeds.length ? seeds : [42]);
  const sign = cmp.difference >= 0 ? '+' : '';
  $('lab-summary').innerHTML = `<div class="card">
    <p class="lab-headline">${esc(botY.name)} vs ${esc(botX.name)}: total ${cmp.totalY} against ${cmp.totalX}
    — difference <strong>${sign}${cmp.difference} points</strong> over ${cmp.rows.length} duels
    (same three opponents, identical seeds).</p>
    <div class="ledger"><table>
      <tr><th>Opponent</th><th>Seed</th><th>${esc(botX.name)}</th><th>${esc(botY.name)}</th><th>Log hashes</th></tr>
      ${cmp.rows.map((r) => `<tr><td>${esc(botById(r.opponent).name)}</td><td>${r.seed}</td>
        <td>${r.scoreX} (against ${r.againstX})</td><td><strong>${r.scoreY}</strong> (against ${r.againstY})</td>
        <td class="mono">${r.hashX} → ${r.hashY}</td></tr>`).join('')}
    </table></div></div>`;
  $('lab-changed').innerHTML = cmp.changedOrders.length === 0
    ? '<p>No order changed hands between the versions.</p>'
    : `<p>${cmp.changedOrders.length} orders flipped winner. First ${Math.min(24, cmp.changedOrders.length)}:</p>
       <table>${cmp.changedOrders.slice(0, 24).map((c) => `<tr>
        <td>vs ${esc(botById(c.opponent).name)} · seed ${c.seed} · leg ${c.leg} order ${c.index + 1}</td>
        <td>${c.size}u · ceil ${c.ceiling}</td>
        <td>${esc(botX.name)} bid ${c.bidX ?? 'pass'} ${c.wonX ? '(won)' : ''}</td>
        <td>${esc(botY.name)} bid ${c.bidY ?? 'pass'} ${c.wonY ? '(won)' : ''}</td></tr>`).join('')}</table>`;
}

// ---- Developer: export / import ----
function devExport() {
  $('dev-json').value = exportDuelLog(arena.duel);
  $('dev-status').textContent = `Exported seed ${arena.duel.seed}, hash ${arena.duel.hash}.`;
}
function devImport() {
  try {
    const duel = importDuelLog($('dev-json').value);
    arena.duel = duel; arena.step = 59;
    $('arena-a').value = duel.botA; $('arena-b').value = duel.botB; $('arena-seed').value = duel.seed;
    arenaRender();
    $('dev-status').textContent = `Imported and verified: hash ${duel.hash} matches the replay. See the Arena tab.`;
  } catch (err) {
    $('dev-status').textContent = `Import refused: ${err.message}`;
  }
}

// ---- Wiring ----
function showScreen(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showScreen(t.dataset.screen)));

fillBotSelect($('arena-a'), 'taktik2');
fillBotSelect($('arena-b'), 'ledger');
fillBotSelect($('replay-a'), 'taktik2');
fillBotSelect($('replay-b'), 'ledger');
fillBotSelect($('lab-x'), 'taktik');
fillBotSelect($('lab-y'), 'taktik2');

$('arena-new').addEventListener('click', arenaDeal);
$('arena-step').addEventListener('click', () => { arena.step = Math.min(59, arena.step + 1); arenaRender(); });
$('arena-back').addEventListener('click', () => { arena.step = Math.max(-1, arena.step - 1); arenaRender(); });
$('arena-play').addEventListener('click', arenaPlayToggle);
$('replay-open').addEventListener('click', replayOpen);
$('replay-step').addEventListener('click', () => { replay.step = Math.min(59, replay.step + 1); replayRender(); });
$('replay-back').addEventListener('click', () => { replay.step = Math.max(0, replay.step - 1); replayRender(); });
$('replay-slider').addEventListener('input', (e) => { replay.step = Number(e.target.value); replayRender(); });
$('league-run').addEventListener('click', leagueRun);
$('lab-run').addEventListener('click', labRun);
$('dev-export').addEventListener('click', devExport);
$('dev-import').addEventListener('click', devImport);
$('dev-download').addEventListener('click', () => {
  const blob = new Blob([$('dev-json').value || exportDuelLog(arena.duel)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `botarena-duel-seed${arena.duel.seed}-${arena.duel.hash}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// Screenshot / deep-link presets: ?shot=arena|replay|league|lab&seed=42&step=17
const params = new URLSearchParams(location.search);
const shotSeed = Number(params.get('seed')) || 42;
$('arena-seed').value = shotSeed;
$('replay-seed').value = shotSeed;
arenaDeal();
replayOpen();
leagueRun();
labRun();
const shot = params.get('shot');
if (shot === 'arena') { arena.step = Number(params.get('step')) || 16; arenaRender(); showScreen('arena'); }
else if (shot === 'replay') { replay.step = Number(params.get('step')) || 41; replayRender(); showScreen('replay'); }
else if (shot === 'league') showScreen('league');
else if (shot === 'lab') showScreen('lab');
else { arena.step = 16; arenaRender(); }
