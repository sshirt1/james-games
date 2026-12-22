# 💭 If You Were…

A party game for 2–10 players (3 or more is best). Online only: each person plays on their own device, joined with a room code, with 🎤 mic and 📷 camera. No computer players.

- **Each round is about one person:** “If Leo were a dessert, which would they be?” with 6 picture choices (about 120 questions built in, in `questions.js`, all written for this game). On Leo's own device it reads “If you were a dessert, which would you be?”
- **Picking:** everyone, the person it's about too, secretly taps the choice that fits that person best. You can change your pick (or tap it again to take it back) until everyone has picked or time is up. Nobody's device gets anyone else's pick until the reveal (only who has picked ✅).
- **Points:** 👥 +1 for picking the most popular answer (in a tie, every tied answer counts), and 🔮 +1 more for picking what the person picked for themselves (they don't get that bonus for themselves). Highest score wins; ties share the win.
- **Who the questions are about (the host picks in the lobby):** **🎮 Just the players** (the default), or **➕ Players and more**, where the host adds up to 10 other names (a pet, Grandma, a teacher, a friend who isn't there). Rounds about an extra name only score the 👥 popular pick. The game goes around everyone 1, 2 or 3 times in a mixed-up order.
- **Reveal:** the choices show how many picked each one and who, the most popular one(s) in green, and a 🙋 tag on the person's own pick. The host taps ▶️ to go on.
- **Host choices:** time to pick (20 sec–1½ min, or ∞ no limit) and how many times around.
- **Host tools, so nobody gets stuck:** 🔀 new question (everyone picks again), ⏭️ show the picks now, ➕ add 30 seconds, and 👥 take a player out (the game stops waiting for them and skips the rounds about them) or let them back in. A player who was taken out can also rejoin with the code.
- **The end:** **📄 See the report** shows every round's question, everyone's picks and points. **🖨️ Save as PDF** opens the print window.
- **Sign-in** (optional) with the family games account shared with Pinochle shows each player's cartoon avatar and keeps **📊 stats**: wins, games, 👥 popular picks, 🔮 mind reads, 🪞 how often your own pick about yourself was the most popular, and your best score. Each signed-in player's device sends the finished game (the first one counts), and the game also shows on the site's 🏆 Leaderboard page with medals. **One-time setup:** run [`supabase/if_you_were.sql`](supabase/if_you_were.sql) in the family Supabase project (SQL Editor → New query → paste → Run), then run [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again for the medals.

Files: `supabase/if_you_were.sql` (stats tables and functions), `questions.js` (the built-in questions), `engine.js` (rules, no screen code), `game.js` (screens, online play, report), `net.js` (online rooms, shared: `pinochle/js/rooms.js`). The host's browser runs the game; if the host reloads, the room re-opens with the same code and players can rejoin.

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

Rules test: `node if-you-were/test/engine.test.js`
