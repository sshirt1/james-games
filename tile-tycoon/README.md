# 🏢 Tile Tycoon

A board game about building companies, buying shares and earning bonuses in mergers, for 2–6 players.

- **Main screen:** Play offline, Play online, Stats, How to play, and sign-in.
- **Offline:** you against 1–5 computer players.
- **Online:** one person starts a room and shares the 5-letter code. Everyone else plays on their own device, with voice chat and (on computers) screen sharing. A TV or spare iPad can join as the board screen.
- **Stats:** players who sign in with their family games account (the same name and PIN as Pinochle) get their finished games recorded.

## Host tools (online)
So nobody gets stuck, the host picks a **⏱️ time for each turn** in the lobby (1, 2 or 5 min, or none; 2 min to start). Everyone sees the countdown. When a person's time runs out, the computer makes that step (placing a tile, picking a company, selling or buying, or OK on a merger) for them, and they play their next turn as normal. The host's **👥** button lists the players and can **✖ take out** someone who is stuck: the computer plays their seat until they join again with the code. Someone whose connection drops is played by the computer the same way. The shared code is `pinochle/js/hosttools.js`.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules and the computer players (no screen code; also runs in Node) |
| `game.js` | Screens, controls, online play and stats |
| `net.js` | PeerJS host and client (a copy of Pinochle's, with its own room prefix) |
| `media.js` | Voice chat and screen sharing |
| `supabase/tiletycoon.sql` | Stats tables, security rules and stats functions |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js` and `../pinochle/js/account.js`, so one sign-in works in both games.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `tiletycoon_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/tiletycoon.sql`](supabase/tiletycoon.sql) and click **Run**. It's safe to run again.

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up.

**Security:** anyone can read stats. Games can only be added through `tiletycoon_report_game`, only by a signed-in player who sat at that table, and each game is recorded once. Places are worked out on the server from the final money.
