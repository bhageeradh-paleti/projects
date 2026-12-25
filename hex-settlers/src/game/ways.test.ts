import { describe, expect, it } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createState, moves, playerView, validateSetupData, type Random } from './game';
import { graphOf } from './hex';
import { hint } from './hints';
import { BUILTIN_MAPS, inlandHexes, mapFor } from './maps';
import { count, goodSpots, houseLines, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, pack, pips, robberHexes, robberVictims, sameTeam, score } from './rules';
import { checkInvariants, classic, newGame, playToEnd, seeded, setupAll } from './testkit';
import type { GameState, HouseRules, PID } from './types';

describe('ways to play', () => {
  const dice = (random: Random, ...rolls: number[]) => { let i = 0; random.D6 = () => rolls[Math.min(i++, rolls.length - 1)]; };
  const ready = (n: number, rules: Partial<HouseRules>, seed = 5, map = classic) => {
    const g = newGame(n, seed, map, 'base', { turnSeconds: 0, ...rules });
    setupAll(g.G, g.call, g.random);
    return g;
  };
  const cards = (G: GameState, p: PID, n: number) => { for (const r of Object.keys(G.bank)) { G.bank[r] += (G.players[p].hand![r] ?? 0) - n; G.players[p].hand![r] = n; } };
  const turn = (g: ReturnType<typeof newGame>) => { expect(g.G.turnNo).toBeLessThan(99); dice(g.random, 1, 1); g.call('roll', g.G.turn); g.call('endTurn', g.G.turn); };

  describe('fixed rounds', () => {
    it('everyone gets the same number of turns, then the most points win, hidden ones too', () => {
      const g = ready(3, { rounds: 5 });
      const { G } = g;
      G.players[G.order[1]].hiddenVP = 2;
      G.players[G.order[2]].hiddenVP = 1;
      const turns: PID[] = [];
      while (!G.winner) { turns.push(G.turn); turn(g); expect(turns.length).toBeLessThan(99); }
      expect(turns).toEqual(Array(5).fill(G.order).flat());
      expect(G.winner).toBe(G.order[1]);
      expect(G.winners).toEqual([G.order[1]]);
      expect(G.log.some((e) => e.text === 'Last round!')).toBe(true);
      expect(playerView(G, '0').stats).not.toBeNull();
    });

    it('a tie is shared', () => {
      const g = ready(3, { rounds: 5 });
      const { G } = g;
      G.players[G.order[0]].hiddenVP = 1;
      G.players[G.order[2]].hiddenVP = 1;
      while (!G.winner) turn(g);
      expect(G.winners).toEqual([G.order[0], G.order[2]]);
      expect(G.winners).toContain(G.winner);
    });

    it('reaching the target still wins at once', () => {
      const { G, call, random } = ready(2, { rounds: 5 });
      G.players[G.turn].hiddenVP = 8;
      const p = G.turn;
      dice(random, 1, 1);
      call('roll', p);
      expect(G.winners).toEqual([p]);
      expect(G.round).toBe(1);
    });

    it('building between turns after the last turn still counts', () => {
      const g = ready(2, { rounds: 5, buildBetween: true });
      const { G, call, random } = g;
      const [a, b] = G.order;
      while (G.round < 5 || G.turn !== b) turn(g);
      dice(random, 1, 1);
      call('roll', b);
      cards(G, a, 3);
      expect(call('askToBuild', a, true)).not.toBe(INVALID_MOVE);
      call('endTurn', b);
      expect([G.step, G.turn, G.winner]).toEqual(['build', a, null]);
      call('buildTown', a, legalTowns(G, a)[0]);
      if (!G.winner) call('endTurn', a);
      expect(G.winners).toEqual([a]);
    });

    it('kicking whoever plays last, on the last turn, ends the game without them', () => {
      const g = ready(3, { rounds: 5 });
      const { G, call } = g;
      const i = G.order.indexOf('0');
      G.order = [...G.order.slice(i), ...G.order.slice(0, i)];
      G.turn = '0';
      const last = G.order[2];
      G.players[last].hiddenVP = 5;
      while (G.round < 5 || G.turn !== last) turn(g);
      call('kick', '0', last);
      expect(G.step).toBe('over');
      expect(G.winners).toEqual(G.order);
      expect(G.order).not.toContain(last);
      expect(G.log.filter((e) => e.ev?.k === 'win')).toHaveLength(1);
    });

    it('kicking the first player keeps the count of rounds right', () => {
      const g = ready(4, { rounds: 5 });
      const { G, call } = g;
      const i = G.order.indexOf('0');
      G.order = [...G.order.slice(i + 1), ...G.order.slice(0, i + 1)]; // the host is last
      G.turn = G.order[0];
      const [first, second, third] = G.order;
      turn(g);
      expect(G.turn).toBe(second);
      call('kick', '0', first);
      const turns: PID[] = [];
      while (!G.winner) { turns.push(G.turn); turn(g); }
      expect(turns).toEqual(Array(5).fill([second, third, '0']).flat());
    });
  });

  describe('hidden map', () => {
    const big = BUILTIN_MAPS[mapFor(4, true)];
    const hidden = (G: GameState) => G.board.hexes.filter((h) => !G.seen!.includes(h.id));
    const from = (G: GameState, hexes: string[]) => { // one card from each of these tiles
      const due: Record<string, number> = {};
      for (const id of hexes) {
        const r = pack(G).terrains.find((x) => x.id === G.board.hexes.find((h) => h.id === id)!.terrain)!.produces;
        if (r) due[r] = (due[r] ?? 0) + 1;
      }
      return due;
    };

    it('covers what lies inside the two outer rings, on a map that has enough of it', () => {
      expect(inlandHexes(classic.hexes)).toEqual(['0,0']);
      expect(inlandHexes(big.hexes).sort()).toEqual(['-1,0', '-1,1', '0,-1', '0,0', '0,1', '1,-1', '1,0']);
      expect(inlandHexes([{ q: 0, r: 0 }, { q: 1, r: 0 }])).toEqual([]);
      for (const n of [2, 3, 4, 5, 6, 7, 8]) expect(hidden(newGame(n, n, BUILTIN_MAPS[mapFor(n, true)], 'base', { hiddenMap: true }).G).length).toBeGreaterThanOrEqual(6);
    });

    it('starts with two rings and the Bandit in view, and never sends the rest to anyone', () => {
      const { G } = newGame(3, 7, big, 'base', { hiddenMap: true });
      expect(hidden(G).map((h) => h.id).sort()).toEqual(inlandHexes(big.hexes).filter((id) => id !== G.robber).sort());
      for (const who of ['0', '2', null]) {
        const view = playerView(G, who);
        for (const h of view.board.hexes) {
          if (G.seen!.includes(h.id)) expect(h).toEqual(G.board.hexes.find((x) => x.id === h.id));
          else expect([h.terrain, h.number]).toEqual(['hidden', null]);
        }
        expect(view.board.key).toBe(G.board.key); // same shape, so the same graph
      }
    });

    it('shuffles the hidden tiles at the start, so the map gives nothing away', () => {
      const tiles = (G: GameState) => G.board.hexes.map((h) => `${h.terrain} ${h.number}`);
      const map = { ...big, hexes: newGame(3, 1, big).G.board.hexes.map(({ q, r, terrain, number }) => ({ q, r, terrain, number })) }; // no random tiles
      const known = newGame(3, 1, map).G;
      const boards = [1, 2, 3, 4, 5, 6].map((seed) => newGame(3, seed, map, 'base', { hiddenMap: true }).G);
      expect(new Set(boards.map((G) => tiles(G).join())).size).toBeGreaterThan(1);
      for (const G of boards) {
        expect([...tiles(G)].sort()).toEqual([...tiles(known)].sort()); // the same tiles
        G.board.hexes.forEach((h, i) => { if (!inlandHexes(map.hexes).includes(h.id)) expect(h).toEqual(known.board.hexes[i]); });
        const g = graphOf(G.board);
        const reds = G.board.hexes.filter((h) => h.number === 6 || h.number === 8);
        for (const a of reds) for (const b of reds) if (a !== b) expect(g.hexCorners[a.id].filter((v) => g.hexCorners[b.id].includes(v)).length).toBeLessThan(2);
      }
    });

    it('building uncovers what it touches, and the builder gets a card from each', () => {
      const { G, call } = ready(2, { hiddenMap: true }, 3, big);
      const p = G.turn;
      G.step = 'main';
      const g = graphOf(G.board);
      // a road from p to the edge of something hidden
      let e: string | undefined;
      for (let i = 0; i < 40 && !e; i++) {
        e = legalRoads(G, p).find((x) => [g.edges[x].a, g.edges[x].b].some((v) => g.vertices[v].hexes.some((h) => !G.seen!.includes(h))));
        if (!e) { cards(G, p, 1); call('buildRoad', p, legalRoads(G, p)[0]); }
      }
      cards(G, p, 1);
      const before = { hand: { ...G.players[p].hand! }, hidden: hidden(G).length };
      expect(call('buildRoad', p, e)).not.toBe(INVALID_MOVE);
      const ev = G.log.findLast((x) => x.ev?.k === 'reveal')!.ev as { k: 'reveal'; hexes: string[]; cards: Record<string, number> };
      expect(ev.hexes.length).toBeGreaterThan(0);
      expect(hidden(G)).toHaveLength(before.hidden - ev.hexes.length);
      const due = from(G, ev.hexes);
      expect(ev.cards).toEqual(due);
      const cost = pack(G).pieces.road.cost;
      for (const r of Object.keys(G.bank)) expect(G.players[p].hand![r]).toBe(before.hand[r] - (cost[r] ?? 0) + (due[r] ?? 0));
      checkInvariants(G);
    });

    it('first villages go anywhere that touches no hidden tile, also once it is uncovered; a first road that reaches a hidden tile uncovers it and gets its card', () => {
      for (const n of [4, 6, 8]) {
        const map = BUILTIN_MAPS[mapFor(n, true)];
        const { G, call } = newGame(n, 3, map, 'base', { hiddenMap: true });
        const g = graphOf(G.board);
        const inland = inlandHexes(map.hexes);
        const touches = (e: string) => [...new Set([g.edges[e].a, g.edges[e].b].flatMap((v) => g.vertices[v].hexes))].filter((h) => !G.seen!.includes(h));
        expect(legalSetupVillages(G).filter((v) => g.vertices[v].hexes.length === 3).length).toBeGreaterThan(20); // not only by the sea
        const covered = hidden(G).length;
        let middle = 0;
        while (G.step.startsWith('place')) {
          if (G.step === 'place-village') {
            const spots = legalSetupVillages(G);
            const seen = [...G.seen!];
            const free = Object.keys(g.vertices).filter((v) => ![v, ...g.vertices[v].adj].some((x) => G.buildings[x]));
            expect(spots.sort()).toEqual(free.filter((v) => g.vertices[v].hexes.every((h) => seen.includes(h))).sort());
            if (spots.some((v) => g.vertices[v].hexes.some((h) => inland.includes(h) && h !== G.robber))) middle++;
            expect(call('placeSetupVillage', G.turn, spots.find((v) => g.vertices[v].edges.some((e) => touches(e).length)) ?? spots[0])).not.toBe(INVALID_MOVE);
            expect(G.seen).toEqual(seen);
            continue;
          }
          const p = G.turn;
          const before = { ...G.players[p].hand! };
          const e = legalSetupRoads(G).find((x) => touches(x).length) ?? legalSetupRoads(G)[0];
          const found = touches(e);
          call('placeSetupRoad', p, e);
          for (const h of found) expect(G.seen).toContain(h);
          const due = from(G, found);
          if (found.length) expect(G.log.findLast((x) => x.ev?.k === 'reveal')?.ev).toEqual({ k: 'reveal', hexes: found, cards: due });
          for (const r of Object.keys(G.bank)) expect(G.players[p].hand![r]).toBe(before[r] + (due[r] ?? 0));
        }
        expect(hidden(G).length).toBeLessThan(covered);
        expect(middle).toBeGreaterThan(0);
        checkInvariants(G);
      }
    });

    it('if there is no room elsewhere, a first village may touch hidden tiles and uncovers them', () => {
      const { G, call } = newGame(2, 3, big, 'base', { hiddenMap: true });
      const g = graphOf(G.board);
      const open = legalSetupVillages(G);
      for (const v of open) if (!g.vertices[v].adj.some((a) => G.buildings[a])) G.buildings[v] = { owner: '1', kind: 'village' };
      const v = legalSetupVillages(G)[0];
      const found = g.vertices[v].hexes.filter((h) => !G.seen!.includes(h));
      expect(found.length).toBeGreaterThan(0);
      const p = G.turn;
      expect(call('placeSetupVillage', p, v)).not.toBe(INVALID_MOVE);
      for (const h of found) expect(G.seen).toContain(h);
      expect(count(G.players[p].hand!)).toBe(count(from(G, found)));
    });

    it('the Bandit can\'t go where nobody has been', () => {
      const { G, call } = ready(2, { hiddenMap: true }, 3, big);
      G.step = 'robber';
      const id = hidden(G)[0].id;
      expect(robberHexes(G)).not.toContain(id);
      expect(call('moveRobber', G.turn, id)).toBe(INVALID_MOVE);
      expect(robberHexes(G).length).toBeGreaterThan(5);
    });

    it('shows the whole map once the game is over', () => {
      const { G } = ready(2, { hiddenMap: true }, 3, big);
      expect(hidden(G).length).toBeGreaterThan(0);
      G.winner = '0';
      expect(playerView(G, '1').board.hexes).toEqual(G.board.hexes);
    });
  });

  describe('teams of two', () => {
    const teams = { teams: true };
    const partnerOf = (G: GameState, p: PID) => G.order.find((q) => q !== p && sameTeam(G, p, q))!;

    it('are for 4, 6 or 8 players', () => {
      const ok = (n: number, more = {}) => validateSetupData({ packId: 'base', map: BUILTIN_MAPS[3], rules: teams, ...more }, n);
      for (const n of [4, 6, 8]) expect(ok(n)).toBeUndefined();
      for (const n of [2, 3, 5, 7]) expect(ok(n)).toMatch(/4, 6 or 8/);
      expect(ok(4, { vpTarget: 24 })).toBeUndefined(); // two players' points
      expect(validateSetupData({ packId: 'base', map: classic, vpTarget: 24 }, 4)).toBeTruthy();
      expect(ok(4, { partners: ['0', '2', '1', '3'] })).toBeUndefined();
      for (const bad of [['0', '1'], ['0', '0', '1', '1'], ['0', '1', '2', '9'], 'x', [0, 1, 2, 3]]) expect(ok(4, { partners: bad }), JSON.stringify(bad)).toBeTruthy();
    });

    it('partners are picked in the waiting room by swapping, and sit opposite each other', () => {
      const random = seeded(4);
      const G = createState({ packId: 'base', map: BUILTIN_MAPS[2], rules: teams }, random);
      const seats = ['0', '1', '2', '3', '4', '5'];
      const call = (name: keyof typeof moves, pid: PID, ...args: unknown[]) => (moves[name] as (...a: unknown[]) => unknown)({ G, ctx: { playOrder: seats }, playerID: pid, random }, ...args);
      expect([sameTeam(G, '0', '1'), sameTeam(G, '2', '3'), sameTeam(G, '1', '2')]).toEqual([true, true, false]);
      call('partner', '4', '0');
      expect([sameTeam(G, '4', '0'), sameTeam(G, '5', '1'), sameTeam(G, '2', '3')]).toEqual([true, true, true]);
      for (const bad of ['4', '0', '7', undefined]) expect(call('partner', '4', bad)).toBe(INVALID_MOVE);
      expect(call('partner', '9', '0')).toBe(INVALID_MOVE);
      // an early start needs whole teams, and two of them
      for (const bad of [['0', '4'], ['0', '4', '1'], ['0', '4', '1', '2']]) expect(call('start', '0', bad)).toBe(INVALID_MOVE);
      expect(call('start', '0', seats)).not.toBe(INVALID_MOVE);
      for (let i = 0; i < 3; i++) expect(sameTeam(G, G.order[i], G.order[i + 3])).toBe(true);
      expect(call('partner', '4', '1')).toBe(INVALID_MOVE);
    });

    it('a rematch can start with the same partners', () => {
      const G = createState({ packId: 'base', map: classic, rules: teams, partners: ['0', '2', '1', '3'] }, seeded(1));
      expect([sameTeam(G, '0', '2'), sameTeam(G, '1', '3'), sameTeam(G, '0', '1')]).toEqual([true, true, false]);
      expect(createState({ packId: 'base', map: classic }, seeded(1)).teams).toBeNull();
    });

    it('win together, on the sum of their points', () => {
      const { G, call, random } = ready(4, teams);
      expect(G.vpTarget).toBe(15);
      const a = G.turn;
      const b = partnerOf(G, a);
      expect(score(G, a)).toBe(4);
      G.players[b].hiddenVP = 10;
      dice(random, 1, 1);
      call('roll', a);
      expect([score(G, a), G.winner]).toEqual([14, null]);
      G.players[a].hiddenVP = 1;
      call('endTurn', a);
      expect([...G.winners].sort()).toEqual([a, b].sort());
    });

    it('fixed rounds count the team\'s points', () => {
      const g = ready(4, { ...teams, rounds: 5 });
      const { G } = g;
      const [a, b] = G.order;
      G.players[a].hiddenVP = 3; // the best player, but not the best team
      G.players[b].hiddenVP = 2;
      G.players[partnerOf(G, b)].hiddenVP = 2;
      while (!G.winner) turn(g);
      expect([...G.winners].sort()).toEqual([b, partnerOf(G, b)].sort());
    });

    it('partners see each other\'s cards, and nobody else\'s', () => {
      const { G } = ready(4, teams);
      const a = G.order[0];
      const b = partnerOf(G, a);
      const view = playerView(G, a);
      for (const p of G.order) expect(view.players[p].hand !== null, p).toBe(p === a || p === b);
      for (const p of Object.values(playerView(G, null).players)) expect(p.hand).toBeNull();
      G.order = G.order.filter((p) => p !== a); // kicked
      expect(playerView(G, a).players[b].hand).toBeNull();
    });

    it('partners can\'t rob each other', () => {
      const { G, call } = ready(4, teams);
      const a = G.turn;
      const b = partnerOf(G, a);
      const other = G.order.find((p) => !sameTeam(G, a, p))!;
      const v = Object.keys(G.buildings).find((x) => G.buildings[x].owner === b)!;
      const hex = graphOf(G.board).vertices[v].hexes.find((h) => h !== G.robber)!;
      for (const p of G.order) cards(G, p, 1);
      expect(robberVictims(G, hex, a)).not.toContain(b);
      expect(robberVictims(G, hex, other)).toContain(b);
      // a card that takes from every other player leaves the partner alone
      G.step = 'main';
      G.players[a].dev = [{ id: 'requisition', boughtTurn: -1 }];
      call('playDev', a, 'requisition', 'wool');
      expect(G.order.map((p) => G.players[p].hand!.wool)).toEqual(G.order.map((p) => (p === a ? 3 : p === b ? 1 : 0)));
    });

    it('a card that picks a player can\'t pick the partner', () => {
      const g = newGame(4, 5, BUILTIN_MAPS[1], 'frontier', teams);
      setupAll(g.G, g.call, g.random);
      const a = g.G.turn;
      g.G.players[a].dev = [{ id: 'caravan', boughtTurn: -1 }];
      expect(g.call('playDev', a, 'caravan', partnerOf(g.G, a))).toBe(INVALID_MOVE);
      expect(g.call('playDev', a, 'caravan', g.G.order.find((p) => !sameTeam(g.G, a, p)))).not.toBe(INVALID_MOVE);
    });

    it('a kicked player\'s buildings still count for the team; the last team left wins', () => {
      const { G, call } = ready(4, teams);
      const b = partnerOf(G, '0');
      const others = G.order.filter((p) => !sameTeam(G, '0', p));
      call('kick', '0', b);
      expect([score(G, '0'), G.winner]).toEqual([4, null]);
      call('kick', '0', others[0]);
      expect(G.winner).toBeNull();
      call('kick', '0', others[1]);
      expect(G.winners).toEqual(['0']);
    });
  });

  it('are listed with the house rules', () => {
    const lines = houseLines(newGame(4, 1, classic, 'base', { turnSeconds: 0, rounds: 12, hiddenMap: true, teams: true }).G);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('12 rounds');
  });

  it('strong corners for a first village: most dots among the tiles in view, on legal spots', () => {
    const { G } = newGame(3, 7, BUILTIN_MAPS[mapFor(3, true)], 'base', { hiddenMap: true });
    const view = playerView(G, '1');
    const best = goodSpots(view);
    expect(best).toHaveLength(3);
    const dots = (v: string) => graphOf(G.board).vertices[v].hexes.reduce((s, h) => s + (G.seen!.includes(h) ? pips(G.board.hexes.find((x) => x.id === h)!.number) : 0), 0);
    const all = legalSetupVillages(G).map(dots).sort((a, b) => b - a);
    expect(best.map(dots)).toEqual(all.slice(0, 3));
    expect([pips(null), pips(2), pips(6), pips(8), pips(12)]).toEqual([0, 1, 5, 5, 1]);
  });
});

