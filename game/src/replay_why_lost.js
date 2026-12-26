// replay_why_lost.js — plain-language verdict for every order of a duel,
// so a replay answers "why did I lose that one?" move by move.

import { botName } from "./deterministic_bots.js";

// One sentence per order, from botA's point of view of the pairing.
export function explainOrderOutcome(event, botAId, botBId, seatPriorityBotId) {
  const nameA = botName(botAId);
  const nameB = botName(botBId);
  const bidText = (bid, refusal) =>
    bid === null ? "passed" : refusal ? `bid ${bid} (refused: ${refusal})` : `bid ${bid}`;
  const bids = `${nameA} ${bidText(event.bidA, event.refusalA)} · ${nameB} ${bidText(event.bidB, event.refusalB)}`;
  if (!event.winnerBotId) {
    return `${bids} — no valid bid, order unfilled, nobody spends capacity.`;
  }
  const winnerName = botName(event.winnerBotId);
  const loserName = event.winnerSeat === "A" ? nameB : nameA;
  const loserBid = event.winnerSeat === "A" ? event.bidB : event.bidA;
  const loserRefusal = event.winnerSeat === "A" ? event.refusalB : event.refusalA;
  let reason;
  if (loserRefusal) reason = `${loserName} had no valid bid (${loserRefusal})`;
  else if (loserBid === event.winningBid) {
    reason = `equal bids at ${event.winningBid} — seat priority went to ${botName(seatPriorityBotId)}`;
  } else reason = `${event.winningBid} undercut ${loserName}'s ${loserBid} by ${loserBid - event.winningBid}`;
  return `${bids} — ${winnerName} wins: ${reason}. Profit +${event.profit} (bid ${event.winningBid} − cost ${event.cost}), spends ${event.size} capacity.`;
}

// Short verdict tag for the order strip: "A", "B" or "—" plus profit.
export function orderVerdictTag(event, botAId) {
  if (!event.winnerBotId) return "unfilled";
  return `${event.winnerSeat} +${event.profit}`;
}

// Flatten a duel into 60 replay steps (half 1 then half 2), each carrying
// the running totals a replay screen steps through.
export function replaySteps(duel) {
  const steps = [];
  duel.halves.forEach((half, halfIndex) => {
    for (const event of half.events) {
      steps.push({
        step: steps.length,
        half: halfIndex + 1,
        seatPriorityBotId: half.seatPriorityBotId,
        event,
        explanation: explainOrderOutcome(event, duel.botAId, duel.botBId, half.seatPriorityBotId),
      });
    }
  });
  return steps;
}

export function duelResultSentence(duel) {
  const a = botName(duel.botAId);
  const b = botName(duel.botBId);
  if (!duel.winnerBotId) return `Draw ${duel.totalA}–${duel.totalB} after both seat orders.`;
  return `${botName(duel.winnerBotId)} wins the duel ${Math.max(duel.totalA, duel.totalB)}–${Math.min(duel.totalA, duel.totalB)} (${a} ${duel.totalA} · ${b} ${duel.totalB}, seats swapped).`;
}
