# 💡 Brain Wager

Trivia where you bet on how sure you are. An original game for James Games (modeled loosely on confidence-point
trivia games, with its own name, look and questions).

## How it plays
- Questions show one at a time, each with a timer the host picks (15 s to 2 min).
- Everyone types a short answer and picks a **confidence number** from 1 up to the number of questions in the round
  (10, 15 or 20). Each number can be used once a round, and you can't see the next question before you pick.
- Right scores that number; wrong scores 0. Out of time: whatever you typed counts, with your smallest number left.
- After each question everyone sees the right answer and everyone's answers.
- **⚖️ I was right:** a player asks the host to count an answer the game marked wrong. The host can judge only after
  finishing that round themselves (in a live game they already have). Yes also counts the same answer from anyone else.

## Ways to play
- **🌐 Live** (`?join=ABCDE`, a 5-letter room code): everyone online at once over PeerJS, like Gem Hunt. 2–12 players, 👀 watchers (`?watch=ABCDE`),
  1–5 rounds back to back with standings between rounds, 🎤/📷, host tools (stop the timer, ➕ time, ✋ wait, 👥 take
  someone out), ⏸️ finish later, How to play and tappable settings in the waiting room, ⏱ time estimate, invites.
- **📬 Group challenge:** a 📅 quiz or a 🏆 tournament for many people at once, listed under 📬 Challenge a friend on the home
  page (`group: 1` in `fits.js`). Two ways in: **one link** (`?t=ABC123`) that anyone can open and join, with their account
  or as a 👤 guest with just a name; or **📨 Invite** a whole 🏘️ group or picked friends (`brain_wager_invite()` in
  `supabase/brain_wager_group.sql`): each gets a 🔔 (kind `invite`) and the invite stays in 💡 Quiz time on their home
  page and on the start screen until they join, say ✖ no thanks, or it closes. Anyone in it can invite.
- **📅 Take your time** (`?t=ABC123`, a 6-letter code; `?join=ABC123` works too, for invites): one round that stays
  open 1 day to 2 weeks. Everyone plays when they can.
- **🏆 Tournament:** 3–10 rounds; a new round opens every day to every week and stays open up to the next one.
  Standings page with each round's points and rounds won (⭐). Champion: most points (or most with each player's lowest
  round left out, the host's choice); a tie goes to most rounds won; still tied, they share it. A missed round is 0.
  New rounds send a 🔔 notification (for players who turned them on) and show in **💡 Quiz time** on the home page.
- **🙂 Practice:** alone on this device, saved for ▶️ Keep playing on the home page.

Making a quiz or tournament needs a James Games account; joining one by its link works as a guest too. Live games work for guests.

## Files
- `engine.js`: answer checking (`norm`, `isRight`), question picking, live game rules, standings. No DOM.
- `questions.js`: the library, `[id, category, difficulty 1–3, question, answers]`. 2,000 everyday-knowledge questions
  (`a0001`…) and 1,000 easier Kids questions (`k0001`…), all original. **Add new questions at the end with new ids; never
  reuse or renumber an id**, because games remember which ids each account was asked. The first answer is the one
  shown; the rest are also accepted.
- `game.js`: screens, live play, practice, quizzes and tournaments, stats. The name is in `GAME` at the top.
- `net.js`: PeerJS rooms (a copy of Gem Hunt's, prefix `brainwager-`).
- `supabase/brain_wager.sql`: quizzes, tournaments, answers (graded in the database by `brain_wager_match`, the same
  rules as `isRight`), the "asked lately" list, results, stats, leaderboard, medals.
- `supabase/brain_wager_group.sql`: 👥 group challenges: lasting invites (`brain_wager_invites`), who invited you, and
  keeping guests who are in a running quiz (`jg_guest_tidy`). Run after `brain_wager.sql`.
- `supabase/brain_wager_cron.sql`: every 5 minutes closes finished rounds and asks `jg-push` (action `trivia_due`)
  to send "Round 2 is ready!" and "closes soon" notifications.

## Answer checking
Case, punctuation, accents and a leading "the/a/an" don't matter; number words become digits ("twenty-four" = 24);
spaces don't matter ("Washington D.C."); an extra or missing "s"/"es" is fine; small typos are forgiven by length
(none up to 4 letters, then 1, 2 and 3). Numbers must match exactly.

## Picking questions
About 40% easy, 40% medium, 20% harder, spread over the categories. A new game first uses questions none of its
players were asked in the last year (signed-in accounts, plus what this device asked), then the longest-ago ones.

## Tests
- `node brain-wager/test/engine.test.mjs`: answer checking on every question, picking, a live game, standings.
- `node brain-wager/test/questions.test.mjs`: no repeats: no question twice (in a set or across Everyone and Kids), and no two
  questions asking the same fact in other words (pairs checked by hand as different are listed in it). Run it after
  adding questions.
- `brain-wager/test/group.test.mjs`: group challenge invites in PGlite (friends, a group, no thanks, joining, guests).
- `brain-wager/test/database.test.mjs`: runs the SQL in PGlite (see the file's top for how), checks the database grades
  exactly like `engine.js` for every answer in the library (23,555 cases), and plays a tournament through.
