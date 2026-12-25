import { useEffect, useRef, useState } from 'react';
import { Popover, Text } from '@mantine/core';
import type { PID } from '../game/types';
import { play } from './sounds';
import { Icon } from './ui';

/** What players can send: a drawn face or a short phrase. Anything else that arrives is ignored. */
const FACES: Record<string, string> = { happy: 'smiles', laugh: 'laughs', wow: 'is amazed', sly: 'has a plan', sad: 'is sad', angry: 'is angry' };
const PHRASES: Record<string, string> = { nice: 'Nice!', trade: 'Trade with me?', hurry: 'Hurry up!', lucky: 'So lucky!', sorry: 'Sorry!', gg: 'Good game!' };

export interface ChatMessage { id: string; sender: PID; payload: unknown }
export interface Reaction { id: string; face?: string; text: string }

/** Who is reacting right now. `offscreen` is called instead when the player's card can't be seen. */
export function useReactions(chat: ChatMessage[], from: PID[], offscreen: (r: Reaction, pid: PID) => void) {
  const [now, setNow] = useState<Record<PID, Reaction>>({});
  const seen = useRef(chat.length); // nothing from before the page opened
  useEffect(() => {
    const fresh = chat.slice(seen.current);
    seen.current = chat.length;
    for (const { id, sender, payload } of fresh) {
      const key = String(payload);
      const r = Object.hasOwn(FACES, key) ? { id, face: key, text: FACES[key] } : Object.hasOwn(PHRASES, key) ? { id, text: PHRASES[key] } : null;
      if (!r || !from.includes(sender)) continue;
      play('react');
      const card = document.querySelector(`[data-player="${sender}"]`)?.getBoundingClientRect();
      if (!card || card.bottom < 20 || card.top > innerHeight - 20) { offscreen(r, sender); continue; }
      setNow((n) => ({ ...n, [sender]: r }));
      setTimeout(() => setNow(({ [sender]: last, ...rest }) => (last?.id === id ? rest : { ...rest, ...(last && { [sender]: last }) })), 3500);
    }
  }, [chat]); // eslint-disable-line react-hooks/exhaustive-deps
  return now;
}

/** A reaction, over its player's card. */
export const Bubble = ({ name, reaction: { face, text } }: { name: string; reaction: Reaction }) => (
  <div className="bubble" role="status" aria-label={face ? `${name} ${text}` : `${name}: ${text}`}>{face ? <Icon id={face} size={44} /> : text}</div>
);

export function ReactButton({ send }: { send: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (key: string) => { send(key); setOpen(false); };
  return (
    <Popover opened={open} onChange={setOpen} position="top-start" withArrow width={286} trapFocus returnFocus>
      <Popover.Target><button className="react" aria-label="Send a reaction" aria-expanded={open} onClick={() => setOpen(!open)}><Icon id="happy" size={28} /></button></Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={600} mb={6}>Everyone will see this</Text>
        <div className="faces">{Object.entries(FACES).map(([k, text]) => <button key={k} className="tool" aria-label={`Your face ${text}`} onClick={() => pick(k)}><Icon id={k} size={34} /></button>)}</div>
        <div className="phrases">{Object.entries(PHRASES).map(([k, text]) => <button key={k} className="tool" onClick={() => pick(k)}>{text}</button>)}</div>
      </Popover.Dropdown>
    </Popover>
  );
}
