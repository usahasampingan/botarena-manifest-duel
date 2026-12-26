// developer_bot_sdk.js — the developer page's contract: what a bot is,
// plus JSON export/import of a full duel log. Import replays the duel from
// its seed and refuses the log if the replay hash does not match.

import { playDuel, ORDERS_PER_DUEL } from "./sealed_bid_duel_engine.js";
import { BUILT_IN_BOTS } from "./deterministic_bots.js";
import { duelLogHash } from "./duel_log_hash.js";

export const BOT_INTERFACE_DOC = [
  "A bot is a JavaScript function: (state) => integer bid | null.",
  "state = { orderIndex, ordersLeft, orderSize, ceiling, cost, capacityLeft, myScore, hasSeatPriority }",
  "Return null to pass. A bid is valid only when it is an integer above cost,",
  "at most the ceiling, and your capacityLeft covers orderSize.",
  "Lowest valid bid wins; equal bids go to the seat-priority bot.",
  "Winner spends orderSize capacity and earns bid - cost.",
  "You only ever see your own side — never the opponent's bid, capacity or score.",
  "Stay deterministic: derive any randomness from a seed, never Math.random.",
];

export const EXAMPLE_CUSTOM_BOT = `// my_bot.js — drop a bot like this into deterministic_bots.js
export function createMyBot(seedText) {
  return (state) => {
    if (state.capacityLeft < state.orderSize) return null; // pass
    const headroom = state.ceiling - state.cost;
    if (headroom < 2) return null;                          // too thin
    return state.cost + Math.max(1, Math.floor(headroom / 3));
  };
}
// then register it: { id: "my-bot", name: "My Bot", tagline: "...", create: createMyBot }`;

export const DUEL_LOG_FORMAT = "botarena/duel-log/v1";

// Full duel log as portable JSON: seed + bots + every order of both halves.
export function exportDuelLogJson(duel) {
  return JSON.stringify({
    format: DUEL_LOG_FORMAT,
    seed: duel.seed,
    botAId: duel.botAId,
    botBId: duel.botBId,
    orders: duel.orders,
    halves: duel.halves.map((half) => ({
      seatPriorityBotId: half.seatPriorityBotId,
      events: half.events,
      scoreA: half.scoreA,
      scoreB: half.scoreB,
    })),
    totalA: duel.totalA,
    totalB: duel.totalB,
    winnerBotId: duel.winnerBotId,
    hash: duel.hash,
  }, null, 2);
}

// Validate an imported log, then replay it from seed+bots and check the hash.
// Returns { ok, errors, duel } — duel is the freshly replayed duel.
export function importDuelLogJson(jsonText) {
  const errors = [];
  let log;
  try {
    log = JSON.parse(jsonText);
  } catch {
    return { ok: false, errors: ["not valid JSON"], duel: null };
  }
  if (log.format !== DUEL_LOG_FORMAT) errors.push(`format must be "${DUEL_LOG_FORMAT}"`);
  const knownIds = new Set(BUILT_IN_BOTS.map((b) => b.id));
  if (!knownIds.has(log.botAId)) errors.push(`unknown botAId: ${log.botAId}`);
  if (!knownIds.has(log.botBId)) errors.push(`unknown botBId: ${log.botBId}`);
  if (typeof log.seed !== "string" || log.seed.length === 0) errors.push("seed must be a non-empty string");
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) {
    errors.push(`orders must list exactly ${ORDERS_PER_DUEL} orders`);
  }
  if (!Array.isArray(log.halves) || log.halves.length !== 2) errors.push("halves must list both seat orders");
  if (errors.length > 0) return { ok: false, errors, duel: null };

  const replayed = playDuel(log.botAId, log.botBId, log.seed);
  if (JSON.stringify(replayed.orders) !== JSON.stringify(log.orders)) {
    errors.push("orders do not match the seed — log was altered or seed is wrong");
  }
  if (log.hash !== replayed.hash) {
    errors.push(`hash mismatch: log says ${log.hash}, replay computes ${replayed.hash}`);
  }
  if (log.totalA !== replayed.totalA || log.totalB !== replayed.totalB) {
    errors.push(`totals mismatch: log says ${log.totalA}-${log.totalB}, replay computes ${replayed.totalA}-${replayed.totalB}`);
  }
  // Also hash the log exactly as imported, catching edits inside events.
  const importedHash = duelLogHash({ ...log, halves: log.halves });
  if (importedHash !== log.hash) errors.push("event log does not hash to its own hash field");
  return { ok: errors.length === 0, errors, duel: replayed };
}
