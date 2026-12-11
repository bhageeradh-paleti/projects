import { DIRS, hexId, hexRange, cornerIds, sideEdge, lattice } from './hex';
import type { Board, MapDef, MapHarbor, MapHex, Pack } from './types';

const MAX_HEXES = 80;
const MAX_COORD = 12;

export interface Validation { errors: string[]; warnings: string[] }

const isInt = (n: unknown) => Number.isInteger(n);

/** Checks a map against a pack. Runs on the server too, so it must survive any JSON. */
export function validateMap(map: unknown, pack: Pack): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const m = map as MapDef;
  if (!m || typeof m !== 'object' || !Array.isArray(m.hexes) || !Array.isArray(m.harbors ?? [])) {
    return { errors: ['Not a map file'], warnings };
  }
  if (typeof m.name !== 'string' || m.name.length > 60) errors.push('Map needs a name (up to 60 characters)');
  if (m.hexes.length === 0) errors.push('The map has no land');
  if (m.hexes.length > 0 && m.hexes.length < 7) warnings.push('Very small map: 3–4 players may run out of room during setup');
  if (m.hexes.length > MAX_HEXES) errors.push(`At most ${MAX_HEXES} hexes`);
  const terrains = new Map(pack.terrains.map((t) => [t.id, t]));
  const resources = new Set(pack.resources.map((r) => r.id));
  const land = new Map<string, MapHex>();
  for (const h of m.hexes) {
    if (!h || !isInt(h.q) || !isInt(h.r) || Math.abs(h.q) > MAX_COORD || Math.abs(h.r) > MAX_COORD) {
      errors.push('A hex has bad coordinates');
      continue;
    }
    const id = hexId(h.q, h.r);
    if (land.has(id)) errors.push(`Two hexes at ${id}`);
    land.set(id, h);
    const t = terrains.get(h.terrain);
    if (h.terrain !== 'random' && !t) errors.push(`Unknown terrain "${String(h.terrain)}" at ${id}`);
    const n = h.number;
    if (!(n === null || n === 'random' || (isInt(n) && n >= 2 && n <= 12 && n !== 7))) errors.push(`Bad number at ${id}`);
    if (t && !t.produces && n !== null) errors.push(`${t.name} at ${id} produces nothing, so it can't have a number`);
    if (t?.produces && n === null) warnings.push(`${t.name} at ${id} has no number and will never produce`);
  }
  // connected land
  if (land.size) {
    const seen = new Set<string>();
    const stack = [land.keys().next().value as string];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const [q, r] = id.split(',').map(Number);
      for (const [dq, dr] of DIRS) if (land.has(hexId(q + dq, r + dr))) stack.push(hexId(q + dq, r + dr));
    }
    if (seen.size !== land.size) errors.push('All land must be connected');
  }
  // harbors
  const harborEdges = new Set<string>();
  const harborCorners = new Set<string>();
  for (const h of m.harbors ?? []) {
    if (!h || !land.has(hexId(h.q, h.r)) || !isInt(h.side) || h.side < 0 || h.side > 5) {
      errors.push('A harbor is not on a land hex');
      continue;
    }
    const [dq, dr] = DIRS[h.side];
    if (land.has(hexId(h.q + dq, h.r + dr))) errors.push(`Harbor at ${hexId(h.q, h.r)} is not on the coast`);
    if (!(h.kind === '3:1' || h.kind === 'random' || resources.has(h.kind))) errors.push(`Unknown harbor kind "${String(h.kind)}"`);
    const e = sideEdge(h.q, h.r, h.side);
    if (harborEdges.has(e)) errors.push('Two harbors on one edge');
    harborEdges.add(e);
    for (const c of e.split('|')) {
      if (harborCorners.has(c)) warnings.push('Two harbors share a corner');
      harborCorners.add(c);
    }
  }
  if (m.robber && !land.has(hexId(m.robber.q, m.robber.r))) errors.push('Bandit must start on land');
  // red numbers next to each other
  for (const h of land.values()) {
    if (h.number !== 6 && h.number !== 8) continue;
    for (const [dq, dr] of DIRS) {
      const o = land.get(hexId(h.q + dq, h.r + dr));
      if (o && (o.number === 6 || o.number === 8) && hexId(h.q, h.r) < hexId(o.q, o.r))
        warnings.push(`6/8 next to each other at ${hexId(h.q, h.r)} and ${hexId(o.q, o.r)}`);
    }
  }
  // a resource nothing produces makes some pieces unbuildable
  if (land.size && ![...land.values()].some((h) => h.terrain === 'random')) {
    const made = new Set([...land.values()].map((h) => terrains.get(h.terrain)?.produces).filter(Boolean));
    const needed = new Set(Object.values(pack.pieces).flatMap((pc) => Object.keys(pc.cost)));
    for (const r of pack.resources) if (needed.has(r.id) && !made.has(r.id)) warnings.push(`No hex produces ${r.name}, so some pieces can only be built by trading`);
  }
  if (m.pool) {
    const p = m.pool;
    if (p.terrains && Object.entries(p.terrains).some(([t, n]) => !terrains.has(t) || !isInt(n) || n < 0)) errors.push('Bad terrain pool');
    if (p.numbers && (!Array.isArray(p.numbers) || p.numbers.some((n) => !isInt(n) || n < 2 || n > 12 || n === 7))) errors.push('Bad number pool');
    if (p.harbors && (!Array.isArray(p.harbors) || p.harbors.some((k) => k !== '3:1' && !resources.has(k)))) errors.push('Bad harbor pool');
  }
  return { errors, warnings };
}

