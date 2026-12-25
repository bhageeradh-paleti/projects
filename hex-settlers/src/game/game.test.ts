import { describe, expect, it, vi } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { createState, HexSettlers, moves, playerView, validateSetupData, type Random } from './game';
import { buildGraph, edgeKey, graphOf } from './hex';
import { BUILTIN_MAPS, mapFor, maxPlayers, resolveMap, validateMap, autoHarbors } from './maps';
import { PACKS } from './packs';
import {
  cantBuild, count, harborRatios, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, legalVillages,
  houseLines, longestRoadOf, pack, publicVP, robberHexes, robberVictims, scaled, setupPlayer, standardRules, totalVP,
} from './rules';
import type { GameState, HouseRules, MapDef, PID } from './types';

function seeded(seed: number): Random {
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

const classic = BUILTIN_MAPS[0];

function newGame(n = 3, seed = 1, map: MapDef = classic, packId = 'base', rules: Partial<HouseRules> = {}) {
  const random = seeded(seed);
  const G = createState({ packId, map, rules }, random);
  const playOrder = Array.from({ length: n }, (_, i) => String(i));
  const call = (name: keyof typeof moves, pid: PID, ...args: unknown[]) =>
    (moves[name] as (...a: unknown[]) => unknown)({ G, ctx: { playOrder }, playerID: pid, random }, ...args);
  expect(call('start', '0', playOrder)).not.toBe(INVALID_MOVE);
  return { G, call, random };
}

function checkInvariants(G: GameState) {
  const p = pack(G);
  for (const r of p.resources) {
    const inHands = G.order.reduce((s, pid) => s + (G.players[pid].hand![r.id] ?? 0), 0);
    expect(G.bank[r.id] + inHands).toBe(scaled(p.rules.bankPerResource, Object.keys(G.players).length)); // also after someone is kicked
    expect(G.bank[r.id]).toBeGreaterThanOrEqual(0);
    for (const pid of G.order) expect(G.players[pid].hand![r.id] ?? 0).toBeGreaterThanOrEqual(0);
  }
  const cards = G.devDeck.length + Object.values(G.players).reduce((s, x) => s + x.dev!.length, 0);
  expect(G.devDeckCount).toBe(G.devDeck.length);
  expect(cards).toBeLessThanOrEqual(p.devCards.reduce((s, c) => s + scaled(c.count, Object.keys(G.players).length), 0));
  for (const pid of G.order) {
    expect(Object.values(G.roads).filter((o) => o === pid).length).toBeLessThanOrEqual(p.pieces.road.limit);
    for (const k of ['village', 'town'] as const)
      expect(Object.values(G.buildings).filter((b) => b.owner === pid && b.kind === k).length).toBeLessThanOrEqual(p.pieces[k].limit);
  }
}

function setupAll(G: GameState, call: ReturnType<typeof newGame>['call'], random: Random) {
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
function playToEnd(seed: number, n: number, map: MapDef, packId: string, rules: Partial<HouseRules> = {}, hostActs = false) {
  const { G, call, random } = newGame(n, seed, map, packId, rules);
  const ok = (r: unknown) => expect(r).not.toBe(INVALID_MOVE);
  const pk = PACKS[packId];
  const pickR = <T,>(a: T[]) => a[Math.floor(random.Number() * a.length)];
  setupAll(G, call, random);
  let moveCount = 0;
  while (!G.winner && moveCount++ < 30000) {
    checkInvariants(G);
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
        : def.prompt?.type === 'player' ? pickR(G.order.filter((p) => p !== pid)) : undefined;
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

describe('geometry', () => {
  it('classic board has 54 corners and 72 edges', () => {
    const g = buildGraph(classic.hexes);
    expect(Object.keys(g.vertices)).toHaveLength(54);
    expect(Object.keys(g.edges)).toHaveLength(72);
    expect(Object.values(g.vertices).every((v) => v.adj.length >= 2 && v.adj.length <= 3)).toBe(true);
  });
  it('harbors mark both corners of their edge', () => {
    const g = buildGraph(classic.hexes, classic.harbors);
    expect(Object.values(g.vertices).filter((v) => v.harbor).length).toBe(18);
  });
});

describe('maps', () => {
  it('built-in maps are valid; Classic keeps 6s and 8s apart', () => {
    for (const m of BUILTIN_MAPS) for (const p of Object.values(PACKS)) expect(validateMap(m, p).errors).toEqual([]);
    expect(validateMap(classic, PACKS.base).warnings).toEqual([]);
    const noGrain = { ...classic, hexes: classic.hexes.map((h) => (h.terrain === 'farmland' ? { ...h, terrain: 'meadow' } : h)) };
    expect(validateMap(noGrain, PACKS.base).warnings.join()).toMatch(/No hex produces Grain/);
    expect(BUILTIN_MAPS[2].hexes.length).toBe(31);
    expect(BUILTIN_MAPS[2].harbors.length).toBe(11);
  });
  it('rejects broken maps', () => {
    const p = PACKS.base;
    expect(validateMap(null, p).errors).not.toEqual([]);
    expect(validateMap({ name: 'x', hexes: [], harbors: [] }, p).errors).toContain('The map has no land');
    const split = { name: 'x', harbors: [], hexes: [{ q: 0, r: 0, terrain: 'meadow', number: 5 }, { q: 3, r: 0, terrain: 'meadow', number: 6 }] };
    expect(validateMap(split, p).errors).toContain('All land must be connected');
    const bad = { name: 'x', harbors: [{ q: 0, r: 0, side: 1, kind: '3:1' }], hexes: [{ q: 0, r: 0, terrain: 'dunes', number: 5 }, { q: 1, r: 0, terrain: 'lava', number: 7 }] };
    const errs = validateMap(bad, p).errors.join('\n');
    expect(errs).toMatch(/produces nothing/);
    expect(errs).toMatch(/Unknown terrain/);
    expect(errs).toMatch(/Bad number/);
    expect(errs).toMatch(/not on the coast/);
  });
  it('resolves random cells from the pool', () => {
    const { board, robber } = resolveMap(BUILTIN_MAPS[1], PACKS.base, seeded(3));
    const counts: Record<string, number> = {};
    for (const h of board.hexes) counts[h.terrain] = (counts[h.terrain] ?? 0) + 1;
    expect(counts).toEqual(PACKS.base.defaultPool.terrains);
    expect(board.hexes.filter((h) => h.number !== null).map((h) => h.number).sort((a, b) => a! - b!)).toEqual(PACKS.base.defaultPool.numbers);
    expect(board.hexes.find((h) => h.id === robber)!.terrain).toBe('dunes');
    expect(board.harbors.every((h) => h.kind !== 'random')).toBe(true);
  });
  it('never deals 6s and 8s next to each other on the built-in maps', () => {
    for (const m of BUILTIN_MAPS.slice(1)) for (let seed = 1; seed <= 60; seed++) {
      const { board } = resolveMap(m, PACKS.base, seeded(seed));
      expect(validateMap({ name: m.name, hexes: board.hexes, harbors: [] }, PACKS.base).warnings.filter((w) => w.startsWith('6/8'))).toEqual([]);
    }
  });
  it('autoHarbors spreads harbors without shared corners', () => {
    const hs = autoHarbors(classic.hexes, 9);
    expect(hs).toHaveLength(9);
    expect(validateMap({ ...classic, harbors: hs }, PACKS.base).errors).toEqual([]);
  });
  it('validates setup data at the trust boundary', () => {
    expect(validateSetupData(undefined, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'nope', map: classic }, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic, vpTarget: 99 }, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic }, 9)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic }, 1)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic }, 8)).toMatch(/up to 7 players/);
    const rules = standardRules(PACKS.base);
    expect(validateSetupData({ packId: 'base', map: classic, rules }, 4)).toBeUndefined();
    for (const bad of [{ discardLimit: 2 }, { discardLimit: 7.5 }, { turnSeconds: 1 }, { turnSeconds: '60' }, { quietRounds: 99 }, { quietRounds: null }, { sparingBandit: 'yes' }, { buildBetween: 1 }])
      expect(validateSetupData({ packId: 'base', map: classic, rules: { ...rules, ...bad } as never }, 4), JSON.stringify(bad)).toBeTruthy();
    for (const bad of [null, 'x', 5]) expect(validateSetupData({ packId: 'base', map: classic, rules: bad as never }, 4)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic }, 4)).toBeUndefined();
  });
});

