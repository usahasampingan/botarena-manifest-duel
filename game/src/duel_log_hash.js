// duel_log_hash.js — deterministic seed hashing + short duel-log hash.
// Same seed + same bots => byte-identical log => identical hash, always.

// FNV-1a 32-bit over a string. Small, stable across browsers and Node.
export function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// Turn any seed string ("HARBOR-7") into a 32-bit integer seed.
export function seedToInt(seedText) {
  return fnv1a32(String(seedText));
}

// mulberry32: tiny deterministic PRNG. One stream per purpose, never Math.random.
export function createSeededPrng(seedText) {
  let state = seedToInt(seedText) || 1;
  return function nextRandomFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Canonical core of a duel log: only the fields that define the result,
// in a fixed order, so the hash never depends on object key order.
export function canonicalDuelLogText(duel) {
  const lines = [`seed=${duel.seed}`, `bots=${duel.botAId} vs ${duel.botBId}`];
  for (const half of duel.halves) {
    lines.push(`half seat-priority=${half.seatPriorityBotId}`);
    for (const e of half.events) {
      lines.push(
        [e.index, e.size, e.ceiling, e.bidA ?? "pass", e.bidB ?? "pass",
         e.winnerSeat ?? "none", e.profit, e.capacityLeftA, e.capacityLeftB,
         e.scoreA, e.scoreB].join("|"),
      );
    }
  }
  lines.push(`total=${duel.totalA}-${duel.totalB} winner=${duel.winnerBotId ?? "draw"}`);
  return lines.join("\n");
}

// Short readable hash shown on the arena + replay screens, e.g. "log #9f3ac21e".
export function duelLogHash(duel) {
  return fnv1a32(canonicalDuelLogText(duel)).toString(16).padStart(8, "0");
}
