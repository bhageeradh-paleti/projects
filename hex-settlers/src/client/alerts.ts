// Makes sure nobody misses their turn: the tab's title, a vibration, and a screen that stays on.
import { useEffect } from 'react';
import { play } from './sounds';

const TITLE = 'Hex Settlers';
const IDLE = 10 * 60_000;

/** `what` is waiting for this player, or null. Your turn has its own sound (see GameView), so `silent` leaves that out. */
export function useAlert(what: string | null, silent: boolean) {
  useEffect(() => {
    document.title = what ? `${what} · ${TITLE}` : TITLE;
    if (!what) return;
    if (!silent) play('turn', 0.6);
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([140, 70, 140]); // browsers refuse before the first tap
    return () => { document.title = TITLE; };
  }, [what]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Keeps the screen on, but lets a device nobody has touched for a while go to sleep. */
export function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let idle: ReturnType<typeof setTimeout>;
    let left = false;
    const letGo = () => { void lock?.release(); lock = null; };
    // the browser drops the lock itself when the tab is hidden, so ask again on the way back
    const stay = async () => {
      clearTimeout(idle);
      idle = setTimeout(letGo, IDLE);
      if (document.hidden || (lock && !lock.released)) return;
      try { lock = await navigator.wakeLock.request('screen'); } catch { return; } // not allowed, or the battery is low
      if (left) letGo();
    };
    void stay();
    document.addEventListener('visibilitychange', stay);
    document.addEventListener('pointerdown', stay);
    return () => { left = true; clearTimeout(idle); document.removeEventListener('visibilitychange', stay); document.removeEventListener('pointerdown', stay); letGo(); };
  }, [on]);
}