describe('rules', () => {
  it('setup goes in snake order and second village pays out', () => {
    const { G, call, random } = newGame(3, 7);
    const seen: PID[] = [];
    while (G.step === 'place-village' || G.step === 'place-road') {
      if (G.step === 'place-village') seen.push(setupPlayer(G));
      const before = count(G.players[G.turn].hand);
      const pid = G.turn;
      const second = G.setupIndex >= 3 && G.step === 'place-village';
      if (G.step === 'place-village') call('placeSetupVillage', pid, legalSetupVillages(G)[0]);
      else call('placeSetupRoad', pid, legalSetupRoads(G)[0]);
      if (second) expect(count(G.players[pid].hand)).toBeGreaterThan(before);
    }
    const o = G.order;
    expect(seen).toEqual([o[0], o[1], o[2], o[2], o[1], o[0]]);
    expect(G.step).toBe('roll');
    expect(G.turn).toBe(o[0]);
  });

  it('rejects out-of-turn and illegal moves', () => {
    const { G, call } = newGame(3, 2);
    const other = G.order[1];
    expect(call('placeSetupVillage', other, legalSetupVillages(G)[0])).toBe(INVALID_MOVE);
    const v = legalSetupVillages(G)[0];
    call('placeSetupVillage', G.turn, v);
    const adj = graphOf(G.board).vertices[v].adj[0];
    expect(legalSetupVillages(G)).not.toContain(adj); // distance rule
    expect(call('placeSetupRoad', G.turn, 'nope')).toBe(INVALID_MOVE);
    expect(call('roll', G.turn)).toBe(INVALID_MOVE);
    expect(call('start', '0', ['0', '1'])).toBe(INVALID_MOVE);
  });

  it('pays production and applies the bank shortage rule', () => {
    const { G, call, random } = newGame(3, 4);
    setupAll(G, call, random);
    const hex = G.board.hexes.find((h) => h.number === 8 && h.id !== G.robber)!;
    const corners = graphOf(G.board).hexCorners[hex.id];
    const res = pack(G).terrains.find((t) => t.id === hex.terrain)!.produces!;
    // two players' towns on the same 8 hex, bank only holds 3 of that resource
    G.buildings = { [corners[0]]: { owner: G.order[0], kind: 'town' }, [corners[3]]: { owner: G.order[1], kind: 'town' } };
    const total = (r: string) => G.order.reduce((s, p) => s + G.players[p].hand![r], 0);
    const moveToBank = G.bank[res] - 3;
    G.bank[res] = 3;
    G.players[G.order[2]].hand![res] += moveToBank; // keep the card total constant
    const before = total(res);
    random.D6 = (() => { let i = 0; return () => [3, 5][i++ % 2]; })();
    call('roll', G.turn);
    expect(total(res)).toBe(before); // 4 owed, 3 in bank: nobody gets any
    G.players[G.order[2]].hand![res] -= moveToBank;
    G.bank[res] += moveToBank;
    G.step = 'roll';
    call('roll', G.turn);
    expect(total(res)).toBe(before - moveToBank + 4);
  });

  it('a 7 makes big hands discard half, then the roller moves the bandit and steals', () => {
    const { G, call, random } = newGame(3, 5);
    setupAll(G, call, random);
    const [a, b] = G.order;
    const give = (p: PID, n: number) => { const h = G.players[p].hand!; const r = 'timber'; const k = Math.min(n, G.bank[r]); h[r] += k; G.bank[r] -= k; };
    for (const r of Object.keys(G.players[b].hand!)) { G.bank[r] += G.players[b].hand![r]; G.players[b].hand![r] = 0; }
    give(b, 9);
    random.D6 = (() => { let i = 0; return () => [3, 4][i++ % 2]; })();
    call('roll', a);
    expect(G.step).toBe('discard');
    expect(G.pendingDiscard[b]).toBe(4);
    expect(call('discard', b, { timber: 3 })).toBe(INVALID_MOVE);
    expect(call('discard', b, { timber: 4 })).not.toBe(INVALID_MOVE);
    for (const [p, k] of Object.entries(G.pendingDiscard)) {
      const h = G.players[p].hand!; const d: Record<string, number> = {}; let left = k;
      for (const [r, c] of Object.entries(h)) { const t = Math.min(c, left); if (t) d[r] = t; left -= t; }
      call('discard', p, d);
    }
    expect(G.step).toBe('robber');
    const hex = Object.values(G.board.hexes).find((h) => robberVictims(G, h.id, a).includes(b));
    if (hex) {
      const bBefore = count(G.players[b].hand);
      expect(call('moveRobber', a, hex.id)).toBe(INVALID_MOVE); // must pick the victim
      expect(call('moveRobber', a, hex.id, b)).not.toBe(INVALID_MOVE);
      expect(count(G.players[b].hand)).toBe(bBefore - 1);
      expect(G.step).toBe('main');
    }
  });

  it('longest road needs 5, ties keep the holder, and a village can cut it', () => {
    const { G, call, random } = newGame(2, 6);
    setupAll(G, call, random);
    const [a, b] = G.order;
    G.roads = {};
    G.buildings = {};
    const g = graphOf(G.board);
    // 5 edges around the centre hex, then one edge leading away from it
    const verts = [...g.hexCorners['0,0']];
    const path = verts.slice(0, 5).map((v, i) => edgeKey(v, verts[i + 1]));
    const out = g.vertices[verts[5]].edges.find((e) => e !== edgeKey(verts[4], verts[5]) && e !== edgeKey(verts[5], verts[0]))!;
    path.push(out);
    path.slice(0, 4).forEach((e) => (G.roads[e] = a));
    G.buildings[verts[0]] = { owner: a, kind: 'village' };
    G.step = 'main'; G.turn = a; G.freeRoads = 1;
    expect(longestRoadOf(G, a)).toBe(4);
    expect(call('buildRoad', a, path[4])).not.toBe(INVALID_MOVE);
    expect(G.longestRoad.holder).toBe(a);
    expect(totalVP(G, a)).toBe(1 + 2);
    // b drops a village in the middle of a's road (directly, as if placed in setup)
    G.buildings[verts[2]] = { owner: b, kind: 'village' };
    G.freeRoads = 1;
    call('buildRoad', a, path[5]);
    expect(longestRoadOf(G, a)).toBe(4);
    expect(G.longestRoad.holder).toBe(null);
  });

  it('dev cards cannot be played the turn they are bought; VP cards stay hidden', () => {
    const { G, call, random } = newGame(2, 8);
    setupAll(G, call, random);
    const a = G.turn;
    G.step = 'main';
    G.devDeck.push('pathfinders');
    G.devDeckCount = G.devDeck.length;
    Object.assign(G.players[a].hand!, { wool: 1, grain: 1, ore: 1 });
    G.bank.wool--; G.bank.grain--; G.bank.ore--;
    expect(call('buyDev', a)).not.toBe(INVALID_MOVE);
    expect(call('playDev', a, 'pathfinders')).toBe(INVALID_MOVE);
    G.players[a].dev![0].boughtTurn = -1;
    expect(call('playDev', a, 'pathfinders')).not.toBe(INVALID_MOVE);
    expect(G.freeRoads).toBe(2);
    G.players[a].hiddenVP = 1;
    const other = G.order.find((p) => p !== a)!;
    const v = playerView(G, other);
    expect(v.players[a].hand).toBeNull();
    expect(v.players[a].dev).toBeNull();
    expect(v.players[a].hiddenVP).toBe(0);
    expect(v.players[a].handCount).toBe(count(G.players[a].hand));
    expect(v.devDeck).toEqual([]);
    expect(playerView(G, a).players[a].hand).toEqual(G.players[a].hand);
  });

  it('trades: offer, counter, confirm re-checks hands', () => {
    const { G, call, random } = newGame(3, 9);
    setupAll(G, call, random);
    const [a, b, c] = G.order;
    G.turn = a; G.step = 'main';
    for (const p of G.order) for (const r of Object.keys(G.players[p].hand!)) { G.bank[r] += G.players[p].hand![r]; G.players[p].hand![r] = 0; }
    const set = (p: PID, r: string, n: number) => { G.players[p].hand![r] = n; G.bank[r] -= n; };
    set(a, 'timber', 2); set(b, 'ore', 1); set(c, 'ore', 2);
    expect(call('offerTrade', a, { timber: 3 }, { ore: 1 })).toBe(INVALID_MOVE); // can't offer what you lack
    call('offerTrade', a, { timber: 1 }, { ore: 1 });
    const id = G.trade!.id;
    expect(call('respondTrade', a, id, { type: 'accept' })).toBe(INVALID_MOVE);
    call('respondTrade', b, id, { type: 'accept' });
    call('respondTrade', c, id, { type: 'counter', give: { timber: 2 }, want: { ore: 2 } });
    expect(call('confirmTrade', a, id, c)).not.toBe(INVALID_MOVE);
    expect(G.players[a].hand!.ore).toBe(2);
    expect(G.players[c].hand!.timber).toBe(2);
    expect(G.trade).toBeNull();
  });

  it('harbors improve bank ratios', () => {
    const { G } = newGame(2, 10);
    const g = graphOf(G.board);
    const woolCorner = Object.values(g.vertices).find((v) => v.harbor === 'wool')!;
    const genCorner = Object.values(g.vertices).find((v) => v.harbor === '3:1')!;
    const a = G.order[0];
    expect(harborRatios(G, a).wool).toBe(4);
    G.buildings[genCorner.id] = { owner: a, kind: 'village' };
    expect(harborRatios(G, a).ore).toBe(3);
    G.buildings[woolCorner.id] = { owner: a, kind: 'village' };
    expect(harborRatios(G, a).wool).toBe(2);
  });

  it('the host can skip an absent player through setup', () => {
    const { G, call } = newGame(3, 11);
    let guard = 0;
    while (G.step !== 'roll' && guard++ < 50) {
      if (G.turn === '0') call('placeSetupVillage', '0', legalSetupVillages(G)[0]), call('placeSetupRoad', '0', legalSetupRoads(G)[0]);
      else expect(call('skip', '0', G.turn)).not.toBe(INVALID_MOVE);
    }
    expect(G.step).toBe('roll');
    expect(Object.keys(G.buildings)).toHaveLength(6);
  });
});

