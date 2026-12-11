import { useEffect, useState } from 'react';
import { Badge, Button, Group, Modal, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { harborRatios, totalVP } from '../game/rules';
import type { Bundle, DevCardDef, GameState, Pack, PID } from '../game/types';
import { playerColor } from './theme';
import { BundlePicker, BundleView, Icon, strip, sumOf } from './ui';

type Moves = Record<string, (...a: unknown[]) => void>;
interface Common { G: GameState; me: PID; pk: Pack; moves: Moves; nameOf: (p: PID) => string }

export function DiscardDialog({ G, me, pk, moves }: Common) {
  const need = G.pendingDiscard[me] ?? 0;
  const [b, setB] = useState<Bundle>({});
  useEffect(() => setB({}), [need]);
  return (
    <Modal opened={need > 0} onClose={() => {}} withCloseButton={false} title={<b>Discard {need} cards</b>} centered>
      <Stack>
        <Text size="sm">A 7 was rolled and you hold more than {pk.rules.discardLimit} cards. Pick {need} to give back to the bank.</Text>
        <BundlePicker value={b} onChange={setB} resources={pk.resources} max={G.players[me]?.hand ?? {}} total={need} />
        <Button disabled={sumOf(b) !== need} onClick={() => moves.discard(strip(b))}>Discard ({sumOf(b)}/{need})</Button>
      </Stack>
    </Modal>
  );
}

export function VictimDialog({ hex, victims, onPick, onClose, G, nameOf }: {
  hex: string | null; victims: PID[]; onPick: (p: PID) => void; onClose: () => void; G: GameState; nameOf: (p: PID) => string;
}) {
  return (
    <Modal opened={!!hex} onClose={onClose} title={<b>Steal from whom?</b>} centered>
      <Stack>
        {victims.map((p) => (
          <Button key={p} variant="light" color="gray" onClick={() => onPick(p)} leftSection={<span className="dot" style={{ background: playerColor(p) }} />}>
            {nameOf(p)} · {G.players[p].handCount} cards
          </Button>
        ))}
      </Stack>
    </Modal>
  );
}

export function DevPlayDialog({ card, onClose, G, me, pk, moves, nameOf }: Common & { card: DevCardDef | null; onClose: () => void }) {
  const [res, setRes] = useState<string>(pk.resources[0].id);
  const [many, setMany] = useState<Bundle>({});
  const [who, setWho] = useState<PID | null>(null);
  useEffect(() => { setMany({}); setWho(null); }, [card]);
  if (!card) return null;
  const pr = card.prompt ?? { type: 'none' };
  const others = G.order.filter((p) => p !== me);
  let choice: unknown;
  let ready = true;
  if (pr.type === 'resource') choice = res;
  if (pr.type === 'resources') {
    choice = Object.entries(many).flatMap(([r, n]) => Array(n).fill(r));
    ready = sumOf(many) === pr.count;
  }
  if (pr.type === 'player') { choice = who; ready = !!who; }
  return (
    <Modal opened onClose={onClose} title={<Group gap="xs"><Icon id={card.id} size={22} /><b>{card.name}</b></Group>} centered>
      <Stack>
        <Text size="sm">{card.text}</Text>
        {pr.type === 'resource' && (
          <SegmentedControl fullWidth value={res} onChange={setRes} data={pk.resources.map((r) => ({ value: r.id, label: <span><Icon id={r.id} /> {r.name}</span> }))} />
        )}
        {pr.type === 'resources' && <BundlePicker value={many} onChange={setMany} resources={pk.resources} max={G.bank} total={pr.count} />}
        {pr.type === 'player' && (
          <Group>
            {others.map((p) => (
              <Button key={p} variant={who === p ? 'filled' : 'light'} color="gray" onClick={() => setWho(p)} leftSection={<span className="dot" style={{ background: playerColor(p) }} />}>
                {nameOf(p)} ({G.players[p].handCount})
              </Button>
            ))}
          </Group>
        )}
        <Button disabled={!ready} onClick={() => { moves.playDev(card.id, choice); onClose(); }}>Play card</Button>
      </Stack>
    </Modal>
  );
}

export function BankDialog({ opened, onClose, G, me, pk, moves }: Common & { opened: boolean; onClose: () => void }) {
  const ratios = harborRatios(G, me);
  const hand = G.players[me]?.hand ?? {};
  const [give, setGive] = useState<string | null>(null);
  const [get, setGet] = useState<string | null>(null);
  return (
    <Modal opened={opened} onClose={onClose} title={<b>Trade with the bank</b>} centered>
      <Stack>
        <Text size="sm" fw={600}>You give</Text>
        <Group gap="xs">
          {pk.resources.map((r) => (
            <Button key={r.id} size="compact-md" variant={give === r.id ? 'filled' : 'light'} color="gray"
              disabled={(hand[r.id] ?? 0) < ratios[r.id]} onClick={() => setGive(r.id)}>
              <Icon id={r.id} />&nbsp;{ratios[r.id]}:1
            </Button>
          ))}
        </Group>
        <Text size="sm" fw={600}>You get 1</Text>
        <Group gap="xs">
          {pk.resources.map((r) => (
            <Button key={r.id} size="compact-md" variant={get === r.id ? 'filled' : 'light'} color="gray"
              disabled={r.id === give || G.bank[r.id] <= 0} onClick={() => setGet(r.id)}>
              <Icon id={r.id} />&nbsp;{r.name}
            </Button>
          ))}
        </Group>
        <Button disabled={!give || !get || give === get || (hand[give] ?? 0) < ratios[give]} onClick={() => moves.bankTrade(give, get)}>
          Trade {give ? ratios[give] : ''} for 1
        </Button>
        <Text size="xs" c="dimmed">Ratios include any harbors you've built on.</Text>
      </Stack>
    </Modal>
  );
}

/** Compose an offer (active player) or a counter (responder). give/want are from the viewer's side. */
export function ComposeDialog({ opened, onClose, title, initial, onSubmit, G, me, pk }: Common & {
  opened: boolean; onClose: () => void; title: string; initial?: { give: Bundle; want: Bundle }; onSubmit: (give: Bundle, want: Bundle) => void;
}) {
  const [give, setGive] = useState<Bundle>({});
  const [want, setWant] = useState<Bundle>({});
  useEffect(() => { if (opened) { setGive(initial?.give ?? {}); setWant(initial?.want ?? {}); } }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const overlap = pk.resources.some((r) => give[r.id] && want[r.id]);
  return (
    <Modal opened={opened} onClose={onClose} title={<b>{title}</b>} centered size="lg">
      <Stack>
        <Group grow align="flex-start">
          <Stack gap={4}><Text fw={600} size="sm">You give</Text><BundlePicker value={give} onChange={setGive} resources={pk.resources} max={G.players[me]?.hand ?? {}} /></Stack>
          <Stack gap={4}><Text fw={600} size="sm">You get</Text><BundlePicker value={want} onChange={setWant} resources={pk.resources} /></Stack>
        </Group>
        {overlap && <Text size="sm" c="red">Don't give and ask for the same resource.</Text>}
        <Button disabled={!sumOf(give) || !sumOf(want) || overlap} onClick={() => { onSubmit(strip(give), strip(want)); onClose(); }}>Send</Button>
      </Stack>
    </Modal>
  );
}

export function TradeBox({ G, me, pk, moves, nameOf, onCounter }: Common & { onCounter: () => void }) {
  const t = G.trade;
  if (!t || !G.players[me]) return null; // spectators don't trade
  const active = G.turn === me;
  const hand = G.players[me]?.hand ?? {};
  if (active) {
    return (
      <div className="trade-box">
        <Text size="sm" fw={600}>Your offer</Text>
        <Group gap={6} wrap="nowrap"><Text size="sm">Give</Text><BundleView bundle={t.give} resources={pk.resources} /></Group>
        <Group gap={6} wrap="nowrap"><Text size="sm">Get</Text><BundleView bundle={t.want} resources={pk.resources} /></Group>
        <Stack gap={6} mt="xs">
          {G.order.filter((p) => p !== me).map((p) => {
            const r = t.responses[p];
            return (
              <Group key={p} gap={6} justify="space-between" wrap="nowrap">
                <Group gap={6} wrap="nowrap"><span className="dot" style={{ background: playerColor(p) }} /><Text size="sm">{nameOf(p)}</Text></Group>
                {!r && <Badge color="gray" variant="light">thinking…</Badge>}
                {r?.type === 'decline' && <Badge color="red" variant="light">declined</Badge>}
                {r?.type === 'accept' && <Button size="compact-sm" onClick={() => moves.confirmTrade(t.id, p)}>Trade</Button>}
                {r?.type === 'counter' && (
                  <Stack gap={2} align="flex-end">
                    <Text size="xs">Counter: you give <BundleView bundle={r.give} resources={pk.resources} size={13} /> get <BundleView bundle={r.want} resources={pk.resources} size={13} /></Text>
                    <Button size="compact-sm" variant="light" onClick={() => moves.confirmTrade(t.id, p)}
                      disabled={!Object.entries(r.give).every(([k, n]) => (hand[k] ?? 0) >= n)}>Accept counter</Button>
                  </Stack>
                )}
              </Group>
            );
          })}
        </Stack>
        <Button mt="xs" size="compact-sm" variant="subtle" color="red" onClick={() => moves.cancelTrade()}>Cancel offer</Button>
      </div>
    );
  }
  const mine = t.responses[me];
  const canAccept = Object.entries(t.want).every(([k, n]) => (hand[k] ?? 0) >= n);
  return (
    <div className="trade-box incoming">
      <Text size="sm" fw={600}>{nameOf(G.turn)} wants to trade</Text>
      <Group gap={6} wrap="nowrap"><Text size="sm">You get</Text><BundleView bundle={t.give} resources={pk.resources} /></Group>
      <Group gap={6} wrap="nowrap"><Text size="sm">You give</Text><BundleView bundle={t.want} resources={pk.resources} /></Group>
      <Group gap="xs" mt="xs">
        <Button size="compact-sm" disabled={!canAccept} variant={mine?.type === 'accept' ? 'filled' : 'light'} onClick={() => moves.respondTrade(t.id, { type: 'accept' })}>Accept</Button>
        <Button size="compact-sm" color="red" variant={mine?.type === 'decline' ? 'filled' : 'light'} onClick={() => moves.respondTrade(t.id, { type: 'decline' })}>Decline</Button>
        <Button size="compact-sm" color="gray" variant={mine?.type === 'counter' ? 'filled' : 'light'} onClick={onCounter}>Counter</Button>
      </Group>
      {!canAccept && <Text size="xs" c="dimmed">You don't have what they're asking for.</Text>}
    </div>
  );
}

export function EndDialog({ G, nameOf, onHome }: { G: GameState; nameOf: (p: PID) => string; onHome: () => void }) {
  const [open, setOpen] = useState(true);
  if (!G.winner) return null;
  const ranked = [...G.order].sort((a, b) => totalVP(G, b) - totalVP(G, a));
  return (
    <Modal opened={open} onClose={() => setOpen(false)} centered title={<b>Game over</b>}>
      <Stack align="center">
        <Title order={2} style={{ color: playerColor(G.winner) }}>🏆 {nameOf(G.winner)} wins!</Title>
        {ranked.map((p) => (
          <Group key={p} justify="space-between" w="100%">
            <Group gap={6}><span className="dot" style={{ background: playerColor(p) }} />{nameOf(p)}</Group>
            <Text fw={700}>{totalVP(G, p)} pts</Text>
          </Group>
        ))}
        <Group><Button variant="light" onClick={() => setOpen(false)}>View board</Button><Button onClick={onHome}>New game</Button></Group>
      </Stack>
    </Modal>
  );
}
