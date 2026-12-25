// Shared by the test files: a seeded dice cup, a game without the network, and bots that play it.
import { expect } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createState, moves, type Random } from './game';
import { graphOf } from './hex';
import { BUILTIN_MAPS } from './maps';
import { PACKS } from './packs';
import {
  cantBuild, harborRatios, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, legalVillages, pack, robberHexes, robberVictims, sameTeam, scaled,
} from './rules';
import type { GameState, HouseRules, MapDef, PID } from './types';

export function seeded(seed: number): Random {
  let a = seed;
  const Number = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    Number,
    D6: () => 1 + Math.floor(Number() * 6),
    Shuffle: <T,>(arr: T[]) => {
      const x = [...arr];
      for (let i = x.length - 1; i > 0; i--) {
        const j = Math.floor(Number() * (i + 1));
        [x[i], x[j]] = [x[j], x[i]];
      }
      return x;
    },
  };
}

export const classic = BUILTIN_MAPS[0];

export function newGame(n = 3, seed = 1, map: MapDef = classic, packId = 'base', rules: Partial<HouseRules> = {}) {
  const random = seeded(seed);
  const G = createState({ packId, map, rules }, random);
  const playOrder = Array.from({ length: n }, (_, i) => String(i));
  const call = (name: keyof typeof moves, pid: PID, ...args: unknown[]) =>
    (moves[name] as (...a: unknown[]) => unknown)({ G, ctx: { playOrder }, playerID: pid, random }, ...args);
  expect(call('start', '0', playOrder)).not.toBe(INVALID_MOVE);
  return { G, call, random };
}

export function checkInvariants(G: GameState) {
  const p = pack(G);
  for (const r of p.resources) {
    const inHands = G.order.reduce((s, pid) => s + (G.players[pid].hand![r.id] ?? 0), 0);
    expect(G.bank[r.id] + inHands).toBe(scaled(p.rules.bankPerResource, Object.keys(G.players).length)); // also after someone is kicked
    expect(G.bank[r.id]).toBeGreaterThanOrEqual(0);
    for (const pid of G.order) expect(G.players[pid].hand![r.id] ?? 0).toBeGreaterThanOrEqual(0);
  }
  const cards = G.devDeck.length + Object.values(G.players).reduce((s, x) => s + x.dev!.length, 0);
  expect(G.devDeckCount).toBe(G.devDeck.length);
  expect(G.seen === null).toBe(!G.house.hiddenMap);
  // whatever a road or building touches is uncovered, and the Bandit never stands on a hidden tile
  if (G.seen) for (const h of [G.robber, ...[...Object.keys(G.buildings), ...Object.keys(G.roads).flatMap((e) => e.split('|'))].flatMap((v) => graphOf(G.board).vertices[v].hexes)]) expect(G.seen).toContain(h);
  if (G.house.rounds) expect(G.round).toBeLessThanOrEqual(G.house.rounds + (G.winner ? 1 : 0));
  expect(cards).toBeLessThanOrEqual(p.devCards.reduce((s, c) => s + scaled(c.count, Object.keys(G.players).length), 0));
  for (const pid of G.order) {
    expect(Object.values(G.roads).filter((o) => o === pid).length).toBeLessThanOrEqual(p.pieces.road.limit);
    for (const k of ['village', 'town'] as const)
      expect(Object.values(G.buildings).filter((b) => b.owner === pid && b.kind === k).length).toBeLessThanOrEqual(p.pieces[k].limit);
  }
}

export function setupAll(G: GameState, call: ReturnType<typeof newGame>['call'], random: Random) {
  while (G.step === 'place-village' || G.step === 'place-road') {
    const pid = G.turn;
    if (G.step === 'place-village') {
      const opts = legalSetupVillages(G);
      expect(call('placeSetupVillage', pid, opts[Math.floor(random.Number() * opts.length)])).not.toBe(INVALID_MOVE);
    } else {
      const opts = legalSetupRoads(G);
      expect(call('placeSetupRoad', pid, opts[0])).not.toBe(INVALID_MOVE);
    }
  }
}

