import { describe, expect, it } from 'vitest';
import { BUILTIN_MAPS, mapFor } from './maps';
import { sameTeam, score, totalVP } from './rules';
import { playToEnd } from './testkit';
import type { HouseRules } from './types';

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

describe('full games with new ways to play (random bots)', () => {
  const mixes: Partial<HouseRules>[] = [
    { rounds: 12 }, { hiddenMap: true }, { teams: true }, { rounds: 8, hiddenMap: true }, { rounds: 20, teams: true }, { hiddenMap: true, teams: true },
    { rounds: 16, hiddenMap: true, teams: true, buildBetween: true, sparingBandit: true, quietRounds: 1 },
  ];
  const cases = mixes.flatMap((rules, i) => [4, 6, 8].flatMap((n) => [[n, rules, i * 10 + n, false], [n, rules, i * 100 + n, true]] as const));
  it.each(cases)('%i players, %j, seed %i, host skips and kicks: %s: a full game', (n, rules, seed, hostActs) => {
    const G = playToEnd(seed, n, BUILTIN_MAPS[mapFor(n, rules.hiddenMap)], seed % 2 ? 'base' : 'frontier', rules, hostActs);
    expect(G.winners.length).toBeGreaterThan(0);
    const best = Math.max(...G.order.map((p) => score(G, p)));
    const lastTeam = G.order.every((p) => sameTeam(G, p, G.order[0]));
    for (const p of G.winners) { expect(G.order).toContain(p); if (!lastTeam) expect(score(G, p) >= G.vpTarget || score(G, p) === best).toBe(true); }
    if (G.house.teams) expect(new Set(G.winners.map((p) => G.teams![p])).size >= 1).toBe(true);
  });
});
