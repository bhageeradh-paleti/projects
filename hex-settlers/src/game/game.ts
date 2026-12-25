// The boardgame.io game. Every move validates fully on the server (all moves are client: false),
// using our own step machine in G rather than boardgame.io turns/stages, so that several
// players can act at once (discards, trade replies) without juggling stages.
import type { Game, Ctx } from 'boardgame.io';
import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { MAX_PLAYERS, resolveMap, roomError, validateMap } from './maps';
import { PACKS, packOf } from './packs';
import {
  canBuildAnything, cantBuild, cleanBundle, count, graph, handSize, harborRatios, has, legalRoads, legalSetupRoads, legalSetupVillages,
  legalTowns, legalVillages, move, pack, robberHexes, robberVictims, scaled, setupPlayer, standardRules, stepSeconds, totalVP, updateLargestArmy, updateLongestRoad,
  validRules,
} from './rules';
import type { Bundle, CardApi, GameEvent, GameState, PID, PlayerState, SetupData, TradeResponse } from './types';

export const GAME_NAME = 'hex-settlers';

export interface Random { D6(): number; Number(): number; Shuffle<T>(a: T[]): T[] }
interface MoveCtx { G: GameState; ctx: Ctx; playerID: PID; random: Random }

const LOG_MAX = 300;
function log(G: GameState, pid: PID | undefined, text: string, ev?: GameEvent) {
  G.log.push({ n: (G.log.at(-1)?.n ?? -1) + 1, pid, text, ev });
  if (G.log.length > LOG_MAX) G.log.splice(0, G.log.length - LOG_MAX);
}
const resName = (G: GameState, r: string) => pack(G).resources.find((x) => x.id === r)?.name ?? r;
export const fmtBundle = (G: GameState, b: Bundle) =>
  Object.entries(b).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${resName(G, r)}`).join(', ') || 'nothing';
const hand = (G: GameState, p: PID) => G.players[p].hand!;

function pickRandomCard(G: GameState, from: PID, random: Random): string | null {
  const cards = Object.entries(hand(G, from)).flatMap(([r, n]) => Array(n).fill(r) as string[]);
  return cards.length ? cards[Math.floor(random.Number() * cards.length)] : null;
}

function stealRandom(G: GameState, from: PID, to: PID, n: number, random: Random): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const r = pickRandomCard(G, from, random);
    if (!r) break;
    move(hand(G, from), hand(G, to), { [r]: 1 });
    got++;
  }
  return got;
}

function checkWin(G: GameState) {
  if (G.winner || !['roll', 'main', 'robber', 'discard', 'build'].includes(G.step)) return;
  // whoever is playing comes first, if their move takes two players there at once
  const winner = [G.turn, ...G.order].find((p) => totalVP(G, p) >= G.vpTarget);
  if (!winner) return;
  G.winner = winner;
  G.turn = winner; // the screens show whose turn it is as the winner
  G.step = 'over';
  G.trade = null;
  G.deadline = null;
  log(G, winner, `wins with ${totalVP(G, winner)} points!`, { k: 'win' });
}

/** Gives whoever must act now a fresh clock, if turns are timed. Setup never is. */
function startClock(G: GameState) {
  G.deadline = G.house.turnSeconds ? Date.now() + stepSeconds(G) * 1000 : null;
}

/** Runs a scoring update and announces an award that changed hands. */
function rescore(G: GameState, update: () => void) {
  const before = { road: G.longestRoad.holder, army: G.largestArmy.holder };
  update();
  const after = { road: G.longestRoad.holder, army: G.largestArmy.holder };
  for (const award of ['road', 'army'] as const) {
    const pid = after[award];
    if (pid && pid !== before[award]) log(G, pid, `now holds ${pack(G).awards[award]}`, { k: 'award', award });
  }
}

// ---------- actions (called after validation, also by autoplay) ----------
function doSetupVillage(G: GameState, pid: PID, v: string) {
  G.buildings[v] = { owner: pid, kind: 'village' };
  G.lastVillage = v;
  log(G, pid, 'placed a village', { k: 'build', piece: 'village', at: v });
  if (G.setupIndex >= G.order.length) {
    const p = pack(G);
    const gain: Bundle = {};
    for (const hid of graph(G).vertices[v].hexes) {
      const res = p.terrains.find((t) => t.id === G.board.hexes.find((h) => h.id === hid)!.terrain)?.produces;
      if (res && G.bank[res] > (gain[res] ?? 0)) gain[res] = (gain[res] ?? 0) + 1;
    }
    move(G.bank, hand(G, pid), gain);
    if (count(gain)) log(G, pid, `got ${fmtBundle(G, gain)}`, { k: 'gain', cards: gain });
  }
  G.step = 'place-road';
}

function doSetupRoad(G: GameState, pid: PID, e: string) {
  G.roads[e] = pid;
  G.lastVillage = null;
  log(G, pid, 'placed a road', { k: 'build', piece: 'road', at: e });
  G.setupIndex++;
  if (G.setupIndex === G.order.length * 2) {
    G.turn = G.order[0];
    G.turnNo = 1;
    G.step = 'roll';
    startClock(G);
    log(G, undefined, 'Setup finished. Let the game begin!');
  } else {
    G.turn = setupPlayer(G);
    G.step = 'place-village';
  }
}

function produce(G: GameState, sum: number) {
  const p = pack(G);
  const g = graph(G);
  const owed: Record<PID, Bundle> = {};
  for (const h of G.board.hexes) {
    if (h.number !== sum || h.id === G.robber) continue;
    const res = p.terrains.find((t) => t.id === h.terrain)?.produces;
    if (!res) continue;
    for (const v of g.hexCorners[h.id]) {
      const b = G.buildings[v];
      if (!b) continue;
      (owed[b.owner] ??= {})[res] = (owed[b.owner][res] ?? 0) + (p.pieces[b.kind].produce ?? 1);
    }
  }
  const gains: Record<PID, Bundle> = {};
  for (const r of p.resources.map((x) => x.id)) {
    const who = Object.keys(owed).filter((pid) => owed[pid][r]);
    const total = who.reduce((s, pid) => s + owed[pid][r], 0);
    if (!total) continue;
    if (total <= G.bank[r]) who.forEach((pid) => ((gains[pid] ??= {})[r] = owed[pid][r]));
    else if (who.length === 1) (gains[who[0]] ??= {})[r] = G.bank[r];
    else log(G, undefined, `The bank is short of ${resName(G, r)}, so nobody gets any`);
  }
  for (const [pid, b] of Object.entries(gains)) {
    move(G.bank, hand(G, pid), b);
    log(G, pid, `got ${fmtBundle(G, b)}`, { k: 'gain', cards: b });
  }
}

function doRoll(G: GameState, random: Random) {
  const quiet = G.turnNo <= G.house.quietRounds * G.order.length;
  let d: [number, number];
  do d = [random.D6(), random.D6()]; while (quiet && d[0] + d[1] === 7);
  G.dice = d;
  const sum = d[0] + d[1];
  log(G, G.turn, `rolled ${sum}`, { k: 'roll', dice: d });
  if (sum === 7) {
    G.pendingDiscard = {};
    for (const p of G.order) if (handSize(G, p) > G.house.discardLimit) G.pendingDiscard[p] = Math.floor(handSize(G, p) / 2);
    G.resumeStep = 'main';
    G.step = Object.keys(G.pendingDiscard).length ? 'discard' : 'robber';
    if (G.step === 'discard') startClock(G);
  } else {
    produce(G, sum);
    G.step = 'main';
  }
}

function doDiscard(G: GameState, pid: PID, b: Bundle) {
  move(hand(G, pid), G.bank, b);
  delete G.pendingDiscard[pid];
  log(G, pid, `discarded ${count(b)} cards`, { k: 'discard', n: count(b) });
  if (Object.keys(G.pendingDiscard).length) return;
  G.step = 'robber';
  startClock(G);
}

function doRobber(G: GameState, pid: PID, hex: string, victim: PID | undefined, random: Random) {
  G.robber = hex;
  if (victim) {
    stealRandom(G, victim, pid, 1, random);
    log(G, pid, `moved the ${pack(G).robberName} and stole a card`, { k: 'robber', hex, victim });
  } else log(G, pid, `moved the ${pack(G).robberName}`, { k: 'robber', hex });
  G.step = G.resumeStep;
}

/** Ends a turn, or one player's building between turns, and moves on to whoever is next. */
function doEndTurn(G: GameState) {
  G.trade = null;
  G.freeRoads = 0;
  G.devPlayed = false;
  const ended = G.step === 'build' ? G.buildAfter! : G.turn;
  const at = G.order.indexOf(ended);
  const queue = [...G.order.slice(at + 1), ...G.order.slice(0, at)];
  G.buildAfter = ended;
  G.step = 'build';
  for (const p of queue) {
    if (!G.builders.includes(p)) continue;
    G.builders = G.builders.filter((x) => x !== p);
    G.turn = p;
    if (canBuildAnything(G, p)) { startClock(G); return; }
  }
  G.buildAfter = null;
  G.turn = queue[0];
  G.turnNo++;
  G.step = 'roll';
  startClock(G);
}

/** After building something: a win, or the end of building between turns once nothing more can be built. */
function afterBuild(G: GameState) {
  checkWin(G);
  if (G.step === 'build' && !canBuildAnything(G, G.turn)) doEndTurn(G);
}

function randomDiscard(G: GameState, pid: PID, random: Random) {
  const b: Bundle = {};
  for (let i = 0; i < G.pendingDiscard[pid]; i++) {
    const cards = Object.entries(hand(G, pid)).flatMap(([r, n]) => Array(n - (b[r] ?? 0)).fill(r) as string[]);
    const r = cards[Math.floor(random.Number() * cards.length)];
    b[r] = (b[r] ?? 0) + 1;
  }
  doDiscard(G, pid, b);
}

const pick = <T,>(a: T[], random: Random) => a[Math.floor(random.Number() * a.length)];

/** Takes the minimum actions that unblock the game for an absent player. */
function forceAdvance(G: GameState, t: PID, random: Random, why = 'was auto-played (turn skipped)') {
  for (let i = 0; i < 20 && !G.winner; i++) {
    if (G.pendingDiscard[t]) { randomDiscard(G, t, random); continue; }
    if (G.turn !== t) return;
    if (G.step === 'place-village') { const v = legalSetupVillages(G); if (!v.length) return; doSetupVillage(G, t, pick(v, random)); }
    else if (G.step === 'place-road') { const e = legalSetupRoads(G); if (!e.length) return; doSetupRoad(G, t, pick(e, random)); }
    else if (G.step === 'roll') doRoll(G, random);
    else if (G.step === 'robber') {
      const hex = pick(robberHexes(G), random);
      doRobber(G, t, hex, pick(robberVictims(G, hex, t), random), random);
    } else if (G.step === 'main' || G.step === 'build') { log(G, t, why); doEndTurn(G); return; }
    else return; // waiting on other players
  }
}

function cardApi(G: GameState, pid: PID, random: Random): CardApi {
  return {
    pid,
    give: (p, b) => move(G.bank, hand(G, p), b),
    takeFromAll: (r) => {
      let n = 0;
      for (const p of G.order) {
        if (p === pid) continue;
        const k = hand(G, p)[r] ?? 0;
        if (k) move(hand(G, p), hand(G, pid), { [r]: k });
        n += k;
      }
      return n;
    },
    stealRandom: (from, n) => stealRandom(G, from, pid, n, random),
    startRobber: () => {
      G.resumeStep = G.step === 'roll' ? 'roll' : 'main';
      G.step = 'robber';
    },
    grantFreeRoads: (n) => (G.freeRoads += n),
    log: (text) => log(G, pid, text),
  };
}

const isTurn = (G: GameState, pid: PID, ...steps: GameState['step'][]) => G.turn === pid && steps.includes(G.step);

// ---------- moves ----------
export const moves = {
  start({ G, ctx, playerID, random }: MoveCtx, seats: unknown) {
    if (G.step !== 'lobby' || playerID !== '0') return INVALID_MOVE;
    if (!Array.isArray(seats) || new Set(seats).size !== seats.length || seats.length < 2) return INVALID_MOVE;
    if (!seats.includes('0') || seats.some((s) => !ctx.playOrder.includes(s))) return INVALID_MOVE;
    G.order = random.Shuffle(seats as PID[]);
    const resources = pack(G).resources.map((r) => r.id);
    const size = (n: number) => scaled(n, G.order.length);
    G.bank = Object.fromEntries(resources.map((r) => [r, size(pack(G).rules.bankPerResource)]));
    G.devDeck = random.Shuffle(pack(G).devCards.flatMap((c) => Array(size(c.count)).fill(c.id) as string[]));
    G.devDeckCount = G.devDeck.length;
    for (const p of G.order) {
      G.players[p] = { hand: Object.fromEntries(resources.map((r) => [r, 0])), handCount: 0, dev: [], devCount: 0, knights: 0, hiddenVP: 0 };
    }
    G.turn = G.order[0];
    G.step = 'place-village';
    log(G, undefined, 'Game started. Place your first village and road.');
  },

  placeSetupVillage({ G, playerID }: MoveCtx, v: string) {
    if (!isTurn(G, playerID, 'place-village') || !legalSetupVillages(G).includes(v)) return INVALID_MOVE;
    doSetupVillage(G, playerID, v);
  },

  placeSetupRoad({ G, playerID }: MoveCtx, e: string) {
    if (!isTurn(G, playerID, 'place-road') || !legalSetupRoads(G).includes(e)) return INVALID_MOVE;
    doSetupRoad(G, playerID, e);
  },

  roll({ G, playerID, random }: MoveCtx) {
    if (!isTurn(G, playerID, 'roll')) return INVALID_MOVE;
    doRoll(G, random);
    checkWin(G);
  },

  discard({ G, playerID }: MoveCtx, b: unknown) {
    const need = G.step === 'discard' ? G.pendingDiscard[playerID] : 0;
    const bundle = cleanBundle(G, b);
    if (!need || !bundle || count(bundle) !== need || !has(hand(G, playerID), bundle)) return INVALID_MOVE;
    doDiscard(G, playerID, bundle);
  },

  moveRobber({ G, playerID, random }: MoveCtx, hex: string, victim?: PID) {
    if (!isTurn(G, playerID, 'robber') || !robberHexes(G).includes(hex)) return INVALID_MOVE;
    const victims = robberVictims(G, hex, playerID);
    if (victims.length ? !victims.includes(victim as PID) : victim !== undefined && victim !== null) return INVALID_MOVE;
    doRobber(G, playerID, hex, victims.length ? victim : undefined, random);
    checkWin(G);
  },

  buildRoad({ G, playerID }: MoveCtx, e: string) {
    if (cantBuild(G, playerID, 'road') || !legalRoads(G, playerID).includes(e)) return INVALID_MOVE;
    if (G.freeRoads > 0) G.freeRoads--;
    else move(hand(G, playerID), G.bank, pack(G).pieces.road.cost);
    G.roads[e] = playerID;
    log(G, playerID, `built a ${pack(G).pieces.road.name.toLowerCase()}`, { k: 'build', piece: 'road', at: e });
    rescore(G, () => updateLongestRoad(G));
    afterBuild(G);
  },

  buildVillage({ G, playerID }: MoveCtx, v: string) {
    if (cantBuild(G, playerID, 'village') || !legalVillages(G, playerID).includes(v)) return INVALID_MOVE;
    move(hand(G, playerID), G.bank, pack(G).pieces.village.cost);
    G.buildings[v] = { owner: playerID, kind: 'village' };
    log(G, playerID, `built a ${pack(G).pieces.village.name.toLowerCase()}`, { k: 'build', piece: 'village', at: v });
    rescore(G, () => updateLongestRoad(G)); // a new village can cut someone's road
    afterBuild(G);
  },

  buildTown({ G, playerID }: MoveCtx, v: string) {
    if (cantBuild(G, playerID, 'town') || !legalTowns(G, playerID).includes(v)) return INVALID_MOVE;
    move(hand(G, playerID), G.bank, pack(G).pieces.town.cost);
    G.buildings[v] = { owner: playerID, kind: 'town' };
    log(G, playerID, `upgraded to a ${pack(G).pieces.town.name.toLowerCase()}`, { k: 'build', piece: 'town', at: v });
    afterBuild(G);
  },

  buyDev({ G, playerID }: MoveCtx) {
    if (cantBuild(G, playerID, 'dev')) return INVALID_MOVE;
    move(hand(G, playerID), G.bank, pack(G).devCardCost);
    const id = G.devDeck.pop()!;
    G.devDeckCount = G.devDeck.length;
    const pl = G.players[playerID];
    pl.dev!.push({ id, boughtTurn: G.turnNo });
    pl.hiddenVP += pack(G).devCards.find((c) => c.id === id)?.vp ?? 0;
    log(G, playerID, 'bought a development card', { k: 'buy' });
    afterBuild(G);
  },

  playDev({ G, playerID, random }: MoveCtx, cardId: string, choice?: unknown) {
    if (!isTurn(G, playerID, 'roll', 'main') || G.devPlayed) return INVALID_MOVE;
    const pl = G.players[playerID];
    const idx = pl.dev!.findIndex((c) => c.id === cardId && c.boughtTurn !== G.turnNo);
    const def = pack(G).devCards.find((c) => c.id === cardId);
    if (idx < 0 || !def || def.vp) return INVALID_MOVE;
    const res = new Set(pack(G).resources.map((r) => r.id));
    const pr = def.prompt ?? { type: 'none' };
    const ok =
      pr.type === 'none' ? true
      : pr.type === 'resource' ? typeof choice === 'string' && res.has(choice)
      : pr.type === 'resources' ? Array.isArray(choice) && choice.length === pr.count && choice.every((c) => res.has(c))
      : typeof choice === 'string' && choice !== playerID && G.order.includes(choice);
    if (!ok) return INVALID_MOVE;
    const before = [...G.log];
    log(G, playerID, `played ${def.name}`, { k: 'play', card: cardId });
    const err = def.effect?.(cardApi(G, playerID, random), choice, G);
    if (typeof err === 'string') {
      G.log = before; // boardgame.io discards the draft anyway; this keeps direct callers clean
      return INVALID_MOVE;
    }
    pl.dev!.splice(idx, 1);
    G.devPlayed = true;
    if (def.army) {
      pl.knights++;
      rescore(G, () => updateLargestArmy(G, playerID));
    }
    checkWin(G);
  },

  bankTrade({ G, playerID }: MoveCtx, give: string, get: string) {
    if (!isTurn(G, playerID, 'main') || give === get) return INVALID_MOVE;
    const ratio = harborRatios(G, playerID)[give];
    if (!ratio || (hand(G, playerID)[give] ?? 0) < ratio || !(G.bank[get] > 0)) return INVALID_MOVE;
    move(hand(G, playerID), G.bank, { [give]: ratio });
    move(G.bank, hand(G, playerID), { [get]: 1 });
    log(G, playerID, `traded ${ratio} ${resName(G, give)} with the bank for 1 ${resName(G, get)}`, { k: 'trade', give: { [give]: ratio }, get: { [get]: 1 } });
  },

  offerTrade({ G, playerID }: MoveCtx, give: unknown, want: unknown) {
    const g = cleanBundle(G, give);
    const w = cleanBundle(G, want);
    if (!isTurn(G, playerID, 'main') || !g || !w || !count(g) || !count(w) || !has(hand(G, playerID), g)) return INVALID_MOVE;
    if (Object.keys(g).some((r) => w[r])) return INVALID_MOVE;
    G.trade = { id: ++G.tradeSeq, give: g, want: w, responses: {} };
  },

  respondTrade({ G, playerID }: MoveCtx, tradeId: number, response: unknown) {
    const t = G.trade;
    if (!t || t.id !== tradeId || playerID === G.turn || !G.order.includes(playerID) || G.step !== 'main') return INVALID_MOVE;
    const r = response as TradeResponse;
    if (r?.type === 'decline') t.responses[playerID] = { type: 'decline' };
    else if (r?.type === 'accept') {
      if (!has(hand(G, playerID), t.want)) return INVALID_MOVE;
      t.responses[playerID] = { type: 'accept' };
    } else if (r?.type === 'counter') {
      const g = cleanBundle(G, r.give);
      const w = cleanBundle(G, r.want);
      if (!g || !w || !count(g) || !count(w) || !has(hand(G, playerID), w)) return INVALID_MOVE;
      t.responses[playerID] = { type: 'counter', give: g, want: w };
    } else return INVALID_MOVE;
  },

  confirmTrade({ G, playerID }: MoveCtx, tradeId: number, partner: PID) {
    const t = G.trade;
    if (!isTurn(G, playerID, 'main') || !t || t.id !== tradeId) return INVALID_MOVE;
    const r = t.responses[partner];
    if (!r || r.type === 'decline') return INVALID_MOVE;
    const deal = r.type === 'counter' ? r : t;
    if (!has(hand(G, playerID), deal.give) || !has(hand(G, partner), deal.want)) return INVALID_MOVE;
    move(hand(G, playerID), hand(G, partner), deal.give);
    move(hand(G, partner), hand(G, playerID), deal.want);
    log(G, playerID, `traded ${fmtBundle(G, deal.give)} for ${fmtBundle(G, deal.want)}`, { k: 'trade', with: partner, give: { ...deal.give }, get: { ...deal.want } });
    G.trade = null;
  },

  cancelTrade({ G, playerID }: MoveCtx) {
    if (G.turn !== playerID || !G.trade) return INVALID_MOVE;
    G.trade = null;
  },

  endTurn({ G, playerID }: MoveCtx) {
    if (!isTurn(G, playerID, 'main', 'build')) return INVALID_MOVE;
    doEndTurn(G);
  },

  /** Ask for (or give up) a go at building once this turn ends. */
  askToBuild({ G, playerID }: MoveCtx, on: boolean) {
    if (!G.house.buildBetween || !G.order.includes(playerID) || G.turn === playerID || !['roll', 'discard', 'robber', 'main'].includes(G.step)) return INVALID_MOVE;
    G.builders = G.builders.filter((p) => p !== playerID);
    if (on) G.builders.push(playerID);
  },

  /** Any player's device may report that time is up; the server's clock decides. */
  timeUp({ G, playerID, random }: MoveCtx) {
    if (!G.deadline || Date.now() < G.deadline || !G.order.includes(playerID)) return INVALID_MOVE;
    if (G.step === 'discard') for (const p of Object.keys(G.pendingDiscard)) randomDiscard(G, p, random);
    else forceAdvance(G, G.turn, random, 'ran out of time');
  },

  /** Creator unblocks the game for a player who has dropped out.
   * shortcut: the server can't see connection status inside a move, so it trusts the creator
   * (the UI only offers this after 60 s offline); check matchData in a custom server route if that's abused. */
  autoplay({ G, playerID, random }: MoveCtx, target: PID) {
    if (playerID !== '0' || target === '0' || !G.order.includes(target) || G.winner || G.step === 'lobby') return INVALID_MOVE;
    forceAdvance(G, target, random);
    checkWin(G);
  },
};

// ---------- setup / views ----------
export function validateSetupData(data: SetupData | undefined, numPlayers: number): string | undefined {
  if (!data || typeof data !== 'object') return 'Missing setup data';
  if (!PACKS[data.packId]) return 'Unknown content pack';
  if (numPlayers < 2 || numPlayers > MAX_PLAYERS) return `2 to ${MAX_PLAYERS} players`;
  if (data.vpTarget !== undefined && (!Number.isInteger(data.vpTarget) || data.vpTarget < 3 || data.vpTarget > 20)) return 'Victory target must be 3–20';
  if (data.rules !== undefined && !validRules(data.rules)) return 'Unknown or invalid house rules';
  const v = validateMap(data.map, PACKS[data.packId]);
  if (v.errors.length) return `Invalid map: ${v.errors[0]}`;
  return roomError(data.map, numPlayers);
}

export function createState(data: SetupData, random: Random): GameState {
  const p = packOf(data.packId);
  const { board, robber } = resolveMap(data.map, p, random);
  return {
    packId: p.id,
    vpTarget: data.vpTarget ?? p.rules.victoryTarget,
    house: { ...standardRules(p), ...data.rules },
    board,
    robber,
    order: [],
    players: {},
    bank: {}, // filled at the start, when the number of players is known
    devDeck: [],
    devDeckCount: 0,
    roads: {},
    buildings: {},
    step: 'lobby',
    turn: '0',
    turnNo: 0,
    setupIndex: 0,
    lastVillage: null,
    dice: null,
    devPlayed: false,
    freeRoads: 0,
    pendingDiscard: {},
    resumeStep: 'main',
    builders: [],
    buildAfter: null,
    deadline: null,
    longestRoad: { holder: null, length: 0 },
    largestArmy: { holder: null, size: 0 },
    trade: null,
    tradeSeq: 0,
    log: [{ n: 0, text: 'Waiting for players to join…' }],
    winner: null,
  };
}

/** What one player may see: other hands and dev cards become counts; the deck is hidden. */
export function playerView(G: GameState, playerID: PID | null | undefined): GameState {
  const players: Record<PID, PlayerState> = {};
  for (const [p, s] of Object.entries(G.players)) {
    const handCount = s.hand ? count(s.hand) : s.handCount;
    const devCount = s.dev ? s.dev.length : s.devCount;
    players[p] = p === playerID ? { ...s, handCount, devCount }
      : { ...s, hand: null, dev: null, handCount, devCount, hiddenVP: G.winner ? s.hiddenVP : 0 };
  }
  return { ...G, players, devDeck: [], now: Date.now() };
}

export const HexSettlers: Game<GameState, Record<string, unknown>, SetupData> = {
  name: GAME_NAME,
  minPlayers: 2,
  maxPlayers: MAX_PLAYERS,
  disableUndo: true,
  validateSetupData,
  setup: ({ random }, data) => createState(data!, random as unknown as Random),
  turn: { activePlayers: ActivePlayers.ALL },
  moves: Object.fromEntries(Object.entries(moves).map(([k, fn]) => [k, { move: fn as never, client: false }])),
  endIf: ({ G }) => (G.winner ? { winner: G.winner } : undefined),
  playerView: ({ G, playerID }) => playerView(G, playerID),
};
