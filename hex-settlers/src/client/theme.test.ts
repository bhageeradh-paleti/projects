import { expect, it } from 'vitest';
import { PACKS } from '../game/packs';
import { isDrawn, look } from './theme';

it('has a drawing for everything in the built-in packs, and a letter for anything else', () => {
  for (const p of Object.values(PACKS)) {
    for (const { id } of [...p.resources, ...p.terrains, ...p.devCards]) expect(isDrawn(look(id).icon), id).toBe(true);
  }
  expect(look('obsidian')).toEqual({ color: look('obsidian').color, icon: 'O' });
  expect(look('obsidian').color).toMatch(/^hsl/);
});
