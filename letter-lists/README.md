# 📝 Letter Lists

A fast category word game for 2–8 players. Play against the computer on one device, or online with the family, each person on their own device.

- **A round:** a letter rolls (Q, U, V, X, Y and Z are left out unless the host allows all letters) and 6, 9 or 12 categories appear. Before the timer runs out (1, 2 or 3 minutes), everyone writes one answer per category that starts with the letter. Tap **✅ Done** to finish early; when everyone is done, time's up.
- **Checking:** when time's up, everyone checks the answers before anything is scored. The game knows lots of answers for every built-in category (`words.js`) and accepts them by itself, close misspellings too (elefant → ✨ Elephant); answers with the wrong first letter don't count. Answers it doesn't know show in yellow, and everyone votes 👍/👎 on them (a tie counts). **Tap any answer** to vote on it too (more 👍 = counts, more 👎 = doesn't, a tie keeps the game's call), or to say which other answers are **the same** as it (in Match mode a 👯2 tag shows them, same color = same answer); the game groups plurals and known words by itself. You can't vote on your own answer, except against computers, where you decide. The host can also make any answer count or not. Checking ends when everyone taps **✅ Done checking** (online, the host can ⏭️ score it now). In the scores, anyone can still change which answers are the same, and the host can still flip an answer; the points update.
- **Two ways to score** (the host picks, on the setup screen or in the lobby, where both are explained):
  - **🦄 Regular:** 1 point for each good answer. Host choices: **👯 same answers cancel** (nobody scores them; on by default: they show 👯 0 as soon as checking starts and need no votes) and **⭐ bonus words** (a point for each word that starts with the letter: "Big Brown Bear" = 3).
  - **👯 Match:** think like everyone else! A good answer scores 1 point if at least one other person has the same answer: everyone with it gets 1 point, however many people match; no match is 0. (No bonus words.) Computers aim for the common answers.
  - **Picked for you:** until the host taps a mode, 2 players get 👯 Match and 3 or more get 🦄 Regular. **2 players in Match are a 🤝 team**: they always score the same, so the end screen shows one team score and the pair's best (kept on the device for each pair and set of rules) instead of a winner. Team games are reported with `team` and don't count as wins in stats.
- **The end** (host's choice): after 3, 5, 8 or 10 rounds, or the first to 10, 20, 30 or 50 points. Ties share the win.
- **Categories:** about 55 built in, in packs the host turns on or off: 🧒 Easy (Animals, Foods, Toys, Things in a kitchen…) and 🧠 Harder (Countries, Cities, Action words, Famous people…). The old 🕎 Holidays pack is gone (Jan 1, 2027): its categories are in Easy (Costumes, Parties, Birthdays, Summer camp, Hanukkah) and Harder (Jewish foods, Bible people and stories, Passover, Shabbat and synagogue, Holidays). **✏️ Our categories** lets the family add their own; they're saved with the signed-in account (or on the device when not signed in) and mixed in when the host turns on ✏️ Ours. Everyone votes on answers to those, since the game doesn't know them.
- **👶 Easy mode** (each player's own switch, kept on their device): every category shows a few answers to tap instead of typing. Some are right, some are tricks (the wrong letter, or the wrong category).
- **Computers:** 1–7, each Easy, Medium or Hard. Easy ones leave more blanks and pick short, common words; Hard ones fill almost everything, pick longer words and go for bonus words when bonus is on (in Match mode they go for the most common answers). They only write answers the game knows.
- **Against computers** the game is saved as you go. ☰ or leaving the page pauses the clock; ▶️ Keep playing picks it up again.

## 📬 Team challenges (take your time)
Two friends get the **same letter and the same categories** and each plays whenever they like (6, 9 or 12 categories; 1, 2 or 3 minutes; 🧒 Easy, 🙂 Medium or 🧠 Hard). It's a 🔁 match that keeps going: each letter is one round, the next is ready as soon as you've both played, and either of you can 🏁 end the match. It's a 🤝 team game: every answer you **both** wrote is a point together, and the pair's best round for those settings is the score to beat. When you've both finished a round, it shows to both of you with the matches lit up (👯). Answers match when they're the same word: capitals, spaces, "the", plurals and small slips of words the game knows don't matter; an answer with the wrong letter never matches, and there's no voting. Your answers stay hidden in the database until the other has finished that round. Links, time limits and guests work like every other challenge.

## Host tools (online)
So nobody gets stuck, the host picks a **🔍 time to check** the answers (1, 2 or 3 min, or none; 2 min to start) and how long the scores stay up before the **⏭️ next round** (host taps, 15 s, 30 s or 1 min; 30 s to start). When checking time runs out, the answers are scored. During a game the host can **➕ add time** (while writing too), **⏹️ stop the timer**, **⏭️ score it now** and **✋ wait** on the scores. The host's **👥** button lists the players and can **✖ take out** someone who is stuck, so the game stops waiting for them (their points are kept). They come back by joining with the code.

## Files

| File | What it does |
|---|---|
| `words.js` | The categories and the answers the game knows for each one |
| `engine.js` | The rules: letters, categories, checking, voting, scoring, computer players and Easy-mode choices (no screen code; also runs in Node) |
| `game.js` | Screens, controls, online play and stats |
| `net.js` | Online rooms (shared: `pinochle/js/rooms.js`) |
| `duel.js` | 📬 Team challenges: the start screen's box and the challenge screens (`keys()` says which answers match) |
| `supabase/letter_lists_duel.sql` | Team challenges: answers kept hidden until both finish a round, matching, and stats when it's over |
| `test/database.test.mjs` | Checks `letter_lists_duel.sql` in PGlite: `node letter-lists/test/database.test.mjs` |
| `test/two-players.html` | Test page: both players on one screen, Supabase replaced by PGlite in the browser |
| `supabase/letter_lists.sql` | Stats tables, the family's own categories, security rules and functions |
| `test/engine.test.js` | Rules checks: `node letter-lists/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js` and `../pinochle/js/media.js`, so one sign-in works across the games.

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

**Adding a category:** add a line to `words.js` with an id, a pack, an emoji, a name and the answers. More answers means fewer votes and better computer players. Run the test afterwards; it checks every answer starts with a letter.

## Stats setup (one time)

Stats and saved categories live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `letter_lists_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/letter_lists.sql`](supabase/letter_lists.sql) and click **Run**. It's safe to run again, and running it again after an update adds anything new (Match mode added a `mode` column for games and a `matches` count for players; 2-player teams added a `team` column).

Until then the game works normally. The Stats screen says stats aren't switched on yet, finished games are kept on the device and sent once stats are set up, and custom categories stay on the device. The Leaderboard page (`stats/`) picks up `letter_lists_leaderboard()` automatically.

**Security:** anyone can read stats. Games can only be added through `letter_lists_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores. Games against computers count too (the computers are saved without an account). Each account can only see and change its own categories.
