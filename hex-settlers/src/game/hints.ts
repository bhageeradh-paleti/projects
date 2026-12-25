// One line of advice for whoever is up, for players who are new to the game.
import { cantBuild, harborRatios, legalVillages, pack } from './rules';
import type { GameState, PID } from './types';

export function hint(G: GameState, me: PID): string | null {
  if (G.turn !== me) return null;
  const p = pack(G);
  const [road, village, town] = (['road', 'village', 'town'] as const).map((r) => p.pieces[r].name);
  switch (G.step) {
    case 'place-village': return G.setupIndex < G.order.length
      ? 'Pick a corner between tiles with many dots: the more dots under a number, the more often it pays. The ringed corners are strong.'
      : `This ${village.toLowerCase()} pays out at once: one card from each tile it touches. Look for resources you don't have yet.`;
    case 'place-road': return `Point the road at a corner where your next ${village.toLowerCase()} could go: at least two roads away from any other.${G.seen ? ' If it reaches a hidden tile, you uncover it and get a card from it.' : ''}`;
    case 'roll': return `Roll the dice. Every tile with that number pays the ${village.toLowerCase()}s and ${town.toLowerCase()}s around it.`;
    case 'robber': return `Pick a tile that hurts whoever is ahead. It pays nothing while the ${p.robberName} is there, and you steal a card from a player next to it.`;
    case 'build': return "Build or buy a card now if you like. You can't trade between turns.";
    case 'main': break;
    default: return null;
  }
  const can = (r: Parameters<typeof cantBuild>[2]) => !cantBuild(G, me, r);
  if (G.freeRoads && can('road')) return `Your ${road.toLowerCase()}s are free: pick a glowing edge.`;
  if (can('town')) return `You can afford a ${town.toLowerCase()}. Tap ${town}, then one of your ${village.toLowerCase()}s: it will pay double.`;
  if (can('village')) return `You can afford a ${village.toLowerCase()}. Tap ${village}, then a glowing corner.`;
  if (can('road') && !legalVillages(G, me).length) return `You have nowhere to put a ${village.toLowerCase()} yet. A ${road.toLowerCase()} can take you to a free corner${G.seen ? ' or uncover a hidden tile' : ''}.`;
  const card = G.players[me].dev?.find((c) => c.boughtTurn !== G.turnNo && !p.devCards.find((d) => d.id === c.id)!.vp);
  if (card && !G.devPlayed) return `You can play your ${p.devCards.find((d) => d.id === card.id)!.name} card now: tap it, next to your resources.`;
  if (can('dev')) return 'You can afford a card. It may bring you a point, cards or a free move, and you can play it from your next turn.';
  const hand = G.players[me].hand ?? {};
  const spare = Object.entries(harborRatios(G, me)).find(([r, n]) => (hand[r] ?? 0) >= n);
  if (spare) return `You have plenty of ${p.resources.find((r) => r.id === spare[0])!.name}. The bank gives you any card for ${spare[1]} of them.`;
  return 'Nothing to build with these cards. Offer the others a trade, or end your turn.';
}
