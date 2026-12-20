# 🃏 Casino

The classic fishing card game (Cassino) for 2–4 players, made for kids on iPad. There are no sweep points.

- **Main screen:** Play offline, Play online, Stats, How to play (with pictures), and sign-in.
- **Offline:** you against 1–3 computer players, each set to 🐣 Easy, 🙂 Medium or 🧠 Hard. Pick 11, 21 or 31 points to win.
- **Online:** one person starts a room and shares the 5-letter code; 2–4 people each play on their own device (no computer players). If someone leaves, a computer plays for them until they come back.
- **Teams:** with 4 players, partners sit across from each other and share one pile and score.
- **Kid help:** the table cards your card can take glow, ✋ Take grabs the most it can, 💡 suggests a move, and each player's panel shows their cards, spades, aces and casinos so far.
- **Stats:** players who sign in with their family games account (the same name and PIN as Pinochle) get finished games recorded.

## Rules used

- Deal 4 cards to each player and 4 face up to the table, then 4 more each (none to the table) until the deck runs out: 6 deals with 2 players, 4 with 3, 3 with 4. The deal moves left each hand, and the player left of the dealer starts.
- Ace = 1, 2–10 are their number. Jacks, queens and kings have no number: one takes just one matching card.
- On your turn, do one thing:
  - **Take** cards that match your card, or groups that add up to it. You can take several groups and builds at once.
  - **Build** by putting a card on table cards to make a total, up to 10, that you hold a card for. You must keep that card.
  - **Raise a build** by adding a card to a single build to make it bigger. The build becomes yours.
  - **Double build** by grouping cards and builds that each make the same total. You can't raise a double build.
  - **Drop** (trail) a card on the table. You can't drop while you own a build.
- When the deck runs out, the last player to take cards gets what's left on the table.
- Each hand: most cards 3, most spades 1, Big Casino 10♦ 2, Little Casino 2♠ 1, each ace 1. A tie for most cards or spades scores nothing.
- The first to reach the target wins. If the top scores tie, play another hand.

## Host tools (online)
So nobody gets stuck, the host picks a **⏱️ time for each turn** in the lobby (1, 2 or 5 min, or none; 2 min to start). Everyone sees the countdown. When a person's time runs out, the computer makes that move for them, and they play their next turn as normal. The host's **👥** button lists the players and can **✖ take out** someone who is stuck: the computer plays their seat until they join again with the code. Someone whose connection drops is played by the computer the same way. The shared code is `pinochle/js/hosttools.js`.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules and the computer players (no screen code; also runs in Node) |
| `game.js` | Screens, controls, online play and stats |
| `net.js` | PeerJS host and client (a copy of Tile Tycoon's, with its own room prefix) |
| `supabase/casino.sql` | Stats tables, security rules and stats functions |
| `test/engine.test.js` | Rules checks and computer-vs-computer games: `node casino/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js` and `../pinochle/js/account.js`, so one sign-in works across the games.

To test online play without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `casino_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/casino.sql`](supabase/casino.sql) and click **Run**. It's safe to run again.

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up.

**Security:** anyone can read stats. Games can only be added through `casino_report_game`, only by a signed-in player who sat at that table, and each game is recorded once. Places are worked out on the server from the final scores.
