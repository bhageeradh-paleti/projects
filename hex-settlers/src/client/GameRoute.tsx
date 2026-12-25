import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Center, Loader, Stack, Text, TextInput, Title } from '@mantine/core';
import { Client } from 'boardgame.io/client';
import { SocketIO } from 'boardgame.io/multiplayer';
import { GAME_NAME, HexSettlers } from '../game/game';
import type { GameState } from '../game/types';
import { clearSeat, getSeat, lobby, navigate, rememberedName, rememberName, SERVER, setSeat, type Seat } from './api';
import { GameView } from './GameView';
import type { ChatMessage } from './Reactions';

export interface MatchPlayer { id: number; name?: string; isConnected?: boolean }
type GameClient = ReturnType<typeof Client>;

function useGameClient(matchID: string, seat: Seat) {
  const [G, setG] = useState<GameState | null>(null);
  const [players, setPlayers] = useState<MatchPlayer[]>([]);
  const [connected, setConnected] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const ref = useRef<GameClient | null>(null);
  useEffect(() => {
    const c = Client({
      game: HexSettlers,
      multiplayer: SocketIO({ server: SERVER }),
      matchID,
      playerID: seat.playerID,
      credentials: seat.credentials,
      debug: false,
    });
    const unsub = c.subscribe((s) => {
      if (s) setG(s.G as GameState);
      setConnected(!!s?.isConnected);
      setPlayers((c.matchData as MatchPlayer[] | undefined) ?? []);
      setChat(c.chatMessages);
    });
    c.start();
    ref.current = c;
    // The free host sleeps after 15 min without inbound HTTP requests; open sockets may not count.
    const keepAwake = setInterval(() => fetch(`${SERVER}/games`).catch(() => {}), 5 * 60 * 1000);
    return () => { unsub(); c.stop(); clearInterval(keepAwake); };
  }, [matchID, seat.playerID, seat.credentials]);
  const send = useCallback((payload: string) => ref.current?.sendChatMessage(payload), []);
  return { G, players, connected, chat, send, moves: ref.current?.moves as Record<string, (...a: unknown[]) => void> | undefined };
}

function Connected({ matchID, seat, onLeave }: { matchID: string; seat: Seat; onLeave: () => void }) {
  const { G, players, connected, chat, send, moves } = useGameClient(matchID, seat);
  if (!G || !moves) {
    return <Center h="100vh"><Stack align="center"><Loader /><Text c="dimmed">Connecting… (a sleeping free server can take up to a minute to wake)</Text></Stack></Center>;
  }
  return <GameView G={G} me={seat.playerID} seat={seat} matchID={matchID} players={players} connected={connected} chat={chat} send={send} moves={moves} onLeave={onLeave} />;
}

export function GameRoute({ matchID, rejoin }: { matchID: string; rejoin?: Seat }) {
  const [seat, setSeatState] = useState<Seat | null>(() => rejoin ?? getSeat(matchID));
  const [info, setInfo] = useState<{ players: MatchPlayer[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(rememberedName());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rejoin) {
      setSeat(matchID, rejoin);
      navigate(`/game/${matchID}`); // drop the secret from the address bar
    }
  }, [rejoin, matchID]);

  useEffect(() => {
    if (seat) return;
    let alive = true;
    const load = () => lobby.getMatch(GAME_NAME, matchID).then((m) => alive && setInfo(m), () => alive && setError('Game not found. It may have ended, or the server restarted.'));
    load();
    const t = setInterval(load, 4000);
    return () => { alive = false; clearInterval(t); };
  }, [seat, matchID]);

  if (seat) return <Connected matchID={matchID} seat={seat} onLeave={() => { clearSeat(matchID); setSeatState(null); navigate('/'); }} />;

  const free = info?.players.filter((p) => !p.name).length ?? 0;
  const join = async () => {
    setBusy(true);
    try {
      const res = await lobby.joinMatch(GAME_NAME, matchID, { playerName: name.trim() });
      const s = { playerID: res.playerID, credentials: res.playerCredentials };
      rememberName(name.trim());
      setSeat(matchID, s);
      setSeatState(s);
    } catch {
      setError('Could not join. The game may be full.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Center mih="100vh" p="md" className="home">
      <Card withBorder w={420} padding="xl">
        <Stack>
          <Title order={2}>Join game</Title>
          {error && <Alert color="red">{error}</Alert>}
          {!info && !error && <Loader />}
          {info && (
            <>
              <Text size="sm">
                Seated: {info.players.filter((p) => p.name).map((p) => p.name).join(', ') || 'nobody yet'} · {free} seat{free === 1 ? '' : 's'} free
              </Text>
              {free > 0 ? (
                <>
                  <TextInput label="Your name" value={name} maxLength={20} onChange={(e) => setName(e.currentTarget.value)} autoFocus
                    onKeyDown={(e) => e.key === 'Enter' && name.trim() && join()} />
                  <Button onClick={join} loading={busy} disabled={!name.trim()}>Take a seat</Button>
                </>
              ) : (
                <Alert color="yellow">This game is full. If you're one of the players, open your personal rejoin link.</Alert>
              )}
            </>
          )}
          <Button variant="subtle" onClick={() => navigate('/')}>Back to home</Button>
        </Stack>
      </Card>
    </Center>
  );
}
