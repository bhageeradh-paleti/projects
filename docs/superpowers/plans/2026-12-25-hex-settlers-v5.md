# Hex Settlers v5: how to play, turn alerts, reactions, new ways to play

**Why:** new friends should be able to learn in the game itself, nobody should miss a 60-second turn, and the table should feel livelier and less the same every time.

Picked in chat on 2026-12-25 (features 1, 2, 3 and 5). The details below are my choices.

## How to play
- A short guide with pictures, open from the home page, the waiting room and during a game. It reads names, costs and numbers from the content pack, and explains whichever ways to play the game uses.
- Hints while you play: one line about what to do now, and three strong corners ringed while you place villages. They stop once you've finished a game or hidden them; a switch in the guide brings them back.

## Turn alerts
- The browser tab's title says what is waiting for you: your turn, cards to discard, a trade offer. The last two now make a sound as well.
- The phone vibrates (Android; iPhones don't allow it), and the screen stays on while a game is running.

## Reactions
- Six drawn faces and six phrases. They pop up on the sender's player card, or over the board if the card is scrolled out of view.
- Sent through boardgame.io's chat: it checks who sent it, leaves the game state alone and still works after a win.

## Ways to play (can be combined; chosen when the game is created)
- **Fixed rounds:** the game ends after 8, 12, 16 or 20 rounds, or when someone reaches the target. Everyone gets the same number of turns. The most points win, hidden ones included; a tie is shared.
- **Hidden map:** the coast and the Bandit's tile are visible, everything inland is hidden. A road or village uncovers the tiles it touches. After setup, whoever uncovers one takes a card from it. The Bandit can't go to a hidden tile. The server shuffles the hidden tiles at the start and never sends them to players, so neither the map picture nor the browser gives them away.
- **Teams of two** (4, 6 or 8 players): partners sit opposite each other in turn order, add up their points (target 15 instead of 10) and see each other's cards. They can't rob each other, and trade as usual. Partners are picked in the waiting room and kept for a rematch. If a player is kicked, their buildings still count for the team.

## Approaches considered
- **Modes as house rules** (chosen) rather than one exclusive "mode": three independent switches combine freely and reuse the form, the checks and the rules list.
- **Hiding tiles:** by distance from the coast (chosen); at random would leave holes in the coast and make setup a lottery.
- **Partners:** "Be partners" swaps two seats (chosen), so teams are always complete; free team numbers would allow lopsided teams.
- **Reactions as game moves:** rejected, because moves are refused after a win and would fill the game log.

## Left out
Free-text chat, giving cards to a partner for nothing, computer players, saved games.

## Changed while building

- **Hidden map: everyone starts on the coast.** With free setup only 1–2 of the 6 inland tiles of the Classic map were still covered at the first roll (4 players, 32 bot games), so there was nothing to explore. Starting on the coast leaves all 6, 13 or 24 covered. Bot games then take about a quarter to two fifths more rounds than without a hidden map. Two cards per uncovered tile instead of one made little difference, so it stays at one.
- **No cooldown on reactions:** the list closes after each one, which is slow enough among friends.
- **First roads uncover tiles too** (asked for after the build). First villages still go on the coast only, not next to a tile someone just uncovered. With 40 simulated setups each, about 4 of 6 tiles (4 players), 10 of 13 (6) and 19 of 23 (8) are still covered at the first roll, and there is no card for uncovering during setup.
- **Two outer rings open, and every uncovered tile pays a card** (asked for after that; replaces the coast start and the setup exception above). Classic then hides nothing and Big Island one tile, so there is a new built-in Round Island (37 hexes), picked for hidden maps with up to 6 players.
- **First villages may go next to uncovered tiles** (asked for last): any corner whose tiles are all uncovered, by the standard rules.
