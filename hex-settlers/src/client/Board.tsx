import { useMemo } from 'react';
import { graphOf, parseHex, vertexPx } from '../game/hex';
import type { GameState } from '../game/types';
import { boundsOf, HarborMark, HexTile, hexPoints, Robber, S, Town, usePanZoom, Village, ZoomControls } from './svg';
import { playerColor } from './theme';

export interface Targets { vertices?: string[]; edges?: string[]; hexes?: string[] }

export function Board({ G, targets, onVertex, onEdge, onHex, color }: {
  G: GameState;
  targets: Targets;
  onVertex?: (v: string) => void;
  onEdge?: (e: string) => void;
  onHex?: (h: string) => void;
  color: string; // colour of the player who's choosing
}) {
  const g = graphOf(G.board);
  const bounds = useMemo(() => boundsOf(G.board.hexes), [G.board.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const pz = usePanZoom(bounds);
  const [rq, rr] = parseHex(G.robber);
  const lastDice = G.dice ? G.dice[0] + G.dice[1] : null;

  return (
    <div className="board-wrap">
      <svg ref={pz.ref} viewBox={pz.viewBox} className="board sea" {...pz.handlers} role="img" aria-label="Game board">
        {G.board.hexes.map((h) => (
          <g key={h.id} className={lastDice && h.number === lastDice && G.step !== 'roll' ? 'hex-hit' : undefined}>
            <HexTile q={h.q} r={h.r} terrain={h.terrain} number={h.number} />
          </g>
        ))}
        {G.board.harbors.map((h, i) => <HarborMark key={i} {...h} />)}
        <Robber q={rq} r={rr} />

        {Object.entries(G.roads).map(([e, owner]) => {
          const [a, b] = [g.edges[e].a, g.edges[e].b].map((v) => vertexPx(v, S));
          return (
            <g key={e}>
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#1b1b1b" strokeWidth={11} strokeLinecap="round" />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={playerColor(owner)} strokeWidth={7} strokeLinecap="round" />
            </g>
          );
        })}
        {Object.entries(G.buildings).map(([v, b]) => {
          const [x, y] = vertexPx(v, S);
          return b.kind === 'town' ? <Town key={v} x={x} y={y} color={playerColor(b.owner)} /> : <Village key={v} x={x} y={y} color={playerColor(b.owner)} />;
        })}

        {/* clickable targets on top */}
        {targets.hexes?.map((id) => {
          const [q, r] = parseHex(id);
          return <polygon key={id} points={hexPoints(q, r)} className="target-hex" onClick={() => onHex?.(id)} />;
        })}
        {targets.edges?.map((e) => {
          const [a, b] = [g.edges[e].a, g.edges[e].b].map((v) => vertexPx(v, S));
          return (
            <g key={e} className="target-edge" onClick={() => onEdge?.(e)} style={{ ['--c' as string]: color }}>
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="hit" />
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="mark" />
            </g>
          );
        })}
        {targets.vertices?.map((v) => {
          const [x, y] = vertexPx(v, S);
          return (
            <g key={v} className="target-vertex" onClick={() => onVertex?.(v)} style={{ ['--c' as string]: color }}>
              <circle cx={x} cy={y} r={16} className="hit" />
              <circle cx={x} cy={y} r={8} className="mark" />
            </g>
          );
        })}
      </svg>
      <ZoomControls zoom={pz.zoom} reset={pz.reset} />
    </div>
  );
}

