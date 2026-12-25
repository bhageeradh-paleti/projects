import { Fragment, useEffect, useState } from 'react';
import { Alert, Button, Group, Modal, Stack, Text, Title, Tooltip } from '@mantine/core';
import { GAME_NAME } from '../game/game';
import { sameTeam, score, totalVP } from '../game/rules';
import type { GameState, PID, PlayerStats } from '../game/types';
import { getSeat, lobby, navigate, setSeat, type Seat } from './api';
import { Dot, Icon, teamName, TeamTag } from './ui';

export const both = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
export const winText = (G: GameState, nameOf: (p: PID) => string) => `${both(G.winners.map(nameOf))} ${G.winners.length > 1 ? 'win' : 'wins'}!`;

/** The next game with the same friends. A finished game takes no more moves, so this goes through the lobby. */
export function useRematch(matchID: string, seat: Seat, name: string, over: boolean, teams: GameState['teams']) {
  const [who, setWho] = useState<string[]>([]); // who has asked for one
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!over) return;
    const look = async () => {
      try {
        const { nextMatchID } = await lobby.getMatch(GAME_NAME, matchID) as { nextMatchID?: string };
        if (nextMatchID) setWho((await lobby.getMatch(GAME_NAME, nextMatchID)).players.flatMap((p) => p.name ?? []));
      } catch { /* the next look may work */ }
    };
    look();
    const t = setInterval(look, 3000);
    return () => clearInterval(t);
  }, [over, matchID]);

  const join = async () => {
    setBusy(true);
    setError(false);
    try {
      // the first to ask creates the game; everyone after gets the same one
      const { players, setupData } = await lobby.getMatch(GAME_NAME, matchID);
      const partners = teams && players.map((p) => String(p.id)).sort((a, b) => teams[a] - teams[b]);
      const { nextMatchID } = await lobby.playAgain(GAME_NAME, matchID, { ...seat, unlisted: true, ...(partners && { setupData: { ...setupData, partners } }) });
      if (!getSeat(nextMatchID)) {
        const take = (playerID?: PID) => lobby.joinMatch(GAME_NAME, nextMatchID, { playerID, playerName: name });
        const res = await take(seat.playerID).catch(() => take()); // a new friend may have my old seat
        setSeat(nextMatchID, { playerID: res.playerID, credentials: res.playerCredentials });
      }
      navigate(`/game/${nextMatchID}`);
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  const ask = who.length ? `${both(who)} ${who.length > 1 ? 'want' : 'wants'} a rematch` : null;
  return { ask, busy, error, join };
}

const odds = (total: number) => (6 - Math.abs(total - 7)) / 36;

function DiceChart({ dice }: { dice: number[] }) {
  const rolls = dice.reduce((s, n) => s + n, 0);
  const totals = Array.from({ length: 11 }, (_, i) => i + 2);
  const top = Math.max(1, ...totals.map((t) => Math.max(dice[t], rolls * odds(t))));
  const pct = (n: number) => `${(n / top) * 100}%`;
  return (
    <figure className="dice-chart">
      <figcaption><b>Dice</b> <span>{rolls} roll{rolls === 1 ? '' : 's'}</span> <span className="key"><i className="k-bar" />rolled</span> <span className="key"><i className="k-line" />what the odds expect</span></figcaption>
      <div className="bars" role="img" aria-label={`How often each total was rolled: ${totals.map((t) => `${t}: ${dice[t]}`).join(', ')}`}>
        {totals.map((t) => (
          <Tooltip key={t} label={`${t} came up ${dice[t]} time${dice[t] === 1 ? '' : 's'}; the odds expect ${(rolls * odds(t)).toFixed(1)}`}>
            <div className="col">
              <div className="plot">
                <div className="bar" style={{ height: pct(dice[t]) }} />
                <div className="expect" style={{ bottom: pct(rolls * odds(t)) }} />
                <span className="times" style={{ bottom: pct(Math.max(dice[t], rolls * odds(t))) }}>{dice[t]}</span>
              </div>
              <div className="total">{t}</div>
            </div>
          </Tooltip>
        ))}
      </div>
    </figure>
  );
}

const COLUMNS: [string, string, (s: PlayerStats) => number][] = [
  ['Got', 'Cards collected from rolls', (s) => s.got],
  ['Robbed', 'Cards other players took', (s) => s.robbed],
  ['Discards', 'Cards given up on a 7', (s) => s.discarded],
  ['Trades', 'Trades with players and the bank', (s) => s.trades],
];

function StatsView({ G, nameOf }: { G: GameState; nameOf: (p: PID) => string }) {
  const { players, dice } = G.stats!;
  const ranked = [...G.order].sort((a, b) => score(G, b) - score(G, a) || (G.teams?.[a] ?? 0) - (G.teams?.[b] ?? 0) || totalVP(G, b) - totalVP(G, a));
  /** Whoever has the most of something, if anyone has any. */
  const most = (f: (s: PlayerStats) => number, say: (n: number) => string) => {
    const best = Math.max(...G.order.map((p) => f(players[p])));
    return best >= 1 ? <><b>{both(G.order.filter((p) => f(players[p]) === best).map(nameOf))}</b>, {say(Math.round(best))}</> : null;
  };
  const titles = [
    ['Luckiest', most((s) => s.got - s.due, (n) => `${n} card${n === 1 ? '' : 's'} above the odds`)],
    ['Most robbed', most((s) => s.robbed, (n) => `${n} card${n === 1 ? '' : 's'}`)],
    ['Slowest', most((s) => s.ms / 1000, (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} in total`)],
  ] as const;
  return (
    <>
      <table className="stats">
        <thead><tr><th scope="col">Player</th><th scope="col">Points</th>{COLUMNS.map(([h, title]) => <th key={h} scope="col" title={title}>{h}</th>)}</tr></thead>
        <tbody>
          {ranked.map((p, i) => (
            <Fragment key={p}>
              {G.teams && !(i && sameTeam(G, p, ranked[i - 1])) && (
                <tr className="team"><th scope="row"><span><TeamTag G={G} pid={p} />Team {teamName(G, p)}</span></th><td><b>{score(G, p)}</b></td><td colSpan={COLUMNS.length} /></tr>
              )}
              <tr>
                <th scope="row"><span><Dot pid={p} size={22} /><span>{nameOf(p)}</span></span></th>
                <td>{G.teams ? totalVP(G, p) : <b>{totalVP(G, p)}</b>}</td>
                {COLUMNS.map(([h, , f]) => <td key={h}>{f(players[p])}</td>)}
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
      {dice.some(Boolean) && <DiceChart dice={dice} />}
      <dl className="titles">{titles.map(([name, who]) => who && <div key={name}><dt>{name}</dt><dd>{who}</dd></div>)}</dl>
    </>
  );
}

export function EndDialog({ G, nameOf, opened, onClose, onHome, rematch }: {
  G: GameState; nameOf: (p: PID) => string; opened: boolean; onClose: () => void; onHome: () => void; rematch: ReturnType<typeof useRematch>;
}) {
  if (!G.winner) return null;
  return (
    <Modal opened={opened} onClose={onClose} centered size="lg" xOffset={8} title={<b>Game over</b>}>
      <Stack>
        <Stack align="center" gap="xs">
          <Icon id="trophy" size={72} />
          <Title order={2} ta="center">{winText(G, nameOf)}</Title>
          {rematch.ask && <Text fw={650} ta="center" role="status">{rematch.ask}</Text>}
          <Group gap="xs" justify="center">
            <Button onClick={rematch.join} loading={rematch.busy}>{rematch.ask ? 'Join rematch' : 'Rematch'}</Button>
            <Button variant="default" onClick={onClose}>View board</Button>
            <Button variant="subtle" onClick={onHome}>Home</Button>
          </Group>
          {rematch.error && <Alert color="red">That didn't work. The rematch may be full, or the server may have restarted.</Alert>}
        </Stack>
        <StatsView G={G} nameOf={nameOf} />
      </Stack>
    </Modal>
  );
}
