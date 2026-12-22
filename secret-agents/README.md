# 🕵️ Secret Agents

A word-clue team game for 2–12 players. Online only: each person plays on their own device, joined with a room code, with 🎤 mic and 📷 camera. No computer players.

- **The board:** 25 words. Agents hide behind some of them. The **clue giver** sees the 🗺️ secret map; nobody else's device ever receives it until the game is over (`hide()` in `engine.js`).
- **A turn:** the clue giver gives **one word and a number** (OCEAN 2). They can tap their agents to ⭐ star them first, which also sets the number. Stars change nothing in the game: they stay secret until it's over, then the turn list and the report show what each clue was meant for. Teammates tap cards to suggest them (everyone sees who is thinking of what), and any guesser can **🔒 lock in** a card, up to one more than the number. After each of their agents the game asks **“Guess again?”**: one tap from any guesser decides for the team.
- **📜 Clues** (next to the clock, for everyone): every clue so far with its number and how it turned out: their own agents, the other team's agents, misses, and how many weren't found in that turn. The clue giver also has a color key above the board with how many of each kind are left.
- **What's behind a card:** your agent (keep going), 🚶 a bystander (turn over), the other team's agent (turn over, and it counts for them) or the 🎭 **double agent** (you lose right away).
- **Two ways to play (the host picks):** 🔴🔵 **Red against Blue**, 4 or more players: the starting team has 9 agents to find, the other 8. 🤝 **Together**, 2 or more: one team finds 9 agents in 4, 5, 6 (the default) or 8 clues.
- **Words:** 🧸 Easy (ages 6–10), 🎓 Regular (whole family) or 🌈 a mix, about 590 in all (`words.js`). Boards never have two words that are too alike, and the host's device skips words from its last few boards.
- **Clue rules:** the game stops clues with more than one word, and clues too close to a word still showing (SNOWMAN or SNOWY when SNOW is there). In Red against Blue, before the first card is locked in, the **other clue giver** can tap ✋ to object. The clue giver changes the clue, or keeps it and everyone except clue givers votes for up to 30 seconds. It takes more than half to throw a clue out, and a ruling is final for that clue.
- **Teams:** in the waiting room players switch teams (↔️) and take the clue job (🕵️); the host can do it for anyone or 🔀 mix everyone up. 🔁 Play again passes the clue job to the next teammate.
- **Host tools, so nobody gets stuck:** time for clues and guesses (1, 2, 3 or 5 min, or none), ⏭️ end the turn, ➕ 30 seconds, and 👥: make a teammate a clue giver too (they see the map, so they stop guessing), move a guesser to the other team, take a player out or let them back in. If a team's only clue giver is taken out, a teammate takes over by itself when the team can spare one.
- **The end:** the whole map, every clue and card, **📄 See the report** and **🖨️ Save as PDF**.
- **Sign-in** (optional) with the family games account shared with Pinochle shows avatars and keeps **📊 stats**, the 🏆 Leaderboard (wins count Red against Blue only) and medals. **One-time setup:** run [`supabase/secret_agents.sql`](supabase/secret_agents.sql) in the family Supabase project, then [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again for the medals.

Files: `engine.js` (rules, no screen code), `words.js` (the words), `game.js` (screens, online play, report), `net.js` (online rooms, shared: `pinochle/js/rooms.js`), `supabase/secret_agents.sql` (stats).

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

Rules test: `node secret-agents/test/engine.test.js`
