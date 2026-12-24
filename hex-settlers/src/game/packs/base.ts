import type { Pack } from '../types';

const RES = ['timber', 'clay', 'wool', 'grain', 'ore'];

export const base: Pack = {
  id: 'base',
  name: 'Base',
  description: 'The standard game: five resources and a deck of development cards, first to 10 points.',
  resources: [
    { id: 'timber', name: 'Timber' },
    { id: 'clay', name: 'Clay' },
    { id: 'wool', name: 'Wool' },
    { id: 'grain', name: 'Grain' },
    { id: 'ore', name: 'Ore' },
  ],
  terrains: [
    { id: 'woodland', name: 'Woodland', produces: 'timber' },
    { id: 'claypit', name: 'Clay Pit', produces: 'clay' },
    { id: 'meadow', name: 'Meadow', produces: 'wool' },
    { id: 'farmland', name: 'Farmland', produces: 'grain' },
    { id: 'quarry', name: 'Quarry', produces: 'ore' },
    { id: 'dunes', name: 'Dunes', produces: null },
  ],
  pieces: {
    road: { name: 'Road', cost: { timber: 1, clay: 1 }, vp: 0, limit: 15 },
    village: { name: 'Village', cost: { timber: 1, clay: 1, wool: 1, grain: 1 }, vp: 1, limit: 5, produce: 1 },
    town: { name: 'Town', cost: { grain: 2, ore: 3 }, vp: 2, limit: 4, produce: 2 },
  },
  devCardCost: { wool: 1, grain: 1, ore: 1 },
  devCards: [
    {
      id: 'bandit', name: 'Bandit', count: 14, army: true,
      text: 'Move the Bandit and steal 1 card from a player next to it.',
      effect: (api) => api.startRobber(),
    },
    {
      id: 'pathfinders', name: 'Pathfinders', count: 2,
      text: 'Build 2 roads for free.',
      effect: (api) => api.grantFreeRoads(2),
    },
    {
      id: 'harvest', name: 'Bountiful Harvest', count: 2, prompt: { type: 'resources', count: 2 },
      text: 'Take any 2 resources from the bank.',
      effect: (api, choice, G) => {
        const want: Record<string, number> = {};
        for (const r of choice as string[]) want[r] = (want[r] ?? 0) + 1;
        if (Object.entries(want).some(([r, n]) => (G.bank[r] ?? 0) < n)) return 'The bank does not have those resources';
        api.give(api.pid, want);
      },
    },
    {
      id: 'requisition', name: 'Requisition', count: 2, prompt: { type: 'resource' },
      text: 'Name a resource. Every other player gives you all of theirs.',
      effect: (api, choice) => {
        api.log(`requisitioned ${api.takeFromAll(choice as string)} ${choice}`);
      },
    },
    {
      id: 'monument', name: 'Monument', count: 5, vp: 1,
      text: 'Worth 1 victory point. Kept secret until it wins you the game.',
    },
  ],
  rules: {
    victoryTarget: 10,
    bankPerResource: 19,
    discardLimit: 7,
    bankRatio: 4,
    genericHarborRatio: 3,
    specificHarborRatio: 2,
    longestRoadMin: 5,
    largestArmyMin: 3,
    awardVP: 2,
  },
  awards: { road: 'Great Road', army: 'Bandit Chief' },
  robberName: 'Bandit',
  defaultPool: {
    terrains: { woodland: 4, claypit: 3, meadow: 4, farmland: 4, quarry: 3, dunes: 1 },
    numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbors: ['3:1', '3:1', '3:1', '3:1', ...RES],
  },
};