describe('5 to 8 players', () => {
  it('has a built-in map for every table size, and says how many a map holds', () => {
    for (let n = 2; n <= 8; n++) {
      const m = BUILTIN_MAPS[mapFor(n)];
      expect(validateSetupData({ packId: 'base', map: m }, n)).toBeUndefined();
      expect(m.hexes.length / n).toBeGreaterThan(4.5);
    }
    expect(maxPlayers(classic)).toBe(7);
    expect(maxPlayers(BUILTIN_MAPS[3])).toBe(8);
    expect(maxPlayers({ ...classic, hexes: [] })).toBe(0);
  });

  it('never runs out of setup spots on a map that says it has room, however badly people place', () => {
    for (let n = 2; n <= 8; n++) {
      // the smallest blob of hexes that is allowed for n players
      const blob = BUILTIN_MAPS[3].hexes.map((h) => [h, Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r))] as const).sort((a, b) => a[1] - b[1]).map(([h]) => h);
      const hexes = blob.slice(0, blob.findIndex((_, i) => maxPlayers({ ...classic, hexes: blob.slice(0, i) }) >= n));
      for (let seed = 1; seed <= 6; seed++) {
        const { G, call, random } = newGame(n, seed, { name: 'blob', hexes, harbors: [] });
        while (G.step === 'place-village' || G.step === 'place-road') {
          if (G.step === 'place-village') {
            // greedy: always the spot that blocks the most others
            const spots = legalSetupVillages(G);
            const blocks = (v: string) => graphOf(G.board).vertices[v].adj.filter((a) => spots.includes(a)).length + random.Number() / 2;
            const best = spots.map((v) => [v, blocks(v)] as const).sort((x, y) => y[1] - x[1])[0];
            expect(call('placeSetupVillage', G.turn, best[0])).not.toBe(INVALID_MOVE);
          } else expect(call('placeSetupRoad', G.turn, legalSetupRoads(G)[0])).not.toBe(INVALID_MOVE);
        }
        expect(Object.keys(G.buildings)).toHaveLength(2 * n);
      }
    }
  });

  it('grows the bank and the deck with the table', () => {
    const size = (n: number) => { const { G } = newGame(n, 1, BUILTIN_MAPS[3]); return [G.bank.ore, G.devDeck.length, G.devDeckCount]; };
    expect(size(4)).toEqual([19, 25, 25]);
    expect(size(5)).toEqual([24, 33, 33]);
    expect(size(6)).toEqual([24, 33, 33]);
    expect(size(8)).toEqual([29, 38, 38]);
  });

  it('sizes them by who actually sits down', () => {
    const random = seeded(1);
    const G = createState({ packId: 'base', map: BUILTIN_MAPS[3] }, random);
    moves.start({ G, ctx: { playOrder: ['0', '1', '2', '3', '4', '5', '6', '7'] } as never, playerID: '0', random }, ['0', '3', '6']);
    expect(G.bank.ore).toBe(19);
  });

  it('deals random cells evenly: whole sets first, then a part of one', () => {
    const { board } = resolveMap(BUILTIN_MAPS[3], PACKS.base, seeded(4));
    for (const [t, k] of Object.entries(PACKS.base.defaultPool.terrains)) {
      const got = board.hexes.filter((h) => h.terrain === t).length;
      expect(got).toBeGreaterThanOrEqual(2 * k);
      expect(got).toBeLessThanOrEqual(3 * k);
    }
  });
});

