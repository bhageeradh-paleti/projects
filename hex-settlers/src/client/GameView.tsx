import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, CopyButton, Group, Menu, Modal, Popover, ScrollArea, Stack, Text, Title, Tooltip } from '@mantine/core';
import {
  cantBuild, harborRatios, houseLines, legalRoads, legalSetupRoads, legalSetupVillages, legalTowns, legalVillages, pack, publicVP,
  goodSpots, robberHexes, robberVictims, sameTeam, score, SPARED_VP, stepSeconds,
} from '../game/rules';
import { hint } from '../game/hints';
import type { Bundle, DevCardDef, GameState, LogEntry, PID, PieceRole } from '../game/types';
import { useAlert, useScreenOn } from './alerts';
import { gameLink, lobby, navigate, rejoinLink, type Seat } from './api';
import { GAME_NAME } from '../game/game';
import { Board, type Targets } from './Board';
import { Dice, useRollHold } from './Dice';
import { BankDialog, ComposeDialog, DevPlayDialog, DiscardDialog, TradeBox, VictimDialog } from './dialogs';
import { banner, calm, playEvents } from './effects';
import { both, EndDialog, useRematch, winText } from './EndDialog';
import type { MatchPlayer } from './GameRoute';
import { Guide, useHints } from './Guide';
import { Bubble, ReactButton, useReactions, type ChatMessage } from './Reactions';
import { isMuted, play, setMuted } from './sounds';
import { Mark } from './svg';
import { look, player } from './theme';
import { BundleView, Dot, Icon, teamName, TeamTag } from './ui';

type Moves = Record<string, (...a: unknown[]) => void>;
type Mode = PieceRole | null;

