# Hex Settlers — design

**Status:** approved by the owner ("proceed with your best judgement") and implemented in `hex-settlers/`.

Working title. An original online board game with hex-trading-and-building mechanics
(hex board, dice-driven resource production, roads/settlements/cities, trading,
development cards). Own name, own art; no third-party branding or artwork.

## Intent

The owner wants to play this kind of game with friends, each on their own device
from their own home, through a web link, using free open-source tooling and free
hosting. Beyond the standard game they want:

- to **extend the game** with custom cards and custom resources without rewriting the rules;
- a **map editor** to design a board before a game, plus ready-made default maps;
- **placeholder art** now, swappable for polished art later;
- a **robust, good UI**: clear about whose turn it is, what you can do, and what just happened.

## Goals

1. Remote multiplayer, 3–4 players (2 allowed for testing), joined by a shareable link.
2. Full standard rules (listed below), enforced on the server.
3. Content packs: resources, terrains, buildings, development cards defined as data + small
   effect functions; rules code never hard-codes a resource name.
4. Hex map editor with save/load/export, and three built-in maps.
5. All visuals behind one theme module, so swapping art is a one-place change.
6. Free deployment on Render from this repo.

## Non-goals (v1)

- Accounts, login, rankings, match history.
- AI/bot players.
- In-game chat (friends will use voice/Discord).
- 5–6 player rules (special build phase), sea-exploration-style expansions.
- Uploading custom card *code* through the browser (code packs ship with the app; see Content packs).
- Native mobile app. Phone browsers should be playable, but desktop/tablet is the primary layout.
- Surviving server restarts (see Persistence).

## Anti-goals (failure even if it "works")

- Illegal moves getting through, or players seeing each other's hidden cards.
- Players' screens disagreeing about the game state.
- Being unclear whose turn it is or why an action is disabled.
- Looking like, or being named after, an existing commercial game.

## Constraints

- Free, open-source stack; free hosting tier.
- Lives in this repo as a new top-level folder `hex-settlers/`; does not touch the other projects.
- Players don't install anything; modern desktop and mobile browsers.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | **boardgame.io** (MIT) server + React client, one Node app on Render free tier | Library provides turn order, state sync, lobby, server-side move validation, hidden-info filtering, seeded randomness. Free tier sleeps after ~15 min idle (30–60 s cold start) and loses in-memory games on restart. |
| B | Custom Node + Socket.IO server and state machine | Full control; roughly double the code for the same result. |
| C | Peer-to-peer (WebRTC), host browser authoritative, static hosting | No server, never sleeps; game dies if host's tab/wifi drops; some home routers block P2P. |

The owner picked **A**.

## Decided how (owner)

- Players on own devices, remote → central server.
- boardgame.io + free Render hosting.

## Decided how (builder's calls, stated to the owner)

