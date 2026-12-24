// Pointy-top hexes in axial coords (q, r).
// Corners live on an integer lattice: hex centre = (2q + r, 3r), corner offsets below.
// So a corner's lattice point is its id, shared by the up to 3 hexes that touch it.
import type { Board } from './types';

export const CORNERS: [number, number][] = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]]; // N, NE, SE, S, SW, NW
export const DIRS: [number, number][] = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]]; // neighbour across side k (corner k..k+1)

export const hexId = (q: number, r: number) => `${q},${r}`;
export const parseHex = (id: string) => id.split(',').map(Number) as [number, number];
export const lattice = (q: number, r: number): [number, number] => [2 * q + r, 3 * r];
export const edgeKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function cornerIds(q: number, r: number): string[] {
  const [X, Y] = lattice(q, r);
  return CORNERS.map(([dx, dy]) => `${X + dx},${Y + dy}`);
}

export function sideEdge(q: number, r: number, side: number): string {
  const c = cornerIds(q, r);
  return edgeKey(c[side], c[(side + 1) % 6]);
}

/** Pixel position of a lattice point for hex size s (centre to corner). */
export const px = (X: number, Y: number, s: number): [number, number] => [X * s * (Math.sqrt(3) / 2), Y * s / 2];
export const hexPx = (q: number, r: number, s: number) => px(...lattice(q, r), s);
export const vertexPx = (id: string, s: number) => px(...(id.split(',').map(Number) as [number, number]), s);

export interface Vertex { id: string; hexes: string[]; adj: string[]; edges: string[]; harbor: string | null }
export interface Edge { id: string; a: string; b: string; hexes: string[] }
export interface Graph {
  hexCorners: Record<string, string[]>;
  vertices: Record<string, Vertex>;
  edges: Record<string, Edge>;
}

export function buildGraph(hexes: { q: number; r: number }[], harbors: { q: number; r: number; side: number; kind: string }[] = []): Graph {
  const g: Graph = { hexCorners: {}, vertices: {}, edges: {} };
  for (const { q, r } of hexes) {
    const id = hexId(q, r);
    const c = cornerIds(q, r);
    g.hexCorners[id] = c;
    c.forEach((v, i) => {
      (g.vertices[v] ??= { id: v, hexes: [], adj: [], edges: [], harbor: null }).hexes.push(id);
      const w = c[(i + 1) % 6];
      const e = edgeKey(v, w);
      if (!g.edges[e]) {
        const [a, b] = e.split('|');
        g.edges[e] = { id: e, a, b, hexes: [] };
      }
      g.edges[e].hexes.push(id);
    });
  }
  for (const e of Object.values(g.edges)) {
    g.vertices[e.a].adj.push(e.b);
    g.vertices[e.b].adj.push(e.a);
    g.vertices[e.a].edges.push(e.id);
    g.vertices[e.b].edges.push(e.id);
  }
  for (const h of harbors) {
    const e = g.edges[sideEdge(h.q, h.r, h.side)];
    if (e) g.vertices[e.a].harbor = g.vertices[e.b].harbor = h.kind;
  }
  return g;
}

const cache = new Map<string, Graph>();
/** Graph for a game board; boards are immutable after setup so we cache by key. */
export function graphOf(board: Board): Graph {
  let g = cache.get(board.key);
  if (!g) {
    g = buildGraph(board.hexes, board.harbors);
    if (cache.size > 50) cache.clear();
    cache.set(board.key, g);
  }
  return g;
}

/** Hex cells within distance n of the origin. */
export function hexRange(n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let q = -n; q <= n; q++)
    for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) out.push([q, r]);
  return out;
}
