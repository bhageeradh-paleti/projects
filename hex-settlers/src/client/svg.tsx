// SVG building blocks shared by the game board, the editor and map previews.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { CORNERS, DIRS, hexPx, sideEdge, vertexPx } from '../game/hex';
import { SYMBOLS, TILE_BOX } from './art';
import { isDrawn, isImage, look, player } from './theme';

export const S = 60; // hex size in svg units (centre to corner)

export const hexPoints = (q: number, r: number) => {
  const [cx, cy] = hexPx(q, r, S);
  return CORNERS.map(([dx, dy]) => `${cx + dx * S * 0.866},${cy + dy * S / 2}`).join(' ');
};

/** The drawings themselves. Put in the page once; everything else refers to them by id. */
export const ArtDefs = () => <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden dangerouslySetInnerHTML={{ __html: SYMBOLS }} />;

function SvgIcon({ id, y, size }: { id: string; y: number; size: number }) {
  const { icon } = look(id);
  const box = { x: -size / 2, y: y - size / 2, width: size, height: size };
  if (isImage(icon)) return <image href={icon} {...box} />;
  if (isDrawn(icon)) return <use href={`#art-${icon}`} {...box} />;
  return <text y={y} fontSize={size * 0.8} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="var(--on-card)">{icon}</text>;
}

export const pips = (n: number) => 6 - Math.abs(7 - n);

function NumberToken({ n }: { n: number | 'random' }) {
  const ink = n === 6 || n === 8 ? 'var(--hot)' : 'var(--on-card)';
  const k = n === 'random' ? 0 : pips(n);
  return (
    <g>
      <circle cy={16} r={17.5} fill="#0004" />
      <circle cy={14} r={17.5} fill="var(--card)" />
      <circle cy={14} r={15} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={1.2} />
      <text y={k ? 13 : 14} textAnchor="middle" dominantBaseline="central" fontSize={18} fontWeight={800} fill={ink}>{n === 'random' ? '?' : n}</text>
      {Array.from({ length: k }, (_, i) => <circle key={i} cx={(i - (k - 1) / 2) * 4.2} cy={24.5} r={1.5} fill={ink} />)}
    </g>
  );
}

export function HexTile({ q, r, terrain, number }: { q: number; r: number; terrain: string; number: number | 'random' | null }) {
  const [cx, cy] = hexPx(q, r, S);
  const { icon, color } = look(terrain);
  return (
    <g transform={`translate(${cx} ${cy})`}>
      <g className="tile" data-hex={`${q},${r}`}>
        {isDrawn(icon) ? <use href={`#art-${icon}`} x={TILE_BOX.x} y={TILE_BOX.y} width={TILE_BOX.w} height={TILE_BOX.h} /> : (
          <>
            <polygon points={CORNERS.map(([x, y]) => `${x * 46},${y * 26.5}`).join(' ')} fill={color} />
            {isImage(icon)
              ? <image href={icon} x={-46} y={-53} width={92} height={106} preserveAspectRatio="xMidYMid slice" clipPath="url(#art-clip)" />
              : <SvgIcon id={terrain} y={number === null ? 0 : -24} size={26} />}
          </>
        )}
        {number !== null && <NumberToken n={number} />}
      </g>
    </g>
  );
}

/** Surf and beach under the tiles. */
export function Island({ hexes }: { hexes: { q: number; r: number }[] }) {
  const land = hexes.map((h) => <polygon key={`${h.q},${h.r}`} points={hexPoints(h.q, h.r)} />);
  return (
    <g strokeLinejoin="round">
      <g stroke="var(--foam)" strokeWidth={44} fill="none" opacity={0.22}>{land}</g>
      <g stroke="var(--foam)" strokeWidth={26} fill="none" opacity={0.5}>{land}</g>
      <g stroke="var(--sand)" strokeWidth={16} fill="var(--sand)">{land}</g>
    </g>
  );
}

/** Small waves spread evenly over the sea; the ones under the island are hidden by it. */
export const Waves = ({ box }: { box: Box }) => (
  <>
    {Array.from({ length: 22 }, (_, i) => (
      <path key={i} className="wave" style={{ animationDelay: `-${(i * 1.7) % 7}s` }}
        d={`M${box.x + box.w * ((i * 0.618) % 1)} ${box.y + box.h * ((i + 0.5) / 22)}q7-7 14 0t14 0 14 0`} />
    ))}
  </>
);

