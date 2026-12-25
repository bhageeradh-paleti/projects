// Pure queries over game state. Used by the server to validate moves and by the UI to highlight options.
import { graphOf } from './hex';
import { packOf } from './packs';
import type { Bundle, GameState, HouseRules, Pack, PID, PieceRole } from './types';

export const pack = (G: GameState) => packOf(G.packId);
export const graph = (G: GameState) => graphOf(G.board);

// ---------- house rules and table size ----------
export const standardRules = (p: Pack): HouseRules => ({ discardLimit: p.rules.discardLimit, turnSeconds: 60, quietRounds: 0, sparingBandit: false, buildBetween: false });

const whole = (min: number, max: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const yesNo = (v: unknown) => typeof v === 'boolean';
const VALID: Record<keyof HouseRules, (v: unknown) => boolean> = {
  discardLimit: whole(5, 99), turnSeconds: (v) => v === 0 || whole(30, 600)(v), quietRounds: whole(0, 5), sparingBandit: yesNo, buildBetween: yesNo,
};
/** Checks rules from the network. */
export const validRules = (rules: unknown): rules is Partial<HouseRules> =>
  !!rules && typeof rules === 'object' && Object.entries(rules).every(([k, v]) => Object.hasOwn(VALID, k) && VALID[k as keyof HouseRules](v));

/** The house rules in words: any turn limit, and whatever else isn't standard. */
export function houseLines(G: GameState): string[] {
  const h = G.house;
  const std = standardRules(pack(G));
  return [
    h.turnSeconds > 0 && `Turns last ${h.turnSeconds} seconds at most`,
    h.discardLimit !== std.discardLimit && (h.discardLimit >= 99 ? 'Nobody discards on a 7' : `On a 7 you discard half if you hold more than ${h.discardLimit} cards`),
    h.quietRounds !== std.quietRounds && `No 7s in the first ${h.quietRounds === 1 ? 'round' : `${h.quietRounds} rounds`}`,
    h.sparingBandit && `The ${pack(G).robberName} stays away from players with ${SPARED_VP} points or fewer`,
    h.buildBetween && 'You can ask to build between turns',
  ].filter((x) => x !== false);
}

/** A bank or deck size for this many players: a quarter more for 5–6, half as much again for 7–8. */
export const scaled = (n: number, players: number) => Math.round(n * (1 + 0.25 * Math.max(0, Math.ceil((players - 4) / 2))));

export const count = (b: Bundle | null | undefined) => Object.values(b ?? {}).reduce((s, n) => s + n, 0);
export const handSize = (G: GameState, p: PID) => G.players[p].hand ? count(G.players[p].hand) : G.players[p].handCount;
export const devSize = (G: GameState, p: PID) => G.players[p].dev?.length ?? G.players[p].devCount;
export const has = (hand: Bundle | null, cost: Bundle) => !!hand && Object.entries(cost).every(([r, n]) => (hand[r] ?? 0) >= n);
export function move(from: Bundle, to: Bundle, b: Bundle) {
  for (const [r, n] of Object.entries(b)) {
    from[r] = (from[r] ?? 0) - n;
    to[r] = (to[r] ?? 0) + n;
  }
}
/** A bundle from the network: only known resources, non-negative integers. */
export function cleanBundle(G: GameState, b: unknown): Bundle | null {
  if (!b || typeof b !== 'object') return null;
  const ok = new Set(pack(G).resources.map((r) => r.id));
  const out: Bundle = {};
  for (const [r, n] of Object.entries(b as Record<string, unknown>)) {
    if (!ok.has(r) || !Number.isInteger(n) || (n as number) < 0 || (n as number) > 99) return null;
    if (n) out[r] = n as number;
  }
  return out;
}

export function missing(G: GameState, pid: PID, cost: Bundle): string | null {
  const hand = G.players[pid].hand ?? {};
  const names = Object.fromEntries(pack(G).resources.map((r) => [r.id, r.name]));
  const lack = Object.entries(cost).filter(([r, n]) => (hand[r] ?? 0) < n).map(([r, n]) => `${n - (hand[r] ?? 0)} ${names[r]}`);
  return lack.length ? `Need ${lack.join(', ')}` : null;
}

export const piecesUsed = (G: GameState, pid: PID, role: PieceRole) =>
  role === 'road'
    ? Object.values(G.roads).filter((o) => o === pid).length
    : Object.values(G.buildings).filter((b) => b.owner === pid && b.kind === role).length;
export const piecesLeft = (G: GameState, pid: PID, role: PieceRole) => pack(G).pieces[role].limit - piecesUsed(G, pid, role);

// ---------- placement ----------
const freeByDistance = (G: GameState, v: string) => !G.buildings[v] && graph(G).vertices[v].adj.every((a) => !G.buildings[a]);

export function legalSetupVillages(G: GameState): string[] {
  return Object.keys(graph(G).vertices).filter((v) => freeByDistance(G, v));
}

export function legalSetupRoads(G: GameState): string[] {
  if (!G.lastVillage) return [];
  return graph(G).vertices[G.lastVillage].edges.filter((e) => !G.roads[e]);
}

/** Can pid's road network continue through vertex v? (Not through an opponent's building.) */
function roadReaches(G: GameState, pid: PID, v: string) {
  const b = G.buildings[v];
  if (b) return b.owner === pid;
  return graph(G).vertices[v].edges.some((e) => G.roads[e] === pid);
}

export function legalRoads(G: GameState, pid: PID): string[] {
  const g = graph(G);
  return Object.values(g.edges).filter((e) => !G.roads[e.id] && (roadReaches(G, pid, e.a) || roadReaches(G, pid, e.b))).map((e) => e.id);
}

export function legalVillages(G: GameState, pid: PID): string[] {
  const g = graph(G);
  return Object.keys(g.vertices).filter((v) => freeByDistance(G, v) && g.vertices[v].edges.some((e) => G.roads[e] === pid));
}

export const legalTowns = (G: GameState, pid: PID) =>
  Object.entries(G.buildings).filter(([, b]) => b.owner === pid && b.kind === 'village').map(([v]) => v);

/** Why pid can't build this now, or null if they can. */
export function cantBuild(G: GameState, pid: PID, role: PieceRole | 'dev'): string | null {
  if (G.turn !== pid) return 'Not your turn';
  const freeRoad = role === 'road' && G.freeRoads > 0 && (G.step === 'main' || G.step === 'roll');
  if (G.step === 'roll' && !freeRoad) return 'Roll the dice first';
  if (G.step !== 'main' && G.step !== 'build' && !freeRoad) return 'Finish the current action first';
  if (role === 'dev') return G.devDeckCount <= 0 ? 'No cards left' : missing(G, pid, pack(G).devCardCost);
  if (piecesLeft(G, pid, role) <= 0) return `No ${pack(G).pieces[role].name.toLowerCase()}s left`;
  if (!freeRoad) {
    const m = missing(G, pid, pack(G).pieces[role].cost);
    if (m) return m;
  }
  const spots = role === 'road' ? legalRoads(G, pid) : role === 'village' ? legalVillages(G, pid) : legalTowns(G, pid);
  return spots.length ? null : 'Nowhere to build';
}

/** How long whoever must act now gets, if turns are timed. */
export const stepSeconds = (G: GameState) => (G.step === 'build' ? Math.min(30, G.house.turnSeconds) : G.house.turnSeconds);

export const canBuildAnything = (G: GameState, pid: PID) => (['road', 'village', 'town', 'dev'] as const).some((r) => !cantBuild(G, pid, r));

// ---------- robber ----------
export const SPARED_VP = 2;
const spared = (G: GameState, p: PID) => G.house.sparingBandit && p !== G.turn && G.order.includes(p) && publicVP(G, p) <= SPARED_VP;
export function robberHexes(G: GameState): string[] {
  const all = G.board.hexes.map((h) => h.id).filter((id) => id !== G.robber);
  const g = graph(G);
  const open = all.filter((id) => !g.hexCorners[id].some((v) => G.buildings[v] && spared(G, G.buildings[v].owner)));
  return open.length ? open : all; // it has to go somewhere
}
export function robberVictims(G: GameState, hex: string, pid: PID): PID[] {
  const owners = new Set(graph(G).hexCorners[hex].map((v) => G.buildings[v]?.owner).filter(Boolean) as PID[]);
  owners.delete(pid);
  return [...owners].filter((p) => handSize(G, p) > 0 && !spared(G, p));
}

// ---------- trading ----------
export function harborRatios(G: GameState, pid: PID): Record<string, number> {
  const p = pack(G);
  const g = graph(G);
  let generic = p.rules.bankRatio;
  const out: Record<string, number> = {};
  for (const [v, b] of Object.entries(G.buildings)) {
    const kind = b.owner === pid ? g.vertices[v].harbor : null;
    if (kind === '3:1') generic = Math.min(generic, p.rules.genericHarborRatio);
    else if (kind) out[kind] = p.rules.specificHarborRatio;
  }
  return Object.fromEntries(p.resources.map((r) => [r.id, Math.min(out[r.id] ?? generic, generic)]));
}

// ---------- scoring ----------
export function longestRoadOf(G: GameState, pid: PID): number {
  const g = graph(G);
  const mine = Object.keys(G.roads).filter((e) => G.roads[e] === pid);
  const blocked = (v: string) => G.buildings[v] && G.buildings[v].owner !== pid;
  let best = 0;
  const used = new Set<string>();
  const walk = (v: string, len: number) => {
    best = Math.max(best, len);
    if (blocked(v)) return;
    for (const e of g.vertices[v].edges) {
      if (G.roads[e] !== pid || used.has(e)) continue;
      used.add(e);
      walk(g.edges[e].a === v ? g.edges[e].b : g.edges[e].a, len + 1);
      used.delete(e);
    }
  };
  for (const e of mine) {
    used.add(e);
    walk(g.edges[e].a, 1);
    walk(g.edges[e].b, 1);
    used.delete(e);
  }
  return best;
}

export function updateLongestRoad(G: GameState) {
  const min = pack(G).rules.longestRoadMin;
  const len = Object.fromEntries(G.order.map((p) => [p, longestRoadOf(G, p)]));
  const max = Math.max(0, ...Object.values(len));
  const cur = G.longestRoad.holder;
  let holder: PID | null;
  if (max < min) holder = null;
  else if (cur && len[cur] === max) holder = cur; // ties keep the current holder
  else {
    const leaders = G.order.filter((p) => len[p] === max);
    holder = leaders.length === 1 ? leaders[0] : null;
  }
  G.longestRoad = { holder, length: holder ? len[holder] : 0 };
}

export function updateLargestArmy(G: GameState, pid: PID) {
  const k = G.players[pid].knights;
  if (k >= pack(G).rules.largestArmyMin && k > G.largestArmy.size && G.largestArmy.holder !== pid) G.largestArmy = { holder: pid, size: k };
  else if (G.largestArmy.holder === pid) G.largestArmy.size = k;
}

/** When its holder leaves: on to whoever has the most, or to nobody on a tie, until someone plays one more. */
export function reassignArmy(G: GameState) {
  const size = Math.max(...G.order.map((p) => G.players[p].knights));
  const leaders = G.order.filter((p) => G.players[p].knights === size);
  G.largestArmy = size < pack(G).rules.largestArmyMin ? { holder: null, size: 0 } : { holder: leaders.length === 1 ? leaders[0] : null, size };
}

/** Points everyone can see. */
export function publicVP(G: GameState, pid: PID): number {
  const p = pack(G);
  let vp = 0;
  for (const b of Object.values(G.buildings)) if (b.owner === pid) vp += p.pieces[b.kind].vp;
  if (G.longestRoad.holder === pid) vp += p.rules.awardVP;
  if (G.largestArmy.holder === pid) vp += p.rules.awardVP;
  return vp;
}
export const totalVP = (G: GameState, pid: PID) => publicVP(G, pid) + G.players[pid].hiddenVP;

export function setupPlayer(G: GameState): PID {
  const n = G.order.length;
  const i = G.setupIndex;
  return i < n ? G.order[i] : G.order[2 * n - 1 - i];
}
