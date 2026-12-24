import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameState, PID } from '../game/types';
import { calm } from './effects';
import { play } from './sounds';

const ROLL_MS = 780;
const lastRoll = (G: GameState) => G.log.findLast((e) => e.ev?.k === 'roll');
const rollN = (G: GameState) => lastRoll(G)?.n ?? -1;

/** Keeps showing the state from before a roll until the dice have landed, so the hand and log don't give it away. */
export function useRollHold(live: GameState): { G: GameState; rolling: boolean } {
  const [G, setG] = useState(live);
  const seen = useRef(rollN(live));
  const landsAt = useRef(0);
  useLayoutEffect(() => {
    if (rollN(live) > seen.current && !calm()) landsAt.current = Date.now() + ROLL_MS;
    seen.current = rollN(live);
    const left = landsAt.current - Date.now();
    if (left <= 0) { setG(live); return; }
    const t = setTimeout(() => setG(live), left);
    return () => clearTimeout(t);
  }, [live]);
  return { G, rolling: rollN(live) > rollN(G) };
}

// which cells of a 3x3 grid have a pip, and how to turn the cube so that face is in front
const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const TURN = [[0, 0], [0, 90], [-90, 0], [90, 0], [0, -90], [0, 180]];
const facing = (x: number, y: number) => `perspective(600px) rotateX(${x}deg) rotateY(${y}deg)`;

function Die({ value, roll, still }: { value: number; roll: number; still: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [x, y] = TURN[value - 1];
  useLayoutEffect(() => {
    if (still || calm()) return;
    ref.current!.animate([
      { transform: `translateY(0) ${facing(x - 720, y - 540)}` },
      { transform: `translateY(-18px) ${facing(x - 380, y - 250)}`, offset: 0.45 },
      { transform: `translateY(0) ${facing(x, y)}` },
    ], { duration: ROLL_MS, easing: 'cubic-bezier(.3, .1, .3, 1)' });
  }, [roll]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="die" ref={ref} style={{ transform: facing(x, y) }}>
      {PIPS.map((pips, i) => (
        <div key={i} className="face" style={{ transform: `rotateX(${-TURN[i][0]}deg) rotateY(${-TURN[i][1]}deg) translateZ(calc(var(--d) / 2))` }}>
          {Array.from({ length: 9 }, (_, c) => (pips.includes(c) ? <u key={c} /> : <s key={c} />))}
        </div>
      ))}
    </div>
  );
}

/** Takes the live state, because the dice start rolling before the rest of the page shows the result. */
export function Dice({ G, me, rolling }: { G: GameState; me: PID; rolling: boolean }) {
  const roll = rollN(G);
  const first = useRef(roll).current; // the roll already there when the page opened isn't replayed
  useEffect(() => { if (roll !== first) play('roll', lastRoll(G)?.pid === me ? 1 : 0.6); }, [roll]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!G.dice) return <div className="dicebox">No roll yet</div>;
  const [a, b] = G.dice;
  return (
    <div className="dicebox" role="img" aria-label={rolling ? 'Dice rolling' : `Dice ${a} and ${b}, total ${a + b}`}>
      <Die value={a} roll={roll} still={roll === first} />
      <Die value={b} roll={roll} still={roll === first} />
      <span className="sum">{rolling ? '' : a + b}</span>
    </div>
  );
}