- **Language/tooling:** TypeScript, Vite, React. Mantine for panels/dialogs (already used in
  this repo's `flood-monitoring-react`). The board is plain SVG.
- **Single deployable:** the boardgame.io server (Koa) also serves the built client files.
  `render.yaml` at repo root points at `hex-settlers/`.
- **Tests:** Vitest on the rules engine (pure functions + boardgame.io's local test client).

## Game rules (base pack)

Standard hex-settlement rules:

- **Setup:** snake order (1→N, then N→1), each player places a settlement + adjacent road
  twice; second settlement yields one of each adjacent resource.
- **Turn:** roll 2d6 → every settlement adjacent to a hex with that number gets 1, city gets 2.
  Bank shortage rule: if the bank can't pay everyone a resource, nobody gets that resource
  (unless only one player is owed).
- **Seven:** players with >7 cards discard half (rounded down), roller moves the robber to
  another land hex and steals one random card from an adjacent player. Robber blocks production.
- **Build:** road (adjacent to own road/building, not through an opponent's building),
  settlement (distance rule: no building on adjacent intersections; must touch own road
  after setup), city (upgrade own settlement). Piece limits: 15 roads, 5 settlements, 4 cities.
- **Development cards:** buy, can't play the turn bought (except VP), max one non-VP card per turn,
  playable before rolling. Base deck: 14 Knight, 2 Road Building, 2 Year of Plenty,
  2 Monopoly, 5 Victory Point (each card has its own original name and art in the theme).
- **Awards:** Longest Road (≥5 continuous, 2 VP, broken by opponent settlements),
  Largest Army (≥3 knights, 2 VP). Ties keep current holder.
- **Trading:** bank 4:1; harbors 3:1 generic and 2:1 specific. Player trades: active player
  posts an offer (give/want); any player can accept; the active player confirms one
  acceptance. Only the active player trades, only after rolling. *(Builder's call:)* one open
  offer at a time. Each other player responds with accept, decline, or a single counter
  (give/want), which replaces their earlier response. The active player confirms any one
  acceptance or counter; the server re-checks both hands at confirm time. Offers clear when the
  active player changes the offer, confirms, or ends the turn.
- **Win:** first to the pack's target (base 10) on their own turn.
- **Turn timer:** none in v1.

## Content packs (the modular system)

A pack is a TypeScript module exporting one plain object, shared by client and server:

```ts
{
  id, name,
  resources: [{ id, name }],                       // e.g. timber, clay, wool, grain, ore
  terrains:  [{ id, name, produces: resourceId | null }],  // null = desert / no production
  buildings: [{ id, name, cost: {res: n}, vp, limit, upgradesFrom?, producesPerRoll }],
  devCards:  [{ id, name, count, vp?, playable, prompt?, effect }],
  victoryTarget, bankPerResource, discardThreshold,
}
```

- `prompt` declares what the UI must ask before the effect runs: `none | resource |
  resources(n) | player | hex`. The UI renders the matching picker generically.
- `effect(G, ctx, playerID, choice, api)` mutates game state only through a small helper API:
  `give`, `take`, `stealRandom`, `moveRobber`, `grantFreeBuilds(buildingId, n)`, `addVP`,
  `takeFromAll(resource)`. The server validates the choice against the prompt.
- Rules code reads resources, costs, limits, and the deck from the pack. Adding a resource
  means adding it to `resources` and a terrain that produces it; the hand, bank, trade dialogs,
  and costs card update automatically.
- **Scope (decided):** option 1 of three. Packs can add resources and terrains, re-price or rename
  the three piece types, change rule numbers, and add one-shot cards. Lasting or reactive cards
  (an event-hook engine) and brand-new piece types are out of scope for v1.
- Packs are picked when a game is created. Custom packs are written as code in the repo and
  redeployed. Uploading code through the browser is excluded on purpose because it would
  run untrusted code on the server.

## Maps

**Data model** (JSON, editor and game share it):

```json
{
  "name": "...",
  "hexes": [{ "q": 0, "r": 0, "terrain": "grain", "number": 8 }],
  "harbors": [{ "q": 2, "r": -2, "side": 0, "kind": "3:1" | "<resourceId>" }],
  "robber": { "q": 0, "r": 0 }
}
```

Axial hex coordinates. Intersections and edges are derived from hexes, never stored.
A terrain field can be `"random"` and a number can be `"random"`. These are resolved with
server-side randomness when the game starts, so the "random" map is just a map file too.
*(Builder's call:)* random cells draw without replacement from a pool. The pool is the map's
optional `pool` field (`{ terrains: {id: n}, numbers: [..] }`). Without it, the pool is the
pack's default distribution (base: the standard 19-hex terrain and number set). That
distribution is repeated in proportion for bigger maps and trimmed to the number of random
cells. The editor shows the pool it will use.

**Built-in maps:**

1. *Classic*: 19 land hexes in the standard 3-4-5-4-3 shape, a fixed balanced layout of our own, 9 harbors.
2. *Classic Random*: the same shape, with terrain and numbers shuffled at game start.
3. *Big Island*: about 30 hexes, for longer games.

**Editor** (a page in the app, `/editor`):

- A hex grid canvas with pan and zoom. A brush palette for each terrain in the pack, plus "erase".
- Click a hex to set its number token (2–12, no 7). Click a coast edge to set a harbor.
- Tools to randomize terrain, randomize numbers, and mirror or duplicate maps.
- Live validation. Errors block use: no land, disconnected islands, or a number on a
  non-producing hex. Warnings allow use: adjacent 6/8, resource counts far off balance.
- Save to the browser (localStorage). Export and import as a JSON file, to share with friends.
- "Use this map": a saved map shows up in the create-game dialog. Its JSON is sent as setup
  data when the game is created, and the server validates it with the same validator
  before the game starts.

## Lobby and connection

- No accounts. Home page: "Create game" (choose pack, map, player count, VP target) or
  join through a link like `/game/<matchID>`.
- On joining, a player types a name and takes a seat. The seat credentials are kept in
  localStorage, so a refresh or reconnect puts them back in their seat.
- The game starts when all seats are filled; the creator can start early with at least 2.
- If someone disconnects, their seat is held. Others see a "disconnected" badge, and the
  game waits on that player's turn.
- *(Builder's call:)* **Seat recovery.** Each player can copy a personal "rejoin link" that
  carries their seat credentials, to switch devices or recover after clearing their browser.
  If a seat has been disconnected for more than 60 s, the creator can **auto-play** it. The
  rest of that turn is skipped, and any pending discard or robber steal is done at random.
  This repeats until the player returns. The creator's controls are tied to the creator's
  seat credentials.

## UI

```
┌────────────────────────────────────────────┬──────────────────┐
│  [P1 ● 6VP]  [P2 ● 4VP]  [P3 ○ 3VP] …      │  Your turn       │
│                                            │  [Roll]          │
│              SVG board                     │  Build: road …   │
│   (pan/zoom; legal spots glow on hover)    │  Trade  Dev card │
│                                            ├──────────────────┤
│                                            │  Log             │
├────────────────────────────────────────────┤  P2 rolled 8 …   │
│ Hand: 🌲3 🧱1 🐑2 🌾0 ⛰1   Dev: [K][VP]      │                  │
└────────────────────────────────────────────┴──────────────────┘
```

- Banner shows whose turn and what phase ("P2 is placing their second settlement").
- When you pick a build action, only legal spots highlight. Disabled buttons explain why in a
  tooltip ("Need 1 clay").
- Dice animation plus a production toast ("+2 grain, +1 ore").
- Resource change animations on the hand. Each opponent shows a card count, not card faces.
- Costs reference card. Full game log.
- Modal flows for discarding, choosing a robber target, trade offers, and card prompts.
- A sound on your turn, with a mute toggle.
- End screen with the final scores.
- Layout: side panel on wide screens; on phones the panel stacks under the board as tabs.

## Art / theme

- One `theme` module maps every id (resource, terrain, building, card, harbor) to a
  `{ color, label, icon }`.
- v1 placeholders: flat colored hexes, emoji or simple SVG glyphs, number tokens as circles
  (6 and 8 in red), and buildings as simple SVG shapes in the player's color.
- Later art: change the `icon` field to an image path under `public/assets/`.
  Components render either form, so no component code changes.

## Robustness

- All moves validated server-side (boardgame.io moves return `INVALID_MOVE`); client uses the
  same functions only to highlight legal options.
- Hidden info via `playerView`: other players' hands → counts; dev-card deck order hidden;
  other players' unplayed dev cards → count.
- Randomness only through boardgame.io's server-seeded `random` (dice, shuffles, steals).
- Map JSON and pack choice validated on match creation.
- Tests: map validator, intersection/edge derivation, distance rule, production incl. bank
  shortage, discard, longest road (branches, loops, broken by settlement), largest army,
  trade validation, dev card timing, full scripted game to a win.

## Persistence and hosting

- `shortcut:` games live in server memory. A restart or a sleeping free-tier instance ends
  any game in progress. The upgrade path is boardgame.io's Postgres storage adapter on a
  free Postgres instance, if that turns out to matter.
- Render free web service, built from this repo with `render.yaml`. Render spins down after
  15 min with no inbound traffic. Open websocket connections should keep it awake during play;
  check this at deploy, and fall back to a client heartbeat ping if they don't. The README covers
  deploying, running locally (`npm run dev` starts the client and server), and the cold-start note.

## Implementation notes (builder's calls)

- The game keeps its own step machine in G, with boardgame.io's `activePlayers: ALL` and every
  move `client: false`. This lets several players act at once (discards, trade replies) without
  managing stages, and every move is validated only on the server.
- Seat `0` is the creator: it presses Start (choosing who's seated) and can auto-play absent seats.
  The server can't see connection status inside a move, so auto-play trusts the creator; the UI only
  offers it after 60 s offline.
- Players who take a seat after an early start become spectators.
- Map validation also warns when no hex produces a resource that a piece costs.
- The client pings the server every 5 minutes while a game is open, to keep the free host awake.

## Left to the builder

- File and folder layout, component breakdown, state shape details.
- Exact names for terrains, cards, and the game itself (original, not borrowed).
- Pan/zoom implementation, animation approach, sound asset.
- The fixed Classic layout and the Big Island shape.
