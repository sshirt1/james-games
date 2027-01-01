# 🌻 Word Garden

A take-your-time crossword tile word game for 2–4 players, in the spirit of the classic word tile games, with its own name, garden board, tiles and rules wording.

## How it plays
- Everyone has **7 letter tiles**. On your turn, put tiles in one straight line to make a word that crosses or touches the words already in the garden (the first word covers the ⭐).
- Letters have points (Q and Z are worth 10). Flower squares: **2L** 🌼 letter ×2, **3L** 🌻 letter ×3, **2W** 🍀 word ×2, **3W** 🌈 word ×3. Every word made in a move counts.
- Using all 7 tiles in one move is a **🌈 Full Bloom**: +35.
- The blank tile can be any letter and is worth 0.
- Swap tiles (while the bag has 7 or more), skip, or give up. The game ends when the bag is empty and someone uses their last tile (their leftover-tile points move from the others to them), or after everyone skips three times in a row.
- 🌱 **Small** garden: 11×11 with 61 tiles (quicker). 🌳 **Big**: 15×15 with 101 tiles.

## Which words count
Whoever starts the game picks, and it stays for the whole game (💡 hints use the same list):
- 🗣️ **Everyday words** (`everyday.txt`, about 61,000): words people really know, with enough short ones for tricky letters (ZIT, AQUA, JAVA, AXE), but no spelled-out letters (AITCH, CEE) or words only word-game fans know (QAT, XU). Made from the two other lists by `tools/build-everyday.py`, using SCOWL sizes up to 60 and how often each word turns up in real writing ([wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, data CC BY-SA 4.0); every 2 to 4-letter word added was picked by hand.
- `common.txt` (about 39,000) is not a choice for players: it's the simplest words, which the computer players use in Everyday games (and Word Shake uses for its grids and computers), so a wider Everyday list doesn't make them harder. From SCOWL sizes 10–35 (Kevin Atkinson's Spell Checker Oriented Word Lists, copyright notice in [`SCOWL-COPYRIGHT.txt`](SCOWL-COPYRIGHT.txt)).
- 📚 **All words** (`words.txt`, about 168,000): everything above plus the public-domain ENABLE list and a few newer game words (QI, ZA…), so odd words like XU and AA count too.

All lists leave out swear words, slurs and grown-up words. To let a word into Everyday words or keep one out, edit the lists in `tools/build-everyday.py` and run it (the commands are at its top). To change the other two, edit and run `node word-garden/tools/build-words.js enable1.txt scowl-2020.12.07/final`, then `build-everyday.py`.

## Ways to play
- **🤖 The computer:** 1–3 computer players, 🐣 Easy (shorter, smaller words) or 🦉 Smart (its best word). Saved on the device after every move (▶️ Keep playing). Unlimited 💡 hints.
- **👨‍👩‍👧 Family online:** sign in with the family account (name + PIN, shared with Pinochle), pick 1–3 family members, and go first. Then everyone moves whenever they can, like a game by mail. Each player gets 3 💡 hints. An open game updates as soon as someone moves; the home page's 🔔 Your move list shows games waiting on you, and the Home Screen app can send a notification. Opening `word-garden/?g=<id>` opens that game.

Players drag tiles along the rack to put them in any order, also while they wait (`moveInRack()` in `game.js`). The order is kept on the device only (`wordGarden.v1.order`, the last 40 games).

Online games are rows in the shared `jg_async_games` table, saved through [`../pinochle/js/async.js`](../pinochle/js/async.js); the game's whole state (board, bag, racks, scores, moves) is the row's JSON. The rules are in [`engine.js`](engine.js), which the database never runs: each player's device makes the move and the database checks it was their turn.

## Stats
Signed-in players' games count on the 🏆 Leaderboard and earn medals (Full Bloom, Big Word, Green Thumb, Word Sprout…). Online games are saved by a trigger when they end; games against the computer are sent by the game.

Supabase, in this order: [`../stats/supabase/async_games.sql`](../stats/supabase/async_games.sql), [`supabase/word_garden.sql`](supabase/word_garden.sql), then [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again.

## Tests
`node word-garden/test/engine.test.js` checks scoring, the word lists, the move rules, the move finder and plays whole games between computer players.
