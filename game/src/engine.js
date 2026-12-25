// BotArena engine: sealed-bid delivery duels between autonomous bots.
// A bot is a plain function: bid(visibleState) -> integer bid, or null to pass.
// visibleState = { order: { index, size, ceiling }, capacityLeft, ordersLeft, seat, seed }
// A bid is valid only above cost (3 points per capacity unit), at or below the
// price ceiling, and only while the bot still holds enough capacity.
// The lowest valid bid wins the order; equal bids go to the fixed seat priority
// (seat 0). Every order sequence is played twice with the seats swapped, so the
// seat advantage cancels and only the strategy remains.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// Deterministic PRNG (mulberry32): the same seed always deals the same orders.
export function seededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders of a duel: size 1-5 capacity units, ceiling 8-28 points.
export function dealOrders(seed) {
  const rand = seededRandom(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

const costOf = (order) => order.size * COST_PER_UNIT;
const clampBid = (bid, order) => Math.min(order.ceiling, Math.max(costOf(order) + 1, Math.round(bid)));

// ---- Built-in reference bots (all deterministic) ----

// Sprint bids one point over cost to win volume before its capacity runs dry.
function sprintBot(state) {
  const cost = costOf(state.order);
  if (state.capacityLeft < state.order.size || state.order.ceiling <= cost) return null;
  return cost + 1;
}

// Marge bids for margin: keeps about 70% of the headroom, passes on thin orders.
function margeBot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size || headroom < 3) return null;
  return clampBid(cost + headroom * 0.7, state.order);
}

// Taktik adapts to scarcity: capacity per remaining order sets how hard it pushes.
function taktikBot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size || headroom < 1) return null;
  const supply = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
  const pressure = supply >= 1.6 ? 0.15 : supply >= 1.0 ? 0.35 : supply >= 0.6 ? 0.55 : 0.8;
  // A fat order is worth defending even when capacity is scarce.
  const fat = headroom / state.order.size >= 4 ? 0.2 : 0;
  return clampBid(cost + 1 + headroom * Math.max(0, pressure - fat), state.order);
}

// Taktik 2.0: density-aware. Capacity is the scarce resource, so it ranks orders
// by profit per unit, refuses thin ones while orders remain, bids just hard enough
// to win the fat ones, and spends whatever is left in the endgame.
function taktik2Bot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size || headroom < 1) return null;
  const density = headroom / state.order.size;
  const endgame = state.ordersLeft <= 5;
  if (!endgame && density < 1.6 && state.capacityLeft <= state.ordersLeft) return null;
  if (endgame && state.capacityLeft >= state.order.size) return cost + 1;
  const supply = state.capacityLeft / Math.max(1, state.ordersLeft);
  const pressure = supply >= 1.8 ? 0.28 : supply >= 1.1 ? 0.45 : supply >= 0.65 ? 0.62 : 0.8;
  const fat = density >= 3.5 ? 0.18 : 0;
  return clampBid(cost + 1 + headroom * Math.max(0, pressure - fat), state.order);
}

// Ledger only opens its envelope when the profit per unit is worth the ink.
function ledgerBot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size) return null;
  if (headroom < state.order.size * 2) return null; // under 2 points per unit: pass
  return clampBid(cost + headroom * 0.5, state.order);
}

// Tempo waits: passes early unless the order is cheap, then sprints the last third.
function tempoBot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size || headroom < 1) return null;
  const late = state.order.index >= 20;
  if (!late && headroom < state.order.size * 3) return null;
  return late ? cost + 1 : clampBid(cost + headroom * 0.4, state.order);
}

// Zufall-fix: seeded pseudo-random bids — same seed, same envelopes, every time.
function zufallBot(state) {
  const cost = costOf(state.order);
  const headroom = state.order.ceiling - cost;
  if (state.capacityLeft < state.order.size || headroom < 1) return null;
  const rand = seededRandom(state.seed * 97 + state.order.index * 131 + state.seat * 17);
  if (rand() < 0.15) return null;
  return cost + 1 + Math.floor(rand() * headroom);
}

