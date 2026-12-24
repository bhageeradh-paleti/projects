# Hex Settlers v2: look, motion and sound

**Status:** built on the `hex-settlers-v2` branch. The owner approved the look, the cards and the sounds, and asked for
the Ranger card to be renamed Bandit.
**Preview:** `2026-12-24-hex-settlers-v2-preview.html` in this folder. Open it in a browser: it has the new
tiles and cards in the Harbour Dusk scheme, and a button for each action's animation and sound. It is a mock-up, not the game.

## Goal

v1 works but looks plain and mostly white. v2 keeps the rules exactly as they are and changes how the game
looks, moves and sounds: one consistent theme, illustrated tiles, animated cards and actions, a sound per action.

## What the review found

| Finding | What it means for v2 |
|---|---|
| Colours are written directly into six client files (about 60 different values), next to only six shared ones | This is why no single theme comes through. All of them move into one theme block first |
| Tiles are a flat colour plus one emoji, all drawn by one shared component (`HexTile`) | Redesigning that one component updates the game, the map editor and the lobby previews together |
| The green player is almost the same colour as woodland. To someone who is red-green colour-blind, red and green players look nearly identical | New player colours, plus an outline and a shape (circle, triangle, square, diamond) on each piece. No red stands out from these tiles by colour alone, so the outline and shape are needed |
| On phones, pop-up messages cover the player's hand | Card gains become animations instead of pop-ups; the remaining messages move off the hand |
| The only sound is the "your turn" beep | New sounds, generated in code: no files to download or license |
| **Existing bug:** new events are detected by the log getting longer, but the log is capped at 300 lines. 18 of 24 simulated games reached the cap. From then on, by reading the code, event pop-ups and log scrolling stop (the "your turn" notice still works) | Must be fixed first, or v2's animations and sounds would stop mid-game too |
| **v1 is not on `main`.** It exists only on `claude/youthful-ride-qfpe02` | It has to be merged before anything deployed from `main` contains the game |

## Design

### Colours

**Harbour Dusk**, chosen by the owner: deep sea blue with lamp-yellow buttons. It is the only scheme v2 ships. All
colours live in one block and nothing else in the code uses a raw colour, so another scheme can be added later.

Text passes the 4.5:1 contrast standard. The font becomes Bricolage Grotesque (open licence), served from our own
site instead of Google's.

### Cards

- Cards go back to v1's wide shape (picture on the left, number on the right) and keep the coloured backgrounds. A
  tall version is in the preview for comparison.
- Pictures are drawn for the game instead of using emoji, which look different on every phone and computer:
  timber is pines and a log, clay a stack of bricks, wool a sheep facing you, ore a pile of stones with gold flecks,
  spice two chillies. The harbour signs use the same pictures.
- Grain moves from a yellow to a dark brown background so the wheat stands out (two other choices in the preview).
- Each card shows its name. Holding two or more shows cards stacked behind; empty ones are greyed out.
- The Ranger card becomes the Bandit card: it gets the hooded thief and says what it does. The other special cards
  (Pathfinders, Bountiful Harvest, Requisition, Monument, Caravan) get drawings in the same style during the build.

### Tiles and board

- Every terrain becomes a small drawn scene: pine forest, terraced clay pit, sheep pasture, wheat field with a
  turning windmill, snowy peaks, dunes, plus the Frontier pack's spice grove and the editor's "random" tile.
- Tiles sit on a sand border, which gives roads and villages a clear background. The island gets a beach, surf
  and drifting waves; harbours become small boats with a sign.
- The rule from v1 still holds: point a terrain at an image file to replace its drawing. Terrains from custom
  packs with no drawing keep the automatic colour and letter.

### Animation and sound for each action

