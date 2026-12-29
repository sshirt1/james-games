# 🔠 Word Shake

A fast word-finding game for 2–8 players, in the spirit of the classic letter-grid party games, with its own name, look and wording. Play against the computer on one device, or online with the family, each person on their own device.

## How it plays
- **A round:** the letters shake, and everyone gets the **same** grid (4×4, 5×5 or 6×6). Before the timer runs out (1, 1½, 2 or 3 minutes), find words by **swiping** across letters that touch (across, up, down or corner to corner), using each square once per word. Let go to send the word. Or **tap** letters one by one and tap **✅ Enter** (or the last letter again). A keyboard works too: type the word, press Enter.
- **Qu** is one square.
- Words are checked as you go: ✅ +points, 🤔 not a word, 🧩 not on the grid, 🔁 already found, ✋ too short.
- **🏁 I’m done** ends your round early; when everyone is done, the round ends.
- **Points:** 3 letters = 1, 4 = 2, 5 = 3, 6 = 4, and so on (letters − 2).
- **The twist:** when time’s up, any word that **two or more** players found is crossed out and scores nothing, so the points come from words only you found. The host can pick **👯 Both score** instead (shared words count for everyone who found them), or **✨ Only-you ×2** (shared words count, and words only one player found score double).
- **After each round:** everyone’s words (crossed-out ones show who else had them) and the scores. Tap any word for its meaning and to light it up on the grid. Words nobody found aren’t shown (the engine still works them out in `S.last.missed`).
- **The end:** after 1, 3 or 5 rounds, the most points wins. Ties share the win.

## Host choices
Grid size, round time, rounds, shortest word (3 or 4 letters), same words (crossed out, both score, or only-you ×2), and which words count: 🗣️ **Everyday words** (about 61,000 words people really know) or 📚 **All words** (about 168,000, odd ones like QI and ZA too). The lists are Word Garden’s (`../word-garden/everyday.txt` and `words.txt`; grids and computers use its simpler `common.txt`; see its README for where they come from).

Online the host also picks how long the scores stay up before the next round (host taps, 15 s, 30 s or 1 min), and during a game can **➕ add time**, **⏹️ end the round**, **✋ wait** on the scores, and use **👥** to take out someone who is stuck (their points are kept; they come back by joining with the code). The waiting room has the shared ❓ How to play button and tappable settings.

## 📬 Challenges
Challenge a friend from the start screen: both get the **same grids** (1, 3 or 5 rounds, with the usual choices) and each plays whenever they like, even at the same time. The clock starts when you tap Start and keeps going if you leave. Until both have finished, nobody sees the other's words, only how many rounds they've finished; then everyone's words are scored just like a live round. Finished challenges count for stats, medals and Bricks. The code is `duel.js`; the words are kept in `word_shake_duels` (`supabase/word_shake_duel.sql`), which no page can read.

## Computers
1–7, each Easy, Medium or Hard. They only use the simplest words (`common.txt`), so they often find the same words as people (and get crossed out). Easy ones find a few short words; Hard ones find lots, long ones too. Against computers the game is saved as you go; ☰, ❓ or leaving the page pauses the clock.

## Files
| File | What it does |
|---|---|
| `engine.js` | The rules: grids, finding words (solver), checking, scoring, computer players (no screen code; also runs in Node) |
| `game.js` | Screens, swiping and tapping, online play and stats |
| `duel.js` | 📬 Challenges: the screens, and sending words as they're found |
| `net.js` | Online rooms (shared: `pinochle/js/rooms.js`) |
| `supabase/word_shake.sql` | Stats tables, security rules and functions |
| `supabase/word_shake_duel.sql` | 📬 Challenges: the hidden words, and who won (run after `word_shake.sql`; test: `test/database.test.mjs`) |
| `test/engine.test.js` | Rules checks: `node word-shake/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js` and Pinochle’s `account.js`, `avatar.js`, `media.js`, `hosttools.js`, `lobbyhelp.js` and `usage.js`, so one sign-in works across the games.

## Stats setup (one time)
Run [`supabase/word_shake.sql`](supabase/word_shake.sql) in the family Supabase project, then [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again for the medals (Shake It Up, Word Detective, Shake Master, Word Collector, Six Letters, Mega Word, Big Shake, plus the usual win and games medals). Until then the game works; finished games wait on the device and are sent once stats are on.

**Security:** anyone can read stats. Games can only be added through `word_shake_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores.

## 📖 Word meanings

On the round's scores, tapping a word shows a short meaning. `defs/` holds one small file per first two letters,
built by `tools/build_defs.py` (the commands are at the top of that file) from Open English WordNet and, for unusual
words, Webster's 1913 dictionary. Senses that are slurs, swearing or about sex are left out; add words to `NEVER`
there to hide them. Little words like "the" and hand fixes are in `tools/small_words.json`. Don't edit `defs/` by hand.
About 96% of the Everyday words and 78% of All words have a meaning; the rest say "No definition for this one yet."
