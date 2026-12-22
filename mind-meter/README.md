# 🎯 Mind Meter

A party guessing game for 2–10 players (3 or more is best). Online only: each person plays on their own device, joined with a room code, with 🎤 mic and 📷 camera. No computer players.

- **The clue giver:** players take turns (in the order they joined). The clue giver sees a card with two opposite ends of a meter (like Cold ↔ Hot or Bad pizza topping ↔ Great pizza topping; about 160 built in, in `cards.js`) and a secret 🎯 spot on the meter. They can 🔀 get another card or ✏️ make their own, then type a clue that fits right at the spot. If time runs out, whatever they typed is sent; if they typed nothing (or left), the round is skipped and nobody scores.
- **Guessing:** everyone else turns a needle on the half-circle meter to where they think the spot is.
- **Points:** 🎯 4 for a bullseye (within 4 of the spot, on a 0–100 meter), 3 within 10, 2 within 17, 1 within 25 (`BANDS` in `engine.js`).
- **Two ways to play (the host picks in the lobby):**
  - **👤 Everyone alone:** each player turns their own needle and 🔒 locks it in (they can change it until time's up; a moved needle is sent for them when time runs out). Each guesser gets their own points, and the clue giver gets the average of the guessers' points (rounded), so a good clue pays off. Highest score wins; ties share the win.
  - **🤝 One team:** everyone shares one needle that anyone but the clue giver can turn (it moves live on every screen). When everyone taps 👍 I agree, it locks in; moving it again means everyone has to agree again. The team scores together and gets a rating at the end (🧠 Mind readers!, 🎯 Great team!…).
- **Reveal:** the spot's scoring bands pop up with everyone's needles in their colors, the points, and the scores. The host taps ▶️ to go on.
- **Host choices:** time for the clue (1–3 min), time to guess (30 sec–2 min), each with a ∞ no-limit choice, and how many times around the table (1, 2 or 3).
- **Host tools, so nobody gets stuck:** ⏭️ go on without waiting (skip a clue giver's turn, or show the answer now), ➕ add 30 seconds, and 👥 take a player out (the game stops waiting for them and skips their clue turns) or let them back in. A player who was taken out can also rejoin with the code.
- **The end:** **📄 See the report** shows every round's card, clue, spot, everyone's needle and points. **🖨️ Save as PDF** opens the print window.
- **Sign-in** (optional) with the family games account shared with Pinochle shows each player's cartoon avatar and keeps **📊 stats**: wins (only "everyone alone" games count as wins), games, 🎯 bullseyes, points per guess, 💡 points from your clues and the best team score. Each signed-in player's device sends the finished game (the first one counts), and the game also shows on the site's 🏆 Leaderboard page with medals. **One-time setup:** run [`supabase/mind_meter.sql`](supabase/mind_meter.sql) in the family Supabase project (SQL Editor → New query → paste → Run), then run [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again for the medals.

Files: `supabase/mind_meter.sql` (stats tables and functions), `cards.js` (the built-in cards), `engine.js` (rules, no screen code), `game.js` (screens, the meter, online play, report), `net.js` (online rooms, shared: `pinochle/js/rooms.js`). The host's browser runs the game; if the host reloads, the room re-opens with the same code and players can rejoin. Players who aren't the clue giver never receive the spot until it's revealed.

Rules test: `node mind-meter/test/engine.test.js`