| Action | Animation | Sound |
|---|---|---|
| Roll | 3D dice tumble, then the total appears | Dice rattle in the hand, then land one after the other |
| Tiles produce | Matching tiles lift and glow; cards fly from tile to hand | One rising note per card |
| Build road | Road draws itself along the edge | Two knocks |
| Build village | Drops, bounces, kicks up dust | Knocks and two notes |
| Upgrade to town | Squashes, then springs up as a town | Knocks and a rising chord |
| Trade (bank or player) | Cards cross between the two sides | Coins |
| Buy card | Card flies to the hand and flips over | Card flick |
| Play card | Card grows in the centre for everyone, then fades | Swish and a chord |
| 7 and discard | Discarded cards leave the hand | Card slides |
| Move bandit, steal | Bandit hops to the tile; a face-down card moves to the thief | Tiptoe notes and a thud, then a swish |
| Turn change | Banner in the player's colour; a ring fills round the active player | Bell |
| Longest road or largest army changes hands | Badge flies to the new holder | Short flourish |
| Win | Confetti and a banner | Fanfare |

- I read "time animations" as the turn banner and ring. The ring only shows how long a turn has taken; it does
  **not** end anyone's turn. A real time limit would be a rule change and is not in this plan.
- Other players' actions animate too, with quieter sounds. The turn bell is always at full volume.
- Sounds imitate wood, cards and coins in a small room rather than plain electronic notes.
- One control mutes sound (the existing setting is kept). Devices set to reduce motion get no movement.
- Animations never block play for more than about a second. They are skipped after a reconnect or when the tab was
  in the background, so nobody has to sit through a backlog.

## Build steps

Each step ends with the type check, all unit tests and a browser check, then its own commit.

0. **Get v1 onto `main`** by pull request. Then branch `hex-settlers-v2` from `main`.
1. **Reliable events** (`game/types.ts`, `game/game.ts`, `GameView.tsx`). Give each log entry a running number and an event
   type (roll, gain, build, trade, and so on), and detect new events by number. This fixes the 300-line bug.
   Tests: events keep arriving past 300 lines; the log never reveals which card was stolen or bought.
2. **Theme** (`styles.css`, `theme.ts`, `main.tsx`, `index.html`). Move every colour into the scheme block, make the Mantine
   components (buttons, dialogs, inputs) follow it, and add the font.
3. **Tiles, cards, board and pieces** (new `art.tsx`; `svg.tsx`, `Board.tsx`, `GameView.tsx`, `theme.ts`, `ui.tsx`). Each terrain is defined once and reused, so
   the largest map stays light.
4. **Sound** (new `sounds.ts`). One small function per sound, matched to event types. Replaces the beep.
5. **Animation** (new `effects.ts`; `GameView.tsx`, `Board.tsx`, `styles.css`), using the browser's built-in animation support. After a
   roll, the screen holds the previous state until the dice land, so the hand and log don't give away the result.
6. **Remaining screens**: home, waiting room, map editor, dialogs, end screen, phone layout.
7. **Release**: full check below, then a pull request into `main`.

No new libraries are needed.

## Checks before merging

- All existing tests pass, including the 12 full simulated games.
- A complete three-player game in real browsers with no page errors, running past 300 log lines.
- Screenshots of every screen, at laptop and phone size.
- The largest map on a slowed-down browser stays smooth while cards fly.
- With reduced motion on and sound muted, the game is still fully playable.

## Deploying

Render rebuilds when `main` changes, if the service is set to follow `main` with automatic deploys on. Games are kept
only in memory, so **a deploy ends any game in progress**: merge when nobody is playing. If v2 misbehaves,
reverting the merge brings v1 back.

## Not included

Music, image-file artwork, a 3D board, turn time limits, new cards or rules.

## Choices made while building

The owner asked for these to be decided and listed for review afterwards.

- The army award "Strongest Guard" is now "Bandit Chief", since it counts Bandit cards.
- Players are red, blue, cream and turquoise, each with a shape.
- The two players in a theft see which card moved. Everyone else sees a face-down card.
- Tapping a button or card that can't be used says why, because phones have no hover text.
- Phones show all players in a two-column grid instead of a strip that scrolls sideways.
- On phones the waves and boats stand still to save battery. The windmills still turn.
- On small laptops the cards are slightly narrower, so two special cards fit beside the hand; more start a second row.
- In a background tab only the turn bell and the win fanfare play.
