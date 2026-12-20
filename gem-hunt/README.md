# 💎 Gem Hunt

The rarest answer wins! A family word game for 1–8 players. Play alone for a best score, against the computer on one device, or online with the family, each person on their own device.

- **A round:** one question shows (Name a fruit, Name a sea animal, Name something in a bedroom…). Before the timer runs out (20 s, 30 s, 45 s or 1 min), everyone types **one** answer and taps **✅ Done**. When everyone is done, time's up.
- **Scoring:** the game knows about 17,000 answers to 101 questions (`prompts.js`, more questions in `prompts-new.js` and more answers in `prompts-more.js`), sorted into 4 levels by how few people would think of them:

  | Level | Points | Example (Name a fruit) |
  |---|---|---|
  | 🪨 Pebble | 1 | Apple |
  | 🔹 Crystal | 2 | Pear |
  | 💎 Gem | 4 | Papaya |
  | 👑 Treasure | 8 | Durian |

  Close misspellings count (duriann → ✨ Durian), and so do plurals, other spellings (Hippo / Hippopotamus) and extra words in front (a pair of socks → Socks, fuzzy slippers → Slippers).
- **Answers the game doesn't know** go to a vote: everyone else taps 👍 or 👎 (a tie counts; alone, you decide). If it counts, it's a 💎 Gem. The host (or the player, on one device) can flip any answer with 🔄.
- **👯 Copycats** (host's choice, on to start): if two people say the same thing, it wasn't so rare after all, and each drops one level.
- **After each round** the game shows rare answers nobody said, so everyone learns a few.
- **The end:** after 5, 7 or 10 questions. Most points wins; ties share the win. Your best score is kept on the device (alone and against others separately).
- **Question packs** the host turns on or off: 🧒 Easy (fruits, pets, toys, things in a bedroom, something yellow, a snack, camping…), 🙂 Medium (countries, US states, Disney movies, dog breeds, trees, cheeses, video games, board games…) and 🧠 Hard (capital cities, rivers, languages, US presidents, artists, myths, gems and minerals, chemical elements…).
- **New questions each game:** each device remembers the last 200 questions it asked and picks other ones first.
- **👶 Easy mode** (each player's own switch, kept on their device): 4 answers to tap instead of typing, one from each level. Which is the treasure?
- **Computers:** 0–7, each Easy, Medium or Hard. Easy ones mostly say common answers (and sometimes nothing); Hard ones go for gems and treasures. Different computers try not to say the same thing.
- **On one device** the game is saved as you go. ☰ or leaving the page pauses the clock; ▶️ Keep playing picks it up again.

## Why there's no AI grading
The levels were written ahead of time (by an AI, then checked by hand) instead of asking an AI during the game. That keeps it free, fast, private and working offline, and nobody has to look after an API key. A question's levels are just a guess at what's popular; to change one, move the answer to another level in `prompts.js`.

## Host tools (online)
So nobody gets stuck, the host picks a **🗳️ time to vote** (30 s, 1 or 2 min, or none) and how long the scores stay up before the **⏭️ next question** (host taps, 10, 20 or 40 s). When voting time runs out, the answers are scored. During a game the host can **➕ add time** (while answering too), **⏹️ stop the timer**, **⏭️ score it now** and **✋ wait** on the scores. The **👥** button lists the players and can **✖ take out** someone who is stuck, so the game stops waiting for them (their points are kept). They come back by joining with the code.

## Files

| File | What it does |
|---|---|
| `prompts.js` | The questions and the answers the game knows for each, in 4 levels |
| `engine.js` | The rules: looking up answers, voting, copycats, scoring, computer players and Easy-mode choices (no screen code; also runs in Node) |
| `game.js` | Screens, controls, online play and stats |
| `net.js` | PeerJS host and client (a copy of Letter Lists', with its own room prefix) |
| `supabase/gem_hunt.sql` | Stats tables, security rules and functions |
| `test/engine.test.js` | Rules checks: `node gem-hunt/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js`, `../pinochle/js/media.js` and `../pinochle/js/hosttools.js`, so one sign-in works across the games.

To test online play without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

**Adding a question:** add a line to `prompts.js` with an id, a pack, an emoji, the question and the answers: 4 levels separated by `|`, answers by `,`, other spellings after `/`. Run the test afterwards; it checks every question has 4 levels and points out answers listed twice.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `gem_hunt_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/gem_hunt.sql`](supabase/gem_hunt.sql) and click **Run**. It's safe to run again.
3. Run [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again, so Gem Hunt gets its medals (Gem Finder, Jeweler, Treasure!, Treasure Hunter, Rare Mind, plus the usual win and games-played medals).

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up. The Leaderboard page (`stats/`) picks up `gem_hunt_leaderboard()` automatically.

**Security:** anyone can read stats. Games can only be added through `gem_hunt_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores. Games alone count as games played but not toward wins.