describe('hints for new players', () => {
  it('has advice for every step of a whole game, only for whoever is up, without spoiling hidden cards', () => {
    const steps = new Set<string>();
    const texts = new Set<string>();
    const check = (G: GameState) => {
      for (const p of G.order) {
        const text = hint(playerView(G, p), p);
        if (G.turn !== p || ['discard', 'over'].includes(G.step)) { expect(text).toBeNull(); continue; }
        expect(text, G.step).toBeTruthy();
        expect(text).not.toMatch(/undefined|NaN/);
        steps.add(G.step);
        texts.add(text!);
      }
    };
    const { G, call, random } = newGame(4, 12, BUILTIN_MAPS[mapFor(4, true)], 'base', { hiddenMap: true });
    while (G.step.startsWith('place')) {
      check(G);
      if (G.step === 'place-village') call('placeSetupVillage', G.turn, random.Shuffle(legalSetupVillages(G))[0]);
      else call('placeSetupRoad', G.turn, legalSetupRoads(G)[0]);
    }
    playToEnd(12, 4, BUILTIN_MAPS[mapFor(4, true)], 'base', { hiddenMap: true, buildBetween: true }, false, check);
    expect([...steps].sort()).toEqual(['build', 'main', 'place-road', 'place-village', 'robber', 'roll']);
    expect(texts.size).toBeGreaterThan(9);
  });
});
