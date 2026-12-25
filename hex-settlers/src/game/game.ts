// The boardgame.io game. Every move validates fully on the server (all moves are client: false),
// using our own step machine in G rather than boardgame.io turns/stages, so that several
// players can act at once (discards, trade replies) without juggling stages.
import type { Game, Ctx } from 'boardgame.io';
import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { inlandHexes, MAX_PLAYERS, resolveMap, roomError, shuffleHexes, validateMap } from './maps';
import { PACKS, packOf } from './packs';
import {
  canBuildAnything, canTeam, cantBuild, cleanBundle, count, graph, handSize, harborRatios, has, legalRoads, legalSetupRoads, legalSetupVillages,
  legalTowns, legalVillages, maxTarget, move, pack, pips, reassignArmy, robberHexes, robberVictims, sameTeam, scaled, score, setupPlayer, standardRules, standardTarget, stepSeconds, totalVP, updateLargestArmy, updateLongestRoad,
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
  G.stats!.players[from].robbed += got;
  return got;
}

function checkWin(G: GameState) {
  if (G.winner || !['roll', 'main', 'robber', 'discard', 'build'].includes(G.step)) return;
  // whoever is playing comes first, if their move takes two players there at once
  const first = [G.turn, ...G.order].find((p) => score(G, p) >= G.vpTarget);
  if (first) win(G, G.order.filter((p) => sameTeam(G, p, first)));
  else if (G.house.rounds && G.round > G.house.rounds) {
    const best = Math.max(...G.order.map((p) => score(G, p)));
    win(G, G.order.filter((p) => score(G, p) === best));
  }
}

function win(G: GameState, winners: PID[]) {
  chargeTime(G);
  G.winners = winners;
  const winner = winners.includes(G.turn) ? G.turn : winners[0];
  G.winner = winner;
  G.turn = winner; // the screens show whose turn it is as the winner
  G.step = 'over';
  G.trade = null;
  G.deadline = null;
  for (const p of winners) log(G, p, `wins with ${score(G, p)}${G.teams ? ' team' : ''} points!`, p === winner ? { k: 'win' } : undefined);
}

/** Adds the time since the clock last started to whoever's turn it is. */
function chargeTime(G: GameState) {
  if (G.turnNo) G.stats!.players[G.turn].ms += Date.now() - G.since;
}