describe('house rules', () => {
  const dice = (random: Random, ...rolls: number[]) => { let i = 0; random.D6 = () => rolls[Math.min(i++, rolls.length - 1)]; };
  const ready = (n: number, seed: number, rules: Partial<HouseRules>, map = classic) => {
    const g = newGame(n, seed, map, 'base', rules);
    setupAll(g.G, g.call, g.random);
    return g;
  };
  const rich = (G: GameState, p: PID) => { for (const r of Object.keys(G.bank)) { G.bank[r] -= 4; G.players[p].hand![r] += 4; } };

  it('are the standard ones unless chosen, and list only what differs', () => {
    expect(newGame(3).G.house).toEqual({ discardLimit: 7, turnSeconds: 60, quietRounds: 0, sparingBandit: false, buildBetween: false });
    expect(houseLines(newGame(3).G)).toEqual(['Turns last 60 seconds at most']); // always said, as it can catch people out
    expect(houseLines(newGame(3, 1, classic, 'base', { turnSeconds: 0 }).G)).toEqual([]);
    expect(houseLines(newGame(3, 1, classic, 'base', { discardLimit: 99, turnSeconds: 90, quietRounds: 2, sparingBandit: true, buildBetween: true }).G)).toHaveLength(5);
  });

  it('discard limit: a 7 leaves hands up to the limit alone', () => {
    const { G, call, random } = ready(2, 5, { discardLimit: 99 });
    rich(G, G.order[1]);
    dice(random, 3, 4);
    call('roll', G.turn);
    expect(G.step).toBe('robber');
  });

  it('quiet start: 7s are rolled again in the first rounds only', () => {
    const { G, call, random } = ready(2, 5, { quietRounds: 1 });
    for (const p of [0, 1]) {
      dice(random, 3, 4, 1, 6, 2, 2);
      expect(G.turn).toBe(G.order[p]);
      call('roll', G.turn);
      expect(G.dice).toEqual([2, 2]);
      call('endTurn', G.turn);
    }
    dice(random, 3, 4);
    call('roll', G.turn);
    expect(G.dice).toEqual([3, 4]);
  });

  it('sparing Bandit: keeps away from players with 2 points or fewer, as far as the map allows', () => {
    const { G, call } = ready(3, 5, { sparingBandit: true });
    const [a, b, c] = G.order;
    G.step = 'robber';
    G.turn = a;
    const touches = (hex: string, p: PID) => graphOf(G.board).hexCorners[hex].some((v) => G.buildings[v]?.owner === p);
    expect(robberHexes(G).length).toBeGreaterThan(0);
    for (const h of robberHexes(G)) expect(touches(h, b) || touches(h, c)).toBe(false);
    const nearB = G.board.hexes.find((h) => h.id !== G.robber && touches(h.id, b))!.id;
    expect(call('moveRobber', a, nearB)).toBe(INVALID_MOVE);
    // b grows past 2 points: fair game, unless c is there too
    const [v] = Object.entries(G.buildings).find(([, x]) => x.owner === b)!;
    G.buildings[v] = { owner: b, kind: 'town' };
    expect(publicVP(G, b)).toBe(3);
    expect(robberHexes(G).some((h) => touches(h, b))).toBe(true);
    // nowhere to go: any hex will do, but there's nobody to steal from
    const g = graphOf(G.board);
    G.buildings = Object.fromEntries(Object.keys(g.vertices).map((x) => [x, { owner: c, kind: 'village' as const }]));
    const vp = pack(G).pieces.village.vp;
    pack(G).pieces.village.vp = 0;
    try {
      expect(robberHexes(G)).toHaveLength(G.board.hexes.length - 1);
      expect(robberVictims(G, robberHexes(G)[0], a)).toEqual([]);
    } finally { pack(G).pieces.village.vp = vp; }
  });

  it('building between turns: only those who asked and can build get a go, in turn order', () => {
    const { G, call, random } = ready(4, 5, { buildBetween: true });
    const [a, b, c, d] = G.order;
    expect(call('askToBuild', a, true)).toBe(INVALID_MOVE); // it's their turn
    dice(random, 1, 1);
    call('roll', a);
    for (const p of [b, c, d]) for (const r of Object.keys(G.bank)) { G.bank[r] += G.players[p].hand![r]; G.players[p].hand![r] = 0; }
    rich(G, d); rich(G, b);
    for (const p of [d, c, b]) expect(call('askToBuild', p, true)).not.toBe(INVALID_MOVE);
    const no = G.turnNo;
    call('endTurn', a);
    expect([G.step, G.turn, G.turnNo]).toEqual(['build', b, no]);
    // building and buying only
    expect(call('roll', b)).toBe(INVALID_MOVE);
    expect(call('bankTrade', b, 'ore', 'wool')).toBe(INVALID_MOVE);
    expect(call('offerTrade', b, { ore: 1 }, { wool: 1 })).toBe(INVALID_MOVE);
    G.players[b].dev!.push({ id: 'pathfinders', boughtTurn: -1 });
    expect(call('playDev', b, 'pathfinders')).toBe(INVALID_MOVE);
    expect(call('buyDev', b)).not.toBe(INVALID_MOVE);
    expect(call('askToBuild', a, true)).toBe(INVALID_MOVE); // not during the building itself
    call('endTurn', b);
    expect([G.step, G.turn]).toEqual(['build', d]); // c has nothing to build with
    call('endTurn', d);
    expect([G.step, G.turn, G.turnNo]).toEqual(['roll', b, no + 1]);
    expect(G.builders).toEqual([]);
    // a card bought there can be played on their own next turn
    const card = G.players[b].dev!.at(-1)!;
    expect(card.boughtTurn).toBeLessThan(G.turnNo);
  });

  it('building between turns: ends by itself when nothing more can be built, and can be taken back', () => {
    const { G, call, random } = ready(3, 5, { buildBetween: true });
    const [a, b, c] = G.order;
    dice(random, 1, 1);
    call('roll', a);
    for (const p of [b, c]) for (const r of Object.keys(G.bank)) { G.bank[r] += G.players[p].hand![r]; G.players[p].hand![r] = 0; }
    for (const r of ['wool', 'grain', 'ore']) { G.bank[r]--; G.players[b].hand![r]++; }
    call('askToBuild', b, true);
    call('askToBuild', c, true);
    call('askToBuild', c, false);
    expect(G.builders).toEqual([b]);
    call('endTurn', a);
    expect(G.step).toBe('build');
    call('buyDev', b);
    expect([G.step, G.turn]).toEqual(['roll', b]);
  });

  it('building between turns is off unless chosen', () => {
    const { G, call } = ready(3, 5, {});
    expect(call('askToBuild', G.order[1], true)).toBe(INVALID_MOVE);
  });

  it('reaching the target while building between turns wins right away', () => {
    const { G, call, random } = ready(3, 5, { buildBetween: true });
    const [a, , c] = G.order;
    dice(random, 1, 1);
    call('roll', a);
    rich(G, c);
    G.vpTarget = 3;
    call('askToBuild', c, true);
    call('endTurn', a);
    expect([G.step, G.turn]).toEqual(['build', c]);
    expect(call('buildTown', c, legalTowns(G, c)[0])).not.toBe(INVALID_MOVE);
    expect([G.winner, G.step, G.deadline]).toEqual([c, 'over', null]);
  });

  it('wins right away on someone else\'s turn, when their village passes on the Great Road', () => {
    const { G, call } = ready(3, 5, {});
    const [a, b, c] = G.order;
    const g = graphOf(G.board);
    const around = (hex: string) => g.hexCorners[hex].slice(0, 5).map((v, i) => edgeKey(v, g.hexCorners[hex][i + 1]));
    const cut = g.hexCorners['0,0'][2];
    const spur = g.vertices[cut].edges.find((e) => !around('0,0').includes(e))!;
    G.buildings = {};
    G.roads = { ...Object.fromEntries(around('0,0').map((e) => [e, a])), ...Object.fromEntries(around('2,0').map((e) => [e, b])), [spur]: c };
    G.longestRoad = { holder: a, length: 5 };
    Object.assign(G, { step: 'main', turn: c, vpTarget: 2 });
    rich(G, c);
    expect(call('buildVillage', c, cut)).not.toBe(INVALID_MOVE);
    expect(G.longestRoad.holder).toBe(b);
    expect([G.winner, G.step]).toEqual([b, 'over']);
    expect(G.log.at(-1)).toMatchObject({ pid: b, ev: { k: 'win' } });
    expect(G.turn).toBe(b); // the screens show the winner, not whoever was building
  });

  it('turn limit: only the clock can end someone else\'s turn', () => {
    const now = vi.spyOn(Date, 'now');
    try {
      let t = 1_000_000;
      now.mockImplementation(() => t);
      const { G, call, random } = newGame(3, 5, classic, 'base', { turnSeconds: 60 });
      expect(call('timeUp', '1')).toBe(INVALID_MOVE); // no clock during setup
      setupAll(G, call, random);
      const [a, b, c] = G.order;
      expect(G.deadline).toBe(t + 60_000);
      expect(playerView(G, b).now).toBe(t); // lets each device correct for its own clock
      t += 59_000;
      expect(call('timeUp', b)).toBe(INVALID_MOVE);
      dice(random, 1, 1);
      call('roll', a);
      expect(G.deadline).toBe(1_060_000); // one clock for the whole turn
      t += 1_000;
      expect(call('timeUp', '7')).toBe(INVALID_MOVE); // not at the table
      expect(call('timeUp', b)).not.toBe(INVALID_MOVE);
      expect(G.log.at(-1)).toMatchObject({ pid: a, text: 'ran out of time' });
      expect([G.turn, G.step, G.deadline]).toEqual([b, 'roll', t + 60_000]);
      // a 7: whoever must discard gets a fresh clock, then the roller does
      for (const p of [a, c]) rich(G, p);
      dice(random, 3, 4);
      call('roll', b);
      expect(G.step).toBe('discard');
      t += 60_000;
      const before = count(G.players[a].hand);
      expect(call('timeUp', c)).not.toBe(INVALID_MOVE);
      expect(count(G.players[a].hand)).toBe(Math.ceil(before / 2));
      expect([G.turn, G.step, G.deadline]).toEqual([b, 'robber', t + 60_000]);
      // still away: the bandit moves by itself and the turn ends
      t += 60_000;
      const bandit = G.robber;
      call('timeUp', a);
      expect(G.robber).not.toBe(bandit);
      expect([G.turn, G.step]).toEqual([c, 'roll']);
    } finally { now.mockRestore(); }
  });
});

