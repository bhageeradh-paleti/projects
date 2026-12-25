import { useMemo, useState } from 'react';
import { Alert, Anchor, Button, Card, Group, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { GAME_NAME } from '../game/game';
import { hexId } from '../game/hex';
import { BUILTIN_MAPS, inlandHexes, isRoomy, mapFor, MAX_PLAYERS, roomError, validateMap } from '../game/maps';
import { PACKS } from '../game/packs';
import { canTeam, maxTarget, SPARED_VP, standardRules, standardTarget } from '../game/rules';
import type { HouseRules } from '../game/types';
import { loadSavedMaps, lobby, navigate, rememberedName, rememberName, setSeat } from './api';
import { Guide, useHints } from './Guide';
import { MapPreview } from './svg';
import { Icon } from './ui';

const WAYS: (keyof HouseRules)[] = ['rounds', 'hiddenMap', 'teams']; // shown apart from the house rules

export function Home() {
  const saved = useMemo(loadSavedMaps, []);
  const maps = [...BUILTIN_MAPS.map((m) => ({ group: 'Built-in', m })), ...saved.map((m) => ({ group: 'My maps', m }))];
  const [packId, setPackId] = useState('base');
  const [picked, setPicked] = useState<string | null>(() => {
    const pick = sessionStorage.getItem('hexsettlers.pick');
    sessionStorage.removeItem('hexsettlers.pick');
    const i = maps.findIndex((x) => x.group === 'My maps' && x.m.name === pick);
    return i >= 0 ? String(i) : null;
  });
  const [players, setPlayers] = useState('3');
  const [rules, setRules] = useState<Partial<HouseRules>>({}); // only what was changed
  const [vp, setVp] = useState<number | string | null>(null); // null = the standard target
  const [name, setName] = useState(rememberedName());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const hints = useHints();

  const n = Number(players);
  const mapIdx = picked ?? String(n > 4 || rules.hiddenMap ? mapFor(n, rules.hiddenMap) : 0); // bigger tables and hidden maps start on a bigger map
  const map = maps[Number(mapIdx)]?.m ?? BUILTIN_MAPS[0];
  const errors = validateMap(map, PACKS[packId]).errors;
  if (!errors.length) errors.push(...[roomError(map, n)].filter((e) => e !== undefined));
  const standard = { ...standardRules(PACKS[packId]), buildBetween: n > 4 };
  const house = { ...standard, ...rules, teams: !!rules.teams && canTeam(n) };
  const target = Math.min(Number(vp ?? standardTarget(PACKS[packId], house.teams)), maxTarget(house.teams));
  const changed = (Object.keys(standard) as (keyof HouseRules)[]).filter((k) => !WAYS.includes(k) && house[k] !== standard[k]).length;
  const rule = <K extends keyof HouseRules>(k: K) => (v: HouseRules[K]) => setRules((r) => ({ ...r, [k]: v }));

  // what a hidden map would cover: the middle but the Bandit's tile, if the map says where that is
  const barren = (t: string) => PACKS[packId].terrains.some((x) => x.id === t && !x.produces);
  const bandit = map.robber ?? map.hexes.find((h) => barren(h.terrain));
  const inland = useMemo(() => inlandHexes(map.hexes).filter((id) => !bandit || id !== hexId(bandit.q, bandit.r)), [map, packId]); // eslint-disable-line react-hooks/exhaustive-deps
  const pictured = useMemo(() => (house.hiddenMap ? { ...map, hexes: map.hexes.map((h) => (inland.includes(hexId(h.q, h.r)) ? { ...h, terrain: 'hidden', number: null } : h)) } : map), [map, inland, house.hiddenMap]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { matchID } = await lobby.createMatch(GAME_NAME, {
        numPlayers: Number(players),
        unlisted: true,
        setupData: { packId, map, vpTarget: target, rules: house },
      });
      const res = await lobby.joinMatch(GAME_NAME, matchID, { playerID: '0', playerName: name.trim() });
      rememberName(name.trim());
      setSeat(matchID, { playerID: res.playerID, credentials: res.playerCredentials });
      navigate(`/game/${matchID}`);
    } catch (e) {
      setError(`Couldn't create the game. Is the server running? (${e instanceof Error ? e.message : e})`);
    } finally {
      setBusy(false);
    }
  };

  const join = () => {
    const id = code.trim().match(/game\/([\w-]+)/)?.[1] ?? code.trim();
    if (id) navigate(`/game/${id}`);
  };

  return (
    <div className="home">
      <Stack maw={980} mx="auto" p="lg" gap="lg">
        <Group justify="space-between" align="flex-end">
          <div>
            <Title className="logo"><Icon id="logo" size={56} />Hex Settlers</Title>
            <Text c="dimmed">Build, trade and settle a hex island with friends, each on your own device.</Text>
          </div>
          <Group gap="xs">
            <Button variant="light" leftSection={<Icon id="hint" size={26} />} onClick={() => setGuide(true)}>How to play</Button>
            <Button variant="light" leftSection={<Icon id="map" size={26} />} onClick={() => navigate('/editor')}>Map editor</Button>
          </Group>
        </Group>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          <Card withBorder padding="lg">
            <Stack>
              <Title order={3}>New game</Title>
              <TextInput label="Your name" value={name} maxLength={20} onChange={(e) => setName(e.currentTarget.value)} />
              <Select label="Content pack" value={packId} allowDeselect={false}
                onChange={(v) => { setPackId(v!); setVp(null); }}
                data={Object.values(PACKS).map((p) => ({ value: p.id, label: p.name }))} />
              <Text size="sm" c="dimmed" mt={-8}>{PACKS[packId].description}</Text>
              <Select label="Map" value={mapIdx} allowDeselect={false} onChange={(v) => setPicked(v)}
                data={['Built-in', 'My maps'].map((group) => ({
                  group,
                  items: maps.map((x, i) => ({ x, i })).filter(({ x }) => x.group === group).map(({ x, i }) => ({ value: String(i), label: x.m.name })),
                })).filter((g) => g.items.length)} />
              {!errors.length && !isRoomy(map, n) && <Text size="sm" c="lamp" mt={-8}>Tight for {n} players. {BUILTIN_MAPS[mapFor(n)].name} gives everyone more room.</Text>}
              {!errors.length && house.hiddenMap && inland.length < 3 && <Text size="sm" c="lamp" mt={-8}>Too small for a hidden map: {inland.length ? 'hardly anything' : 'nothing'} would be hidden. Try {BUILTIN_MAPS[mapFor(n, true)].name}.</Text>}
              <div>
                <Text size="sm" fw={500} mb={4}>Players</Text>
                <SegmentedControl fullWidth value={players} onChange={setPlayers} data={Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => String(i + 2))} />
              </div>
              <NumberInput label={house.teams ? 'Points to win, both partners together' : 'Points to win'} value={target} onChange={setVp} min={3} max={maxTarget(house.teams)} />
              <fieldset className="ways">
                <legend>Ways to play</legend>
                <Select label="The game ends" allowDeselect={false} value={String(house.rounds)} onChange={(v) => rule('rounds')(Number(v))}
                  data={[{ value: '0', label: 'When someone reaches the points' }, ...[8, 12, 16, 20].map((r) => ({ value: String(r), label: `After ${r} rounds at the latest` }))]}
                  description={house.rounds ? 'Then the most points win. Everyone gets the same number of turns.' : undefined} />
                <Switch label="Hidden map" checked={house.hiddenMap} onChange={(e) => rule('hiddenMap')(e.currentTarget.checked)}
                  description="Only the two outer rings of tiles are open. Reach a hidden tile with a road to uncover it and take a card from it." />
                <Switch label="Teams of two" checked={house.teams} disabled={!canTeam(n)} onChange={(e) => { rule('teams')(e.currentTarget.checked); setVp(null); }}
                  description={canTeam(n) ? "Partners add up their points and see each other's cards. Pick partners in the waiting room." : 'For 4, 6 or 8 players.'} />
              </fieldset>
              <details className="costs house">
                <summary>House rules <Text span size="sm" c="dimmed">{changed ? `${changed} changed` : 'standard'}</Text></summary>
                <Stack gap="sm" mt="xs">
                  <Select label="Time per turn" allowDeselect={false} value={String(house.turnSeconds)} onChange={(v) => rule('turnSeconds')(Number(v))}
                    description="When it runs out the turn ends, so nobody waits forever."
                    data={[{ value: '0', label: 'No limit' }, { value: '60', label: '1 minute (standard)' }, { value: '90', label: '1½ minutes' }, { value: '120', label: '2 minutes' }, { value: '180', label: '3 minutes' }]} />
                  <Select label="When a 7 is rolled, discard half if you hold more than" allowDeselect={false} value={String(house.discardLimit)} onChange={(v) => rule('discardLimit')(Number(v))}
                    data={[...new Set([standard.discardLimit, 7, 9, 12])].sort((a, b) => a - b).map((v) => ({ value: String(v), label: `${v} cards${v === standard.discardLimit ? ' (standard)' : ''}` })).concat({ value: '99', label: 'Never discard' })} />
                  <Select label="Quiet start" allowDeselect={false} value={String(house.quietRounds)} onChange={(v) => rule('quietRounds')(Number(v))}
                    description="7s are rolled again until everyone has had these turns."
                    data={[{ value: '0', label: 'Off' }, { value: '1', label: 'First round' }, { value: '2', label: 'First 2 rounds' }, { value: '3', label: 'First 3 rounds' }]} />
                  <Switch label={`The ${PACKS[packId].robberName} spares beginners`} description={`It stays away from players with ${SPARED_VP} points or fewer.`}
                    checked={house.sparingBandit} onChange={(e) => rule('sparingBandit')(e.currentTarget.checked)} />
                  <Switch label="Build between turns" description="Ask during someone's turn, then build as soon as it ends. Standard for 5 or more players."
                    checked={house.buildBetween} onChange={(e) => rule('buildBetween')(e.currentTarget.checked)} />
                </Stack>
              </details>
              {errors.length > 0 && <Alert color="red" title="This map can't be used for this game">{errors.join('. ')}</Alert>}
              {error && <Alert color="red">{error}</Alert>}
              <Button size="md" onClick={create} loading={busy} disabled={!name.trim() || errors.length > 0}>Create game</Button>
              <Text size="sm" c="dimmed">You'll get a link to send to your friends. Start once everyone has joined, or start early with fewer players.</Text>
            </Stack>
          </Card>

          <Stack>
            <Card withBorder padding="lg">
              <Text fw={600} mb="xs">{map.name}</Text>
              <MapPreview map={pictured} height={240} />
            </Card>
            <Card withBorder padding="lg">
              <Stack>
                <Title order={3}>Join a game</Title>
                <Group align="flex-end">
                  <TextInput style={{ flex: 1 }} label="Game link or code" value={code} onChange={(e) => setCode(e.currentTarget.value)}
                    onKeyDown={(e) => e.key === 'Enter' && join()} />
                  <Button onClick={join} disabled={!code.trim()}>Join</Button>
                </Group>
              </Stack>
            </Card>
          </Stack>
        </SimpleGrid>
        <Guide opened={guide} onClose={() => setGuide(false)} pack={PACKS[packId]} hints={hints} />
        <Text size="sm" c="dimmed" ta="center">
          Free server: if nobody has played for a while it takes up to a minute to wake up. Games in progress are lost if the server restarts.{' '}
          <Anchor size="sm" href="https://boardgame.io" target="_blank">Powered by boardgame.io</Anchor>
        </Text>
      </Stack>
    </div>
  );
}