/** Gives whoever must act now a fresh clock, if turns are timed. Setup never is. */
function startClock(G: GameState) {
  G.since = Date.now();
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
/** One card from each of these hexes, as far as the bank has them. */
function oneFromEach(G: GameState, pid: PID, hexes: string[]): Bundle {
  const p = pack(G);
  const gain: Bundle = {};
  for (const id of hexes) {
    const res = p.terrains.find((t) => t.id === G.board.hexes.find((h) => h.id === id)!.terrain)?.produces;
    if (res && G.bank[res] > (gain[res] ?? 0)) gain[res] = (gain[res] ?? 0) + 1;
  }
  move(G.bank, hand(G, pid), gain);
  return gain;
}

/** Uncovers the hidden tiles round these corners. Whoever does it gets a card from each, but not for a first village. */
function uncover(G: GameState, pid: PID, corners: string[]) {
  const found = [...new Set(corners.flatMap((v) => graph(G).vertices[v].hexes))].filter((h) => G.seen && !G.seen.includes(h));
  if (!found.length) return;
  G.seen!.push(...found);
  const names = found.map((id) => {
    const h = G.board.hexes.find((x) => x.id === id)!;
    return `${pack(G).terrains.find((t) => t.id === h.terrain)!.name}${h.number ? ` ${h.number}` : ''}`;
  });
  const cards = G.turnNo ? oneFromEach(G, pid, found) : {};
  log(G, pid, `uncovered ${names.join(', ')}${count(cards) ? ` and got ${fmtBundle(G, cards)}` : ''}`, { k: 'reveal', hexes: found, cards });
}

function doSetupVillage(G: GameState, pid: PID, v: string) {
  G.buildings[v] = { owner: pid, kind: 'village' };
  G.lastVillage = v;
  log(G, pid, 'placed a village', { k: 'build', piece: 'village', at: v });
  uncover(G, pid, [v]);
  if (G.setupIndex >= G.order.length) {
    const gain = oneFromEach(G, pid, graph(G).vertices[v].hexes);
    if (count(gain)) log(G, pid, `got ${fmtBundle(G, gain)}`, { k: 'gain', cards: gain });
  }
  G.step = 'place-road';
}

function doSetupRoad(G: GameState, pid: PID, e: string) {
  G.roads[e] = pid;
  G.lastVillage = null;
  log(G, pid, 'placed a road', { k: 'build', piece: 'road', at: e }); // uncovers nothing: that starts with the game
  G.setupIndex++;
  nextSetup(G);
}

function nextSetup(G: GameState) {
  if (G.setupIndex === G.order.length * 2) {
    G.turn = G.order[0];
    G.turnNo = 1;
    G.round = 1;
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
    if (!h.number || h.id === G.robber) continue;
    const res = p.terrains.find((t) => t.id === h.terrain)?.produces;
    if (!res) continue;
    for (const v of g.hexCorners[h.id]) {
      const b = G.buildings[v];
      if (!b || !G.order.includes(b.owner)) continue;
      const n = p.pieces[b.kind].produce ?? 1;
      G.stats!.players[b.owner].due += (n * pips(h.number)) / 36;
      if (h.number === sum) (owed[b.owner] ??= {})[res] = (owed[b.owner][res] ?? 0) + n;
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
    G.stats!.players[pid].got += count(b);
    log(G, pid, `got ${fmtBundle(G, b)}`, { k: 'gain', cards: b });
  }
}

function doRoll(G: GameState, random: Random) {
  const quiet = G.round <= G.house.quietRounds;
  let d: [number, number];
  do d = [random.D6(), random.D6()]; while (quiet && d[0] + d[1] === 7);
  G.dice = d;
  const sum = d[0] + d[1];
  log(G, G.turn, `rolled ${sum}`, { k: 'roll', dice: d });
  G.stats!.dice[sum]++;
  produce(G, sum);
  if (sum === 7) {
    G.pendingDiscard = {};
    for (const p of G.order) if (handSize(G, p) > G.house.discardLimit) G.pendingDiscard[p] = Math.floor(handSize(G, p) / 2);
    G.resumeStep = 'main';
    G.step = Object.keys(G.pendingDiscard).length ? 'discard' : 'robber';
    if (G.step === 'discard') { chargeTime(G); startClock(G); }
  } else G.step = 'main';
}

function doDiscard(G: GameState, pid: PID, b: Bundle) {
  move(hand(G, pid), G.bank, b);
  delete G.pendingDiscard[pid];
  G.stats!.players[pid].discarded += count(b);
  log(G, pid, `discarded ${count(b)} cards`, { k: 'discard', n: count(b) });
  afterDiscards(G);
}

function afterDiscards(G: GameState) {
  if (G.step !== 'discard' || Object.keys(G.pendingDiscard).length) return;
  G.step = 'robber';
  startClock(G);
}

/** Finishes a skipped player's turn, once nobody else has to discard. */
function finishSkip(G: GameState, random: Random) {
  if (G.skipping && G.step === 'robber') forceAdvance(G, G.skipping, random);
}

function doRobber(G: GameState, pid: PID, hex: string, victim: PID | undefined, random: Random) {
  G.robber = hex;
  if (victim) {
    stealRandom(G, victim, pid, 1, random);
    log(G, pid, `moved the ${pack(G).robberName} and stole a card`, { k: 'robber', hex, victim });
  } else log(G, pid, `moved the ${pack(G).robberName}`, { k: 'robber', hex });
  G.step = G.resumeStep;
}

/** Ends a turn, or one player's building between turns, and moves on to whoever is next. Follow it with checkWin: that may have been the last round. */
function doEndTurn(G: GameState) {
  chargeTime(G);
  G.skipping = null;
  G.trade = null;
  G.freeRoads = 0;
  G.devPlayed = false;
  const ended = G.step === 'build' ? G.buildAfter! : G.turn;
  const at = G.order.indexOf(ended);
  const queue = [...G.order.slice(at + 1), ...G.order.slice(0, at + 1)];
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
  if (G.turn === G.order[0] && ++G.round === G.house.rounds) log(G, undefined, 'Last round!');
  startClock(G);
}

/** After building something: a win, or the end of building between turns once nothing more can be built. */
function afterBuild(G: GameState) {
  checkWin(G);
  if (G.step === 'build' && !canBuildAnything(G, G.turn)) { doEndTurn(G); checkWin(G); }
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
function forceAdvance(G: GameState, t: PID, random: Random) {
  for (let i = 0; i < 20 && !G.winner; i++) {
    if (G.pendingDiscard[t]) { randomDiscard(G, t, random); continue; }
    if (G.turn !== t) return;
    if (G.step === 'place-village') { const v = legalSetupVillages(G); if (!v.length) return; doSetupVillage(G, t, pick(v, random)); }
    else if (G.step === 'place-road') { const e = legalSetupRoads(G); if (!e.length) return; doSetupRoad(G, t, pick(e, random)); }
    else if (G.step === 'roll') doRoll(G, random);
    else if (G.step === 'robber') {
      const hex = pick(robberHexes(G), random);
      doRobber(G, t, hex, pick(robberVictims(G, hex, t), random), random);
    } else if (G.step === 'main' || G.step === 'build') { doEndTurn(G); checkWin(G); return; }
    else { G.skipping = t; return; } // the others must discard first
  }
}

/** Takes a player out of the game. Their pieces stay on the board, but collect nothing. */
function doKick(G: GameState, t: PID, random: Random) {
  log(G, t, 'was removed by the host', { k: 'note' });
  G.out.push(t);
  const pl = G.players[t];
  move(pl.hand!, G.bank, { ...pl.hand! });
  G.devDeck = random.Shuffle([...G.devDeck, ...pl.dev!.map((c) => c.id)]);
  G.devDeckCount = G.devDeck.length;
  Object.assign(pl, { dev: [], hiddenVP: 0, knights: 0 });
  delete G.trade?.responses[t];
  G.builders = G.builders.filter((p) => p !== t);

  const setup = G.step === 'place-village' || G.step === 'place-road';
  const mine = G.turn === t;
  if (setup) {
    const turns = [...G.order, ...[...G.order].reverse()];
    G.setupIndex = turns.slice(0, G.setupIndex).filter((p) => p !== t).length;
  } else if (mine) {
    G.pendingDiscard = {};
    doEndTurn(G);
  } else {
    delete G.pendingDiscard[t];
    afterDiscards(G);
  }
  // building between turns goes on from the player before them
  if (G.buildAfter === t) G.buildAfter = G.order.at(G.order.indexOf(t) - 1)!;
  G.order = G.order.filter((p) => p !== t);
  if (setup && mine) { G.lastVillage = null; nextSetup(G); }

  rescore(G, () => {
    updateLongestRoad(G);
    if (G.largestArmy.holder === t) reassignArmy(G);
  });
  if (G.order.every((p) => sameTeam(G, p, G.order[0]))) win(G, G.order);
  else { checkWin(G); finishSkip(G, random); }
}

function cardApi(G: GameState, pid: PID, random: Random): CardApi {
  return {
    pid,
    give: (p, b) => move(G.bank, hand(G, p), b),
    takeFromAll: (r) => {
      let n = 0;
      for (const p of G.order) {
        if (sameTeam(G, p, pid)) continue;
        const k = hand(G, p)[r] ?? 0;
        if (k) move(hand(G, p), hand(G, pid), { [r]: k });
        G.stats!.players[p].robbed += k;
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
    if (G.step !== 'lobby' || playerID !== G.host) return INVALID_MOVE;
    if (!Array.isArray(seats) || new Set(seats).size !== seats.length || seats.length < 2) return INVALID_MOVE;
    if (!seats.includes(G.host) || seats.some((s) => !ctx.playOrder.includes(s) || G.out.includes(s))) return INVALID_MOVE;
    if (G.teams && (seats.length < 4 || seats.some((s) => seats.filter((x) => sameTeam(G, s, x)).length !== 2))) return INVALID_MOVE;
    G.order = random.Shuffle(seats as PID[]);
    // partners sit opposite each other: one of each team, then the others in the same order
    if (G.teams) {
      const firsts = G.order.filter((p, i) => G.order.findIndex((q) => sameTeam(G, p, q)) === i);
      G.order = [...firsts, ...firsts.map((p) => G.order.find((q) => q !== p && sameTeam(G, p, q))!)];
    }
    if (G.house.hiddenMap) {
      const hide = inlandHexes(G.board.hexes).filter((id) => id !== G.robber);
      shuffleHexes(G.board.hexes, hide, random);
      G.seen = G.board.hexes.map((h) => h.id).filter((id) => !hide.includes(id));
    }
    const resources = pack(G).resources.map((r) => r.id);
    const size = (n: number) => scaled(n, G.order.length);
    G.bank = Object.fromEntries(resources.map((r) => [r, size(pack(G).rules.bankPerResource)]));
    G.devDeck = random.Shuffle(pack(G).devCards.flatMap((c) => Array(size(c.count)).fill(c.id) as string[]));
    G.devDeckCount = G.devDeck.length;
    for (const p of G.order) {
      G.players[p] = { hand: Object.fromEntries(resources.map((r) => [r, 0])), handCount: 0, dev: [], devCount: 0, knights: 0, hiddenVP: 0 };
    }
    G.stats = {
      dice: Array(13).fill(0),
      players: Object.fromEntries(G.order.map((p) => [p, { got: 0, due: 0, robbed: 0, discarded: 0, trades: 0, ms: 0 }])),
    };
    G.turn = G.order[0];
    G.step = 'place-village';
    log(G, undefined, 'Game started. Place your first village and road.');
  },

  /** In the waiting room: be partners with this player. Whoever was my partner joins theirs. */
  partner({ G, ctx, playerID }: MoveCtx, target: PID) {
    if (G.step !== 'lobby' || !G.teams || ![playerID, target].every((p) => ctx.playOrder.includes(p)) || sameTeam(G, playerID, target)) return INVALID_MOVE;
    const old = ctx.playOrder.find((p) => p !== playerID && sameTeam(G, p, playerID))!;
    [G.teams[old], G.teams[target]] = [G.teams[target], G.teams[old]];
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

  discard({ G, playerID, random }: MoveCtx, b: unknown) {
    const need = G.step === 'discard' ? G.pendingDiscard[playerID] : 0;
    const bundle = cleanBundle(G, b);
    if (!need || !bundle || count(bundle) !== need || !has(hand(G, playerID), bundle)) return INVALID_MOVE;
    doDiscard(G, playerID, bundle);
    finishSkip(G, random);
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
    uncover(G, playerID, e.split('|'));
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
      : typeof choice === 'string' && G.order.includes(choice) && !sameTeam(G, choice, playerID);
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
    G.stats!.players[playerID].trades++;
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
    for (const p of [playerID, partner]) G.stats!.players[p].trades++;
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
    checkWin(G);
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
    else {
      log(G, G.turn, 'ran out of time', { k: 'note' });
      forceAdvance(G, G.turn, random);
    }
    finishSkip(G, random);
  },

  /** The host plays the least that gets a player's turn, or the discard they owe, out of the way. */
  skip({ G, playerID, random }: MoveCtx, target: PID) {
    if (playerID !== G.host || target === G.host || !G.order.includes(target) || G.step === 'lobby' || G.step === 'over') return INVALID_MOVE;
    if (G.skipping === target || (G.turn !== target && !G.pendingDiscard[target])) return INVALID_MOVE;
    log(G, target, 'was skipped by the host', { k: 'note' });
    forceAdvance(G, target, random);
    finishSkip(G, random);
  },

  /** For good during a game. In the waiting room, a second time puts them back. */
  kick({ G, ctx, playerID, random }: MoveCtx, target: PID) {
    if (playerID !== G.host || target === G.host || G.step === 'over') return INVALID_MOVE;
    if (G.step === 'lobby') {
      if (!ctx.playOrder.includes(target)) return INVALID_MOVE;
      G.out = G.out.includes(target) ? G.out.filter((p) => p !== target) : [...G.out, target];
      return;
    }
    if (!G.order.includes(target)) return INVALID_MOVE;
    doKick(G, target, random);
  },

  /** shortcut: a move can't see who is connected, so this trusts the players: the screen offers it to
   * the next player once the host is away. Check matchData in a custom server route if that's abused. */
  takeHost({ G, ctx, playerID }: MoveCtx) {
    const here = G.step === 'lobby' ? ctx.playOrder.includes(playerID) && !G.out.includes(playerID) : G.order.includes(playerID);
    if (!here || playerID === G.host || G.step === 'over') return INVALID_MOVE;
    G.host = playerID;
    log(G, playerID, 'is the host now', { k: 'note' });
  },
};

// ---------- setup / views ----------
export function validateSetupData(data: SetupData | undefined, numPlayers: number): string | undefined {
  if (!data || typeof data !== 'object') return 'Missing setup data';
  if (!PACKS[data.packId]) return 'Unknown content pack';
  if (numPlayers < 2 || numPlayers > MAX_PLAYERS) return `2 to ${MAX_PLAYERS} players`;
  if (data.vpTarget !== undefined && (!Number.isInteger(data.vpTarget) || data.vpTarget < 3 || data.vpTarget > maxTarget(data.rules?.teams))) return 'Victory target must be 3–20, or up to 30 for teams';
  if (data.rules !== undefined && !validRules(data.rules)) return 'Unknown or invalid house rules';
  if (data.rules?.teams && !canTeam(numPlayers)) return 'Teams of two need 4, 6 or 8 players';
  const seats = Array.from({ length: numPlayers }, (_, i) => String(i));
  if (data.partners !== undefined && (!Array.isArray(data.partners) || data.partners.length !== numPlayers || !seats.every((s) => data.partners!.includes(s)))) return 'Invalid teams';
  const v = validateMap(data.map, PACKS[data.packId]);
  if (v.errors.length) return `Invalid map: ${v.errors[0]}`;
  return roomError(data.map, numPlayers);
}

export function createState(data: SetupData, random: Random): GameState {
  const p = packOf(data.packId);
  const { board, robber } = resolveMap(data.map, p, random);
  return {
    packId: p.id,
    vpTarget: data.vpTarget ?? standardTarget(p, data.rules?.teams),
    house: { ...standardRules(p), ...data.rules },
    board,
    robber,
    seen: null, // set at the start, when the hidden tiles are shuffled
    host: '0',
    order: [],
    out: [],
    teams: data.rules?.teams ? Object.fromEntries((data.partners ?? Array.from({ length: MAX_PLAYERS }, (_, i) => String(i))).map((seat, i) => [seat, i >> 1])) : null,
    players: {},
    bank: {}, // filled at the start, when the number of players is known
    devDeck: [],
    devDeckCount: 0,
    roads: {},
    buildings: {},
    step: 'lobby',
    turn: '0',
    turnNo: 0,
    round: 0,
    setupIndex: 0,
    lastVillage: null,
    dice: null,
    devPlayed: false,
    freeRoads: 0,
    pendingDiscard: {},
    resumeStep: 'main',
    builders: [],
    buildAfter: null,
    skipping: null,
    since: 0,
    deadline: null,
    longestRoad: { holder: null, length: 0 },
    largestArmy: { holder: null, size: 0 },
    trade: null,
    tradeSeq: 0,
    log: [{ n: 0, text: 'Waiting for players to join…' }],
    stats: null, // counted from the start
    winner: null,
    winners: [],
  };
}

/** What one player may see: hands and dev cards become counts, except their own and their partner's; the deck and undiscovered tiles are hidden. */
export function playerView(G: GameState, playerID: PID | null | undefined): GameState {
  const players: Record<PID, PlayerState> = {};
  const mine = (p: PID) => p === playerID || (!!playerID && G.order.includes(playerID) && sameTeam(G, p, playerID));
  for (const [p, s] of Object.entries(G.players)) {
    const handCount = s.hand ? count(s.hand) : s.handCount;
    const devCount = s.dev ? s.dev.length : s.devCount;
    players[p] = mine(p) ? { ...s, handCount, devCount }
      : { ...s, hand: null, dev: null, handCount, devCount, hiddenVP: G.winner ? s.hiddenVP : 0 };
  }
  const covered = (id: string) => !!G.seen && !G.winner && !G.seen.includes(id);
  const board = { ...G.board, hexes: G.board.hexes.map((h) => (covered(h.id) ? { ...h, terrain: 'hidden', number: null } : h)) };
  return { ...G, board, players, devDeck: [], stats: G.winner ? G.stats : null, now: Date.now() };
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