describe('skip and kick', () => {
  const dice = (random: Random, ...rolls: number[]) => { let i = 0; random.D6 = () => rolls[Math.min(i++, rolls.length - 1)]; };
  const ready = (n: number, rules: Partial<HouseRules> = {}, seed = 5) => {
    const g = newGame(n, seed, classic, 'base', rules);
    setupAll(g.G, g.call, g.random);
    return g;
  };
  const cards = (G: GameState, p: PID, n: number) => { for (const r of Object.keys(G.bank)) { G.bank[r] += (G.players[p].hand![r] ?? 0) - n; G.players[p].hand![r] = n; } };
  /** Turn order with the host (seat 0) first. */
  const hostFirst = (G: GameState) => { const i = G.order.indexOf('0'); G.order = [...G.order.slice(i), ...G.order.slice(0, i)]; G.turn = G.order[0]; return G.order; };

  it('skip rolls, pays everyone and ends the turn', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.turn = a;
    dice(random, 2, 3);
    expect(call('skip', b, a)).toBe(INVALID_MOVE); // only the host
    expect(call('skip', h, b)).toBe(INVALID_MOVE); // nothing to skip
    expect(call('skip', h, '7')).toBe(INVALID_MOVE);
    expect(call('skip', h, a)).not.toBe(INVALID_MOVE);
    expect(G.dice).toEqual([2, 3]);
    expect([G.turn, G.step]).toEqual([b, 'roll']);
    expect(G.log.some((e) => e.pid === a && /skipped/.test(e.text))).toBe(true);
  });

  it('skip after the roll just ends the turn', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.turn = a;
    dice(random, 2, 3);
    call('roll', a);
    const before = structuredClone(G.players);
    call('skip', h, a);
    expect([G.turn, G.step]).toEqual([b, 'roll']);
    expect(G.players).toEqual(before);
  });

  it('skip on a 7: the others choose their discards, then the turn finishes by itself', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.turn = a;
    cards(G, a, 2); cards(G, b, 2); cards(G, h, 0); // 10 each for a and b
    dice(random, 3, 4);
    const bandit = G.robber;
    call('skip', h, a);
    expect([G.step, G.turn]).toEqual(['discard', a]);
    expect(count(G.players[a].hand)).toBe(5); // the skipped player's go at once
    expect(G.pendingDiscard).toEqual({ [b]: 5 });
    expect(call('discard', b, { timber: 2, clay: 2, wool: 1 })).not.toBe(INVALID_MOVE);
    expect(G.robber).not.toBe(bandit);
    expect([G.turn, G.step]).toEqual([b, 'roll']);
  });

  it('skip while the others are still discarding finishes the turn afterwards', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.turn = a;
    cards(G, a, 0); cards(G, b, 2); cards(G, h, 0);
    dice(random, 3, 4);
    call('roll', a);
    expect(G.step).toBe('discard');
    expect(call('skip', h, a)).not.toBe(INVALID_MOVE);
    expect(call('skip', h, a)).toBe(INVALID_MOVE); // already on its way
    call('discard', b, { timber: 2, clay: 2, wool: 1 });
    expect([G.turn, G.step, G.skipping]).toEqual([b, 'roll', null]);
  });

  it('skip also settles a discard owed on someone else\'s turn', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    cards(G, a, 2); cards(G, b, 0); cards(G, h, 0);
    dice(random, 3, 4);
    call('roll', h);
    expect(G.pendingDiscard).toEqual({ [a]: 5 });
    call('skip', h, a);
    expect([G.step, G.turn]).toEqual(['robber', h]); // the host still moves the Bandit
    expect(count(G.players[a].hand)).toBe(5);
  });

  it('kick: cards go back, pieces stay but pay nobody, and the next player is up', () => {
    const { G, call, random } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.turn = a;
    cards(G, a, 2);
    const card = G.devDeck.pop()!;
    G.devDeckCount--;
    G.players[a].dev!.push({ id: card, boughtTurn: -1 });
    G.players[a].hiddenVP = 1;
    const deck = G.devDeck.length;
    const pieces = structuredClone([G.roads, G.buildings]);
    expect(call('kick', a, b)).toBe(INVALID_MOVE);
    expect(call('kick', h, h)).toBe(INVALID_MOVE);
    expect(call('kick', h, a)).not.toBe(INVALID_MOVE);
    expect([G.order, G.turn, G.step, G.out]).toEqual([[h, b], b, 'roll', [a]]);
    expect([G.roads, G.buildings]).toEqual(pieces);
    expect([count(G.players[a].hand), G.players[a].dev, G.players[a].hiddenVP]).toEqual([0, [], 0]);
    expect([G.devDeck.length, G.devDeckCount]).toEqual([deck + 1, deck + 1]);
    checkInvariants(G);
    // their villages collect nothing, and they can't act or come back
    const n = G.board.hexes.find((x) => x.number && x.id !== G.robber && graphOf(G.board).hexCorners[x.id].some((v) => G.buildings[v]?.owner === a))!.number!;
    dice(random, Math.min(6, n - 1), n - Math.min(6, n - 1));
    call('roll', b);
    expect(count(G.players[a].hand)).toBe(0);
    for (const m of ['roll', 'endTurn', 'takeHost'] as const) expect(call(m, a)).toBe(INVALID_MOVE);
    expect(call('kick', h, a)).toBe(INVALID_MOVE);
  });

  it('kick hands on both awards, which can win the game', () => {
    const { G, call } = ready(3);
    const [h, a, b] = hostFirst(G);
    G.players[a].knights = 4; G.players[b].knights = 3;
    G.largestArmy = { holder: a, size: 4 };
    G.vpTarget = 4;
    call('kick', h, a);
    expect(G.largestArmy).toEqual({ holder: b, size: 3 });
    expect([G.winner, G.step]).toEqual([b, 'over']);
  });

  it('kick with a tie for the army: nobody holds it until someone plays another', () => {
    const { G, call } = ready(4);
    const [h, a, b, c] = hostFirst(G);
    G.players[a].knights = 5; G.players[b].knights = 3; G.players[c].knights = 3;
    G.largestArmy = { holder: a, size: 5 };
    call('kick', h, a);
    expect(G.largestArmy.holder).toBeNull();
    Object.assign(G, { step: 'main', turn: c });
    G.players[c].dev!.push({ id: 'bandit', boughtTurn: -1 });
    G.devPlayed = false;
    call('playDev', c, 'bandit');
    expect(G.largestArmy).toEqual({ holder: c, size: 4 });
  });

  it('kick while discards are owed', () => {
    for (const roller of [0, 1]) {
      const { G, call, random } = ready(3);
      const [h, a, b] = hostFirst(G);
      G.turn = [h, a][roller];
      cards(G, a, 2); cards(G, b, 0); cards(G, h, 0);
      dice(random, 3, 4);
      call('roll', G.turn);
      expect(G.step).toBe('discard');
      call('kick', h, a);
      expect(G.pendingDiscard).toEqual({});
      expect([G.turn, G.step]).toEqual(roller ? [b, 'roll'] : [h, 'robber']);
    }
  });

  it('kick between turns: the queue goes on from where it was', () => {
    const { G, call, random } = ready(4, { buildBetween: true });
    const [h, a, b, c] = hostFirst(G);
    G.turn = a;
    dice(random, 1, 1);
    call('roll', a);
    cards(G, b, 2); cards(G, c, 2);
    for (const p of [b, c]) call('askToBuild', p, true);
    call('endTurn', a);
    expect([G.step, G.turn]).toEqual(['build', b]);
    call('kick', h, a); // the player whose turn it follows
    expect([G.step, G.turn]).toEqual(['build', b]);
    call('kick', h, b); // the player who is building
    expect([G.step, G.turn]).toEqual(['build', c]);
    call('endTurn', c);
    expect([G.step, G.turn]).toEqual(['roll', c]); // a's turn is over, and c comes after b
  });

  it('kick during setup: everyone else still places two of each', () => {
    for (let before = 0; before < 16; before++) {
      for (const victim of [1, 2, 3]) {
        const { G, call, random } = newGame(4, 9 + victim);
        for (let i = 0; i < before; i++) {
          if (G.step === 'place-village') call('placeSetupVillage', G.turn, legalSetupVillages(G)[0]);
          else call('placeSetupRoad', G.turn, legalSetupRoads(G)[0]);
        }
        const out = String(victim);
        expect(call('kick', '0', out)).not.toBe(INVALID_MOVE);
        setupAll(G, call, random);
        expect([G.step, G.turn]).toEqual(['roll', G.order[0]]);
        for (const p of G.order) {
          expect(Object.values(G.buildings).filter((x) => x.owner === p)).toHaveLength(2);
          expect(Object.values(G.roads).filter((x) => x === p)).toHaveLength(2);
        }
      }
    }
  });

  it('the last player left wins', () => {
    const { G, call } = ready(2);
    call('kick', '0', '1');
    expect([G.winner, G.step, G.deadline]).toEqual(['0', 'over', null]);
  });

  it('in the waiting room a player can be removed and put back', () => {
    const random = seeded(1);
    const G = createState({ packId: 'base', map: classic }, random);
    const call = (name: keyof typeof moves, pid: PID, ...args: unknown[]) =>
      (moves[name] as (...a: unknown[]) => unknown)({ G, ctx: { playOrder: ['0', '1', '2'] }, playerID: pid, random }, ...args);
    expect(call('kick', '1', '2')).toBe(INVALID_MOVE);
    call('kick', '0', '1');
    expect(G.out).toEqual(['1']);
    expect(call('takeHost', '1')).toBe(INVALID_MOVE);
    expect(call('start', '0', ['0', '1', '2'])).toBe(INVALID_MOVE);
    call('kick', '0', '1');
    expect(G.out).toEqual([]);
    call('kick', '0', '2');
    expect(call('start', '0', ['0', '1'])).not.toBe(INVALID_MOVE);
  });

  it('another player can take over as host, in the waiting room or the game', () => {
    const random = seeded(1);
    const G = createState({ packId: 'base', map: classic }, random);
    const call = (name: keyof typeof moves, pid: PID, ...args: unknown[]) =>
      (moves[name] as (...a: unknown[]) => unknown)({ G, ctx: { playOrder: ['0', '1', '2'] }, playerID: pid, random }, ...args);
    expect(call('takeHost', '9')).toBe(INVALID_MOVE);
    call('takeHost', '1');
    expect(G.host).toBe('1');
    expect(call('start', '0', ['0', '1', '2'])).toBe(INVALID_MOVE);
    expect(call('start', '1', ['1', '2'])).not.toBe(INVALID_MOVE); // the old host needn't be there
    expect(call('takeHost', '0')).toBe(INVALID_MOVE); // not in this game
    call('takeHost', '2');
    expect(G.host).toBe('2');
    expect(call('kick', '2', '1')).not.toBe(INVALID_MOVE);
    expect(G.winner).toBe('2');
  });
});

