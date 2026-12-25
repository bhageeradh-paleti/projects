import { ActionIcon, Group, Text, Tooltip } from '@mantine/core';
import type { Bundle, GameState, PID, ResourceDef } from '../game/types';
import { Mark } from './svg';
import { isDrawn, isImage, look, player } from './theme';

/** The picture for an id: a drawing, an image file, or a letter if a custom pack has neither. */
export function Icon({ id, size = 24 }: { id: string; size?: number }) {
  const { icon } = look(id);
  if (isImage(icon)) return <img className="art" src={icon} alt="" width={size} height={size} />;
  if (isDrawn(icon)) return <svg className="art" width={size} height={size} aria-hidden><use href={`#art-${icon}`} /></svg>;
  return <span className="art" style={{ width: size, fontSize: size * 0.7, fontWeight: 800, lineHeight: `${size}px`, textAlign: 'center' }} aria-hidden>{icon}</span>;
}

/** A player's colour and shape. */
export const Dot = ({ pid, size = 18 }: { pid: PID; size?: number }) => (
  <svg className="art" width={size} height={size} viewBox="-9 -9 18 18" aria-hidden>
    <circle r={7.6} fill={player(pid).color} stroke="var(--outline)" strokeWidth={1.4} />
    <Mark pid={pid} />
  </svg>
);

export const teamName = (G: GameState, pid: PID) => 'ABCD'[G.teams![pid]];
/** The letter of a player's team, if there are teams. */
export const TeamTag = ({ G, pid }: { G: GameState; pid: PID }) => (G.teams ? <span className="team-tag" role="img" aria-label={`Team ${teamName(G, pid)}`}>{teamName(G, pid)}</span> : null);

/** An id's picture on its card colour. */
export const Swatch = ({ id, size = 26 }: { id: string; size?: number }) => (
  <span className="swatch" style={{ ['--r' as string]: look(id).color, width: size, height: size }}><Icon id={id} size={size * 0.86} /></span>
);

/** Resource amounts, e.g. for a cost or an offer. */
export function BundleView({ bundle, resources }: { bundle: Bundle; resources: ResourceDef[] }) {
  const items = resources.filter((r) => bundle[r.id] > 0);
  if (!items.length) return <Text span c="dimmed" size="sm">nothing</Text>;
  return (
    <Group gap={6} wrap="wrap" component="span">
      {items.map((r) => (
        <Tooltip key={r.id} label={r.name}>
          <span className="chip" role="img" aria-label={`${bundle[r.id]} ${r.name}`}><Swatch id={r.id} size={22} /><b>{bundle[r.id]}</b></span>
        </Tooltip>
      ))}
    </Group>
  );
}

/** Choose one resource. `note` adds a line under the name. */
export function ResourcePick({ value, onChange, resources, off, note }: {
  value: string | null; onChange: (id: string) => void; resources: ResourceDef[]; off?: (id: string) => boolean; note?: (id: string) => string;
}) {
  return (
    <div className="pick">
      {resources.map((r) => (
        <button key={r.id} type="button" className={`tool ${value === r.id ? 'on' : ''}`} aria-pressed={value === r.id} disabled={off?.(r.id)} onClick={() => onChange(r.id)}>
          <Swatch id={r.id} size={42} />{r.name}{note && <small>{note(r.id)}</small>}
        </button>
      ))}
    </div>
  );
}

/** +/- steppers per resource. */
export function BundlePicker({ value, onChange, resources, max, total }: {
  value: Bundle; onChange: (b: Bundle) => void; resources: ResourceDef[]; max?: Bundle; total?: number;
}) {
  const sum = Object.values(value).reduce((s, n) => s + n, 0);
  return (
    <div className="picker">
      {resources.map((r) => {
        const n = value[r.id] ?? 0;
        const cap = max ? (max[r.id] ?? 0) : 99;
        return (
          <div key={r.id} className="picker-row">
            <Swatch id={r.id} size={38} />
            <Text size="sm" style={{ flex: 1 }}>{r.name}{max && <Text span c="dimmed" size="xs"> (have {cap})</Text>}</Text>
            <ActionIcon variant="default" size={36} aria-label={`Less ${r.name}`} disabled={n <= 0} onClick={() => onChange({ ...value, [r.id]: n - 1 })}>−</ActionIcon>
            <Text fw={700} w={22} ta="center">{n}</Text>
            <ActionIcon variant="default" size={36} aria-label={`More ${r.name}`} disabled={n >= cap || (total !== undefined && sum >= total)}
              onClick={() => onChange({ ...value, [r.id]: n + 1 })}>+</ActionIcon>
          </div>
        );
      })}
    </div>
  );
}

export const strip = (b: Bundle) => Object.fromEntries(Object.entries(b).filter(([, n]) => n > 0));
export const sumOf = (b: Bundle) => Object.values(b).reduce((s, n) => s + n, 0);
