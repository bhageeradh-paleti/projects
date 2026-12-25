// Shared types for client and server.

export type PID = string;
export type Bundle = Record<string, number>; // resourceId -> count

export interface ResourceDef { id: string; name: string }
export interface TerrainDef { id: string; name: string; produces: string | null }

export type PieceRole = 'road' | 'village' | 'town';
export interface PieceDef { name: string; cost: Bundle; vp: number; limit: number; produce?: number }

/** What the UI must ask before a card's effect runs. The server checks the answer. */
export type Prompt =
  | { type: 'none' }
  | { type: 'resource' }
  | { type: 'resources'; count: number }
  | { type: 'player' };

export interface CardApi {
  pid: PID;
  give(pid: PID, bundle: Bundle): void; // from bank (caller checked availability)
  takeFromAll(resource: string): number; // every other player hands over all of it
  stealRandom(from: PID, count: number): number;
  startRobber(): void;
  grantFreeRoads(n: number): void;
  log(text: string): void;
}

export interface DevCardDef {
  id: string;
  name: string;
  text: string;
  count: number;
  vp?: number; // victory-point card: never played, counts while held
  army?: boolean; // counts toward the army award
  prompt?: Prompt;
  /** Return an error string to reject the play (e.g. bank can't pay). */
  effect?: (api: CardApi, choice: unknown, G: GameState) => string | void;
}

export interface Pool {
  terrains?: Record<string, number>;
  numbers?: number[];
  harbors?: string[];
}

export interface Pack {
  id: string;
  name: string;
  description: string;
  resources: ResourceDef[];
  terrains: TerrainDef[];
  pieces: Record<PieceRole, PieceDef>;
  devCardCost: Bundle;
  devCards: DevCardDef[];
  rules: {
    victoryTarget: number;
    bankPerResource: number;
    discardLimit: number; // hands above this discard half on a 7
    bankRatio: number;
    genericHarborRatio: number;
    specificHarborRatio: number;
    longestRoadMin: number;
    largestArmyMin: number;
    awardVP: number;
  };
  awards: { road: string; army: string };
  robberName: string;
  defaultPool: Required<Pool>; // used to resolve "random" cells on maps without a pool
}

// ---------- maps ----------
export type TerrainCell = string; // terrain id or 'random'
export type NumberCell = number | 'random' | null;
export interface MapHex { q: number; r: number; terrain: TerrainCell; number: NumberCell }
export interface MapHarbor { q: number; r: number; side: number; kind: string } // '3:1' | resourceId | 'random'
export interface MapDef {
  name: string;
  hexes: MapHex[];
  harbors: MapHarbor[];
  robber?: { q: number; r: number };
  pool?: Pool;
}

// ---------- game state ----------
export interface BoardHex { id: string; q: number; r: number; terrain: string; number: number | null }
export interface BoardHarbor { q: number; r: number; side: number; kind: string }
export interface Board { key: string; hexes: BoardHex[]; harbors: BoardHarbor[] }

export interface OwnedDev { id: string; boughtTurn: number }
export interface PlayerState {
  hand: Bundle | null; // null in another player's view
  handCount: number;
  dev: OwnedDev[] | null; // null in another player's view
  devCount: number;
  knights: number;
  hiddenVP: number; // VP cards held; 0 in another player's view until game over
}

/** 'build' is a short go between turns for a player who asked to build (a house rule). G.turn is that player. */
export type Step = 'lobby' | 'place-village' | 'place-road' | 'roll' | 'discard' | 'robber' | 'main' | 'build' | 'over';

/** Chosen when the game is created. */
export interface HouseRules {
  discardLimit: number; // a 7 makes bigger hands discard half
  turnSeconds: number; // 0 = no limit
  quietRounds: number; // 7s are rolled again in this many first rounds
  sparingBandit: boolean; // keeps away from players with 2 points or fewer
  buildBetween: boolean; // others may ask to build after each turn
  rounds: number; // the game ends after this many rounds; 0 = only when someone reaches the target
  hiddenMap: boolean; // inland tiles stay hidden until someone builds next to them
  teams: boolean; // partners add up their points
}