export function GameView({ G: live, me, seat, matchID, players, connected, chat, send, moves, onLeave }: {
  G: GameState; me: PID; seat: Seat; matchID: string; players: MatchPlayer[]; connected: boolean; chat: ChatMessage[]; send: (reaction: string) => void; moves: Moves; onLeave: () => void;
}) {
  const { G, rolling } = useRollHold(live); // everything below shows G, which waits for the dice to land
  const pk = pack(G);
  const nameOf = (p: PID) => players.find((x) => String(x.id) === p)?.name || `Seat ${Number(p) + 1}`;
  const myTurn = G.turn === me;
  const [mode, setMode] = useState<Mode>(null);
  const [victimHex, setVictimHex] = useState<string | null>(null);
  const [devCard, setDevCard] = useState<DevCardDef | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [quiet, setQuiet] = useState(isMuted);

  // reset build mode whenever the turn or step moves on
  useEffect(() => setMode(null), [G.turn, G.step]);

  /** A log line with the other player filled in, which the engine only knows by seat. */
  const lineOf = ({ text, ev }: LogEntry) => {
    const other = ev?.k === 'robber' ? ev.victim : ev?.k === 'trade' ? ev.with : undefined;
    return other ? `${text} ${ev!.k === 'robber' ? 'from' : 'with'} ${other === me ? 'you' : nameOf(other)}` : text;
  };

  // short messages over the board
  const [callouts, setCallouts] = useState<{ id: number; text: string; pid?: PID; icon?: string }[]>([]);
  const calloutId = useRef(0);
  const say = (text: string, pid?: PID, icon?: string) => {
    const id = ++calloutId.current;
    setCallouts((c) => [...c.slice(-2), { id, text, pid, icon }]);
    setTimeout(() => setCallouts((c) => c.filter((x) => x.id !== id)), 3200);
  };

  // cards still flying to my hand, so the count goes up as each one lands
  const [coming, setComing] = useState<Bundle>({});
  const hold = (b: Bundle) => setComing((c) => ({ ...c, ...Object.fromEntries(Object.entries(b).map(([r, n]) => [r, (c[r] ?? 0) + n])) }));

  // animations, sounds and messages for whatever just happened
  const shown = useRef(G);
  useLayoutEffect(() => {
    const prev = shown.current;
    shown.current = G;
    const seen = prev.log.at(-1)!.n;
    const fresh = G.log.filter((e) => e.n > seen);
    playEvents(prev, G, me, fresh, hold);
    for (const e of fresh.filter((x, i) => x.ev?.k === 'note' || i >= fresh.length - 3)) {
      const k = e.ev?.k;
      if (e.ev?.k === 'award') say(`${pk.awards[e.ev.award]}: ${e.pid === me ? 'you' : nameOf(e.pid!)}, +${pk.rules.awardVP} points`, e.pid);
      else if (k === 'note') say(`${nameOf(e.pid!)} ${e.text}`, e.pid);
      else if (e.pid === me) { if (k === 'reveal' || (k === 'gain' && calm())) say(`You ${e.text}`, me); } // otherwise the cards fly in
      else if (!k || k === 'reveal' || k === 'robber' || k === 'play' || k === 'trade') say(e.pid === undefined ? e.text : `${nameOf(e.pid)} ${lineOf(e)}`, e.pid);
    }
    if (G.winner && !prev.winner) banner(!G.winners.includes(me) ? winText(G, nameOf) : G.winners.some((p) => !sameTeam(G, p, me)) ? 'You share the win!' : G.teams ? 'Your team wins!' : 'You win!', G.winner);
    else if (!G.winner && (G.turn !== prev.turn || (prev.step === 'build' && G.step !== 'build') || prev.step === 'lobby') && G.step !== 'lobby') {
      const building = G.step === 'build';
      const mine = building ? 'Build now' : 'Your turn';
      banner(myTurn ? mine : building ? `${nameOf(G.turn)} is building` : `${nameOf(G.turn)}'s turn`, G.turn);
      if (myTurn) { play('turn'); if (calm()) say(mine, me); }
      else if (prev.builders.includes(me) && !G.builders.includes(me)) say("There was nothing you could build, so you were skipped", me);
    }
  }, [G]); // eslint-disable-line react-hooks/exhaustive-deps

  // the results, once the winning move and the confetti have been seen
  const [results, setResults] = useState(false);
  const rematch = useRematch(matchID, seat, nameOf(me), !!G.winner, G.teams);
  useEffect(() => { if (G.winner) { const t = setTimeout(() => setResults(true), calm() ? 0 : 2600); return () => clearTimeout(t); } }, [G.winner]);

  const [kicking, setKicking] = useState<PID | null>(null);

  // help for new players, until they've finished a game
  const [guide, setGuide] = useState(false);
  const hints = useHints();
  useEffect(() => { if (G.winner && G.order.includes(me)) hints.learned(); }, [G.winner]); // eslint-disable-line react-hooks/exhaustive-deps

  // what is waiting for me, for the tab's title, a sound and a vibration
  const toDo = G.step === 'lobby' || G.step === 'over' ? null : G.pendingDiscard[me] ? 'Discard cards' : myTurn && G.step !== 'discard' ? (G.step === 'build' ? 'Build now' : 'Your turn')
    : G.trade && !myTurn && G.order.includes(me) && !G.trade.responses[me] ? 'Trade offer' : null;
  useAlert(toDo, myTurn && !G.pendingDiscard[me]);
  useScreenOn(G.step !== 'over');
  const reactions = useReactions(chat, G.order, (r, pid) => say(r.face ? `${nameOf(pid)} ${r.text}` : `${nameOf(pid)}: ${r.text}`, pid, r.face));

  // track how long seats have been offline, so that someone can take over from a missing host
  const offlineSince = useRef<Record<string, number>>({});
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  for (const p of players) {
    const id = String(p.id);
    if (p.isConnected) delete offlineSince.current[id];
    else offlineSince.current[id] ??= Date.now();
  }
  const hosting = G.host === me;
  const online = (p: PID) => players.some((x) => String(x.id) === p && x.name && x.isConnected);
  const heir = (() => { // the next player who is here, if the host is gone
    const lobbying = G.step === 'lobby';
    const vacant = lobbying && !players.some((x) => String(x.id) === G.host && x.name);
    if (G.step === 'over' || online(G.host) || (!vacant && Date.now() - (offlineSince.current[G.host] ?? Date.now()) < 60_000)) return null;
    const line = lobbying ? players.map((x) => String(x.id)) : G.order;
    const i = line.indexOf(G.host);
    return [...line.slice(i + 1), ...line.slice(0, i)].find((p) => online(p) && !G.out.includes(p)) ?? null;
  })();
  const takeover = heir === me && (
    <div className="takeover" role="status">
      <span>The host is away</span>
      <Button size="compact-md" onClick={() => moves.takeHost()}>Take over as host</Button>
    </div>
  );

  // ----- what's clickable on the board -----
  const targets: Targets = useMemo(() => {
    if (!myTurn) return {};
    if (G.step === 'place-village') return { vertices: legalSetupVillages(G), good: hints.on && G.setupIndex < G.order.length ? goodSpots(G) : undefined };
    if (G.step === 'place-road') return { edges: legalSetupRoads(G) };
    if (G.step === 'robber') return { hexes: robberHexes(G) };
    if (G.step !== 'main' && G.step !== 'roll' && G.step !== 'build') return {};
    if ((mode === 'road' || G.freeRoads > 0) && !cantBuild(G, me, 'road')) return { edges: legalRoads(G, me) };
    if (mode === 'village' && !cantBuild(G, me, 'village')) return { vertices: legalVillages(G, me) };
    if (mode === 'town' && !cantBuild(G, me, 'town')) return { vertices: legalTowns(G, me) };
    return {};
  }, [G, me, mode, myTurn, hints.on]);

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

  const help = <Guide opened={guide} onClose={() => setGuide(false)} G={G} hints={hints} />;
  if (G.step === 'lobby') return <>{help}<WaitingRoom G={G} me={me} players={players} matchID={matchID} seat={seat} moves={moves} onLeave={onLeave} onGuide={() => setGuide(true)} takeover={takeover} /></>;

  // ----- status line -----
  const who = nameOf(G.turn);
  const status = (() => {
    if (rolling) return myTurn ? 'Rolling…' : `${who} rolls…`;
    switch (G.step) {
      case 'place-village': return myTurn ? 'Place a village on a glowing corner' : `${who} is placing a village`;
      case 'place-road': return myTurn ? 'Place a road next to your new village' : `${who} is placing a road`;
      case 'roll': return myTurn ? 'Roll the dice (you may play a card first)' : `${who} is about to roll`;
      case 'discard': return G.pendingDiscard[me] ? `Discard ${G.pendingDiscard[me]} cards` : `Waiting for ${Object.keys(G.pendingDiscard).map(nameOf).join(', ')} to discard`;
      case 'robber': return myTurn ? `Move the ${pk.robberName}: pick a hex${G.house.sparingBandit ? ` (not next to anyone with ${SPARED_VP} points or fewer)` : ''}` : `${who} is moving the ${pk.robberName}`;
      case 'main': return myTurn ? (G.freeRoads ? `Place ${G.freeRoads} free road${G.freeRoads > 1 ? 's' : ''}` : 'Build, trade or end your turn') : `${who}'s turn`;
      case 'build': return myTurn ? 'Build or buy a card before the next turn' : `${who} is building between turns`;
      case 'over': return winText(G, nameOf);
      default: return '';
    }
  })();

  const me_ = G.order.includes(me) ? G.players[me] : undefined;
  const hand = me_?.hand ?? {};
  const partner = me_ && G.teams ? G.order.find((p) => p !== me && sameTeam(G, p, me)) : undefined;
  const tip = hints.on && me_ && !rolling ? hint(G, me) : null;
  const cost = (b: Bundle) => Object.entries(b).map(([r, n]) => `${n} ${pk.resources.find((x) => x.id === r)?.name}`).join(', ');

  /** An action button. When it can't be used it still answers a tap, by saying why (phones have no hover). */
  const act = (id: string, label: string, why: string | null, hint: string, onClick: () => void) => (
    <Tooltip key={id} label={why ?? hint}>
      <button className={`act ${mode === id ? 'on' : ''}`} data-act={id} aria-disabled={!!why} aria-pressed={id in pk.pieces ? mode === id : undefined}
        onClick={() => (why ? say(why) : onClick())}>
        <Icon id={id} size={34} />{label}
      </button>
    </Tooltip>
  );
  const buildAct = (role: PieceRole) => act(role, pk.pieces[role].name, cantBuild(G, me, role), `Cost: ${cost(pk.pieces[role].cost)}`, () => setMode(mode === role ? null : role));
  const notMain = !myTurn ? 'Not your turn' : G.step === 'build' ? 'Only building between turns' : G.step === 'roll' ? 'Roll first' : G.step !== 'main' ? 'Not now' : null;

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
  const stack = (n: number) => (n > 2 ? 's3' : n > 1 ? 's2' : n > 0 ? '' : 'none');
  const inPlay = G.step !== 'place-village' && G.step !== 'place-road';
  const canGo = myTurn && !rolling && (G.step === 'roll' || G.step === 'main' || G.step === 'build');
  const asked = G.builders.includes(me);

  return (
    <div className="game">
      <header className={`players ${G.order.length > 4 ? 'many' : ''} ${hosting ? 'hosting' : ''}`} style={{ ['--cols' as string]: Math.ceil(G.order.length / 2) }}>
        {G.order.map((p) => {
          const pl = G.players[p];
          const offline = players.some((x) => String(x.id) === p && !x.isConnected);
          const skippable = hosting && p !== me && G.step !== 'over' && G.skipping !== p && (G.turn === p || !!G.pendingDiscard[p]);
          const note = G.step === 'over' ? null : G.pendingDiscard[p] ? `discarding ${G.pendingDiscard[p]}` : offline ? 'offline' : G.builders.includes(p) ? 'will build' : null;
          return (
            <div key={p} className={`player ${G.turn === p ? 'active' : ''}`} data-player={p}>
              <div className="badge">
                <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden>
                  <circle className="ring" cx="20" cy="20" r="18" />
                  {G.turn === p && G.step !== 'over' && <TurnRing key={G.deadline ?? `${G.turnNo}.${G.setupIndex}.${G.step === 'build'}`} G={G} />}
                  <circle cx="20" cy="20" r="13.5" fill={player(p).color} stroke="var(--outline)" strokeWidth="1.5" />
                  <Mark pid={p} x={20} y={20} scale={1.7} />
                </svg>
              </div>
              <div className="player-main">
                <div className="player-name">
                  <TeamTag G={G} pid={p} />
                  <span>{nameOf(p)}{p === me && ' (you)'}</span>
                  {G.longestRoad.holder === p && <Tooltip label={`${pk.awards.road} (${G.longestRoad.length})`}><i><Icon id="longestRoad" size={20} /></i></Tooltip>}
                  {G.largestArmy.holder === p && <Tooltip label={`${pk.awards.army} (${G.largestArmy.size})`}><i><Icon id="largestArmy" size={20} /></i></Tooltip>}
                  {hosting && p !== me && G.step !== 'over' && (
                    <Menu position="bottom-end" withArrow>
                      <Menu.Target>
                        <button className="host-menu" aria-label={`Host actions for ${nameOf(p)}`}>
                          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>{[3, 9, 15].map((x) => <circle key={x} cx={x} cy="9" r="1.8" />)}</svg>
                        </button>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item disabled={!skippable} onClick={() => moves.skip(p)}>{skippable ? 'Skip turn' : 'Skip turn (when they’re up)'}</Menu.Item>
                        <Menu.Item className="kick" onClick={() => setKicking(p)}>Kick from the game…</Menu.Item>
                      </Menu.Dropdown>
                    </Menu>
                  )}
                </div>
                <div className="player-stats">
                  <Tooltip label="Victory points"><span><Icon id="star" size={16} /><b>{publicVP(G, p) + (p === me || G.winner ? pl.hiddenVP : 0)}</b></span></Tooltip>
                  <Tooltip label="Resource cards"><span><Icon id="cards" size={18} />{pl.handCount}</span></Tooltip>
                  <Tooltip label="Development cards"><span><Icon id="dev" size={18} />{pl.devCount}</span></Tooltip>
                  <Tooltip label={`${pk.devCards.find((c) => c.army)?.name ?? 'Army'} cards played`}><span><Icon id="bandit" size={18} />{pl.knights}</span></Tooltip>
                </div>
                {reactions[p] && <Bubble key={reactions[p].id} name={nameOf(p)} reaction={reactions[p]} />}
                {offline && skippable ? <button className="player-note skip" onClick={() => moves.skip(p)}>Offline: skip</button> : note && <div className="player-note">{note}</div>}
              </div>
            </div>
          );
        })}
      </header>

      <main className="board-area">
        <Board G={G} targets={rolling ? {} : targets} onVertex={onVertex} onEdge={onEdge} onHex={onHex} color={player(me).color} />
        <div className="banner" aria-hidden />
        <div className="callouts" role="status">
          {callouts.map((c) => <div key={c.id} className="callout">{c.pid !== undefined && <Dot pid={c.pid} size={22} />}{c.icon && <Icon id={c.icon} size={28} />}{c.text}</div>)}
        </div>
        {me_ && <ReactButton send={send} />}
        {!connected && <div className="offline-banner" role="alert">Reconnecting…</div>}
      </main>

      <footer className="hand">
        {!me_ ? <p>You're watching: {G.out.includes(me) ? 'the host removed you from this game' : 'this game started before you took a seat'}.</p> : (
          <>
            {pk.resources.map((r) => {
              const n = Math.max(0, (hand[r.id] ?? 0) - (coming[r.id] ?? 0));
              return (
                <div key={r.id} className={`card ${stack(n)}`} data-card={r.id} style={{ ['--r' as string]: look(r.id).color }} role="img" aria-label={`${r.name}: ${n}`}>
                  <span className="card-art"><Icon id={r.id} size={54} /></span>
                  <span className="card-text">{r.name}<b key={n}>{n}</b></span>
                </div>
              );
            })}
            {Object.keys(myCards).length > 0 && <div className="hand-gap" />}
            {Object.entries(myCards).map(([id, { n, fresh }]) => {
              const def = pk.devCards.find((c) => c.id === id)!;
              const why = cardWhy(def, fresh, n);
              return (
                <Tooltip key={id} label={<><b>{def.name}</b><br />{def.text}{why && <><br /><i>{why}</i></>}</>} multiline maw={260}>
                  <button className={`card dev ${stack(n)}`} data-card={id} style={{ ['--r' as string]: look(id).color }} aria-disabled={!!why}
                    onClick={() => (why ? say(`${def.name}: ${why.toLowerCase()}`) : def.prompt ? setDevCard(def) : moves.playDev(id))}>
                    <span className="card-art"><Icon id={id} size={54} /></span>
                    <span className="card-text">{def.name}{n > 1 ? ` ×${n}` : ''}<small>{def.text}</small></span>
                  </button>
                </Tooltip>
              );
            })}
          </>
        )}
      </footer>

      <aside className="side">
        <div className={`status ${myTurn ? 'mine' : ''}`} style={{ ['--c' as string]: player(G.turn).color }} aria-live="polite"><Dot pid={G.turn} size={24} /><span>{status}</span>{live.deadline && <Clock G={live} me={me} moves={moves} />}</div>
        {takeover}
        <Scoreboard G={G} me={me} nameOf={nameOf} />

        {inPlay && (
          <div className="controls">
            <Dice G={live} me={me} rolling={rolling} />
            {G.step === 'over' ? (
              <button className="go" onClick={() => setResults(true)}>{rematch.ask ?? 'Results and rematch'}</button>
            ) : !myTurn && me_ && G.house.buildBetween ? (
              <button className="go ask" aria-pressed={asked} disabled={G.step === 'build'} onClick={() => moves.askToBuild(!asked)}>
                {asked ? 'You build next. Tap to cancel' : 'Build after this turn'}
              </button>
            ) : (
              <button className="go" disabled={!canGo} onClick={() => (G.step === 'roll' ? moves.roll() : moves.endTurn())}>
                {!myTurn || G.step === 'main' ? 'End turn' : G.step === 'build' ? 'Done building' : 'Roll dice'}
              </button>
            )}
          </div>
        )}

        {(G.step === 'main' || G.step === 'roll' || G.step === 'build') && me_ && (
          <div className="acts">
            {(['road', 'village', 'town'] as PieceRole[]).map(buildAct)}
            {act('dev', 'Card', cantBuild(G, me, 'dev'), `Buy a development card (${G.devDeckCount} left). Cost: ${cost(pk.devCardCost)}`, () => moves.buyDev())}
            {act('trade', 'Trade', notMain ?? (G.trade ? 'You already have an offer open' : null), 'Offer a trade to the other players', () => setOfferOpen(true))}
            {act('bank', 'Bank', notMain, `Trade with the bank: ${Object.values(harborRatios(G, me)).some((r) => r < pk.rules.bankRatio) ? 'harbor rates apply' : `${pk.rules.bankRatio}:1`}`, () => setBankOpen(true))}
            {mode && <Text size="sm" style={{ gridColumn: '1 / -1' }}>Pick a glowing spot to build. <Button size="compact-sm" variant="subtle" onClick={() => setMode(null)}>Cancel</Button></Text>}
          </div>
        )}

        {tip && <div className="hint"><Icon id="hint" size={30} /><span>{tip}</span><Button size="compact-sm" variant="subtle" onClick={() => hints.setHints(false)}>Hide hints</Button></div>}

        {partner && <PartnerCards G={G} pid={partner} name={nameOf(partner)} />}

        <TradeBox G={G} me={me} pk={pk} moves={moves} nameOf={nameOf} onCounter={() => setCounterOpen(true)} />

        <details className="costs">
          <summary>Building costs and rules</summary>
          {(['road', 'village', 'town'] as PieceRole[]).map((r) => (
            <Group key={r} justify="space-between" gap={4} wrap="nowrap">
              <span><Icon id={r} size={22} /> {pk.pieces[r].name}{pk.pieces[r].vp ? ` (${pk.pieces[r].vp} pt)` : ''}</span>
              <BundleView bundle={pk.pieces[r].cost} resources={pk.resources} />
            </Group>
          ))}
          <Group justify="space-between" gap={4} wrap="nowrap">
            <span><Icon id="dev" size={22} /> Card</span>
            <BundleView bundle={pk.devCardCost} resources={pk.resources} />
          </Group>
          <Text size="sm" c="dimmed" mt={4}>First {G.teams ? 'team ' : ''}to {G.vpTarget} points wins. {pk.awards.road}: {pk.rules.longestRoadMin}+ roads in a row. {pk.awards.army}: {pk.rules.largestArmyMin}+ {pk.devCards.find((c) => c.army)?.name ?? 'army'} cards played. {pk.rules.awardVP} points each.</Text>
          <HouseList G={G} />
        </details>

        <LogPanel G={G} nameOf={nameOf} lineOf={lineOf} />

        <Group className="foot" justify="space-between">
          <Popover width={320} position="top" withArrow>
            <Popover.Target><Button size="compact-md" variant="subtle">Invite and rejoin links</Button></Popover.Target>
            <Popover.Dropdown><Links matchID={matchID} seat={seat} /></Popover.Dropdown>
          </Popover>
          <Button size="compact-md" variant="subtle" onClick={() => setGuide(true)}>How to play</Button>
          <Group gap={4}>
            <Button size="compact-md" variant="subtle" aria-pressed={quiet} leftSection={<Icon id={quiet ? 'soundOff' : 'soundOn'} size={18} />}
              onClick={() => { setMuted(!quiet); setQuiet(!quiet); if (quiet) play('gain'); }}>{quiet ? 'Sound off' : 'Sound on'}</Button>
            <Button size="compact-md" variant="subtle" onClick={() => navigate('/')}>Home</Button>
          </Group>
        </Group>
      </aside>

      {help}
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
      <EndDialog G={G} nameOf={nameOf} opened={results} onClose={() => setResults(false)} onHome={onLeave} rematch={rematch} />
      <Modal opened={kicking !== null && G.order.includes(kicking)} onClose={() => setKicking(null)} centered title={<b>Kick {kicking && nameOf(kicking)}?</b>}>
        <Stack>
          <Text size="sm">Their cards go back to the bank and the deck. Their roads and buildings stay on the board, but collect nothing{G.teams ? '. Their buildings still count for their team' : ''}.</Text>
          <Text size="sm" fw={650}>{G.order.every((p) => p === kicking || sameTeam(G, p, me)) ? "You'll win, because nobody else is left." : "They can keep watching, but they can't come back into this game."}</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setKicking(null)}>Cancel</Button>
            <Button color="var(--danger)" c="var(--ink)" onClick={() => { moves.kick(kicking); setKicking(null); }}>Kick</Button>
          </Group>
        </Stack>
      </Modal>
    </div>
  );
}

