// SVG building blocks shared by the game board, the editor and map previews.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { CORNERS, DIRS, hexPx, sideEdge, vertexPx } from '../game/hex';
import { isImage, look } from './theme';

export const S = 60; // hex size in svg units (centre to corner)

export const hexPoints = (q: number, r: number) => {
  const [cx, cy] = hexPx(q, r, S);
  return CORNERS.map(([dx, dy]) => `${cx + dx * S * 0.866},${cy + dy * S / 2}`).join(' ');
};

export function SvgIcon({ icon, x, y, size }: { icon: string; x: number; y: number; size: number }) {
  if (isImage(icon)) return <image href={icon} x={x - size / 2} y={y - size / 2} width={size} height={size} />;
  return <text x={x} y={y} fontSize={size} textAnchor="middle" dominantBaseline="central" style={{ pointerEvents: 'none' }}>{icon}</text>;
}

export const pips = (n: number) => 6 - Math.abs(7 - n);

export function HexTile({ q, r, terrain, number, dim }: { q: number; r: number; terrain: string; number: number | 'random' | null; dim?: boolean }) {
  const [cx, cy] = hexPx(q, r, S);
  const l = look(terrain);
  const hot = number === 6 || number === 8;
  return (
    <g opacity={dim ? 0.45 : 1}>
      <polygon points={hexPoints(q, r)} fill={l.color} stroke="#5d4a2f" strokeWidth={2} strokeLinejoin="round" />
      <SvgIcon icon={l.icon} x={cx} y={cy - (number !== null ? 26 : 0)} size={number !== null ? 20 : 30} />
      {number !== null && (
        <g style={{ pointerEvents: 'none' }}>
          <circle cx={cx} cy={cy + 6} r={17} fill="#fdf6e3" stroke="#8a7350" strokeWidth={1.5} />
          <text x={cx} y={cy + 4} textAnchor="middle" dominantBaseline="central" fontWeight={700} fontSize={number === 'random' ? 15 : 16} fill={hot ? '#c62828' : '#3b2f1e'}>
            {number === 'random' ? '?' : number}
          </text>
          {typeof number === 'number' && (
            <text x={cx} y={cy + 17} textAnchor="middle" dominantBaseline="central" fontSize={7} fill={hot ? '#c62828' : '#3b2f1e'}>
              {'•'.repeat(pips(number))}
            </text>
          )}
        </g>
      )}
    </g>
  );
}

/** Harbor marker drawn just off the coast, with two dock lines to the edge's corners. */
export function HarborMark({ q, r, side, kind, onClick }: { q: number; r: number; side: number; kind: string; onClick?: () => void }) {
  const [a, b] = sideEdge(q, r, side).split('|').map((v) => vertexPx(v, S));
  const [dq, dr] = DIRS[side];
  const [cx, cy] = hexPx(q, r, S);
  const [nx, ny] = hexPx(q + dq, r + dr, S);
  const mx = cx + (nx - cx) * 0.78;
  const my = cy + (ny - cy) * 0.78;
  const generic = kind === '3:1' || kind === 'random';
  return (
    <g onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      <line x1={a[0]} y1={a[1]} x2={mx} y2={my} stroke="#6d5534" strokeWidth={3} />
      <line x1={b[0]} y1={b[1]} x2={mx} y2={my} stroke="#6d5534" strokeWidth={3} />
      <circle cx={mx} cy={my} r={15} fill="#fffaf0" stroke="#6d5534" strokeWidth={2} />
      {generic ? (
        <text x={mx} y={my} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={700}>{kind === 'random' ? '?:1' : '3:1'}</text>
      ) : (
        <>
          <SvgIcon icon={look(kind).icon} x={mx} y={my - 4} size={12} />
          <text x={mx} y={my + 8} textAnchor="middle" dominantBaseline="central" fontSize={7} fontWeight={700}>2:1</text>
        </>
      )}
    </g>
  );
}

export function Robber({ q, r }: { q: number; r: number }) {
  const [cx, cy] = hexPx(q, r, S);
  const x = cx + 24;
  const y = cy + 2;
  return (
    <g style={{ pointerEvents: 'none' }} className="robber">
      <ellipse cx={x} cy={y + 14} rx={10} ry={4} fill="#0006" />
      <path d={`M${x - 8},${y + 14} Q${x - 9},${y - 2} ${x},${y - 4} Q${x + 9},${y - 2} ${x + 8},${y + 14} Z`} fill="#37323e" stroke="#111" />
      <circle cx={x} cy={y - 9} r={6} fill="#37323e" stroke="#111" />
    </g>
  );
}

export function Village({ x, y, color }: { x: number; y: number; color: string }) {
  return <path d={`M${x - 9},${y + 8} V${y - 2} L${x},${y - 11} L${x + 9},${y - 2} V${y + 8} Z`} fill={color} stroke="#1b1b1b" strokeWidth={2} strokeLinejoin="round" />;
}

export function Town({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <path d={`M${x - 14},${y + 10} V${y - 2} L${x - 7},${y - 9} L${x},${y - 2} V${y - 6} H${x + 3} V${y - 16} L${x + 8},${y - 21} L${x + 13},${y - 16} V${y + 10} Z`}
      fill={color} stroke="#1b1b1b" strokeWidth={2} strokeLinejoin="round" />
  );
}

export function boundsOf(hexes: { q: number; r: number }[], pad = S * 1.4) {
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

export function ZoomControls({ zoom, reset }: { zoom: (f: number) => void; reset: () => void }): ReactNode {
  return (
    <div className="zoom-controls">
      <button aria-label="Zoom in" onClick={() => zoom(1 / 1.25)}>＋</button>
      <button aria-label="Zoom out" onClick={() => zoom(1.25)}>－</button>
      <button aria-label="Fit board" onClick={reset}>⤢</button>
    </div>
  );
}

/** Small read-only picture of a map (lobby). */
export function MapPreview({ map, height = 180 }: { map: { hexes: { q: number; r: number; terrain: string; number: number | 'random' | null }[]; harbors: { q: number; r: number; side: number; kind: string }[] }; height?: number }) {
  const b = useMemo(() => boundsOf(map.hexes), [map]);
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} style={{ width: '100%', height }} className="sea">
      {map.hexes.map((h) => <HexTile key={`${h.q},${h.r}`} {...h} />)}
      {map.harbors.map((h, i) => <HarborMark key={i} {...h} />)}
    </svg>
  );
}
