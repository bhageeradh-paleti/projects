// Example extension pack: shows how to add a resource, a terrain and a custom card.
// Copy this file to make your own pack, then register it in ./index.ts.
import type { Pack } from '../types';
import { base } from './base';

export const frontier: Pack = {
  ...base,
  id: 'frontier',
  name: 'Frontier (example)',
  description: 'Base game plus Spice: a sixth resource, Spice Groves, and the Caravan card.',
  resources: [...base.resources, { id: 'spice', name: 'Spice' }],
  terrains: [...base.terrains.slice(0, -1), { id: 'grove', name: 'Spice Grove', produces: 'spice' }, base.terrains.at(-1)!],
  pieces: {
    ...base.pieces,
    town: { ...base.pieces.town, cost: { grain: 2, ore: 2, spice: 1 } },
  },
  devCards: [
    ...base.devCards,
    {
      id: 'caravan', name: 'Caravan', count: 3, prompt: { type: 'player' },
      text: 'Pick a player and take 2 random cards from them.',
      effect: (api, choice) => {
        api.log(`took ${api.stealRandom(choice as string, 2)} cards with a Caravan`);
      },
    },
  ],
  defaultPool: {
    terrains: { woodland: 4, claypit: 3, meadow: 3, farmland: 4, quarry: 3, grove: 1, dunes: 1 },
    numbers: base.defaultPool.numbers,
    harbors: ['3:1', '3:1', '3:1', 'timber', 'clay', 'wool', 'grain', 'ore', 'spice'],
  },
};
