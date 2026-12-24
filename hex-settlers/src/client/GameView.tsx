import { useEffect, useMemo, useRef, useState } from 'react';
import { ActionIcon, Badge, Button, CopyButton, Group, Popover, ScrollArea, Stack, Text, Title, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  cantBuild, harborRatios, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, legalVillages, pack, publicVP,
  robberHexes, robberVictims,
} from '../game/rules';
import type { DevCardDef, GameState, PID, PieceRole } from '../game/types';
import { gameLink, lobby, navigate, rejoinLink, type Seat } from './api';
import { GAME_NAME } from '../game/game';
import { Board, type Targets } from './Board';
import { BankDialog, ComposeDialog, DevPlayDialog, DiscardDialog, EndDialog, TradeBox, VictimDialog } from './dialogs';
import type { MatchPlayer } from './GameRoute';
import { playerColor } from './theme';
import { BundleView, Icon } from './ui';

type Moves = Record<string, (...a: unknown[]) => void>;
type Mode = PieceRole | null;

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.15, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    o.onended = () => ctx.close(); // browsers cap open AudioContexts
    o.start(); o.stop(ctx.currentTime + 0.35);
  } catch { /* no audio available */ }
}

const DICE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export function GameView({ G, me, seat, matchID, players, connected, moves, onLeave }: {
  G: GameState; me: PID; seat: Seat; matchID: string; players: MatchPlayer[]; connected: boolean; moves: Moves; onLeave: () => void;
}) {
  const pk = pack(G);
  const nameOf = (p: PID) => players.find((x) => String(x.id) === p)?.name || `Seat ${Number(p) + 1}`;
  const myTurn = G.turn === me;
  const [mode, setMode] = useState<Mode>(null);
  const [victimHex, setVictimHex] = useState<string | null>(null);
  const [devCard, setDevCard] = useState<DevCardDef | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [muted, setMuted] = useState(() => localStorage.getItem('hexsettlers.muted') === '1');

  // reset build mode whenever the turn or step moves on
  useEffect(() => setMode(null), [G.turn, G.step]);

  // your-turn sound + toasts for new log lines
  const lastN = G.log.at(-1)!.n;
  const seenLog = useRef(lastN);
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    const fresh = G.log.filter((e) => e.n > seenLog.current);
    seenLog.current = lastN;
    for (const e of fresh) {
      if (e.pid === me && e.text.startsWith('got ')) notifications.show({ message: `You ${e.text}`, color: 'green', autoClose: 2500 });
      if (e.pid && e.pid !== me && /stole|played|traded|requisitioned/.test(e.text)) notifications.show({ message: `${nameOf(e.pid)} ${e.text}`, autoClose: 3000 });
    }
    if (myTurn && !wasMyTurn.current && G.step !== 'over') {
      if (!muted) beep();
      notifications.show({ message: "It's your turn", color: 'blue', autoClose: 2000 });
    }
    wasMyTurn.current = myTurn;
  }, [lastN, myTurn]); // eslint-disable-line react-hooks/exhaustive-deps

  // track how long seats have been offline, for the creator's auto-play button
  const offlineSince = useRef<Record<string, number>>({});
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  for (const p of players) {
    const id = String(p.id);
    if (p.isConnected) delete offlineSince.current[id];
    else offlineSince.current[id] ??= Date.now();
  }
  const offlineFor = (p: PID) => (offlineSince.current[p] ? (Date.now() - offlineSince.current[p]) / 1000 : 0);

  // ----- what's clickable on the board -----
  const targets: Targets = useMemo(() => {
    if (!myTurn) return {};
    if (G.step === 'place-village') return { vertices: legalSetupVillages(G) };
    if (G.step === 'place-road') return { edges: legalSetupRoads(G) };
    if (G.step === 'robber') return { hexes: robberHexes(G) };
    if (G.step !== 'main' && G.step !== 'roll') return {};
    if ((mode === 'road' || G.freeRoads > 0) && !cantBuild(G, me, 'road')) return { edges: legalRoads(G, me) };
    if (mode === 'village' && !cantBuild(G, me, 'village')) return { vertices: legalVillages(G, me) };
    if (mode === 'town' && !cantBuild(G, me, 'town')) return { vertices: legalTowns(G, me) };
    return {};
  }, [G, me, mode, myTurn]);

  const onVertex = (v: string) => {
    if (G.step === 'place-village') moves.placeSetupVillage(v);
    else if (mode === 'village') moves.buildVillage(v);
    else if (mode === 'town') moves.buildTown(v);
    setMode(null);
  };
  const onEdge = (e: string) => {
    if (G.step === 'place-road') moves.placeSetupRoad(e);
    else moves.buildRoad(e);
    setMode(null);
  };
  const onHex = (h: string) => {
    const v = robberVictims(G, h, me);
    if (v.length > 1) setVictimHex(h);
    else moves.moveRobber(h, v[0]);
  };

  if (G.step === 'lobby') return <WaitingRoom G={G} me={me} players={players} matchID={matchID} seat={seat} moves={moves} onLeave={onLeave} />;

  // ----- status line -----
  const who = nameOf(G.turn);
  const status = (() => {
    switch (G.step) {
      case 'place-village': return myTurn ? 'Place a village on a glowing corner' : `${who} is placing a village`;
      case 'place-road': return myTurn ? 'Place a road next to your new village' : `${who} is placing a road`;
      case 'roll': return myTurn ? 'Roll the dice (you may play a card first)' : `${who} is about to roll`;
      case 'discard': return G.pendingDiscard[me] ? `Discard ${G.pendingDiscard[me]} cards` : `Waiting for ${Object.keys(G.pendingDiscard).map(nameOf).join(', ')} to discard`;
      case 'robber': return myTurn ? `Move the ${pk.robberName}: click a hex` : `${who} is moving the ${pk.robberName}`;
      case 'main': return myTurn ? (G.freeRoads ? `Place ${G.freeRoads} free road${G.freeRoads > 1 ? 's' : ''}` : 'Build, trade or end your turn') : `${who}'s turn`;
      case 'over': return `${nameOf(G.winner!)} wins!`;
      default: return '';
    }
  })();

  const me_ = G.players[me];
  const hand = me_?.hand ?? {};
  const buildBtn = (role: PieceRole) => {
    const why = cantBuild(G, me, role);
    const def = pk.pieces[role];
    return (
      <Tooltip key={role} label={why ?? `Cost: ${Object.entries(def.cost).map(([r, n]) => `${n} ${pk.resources.find((x) => x.id === r)?.name}`).join(', ')}`}>
        <Button variant={mode === role ? 'filled' : 'light'} disabled={!!why} onClick={() => setMode(mode === role ? null : role)}
          leftSection={<Icon id={role} />} px={8}>
          {def.name}
        </Button>
      </Tooltip>
    );
  };
  const devWhy = cantBuild(G, me, 'dev');

  // group my dev cards
  const myCards = (me_?.dev ?? []).reduce<Record<string, { n: number; fresh: number }>>((acc, c) => {
    acc[c.id] ??= { n: 0, fresh: 0 };
    acc[c.id].n++;
    if (c.boughtTurn === G.turnNo) acc[c.id].fresh++;
    return acc;
  }, {});
  const cardWhy = (def: DevCardDef, fresh: number, n: number) => {
    if (def.vp) return 'Counts automatically; stays secret';
    if (!myTurn) return 'Not your turn';
    if (G.step !== 'roll' && G.step !== 'main') return 'Not now';
    if (G.devPlayed) return 'One card per turn';
    if (fresh >= n) return "Can't play a card the turn you buy it";
    return null;
  };

  return (
    <div className="game">
      <header className="players">
        {G.order.map((p) => {
          const pl = G.players[p];
          const pm = players.find((x) => String(x.id) === p);
          return (
            <div key={p} className={`player ${G.turn === p ? 'active' : ''}`} style={{ ['--c' as string]: playerColor(p) }}>
              <div className="player-name"><span className="dot" style={{ background: playerColor(p) }} />{nameOf(p)}{p === me && ' (you)'}</div>
              <div className="player-stats">
                <Tooltip label="Victory points"><b>⭐ {publicVP(G, p) + (p === me || G.winner ? pl.hiddenVP : 0)}</b></Tooltip>
                <Tooltip label="Resource cards"><span>🂠 {pl.handCount}</span></Tooltip>
                <Tooltip label="Development cards"><span>🃏 {pl.devCount}</span></Tooltip>
                <Tooltip label={`${pk.devCards.find((c) => c.army)?.name ?? 'Army'} cards played`}><span><Icon id="bandit" size={14} /> {pl.knights}</span></Tooltip>
                {G.longestRoad.holder === p && <Tooltip label={`${pk.awards.road} (${G.longestRoad.length})`}><span>🛣️</span></Tooltip>}
                {G.largestArmy.holder === p && <Tooltip label={pk.awards.army}><span>🛡️</span></Tooltip>}
              </div>
              {pm && !pm.isConnected && (
                <Group gap={4}>
                  <Badge color="gray" size="xs">offline</Badge>
                  {me === '0' && p !== '0' && offlineFor(p) > 60 && G.step !== 'over' && (
                    <Button size="compact-xs" variant="light" onClick={() => moves.autoplay(p)}>Auto-play</Button>
                  )}
                </Group>
              )}
              {G.pendingDiscard[p] ? <Badge color="orange" size="xs">discarding</Badge> : null}
            </div>
          );
        })}
      </header>

      <main className="board-area">
        <Board G={G} targets={targets} onVertex={onVertex} onEdge={onEdge} onHex={onHex} color={playerColor(me)} />
        {!connected && <div className="offline-banner">Reconnecting…</div>}
      </main>

      <footer className="hand">
        {!me_ ? <Text c="dimmed">You're watching: this game started before you took a seat.</Text> : <Group gap="md" wrap="wrap">
          <Text fw={600} size="sm">Your hand</Text>
          {pk.resources.map((r) => (
            <Tooltip key={r.id} label={r.name}>
              <span className="card" style={{ borderColor: `var(--res-${r.id}, #999)` }} key={`${r.id}-${hand[r.id]}`}>
                <Icon id={r.id} size={24} /><b>{hand[r.id] ?? 0}</b>
              </span>
            </Tooltip>
          ))}
          {Object.entries(myCards).map(([id, { n, fresh }]) => {
            const def = pk.devCards.find((c) => c.id === id)!;
            const why = cardWhy(def, fresh, n);
            return (
              <Tooltip key={id} label={<div style={{ maxWidth: 240 }}><b>{def.name}</b><br />{def.text}{why ? <><br /><i>{why}</i></> : ''}</div>} multiline>
                <button className="card dev" disabled={!!why} onClick={() => (def.prompt ? setDevCard(def) : moves.playDev(id))}>
                  <Icon id={id} size={22} /><span>{def.name}{n > 1 ? ` ×${n}` : ''}</span>
                </button>
              </Tooltip>
            );
          })}
        </Group>}
      </footer>

      <aside className="side">
        <div className={`status ${myTurn ? 'mine' : ''}`} style={{ ['--c' as string]: playerColor(G.turn) }}>
          <Text fw={700}>{status}</Text>
        </div>

        <Group justify="space-between">
          <div className="dice" key={lastN} aria-label={G.dice ? `Dice ${G.dice[0]} and ${G.dice[1]}` : 'Not rolled yet'}>
            {G.dice ? <><span>{DICE[G.dice[0] - 1]}</span><span>{DICE[G.dice[1] - 1]}</span><b>{G.dice[0] + G.dice[1]}</b></> : <Text c="dimmed" size="sm">No roll yet</Text>}
          </div>
          {myTurn && G.step === 'roll' && <Button size="md" onClick={() => moves.roll()}>🎲 Roll</Button>}
        </Group>

        {G.step === 'main' || G.step === 'roll' ? (
          <Stack gap="xs">
            <Group gap="xs" grow>{(['road', 'village', 'town'] as PieceRole[]).map(buildBtn)}</Group>
            <Group gap="xs" grow>
              <Tooltip label={devWhy ?? `Buy a development card (${G.devDeckCount} left)`}>
                <Button variant="light" disabled={!!devWhy} onClick={() => moves.buyDev()} leftSection={<Icon id="dev" />}>Card</Button>
              </Tooltip>
              <Tooltip label={myTurn && G.step === 'main' ? 'Offer a trade to the other players' : 'Roll first'}>
                <Button variant="light" disabled={!myTurn || G.step !== 'main' || !!G.trade} onClick={() => setOfferOpen(true)}>🤝 Trade</Button>
              </Tooltip>
              <Tooltip label={`Bank: ${Object.values(harborRatios(G, me)).some((r) => r < pk.rules.bankRatio) ? 'harbor rates apply' : `${pk.rules.bankRatio}:1`}`}>
                <Button variant="light" disabled={!myTurn || G.step !== 'main'} onClick={() => setBankOpen(true)}>🏦 Bank</Button>
              </Tooltip>
            </Group>
            {mode && <Text size="sm" c="dimmed">Click a glowing spot to build. <Text span td="underline" style={{ cursor: 'pointer' }} onClick={() => setMode(null)}>Cancel</Text></Text>}
            <Button color="dark" disabled={!myTurn || G.step !== 'main'} onClick={() => moves.endTurn()}>End turn</Button>
          </Stack>
        ) : null}

        <TradeBox G={G} me={me} pk={pk} moves={moves} nameOf={nameOf} onCounter={() => setCounterOpen(true)} />

        <details className="costs">
          <summary>Building costs</summary>
          {(['road', 'village', 'town'] as PieceRole[]).map((r) => (
            <Group key={r} justify="space-between" gap={4} wrap="nowrap">
              <Text size="sm"><Icon id={r} size={14} /> {pk.pieces[r].name}{pk.pieces[r].vp ? ` (${pk.pieces[r].vp} pt)` : ''}</Text>
              <BundleView bundle={pk.pieces[r].cost} resources={pk.resources} size={13} />
            </Group>
          ))}
          <Group justify="space-between" gap={4} wrap="nowrap">
            <Text size="sm"><Icon id="dev" size={14} /> Development card</Text>
            <BundleView bundle={pk.devCardCost} resources={pk.resources} size={13} />
          </Group>
          <Text size="xs" c="dimmed" mt={4}>First to {G.vpTarget} points wins. {pk.awards.road}: {pk.rules.longestRoadMin}+ roads, {pk.awards.army}: {pk.rules.largestArmyMin}+ cards, {pk.rules.awardVP} pts each.</Text>
        </details>

        <LogPanel G={G} nameOf={nameOf} />

        <Group justify="space-between">
          <Popover width={320} position="top" withArrow>
            <Popover.Target><Button size="compact-sm" variant="subtle">Invite & rejoin links</Button></Popover.Target>
            <Popover.Dropdown><Links matchID={matchID} seat={seat} /></Popover.Dropdown>
          </Popover>
          <Group gap={4}>
            <Tooltip label={muted ? 'Unmute turn sound' : 'Mute turn sound'}>
              <ActionIcon variant="subtle" aria-label="Toggle sound" onClick={() => { localStorage.setItem('hexsettlers.muted', muted ? '0' : '1'); setMuted(!muted); }}>{muted ? '🔇' : '🔔'}</ActionIcon>
            </Tooltip>
            <Button size="compact-sm" variant="subtle" color="gray" onClick={() => navigate('/')}>Home</Button>
          </Group>
        </Group>
      </aside>

      <DiscardDialog G={G} me={me} pk={pk} moves={moves} nameOf={nameOf} />
      <VictimDialog hex={victimHex} victims={victimHex ? robberVictims(G, victimHex, me) : []} G={G} nameOf={nameOf}
        onClose={() => setVictimHex(null)} onPick={(p) => { moves.moveRobber(victimHex, p); setVictimHex(null); }} />
      <DevPlayDialog card={devCard} onClose={() => setDevCard(null)} G={G} me={me} pk={pk} moves={moves} nameOf={nameOf} />
      <BankDialog opened={bankOpen} onClose={() => setBankOpen(false)} G={G} me={me} pk={pk} moves={moves} nameOf={nameOf} />
      <ComposeDialog opened={offerOpen} onClose={() => setOfferOpen(false)} title="Offer a trade" G={G} me={me} pk={pk} moves={moves} nameOf={nameOf}
        onSubmit={(give, want) => moves.offerTrade(give, want)} />
      <ComposeDialog opened={counterOpen} onClose={() => setCounterOpen(false)} title="Counter-offer" G={G} me={me} pk={pk} moves={moves} nameOf={nameOf}
        initial={G.trade ? { give: G.trade.want, want: G.trade.give } : undefined}
        onSubmit={(give, want) => G.trade && moves.respondTrade(G.trade.id, { type: 'counter', give: want, want: give })} />
      <EndDialog G={G} nameOf={nameOf} onHome={onLeave} />
    </div>
  );
}

