# Hex Settlers

An online board game for 2–8 friends, each playing on their own device: a hex island, dice-driven resource production, roads, villages and towns, trading, and development cards. Built on [boardgame.io](https://boardgame.io) (MIT) with a React client. One small Node server runs the game and serves the web page.

Includes a **map editor**, five built-in maps, and **content packs** for adding your own resources and cards. The tiles, cards and sounds are all made in code for this game, and any picture can be swapped for an image file.

## Run it locally

```bash
cd hex-settlers
npm install
npm run dev        # game server on :8000, web app on http://localhost:5173
npm test           # rules engine tests, including full simulated games
```

To check a production build locally, run `npm run build && npm start`, then open http://localhost:8000.

## Put it online for free (Render)

1. Push this repo to GitHub.
2. On [render.com](https://render.com), choose **New → Blueprint** and pick the repo. It reads `render.yaml` at the repo root.
3. Open the `https://…onrender.com` URL it gives you, create a game, and send the link to your friends.

Things to know about the free tier:
- After about 15 minutes with nobody connected the server sleeps. The first visit after that takes 30–60 seconds. While a game page is open, the client pings the server every 5 minutes to keep it awake.
- Games are kept in memory. A redeploy or restart ends any game in progress. To change that, pass a storage adapter (e.g. `bgio-postgres` with a free Postgres) as `db` in `server/index.ts`.

## Playing

- **How to play** (on the home page, in the waiting room and in the game) is a short guide with pictures. It uses the numbers of the game you're in. New players also get a one-line hint on their turns, with three strong corners ringed for their first village. Hints stop after one finished game, with *Hide hints*, or with the switch in the guide.
- **Create game**: pick a pack, a map, the number of players, the points needed to win, a way to play and any house rules. You get a link to share.
- Friends open the link, type a name and take a seat. The host (whoever created the game) starts it, either when everyone has joined or early with 2+ players.
- **Rejoin link** (under *Invite & rejoin links*): opens your seat on another device or after clearing your browser. Keep it private.
- The host has a menu (three dots) on every player's card:
  - **Skip turn** rolls the dice, pays everyone and ends the turn. On a 7 the others choose their discards; the skipped player's discards and the Bandit's move are random. It covers one turn, or one owed discard. It also appears on the card itself when that player is offline.
  - **Kick** removes a player for good. Their cards go back to the bank and the deck, and their pieces stay on the board but collect nothing. If one player is left, they win. In the waiting room, a removed player can be put back.
- If the host is offline for 60 seconds, the next player can take over.
- **When it's your turn**, the browser tab says so, there's a sound, and phones that allow it vibrate (iPhones don't). The same goes for cards to discard and trade offers. The screen stays on while you play, until you leave it untouched for 10 minutes.
- **Reactions**: the smiley on the board sends a face or a short phrase, which shows on your player card for a few seconds. They aren't kept.
- When someone wins, everyone sees the results: cards collected, robbed, discarded and traded, and how the dice fell against the odds. **Rematch** opens a new game with the same seats, partners, map, target and rules, and the others can join it from the same screen.

Rules: snake-order setup, production on dice rolls (with the bank-shortage rule), discarding half on a 7 if you hold more than 7 cards (or the limit you choose), the Bandit, 4:1 bank trades, 3:1 and 2:1 harbors, player trades with counter-offers, development cards (one per turn, not on the turn you bought it), Great Road (5+) and Bandit Chief (3+ Bandit cards) worth 2 points each. You win the moment you reach the target, even on someone else's turn.

### 5 to 8 players

- The map picker moves to **Big Island** (31 hexes) for 5–6 players and **Grand Island** (44) for 7–8. Any map works if it has room for everyone to get through setup: at least 8 corners per player, less 3. The editor shows how many players a map holds, and the server refuses more.
- The bank and the card deck grow by a quarter for 5–6 players and by half for 7–8.
- **Build between turns** is on: during someone else's turn, tap *Build after this turn* to build or buy a card as soon as it ends, without trading or playing cards. Players who didn't ask, or can't afford anything, are skipped.

### Ways to play

They can be combined, and are set when the game is created.

| Way | What changes |
|---|---|
| Fixed rounds | The game ends after 8, 12, 16 or 20 rounds if nobody has reached the target. Everyone has had the same number of turns, and the most points win, secret ones included. A tie is shared. |
| Hidden map | Only the two outer rings of tiles are open. The rest is covered and shuffled, so even whoever drew the map doesn't know it. First villages can't touch covered tiles, but can go anywhere once the tiles around a corner are uncovered. The first road or building to reach a covered tile uncovers it for all, and its owner takes a card from it. This needs a big map: the picker moves to **Round Island** (37 hexes, 6 or 7 covered) for 2–6 players and **Grand Island** (9 or 10 covered) for 7–8, and warns if a map is too small. The Bandit can't go to covered tiles. The server never sends them to anyone. |
| Teams of two | For 4, 6 or 8 players. Partners add up their points (15 to win instead of 10), see each other's cards, can't rob each other and sit opposite each other. They trade like anyone else. *Be partners* in the waiting room swaps partners. If someone is kicked, their buildings still count for their team. |

### House rules

| Rule | Standard | What it does |
|---|---|---|
| Time per turn | 1 minute | When time runs out, the server ends the turn. On a 7, the players who discard and then the roller each get a fresh clock; if that runs out too, the discards and the Bandit's move are random. Building between turns gets 30 seconds. Setup is never timed. |
| Discard limit | 7 | The hand size above which a 7 costs you half |
| Quiet start | off | 7s are rolled again in the first 1–3 rounds |
| The Bandit spares beginners | off | It can't go next to players with 2 points or fewer. If every hex is next to one, it can go anywhere but can't steal from them. |
| Build between turns | on for 5+ players | See above |

They are set when the game is created, checked by the server (`validRules` in `rules.ts`), and listed in the waiting room and under *Building costs and rules*.

## Custom content (packs)

A pack is a TypeScript object in `src/game/packs/`. The rules engine reads all resources, terrains, costs, piece limits, the card deck and rule numbers from the pack, so nothing about resources is hard-coded.

To make one, copy `src/game/packs/frontier.ts` (an example that adds **Spice** and a **Caravan** card), edit it, and add it to `PACKS` in `src/game/packs/index.ts`. It then shows up in the *Content pack* menu.

| Field | What it controls |
|---|---|
| `resources` | resource ids and names |
| `terrains` | terrain ids and the resource each produces (`null` = produces nothing) |
| `pieces.road / village / town` | name, cost, victory points, per-player limit, how much each produces |
| `devCardCost`, `devCards` | the card deck (see below) |
| `rules` | points to win, bank size, discard limit, trade ratios, award thresholds |
| `defaultPool` | terrain, number and harbor sets used for `"random"` map cells |

A development card has an optional `prompt`, which the UI asks before the card is played: `resource`, `resources` (count), or `player`. It also has an `effect(api, choice, G)`. The `api` offers `give`, `takeFromAll`, `stealRandom`, `startRobber`, `grantFreeRoads` and `log`. Return a string from `effect` to reject the play. Cards with `vp` are victory-point cards and are never played. Cards with `army: true` count toward the army award (Bandit Chief in the base pack).

Packs are code, so they ship with the app (redeploy after adding one). Uploading pack code through the browser is deliberately not supported, because it would run untrusted code on the server.

## Maps

Open **Map editor** from the home page:

- **Painting:** click or drag to paint terrain, click hexes to set numbers, and click coast edges to place harbors. There are also tools to erase, set the Bandit's start hex, auto-place harbors and shuffle tiles.
- **Random cells:** `?` cells (terrain, number or harbor) are dealt at game start from the pack's tile set, so the same map plays differently each time.
- **Checks:** live validation flags disconnected land, numbers on deserts, inland harbors, 6s and 8s next to each other, and resources nothing produces.
- **Saving and sharing:** **Save** keeps a map in your browser. **Export / Import** saves it as a JSON file to share. **Play this map** takes you to the create-game screen with it selected.

Map JSON: `{ name, hexes: [{ q, r, terrain, number }], harbors: [{ q, r, side, kind }], robber?, pool? }`, using axial hex coordinates. The server validates every map when a game is created.

## Art, motion and sound

Every picture is drawn in code in `src/client/art.ts`, once per id (terrain, resource, card, piece). To use an image file instead, put it in `public/assets/` and name it in `IMAGES` in `src/client/theme.ts`, for example `timber: '/assets/timber.png'`. It then appears on the board, the cards and the harbor signs. Ids with neither (from a new pack) get a generated colour and their first letter.

- **Colours:** the interface takes all its colours from the block at the top of `src/client/styles.css`. Card and player colours are in `theme.ts`.
- **Animations:** `src/client/effects.ts` has one case per game event. Devices set to reduce motion get none.
- **Sounds:** `src/client/sounds.ts` makes every sound in code, so there are no audio files.
- **Font:** Bricolage Grotesque, served from `public/fonts/` under the SIL Open Font License.

## Layout

```
server/index.ts        boardgame.io server + static file serving
src/game/              shared by server and client
  types.ts             pack, map and state types
  hex.ts               hex geometry (corners/edges on an integer lattice)
  maps.ts              validation, random dealing, auto harbors, built-in maps
  rules.ts             legal-move queries and scoring (the UI uses these for highlights)
  game.ts              boardgame.io game: moves, setup, hidden-info player view
  packs/               content packs
  game.test.ts         unit tests + simulated full games + framework integration
src/client/            React UI (Mantine + SVG board)
  GameView.tsx         the game screen
  art.ts, theme.ts     drawings, and which one each id uses
  effects.ts, Dice.tsx animations
  sounds.ts            sounds
```

Every move runs only on the server (`client: false`) and is validated there. Other players' hands, development cards and the deck order are hidden from each client through `playerView`.
