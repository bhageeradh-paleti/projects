// Plays the animation and sound for each thing that happens. It only decorates: the page already shows the new
// state when an effect starts, and nothing waits for one to finish.
import { graphOf, hexPx, parseHex } from '../game/hex';
import { pack } from '../game/rules';
import type { Bundle, GameState, LogEntry, PID } from '../game/types';
import { play } from './sounds';
import { S } from './svg';
import { isDrawn, isImage, look, player } from './theme';

/** True when nothing should move: the device asks for reduced motion, or the tab is in the background. */
export const calm = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Coming back after missing this many events shows the result without replaying them. */
const BACKLOG = 20; // one roll at a table of 8 can be 15
const FACE_DOWN = 'dev';
const OTHERS = 0.45; // volume for what other players do

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
const byData = (key: string, id: string) => find(`[data-${key}=${JSON.stringify(id)}]`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const done = (a?: Animation) => a?.finished.catch(() => undefined); // a cancelled animation is finished too

function middle(el: Element): [number, number] {
  const b = el.getBoundingClientRect();
  return [b.x + b.width / 2, b.y + b.height / 2];
}

function make(className: string, ...children: Node[]) {
  const d = document.createElement('div');
  d.className = className;
  d.append(...children);
  return d;
}
function picture(id: string, size: number): Node {
  const { icon } = look(id);
  if (isImage(icon)) return Object.assign(new Image(size, size), { src: icon });
  if (!isDrawn(icon)) return document.createTextNode(icon);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'use'));
  (svg.firstChild as Element).setAttribute('href', `#art-${icon}`);
  return svg;
}