describe('end-of-game stats', () => {
  it('count rolls, cards, trades and time, and stay hidden until the game is over', () => {
    const now = vi.spyOn(Date, 'now');
    try {
      let t = 5_000_000;
      now.mockImplementation(() => t);
      const { G, call, random } = newGame(2, 5, classic, 'base', { turnSeconds: 0 });
      setupAll(G, call, random);
      const [a, b] = G.order;
      const rolls = [[3, 2], [3, 4]];
      random.D6 = () => { const r = rolls[0]; const d = r.shift()!; if (!r.length) rolls.shift(); return d; };
      const held = () => Object.fromEntries(G.order.map((p) => [p, count(G.players[p].hand)]));
      const before = held();
      t += 7_000;
      call('roll', a);
      const s = G.stats!.players;
      for (const p of [a, b]) expect(s[p].got).toBe(held()[p] - before[p]);
      expect(s[a].due).toBeGreaterThan(0);
      Object.assign(G.players[a].hand!, { ore: 4 }); G.bank.ore = 15 - (G.players[b].hand!.ore ?? 0);
      call('bankTrade', a, 'ore', 'wool');
      expect(s[a].trades).toBe(1);
      G.players[b].hand!.grain = 1;
      call('offerTrade', a, { wool: 1 }, { grain: 1 });
      call('respondTrade', b, G.trade!.id, { type: 'accept' });
      call('confirmTrade', a, G.trade!.id, b);
      expect([s[a].trades, s[b].trades]).toEqual([2, 1]);
      call('endTurn', a);
      expect([s[a].ms, s[b].ms]).toEqual([7_000, 0]);
      // a 7: b thinks 1 s, a takes 30 s to discard (nobody's fault), then b robs a
      Object.assign(G.players[a].hand!, { timber: 8, clay: 0, wool: 0, grain: 0, ore: 0 });
      Object.assign(G.players[b].hand!, { timber: 0, clay: 0, wool: 0, grain: 0, ore: 0 });
      t += 1_000;
      call('roll', b);
      t += 30_000;
      call('discard', a, { timber: 4 });
      expect(s[a].discarded).toBe(4);
      G.players[a].hand!.timber = 1;
      const hex = robberHexes(G).find((h) => robberVictims(G, h, b).includes(a))!;
      call('moveRobber', b, hex, a);
      expect(s[a].robbed).toBe(1);
      t += 2_000;
      expect(playerView(G, a).stats).toBeNull();
      G.vpTarget = 2;
      G.players[b].hand!.timber = 1; G.players[b].hand!.clay = 1;
      expect(call('buildRoad', b, legalRoads(G, b)[0])).not.toBe(INVALID_MOVE);
      expect(G.winner).toBe(b);
      expect(s[b].ms).toBe(3_000);
      expect(playerView(G, a).stats!.dice).toEqual(Array.from({ length: 13 }, (_, i) => (i === 5 || i === 7 ? 1 : 0)));
    } finally { now.mockRestore(); }
  });

  it('the odds even out: over many games people collect what they were due', () => {
    let got = 0; let due = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const G = playToEnd(seed, 3, classic, 'base');
      for (const p of G.order) { got += G.stats!.players[p].got; due += G.stats!.players[p].due; }
      const rolls = G.stats!.dice.reduce((x, y) => x + y);
      expect([G.turnNo, G.turnNo - 1]).toContain(rolls); // a card can win it before the roll
    }
    expect(got / due).toBeGreaterThan(0.85);
    expect(got / due).toBeLessThan(1.1);
  });
});

