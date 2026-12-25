// Which picture and colour each id uses. The drawings are in art.ts, the interface colours in styles.css.
import { DRAWN } from './art';

export interface Look { color: string; icon: string }

/** To use an image instead of the built-in drawing, put it in public/assets/ and name it here: `timber: '/assets/timber.png'`. */
const IMAGES: Record<string, string> = {};

/** What a card's picture sits on. */
const COLORS: Record<string, string> = {
  timber: '#8dbb78', clay: '#e6a583', wool: '#b5d787', grain: '#7d4e22', ore: '#b3bfd1', spice: '#eec07e',
  bandit: '#b9a3d8', pathfinders: '#b9a3d8', harvest: '#b9a3d8', requisition: '#b9a3d8', monument: '#b9a3d8', caravan: '#b9a3d8',
  dev: '#4f3b78', // the back of a card
};

/** Look for any id. Unknown ids (custom packs) get a stable colour and their first letter. */
export function look(id: string): Look {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { color: COLORS[id] ?? `hsl(${h} 45% 62%)`, icon: IMAGES[id] ?? (DRAWN.has(id) ? id : id.slice(0, 1).toUpperCase()) };
}
export const isImage = (icon: string) => /^\/|\.(png|svg|webp|jpe?g)$/.test(icon);
export const isDrawn = (icon: string) => DRAWN.has(icon);

/** Each player has a colour, a text colour that reads on it, and a shape, so colour is never the only clue. */
const PLAYERS = [
  { color: '#c81e3a', on: '#ffffff', shape: 'M-3.2 0a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0Z' },
  { color: '#1f4fd8', on: '#ffffff', shape: 'M0-3.8 3.8 3H-3.8Z' },
  { color: '#fffaf0', on: '#17130e', shape: 'M-3-3H3V3H-3Z' },
  { color: '#00b8c4', on: '#17130e', shape: 'M0-4.2 4.2 0 0 4.2-4.2 0Z' },
  { color: '#a855f7', on: '#17130e', shape: 'M0.0 -4.9L1.2 -1.7L4.7 -1.5L2.0 0.6L2.9 4.0L0.0 2.1L-2.9 4.0L-2.0 0.6L-4.7 -1.5L-1.2 -1.7Z' },
  { color: '#f58a1f', on: '#17130e', shape: 'M-1.4-4.1H1.4V-1.4H4.1V1.4H1.4V4.1H-1.4V1.4H-4.1V-1.4H-1.4Z' },
  { color: '#b6e33d', on: '#17130e', shape: 'M-4.2 0a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0ZM-1.9 0a1.9 1.9 0 1 1 3.8 0a1.9 1.9 0 1 1-3.8 0Z' },
  { color: '#23202b', on: '#ffffff', shape: 'M-4-3.6H4V-1H-4ZM-4 1H4V3.6H-4Z' },
];
export const player = (pid: string) => PLAYERS[Number(pid) % PLAYERS.length];
