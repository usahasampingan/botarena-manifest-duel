// arena_ui.js — MANIFEST DUEL screens: live arena, replay with why-lost,
// 560-duel round-robin leaderboard, Taktik v1-vs-v2 version diff, and the
// developer page (bot interface + JSON duel-log export/import).
// Screenshot states: ?shot=1 live duel · 2 replay · 3 leaderboard · 4 diff.

import { playDuel, ORDERS_PER_DUEL, STARTING_CAPACITY } from "./sealed_bid_duel_engine.js";
import { BUILT_IN_BOTS, botById, botName } from "./deterministic_bots.js";
import { replaySteps, duelResultSentence } from "./replay_why_lost.js";
import { runRoundRobinLeaderboard, ROUND_ROBIN_SEEDS } from "./round_robin_leaderboard.js";
import { compareBotVersions } from "./version_comparison_diff.js";
import { BOT_INTERFACE_DOC, EXAMPLE_CUSTOM_BOT, exportDuelLogJson, importDuelLogJson } from "./developer_bot_sdk.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
const SHOT_SEED = "HARBOR-7";

const ui = {
  screen: "arena",
  botAId: "taktik-v2",
  botBId: "gambler",
  seed: SHOT_SEED,
  duel: null,
  cursor: 0, // orders revealed across both halves, 0..60
  playing: false,
  timer: null,
  leaderboard: null,
  comparison: null,
  importMessage: "",
  importOk: null,
};

