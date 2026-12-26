// version_comparison_diff.js — Taktik v1 vs Taktik v2 against the SAME
// three opponents on the SAME seeds, order by order. The diff lists every
// order whose outcome changed between versions: who won it, and the profit.

import { playDuel } from "./sealed_bid_duel_engine.js";
import { botName } from "./deterministic_bots.js";

export const COMPARISON_BOT_X = "taktik-v1";
export const COMPARISON_BOT_Y = "taktik-v2";
export const COMPARISON_OPPONENTS = ["sprint", "marge", "sniper"];
export const COMPARISON_SEEDS = [
  "VC-01", "VC-02", "VC-03", "VC-04", "VC-05",
  "VC-06", "VC-07", "VC-08", "VC-09", "VC-10",
];

// Outcome of one order from the versioned bot's point of view.
function outcomeFor(event, versionBotId, opponentId) {
  if (!event.winnerBotId) return { holder: "unfilled", profit: 0 };
  if (event.winnerBotId === versionBotId) return { holder: "version", profit: event.profit };
  return { holder: "opponent", profit: -event.profit };
}

export function compareBotVersions(
  botXId = COMPARISON_BOT_X,
  botYId = COMPARISON_BOT_Y,
  opponents = COMPARISON_OPPONENTS,
  seeds = COMPARISON_SEEDS,
) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  let ordersCompared = 0;
  for (const opponentId of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let changedVsOpponent = 0;
    for (const seed of seeds) {
      const duelX = playDuel(botXId, opponentId, seed);
      const duelY = playDuel(botYId, opponentId, seed);
      scoreX += duelX.totalA;
      scoreY += duelY.totalA;
      duelX.halves.forEach((halfX, halfIndex) => {
        halfX.events.forEach((eventX, eventIndex) => {
          const eventY = duelY.halves[halfIndex].events[eventIndex];
          ordersCompared++;
          const before = outcomeFor(eventX, botXId, opponentId);
          const after = outcomeFor(eventY, botYId, opponentId);
          if (before.holder !== after.holder || before.profit !== after.profit) {
            changedVsOpponent++;
            changedOrders.push({
              opponentId, opponentName: botName(opponentId), seed,
              half: halfIndex + 1, orderIndex: eventX.index,
              size: eventX.size, ceiling: eventX.ceiling,
              bidX: eventX.bidA, bidY: eventY.bidA, opponentBid: eventX.bidB,
              before, after,
              swing: after.profit - before.profit,
            });
          }
        });
      });
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({
      opponentId, opponentName: botName(opponentId),
      scoreX, scoreY, difference: scoreY - scoreX, changedOrders: changedVsOpponent,
    });
  }
  changedOrders.sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  return {
    botXId, botYId, opponents, seeds, perOpponent,
    totalX, totalY, totalDifference: totalY - totalX,
    ordersCompared, changedOrderCount: changedOrders.length, changedOrders,
  };
}