/** Fills up as the turn goes on: over a minute, or over the time allowed. */
function TurnRing({ G }: { G: GameState }) {
  const [style] = useState(() => {
    const all = stepSeconds(G);
    return G.deadline ? { animationDuration: `${all}s`, animationDelay: `${(G.deadline - (G.now ?? 0)) / 1000 - all}s` } : undefined;
  });
  return <circle className="ring time" style={style} cx="20" cy="20" r="18" />;
}

/** Time left for whoever must act. When it's up, any device may tell the server, which checks its own clock. */
function Clock({ G, me, moves }: { G: GameState; me: PID; moves: Moves }) {
  const ahead = useMemo(() => Date.now() - (G.now ?? Date.now()), [G.now]); // this device's clock against the server's
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  const left = Math.ceil((G.deadline! + ahead - Date.now()) / 1000);
  const place = G.order.indexOf(me);
  // one device after another, and again each second until it's done
  useEffect(() => { if (place >= 0 && left <= -place) moves.timeUp(); }, [left, place]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = Math.max(0, left);
  return <b className={`clock ${s <= 10 ? 'low' : ''}`} role="timer" aria-label={`${s} seconds left`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>;
}

/** How far the game is: the round, if they're counted, and the points of each team. */
function Scoreboard({ G, me, nameOf }: { G: GameState; me: PID; nameOf: (p: PID) => string }) {
  const { rounds } = G.house;
  const firsts = G.teams ? G.order.filter((p, i) => G.order.findIndex((q) => sameTeam(G, p, q)) === i).sort((a, b) => G.teams![a] - G.teams![b]) : [];
  if (!firsts.length && !(rounds && G.round)) return null;
  return (
    <div className="scoreboard">
      {rounds > 0 && G.round > 0 && <div>Round {Math.min(G.round, rounds)} of {rounds}{G.round === rounds && G.step !== 'over' && ', the last one'}</div>}
      {firsts.map((p) => (
        <div key={p} className={sameTeam(G, p, me) ? 'mine' : ''}>
          <TeamTag G={G} pid={p} /><span>{both(G.order.filter((q) => sameTeam(G, p, q)).map(nameOf))}</span><b aria-label={`${score(G, p)} of ${G.vpTarget} points`}>{score(G, p)}<small> / {G.vpTarget}</small></b>
        </div>
      ))}
    </div>
  );
}

function PartnerCards({ G, pid, name }: { G: GameState; pid: PID; name: string }) {
  const pk = pack(G);
  const { hand, dev } = G.players[pid];
  return (
    <div className="partner">
      <Text size="sm" fw={600}><Dot pid={pid} /> {name}'s cards</Text>
      <BundleView bundle={hand ?? {}} resources={pk.resources} />
      {!!dev?.length && <Text size="sm">{dev.map((c) => pk.devCards.find((d) => d.id === c.id)!.name).sort().join(', ')}</Text>}
    </div>
  );
}

function HouseList({ G }: { G: GameState }) {
  const lines = houseLines(G);
  return lines.length ? <Text size="sm" component="div" mt={4}><b>House rules</b><ul className="house-list">{lines.map((l) => <li key={l}>{l}</li>)}</ul></Text> : null;
}

function LogPanel({ G, nameOf, lineOf }: { G: GameState; nameOf: (p: PID) => string; lineOf: (e: LogEntry) => string }) {
  // scroll only the log box (scrollIntoView would also scroll the page on phones)
  const vp = useRef<HTMLDivElement>(null);
  useEffect(() => { if (vp.current) vp.current.scrollTop = vp.current.scrollHeight; }, [G.log.at(-1)!.n, G.turn, G.step]); // a new step can resize the box
  return (
    <ScrollArea className="log" type="auto" viewportRef={vp}>
      {G.log.map((e) => (
        <div key={e.n} className="log-line">
          {e.pid !== undefined ? <><Dot pid={e.pid} size={15} /><span><b>{nameOf(e.pid)}</b> {lineOf(e)}</span></> : <i>{e.text}</i>}
        </div>
      ))}
    </ScrollArea>
  );
}

function Links({ matchID, seat }: { matchID: string; seat: Seat }) {
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>Invite friends</Text>
      <CopyButton value={gameLink(matchID)}>{({ copied, copy }) => <Button size="sm" onClick={copy}>{copied ? 'Copied!' : 'Copy game link'}</Button>}</CopyButton>
      <Text size="sm" fw={600} mt="xs">Your rejoin link</Text>
      <Text size="sm" c="dimmed">Opens your seat on another device. Keep it private: anyone with it can play as you.</Text>
      <CopyButton value={rejoinLink(matchID, seat)}>{({ copied, copy }) => <Button size="sm" variant="light" onClick={copy}>{copied ? 'Copied!' : 'Copy rejoin link'}</Button>}</CopyButton>
    </Stack>
  );
}

function WaitingRoom({ G, me, players, matchID, seat, moves, onLeave, onGuide, takeover }: {
  G: GameState; me: PID; players: MatchPlayer[]; matchID: string; seat: Seat; moves: Moves; onLeave: () => void; onGuide: () => void; takeover: ReactNode;
}) {
  const seated = players.filter((p) => p.name && !G.out.includes(String(p.id))).map((p) => String(p.id));
  const pk = pack(G);
  const seats = G.teams ? [...players].sort((a, b) => G.teams![a.id] - G.teams![b.id] || a.id - b.id) : players;
  const alone = !!G.teams && seated.some((p) => !seated.some((q) => q !== p && sameTeam(G, p, q)));
  const few = seated.length < (G.teams ? 4 : 2);
  return (
    <div className="waiting">
      <Stack maw={520} mx="auto" p="lg">
        <Group justify="space-between"><Title order={2}>Waiting room</Title><Button size="compact-md" variant="light" onClick={onGuide}>How to play</Button></Group>
        <Text c="dimmed">{pk.name} pack · {G.board.hexes.length} hexes · first to {G.vpTarget} points</Text>
        <HouseList G={G} />
        <Stack gap="xs">
          {seats.map((p, i) => {
            const id = String(p.id);
            const out = G.out.includes(id);
            return (
              <Fragment key={id}>
              {G.teams && i % 2 === 0 && <Text size="sm" fw={650} mt={i ? 6 : 0}>Team {teamName(G, id)}{sameTeam(G, me, id) && ' (yours)'}</Text>}
              <Group className="seat" justify="space-between">
                <Group gap="xs"><Dot pid={id} size={26} />{p.name ?? <Text c="dimmed">Empty seat</Text>}{id === me && ' (you)'}{id === G.host && p.name && <Text size="sm" c="dimmed">host</Text>}</Group>
                {(p.name || G.teams) && (
                  <Group gap="xs">
                    {G.teams && !out && !G.out.includes(me) && !sameTeam(G, me, id) && <Button size="compact-sm" variant="light" onClick={() => moves.partner(id)}>Be partners</Button>}
                    {p.name && <>
                    {G.host === me && id !== me && <Button size="compact-sm" variant="subtle" onClick={() => moves.kick(id)}>{out ? 'Put back' : 'Remove'}</Button>}
                    <Badge color={p.isConnected && !out ? 'lamp' : 'gray'} variant={p.isConnected && !out ? 'filled' : 'outline'}>{out ? 'removed' : p.isConnected ? 'online' : 'offline'}</Badge>
                    </>}
                  </Group>
                )}
              </Group>
              </Fragment>
            );
          })}
        </Stack>
        <Links matchID={matchID} seat={seat} />
        {takeover}
        {me === G.host ? (
          <Button size="lg" disabled={few || alone} onClick={() => moves.start(seated)}>
            {few ? `Need at least ${G.teams ? 4 : 2} players` : alone ? 'Everyone needs a partner' : seated.length < players.length ? `Start with ${seated.length} players` : 'Start game'}
          </Button>
        ) : (
          <Text ta="center">{G.out.includes(me) ? 'The host removed you from this game.' : 'Waiting for the host to start…'}</Text>
        )}
        <Button variant="subtle" onClick={() => lobby.leaveMatch(GAME_NAME, matchID, seat).finally(onLeave)}>Leave</Button>
      </Stack>
    </div>
  );
}