/** A simple bot: only ever picks options the rules module says are legal, so any INVALID_MOVE is a bug. */
export function playToEnd(seed: number, n: number, map: MapDef, packId: string, rules: Partial<HouseRules> = {}, hostActs = false, watch?: (G: GameState) => void) {
  const { G, call, random } = newGame(n, seed, map, packId, rules);
  const ok = (r: unknown) => expect(r).not.toBe(INVALID_MOVE);
  const pk = PACKS[packId];
  const pickR = <T,>(a: T[]) => a[Math.floor(random.Number() * a.length)];
  setupAll(G, call, random);
  let moveCount = 0;
  while (!G.winner && moveCount++ < 30000) {
    checkInvariants(G);
    watch?.(G);
    expect(G.order).toContain(G.turn);
    if (hostActs && random.Number() < 0.02) {
      const others = G.order.filter((p) => p !== G.host);
      const busy = others.filter((p) => p !== G.skipping && (p === G.turn || G.pendingDiscard[p]));
      if (busy.length) { ok(call('skip', G.host, pickR(busy))); continue; }
      if (G.order.length > 2 && random.Number() < 0.2) { ok(call('kick', G.host, pickR(others))); continue; }
    }
    if (G.step === 'discard') {
      for (const [pid, k] of Object.entries(G.pendingDiscard)) {
        const b: Record<string, number> = {};
        let left = k;
        for (const [r, c] of Object.entries(G.players[pid].hand!)) {
          const take = Math.min(c, left);
          if (take) b[r] = take;
          left -= take;
        }
        ok(call('discard', pid, b));
      }
      continue;
    }
    const pid = G.turn;
    const me = G.players[pid];
    if (G.house.buildBetween && G.step === 'main') for (const p of G.order) if (p !== pid && !G.builders.includes(p) && random.Number() < 0.2) ok(call('askToBuild', p, true));
    if (G.step === 'build') {
      if (!cantBuild(G, pid, 'town')) ok(call('buildTown', pid, pickR(legalTowns(G, pid))));
      else if (!cantBuild(G, pid, 'village')) ok(call('buildVillage', pid, pickR(legalVillages(G, pid))));
      else if (!cantBuild(G, pid, 'dev')) ok(call('buyDev', pid));
      else ok(call('endTurn', pid));
      continue;
    }
    if (G.step === 'roll') {
      const bandit = me.dev!.find((c) => c.id === 'bandit' && c.boughtTurn !== G.turnNo);
      if (bandit && !G.devPlayed && random.Number() < 0.5) ok(call('playDev', pid, 'bandit'));
      else ok(call('roll', pid));
      continue;
    }
    if (G.step === 'robber') {
      const hex = pickR(robberHexes(G));
      ok(call('moveRobber', pid, hex, pickR(robberVictims(G, hex, pid))));
      continue;
    }
    expect(G.step).toBe('main');
    // play a non-VP card sometimes
    const playable = me.dev!.find((c) => c.boughtTurn !== G.turnNo && !pk.devCards.find((d) => d.id === c.id)!.vp);
    if (playable && !G.devPlayed && random.Number() < 0.5) {
      const def = pk.devCards.find((d) => d.id === playable.id)!;
      const res = pk.resources.map((r) => r.id);
      const choice = def.prompt?.type === 'resource' ? pickR(res)
        : def.prompt?.type === 'resources' ? Array.from({ length: def.prompt.count }, () => res.find((r) => G.bank[r] >= 2)!)
        : def.prompt?.type === 'player' ? pickR(G.order.filter((p) => !sameTeam(G, p, pid))) : undefined;
      ok(call('playDev', pid, playable.id, choice));
      continue;
    }
    if (G.freeRoads > 0 && legalRoads(G, pid).length && !cantBuild(G, pid, 'road')) { ok(call('buildRoad', pid, pickR(legalRoads(G, pid)))); continue; }
    if (!cantBuild(G, pid, 'town')) { ok(call('buildTown', pid, pickR(legalTowns(G, pid)))); continue; }
    if (!cantBuild(G, pid, 'village')) { ok(call('buildVillage', pid, pickR(legalVillages(G, pid)))); continue; }
    if (!legalVillages(G, pid).length && !cantBuild(G, pid, 'road')) { ok(call('buildRoad', pid, pickR(legalRoads(G, pid)))); continue; }
    if (!cantBuild(G, pid, 'dev') && random.Number() < 0.7) { ok(call('buyDev', pid)); continue; }
    // bank trade surplus into what we lack most
    const ratios = harborRatios(G, pid);
    const surplus = pk.resources.map((r) => r.id).find((r) => (me.hand![r] ?? 0) >= ratios[r] + 1);
    const lack = pk.resources.map((r) => r.id).filter((r) => r !== surplus && G.bank[r] > 0).sort((a, b) => (me.hand![a] ?? 0) - (me.hand![b] ?? 0))[0];
    if (surplus && lack && random.Number() < 0.8) { ok(call('bankTrade', pid, surplus, lack)); continue; }
    // player trade: offer 1 of most for 1 of least, first able partner accepts or counters
    if (!G.trade && random.Number() < 0.3) {
      const res = pk.resources.map((r) => r.id);
      const most = [...res].sort((a, b) => (me.hand![b] ?? 0) - (me.hand![a] ?? 0))[0];
      const least = res.filter((r) => r !== most).sort((a, b) => (me.hand![a] ?? 0) - (me.hand![b] ?? 0))[0];
      if ((me.hand![most] ?? 0) > 0) {
        ok(call('offerTrade', pid, { [most]: 1 }, { [least]: 1 }));
        const t = G.trade!;
        for (const other of G.order.filter((p) => p !== pid)) {
          const oh = G.players[other].hand!;
          if ((oh[least] ?? 0) >= 1) ok(call('respondTrade', other, t.id, { type: 'accept' }));
          else ok(call('respondTrade', other, t.id, { type: 'decline' }));
        }
        const partner = Object.entries(G.trade!.responses).find(([, r]) => r.type === 'accept')?.[0];
        if (partner) ok(call('confirmTrade', pid, t.id, partner));
        else ok(call('cancelTrade', pid));
        continue;
      }
    }
    ok(call('endTurn', pid));
  }
  checkInvariants(G);
  return G;
}
