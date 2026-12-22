# 🖍️ Fill the Blank

A party word game for 3–12 players. Online only: each person plays on their own device, joined with a room code, with 🎤 mic and 📷 camera. No computer players.

- **Each round:** everyone sees the same clue, like “SNOW ____” or “____ BALL”, and secretly writes **one word** to finish it. You can change it until everyone is done or time is up. Nobody's device gets anyone else's word until its slate turns over.
- **Points (the host picks):** 👯 **Classic**: match exactly one other player for 3 each, two or more for 1 each. 🎉 **Bigger is better**: 1 point for each other player who wrote the same word.
- **Clues:** 🧸 Easy (ages 6–10), 🎓 Regular (whole family) or 🌈 a mix. About 750, all in `cues.js`.
- **The slates turn over one at a time**, lone words first and the biggest match last (or all at once, if the host picks that).
- **Same word or not?** Capitals, accents, hyphens and simple plurals match by themselves. Words that look nearly the same (BALL / BAL) are pointed out, and the host says ✅ same, ✖ different or 🗳️ **ask the players**. The host can also tap any two words to join them, or a match to pull it apart. Points can change until the next round starts.
  - **Nobody decides about their own word.** If the host wrote one of the words, it has to go to a vote. Only players who wrote none of the words can vote (30 seconds).
  - A change needs more than half of the votes. A tie, or nobody who can vote, changes nothing. A vote is final.
- **The end:** first to 15, 25 (the default) or 35 points, or after 5, 8, 12 or 15 rounds. Ties share the win. **📄 See the report** shows every clue, word and vote; **🖨️ Save as PDF** opens the print window.
- **Host tools, so nobody gets stuck:** time to write (or no limit), 🔀 new clue, ⏭️ show the words now, ➕ add 30 seconds, and 👥 take a player out or let them back in.
- **Sign-in** (optional) with the family games account shared with Pinochle shows avatars and keeps **📊 stats**, the 🏆 Leaderboard and medals. **One-time setup:** run [`supabase/fill_the_blank.sql`](supabase/fill_the_blank.sql) in the family Supabase project (SQL Editor → New query → paste → Run), then run [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again for the medals.

Files: `engine.js` (rules, no screen code), `cues.js` (the clues), `game.js` (screens, online play, report), `net.js` (online rooms, shared: `pinochle/js/rooms.js`), `supabase/fill_the_blank.sql` (stats).

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

Rules test: `node fill-the-blank/test/engine.test.js`
