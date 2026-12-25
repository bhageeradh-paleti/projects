import { useMemo } from 'react';
import { graphOf, parseHex, vertexPx } from '../game/hex';
import type { GameState } from '../game/types';
import { boundsOf, Building, edgePath, HarborMark, HexTile, hexPoints, Island, Road, Robber, S, usePanZoom, Waves, ZoomControls } from './svg';

export interface Targets { vertices?: string[]; good?: string[]; edges?: string[]; hexes?: string[] }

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
  // the board itself only changes when a hidden tile is uncovered, so other moves don't redraw it
  const covered = G.board.hexes.filter((h) => h.terrain === 'hidden').length;
  const scenery = useMemo(() => (
    <>
      <Waves box={bounds} />
      <Island hexes={G.board.hexes} />
      {G.board.harbors.map((h, i) => <HarborMark key={i} {...h} />)}
      {G.board.hexes.map((h) => <HexTile key={h.id} q={h.q} r={h.r} terrain={h.terrain} number={h.number} />)}
    </>
  ), [bounds, covered]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="board-wrap">
      <svg ref={pz.ref} viewBox={pz.viewBox} className={`board sea ${G.board.hexes.length > 31 ? 'big' : ''}`} {...pz.handlers} role="group" aria-label="Game board">
        {scenery}
        {Object.entries(G.roads).map(([e, owner]) => <Road key={e} at={e} pid={owner} />)}
        {Object.entries(G.buildings).map(([v, b]) => <Building key={v} kind={b.kind} at={v} pid={b.owner} />)}
        <g data-fx />
        <Robber q={rq} r={rr} />

        {/* clickable targets on top */}
        {targets.hexes?.map((id) => {
          const [q, r] = parseHex(id);
          return <polygon key={id} points={hexPoints(q, r)} className="target-hex" onClick={() => onHex?.(id)} />;
        })}
        {targets.edges?.map((e) => {
          const [a, b] = [g.edges[e].a, g.edges[e].b].map((v) => vertexPx(v, S));
          return (
            <g key={e} className="target-edge" onClick={() => onEdge?.(e)} style={{ ['--c' as string]: color }}>
              <path d={edgePath(a, b, 0.1)} className="hit" />
              <path d={edgePath(a, b, 0.24)} className="rim" />
              <path d={edgePath(a, b, 0.24)} className="mark" />
            </g>
          );
        })}
        {targets.vertices?.map((v) => {
          const [x, y] = vertexPx(v, S);
          return (
            <g key={v} className="target-vertex" onClick={() => onVertex?.(v)} style={{ ['--c' as string]: color }}>
              <circle cx={x} cy={y} r={18} className="hit" />
              {targets.good?.includes(v) && <circle cx={x} cy={y} r={16} className="good" />}
              <circle cx={x} cy={y} r={9} className="mark" />
            </g>
          );
        })}
      </svg>
      <ZoomControls zoom={pz.zoom} reset={pz.reset} />
    </div>
  );
}
