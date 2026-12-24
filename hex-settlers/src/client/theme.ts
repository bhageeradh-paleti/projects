// All visuals in one place. Swap an `icon` for an image path ('/assets/timber.png') to use real art;
// the components render either an emoji/text or an image.
export interface Look { color: string; icon: string; dark?: boolean }

const LOOKS: Record<string, Look> = {
  // resources
  timber: { color: '#2e7d32', icon: '🌲' },
  clay: { color: '#c0623b', icon: '🧱' },
  wool: { color: '#8bc34a', icon: '🐑' },
  grain: { color: '#e9b949', icon: '🌾' },
  ore: { color: '#78849a', icon: '⛰️' },
  spice: { color: '#d35400', icon: '🌶️' },
  // terrains
  woodland: { color: '#3d8b40', icon: '🌲' },
  claypit: { color: '#c97a4b', icon: '🧱' },
  meadow: { color: '#a5d36f', icon: '🐑' },
  farmland: { color: '#efcd6a', icon: '🌾' },
  quarry: { color: '#98a3b6', icon: '⛰️' },
  dunes: { color: '#ead9a6', icon: '🏜️' },
  grove: { color: '#e08e45', icon: '🌶️' },
  random: { color: '#cfd8dc', icon: '❓' },
  // development cards
  ranger: { color: '#6a4c93', icon: '🏹' },
  pathfinders: { color: '#8d6e63', icon: '🛤️' },
  harvest: { color: '#43a047', icon: '🎁' },
  requisition: { color: '#1565c0', icon: '📜' },
  monument: { color: '#f9a825', icon: '🏛️' },
  caravan: { color: '#bf8040', icon: '🐪' },
  // misc
  '3:1': { color: '#ffffff', icon: '⚓' },
  road: { color: '#795548', icon: '🛣️' },
  village: { color: '#795548', icon: '🏠' },
  town: { color: '#795548', icon: '🏰' },
  dev: { color: '#6a4c93', icon: '🃏' },
  longestRoad: { color: '#795548', icon: '🛣️' },
  largestArmy: { color: '#6a4c93', icon: '🛡️' },
};

/** Look for any id; unknown ids (custom packs) get a stable colour and their first letter. */
export function look(id: string): Look {
  if (LOOKS[id]) return LOOKS[id];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return { color: `hsl(${h} 45% 55%)`, icon: id.slice(0, 1).toUpperCase() };
}
export const isImage = (icon: string) => /^\/|\.(png|svg|webp|jpe?g)$/.test(icon);

export const PLAYER_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fb8c00'];
export const playerColor = (pid: string) => PLAYER_COLORS[Number(pid) % PLAYER_COLORS.length];