export interface Rng { Shuffle<T>(a: T[]): T[]; Number(): number }

/** Repeats a pool until it covers n draws, shuffles, takes n. */
function draw<T>(pool: T[], n: number, rng: Rng): T[] {
  if (n === 0 || pool.length === 0) return [];
  const all: T[] = [];
  while (all.length < n) all.push(...pool);
  return rng.Shuffle(all).slice(0, n);
}

const expand = (counts: Record<string, number>) => Object.entries(counts).flatMap(([k, n]) => Array(n).fill(k) as string[]);

/** Turns a map (which may contain "random" cells) into a concrete board. */
export function resolveMap(map: MapDef, pack: Pack, rng: Rng): { board: Board; robber: string } {
  const pool = { ...pack.defaultPool, ...map.pool };
  const produces = new Map(pack.terrains.map((t) => [t.id, t.produces]));
  const tDraw = draw(expand(pool.terrains), map.hexes.filter((h) => h.terrain === 'random').length, rng);
  let hexes = map.hexes.map((h) => ({ ...h, terrain: h.terrain === 'random' ? tDraw.pop()! : h.terrain }));
  hexes = hexes.map((h) => (produces.get(h.terrain) ? h : { ...h, number: null }));
  const randomNums = hexes.filter((h) => h.number === 'random');
  // Re-deal a few times to keep 6s and 8s apart when we can.
  const byId = new Map(hexes.map((h) => [hexId(h.q, h.r), h]));
  for (let tries = 0; tries < 50; tries++) {
    const nums = draw(pool.numbers, randomNums.length, rng);
    randomNums.forEach((h, i) => (byId.get(hexId(h.q, h.r))!.number = nums[i]));
    const hot = (h: MapHex | undefined) => h && (h.number === 6 || h.number === 8);
    const clash = randomNums.some((h) => hot(byId.get(hexId(h.q, h.r))) &&
      DIRS.some(([dq, dr]) => hot(byId.get(hexId(h.q + dq, h.r + dr)))));
    if (!clash) break;
  }
  const hDraw = draw(pool.harbors, map.harbors.filter((h) => h.kind === 'random').length, rng);
  const boardHexes = [...byId.values()].map((h) => ({ id: hexId(h.q, h.r), q: h.q, r: h.r, terrain: h.terrain, number: h.number as number | null }));
  const robberHex = map.robber ? hexId(map.robber.q, map.robber.r) : (boardHexes.find((h) => !produces.get(h.terrain)) ?? boardHexes[0]).id;
  return {
    board: {
      key: `${Date.now().toString(36)}-${Math.floor(rng.Number() * 1e9).toString(36)}`,
      hexes: boardHexes,
      harbors: map.harbors.map((h) => ({ ...h, kind: h.kind === 'random' ? hDraw.pop()! : h.kind })),
    },
    robber: robberHex,
  };
}