/** Moves a small card (or an award badge) from one thing on the page to another. */
async function fly(from: Element | null, to: Element | null, id: string, { delay = 0, bare = false } = {}) {
  if (!from || !to || calm()) return wait(delay);
  const [a, b] = [middle(from), middle(to)];
  const el = make(bare ? 'fly' : 'fly fly-card', picture(id, bare ? 64 : 46));
  el.style.setProperty('--r', look(id).color);
  document.body.append(el);
  const at = (x: number, y: number, scale: number, turn: number) => `translate(${x - el.offsetWidth / 2}px, ${y - el.offsetHeight / 2}px) scale(${scale}) rotate(${turn}deg)`;
  await done(el.animate([
    { transform: at(...a, 0.3, -14), opacity: 0 },
    { transform: at((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 40, 1, 8), opacity: 1, offset: 0.45 },
    { transform: at(...b, 0.85, 0), opacity: 1 },
  ], { duration: 620, delay, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'both' }));
  el.remove();
}

const move = (el: Element | null, frames: Keyframe[], duration: number, easing = 'ease-out') => (el && !calm() ? done(el.animate(frames, { duration, easing })) : undefined);

function dust(piece: Element) {
  const fx = find('[data-fx]');
  const where = piece.parentElement?.getAttribute('transform');
  if (!fx || !where || calm()) return;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('transform', where);
  fx.append(g);
  for (let i = 0; i < 8; i++) {
    const puff = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    puff.setAttribute('cy', '8');
    puff.setAttribute('r', '4');
    puff.setAttribute('fill', '#f3e2bd');
    g.append(puff);
    const a = (i * Math.PI) / 4;
    puff.animate([{ opacity: 0.95 }, { transform: `translate(${Math.cos(a) * 26}px, ${Math.sin(a) * 12}px)`, opacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'forwards' });
  }
  setTimeout(() => g.remove(), 500);
}

/** A strip across the board in the player's colour. */
export function banner(text: string, pid: PID) {
  const b = find('.banner');
  if (!b || calm()) return;
  b.textContent = text;
  b.style.setProperty('--c', player(pid).color);
  b.style.setProperty('--on', player(pid).on);
  b.getAnimations().forEach((a) => a.cancel());
  // easing belongs to the first step only; over the whole timeline it would fade the banner at once
  b.animate([
    { transform: 'translateX(-60%)', opacity: 0, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    { transform: 'none', opacity: 1, offset: 0.18 },
    { transform: 'none', opacity: 1, offset: 0.78 },
    { transform: 'translateX(60%)', opacity: 0 },
  ], { duration: 1600 });
}

/** The played card grows in the middle for everyone to read. */
async function showCard(from: Element | null, id: string, name: string, text: string) {
  const board = find('.board-area');
  if (!from || !board || calm()) return;
  const [title, body] = [document.createElement('h3'), document.createElement('p')];
  title.textContent = name;
  body.textContent = text;
  const art = make('card-art', picture(id, 150));
  const el = make('fly show-card', art, title, body);
  el.style.setProperty('--r', look(id).color);
  document.body.append(el);
  const [w, h] = [el.offsetWidth / 2, el.offsetHeight / 2];
  const [x, y] = middle(from);
  const [bx, byRaw] = middle(board);
  const by = Math.max(h + 10, Math.min(byRaw, innerHeight - h - 10)); // a phone may be scrolled past the board
  const at = (px: number, py: number, s: number) => `translate(${px - w}px, ${py - h}px) scale(${s})`;
  await done(el.animate([
    { transform: at(x, y, 0.3), opacity: 0.4, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    { transform: at(bx, by, 1), opacity: 1, offset: 0.3 },
    { transform: at(bx, by, 1.03), opacity: 1, offset: 0.8 },
    { transform: at(bx, by - 30, 1.12), opacity: 0 },
  ], { duration: 1900 }));
  el.remove();
}

function confetti() {
  const board = find('.board-area');
  if (!board || calm()) return;
  const b = board.getBoundingClientRect();
  const colors = ['var(--accent)', 'var(--card)', ...['0', '1', '3'].map((p) => player(p).color)];
  for (let i = 0; i < 70; i++) {
    const c = make('fly');
    c.style.cssText = `width:9px;height:14px;border-radius:2px;background:${colors[i % 5]}`;
    document.body.append(c);
    const x = b.x + Math.random() * b.width;
    void done(c.animate([
      { transform: `translate(${x}px, ${b.y - 20}px)`, opacity: 1 },
      { transform: `translate(${x + Math.random() * 160 - 80}px, ${b.y + b.height * 0.95}px) rotate(${Math.random() * 1400 - 700}deg)`, opacity: 0 },
    ], { duration: 1600 + Math.random() * 1400, delay: Math.random() * 500, easing: 'cubic-bezier(.2, .5, .6, 1)', fill: 'both' }))!.then(() => c.remove());
  }
}

/** Where the cards for `r` come from: tiles just uncovered, tiles with the rolled number, or the ones round a village just placed. */
function sources(G: GameState, pid: PID, r: string, rolled: boolean, found?: string[]): Element[] {
  const corners = graphOf(G.board).hexCorners;
  const sum = G.dice ? G.dice[0] + G.dice[1] : 0;
  const terrains = new Set(pack(G).terrains.filter((t) => t.produces === r).map((t) => t.id));
  return G.board.hexes
    .filter((h) => terrains.has(h.terrain) && (found ? found.includes(h.id) : rolled
      ? h.number === sum && h.id !== G.robber && corners[h.id].some((v) => G.buildings[v]?.owner === pid)
      : corners[h.id].some((v) => v === G.lastVillage)))
    .map((h) => byData('hex', h.id))
    .filter((el) => el !== null);
}

/**
 * Plays everything that happened between two states. `hold` lets the hand count each gained card as it lands:
 * it is called with the cards on their way, then with -1 for each one that arrives.
 */
export function playEvents(prev: GameState, G: GameState, me: PID, fresh: LogEntry[], hold: (cards: Bundle) => void) {
  if (fresh.length > BACKLOG) return;
  const p = pack(G);
  const board = find('.board-area');
  const rolled = fresh.some((e) => e.ev?.k === 'roll');
  /** A player's hand: mine at the bottom of the page, anyone else's in their panel. */
  const seat = (pid: PID, r?: string) => (pid === me && ((r && byData('card', r)) || find('.hand'))) || byData('player', pid);
  /** Resources I now have more (1) or fewer (-1) of, so my own cards can be shown face up. */
  const mine = (sign: 1 | -1) => p.resources.map((r) => r.id).filter((r) => sign * ((G.players[me]?.hand?.[r] ?? 0) - (prev.players[me]?.hand?.[r] ?? 0)) > 0);

  for (const { ev, pid } of fresh) {
    if (!ev || pid === undefined) continue;
    const volume = pid === me ? 1 : OTHERS;
    switch (ev.k) {
      case 'roll': // the dice themselves are in Dice, because they start before the result is shown
        for (const h of G.board.hexes) {
          if (h.number !== ev.dice[0] + ev.dice[1] || h.id === G.robber) continue;
          void move(byData('hex', h.id), [{ transform: 'none', filter: 'none' }, { transform: 'translateY(-7px) scale(1.06)', filter: 'brightness(1.22) saturate(1.15)', offset: 0.3 }, { transform: 'none', filter: 'none' }], 1100);
        }
        break;
      case 'reveal':
        play('reveal', volume);
        for (const id of ev.hexes) void move(byData('hex', id), [{ transform: 'scale(0, 1.12)', filter: 'brightness(2)' }, { transform: 'scale(1.08)', filter: 'brightness(1.4)', offset: 0.6 }, { transform: 'none', filter: 'none' }], 520);
        // falls through: the finder's cards come off those tiles
      case 'gain': {
        const cards = Object.entries(ev.cards).flatMap(([r, n]) => Array<string>(n).fill(r));
        const holding = pid === me && !calm();
        if (holding) hold(ev.cards);
        const found = ev.k === 'reveal' ? ev.hexes : undefined;
        cards.forEach((r, i) => {
          const from = sources(G, pid, r, rolled, found);
          void fly(from[i % from.length] ?? board, seat(pid, r), r, { delay: (found ? 480 : 180) + i * 130 }).then(() => {
            if (holding) hold({ [r]: -1 });
            play('gain', volume, i);
          });
        });
        break;
      }
      case 'build': {
        const el = byData('spot', ev.at);
        play(ev.piece, volume);
        if (!el) break;
        if (ev.piece === 'road') {
          for (const line of el.querySelectorAll('path')) {
            const l = line.getTotalLength();
            void move(line, [{ strokeDasharray: `${l} ${l}`, strokeDashoffset: l, opacity: 0 }, { opacity: 1, offset: 0.05 }, { strokeDasharray: `${l} ${l}`, strokeDashoffset: 0 }], 340);
          }
        } else if (ev.piece === 'village') {
          void move(el, [{ transform: 'translateY(-70px)', opacity: 0 }, { transform: 'scale(1.12, .78)', opacity: 1, offset: 0.5 }, { transform: 'translateY(-7px) scale(.95, 1.06)', offset: 0.72 }, { transform: 'none' }], 460, 'cubic-bezier(.5, 0, .6, 1)')
            ?.then(() => dust(el));
        } else {
          void move(el, [{ transform: 'scale(.9, .7)' }, { transform: 'scale(1.25, .45)', filter: 'brightness(1.8)', offset: 0.22 }, { transform: 'scale(1.12, 1.28)', filter: 'brightness(1.4)', offset: 0.6 }, { transform: 'none', filter: 'none' }], 590);
        }
        break;
      }
      case 'trade': {
        play('trade', volume);
        const other = (r: string) => (ev.with ? seat(ev.with, r) : byData('act', 'bank'));
        const few = (b: Bundle) => Object.entries(b).flatMap(([r, n]) => Array<string>(n).fill(r)).slice(0, 5);
        few(ev.give).forEach((r, i) => void fly(seat(pid, r), other(r), r, { delay: i * 70 }));
        few(ev.get).forEach((r, i) => void fly(other(r), seat(pid, r), r, { delay: 120 + i * 70 }));
        break;
      }
      case 'buy': {
        play('buy', volume);
        const card = pid === me ? byData('card', G.players[me]?.dev?.at(-1)?.id ?? '') : null;
        // hidden until the face-down card reaches it, then it turns over
        void move(card, [{ opacity: 0, offset: 0 }, { opacity: 0, transform: 'rotateY(90deg)', offset: 0.7 }, { opacity: 1, transform: 'rotateY(90deg)', offset: 0.7 }, { opacity: 1, transform: 'none' }], 880, 'linear');
        void fly(byData('act', 'dev'), card ?? seat(pid), FACE_DOWN);
        break;
      }
      case 'play': {
        play('play', volume);
        const def = p.devCards.find((c) => c.id === ev.card);
        if (def) void showCard((pid === me && byData('card', ev.card)) || seat(pid), def.id, def.name, def.text);
        break;
      }
      case 'discard': {
        play('discard', volume);
        const shown = pid === me ? mine(-1) : [];
        for (let i = 0; i < Math.min(ev.n, 4); i++) void fly(seat(pid, shown[i % shown.length]), board, shown[i % shown.length] ?? FACE_DOWN, { delay: i * 80 });
        break;
      }
      case 'robber': {
        play('bandit', volume);
        const [from, to] = [prev.robber, ev.hex].map((id) => hexPx(...parseHex(id), S));
        const [dx, dy] = [from[0] - to[0], from[1] - to[1]];
        void move(find('.robber'), [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx / 2}px, ${dy / 2 - 46}px) scale(1.25)`, offset: 0.5 }, { transform: 'scale(1.1, .85)', offset: 0.88 }, { transform: 'none' }], 620, 'ease-in-out');
        if (!ev.victim) break;
        const victim = ev.victim;
        const known = pid === me ? mine(1) : victim === me ? mine(-1) : [];
        const card = known.length === 1 ? known[0] : undefined; // only the two players involved know which card it was
        void wait(600).then(() => { play('steal', victim === me ? 1 : volume); return fly(seat(victim, card), seat(pid, card), card ?? FACE_DOWN); });
        break;
      }
      case 'award': {
        const old = ev.award === 'road' ? prev.longestRoad.holder : prev.largestArmy.holder;
        const id = ev.award === 'road' ? 'longestRoad' : 'largestArmy';
        void wait(500).then(() => { play('award', volume); return fly(old ? byData('player', old) : board, byData('player', pid), id, { bare: true }); });
        break;
      }
      case 'win':
        play('win');
        confetti();
        break;
    }
  }
}
