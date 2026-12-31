# 🧠 Mind Match

A think-alike picture game for 2–8 players, played online. Each person uses their own device.

- **Cards:** everyone gets the same 54 picture cards. Each game deals them at random from a bank of 442 real photos (people and faces, crowds, rooms, towns, landscapes, weather, activities, plus some animals, food and things), so no two games use the same deck.
- **A round:** a word appears (Summer, Scary, Grandma, …, about 200 built in). Every picture has a few themes (family, beach, winter, party, music…) and every word lists the themes it fits, so a game only uses words that at least 6 of its 54 pictures fit. Everyone secretly taps the 3 or 5 pictures that fit it best, best one first, and taps ✅ **Lock in**. When everyone is in, the picks are shown.
- **🥁 Show picks** (host's choice): **one by one** (the start setting: one team or player every few seconds, lowest score first, then the scores; Duo shows one partner, then the other; anyone can tap ⏩ Show all) or **all at once**.
- **👥 Teams mode:** teams of 2. Your team scores 1 point for each picture you and your partner both picked. Needs an even number of players (4, 6 or 8). The host taps a player's team to move them, or taps 🔀 to mix the teams up.
- **🙋 Everyone mode:** no teams, so any number can play. You score 1 point for each picture you share with each other player.
- **🤝 Duo mode:** exactly 2 players on one team, with no opponents. Scored like a team, over 5–12 rounds. The end screen shows your score out of the most possible and whether you beat your best. Each device keeps the best score for each pair of players and each set of rules (picks, bonus, rounds), so you only race scores from games played the same way. Duo games are practice, so they don't count as wins or losses in the stats.
- **🎯 Same spot bonus** (host's choice): one more point for each spot that matches **in order from the top**: the same 1st pick, then the same 2nd pick, and so on, stopping at the first spot that's different. A match only in 3rd place is a plain match. In Everyone mode this is counted separately with each other player, so matching your 2nd pick with someone only counts if you also matched their 1st.
- **🏁 The end** (host's choice): first to a score (10–50) or the best score after 5–12 rounds. Ties share the win. Duo always plays a set number of rounds.
- **Host tools:** ✏️ type your own word or 🎲 roll a new one (everyone picks again), and ⏭️ show the picks without waiting for someone who is still picking. Players who leave are skipped until they come back.
- **⭐ Shortlist** (each player, on their own device): tap ⭐ Shortlist, tap every picture that might fit (they get a gold star), then ✅ Done to hide all the others and pick your finalists into your slots. 👁️ Show all brings the rest back; a new round or word clears the stars. Nobody else sees them.
- **Kid help:** press and hold any picture to see it big. Picks show numbered in a tray, and tapping one takes it back.

## 📬 Challenge a friend (take turns)
Two friends play together without being on at the same time (`duel.js`, `supabase/mind_match_duel.sql`). It's a team game, so nobody wins: your points together are the score to beat next time (🏆 best together with each friend).
- Whoever starts chooses the 1st word (from 3, or 🎲 others) and picks 3 pictures for it, best first. On each turn after that you first pick for the word your friend chose (you can't see their pictures until you've picked), see how you matched, then choose the next word and pick for it. 5 words in all, with the same spot bonus on (most is 30).
- The pictures for a word nobody has answered yet stay in `mind_match_duels`, which no page can read; only `mind_match_duel()` reads and writes it.
- It's a row of `jg_async_games`, so the 📬 box on the start screen, ⏰ time limits with reminders, 🔔 notifications, 🔗 links and 👤 guests come from the shared challenge code. Finishing one pays 🧱 Bricks for playing. It isn't in the ⚔️ records (`rivals.sql`), since there's no winner.
- Test: `mind-match/test/database.test.sql` (instructions at its top).

## Host tools (online)
So nobody gets stuck, the host picks a **⏱️ time to pick** (1, 2 or 3 min, or none; 2 min to start) and how long the picks stay up before the **⏭️ next round** (host taps, 20 s, 30 s or 1 min; 30 s to start, counted after a one-by-one reveal finishes). When picking time runs out, the picks of everyone who locked in are shown. The countdown shows inside the word box and on the picks screen. During a game the host can **⏭️ show picks now**, **➕ add time** and **✋ wait** on the picks. The host's **👥** button lists the players and can **✖ take out** someone who is stuck, so the game stops waiting for them (their points are kept). They come back by joining with the code.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules and scoring (no screen code; also runs in Node) |
| `game.js` | Screens, controls, online play and stats |
| `duel.js` | 📬 Take-turns challenges with a friend |
| `net.js` | Online rooms (shared: `pinochle/js/rooms.js`) |
| `cards.js` | The picture bank: id (file name in `pics/`), what it shows, photographer, link and license |
| `pics/` | The photos, cropped to 300×400 |
| `credits.html` | Photo credits page (linked from the menu) |
| `supabase/mind_match.sql` | Stats tables, security rules and stats functions |
| `test/engine.test.js` | Rules checks: `node mind-match/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js` and `../pinochle/js/media.js`, so one sign-in works across the games.

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

## The photos

The photos come from Google's [Open Images](https://storage.googleapis.com/openimages/web/index.html) dataset. Most are open-ended scenes that can mean many things: faces and feelings, families and friends, crowds, rooms, towns and markets, landscapes, weather, sports and celebrations, picked from Open Images' human-checked labels. The rest are single clear things (friendly animals, food, objects, vehicles). Scary or creepy pictures (snakes, spiders, screaming faces, clowns and so on) were left out on purpose. All were hand-checked, cropped (around faces when there are any) and resized. Every photo is a Flickr photo under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), and `credits.html` credits each photographer. That page is required by the license, so keep it.

Wide photos whose subject didn't fit a tall card are shown whole, with a soft blurred copy of the photo filling the space above and below.

To add a photo: put a 300×400 JPEG in `pics/` and add an entry to `cards.js` with its credit and its themes (`t`, from the themes the words in `TOPIC_THEMES` in `engine.js` use), then add it to `credits.html`. `node mind-match/test/engine.test.js` checks that every theme is known and that every game gets plenty of words. Only use photos whose license allows it.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `mind_match_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/mind_match.sql`](supabase/mind_match.sql) and click **Run**. It's safe to run again.

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up. The Leaderboard page (`stats/`) picks up `mind_match_leaderboard()` automatically.

**Security:** anyone can read stats. Games can only be added through `mind_match_report_game`, only by a signed-in player who sat at that table, and each game is recorded once. Places are worked out on the server from the final scores.
