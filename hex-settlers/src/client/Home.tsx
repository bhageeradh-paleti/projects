import { useMemo, useState } from 'react';
import { Alert, Anchor, Button, Card, Group, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { GAME_NAME } from '../game/game';
import { BUILTIN_MAPS, validateMap } from '../game/maps';
import { PACKS } from '../game/packs';
import { loadSavedMaps, lobby, navigate, rememberedName, rememberName, setSeat } from './api';
import { MapPreview } from './svg';
import { Icon } from './ui';

export function Home() {
  const saved = useMemo(loadSavedMaps, []);
  const maps = [...BUILTIN_MAPS.map((m) => ({ group: 'Built-in', m })), ...saved.map((m) => ({ group: 'My maps', m }))];
  const [packId, setPackId] = useState('base');
  const [mapIdx, setMapIdx] = useState(() => {
    const pick = sessionStorage.getItem('hexsettlers.pick');
    sessionStorage.removeItem('hexsettlers.pick');
    const i = maps.findIndex((x) => x.group === 'My maps' && x.m.name === pick);
    return String(i >= 0 ? i : 0);
  });
  const [players, setPlayers] = useState('3');
  const [vp, setVp] = useState<number | string>(PACKS.base.rules.victoryTarget);
  const [name, setName] = useState(rememberedName());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const map = maps[Number(mapIdx)]?.m ?? BUILTIN_MAPS[0];
  const check = validateMap(map, PACKS[packId]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const { matchID } = await lobby.createMatch(GAME_NAME, {
        numPlayers: Number(players),
        unlisted: true,
        setupData: { packId, map, vpTarget: Number(vp) },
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
          <Button variant="light" leftSection={<Icon id="map" size={26} />} onClick={() => navigate('/editor')}>Map editor</Button>
        </Group>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
          <Card withBorder padding="lg">
            <Stack>
              <Title order={3}>New game</Title>
              <TextInput label="Your name" value={name} maxLength={20} onChange={(e) => setName(e.currentTarget.value)} />
              <Select label="Content pack" value={packId} allowDeselect={false}
                onChange={(v) => { setPackId(v!); setVp(PACKS[v!].rules.victoryTarget); }}
                data={Object.values(PACKS).map((p) => ({ value: p.id, label: p.name }))} />
              <Text size="sm" c="dimmed" mt={-8}>{PACKS[packId].description}</Text>
              <Select label="Map" value={mapIdx} allowDeselect={false} onChange={(v) => setMapIdx(v!)}
                data={['Built-in', 'My maps'].map((group) => ({
                  group,
                  items: maps.map((x, i) => ({ x, i })).filter(({ x }) => x.group === group).map(({ x, i }) => ({ value: String(i), label: x.m.name })),
                })).filter((g) => g.items.length)} />
              <Group grow>
                <div>
                  <Text size="sm" fw={500} mb={4}>Players</Text>
                  <SegmentedControl fullWidth value={players} onChange={setPlayers} data={['2', '3', '4']} />
                </div>
                <NumberInput label="Points to win" value={vp} onChange={setVp} min={3} max={20} />
              </Group>
              {check.errors.length > 0 && <Alert color="red" title="This map can't be used with this pack">{check.errors.join('. ')}</Alert>}
              {error && <Alert color="red">{error}</Alert>}
              <Button size="md" onClick={create} loading={busy} disabled={!name.trim() || check.errors.length > 0}>Create game</Button>
              <Text size="sm" c="dimmed">You'll get a link to send to your friends. Start once everyone has joined, or start early with fewer players.</Text>
            </Stack>
          </Card>

          <Stack>
            <Card withBorder padding="lg">
              <Text fw={600} mb="xs">{map.name}</Text>
              <MapPreview map={map} height={240} />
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
        <Text size="sm" c="dimmed" ta="center">
          Free server: if nobody has played for a while it takes up to a minute to wake up. Games in progress are lost if the server restarts.{' '}
          <Anchor size="sm" href="https://boardgame.io" target="_blank">Powered by boardgame.io</Anchor>
        </Text>
      </Stack>
    </div>
  );
}
