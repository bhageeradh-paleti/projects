import { useMemo, useState } from 'react';
import { Alert, Badge, Button, FileButton, Group, NumberInput, ScrollArea, Select, Stack, Text, TextInput, Title, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { DIRS, hexId, hexRange, sideEdge, vertexPx } from '../game/hex';
import { autoHarbors, BUILTIN_MAPS, maxPlayers, validateMap } from '../game/maps';
import { PACKS } from '../game/packs';
import type { MapDef, NumberCell } from '../game/types';
import { loadSavedMaps, navigate, storeSavedMaps } from './api';
import { boundsOf, edgePath, HarborMark, HexTile, hexPoints, Island, Robber, S, usePanZoom, Waves, ZoomControls } from './svg';
import { Icon } from './ui';

type Tool =
  | { kind: 'terrain'; terrain: string }
  | { kind: 'number'; number: NumberCell }
  | { kind: 'harbor'; harbor: string }
  | { kind: 'robber' }
  | { kind: 'erase' };

const GRID = 6; // editable radius
const NUMBERS: NumberCell[] = ['random', 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, null];
const clone = (m: MapDef): MapDef => JSON.parse(JSON.stringify(m));
const shuffle = <T,>(a: T[]) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };

export function Editor() {
  const [packId, setPackId] = useState('base');
  const pk = PACKS[packId];
  const [map, setMap] = useState<MapDef>(() => ({ ...clone(BUILTIN_MAPS[1]), name: 'My island' }));
  const [tool, setTool] = useState<Tool>({ kind: 'terrain', terrain: pk.terrains[0].id });
  const [saved, setSaved] = useState(loadSavedMaps);
  const [painting, setPainting] = useState(false);
  const [harborCount, setHarborCount] = useState<number | string>(9);

  const produces = (t: string) => t === 'random' || !!pk.terrains.find((x) => x.id === t)?.produces;
  const land = useMemo(() => new Map(map.hexes.map((h) => [hexId(h.q, h.r), h])), [map]);
  const check = useMemo(() => validateMap(map, pk), [map, pk]);
  const gridBounds = useMemo(() => boundsOf(hexRange(GRID).map(([q, r]) => ({ q, r })), S), []);
  // pan with right/middle mouse so left-drag can paint
  const pz = usePanZoom(gridBounds, (e) => e.button !== 0);

  const update = (fn: (m: MapDef) => void) => setMap((m) => { const n = clone(m); fn(n); return n; });

  const applyAt = (q: number, r: number) => {
    const id = hexId(q, r);
    const h = land.get(id);
    if (tool.kind === 'terrain') {
      if (h?.terrain === tool.terrain) return;
      update((m) => {
        const x = m.hexes.find((y) => y.q === q && y.r === r);
        const number: NumberCell = produces(tool.terrain) ? (x?.number ?? 'random') : null;
        if (x) Object.assign(x, { terrain: tool.terrain, number });
        else m.hexes.push({ q, r, terrain: tool.terrain, number });
        // a new hex can make a neighbour's harbor inland
        m.harbors = m.harbors.filter((hb) => !(hb.q + DIRS[hb.side][0] === q && hb.r + DIRS[hb.side][1] === r));
      });
    } else if (tool.kind === 'erase' && h) {
      update((m) => {
        m.hexes = m.hexes.filter((y) => !(y.q === q && y.r === r));
        m.harbors = m.harbors.filter((hb) => !(hb.q === q && hb.r === r));
        if (m.robber?.q === q && m.robber?.r === r) delete m.robber;
      });
    } else if (tool.kind === 'number' && h) {
      if (!produces(h.terrain) && tool.number !== null) {
        notifications.show({ message: `${pk.terrains.find((t) => t.id === h.terrain)?.name} produces nothing, so it takes no number`, color: 'yellow' });
        return;
      }
      update((m) => { m.hexes.find((y) => y.q === q && y.r === r)!.number = tool.number; });
    } else if (tool.kind === 'robber' && h) {
      update((m) => { m.robber = { q, r }; });
    }
  };

  const coastEdges = useMemo(() => {
    const out: { q: number; r: number; side: number }[] = [];
    for (const h of map.hexes) DIRS.forEach(([dq, dr], side) => { if (!land.has(hexId(h.q + dq, h.r + dr))) out.push({ q: h.q, r: h.r, side }); });
    return out;
  }, [map, land]);

  const toggleHarbor = (q: number, r: number, side: number) => update((m) => {
    const i = m.harbors.findIndex((h) => sideEdge(h.q, h.r, h.side) === sideEdge(q, r, side));
    if (i >= 0 && (tool.kind === 'erase' || m.harbors[i].kind === (tool as { harbor: string }).harbor)) m.harbors.splice(i, 1);
    else if (tool.kind === 'harbor') {
      if (i >= 0) m.harbors[i].kind = tool.harbor;
      else m.harbors.push({ q, r, side, kind: tool.harbor });
    }
  });

  const saveMap = () => {
    const next = [...saved.filter((m) => m.name !== map.name), clone(map)];
    storeSavedMaps(next);
    setSaved(next);
    notifications.show({ message: `Saved "${map.name}" in this browser`, color: 'green' });
  };
  const exportMap = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${map.name.replace(/[^\w-]+/g, '_') || 'map'}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  const importMap = async (f: File | null) => {
    if (!f) return;
    try {
      const m = JSON.parse(await f.text());
      if (!Array.isArray(m?.hexes)) throw new Error('not a map');
      setMap({ name: String(m.name ?? f.name), hexes: m.hexes, harbors: Array.isArray(m.harbors) ? m.harbors : [], robber: m.robber, pool: m.pool });
      notifications.show({ message: 'Map imported', color: 'green' });
    } catch {
      notifications.show({ message: "That file isn't a map", color: 'red' });
    }
  };

  const tally = map.hexes.reduce<Record<string, number>>((acc, h) => ((acc[h.terrain] = (acc[h.terrain] ?? 0) + 1), acc), {});
  const toolBtn = (active: boolean, label: React.ReactNode, onClick: () => void, title: string) => (
    <Tooltip label={title} key={title}><button type="button" className={`tool ${active ? 'on' : ''}`} aria-label={title} aria-pressed={active} onClick={onClick}><span>{label}</span></button></Tooltip>
  );

  return (
    <div className="editor">
      <aside className="editor-tools">
        <ScrollArea h="100%" type="auto">
          <Stack p="md" gap="sm">
            <Group justify="space-between"><Title order={3}>Map editor</Title><Button size="compact-sm" variant="subtle" onClick={() => navigate('/')}>Home</Button></Group>
            <TextInput label="Map name" value={map.name} maxLength={60} onChange={(e) => { const v = e.currentTarget.value; setMap((m) => ({ ...m, name: v })); }} />
            <Select label="Pack (for terrains)" value={packId} allowDeselect={false} onChange={(v) => setPackId(v!)} data={Object.values(PACKS).map((p) => ({ value: p.id, label: p.name }))} />

            <Text fw={600} size="sm">Terrain brush</Text>
            <Group gap={6}>
              {[...pk.terrains.map((t) => ({ id: t.id, name: t.name })), { id: 'random', name: 'Random terrain' }].map((t) =>
                toolBtn(tool.kind === 'terrain' && tool.terrain === t.id, <Icon id={t.id} size={36} />, () => setTool({ kind: 'terrain', terrain: t.id }), t.name))}
              {toolBtn(tool.kind === 'erase', <Icon id="eraser" size={30} />, () => setTool({ kind: 'erase' }), 'Erase (hexes and harbors)')}
            </Group>
            <Text fw={600} size="sm">Number tokens</Text>
            <Group gap={6}>
              {NUMBERS.map((n) => toolBtn(tool.kind === 'number' && tool.number === n,
                n === null ? '∅' : n === 'random' ? '?' : n,
                () => setTool({ kind: 'number', number: n }), n === null ? 'No number' : n === 'random' ? 'Random number' : `Number ${n}`))}
            </Group>
            <Text fw={600} size="sm">Harbors <Text span size="xs" c="dimmed">(click a coast edge)</Text></Text>
            <Group gap={6}>
              {['3:1', 'random', ...pk.resources.map((r) => r.id)].map((k) => toolBtn(tool.kind === 'harbor' && tool.harbor === k,
                k === '3:1' ? '3:1' : k === 'random' ? '?:1' : <><Icon id={k} size={26} />2:1</>, () => setTool({ kind: 'harbor', harbor: k }),
                k === '3:1' ? 'Any resource 3:1' : k === 'random' ? 'Random harbor' : `${pk.resources.find((r) => r.id === k)?.name} 2:1`))}
            </Group>
            <Group gap={6} align="flex-end">
              <NumberInput size="xs" w={90} label="Auto harbors" min={0} max={30} value={harborCount} onChange={setHarborCount} />
              <Button size="xs" variant="light" onClick={() => update((m) => { m.harbors = autoHarbors(m.hexes, Number(harborCount)); })}>Place</Button>
              <Button size="xs" variant="subtle" onClick={() => update((m) => { m.harbors = []; })}>Clear</Button>
            </Group>
            {toolBtn(tool.kind === 'robber', <><Icon id="bandit" size={26} />Bandit start</>, () => setTool({ kind: 'robber' }), 'Where the bandit starts (default: first desert)')}

            <Text fw={600} size="sm">Shuffle</Text>
            <Group gap={6}>
              <Button size="xs" variant="light" onClick={() => update((m) => {
                const ts = shuffle(m.hexes.map((h) => h.terrain));
                m.hexes.forEach((h, i) => { h.terrain = ts[i]; if (!produces(h.terrain)) h.number = null; else if (h.number === null) h.number = 'random'; });
              })}>Terrains</Button>
              <Button size="xs" variant="light" onClick={() => update((m) => {
                const prod = m.hexes.filter((h) => produces(h.terrain));
                const ns = shuffle(prod.map((h) => h.number));
                prod.forEach((h, i) => (h.number = ns[i]));
              })}>Numbers</Button>
              <Button size="xs" variant="light" onClick={() => update((m) => { m.hexes.forEach((h) => { h.terrain = 'random'; h.number = 'random'; }); m.harbors.forEach((h) => (h.kind = 'random')); })}>All random</Button>
            </Group>

            <Text fw={600} size="sm">Start from</Text>
            <Group gap={6}>
              {BUILTIN_MAPS.map((m) => <Button key={m.name} size="xs" variant="light" onClick={() => setMap({ ...clone(m), name: `${m.name} copy` })}>{m.name}</Button>)}
              <Button size="xs" variant="light" onClick={() => setMap({ name: 'Blank', hexes: [], harbors: [] })}>Blank</Button>
            </Group>

            <Group gap={6} mt="xs">
              <Button variant="light" onClick={saveMap} disabled={!map.name.trim()}>Save</Button>
              <Button variant="light" onClick={exportMap}>Export</Button>
              <FileButton onChange={importMap} accept="application/json,.json">{(props) => <Button variant="light" {...props}>Import</Button>}</FileButton>
            </Group>
            <Button disabled={check.errors.length > 0} onClick={() => { saveMap(); sessionStorage.setItem('hexsettlers.pick', map.name); navigate('/'); }}>
              Play this map
            </Button>

            {saved.length > 0 && (
              <>
                <Text fw={600} size="sm">Saved in this browser</Text>
                {saved.map((m) => (
                  <Group key={m.name} justify="space-between" gap={4}>
                    <Text size="sm" truncate style={{ flex: 1 }}>{m.name}</Text>
                    <Button size="compact-xs" variant="light" onClick={() => setMap(clone(m))}>Load</Button>
                    <Button size="compact-xs" variant="subtle" color="red" onClick={() => { const n = saved.filter((x) => x !== m); storeSavedMaps(n); setSaved(n); }}>Delete</Button>
                  </Group>
                ))}
              </>
            )}
          </Stack>
        </ScrollArea>
      </aside>

      <main className="editor-canvas">
        <svg ref={pz.ref} viewBox={pz.viewBox} className="board sea" {...pz.handlers}
          onPointerDown={(e) => { pz.handlers.onPointerDown(e); if (e.button === 0) setPainting(true); }}
          onPointerUp={() => { pz.handlers.onPointerUp(); setPainting(false); }}
          onPointerLeave={() => setPainting(false)}>
          <Waves box={gridBounds} />
          <Island hexes={map.hexes} />
          {hexRange(GRID).map(([q, r]) => {
            const h = land.get(hexId(q, r));
            const paint = () => applyAt(q, r);
            return (
              <g key={`${q},${r}`} onPointerDown={(e) => e.button === 0 && paint()} onPointerEnter={() => painting && (tool.kind === 'terrain' || tool.kind === 'erase') && paint()} style={{ cursor: 'pointer' }}>
                {h ? <HexTile q={q} r={r} terrain={h.terrain} number={h.number} /> : <polygon points={hexPoints(q, r)} className="ghost" />}
              </g>
            );
          })}
          {map.harbors.map((h, i) => <HarborMark key={i} {...h} onClick={tool.kind === 'erase' ? () => toggleHarbor(h.q, h.r, h.side) : undefined} />)}
          {(map.robber ?? (map.hexes.find((h) => !produces(h.terrain)))) && (() => { const rb = map.robber ?? map.hexes.find((h) => !produces(h.terrain))!; return <Robber q={rb.q} r={rb.r} />; })()}
          {tool.kind === 'harbor' && coastEdges.map(({ q, r, side }) => {
            const [a, b] = sideEdge(q, r, side).split('|').map((v) => vertexPx(v, S));
            return (
              <g key={`${q},${r},${side}`} className="target-edge" style={{ ['--c' as string]: 'var(--card)' }} onClick={() => toggleHarbor(q, r, side)}>
                <path d={edgePath(a, b, 0.1)} className="hit" />
                <path d={edgePath(a, b)} className="rim" />
                <path d={edgePath(a, b)} className="mark" />
              </g>
            );
          })}
        </svg>
        <ZoomControls zoom={pz.zoom} reset={pz.reset} />
        <div className="editor-status">
          <Group gap={6} wrap="wrap">
            <Badge variant="default" size="lg">{map.hexes.length} hexes</Badge>
            <Badge variant="default" size="lg">{map.harbors.length} harbors</Badge>
            <Badge variant="default" size="lg">{maxPlayers(map) < 2 ? 'too small to play' : `up to ${maxPlayers(map)} players`}</Badge>
            {Object.entries(tally).map(([t, n]) => <Badge key={t} variant="default" size="lg" leftSection={<Icon id={t} size={18} />}>{n}</Badge>)}
          </Group>
          {check.errors.map((e) => <Alert key={e} color="red" p={6} mt={6}>{e}</Alert>)}
          {check.warnings.slice(0, 4).map((w) => <Alert key={w} color="yellow" p={6} mt={6}>{w}</Alert>)}
          {!check.errors.length && <Text size="sm" c="dimmed" mt={4}>Ready to play. "?" cells are dealt at random from the pack's tile set when a game starts. Right-drag to pan, scroll to zoom.</Text>}
        </div>
      </main>
    </div>
  );
}