/** A harbor: a boat off the coast with its trade on the sail, and a pier to each corner it serves. */
export function HarborMark({ q, r, side, kind, onClick }: { q: number; r: number; side: number; kind: string; onClick?: () => void }) {
  const [dq, dr] = DIRS[side];
  const [cx, cy] = hexPx(q, r, S);
  const [nx, ny] = hexPx(q + dq, r + dr, S);
  const x = cx + (nx - cx) * 0.95;
  const y = cy + (ny - cy) * 0.95;
  const generic = kind === '3:1' || kind === 'random';
  return (
    <g onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      {sideEdge(q, r, side).split('|').map((v) => {
        const d = `M${vertexPx(v, S)}L${x} ${y}`;
        return <g key={v}><path d={d} stroke="#5b3d26" strokeWidth={7} /><path d={d} stroke="#a87b4f" strokeWidth={4} strokeDasharray="4 2" /></g>;
      })}
      <g transform={`translate(${x} ${y})`}>
        <g className="boat" style={{ animationDelay: `${(-side * 1.1) - q * 0.4}s` }}>
          <path d="M-19 8H19L13 19H-13Z" fill="#7a4f30" stroke="#3b2515" strokeWidth={1.5} />
          <path d="M-18-28H18Q22-10 18 8H-18Q-22-10-18-28Z" fill="var(--card)" stroke="#3b2515" strokeWidth={1.5} />
          <text y={generic ? -9 : 1} textAnchor="middle" dominantBaseline="central" fontSize={generic ? 15 : 12} fontWeight={800} fill="var(--on-card)">
            {kind === 'random' ? '?:1' : generic ? '3:1' : '2:1'}
          </text>
          {!generic && <SvgIcon id={kind} y={-14} size={20} />}
        </g>
      </g>
    </g>
  );
}

export function Robber({ q, r }: { q: number; r: number }) {
  const [cx, cy] = hexPx(q, r, S);
  return (
    <g transform={`translate(${cx + 26} ${cy + 4})`} style={{ pointerEvents: 'none' }}>
      <g className="robber">
        <ellipse cy={15} rx={12} ry={4} fill="#0005" />
        <g fill="#2b2733" stroke="var(--halo)" strokeWidth={2}><path d="M-11 14Q-12-4 0-6 12-4 11 14Z" /><circle cy={-11} r={7.5} /></g>
        <path d="M-7-12H7" stroke="#e8574a" strokeWidth={3.5} />
      </g>
    </g>
  );
}

/** A player's shape. */
export const Mark = ({ pid, x = 0, y = 0, scale = 1 }: { pid: string; x?: number; y?: number; scale?: number }) => (
  <path d={player(pid).shape} transform={`translate(${x} ${y}) scale(${scale})`} fill={player(pid).on} />
);

const HOUSE = {
  village: { body: 'M-11 10V-2L0-13 11-2V10Z', roof: 'M-11-2L0-13 11-2Z', marks: [[0, 4]] },
  town: { body: 'M-16 12V-4L-8-12 0-4V-14L8-23 16-14V12Z', roof: 'M-16-4L-8-12 0-4ZM0-14L8-23 16-14Z', marks: [[8, -5], [-7, 4]] },
};
export function Building({ kind, at, pid }: { kind: 'village' | 'town'; at: string; pid: string }) {
  const [x, y] = vertexPx(at, S);
  const h = HOUSE[kind];
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="piece" data-spot={at} strokeLinejoin="round">
        <path d={h.body} fill="none" stroke="var(--halo)" strokeWidth={7} />
        <path d={h.body} fill={player(pid).color} stroke="var(--outline)" strokeWidth={3} />
        <path d={h.roof} fill="#0003" />
        {h.marks.map(([mx, my]) => <Mark key={mx} pid={pid} x={mx} y={my} />)}
      </g>
    </g>
  );
}

