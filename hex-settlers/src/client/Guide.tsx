import { useState, type ReactNode } from 'react';
import { Button, Group, Modal, Stack, Switch, Text, Title } from '@mantine/core';
import { edgeKey } from '../game/hex';
import { pack as packOf, standardRules } from '../game/rules';
import type { GameState, MapHarbor, Pack } from '../game/types';
import { Building, HarborMark, HexTile, Island, Road, Robber } from './svg';
import { BundleView, Icon, Swatch } from './ui';

const KEY = 'hexsettlers.hints'; // 'on' or 'off'; nothing = on until the first finished game
export function useHints() {
  const [on, set] = useState(() => localStorage.getItem(KEY) !== 'off');
  const setHints = (v: boolean) => { localStorage.setItem(KEY, v ? 'on' : 'off'); set(v); };
  return { on, setHints, learned: () => { if (!localStorage.getItem(KEY)) setHints(false); } };
}

// ---- the pictures: three tiles that share the corner 1,1 ----
type Tile = [q: number, r: number, terrain: string, number: number | null];
const TRIO: Tile[] = [[0, 0, 'woodland', 8], [1, 0, 'claypit', 5], [0, 1, 'meadow', 10]];
const Scene = ({ label, tiles = TRIO, harbor, box = '-75 -80 260 245', children }: { label: string; tiles?: Tile[]; harbor?: MapHarbor; box?: string; children?: ReactNode }) => (
  <svg className="sea scene" viewBox={box} role="img" aria-label={label}>
    <Island hexes={tiles.map(([q, r]) => ({ q, r }))} />
    {harbor && <HarborMark {...harbor} />}
    {tiles.map(([q, r, terrain, number]) => <HexTile key={`${q},${r}`} q={q} r={r} terrain={terrain} number={number} />)}
    {children}
  </svg>
);
const Points = ({ n }: { n: number }) => <b className="points">{n}<Icon id="star" size={18} /></b>;

