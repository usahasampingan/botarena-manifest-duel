// sealed_bid_duel_engine.js — the exact BotArena discipline, nothing else.
// 30 orders · size 1-5 · ceiling 8-28 · 24 capacity each · cost 3/unit.
// Valid bid: integer, above cost, at most ceiling, capacity covers the size.
// Lowest valid bid wins; equal bids go to the fixed seat priority.
// Winner spends capacity, earns bid - cost. The same 30 orders are then
// replayed with seats swapped; higher combined total wins, equal is a draw.

import { createSeededPrng, duelLogHash } from "./duel_log_hash.js";
import { createBotById } from "./deterministic_bots.js";

export const ORDERS_PER_DUEL = 30;
export const ORDER_SIZE_MIN = 1;
export const ORDER_SIZE_MAX = 5;
export const CEILING_MIN = 8;
export const CEILING_MAX = 28;
export const STARTING_CAPACITY = 24;
export const COST_PER_CAPACITY_UNIT = 3;

export function orderCost(order) {
  return order.size * COST_PER_CAPACITY_UNIT;
}

// The 30 orders of a seed. Ceiling is drawn inside 8..28, scaled with order
// size (a 5-unit order pays more than a 1-unit one) and always above cost,
// so every order is biddable; size and ceiling come from the seed only.
export function generateOrdersFromSeed(seed) {
  const random = createSeededPrng(`orders|${seed}`);
  const orders = [];
  for (let index = 0; index < ORDERS_PER_DUEL; index++) {
    const size = ORDER_SIZE_MIN + Math.floor(random() * (ORDER_SIZE_MAX - ORDER_SIZE_MIN + 1));
    const cost = size * COST_PER_CAPACITY_UNIT;
    const maxHeadroom = 4 + 3 * size;
    const headroom = 2 + Math.floor(random() * (maxHeadroom - 1));
    const ceiling = Math.min(CEILING_MAX, Math.max(CEILING_MIN, cost + headroom));
    orders.push({ index, size, ceiling });
  }
  return orders;
}

// Why a bid counts or not. Returns null when valid, else the refusal reason.
export function bidRefusalReason(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return "passed";
  if (!Number.isInteger(bid)) return "not an integer bid";
  if (capacityLeft < order.size) return "not enough capacity left";
  if (bid <= orderCost(order)) return `bid ${bid} is not above cost ${orderCost(order)}`;
  if (bid > order.ceiling) return `bid ${bid} is above ceiling ${order.ceiling}`;
  return null;
}

export function isValidBid(bid, order, capacityLeft) {
  return bidRefusalReason(bid, order, capacityLeft) === null;
}

// One half: the 30 orders once, the seat-priority seat wins equal bids.
// The winner is tracked per SEAT ("A"/"B"), not per bot id, so a mirror
// match (a bot against itself) credits capacity and profit correctly.
// botA / botB are bot functions: (visibleState) -> integer bid | null.
export function playHalf({ orders, botA, botB, botAId, botBId, seatPriorityBotId, seatPrioritySeat }) {
  const prioritySeat = seatPrioritySeat ?? (seatPriorityBotId === botBId && botAId !== botBId ? "B" : "A");
  let capacityLeftA = STARTING_CAPACITY;
  let capacityLeftB = STARTING_CAPACITY;
  let scoreA = 0;
  let scoreB = 0;
  const events = [];
  for (const order of orders) {
    const ordersLeftIncludingThis = ORDERS_PER_DUEL - order.index;
    // A bot sees only its own side: the order, its capacity, its score, its seat.
    const stateForA = visibleStateForBot(order, capacityLeftA, scoreA, ordersLeftIncludingThis, prioritySeat === "A");
    const stateForB = visibleStateForBot(order, capacityLeftB, scoreB, ordersLeftIncludingThis, prioritySeat === "B");
    const bidA = normaliseBid(botA(stateForA));
    const bidB = normaliseBid(botB(stateForB));
    const refusalA = bidRefusalReason(bidA, order, capacityLeftA);
    const refusalB = bidRefusalReason(bidB, order, capacityLeftB);
    const validA = refusalA === null;
    const validB = refusalB === null;
    let winnerSeat = null;
    if (validA && validB) {
      if (bidA < bidB) winnerSeat = "A";
      else if (bidB < bidA) winnerSeat = "B";
      else winnerSeat = prioritySeat; // tie: fixed seat priority
    } else if (validA) winnerSeat = "A";
    else if (validB) winnerSeat = "B";
    const winnerBotId = winnerSeat === "A" ? botAId : winnerSeat === "B" ? botBId : null;
    let profit = 0;
    if (winnerSeat === "A") {
      profit = bidA - orderCost(order);
      capacityLeftA -= order.size;
      scoreA += profit;
    } else if (winnerSeat === "B") {
      profit = bidB - orderCost(order);
      capacityLeftB -= order.size;
      scoreB += profit;
    }
    events.push({
      index: order.index, size: order.size, ceiling: order.ceiling, cost: orderCost(order),
      bidA, bidB, validA, validB, refusalA, refusalB,
      winnerSeat, winnerBotId, winningBid: winnerSeat === "A" ? bidA : winnerSeat === "B" ? bidB : null,
      profit, capacityLeftA, capacityLeftB, scoreA, scoreB,
    });
  }
  return { seatPriorityBotId, seatPrioritySeat: prioritySeat, events, scoreA, scoreB, capacityLeftA, capacityLeftB };
}

function visibleStateForBot(order, capacityLeft, myScore, ordersLeft, hasSeatPriority) {
  return Object.freeze({
    orderIndex: order.index,
    ordersLeft,
    orderSize: order.size,
    ceiling: order.ceiling,
    cost: orderCost(order),
    capacityLeft,
    myScore,
    hasSeatPriority,
  });
}

function normaliseBid(bid) {
  return bid === undefined ? null : bid;
}

// A full duel: same orders twice, seats swapped for the second half.
// Bots are rebuilt per half from the seed, so seeded bots stay deterministic
// yet do not repeat the identical stream in both halves.
export function playDuel(botAId, botBId, seed) {
  const orders = generateOrdersFromSeed(seed);
  const half1 = playHalf({
    orders,
    botA: createBotById(botAId, `${seed}|half1`),
    botB: createBotById(botBId, `${seed}|half1`),
    botAId, botBId, seatPriorityBotId: botAId, seatPrioritySeat: "A",
  });
  const half2 = playHalf({
    orders,
    botA: createBotById(botAId, `${seed}|half2`),
    botB: createBotById(botBId, `${seed}|half2`),
    botAId, botBId, seatPriorityBotId: botBId, seatPrioritySeat: "B",
  });
  const totalA = half1.scoreA + half2.scoreA;
  const totalB = half1.scoreB + half2.scoreB;
  const duel = {
    seed: String(seed), botAId, botBId, orders,
    halves: [half1, half2], totalA, totalB,
    winnerSeat: totalA > totalB ? "A" : totalB > totalA ? "B" : null,
    winnerBotId: totalA > totalB ? botAId : totalB > totalA ? botBId : null,
  };
  duel.hash = duelLogHash(duel);
  return duel;
}