function newDuel() {
  stopPlaying();
  ui.duel = playDuel(ui.botAId, ui.botBId, ui.seed);
  ui.cursor = 0;
}
function stopPlaying() {
  ui.playing = false;
  if (ui.timer) clearInterval(ui.timer);
  ui.timer = null;
}
function esc(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function botOptions(selectedId) {
  return BUILT_IN_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${b.name}</option>`).join("");
}

function headerHtml() {
  const tabs = [
    ["arena", "1 · Arena"], ["replay", "2 · Replay"], ["leaderboard", "3 · Leaderboard"],
    ["diff", "4 · Version diff"], ["developer", "5 · Developer"],
  ];
  return `
  <header class="top">
    <div>
      <div class="logo">MANIFEST <span class="amber">DUEL</span></div>
      <div class="tagline">Sealed bids, empty trucks — replayable BotArena for autonomous bots</div>
    </div>
    <div class="stat-chips">
      <div class="chip"><b>30</b><span>ORDERS</span></div>
      <div class="chip"><b>24</b><span>CAPACITY</span></div>
      <div class="chip"><b>8</b><span>BOTS</span></div>
      <div class="chip"><b>560</b><span>LEAGUE DUELS</span></div>
    </div>
  </header>
  <nav class="tabs">${tabs.map(([id, label]) =>
    `<button data-screen="${id}" class="${ui.screen === id ? "active" : ""}">${label}</button>`).join("")}
  </nav>`;
}

function controlsHtml(transport = true) {
  return `
  <div class="controls">
    <div><label>BOT A</label><select id="botA">${botOptions(ui.botAId)}</select></div>
    <div><label>BOT B</label><select id="botB">${botOptions(ui.botBId)}</select></div>
    <div><label>SEED</label><input class="seed" id="seed" type="text" value="${esc(ui.seed)}"></div>
    <button class="act" id="newDuel">New duel</button>
    ${transport ? `<button class="act" id="stepBack">◀ Step</button>
    <button class="act primary" id="playPause">${ui.playing ? "❚❚ Pause" : "▶ Play"}</button>
    <button class="act" id="stepFwd">Step ▶</button>
    <button class="act" id="toEnd">To end ⏭</button>` : ""}
  </div>`;
}

// The duel stage shared by arena + replay: both sealed bids revealed,
// capacity bars, running score, seed + log hash always readable.
function stageHtml() {
  const steps = replaySteps(ui.duel);
  const revealed = ui.cursor > 0 ? steps[ui.cursor - 1] : null;
  const upcoming = ui.cursor < steps.length ? steps[ui.cursor] : null;
  const shown = revealed ?? upcoming;
  const e = shown.event;
  const half = shown.half;
  const finished = ui.cursor >= steps.length;
  const capA = revealed ? e.capacityLeftA : STARTING_CAPACITY;
  const capB = revealed ? e.capacityLeftB : STARTING_CAPACITY;
  const scoreA = revealed ? e.scoreA + (half === 2 ? ui.duel.halves[0].scoreA : 0) : 0;
  const scoreB = revealed ? e.scoreB + (half === 2 ? ui.duel.halves[0].scoreB : 0) : 0;
  const bidHtml = (bid, refusal, isWinner) => {
    if (!revealed) return `<div class="bid-big pass">SEALED</div><div class="bid-note">hidden until both bids are in</div>`;
    if (bid === null) return `<div class="bid-big pass">PASS</div><div class="bid-note">${esc(refusal)}</div>`;
    const tied = e.bidA !== null && e.bidA === e.bidB && e.validA && e.validB;
    const note = refusal
      ? `refused: ${esc(refusal)}`
      : isWinner ? `<span class="win">★ WINS ORDER · profit +${e.profit}</span>`
      : tied ? "equal bid — lost the seat-priority tie-break"
      : "valid, but not the lowest";
    return `<div class="bid-big">${bid}</div><div class="bid-note">${note}</div>`;
  };
  const capBar = (left) => `<div class="cap-bar">${Array.from({ length: STARTING_CAPACITY },
    (_, i) => `<i class="${i < left ? "on" : ""}"></i>`).join("")}</div>`;
  const botPanel = (side, botId, bid, refusal, cap, score) => `
    <section class="bot-panel side-${side}${revealed && e.winnerSeat === side.toUpperCase() ? " winner" : ""}">
      <div class="bot-name">${botName(botId)}</div>
      <div class="bot-tag">${esc(botById(botId).tagline)}</div>
      <div class="bid-label">SEALED BID → REVEALED</div>
      ${bidHtml(bid, refusal, e.winnerSeat === side.toUpperCase())}
      <div class="meter-row"><span class="lab">CAPACITY LEFT</span><span class="val">${cap} / 24</span></div>
      ${capBar(cap)}
      <div class="meter-row"><span class="lab">SCORE</span><span class="score-big">${score}</span></div>
    </section>`;
  const verdict = finished
    ? `<span class="win">${esc(duelResultSentence(ui.duel))}</span>`
    : revealed
      ? e.winnerBotId
        ? `<span class="win">${botName(e.winnerBotId)} takes it</span> for +${e.profit}`
        : "No valid bid — order unfilled"
      : "Bids are sealed…";
  const strip = ui.duel.halves[half - 1].events.map((ev, i) => {
    const cls = i === e.index ? "now" : "";
    const fill = (half - 1) * ORDERS_PER_DUEL + i < ui.cursor
      ? (ev.winnerSeat === "A" ? "a" : ev.winnerSeat === "B" ? "b" : "none") : "";
    return `<i class="${fill} ${cls}" title="order ${i + 1}"></i>`;
  }).join("");
  return `
  <div class="stage">
    ${botPanel("a", ui.botAId, e.bidA, e.refusalA, capA, scoreA)}
    <section class="order-card">
      <div class="order-no">ORDER ${e.index + 1} / 30 · HALF ${half} OF 2</div>
      <div class="order-size">${e.size} capacity units</div>
      <div class="crates">${"<i></i>".repeat(e.size)}</div>
      <div class="ceiling-lab">PRICE CEILING</div>
      <div class="ceiling-big">${e.ceiling}</div>
      <div class="order-cost">cost ${e.cost} (3/unit) · lowest valid bid wins · tie → ${botName(shown.seatPriorityBotId)} (seat)</div>
      <div class="verdict">${verdict}</div>
      <div class="half-note">${half === 1 ? "Same 30 orders replay in half 2 with seats swapped" : "Seats swapped — seat priority flipped"}</div>
    </section>
    ${botPanel("b", ui.botBId, e.bidB, e.refusalB, capB, scoreB)}
  </div>
  <div class="order-strip">${strip}</div>
  <div class="seedbar">
    <div><span class="k">SEED</span>${esc(ui.duel.seed)}</div>
    <div><span class="k">DUEL LOG HASH</span><span class="hash">#${ui.duel.hash}</span></div>
    <div><span class="k">PAIRING</span>${botName(ui.botAId)} vs ${botName(ui.botBId)}</div>
    <div><span class="k">ORDERS REVEALED</span>${ui.cursor} / 60</div>
    ${finished
      ? `<div><span class="k">FINAL (BOTH HALVES)</span>${ui.duel.totalA} – ${ui.duel.totalB}</div>`
      : `<div><span class="k">SEAT PRIORITY THIS HALF</span>${botName(shown.seatPriorityBotId)}</div>`}
  </div>
  ${revealed ? `<div class="why"><b>Why:</b> ${esc(shown.explanation)}</div>` : ""}`;
}

function arenaHtml() {
  return `${controlsHtml()}${stageHtml()}
  <footer class="rules"><b>Rules:</b> 30 orders, size 1–5, ceiling 8–28. Each bot has 24 capacity, cost 3/unit.
  A bid must be an integer above cost, at most the ceiling, with capacity to cover the order.
  Lowest valid bid wins (tie → seat priority), winner spends capacity and earns bid − cost.
  The sequence plays twice with seats swapped; higher total wins.</footer>`;
}

function replayHtml() {
  return `
  <div class="screen-title">Replay a duel from its seed</div>
  <div class="screen-sub">Same seed + same bots = identical log, identical hash <b>#${ui.duel.hash}</b>. Step order by order and read why each was won or lost.</div>
  <div class="controls">
    <div><label>BOT A</label><select id="botA">${botOptions(ui.botAId)}</select></div>
    <div><label>BOT B</label><select id="botB">${botOptions(ui.botBId)}</select></div>
    <div><label>SEED</label><input class="seed" id="seed" type="text" value="${esc(ui.seed)}"></div>
    <button class="act" id="newDuel">Load replay</button>
    <button class="act" id="stepBack2">◀ Prev</button>
    <input type="range" id="scrub" min="0" max="60" value="${ui.cursor}">
    <button class="act" id="stepFwd2">Next ▶</button>
  </div>
  ${stageHtml()}`;
}

function leaderboardHtml() {
  if (!ui.leaderboard) ui.leaderboard = runRoundRobinLeaderboard();
  const { rows, duelsPlayed } = ui.leaderboard;
  return `
  <div class="screen-title">Round-robin leaderboard</div>
  <div class="screen-sub">All <b>8 bots</b>, every pair, <b>both seat orders</b>, ${ROUND_ROBIN_SEEDS.length} seeds =
  <b>${duelsPlayed} full duels</b> (each 30 orders × 2 halves). League points: 3 win · 1 draw.</div>
  <table class="league">
    <tr><th>#</th><th>BOT</th><th>PLAYED</th><th>W</th><th>D</th><th>L</th><th>POINTS</th><th>AVG SCORE</th></tr>
    ${rows.map((r, i) => `<tr>
      <td class="rank">${i + 1}</td>
      <td><b>${r.name}</b><div style="color:var(--muted);font-size:13px">${esc(botById(r.botId).tagline)}</div></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
      <td class="pts">${r.leaguePoints}</td><td>${r.averageScore.toFixed(1)}</td></tr>`).join("")}
  </table>
  <footer class="rules">Deterministic: seeds ${ROUND_ROBIN_SEEDS.join(", ")} — rerun any pairing in the arena and the log hash matches.</footer>`;
}

function diffHtml() {
  if (!ui.comparison) ui.comparison = compareBotVersions();
  const c = ui.comparison;
  const holderText = (o, versionName) =>
    o.holder === "version" ? `${versionName} +${o.profit}` : o.holder === "opponent" ? `opponent +${-o.profit}` : "unfilled";
  return `
  <div class="screen-title">Version comparison: Taktik v1 → v2</div>
  <div class="screen-sub">Same 3 opponents, same ${c.seeds.length} seeds, ${c.ordersCompared.toLocaleString("en-US")} orders compared —
  <b>${c.changedOrderCount} orders changed outcome</b>. Total ${c.totalX} → ${c.totalY}
  (<b>${c.totalDifference >= 0 ? "+" : ""}${c.totalDifference}</b> for v2).</div>
  <div class="diff-cards">
    ${c.perOpponent.map((o) => `
    <div class="diff-card">
      <h3>vs ${o.opponentName}</h3>
      <div class="nums">v1 ${o.scoreX} → v2 ${o.scoreY}</div>
      <div class="delta ${o.difference >= 0 ? "up" : "down"}">${o.difference >= 0 ? "+" : ""}${o.difference}</div>
      <div style="color:var(--muted)">${o.changedOrders} orders changed</div>
    </div>`).join("")}
  </div>
  <div class="screen-sub" style="margin-bottom:6px"><b>Biggest changed orders</b> (seed · half · order · bids v1/v2 vs opponent · outcome swing)</div>
  <div class="changed-list">
    ${c.changedOrders.filter((o, i, all) => all.slice(0, i).filter((x) => x.opponentId === o.opponentId).length < 5).slice(0, 12).map((o) => `
    <div class="changed-row">
      <span>${o.seed} H${o.half} #${o.orderIndex + 1}</span>
      <span>vs ${o.opponentName}</span>
      <span>size ${o.size} ceiling ${o.ceiling}</span>
      <span>bid v1 ${o.bidX ?? "pass"} → v2 ${o.bidY ?? "pass"} (opp ${o.opponentBid ?? "pass"})</span>
      <span>${holderText(o.before, "v1")} → ${holderText(o.after, "v2")}</span>
      <span class="swing ${o.swing >= 0 ? "delta up" : "delta down"}">${o.swing >= 0 ? "+" : ""}${o.swing}</span>
    </div>`).join("")}
  </div>`;
}

function developerHtml() {
  return `
  <div class="screen-title">Developer page</div>
  <div class="screen-sub">Write a bot, register it, replay anything. Full duel logs export/import as JSON and are verified by replay + hash.</div>
  <div class="dev-grid">
    <section class="dev-card">
      <h3>Bot interface</h3>
      <ul>${BOT_INTERFACE_DOC.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
      <h3 style="margin-top:14px">Example bot</h3>
      <pre class="code">${esc(EXAMPLE_CUSTOM_BOT)}</pre>
    </section>
    <section class="dev-card">
      <h3>Export duel log (JSON)</h3>
      <p>Current duel: ${botName(ui.botAId)} vs ${botName(ui.botBId)}, seed ${esc(ui.duel.seed)}, hash #${ui.duel.hash}.</p>
      <textarea class="log" id="exportLog" readonly>${esc(exportDuelLogJson(ui.duel))}</textarea>
      <h3 style="margin-top:14px">Import &amp; verify a duel log</h3>
      <textarea class="log" id="importLog" placeholder="Paste a botarena/duel-log/v1 JSON log…"></textarea>
      <div style="margin-top:10px"><button class="act primary" id="importBtn">Import, replay &amp; verify hash</button></div>
      ${ui.importMessage ? `<div class="import-result ${ui.importOk ? "ok" : "bad"}">${esc(ui.importMessage)}</div>` : ""}
    </section>
  </div>`;
}

function render() {
  const body = { arena: arenaHtml, replay: replayHtml, leaderboard: leaderboardHtml, diff: diffHtml, developer: developerHtml }[ui.screen]();
  app.innerHTML = headerHtml() + body;
  wire();
}

function readControls() {
  const a = document.getElementById("botA");
  const b = document.getElementById("botB");
  const s = document.getElementById("seed");
  if (a) ui.botAId = a.value;
  if (b) ui.botBId = b.value;
  if (s && s.value.trim()) ui.seed = s.value.trim().toUpperCase();
}
function step(delta) {
  stopPlaying();
  ui.cursor = Math.max(0, Math.min(60, ui.cursor + delta));
  render();
}
function wire() {
  app.querySelectorAll("[data-screen]").forEach((btn) =>
    btn.addEventListener("click", () => { stopPlaying(); ui.screen = btn.dataset.screen; render(); }));
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener("click", fn); };
  on("newDuel", () => { readControls(); newDuel(); render(); });
  on("stepBack", () => step(-1));
  on("stepFwd", () => step(1));
  on("stepBack2", () => step(-1));
  on("stepFwd2", () => step(1));
  on("toEnd", () => { stopPlaying(); ui.cursor = 60; render(); });
  on("playPause", () => {
    if (ui.playing) { stopPlaying(); render(); return; }
    if (ui.cursor >= 60) ui.cursor = 0;
    ui.playing = true;
    ui.timer = setInterval(() => {
      ui.cursor++;
      if (ui.cursor >= 60) stopPlaying();
      render();
    }, 650);
    render();
  });
  const scrub = document.getElementById("scrub");
  if (scrub) scrub.addEventListener("input", () => { stopPlaying(); ui.cursor = Number(scrub.value); render(); });
  on("importBtn", () => {
    const text = document.getElementById("importLog").value;
    const result = importDuelLogJson(text);
    if (result.ok) {
      ui.botAId = result.duel.botAId;
      ui.botBId = result.duel.botBId;
      ui.seed = result.duel.seed;
      ui.duel = result.duel;
      ui.cursor = 60;
      ui.importOk = true;
      ui.importMessage = `✓ Verified: replay from seed ${result.duel.seed} reproduces hash #${result.duel.hash}, totals ${result.duel.totalA}–${result.duel.totalB}. Loaded into the arena.`;
    } else {
      ui.importOk = false;
      ui.importMessage = `✗ Rejected: ${result.errors.join("; ")}`;
    }
    render();
  });
}

// Deterministic screenshot states (?shot=1..4), fixed seed HARBOR-7.
function applyShot(shot) {
  ui.botAId = "taktik-v2";
  ui.botBId = "gambler";
  ui.seed = SHOT_SEED;
  newDuel();
  if (shot === "1") { ui.screen = "arena"; ui.cursor = 11; }       // order 11: 24–24 tie, seat priority
  else if (shot === "2") { ui.screen = "replay"; ui.cursor = 13; } // order 13: why Taktik won, Gambler rich in capacity
  else if (shot === "3") { ui.screen = "leaderboard"; }
  else if (shot === "4") { ui.screen = "diff"; }
}

newDuel();
if (params.has("shot")) applyShot(params.get("shot"));
render();
