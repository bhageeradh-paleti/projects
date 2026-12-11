import { ActionIcon, Group, Text, Tooltip } from '@mantine/core';
import type { Bundle, ResourceDef } from '../game/types';
import { isImage, look } from './theme';

export function Icon({ id, size = 18 }: { id: string; size?: number }) {
  const { icon } = look(id);
  return isImage(icon)
    ? <img src={icon} alt="" width={size} height={size} style={{ verticalAlign: 'middle' }} />
    : <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden>{icon}</span>;
}

/** Resource chips, e.g. 🌲2 🧱1. */
export function BundleView({ bundle, resources, size = 16 }: { bundle: Bundle; resources: ResourceDef[]; size?: number }) {
  const items = resources.filter((r) => bundle[r.id] > 0);
  if (!items.length) return <Text span c="dimmed" size="sm">nothing</Text>;
  return (
    <Group gap={6} wrap="wrap" component="span">
      {items.map((r) => (
        <Tooltip key={r.id} label={r.name}>
          <span className="chip" style={{ borderColor: look(r.id).color }}>
            <Icon id={r.id} size={size} /> <b>{bundle[r.id]}</b>
          </span>
        </Tooltip>
      ))}
    </Group>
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
          <div key={r.id} className="picker-row" style={{ borderColor: look(r.id).color }}>
            <Icon id={r.id} size={22} />
            <Text size="sm" style={{ flex: 1 }}>{r.name}{max && <Text span c="dimmed" size="xs"> (have {cap})</Text>}</Text>
            <ActionIcon variant="light" aria-label={`Less ${r.name}`} disabled={n <= 0} onClick={() => onChange({ ...value, [r.id]: n - 1 })}>−</ActionIcon>
            <Text fw={700} w={22} ta="center">{n}</Text>
            <ActionIcon variant="light" aria-label={`More ${r.name}`} disabled={n >= cap || (total !== undefined && sum >= total)}
              onClick={() => onChange({ ...value, [r.id]: n + 1 })}>+</ActionIcon>
          </div>
        );
      })}
    </div>
  );
}

export const strip = (b: Bundle) => Object.fromEntries(Object.entries(b).filter(([, n]) => n > 0));
export const sumOf = (b: Bundle) => Object.values(b).reduce((s, n) => s + n, 0);
