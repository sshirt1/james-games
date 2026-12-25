# 📞 Doodle Telephone

The telephone game with drawings, for 3–16 players, played online. Each person uses their own device.

## How it goes

1. **🌱 Start word.** Everyone starts a chain with a secret start word. The host chooses how: **🎲 Pick 1 of 3** (with up to 3 × 🔄 other words), **✍️ Write your own**, or **🎲✍️ Pick or write** (each player chooses). If time runs out, what you typed is used, or one of your 3 words.
2. **✏️ Draw, 🤔 guess, pass it on.** Everyone works at the same time, each on a different chain. A drawer sees the newest word or guess in the chain they're holding; a guesser sees the newest drawing. Then all the chains are passed on, in a mixed-up order: in every chain you have a different spot, and you don't keep following the same person (with an odd number of players one person can come before you twice; with 3 it can't be avoided).
   - **Even number of players:** you draw your own start word first, then pass it on.
   - **Odd number of players:** you only pick the word; the next person draws it.
   - Either way, every chain visits every player once and **ends on a guess** (n pages after the word with an even n, n − 1 with an odd n).
   - Tap **✅ Done** to hand in a page, and **✏️ Change it** / **✏️ Keep drawing** to take it back while the round is still going. When time runs out, whatever is drawn or typed so far is handed in. An empty page is skipped, and the next person works from the newest page that isn't.
3. **📖 The show.** The chains are shown one at a time, a page at a time; the chain's owner taps **▶** (the host can too). Each guess shows whether it matched the word its drawing was meant to be, and when everyone votes, that vote comes first. After the last page, everyone taps their **❤️ favorite drawing** in that chain (not their own), and the chain's points are shown, with a 🏠 note when the last guess matched the start word (no points for that, only medals). A **📤 Save this chain** button makes one tall picture of the whole chain to share or save.
4. **🏆 Results.** Scores (if points are on) and **📚 All the chains**, each one to look at again and save as a picture.

**👥 Players button:** scores and who's still drawing stay folded into one button ("👥 8 · ✅ 3 of 8 · Round 1 of 8 ▾"), so the drawing gets the room. Tap it to see everyone, tap again to fold it back; the device remembers.

**Word count:** start word choices say how many words they are, and a guesser is told how many words the drawing was made from. During the show each ✅/❌ check says what it's worth and who decides, and the ❤️ vote lists who has voted.

## Drawing tools

Brushes: ✏️ Pen, 🖍️ Marker (wide, lets black lines show through), 🪨 Chalk, 💨 Spray, 🌈 Rainbow and 🔺 Shapes (line, circle, box, triangle, star, heart) and a 🪣 paint bucket, plus 10 colors (➕ 10 more), 3 sizes, 🧽 eraser, ↩️ undo and 🗑️ clear. A bar above the game shows the round and how many are left.

## Host choices (lobby)

- **⚖️ Who checks guesses:** 🤖 **Computer**, which every new room starts with (capitals, punctuation, spaces, "a/an/the", plurals and one wrong, missing, extra or swapped letter in a word of 4+ letters don't matter; the host or the chain's owner can tap 👍/👎 to change it), 📖 **Chain owner** (taps ✅ or ❌ for each guess in their chain; ▶ waits for it, the host can go on), or 🗳️ **Everyone votes** (most votes wins; a tie or no votes goes by the computer's check).
- **⭐ What scores points** (each on or off):
  - ✅ **Guess matches:** +1 to the guesser and +1 to the artist.
  - ❤️ **Favorite drawing:** +1 to the artist for each vote. (The favorite vote always happens. When it scores, the show waits until everyone here has picked one, and the host can ⏭️ go on without waiting. When it doesn't, voting is just for fun.)
  - 🌈 **Perfect chain:** no page skipped, and the last guess matches the start word, even if the chain went off track on the way: everyone wins +2.
  - None on: "just for laughs", no winner (stats count the game as played, not won).
- **📚 Words:** about 770 kid-friendly words and phrases in `words.js` (🙂 Easy 263, 😎 Medium 295, 🤯 Hard 209, or 🎲 Mix), each sorted into animals, food, things, places, people and jobs, actions, and silly phrases. The 3 choices come from 3 different kinds, and no word comes up twice in a game until the list runs out.
- **⏱️ Time limits:** ✏️ drawing 1, 2 (default), 3 or 5 minutes or none; 🤔 guessing 30 s, 1 min (default), 2 or 3 minutes or none. Picking a start word uses the guessing time.

## Host tools (so nobody gets stuck)

- **⏭️ Go on now** (ends the round, handing in what everyone has so far; in the show, the next page), **➕ 30 s**, and **👥 Players**: who's done, and **✖ Take out** / **↩️ Let back in**. Someone taken out isn't waited for and their pages are skipped (their own chain still goes around); their points are kept.
- Someone whose connection drops (💤) gets 15 seconds to come back before the round stops waiting for them. A player who reloads gets their drawing back. If the host reloads, the room re-opens with the same code and everyone reconnects (they all get those 15 seconds).
- **The show never waits for one person:** the chain's owner and the host can always tap ▶. If the owner is away, or nobody has gone on for 20 seconds, everyone gets the ▶ button; a favorite vote can be skipped by the host at any time, and by anyone after 30 seconds.
- **⭐ Backup host:** during a game the host's device keeps a copy of it on one other player's device (👥 Players shows who). If the host taps Leave, that player takes over at once; if the host's device just goes away, they take over after about 20 seconds or more. The room code stays the same and everyone rejoins by themselves. The old host can join again as a player. The copy includes the secrets, but the backup's screen never shows them. The waiting room and end screen hand over through 🔁 Play again, as before.
- People who join after the start **watch** that game (the passing order is set) and play in the next one.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules: the passing order (`passOrder`), who works on which chain, handing in pages, skipped pages, the show, checks, favorites, points, taking players out (no screen code; also runs in Node) |
| `words.js` | The word library |
| `pad.js` | The drawing canvas (a copy of Draw & Guess's, plus a locked mode for a handed-in drawing and `drawStrokes()` for the 📤 picture) |
| `game.js` | Screens, controls, timers, host tools, online play, the 📤 chain picture, camera/mic and stats |
| `pdf.js` | The 📄 PDFs on the end screen: 📚 the whole game or 🎨 my drawings (US Letter pages painted as pictures, with a small PDF writer; no library) |
| `albums.js` | 📚 Past games: every finished game kept 30 days on the device (IndexedDB) and, for signed-in players, once per game in Supabase. Also the 🔗 share links (`?shared=<secret>`): a signed-in player of the game makes one, and anyone who has it can look at that game without an account |
| `supabase/doodle_albums.sql` | The table and functions for the Supabase copy (30 days, at most 100 MB in all). Run once, after `doodle_telephone.sql` |
| `test/albums.test.mjs` | Checks that a saved game comes back the same, and the shapes: `node doodle-telephone/test/albums.test.mjs` |
| `net.js` | Online rooms (shared: `pinochle/js/rooms.js`) |
| `supabase/doodle_telephone.sql` | Stats tables, security rules and stats functions |
| `test/engine.test.js` | Rules checks: `node doodle-telephone/test/engine.test.js` |
| `test/pdf.test.mjs` | PDF checks (what goes in, page layout, the file itself): `node doodle-telephone/test/pdf.test.mjs` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js`, `../pinochle/js/media.js` and `../pinochle/js/usage.js`.

**How drawings travel:** while you draw, your device sends each stroke to the host (a start, then more points every 50 ms, undo and clear), so the host always has your drawing for when time runs out or you reload. **✅ Done** sends the whole drawing once more. Finished drawings are fetched from the host by id (`<chain>.<page>`) only when someone may see them, and each device keeps the ones it has.

**Privacy inside the game:** the host's device runs the game. Other devices never get the word list, anyone else's choices, or any page of a chain until it's shown, except the one page each player needs for their own turn.

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `doodle_telephone_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/doodle_telephone.sql`](supabase/doodle_telephone.sql) and click **Run**. It's safe to run again.
3. Run [`../stats/supabase/medals.sql`](../stats/supabase/medals.sql) again, so the new medals (🖼️ Fan Art, 🌟 Gallery Star, ✏️ Clear Doodler, 🏠 Back Home, 🕊️ Homing Pigeon, 🌈 Perfect Chain, plus the usual win and games-played ones) are awarded.

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up. The Leaderboard page (`stats/`) picks up `doodle_telephone_leaderboard()` automatically, with a ❤️ "Fan favorite" trophy.

**Security:** anyone can read stats. Games can only be added through `doodle_telephone_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores; wins only count in games with points. Players the host took out, and people who only watched, aren't included.