function LogPanel({ G, nameOf }: { G: GameState; nameOf: (p: PID) => string }) {
  // scroll only the log box (scrollIntoView would also scroll the page on phones)
  const vp = useRef<HTMLDivElement>(null);
  useEffect(() => { if (vp.current) vp.current.scrollTop = vp.current.scrollHeight; }, [G.log.at(-1)!.n]);
  return (
    <ScrollArea className="log" type="auto" viewportRef={vp}>
      {G.log.map((e) => (
        <div key={e.n} className="log-line">
          {e.pid !== undefined ? <><span className="dot" style={{ background: playerColor(e.pid) }} /><b>{nameOf(e.pid)}</b> {e.text}</> : <i>{e.text}</i>}
        </div>
      ))}
    </ScrollArea>
  );
}

function Links({ matchID, seat }: { matchID: string; seat: Seat }) {
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>Invite friends</Text>
      <CopyButton value={gameLink(matchID)}>{({ copied, copy }) => <Button size="xs" onClick={copy}>{copied ? 'Copied!' : 'Copy game link'}</Button>}</CopyButton>
      <Text size="sm" fw={600} mt="xs">Your rejoin link</Text>
      <Text size="xs" c="dimmed">Opens your seat on another device. Keep it private: anyone with it can play as you.</Text>
      <CopyButton value={rejoinLink(matchID, seat)}>{({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? 'Copied!' : 'Copy rejoin link'}</Button>}</CopyButton>
    </Stack>
  );
}