/** Evenly spaced coastal harbors that don't share corners. Used by built-in maps and the editor. */
export function autoHarbors(hexes: { q: number; r: number }[], count: number, kind = 'random'): MapHarbor[] {
  const land = new Set(hexes.map((h) => hexId(h.q, h.r)));
  const [cx, cy] = hexes.reduce(([x, y], h) => { const [X, Y] = lattice(h.q, h.r); return [x + X / hexes.length, y + Y / hexes.length]; }, [0, 0]);
  const coast: (MapHarbor & { angle: number })[] = [];
  for (const h of hexes) {
    DIRS.forEach(([dq, dr], side) => {
      if (land.has(hexId(h.q + dq, h.r + dr))) return;
      const c = cornerIds(h.q, h.r);
      const [ax, ay] = c[side].split(',').map(Number);
      const [bx, by] = c[(side + 1) % 6].split(',').map(Number);
      // lattice x and y units differ (sqrt3/2 vs 1/2), scale before measuring the angle
      coast.push({ q: h.q, r: h.r, side, kind, angle: Math.atan2(((ay + by) / 2 - cy) * 0.5, ((ax + bx) / 2 - cx) * 0.866) });
    });
  }
  coast.sort((a, b) => a.angle - b.angle);
  const out: MapHarbor[] = [];
  const used = new Set<string>();
  const step = coast.length / count;
  for (let i = 0; i < count && coast.length; i++) {
    // nearest free coastal edge to the ideal spot
    for (let k = 0; k < coast.length; k++) {
      const c = coast[(Math.round(i * step) + k) % coast.length];
      const corners = sideEdge(c.q, c.r, c.side).split('|');
      if (corners.some((x) => used.has(x))) continue;
      corners.forEach((x) => used.add(x));
      out.push({ q: c.q, r: c.r, side: c.side, kind: c.kind });
      break;
    }
  }
  return out;
}

// ---------- built-in maps ----------
const classicLayout: [number, number, string, number | null][] = [
  [-2, 0, 'woodland', 11], [-2, 1, 'meadow', 3], [-2, 2, 'farmland', 9],
  [-1, -1, 'claypit', 5], [-1, 0, 'farmland', 6], [-1, 1, 'quarry', 10], [-1, 2, 'woodland', 4],
  [0, -2, 'quarry', 10], [0, -1, 'meadow', 9], [0, 0, 'dunes', null], [0, 1, 'claypit', 8], [0, 2, 'meadow', 2],
  [1, -2, 'farmland', 4], [1, -1, 'woodland', 3], [1, 0, 'meadow', 5], [1, 1, 'farmland', 11],
  [2, -2, 'claypit', 8], [2, -1, 'quarry', 12], [2, 0, 'woodland', 6],
];
const classicHarbors: MapHarbor[] = [
  { q: 0, r: -2, side: 5, kind: '3:1' }, { q: 1, r: -2, side: 0, kind: 'wool' }, { q: 2, r: -1, side: 1, kind: '3:1' },
  { q: 2, r: 0, side: 2, kind: 'ore' }, { q: 0, r: 2, side: 2, kind: '3:1' }, { q: -1, r: 2, side: 3, kind: 'grain' },
  { q: -2, r: 1, side: 4, kind: 'clay' }, { q: -2, r: 0, side: 5, kind: '3:1' }, { q: -1, r: -1, side: 5, kind: 'timber' },
];

const bigIsland = hexRange(3).filter(([q, r]) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) < 3 || ![q, r, -q - r].some((c) => c === 0));

export const BUILTIN_MAPS: MapDef[] = [
  {
    name: 'Classic',
    hexes: classicLayout.map(([q, r, terrain, number]) => ({ q, r, terrain, number })),
    harbors: classicHarbors,
  },
  {
    name: 'Classic Random',
    hexes: hexRange(2).map(([q, r]) => ({ q, r, terrain: 'random', number: 'random' })),
    harbors: classicHarbors.map((h) => ({ ...h, kind: 'random' })),
  },
  {
    name: 'Big Island',
    hexes: bigIsland.map(([q, r]) => ({ q, r, terrain: 'random', number: 'random' })),
    harbors: autoHarbors(bigIsland.map(([q, r]) => ({ q, r })), 11),
  },
];
