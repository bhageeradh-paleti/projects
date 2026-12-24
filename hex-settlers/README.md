# Hex Settlers

An online board game for 2–4 friends, each playing on their own device: a hex island, dice-driven resource production, roads, villages and towns, trading, and development cards. Built on [boardgame.io](https://boardgame.io) (MIT) with a React client. One small Node server runs the game and serves the web page.

Includes a **map editor**, three built-in maps, and **content packs** for adding your own resources and cards. Art is placeholder emoji for now, and swapping in real art means editing one file.

## Run it locally

```bash
cd hex-settlers
npm install
npm run dev        # game server on :8000, web app on http://localhost:5173
npm test           # rules engine tests, including 12 full simulated games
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

- **Create game**: pick a pack, a map, the number of players and the points needed to win. You get a link to share.
- Friends open the link, type a name and take a seat. The creator starts the game, either when everyone has joined or early with 2+ players.
- **Rejoin link** (under *Invite & rejoin links*): opens your seat on another device or after clearing your browser. Keep it private.
- If a player drops out for more than 60 seconds, the creator gets an **Auto-play** button. It skips that player's turn and handles their discards and bandit moves at random until they return.

Rules: snake-order setup, production on dice rolls (with the bank-shortage rule), discarding half on a 7 if you hold more than 7 cards, the Bandit, 4:1 bank trades, 3:1 and 2:1 harbors, player trades with counter-offers, development cards (one per turn, not on the turn you bought it), Great Road (5+) and Bandit Chief (3+ Bandit cards) worth 2 points each. You can only win on your own turn.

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

## Art

`src/client/theme.ts` maps every id (resource, terrain, card, piece) to a colour and an icon. Icons are emoji for now. To use real art, put images in `public/assets/` and set `icon: '/assets/timber.png'`; the board and UI render images automatically. Ids without an entry (from a new pack) get a generated colour and their first letter.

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
```

Every move runs only on the server (`client: false`) and is validated there. Other players' hands, development cards and the deck order are hidden from each client through `playerView`.