export type TradeResponse =
  | { type: 'accept' }
  | { type: 'decline' }
  | { type: 'counter'; give: Bundle; want: Bundle };

/** give/want are always from the active player's point of view. */
export interface Trade { id: number; give: Bundle; want: Bundle; responses: Record<PID, TradeResponse> }

/** What happened, for the client's animations and sounds. Every player sees these, so never put a hidden card in one. */
export type GameEvent =
  | { k: 'roll'; dice: [number, number] }
  | { k: 'gain'; cards: Bundle }
  | { k: 'build'; piece: PieceRole; at: string }
  | { k: 'discard'; n: number }
  | { k: 'robber'; hex: string; victim?: PID }
  | { k: 'buy' }
  | { k: 'play'; card: string }
  | { k: 'trade'; with?: PID; give: Bundle; get: Bundle }
  | { k: 'award'; award: 'road' | 'army' }
  | { k: 'reveal'; hexes: string[]; cards: Bundle } // hidden tiles uncovered, and what the finder got from them
  | { k: 'note' } // about the player's seat: skipped, out of time, kicked, host now
  | { k: 'win' };

/** n counts up by 1 per line and never restarts; old lines are dropped, so spot new ones by n, not by the log's length. */
export interface LogEntry { n: number; pid?: PID; text: string; ev?: GameEvent }

/** What one player did, for the end of the game. */
export interface PlayerStats {
  got: number; // cards from rolls
  due: number; // cards the odds would have given them
  robbed: number; // cards other players took
  discarded: number;
  trades: number;
  ms: number; // time spent on their turns
}
export interface Stats { dice: number[]; players: Record<PID, PlayerStats> } // dice[7] is how often a 7 came up

export interface GameState {
  packId: string;
  vpTarget: number;
  house: HouseRules;
  board: Board;
  robber: string; // hex id
  seen: string[] | null; // with a hidden map: the hexes everyone can see. The rest have terrain 'hidden' in player views
  host: PID; // may start the game, skip and kick
  order: PID[]; // seated players in turn order; a kicked player leaves it but keeps their pieces
  out: PID[]; // kicked players
  teams: Record<PID, number> | null; // which team each seat is on, if there are teams
  players: Record<PID, PlayerState>;
  bank: Bundle;
  devDeck: string[]; // emptied (length kept in devDeckCount) in player views
  devDeckCount: number;
  roads: Record<string, PID>; // edgeId -> owner
  buildings: Record<string, { owner: PID; kind: 'village' | 'town' }>; // vertexId -> building
  step: Step;
  turn: PID; // active player
  turnNo: number;
  round: number; // one round is a turn for everybody
  setupIndex: number;
  lastVillage: string | null; // setup: the road must touch it
  dice: [number, number] | null;
  devPlayed: boolean;
  freeRoads: number;
  pendingDiscard: Record<PID, number>;
  resumeStep: 'roll' | 'main';
  builders: PID[]; // who asked to build after this turn
  buildAfter: PID | null; // whose turn the building follows, during 'build'
  skipping: PID | null; // whose turn finishes by itself once the others have discarded
  since: number; // when whoever must act now was up (server clock, ms)
  deadline: number | null; // when time runs out (server clock, ms)
  now?: number; // the server's clock when this view was sent
  longestRoad: { holder: PID | null; length: number };
  largestArmy: { holder: PID | null; size: number };
  trade: Trade | null;
  tradeSeq: number;
  log: LogEntry[];
  stats: Stats | null; // null in player views until the game is over
  winner: PID | null; // set once the game is over: one of the winners
  winners: PID[]; // a whole team, or everyone who shares a tie
}

export interface SetupData { packId: string; map: MapDef; vpTarget?: number; rules?: Partial<HouseRules>; partners?: PID[] } // partners: every seat, two by two