/** Part of the line between two points, leaving room at both ends for villages. */
export const edgePath = (a: number[], b: number[], gap = 0.2) => {
  const at = (t: number) => `${a[0] + (b[0] - a[0]) * t} ${a[1] + (b[1] - a[1]) * t}`;
  return `M${at(gap)}L${at(1 - gap)}`;
};
export function Road({ at, pid }: { at: string; pid: string }) {
  const [a, b] = at.split('|').map((v) => vertexPx(v, S));
  const d = edgePath(a, b);
  return (
    <g data-spot={at} fill="none" strokeLinecap="round">
      <path d={d} stroke="var(--halo)" strokeWidth={13} />
      <path d={d} stroke="var(--outline)" strokeWidth={10.5} />
      <path d={d} stroke={player(pid).color} strokeWidth={6.5} />
    </g>
  );
}

export function boundsOf(hexes: { q: number; r: number }[], pad = S * 2.3) {
  if (!hexes.length) return { x: -300, y: -300, w: 600, h: 600 };
  const pts = hexes.map((h) => hexPx(h.q, h.r, S));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

type Box = { x: number; y: number; w: number; h: number };

/** Wheel/drag pan-zoom for an <svg>. Drags longer than a few pixels swallow the click. */
export function usePanZoom(bounds: Box, canPan: (e: RPointerEvent) => boolean = () => true) {
  const [vb, setVb] = useState(bounds);
  const key = `${bounds.x},${bounds.y},${bounds.w},${bounds.h}`;
  useEffect(() => setVb(bounds), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; vb: Box; moved: boolean } | null>(null);
  const vbRef = useRef(vb);
  vbRef.current = vb;

  const scaleOf = (v: Box) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(v.w / r.width, v.h / r.height);
  };
  const zoom = (f: number, sx?: number, sy?: number) => setVb((v) => {
    const r = ref.current!.getBoundingClientRect();
    const sc = scaleOf(v);
    const px = sx === undefined ? v.x + v.w / 2 : v.x + (sx - r.left - (r.width - v.w / sc) / 2) * sc;
    const py = sy === undefined ? v.y + v.h / 2 : v.y + (sy - r.top - (r.height - v.h / sc) / 2) * sc;
    const w = Math.min(Math.max(v.w * f, bounds.w / 4), bounds.w * 3);
    const k = w / v.w;
    return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w, h: v.h * k };
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, e.clientX, e.clientY); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const handlers = {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      if (!canPan(e)) return;
      drag.current = { x: e.clientX, y: e.clientY, vb: vbRef.current, moved: false };
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 5) return;
      if (!d.moved) ref.current!.setPointerCapture(e.pointerId);
      d.moved = true;
      const sc = scaleOf(d.vb);
      setVb({ ...d.vb, x: d.vb.x - dx * sc, y: d.vb.y - dy * sc });
    },
    onPointerUp: () => { setTimeout(() => (drag.current = null)); },
    onClickCapture: (e: React.MouseEvent) => { if (drag.current?.moved) e.stopPropagation(); },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  return { ref, viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`, handlers, zoom, reset: () => setVb(bounds) };
}

const Glyph = ({ d }: { d: string }) => <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>;

export function ZoomControls({ zoom, reset }: { zoom: (f: number) => void; reset: () => void }): ReactNode {
  return (
    <div className="zoom-controls">
      <button aria-label="Zoom in" onClick={() => zoom(1 / 1.25)}><Glyph d="M8 2V14M2 8H14" /></button>
      <button aria-label="Zoom out" onClick={() => zoom(1.25)}><Glyph d="M2 8H14" /></button>
      <button aria-label="Fit board" onClick={reset}><Glyph d="M2 6V2H6M10 2H14V6M14 10V14H10M6 14H2V10" /></button>
    </div>
  );
}

/** Small read-only picture of a map (lobby). */
export function MapPreview({ map, height = 180 }: { map: { hexes: { q: number; r: number; terrain: string; number: number | 'random' | null }[]; harbors: { q: number; r: number; side: number; kind: string }[] }; height?: number }) {
  const b = useMemo(() => boundsOf(map.hexes), [map]);
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} style={{ height }} className="sea preview" role="img" aria-label="Map preview">
      <Island hexes={map.hexes} />
      {map.harbors.map((h, i) => <HarborMark key={i} {...h} />)}
      {map.hexes.map((h) => <HexTile key={`${h.q},${h.r}`} {...h} />)}
    </svg>
  );
}
