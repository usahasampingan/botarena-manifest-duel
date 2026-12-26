// deterministic_bots.js — 8 built-in bots, each a pure function of the
// visible state (plus its own seeded stream). No Math.random, no clock:
// same seed + same pairing always replays to the identical log.
//
// Bot interface: create(seedText) -> (state) -> integer bid | null (pass)
// state = { orderIndex, ordersLeft, orderSize, ceiling, cost,
//           capacityLeft, myScore, hasSeatPriority }

import { createSeededPrng } from "./duel_log_hash.js";

// Bid = cost + profit, clamped to the ceiling; pass when even cost+1 breaks it.
function bidForProfit(state, profit) {
  if (state.capacityLeft < state.orderSize) return null;
  const bid = Math.min(state.ceiling, state.cost + Math.max(1, Math.round(profit)));
  return bid > state.cost ? bid : null;
}

function headroom(state) {
  return state.ceiling - state.cost; // points of profit the ceiling allows
}

// Sprint: bids cost+1 almost always — wins volume, earns crumbs, empties fast.
function createSprintBot() {
  return (state) => bidForProfit(state, state.orderSize + 1); // cheapest truck on the dock, wins volume
}

// Marge: asks for ~55% of the headroom — fewer orders, fatter profit each.
function createMargeBot() {
  return (state) => bidForProfit(state, Math.max(2, Math.ceil(headroom(state) * 0.35)));
}

// Taktik v1: fixed thresholds on capacity vs orders left. The baseline version.
function createTaktikV1Bot() {
  return (state) => {
    const capacityPerOrderLeft = state.capacityLeft / state.ordersLeft;
    if (capacityPerOrderLeft < 0.45 && headroom(state) < 5) return null; // save trucks
    const profit = capacityPerOrderLeft > 1.1 ? 2 : capacityPerOrderLeft > 0.7 ? 3 : 5;
    return bidForProfit(state, profit);
  };
}

// Taktik v2: prices scarcity and the endgame. Spends leftover capacity before
// it expires worthless, charges more when trucks are scarce, and skips thin
// orders early so capacity survives for fat ceilings later.
function createTaktikV2Bot() {
  return (state) => {
    const expectedRemainingDemand = state.ordersLeft * 3; // mean size is 3
    const scarcity = expectedRemainingDemand / Math.max(1, state.capacityLeft);
    const endgame = state.ordersLeft <= 6;
    if (!endgame && scarcity > 2.6 && headroom(state) < 6) return null;
    if (endgame && state.capacityLeft >= state.ordersLeft * 2) {
      return bidForProfit(state, 1); // capacity left over at the end earns 0
    }
    const profitPerUnit = scarcity > 3 ? 1.7 : scarcity > 2 ? 1.25 : scarcity > 1.2 ? 0.8 : 0.45;
    const seatBonus = state.hasSeatPriority ? 0 : -0.15; // no tie-break: shave to win ties
    return bidForProfit(state, Math.max(1, state.orderSize * (profitPerUnit + seatBonus)));
  };
}

// Zufall-fix: seeded pseudo-random profit, passes ~1 order in 8. "Fix" because
// the stream is fixed by the duel seed — replay it and it rolls identically.
function createZufallFixBot(seedText) {
  const random = createSeededPrng(`zufall-fix|${seedText}`);
  return (state) => {
    const roll = random();
    if (roll < 0.05) return null;
    return bidForProfit(state, 2 + Math.floor(random() * Math.max(1, Math.ceil(headroom(state) * 0.5))));
  };
}

// Sniper: waits in the dark. Only fires on big orders or fat ceilings, cheap.
function createSniperBot() {
  return (state) => {
    const worthAShot = state.orderSize >= 4 || headroom(state) >= 10;
    if (worthAShot) return bidForProfit(state, 6);
    if (state.ordersLeft <= 10 && state.capacityLeft >= 12) return bidForProfit(state, 2);
    return null;
  };
}

// Accountant: never works below 2 profit per capacity unit. Passes thin orders.
function createAccountantBot() {
  return (state) => {
    const demandedProfit = Math.ceil(1.5 * state.orderSize);
    if (headroom(state) < demandedProfit) return null;
    return bidForProfit(state, demandedProfit);
  };
}

// Gambler: bids at (or one under) the ceiling, hunting orders everyone else
// passed on. Loses every contested auction, feasts on the abandoned ones.
function createGamblerBot() {
  return (state) => {
    if (headroom(state) < 7) return null;
    return bidForProfit(state, headroom(state) - 3);
  };
}

export const BUILT_IN_BOTS = [
  { id: "sprint", name: "Sprint", tagline: "cheapest truck on the dock — wins volume early", create: createSprintBot },
  { id: "marge", name: "Marge", tagline: "asks 35% of the headroom — margin over volume", create: createMargeBot },
  { id: "taktik-v1", name: "Taktik v1", tagline: "fixed capacity thresholds (baseline version)", create: createTaktikV1Bot },
  { id: "taktik-v2", name: "Taktik v2", tagline: "scarcity pricing + endgame capacity dump", create: createTaktikV2Bot },
  { id: "zufall-fix", name: "Zufall-fix", tagline: "seeded pseudo-random — same seed, same rolls", create: createZufallFixBot },
  { id: "sniper", name: "Sniper", tagline: "passes until a big order or fat ceiling appears", create: createSniperBot },
  { id: "accountant", name: "Accountant", tagline: "never below 1.5 profit per capacity unit", create: createAccountantBot },
  { id: "gambler", name: "Gambler", tagline: "ceiling-hunter — feasts on abandoned orders", create: createGamblerBot },
];

export const BOT_COUNT = BUILT_IN_BOTS.length;

export function botById(botId) {
  const bot = BUILT_IN_BOTS.find((b) => b.id === botId);
  if (!bot) throw new Error(`unknown bot id: ${botId}`);
  return bot;
}

export function botName(botId) {
  return botById(botId).name;
}

// Build a fresh bot function for one half of one duel.
export function createBotById(botId, seedText) {
  return botById(botId).create(`${seedText}|${botId}`);
}
