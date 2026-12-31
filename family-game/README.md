# 👨‍👩‍👧‍👦 The Family Game

A party game of funny, open-ended questions for 3–10 players (with 2, every vote would be a tie). Online only: each person plays on their own device, joined with a room code, with 🎤 mic and 📷 camera.

- **Before the game (the lobby):** anyone can send in their own questions. They're mixed in for this game only and are gone when the game ends. You can take out your own, and the host can take out any.
- **Picking:** players take turns (in the order they joined) picking the question for everyone: one of the family's sent-in questions, one of 5 of the game's own (🔀 shows 5 others; about 160 built in, in `questions.js`: imagine-ifs, made-up rules and inventions, looking back and ahead, best/worst parts, and silly ones, all worded for any group), or ✏️ one they write right then. If time runs out, the game picks one.
- **Writing:** everyone writes an answer before the timer runs out. You can change it until time's up, and anything you typed but didn't send is sent for you. When everyone has answered, the game moves on early.
- **Voting:** everyone sees all the answers, with no names, and taps the best one. You can't vote for your own, and you can change your vote until time's up.
- **Scoring:** +1 for each vote your answer gets, −1 if you didn't send an answer, and −1 if you sent an answer but didn't vote. Someone who isn't connected loses no points.
- **Results:** after each question, everyone sees who wrote what, who voted for each answer, any penalties and the scores. The host taps ▶️ to go on.
- **Host choices:** time to pick (30 sec–1½ min), time to write (1–3 min), time to vote (30 sec–1½ min), each with a ∞ no-limit choice, and how many times around the table (1, 2 or 3; everyone picks once each time around).
- **Host tools, so nobody gets stuck:** ⏭️ go on without waiting, ➕ add 30 seconds, and 👥 take a player out (the game stops waiting for them and they lose no points while out) or let them back in. A player who was taken out can also rejoin with the code.
- **The end:** the highest score wins, and ties share the win. **📄 See the report** shows the final scores and, for every question, who picked it, everyone's answer, who voted for it, who they voted for and their points. **🖨️ Save as PDF** opens the print window; on iPad, choose Save to Files or share from there to keep the PDF. Everyone in the game can open it.
- **Sign-in** (optional) with the family games account shared with Pinochle shows each player's cartoon avatar and keeps **📊 stats**: games won, votes your answers got, 👑 best answers of the round, votes per answer, best score and points lost. Each signed-in player's device sends the finished game (the first one counts), and the game also shows on the site's 🏆 Leaderboard page. Players the host took out aren't counted. **One-time setup:** run [`supabase/family_game.sql`](supabase/family_game.sql) in the family Supabase project (SQL Editor → New query → paste → Run).

Files: `supabase/family_game.sql` (stats tables and functions), `questions.js` (the built-in questions), `engine.js` (rules, no screen code), `game.js` (screens, online play, report), `net.js` (online rooms, shared: `pinochle/js/rooms.js`). The host's browser runs the game; if the host reloads, the room re-opens with the same code and players can rejoin.

Rules test: `node family-game/test/engine.test.js`