export const BOTS = [
  { id: 'sprint', name: 'Sprint', motto: 'cost + 1, win the volume', bid: sprintBot },
  { id: 'marge', name: 'Marge', motto: 'keeps 70% of the headroom', bid: margeBot },
  { id: 'taktik', name: 'Taktik 1.0', motto: 'prices capacity scarcity', bid: taktikBot },
  { id: 'taktik2', name: 'Taktik 2.0', motto: 'scarcity pricing + endgame push', bid: taktik2Bot },
  { id: 'ledger', name: 'Ledger', motto: 'only fat orders get an envelope', bid: ledgerBot },
  { id: 'tempo', name: 'Tempo', motto: 'waits, then sprints the last third', bid: tempoBot },
  { id: 'zufall', name: 'Zufall-fix', motto: 'seeded pseudo-random', bid: zufallBot },
];

export const botById = (id) => BOTS.find((b) => b.id === id) ?? BOTS[0];

// Why an order ended the way it did — the sentence the replay screen shows.
export function explainOrder(entry, nameA, nameB) {
  const { order, bidA, bidB, winner } = entry;
  const cost = costOf(order);
  if (winner === null) {
    if (order.ceiling <= cost) return `No valid bid exists: ceiling ${order.ceiling} never beats cost ${cost}. Both envelopes stay shut.`;
    return `Both bots passed (bids ${bidA ?? '—'} / ${bidB ?? '—'}), so the order goes unfilled.`;
  }
  const winName = winner === 'A' ? nameA : nameB;
  const winBid = winner === 'A' ? bidA : bidB;
  const loseBid = winner === 'A' ? bidB : bidA;
  if (loseBid === null) return `${winName} wins unopposed at ${winBid} — the other envelope was a pass. Profit ${winBid - cost}.`;
  if (winBid === loseBid) return `Equal bids at ${winBid}: the fixed seat priority decides, and ${winName} holds that seat this leg. Profit ${winBid - cost}.`;
  return `${winName} underbids ${loseBid} with ${winBid} and pockets ${winBid - cost} points of margin.`;
}

// One leg: 30 orders, seat 0 wins ties. Returns the full order-by-order log.
export function playLeg(botSeat0, botSeat1, orders, seed) {
  const seats = [botSeat0, botSeat1];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const log = [];
  for (const order of orders) {
    const bids = seats.map((bot, seat) => {
      const raw = bot.bid({
        order, capacityLeft: capacity[seat],
        ordersLeft: ORDERS_PER_LEG - order.index, seat, seed,
      });
      const valid = Number.isInteger(raw) && raw > costOf(order)
        && raw <= order.ceiling && capacity[seat] >= order.size;
      return valid ? raw : null;
    });
    let winnerSeat = null;
    if (bids[0] !== null && (bids[1] === null || bids[0] <= bids[1])) winnerSeat = 0;
    else if (bids[1] !== null) winnerSeat = 1;
    if (winnerSeat !== null) {
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += bids[winnerSeat] - costOf(order);
    }
    log.push({
      order, bidSeat0: bids[0], bidSeat1: bids[1], winnerSeat,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { log, score, capacityLeft: capacity };
}

// A full duel: the same 30 orders twice, seats swapped. Higher total wins.
export function runDuel(botA, botB, seed) {
  const orders = dealOrders(seed);
  const leg1 = playLeg(botA, botB, orders, seed);
  const leg2 = playLeg(botB, botA, orders, seed);
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const duel = {
    seed, botA: botA.id, botB: botB.id, orders,
    legs: [leg1, leg2], totalA, totalB,
    winner: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw',
  };
  duel.hash = hashDuelLog(duel);
  return duel;
}

// Short hash of the canonical duel log (FNV-1a over every bid and result).
export function hashDuelLog(duel) {
  const canonical = duel.legs.map((leg) => leg.log.map((e) =>
    `${e.order.size}/${e.order.ceiling}:${e.bidSeat0 ?? 'x'}-${e.bidSeat1 ?? 'x'}>${e.winnerSeat ?? 'x'}`,
  ).join(',')).join('|');
  let h = 0x811c9dc5;
  const text = `${duel.seed}:${duel.botA}:${duel.botB}:${canonical}`;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Round-robin league: every pair meets once (a duel already swaps seats).
// League points: 3 per win, 1 per draw.
export function runLeague(bots, seed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0,
  }]));
  const results = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const duel = runDuel(bots[i], bots[j], seed + i * 100 + j);
      const rowA = table.get(bots[i].id);
      const rowB = table.get(bots[j].id);
      rowA.played++; rowB.played++;
      rowA.scoreFor += duel.totalA; rowB.scoreFor += duel.totalB;
      if (duel.winner === 'A') { rowA.wins++; rowB.losses++; rowA.points += 3; }
      else if (duel.winner === 'B') { rowB.wins++; rowA.losses++; rowB.points += 3; }
      else { rowA.draws++; rowB.draws++; rowA.points++; rowB.points++; }
      results.push({ a: bots[i].id, b: bots[j].id, totalA: duel.totalA, totalB: duel.totalB, hash: duel.hash });
    }
  }
  const standings = [...table.values()]
    .map((r) => ({ ...r, average: r.played ? r.scoreFor / r.played : 0 }))
    .sort((x, y) => y.points - x.points || y.average - x.average);
  return { standings, results };
}