function WaitingRoom({ G, me, players, matchID, seat, moves, onLeave }: {
  G: GameState; me: PID; players: MatchPlayer[]; matchID: string; seat: Seat; moves: Moves; onLeave: () => void;
}) {
  const seated = players.filter((p) => p.name).map((p) => String(p.id));
  const pk = pack(G);
  return (
    <div className="waiting">
      <Stack maw={520} mx="auto" p="lg">
        <Title order={2}>Waiting room</Title>
        <Text c="dimmed">{pk.name} pack · {G.board.hexes.length} hexes · first to {G.vpTarget} points</Text>
        <Stack gap="xs">
          {players.map((p) => (
            <Group key={p.id} className="seat" justify="space-between">
              <Group gap="xs"><span className="dot" style={{ background: playerColor(String(p.id)) }} />{p.name ?? <Text c="dimmed">Empty seat</Text>}{String(p.id) === me && ' (you)'}</Group>
              {p.name && <Badge color={p.isConnected ? 'green' : 'gray'} variant="light">{p.isConnected ? 'online' : 'offline'}</Badge>}
            </Group>
          ))}
        </Stack>
        <Links matchID={matchID} seat={seat} />
        {me === '0' ? (
          <Button size="lg" disabled={seated.length < 2} onClick={() => moves.start(seated)}>
            {seated.length < 2 ? 'Need at least 2 players' : seated.length < players.length ? `Start with ${seated.length} players` : 'Start game'}
          </Button>
        ) : (
          <Text ta="center">Waiting for the host to start…</Text>
        )}
        <Button variant="subtle" color="gray" onClick={() => lobby.leaveMatch(GAME_NAME, matchID, seat).finally(onLeave)}>Leave</Button>
      </Stack>
    </div>
  );
}
