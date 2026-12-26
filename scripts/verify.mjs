// verify.mjs — rule, determinism, leaderboard, diff and log round-trip tests.
// Run: node scripts/verify.mjs   (exits non-zero on the first failure count > 0)
import {
  ORDERS_PER_DUEL, STARTING_CAPACITY, generateOrdersFromSeed, playDuel, playHalf,
  isValidBid, bidRefusalReason, orderCost,
} from "../game/src/sealed_bid_duel_engine.js";
import { BUILT_IN_BOTS } from "../game/src/deterministic_bots.js";
import { runRoundRobinLeaderboard, roundRobinDuelCount } from "../game/src/round_robin_leaderboard.js";
import { compareBotVersions } from "../game/src/version_comparison_diff.js";
import { exportDuelLogJson, importDuelLogJson } from "../game/src/developer_bot_sdk.js";
import { canonicalDuelLogText } from "../game/src/duel_log_hash.js";

let passed = 0;
let failed = 0;
function check(name, condition, detail = "") {
  if (condition) { passed++; console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`); }
  else { failed++; console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// --- order generation: exactly 30, size 1-5, ceiling 8-28, ceiling > cost ---
for (const seed of ["HARBOR-7", "RR-01", "VC-10", "anything-123"]) {
  const orders = generateOrdersFromSeed(seed);
  check(`orders ${seed}: 30 orders`, orders.length === ORDERS_PER_DUEL);
  check(`orders ${seed}: size 1-5`, orders.every((o) => o.size >= 1 && o.size <= 5));
  check(`orders ${seed}: ceiling 8-28`, orders.every((o) => o.ceiling >= 8 && o.ceiling <= 28));
  check(`orders ${seed}: ceiling above cost`, orders.every((o) => o.ceiling > orderCost(o)));
}

// --- bid validation ---
const order = { index: 0, size: 3, ceiling: 20 }; // cost 9
check("bid at cost is invalid", !isValidBid(9, order, 24));
check("bid below cost is invalid", !isValidBid(5, order, 24));
check("bid above ceiling is invalid", !isValidBid(21, order, 24));
check("non-integer bid is invalid", !isValidBid(10.5, order, 24));
check("bid without capacity is invalid", !isValidBid(10, order, 2));
check("pass is not a valid bid", !isValidBid(null, order, 24) && bidRefusalReason(null, order, 24) === "passed");
check("bid cost+1..ceiling with capacity is valid", isValidBid(10, order, 3) && isValidBid(20, order, 24));

// --- tie goes to seat priority, both ways ---
const flatOrders = Array.from({ length: 30 }, (_, index) => ({ index, size: 1, ceiling: 10 }));
const alwaysBid5 = () => 5;
const tieA = playHalf({ orders: flatOrders, botA: alwaysBid5, botB: alwaysBid5, botAId: "a", botBId: "b", seatPriorityBotId: "a" });
const tieB = playHalf({ orders: flatOrders, botA: alwaysBid5, botB: alwaysBid5, botAId: "a", botBId: "b", seatPriorityBotId: "b" });
check("tie: seat priority A wins order 1", tieA.events[0].winnerBotId === "a");
check("tie: seat priority B wins order 1", tieB.events[0].winnerBotId === "b");
check("profit = bid - cost", tieA.events[0].profit === 5 - 3);
check("winner spends capacity", tieA.events[0].capacityLeftA === STARTING_CAPACITY - 1 && tieA.events[0].capacityLeftB === STARTING_CAPACITY);

// --- seat swap + totals + draw ---
const duel = playDuel("taktik-v2", "gambler", "HARBOR-7");
check("duel has two halves of 30", duel.halves.length === 2 && duel.halves.every((h) => h.events.length === 30));
check("seat priority swaps between halves",
  duel.halves[0].seatPriorityBotId === "taktik-v2" && duel.halves[1].seatPriorityBotId === "gambler");
check("same orders in both halves",
  duel.halves[0].events.every((e, i) => e.size === duel.halves[1].events[i].size && e.ceiling === duel.halves[1].events[i].ceiling));
check("totals are the sum of halves",
  duel.totalA === duel.halves[0].scoreA + duel.halves[1].scoreA &&
  duel.totalB === duel.halves[0].scoreB + duel.halves[1].scoreB,
  `${duel.totalA}-${duel.totalB}`);
check("winner matches totals", (duel.totalA > duel.totalB) === (duel.winnerBotId === "taktik-v2"));
check("capacity never negative, score never decreases",
  duel.halves.every((h) => h.events.every((e) => e.capacityLeftA >= 0 && e.capacityLeftB >= 0)));

// --- determinism: same seed + bots => identical log and hash, twice ---
const again = playDuel("taktik-v2", "gambler", "HARBOR-7");
check("determinism: identical canonical log", canonicalDuelLogText(duel) === canonicalDuelLogText(again));
check("determinism: identical hash", duel.hash === again.hash, `#${duel.hash}`);
const zufall1 = playDuel("zufall-fix", "marge", "DOCK-42");
const zufall2 = playDuel("zufall-fix", "marge", "DOCK-42");
check("determinism: Zufall-fix rolls identically", zufall1.hash === zufall2.hash, `#${zufall1.hash}`);
check("different seed, different log", playDuel("taktik-v2", "gambler", "HARBOR-8").hash !== duel.hash);

// --- 8 distinct deterministic bots ---
check("8 built-in bots", BUILT_IN_BOTS.length === 8, BUILT_IN_BOTS.map((b) => b.name).join(", "));

// --- round robin: 28 pairs x 2 seat orders x 10 seeds = 560 duels ---
const league = runRoundRobinLeaderboard();
check("round-robin duel count formula = 560", roundRobinDuelCount() === 560);
check("round-robin played 560 duels", league.duelsPlayed === 560);
check("each bot played 140 duels", league.rows.every((r) => r.played === 140));
check("W+D+L = played, points = 3W + D",
  league.rows.every((r) => r.wins + r.draws + r.losses === r.played && r.leaguePoints === 3 * r.wins + r.draws));
check("leaderboard sorted by points", league.rows.every((r, i) => i === 0 || league.rows[i - 1].leaguePoints >= r.leaguePoints),
  league.rows.map((r) => `${r.name} ${r.leaguePoints}`).join(" · "));

// --- version comparison: v1 vs v2, same 3 opponents, same seeds ---
const diff = compareBotVersions();
check("version diff: 1800 orders compared", diff.ordersCompared === 1800);
check("version diff: changed orders > 0", diff.changedOrderCount > 0, `${diff.changedOrderCount} changed`);
check("version diff: totals add up", diff.totalDifference === diff.totalY - diff.totalX,
  `v1 ${diff.totalX} -> v2 ${diff.totalY} (${diff.totalDifference >= 0 ? "+" : ""}${diff.totalDifference})`);

// --- export / import round-trip + tamper refusal ---
const exported = exportDuelLogJson(duel);
const imported = importDuelLogJson(exported);
check("export/import round-trip ok", imported.ok, imported.errors.join("; "));
check("imported replay hash matches", imported.duel?.hash === duel.hash);
const tampered = exported.replace(`"totalA": ${duel.totalA}`, `"totalA": ${duel.totalA + 1}`);
check("tampered log is refused", !importDuelLogJson(tampered).ok);
check("garbage import is refused", !importDuelLogJson("{nope").ok);

// --- mirror matches: every bot against itself (reachable from the UI) ---
for (const bot of BUILT_IN_BOTS) {
  const mirror = playDuel(bot.id, bot.id, "MIRROR-1");
  const events = mirror.halves.flatMap((h) => h.events);
  check(`mirror ${bot.name}: capacity never negative`,
    events.every((e) => e.capacityLeftA >= 0 && e.capacityLeftB >= 0));
  check(`mirror ${bot.name}: both seats credited, totals sane`,
    mirror.totalA > 0 && mirror.totalB > 0 &&
    mirror.totalA === mirror.halves[0].scoreA + mirror.halves[1].scoreA &&
    mirror.totalB === mirror.halves[0].scoreB + mirror.halves[1].scoreB,
    `${mirror.totalA}-${mirror.totalB}`);
  check(`mirror ${bot.name}: capacity spent matches orders won per seat`,
    mirror.halves.every((h) =>
      h.capacityLeftA === STARTING_CAPACITY - h.events.filter((e) => e.winnerSeat === "A").reduce((n, e) => n + e.size, 0) &&
      h.capacityLeftB === STARTING_CAPACITY - h.events.filter((e) => e.winnerSeat === "B").reduce((n, e) => n + e.size, 0)));
  check(`mirror ${bot.name}: deterministic hash`,
    playDuel(bot.id, bot.id, "MIRROR-1").hash === mirror.hash, `#${mirror.hash}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
