import { LobbyClient } from 'boardgame.io/client';
import type { MapDef } from '../game/types';

// In dev the Vite server and the game server run on different ports.
export const SERVER = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:8000` : location.origin;
export const lobby = new LobbyClient({ server: SERVER });

export interface Seat { playerID: string; credentials: string }
const seatKey = (matchID: string) => `hexsettlers.seat.${matchID}`;
export function getSeat(matchID: string): Seat | null {
  try { return JSON.parse(localStorage.getItem(seatKey(matchID)) ?? 'null'); } catch { return null; }
}
export const setSeat = (matchID: string, seat: Seat) => localStorage.setItem(seatKey(matchID), JSON.stringify(seat));
export const clearSeat = (matchID: string) => localStorage.removeItem(seatKey(matchID));

export const gameLink = (matchID: string) => `${location.origin}${location.pathname}#/game/${matchID}`;
/** Personal link that restores a seat on another device. Treat like a password. */
export const rejoinLink = (matchID: string, s: Seat) => `${gameLink(matchID)}/seat/${s.playerID}/${s.credentials}`;

const MAPS_KEY = 'hexsettlers.maps';
export function loadSavedMaps(): MapDef[] {
  try {
    const v = JSON.parse(localStorage.getItem(MAPS_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
export const storeSavedMaps = (maps: MapDef[]) => localStorage.setItem(MAPS_KEY, JSON.stringify(maps));

export const rememberedName = () => localStorage.getItem('hexsettlers.name') ?? '';
export const rememberName = (n: string) => localStorage.setItem('hexsettlers.name', n);

export function navigate(hash: string) { location.hash = hash; }
