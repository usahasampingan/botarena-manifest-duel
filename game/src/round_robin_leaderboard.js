// round_robin_leaderboard.js — every bot against every other bot:
// 8 bots => 28 pairs × 2 seat orders × 10 seeds = 560 full duels
// (each duel already plays its 30 orders twice with seats swapped).
// League points: 3 per win, 1 per draw. Fully deterministic seed set.

import { BUILT_IN_BOTS } from "./deterministic_bots.js";
import { playDuel } from "./sealed_bid_duel_engine.js";

export const ROUND_ROBIN_SEEDS = [
  "RR-01", "RR-02", "RR-03", "RR-04", "RR-05",
  "RR-06", "RR-07", "RR-08", "RR-09", "RR-10",
];

export function roundRobinDuelCount(botCount = BUILT_IN_BOTS.length, seedCount = ROUND_ROBIN_SEEDS.length) {
  const pairs = (botCount * (botCount - 1)) / 2;
  return pairs * 2 * seedCount; // both seat orders per pair
}

export function runRoundRobinLeaderboard(seeds = ROUND_ROBIN_SEEDS) {
  const table = new Map(BUILT_IN_BOTS.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScore: 0, averageScore: 0,
  }]));
  let duelsPlayed = 0;
  for (let i = 0; i < BUILT_IN_BOTS.length; i++) {
    for (let j = i + 1; j < BUILT_IN_BOTS.length; j++) {
      const first = BUILT_IN_BOTS[i].id;
      const second = BUILT_IN_BOTS[j].id;
      for (const [botAId, botBId] of [[first, second], [second, first]]) {
        for (const seed of seeds) {
          const duel = playDuel(botAId, botBId, seed);
          duelsPlayed++;
          recordResult(table.get(botAId), duel.totalA, duel.winnerBotId === botAId, duel.winnerBotId === null);
          recordResult(table.get(botBId), duel.totalB, duel.winnerBotId === botBId, duel.winnerBotId === null);
        }
      }
    }
  }
  const rows = [...table.values()];
  for (const row of rows) row.averageScore = row.totalScore / row.played;
  rows.sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore);
  return { rows, duelsPlayed, seeds };
}

function recordResult(row, score, won, drew) {
  row.played++;
  row.totalScore += score;
  if (won) { row.wins++; row.leaguePoints += 3; }
  else if (drew) { row.draws++; row.leaguePoints += 1; }
  else row.losses++;
}