// Version comparison: X and Y face the same three opponents on the same seeds.
// Lists every order whose winner or winning bid changed between the versions.
export function compareVersions(botX, botY, opponents, seeds) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0; let totalY = 0;
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = runDuel(botX, opponent, seed);
      const duelY = runDuel(botY, opponent, seed);
      totalX += duelX.totalA; totalY += duelY.totalA;
      rows.push({
        opponent: opponent.id, seed,
        scoreX: duelX.totalA, scoreY: duelY.totalA,
        againstX: duelX.totalB, againstY: duelY.totalB,
        hashX: duelX.hash, hashY: duelY.hash,
      });
      duelX.legs.forEach((leg, legIndex) => {
        leg.log.forEach((entryX, i) => {
          const entryY = duelY.legs[legIndex].log[i];
          // Normalise to "the version bot" regardless of which seat it held.
          const view = (entry, versionSeat) => ({
            bid: versionSeat === 0 ? entry.bidSeat0 : entry.bidSeat1,
            won: entry.winnerSeat === versionSeat,
          });
          const vx = view(entryX, legIndex === 0 ? 0 : 1);
          const vy = view(entryY, legIndex === 0 ? 0 : 1);
          if (vx.won !== vy.won) { // the result of the order flipped between versions
            changedOrders.push({
              opponent: opponent.id, seed, leg: legIndex + 1, index: i,
              size: entryX.order.size, ceiling: entryX.order.ceiling,
              bidX: vx.bid, bidY: vy.bid, wonX: vx.won, wonY: vy.won,
            });
          }
        });
      });
    }
  }
  return { rows, changedOrders, totalX, totalY, difference: totalY - totalX };
}

// JSON export / import of a full duel log (the developer page round-trip).
export function exportDuelLog(duel) {
  return JSON.stringify({
    format: 'botarena-duel/v1', seed: duel.seed, botA: duel.botA, botB: duel.botB,
    hash: duel.hash, totalA: duel.totalA, totalB: duel.totalB, winner: duel.winner,
    legs: duel.legs.map((leg) => leg.log.map((e) => ({
      index: e.order.index, size: e.order.size, ceiling: e.order.ceiling,
      bidSeat0: e.bidSeat0, bidSeat1: e.bidSeat1, winnerSeat: e.winnerSeat,
      capacityAfter: e.capacityAfter, scoreAfter: e.scoreAfter,
    }))),
  }, null, 2);
}

export function importDuelLog(jsonText) {
  const data = JSON.parse(jsonText);
  if (data.format !== 'botarena-duel/v1') throw new Error('not a botarena-duel/v1 log');
  const duel = runDuel(botById(data.botA), botById(data.botB), data.seed);
  if (duel.hash !== data.hash) throw new Error(`hash mismatch: log says ${data.hash}, replay gives ${duel.hash}`);
  return duel;
}
