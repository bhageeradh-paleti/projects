import { describe, expect, it } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { createState, HexSettlers, moves, playerView, validateSetupData, type Random } from './game';
import { buildGraph, edgeKey, graphOf } from './hex';
import { BUILTIN_MAPS, resolveMap, validateMap, autoHarbors } from './maps';
import { PACKS } from './packs';
import {
  cantBuild, count, harborRatios, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, legalVillages,
  longestRoadOf, pack, robberHexes, robberVictims, setupPlayer, totalVP,
} from './rules';
import type { GameState, MapDef, PID } from './types';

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

function newGame(n = 3, seed = 1, map: MapDef = classic, packId = 'base') {
  const random = seeded(seed);
  const G = createState({ packId, map }, random);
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
    expect(G.bank[r.id] + inHands).toBe(p.rules.bankPerResource);
    expect(G.bank[r.id]).toBeGreaterThanOrEqual(0);
    for (const pid of G.order) expect(G.players[pid].hand![r.id] ?? 0).toBeGreaterThanOrEqual(0);
  }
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
function playToEnd(seed: number, n: number, map: MapDef, packId: string) {
  const { G, call, random } = newGame(n, seed, map, packId);
  const ok = (r: unknown) => expect(r).not.toBe(INVALID_MOVE);
  const pk = PACKS[packId];
  const pickR = <T,>(a: T[]) => a[Math.floor(random.Number() * a.length)];
  setupAll(G, call, random);
  let moveCount = 0;
  while (!G.winner && moveCount++ < 30000) {
    checkInvariants(G);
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
  it('autoHarbors spreads harbors without shared corners', () => {
    const hs = autoHarbors(classic.hexes, 9);
    expect(hs).toHaveLength(9);
    expect(validateMap({ ...classic, harbors: hs }, PACKS.base).errors).toEqual([]);
  });
  it('validates setup data at the trust boundary', () => {
    expect(validateSetupData(undefined, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'nope', map: classic }, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic, vpTarget: 99 }, 3)).toBeTruthy();
    expect(validateSetupData({ packId: 'base', map: classic }, 5)).toBeTruthy();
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

  it('creator can auto-play an absent player through setup and turns', () => {
    const { G, call } = newGame(3, 11);
    expect(call('autoplay', '1', '2')).toBe(INVALID_MOVE);
    let guard = 0;
    while (G.step !== 'roll' && guard++ < 50) {
      if (G.turn === '0') call('placeSetupVillage', '0', legalSetupVillages(G)[0]), call('placeSetupRoad', '0', legalSetupRoads(G)[0]);
      else expect(call('autoplay', '0', G.turn)).not.toBe(INVALID_MOVE);
    }
    expect(G.step).toBe('roll');
    expect(Object.keys(G.buildings)).toHaveLength(6);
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