describe('full games (random bots)', () => {
  const cases: [number, number, number, string][] = [];
  for (let seed = 1; seed <= 12; seed++) cases.push([seed, 2 + (seed % 3), seed % 3, seed % 4 === 0 ? 'frontier' : 'base']);
  it.each(cases)('seed %i, %i players, map %i, pack %s reaches a winner', (seed, n, mapIdx, packId) => {
    const G = playToEnd(seed, n, BUILTIN_MAPS[mapIdx], packId);
    expect(G.winner).not.toBeNull();
    expect(totalVP(G, G.winner!)).toBeGreaterThanOrEqual(G.vpTarget);
  });
});

describe('full games with 5 to 8 players and house rules (random bots)', () => {
  const all: Partial<HouseRules> = { discardLimit: 9, turnSeconds: 60, quietRounds: 2, sparingBandit: true, buildBetween: true };
  const cases = [5, 6, 7, 8].flatMap((n) => [[n, 'base', {}], [n, 'base', all], [n, 'frontier', all]] as const);
  it.each(cases)('%i players, pack %s, rules %j reaches a winner', (n, packId, rules) => {
    const G = playToEnd(100 + n, n, BUILTIN_MAPS[mapFor(n)], packId, rules);
    expect(G.winner).not.toBeNull();
    if (G.house.buildBetween) expect(G.turnNo).toBeGreaterThan(n);
  });
  it.each(Array.from({ length: 24 }, (_, i) => [i + 1, 2 + (i % 7)]))('seed %i, %i players, with a host who skips and kicks at random', (seed, n) => {
    const G = playToEnd(500 + seed, n, BUILTIN_MAPS[mapFor(n)], seed % 3 ? 'base' : 'frontier', seed % 2 ? all : {}, true);
    expect(G.order).toContain(G.winner);
  });
});