function pages(p: Pack, G?: GameState): { title: string; body: ReactNode }[] {
  const { road, village, town } = p.pieces;
  const [r, v, t] = [road, village, town].map((x) => x.name.toLowerCase());
  const army = p.devCards.find((c) => c.army);
  const vpCard = p.devCards.find((c) => c.vp);
  const rules = p.rules;
  const extra = [
    G?.house.teams && 'You and your partner win together, on the points you have between you. You see each other\'s cards, trade as usual, and nothing you do can take cards from your partner.',
    G?.house.hiddenMap && 'Everyone starts on the coast. Tiles with a question mark are hidden: the first road or building to reach one uncovers it for everyone. Its owner takes a card from that tile, except while placing the first villages and roads. The Bandit can\'t go to a hidden tile.'.replace('Bandit', p.robberName),
    !!G?.house.rounds && `The game stops after ${G.house.rounds} rounds if nobody has reached ${G.vpTarget} points. Then the most points win, secret ones too. A tie is shared.`,
  ].filter((x) => typeof x === 'string');
  return [
    {
      title: 'The goal',
      body: <>
        <Text>Settle the island. {G?.house.teams ? 'The first team' : 'The first player'} to {G?.vpTarget ?? rules.victoryTarget} points wins{G ? '' : ' a standard game'}.</Text>
        <ul className="guide-list">
          <li><Icon id="village" size={34} />Each {v}<Points n={village.vp} /></li>
          <li><Icon id="town" size={34} />Each {t}<Points n={town.vp} /></li>
          <li><Icon id="longestRoad" size={34} />{p.awards.road}: the longest road, {rules.longestRoadMin} or more<Points n={rules.awardVP} /></li>
          {army && <li><Icon id="largestArmy" size={34} />{p.awards.army}: the most {army.name} cards played, {rules.largestArmyMin} or more<Points n={rules.awardVP} /></li>}
          {vpCard && <li><Icon id={vpCard.id} size={34} />Each {vpCard.name} card, which only you can see<Points n={vpCard.vp!} /></li>}
        </ul>
      </>,
    },
    ...(extra.length ? [{ title: 'In this game', body: <Stack gap="sm">{extra.map((x) => <Text key={x}>{x}</Text>)}</Stack> }] : []),
    {
      title: 'Tiles pay you',
      body: <>
        <Scene label={`A ${v} where three tiles meet`}><Building kind="village" at="1,1" pid="0" /></Scene>
        <Text>On every turn two dice are rolled. Each tile with that number pays <b>1 card</b> to every {v} on its corners, and <b>{town.produce}</b> to every {t}. It doesn't matter whose turn it is.</Text>
        <Text>The dots show how often a number comes up: <b>6 and 8</b> the most, 2 and 12 the least.</Text>
        <div className="makes">{p.terrains.filter((x) => x.produces).map((x) => <span key={x.id}><Swatch id={x.produces!} size={34} /><small>{x.name}: {p.resources.find((y) => y.id === x.produces)!.name}</small></span>)}</div>
      </>,
    },
    {
      title: 'Your turn',
      body: <ol className="guide-steps">
        <li><b>Roll the dice.</b> Everyone collects their cards.</li>
        <li><b>Trade and build</b> as much as you can and like, in any order.</li>
        <li><b>End your turn.</b>{(G?.house ?? standardRules(p)).turnSeconds > 0 && ` You have ${(G?.house ?? standardRules(p)).turnSeconds} seconds${G ? '' : ' in a standard game'}; when they run out, the turn ends by itself.`}</li>
      </ol>,
    },
    {
      title: 'Building',
      body: <>
        <Scene label={`A ${v}, two ${r}s and a ${t}`}>
          <Road at={edgeKey('-1,1', '0,2')} pid="0" /><Road at={edgeKey('0,2', '1,1')} pid="0" />
          <Building kind="village" at="-1,1" pid="0" /><Building kind="town" at="1,1" pid="0" />
        </Scene>
        <div className="guide-costs">
          {(['road', 'village', 'town'] as const).map((k) => <div key={k}><Icon id={k} size={26} /><span>{p.pieces[k].name}</span><BundleView bundle={p.pieces[k].cost} resources={p.resources} /></div>)}
          <div><Icon id="dev" size={26} /><span>Card</span><BundleView bundle={p.devCardCost} resources={p.resources} /></div>
        </div>
        <Text>A {v} goes at the end of your {r}, at least two {r}s away from any other {v} or {t}. A {t} replaces one of your {v}s.</Text>
      </>,
    },
    {
      title: `A 7 and the ${p.robberName}`,
      body: <>
        <Scene label={`The ${p.robberName} on a tile`}><Building kind="village" at="1,1" pid="1" /><Robber q={0} r={0} /></Scene>
        <Text>Nobody collects on a 7. Anyone with more than {G?.house.discardLimit ?? rules.discardLimit} cards gives half of them back.</Text>
        <Text>Then whoever rolled moves the {p.robberName}. The tile it stands on pays nothing, and they steal a card from a player next to it.</Text>
      </>,
    },
    {
      title: 'Trading',
      body: <>
        <Scene label="A harbor next to a village" tiles={[[0, 0, 'farmland', 9], [0, 1, 'quarry', 6]]} harbor={{ q: 0, r: 0, side: 1, kind: 'ore' }} box="-100 -80 270 245"><Building kind="village" at="1,1" pid="0" /></Scene>
        <Text><b>With each other:</b> on your turn, offer any cards for any others. The others accept, decline or suggest something else.</Text>
        <Text><b>With the bank:</b> {rules.bankRatio} cards of one kind for any 1. Build at a harbor to pay less: {rules.genericHarborRatio} of any kind, or {rules.specificHarborRatio} of the kind on its sail.</Text>
      </>,
    },
    {
      title: 'Cards',
      body: <>
        <Text>Buy a card to get one of these at random. You can play one a turn, but not on the turn you buy it.</Text>
        <ul className="guide-list">{p.devCards.map((c) => <li key={c.id}><Swatch id={c.id} size={38} /><span><b>{c.name}</b> {c.text}</span></li>)}</ul>
      </>,
    },
  ];
}

/** How to play, a page at a time. With a game it uses that game's rules; without one, the standard ones. */
export function Guide({ opened, onClose, pack, G, hints }: { opened: boolean; onClose: () => void; pack?: Pack; G?: GameState; hints: ReturnType<typeof useHints> }) {
  const [at, setAt] = useState(0);
  const all = opened ? pages(pack ?? packOf(G!), G) : [];
  const page = all[Math.min(at, all.length - 1)];
  return (
    <Modal opened={opened} onClose={onClose} size="lg" centered xOffset={8} title={<b>How to play</b>}>
      {page && (
        <Stack className="guide">
          <div className="guide-page" key={at}><Title order={3}>{page.title}</Title>{page.body}</div>
          <Group justify="space-between" wrap="nowrap">
            <Button variant="default" disabled={!at} onClick={() => setAt(at - 1)}>Back</Button>
            <nav className="dots" aria-label="Pages">{all.map((x, i) => <button key={x.title} aria-label={x.title} aria-current={i === at ? 'page' : undefined} onClick={() => setAt(i)} />)}</nav>
            {at < all.length - 1 ? <Button onClick={() => setAt(at + 1)}>Next</Button> : <Button onClick={() => { setAt(0); onClose(); }}>Done</Button>}
          </Group>
          <Switch size="sm" label="Show hints while I play" checked={hints.on} onChange={(e) => hints.setHints(e.currentTarget.checked)} />
        </Stack>
      )}
    </Modal>
  );
}