describe('events (drive the client\'s animations and sounds)', () => {
  const kinds = (G: GameState) => G.log.map((e) => e.ev?.k).filter(Boolean);

  it('numbers every log line in order, also after old lines are dropped', () => {
    const G = playToEnd(3, 4, BUILTIN_MAPS[0], 'base');
    expect(G.log).toHaveLength(300); // the cap
    expect(G.log.at(-1)!.n).toBeGreaterThan(300);
    G.log.forEach((e, i) => expect(e.n).toBe(G.log[0].n + i));
  });

  it('describes what happened', () => {
    const { G, call, random } = newGame(2, 5);
    setupAll(G, call, random);
    expect(kinds(G).filter((k) => k === 'build')).toHaveLength(8);
    expect(kinds(G).filter((k) => k === 'gain')).toHaveLength(2); // the second village pays out
    call('roll', G.turn);
    const roll = G.log.find((e) => e.ev?.k === 'roll')!;
    expect(roll).toMatchObject({ pid: G.turn, ev: { k: 'roll', dice: G.dice } });
    G.step = 'main';
    const pid = G.turn;
    Object.assign(G.players[pid].hand!, { timber: 9, clay: 9, wool: 9, grain: 9, ore: 9 });
    const road = legalRoads(G, pid)[0];
    call('buildRoad', pid, road);
    expect(G.log.at(-1)).toMatchObject({ pid, ev: { k: 'build', piece: 'road', at: road } });
    call('bankTrade', pid, 'ore', 'wool');
    expect(G.log.at(-1)!.ev).toMatchObject({ k: 'trade', get: { wool: 1 } });
  });

  it('announces a new Great Road holder', () => {
    const { G, call, random } = newGame(2, 5);
    setupAll(G, call, random);
    G.step = 'main';
    const pid = G.turn;
    for (let i = 0; i < 12 && !G.longestRoad.holder; i++) {
      Object.assign(G.players[pid].hand!, { timber: 9, clay: 9 });
      const before = longestRoadOf(G, pid);
      const best = legalRoads(G, pid).find((e) => longestRoadOf({ ...G, roads: { ...G.roads, [e]: pid } }, pid) > before) ?? legalRoads(G, pid)[0];
      call('buildRoad', pid, best);
    }
    expect(G.longestRoad.holder).toBe(pid);
    expect(G.log.filter((e) => e.ev?.k === 'award')).toMatchObject([{ pid, ev: { k: 'award', award: 'road' } }]);
  });

  it('never says which card was stolen or bought', () => {
    const G = playToEnd(3, 4, BUILTIN_MAPS[0], 'base');
    const evs = G.log.map((e) => e.ev);
    expect(evs.some((e) => e?.k === 'robber' && e.victim)).toBe(true);
    for (const e of evs) {
      if (e?.k === 'robber') expect(Object.keys(e).every((k) => ['k', 'hex', 'victim'].includes(k))).toBe(true);
      if (e?.k === 'buy') expect(e).toEqual({ k: 'buy' });
      if (e?.k === 'discard') expect(Object.keys(e)).toEqual(['k', 'n']);
    }
  });

  it('a rejected card leaves the log as it was, also when the log is full', () => {
    const { G, call, random } = newGame(2, 5);
    setupAll(G, call, random);
    G.step = 'main';
    const first = G.log[0].n;
    G.log = Array.from({ length: 300 }, (_, i) => ({ n: first + i, text: 'x' }));
    const before = structuredClone(G.log);
    G.players[G.turn].dev!.push({ id: 'harvest', boughtTurn: -1 });
    G.bank.ore = 0;
    expect(call('playDev', G.turn, 'harvest', ['ore', 'ore'])).toBe(INVALID_MOVE);
    expect(G.log).toEqual(before);
  });
});

describe('boardgame.io integration', () => {
  it('runs through the real framework with hidden hands', async () => {
    const multiplayer = Local();
    const setupData = { packId: 'base', map: classic };
    // one game object: Local() keys its in-memory server by it
    const game = { ...HexSettlers, validateSetupData: undefined, setup: (ctx: Parameters<NonNullable<typeof HexSettlers.setup>>[0]) => HexSettlers.setup!(ctx, setupData) };
    const mk = (playerID: string) => {
      const c = Client({ game, numPlayers: 2, multiplayer, playerID, debug: false });
      c.start();
      return c;
    };
    const p0 = mk('0');
    const p1 = mk('1');
    const tick = () => new Promise((r) => setTimeout(r, 20));
    await tick();
    p0.moves.start(['0', '1']);
    await tick();
    const G0 = p0.getState()!.G as GameState;
    expect(G0.step).toBe('place-village');
    const first = G0.turn === '0' ? p0 : p1;
    first.moves.placeSetupVillage(legalSetupVillages(first.getState()!.G as GameState)[0]);
    await tick();
    const G1 = p1.getState()!.G as GameState;
    expect(Object.keys(G1.buildings)).toHaveLength(1);
    expect(G1.players['0'].hand).toBeNull();
    expect(G1.players['1'].hand).not.toBeNull();
    expect((p0.getState()!.G as GameState).devDeck).toEqual([]);
    p0.stop(); p1.stop();
  });
});
