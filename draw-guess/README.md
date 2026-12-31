# 🎨 Draw & Guess

A drawing and guessing party game for 2–16 players, played online. Each person uses their own device.

- **✏️ Drawing:** the drawer sees the secret word and draws it with a finger (or mouse): 10 colors, 3 brush sizes, a 🧽 eraser, ↩️ undo and 🗑️ clear (undo brings a cleared picture back). No letters in the drawing!
- **⌨️ Guessing:** everyone else types guesses. A guess has to be **spelled right**; capitals, spaces and dashes don't matter (`Ice cream`, `icecream` and `ice-cream` all count). A guess one letter off (a missing, extra, changed or swapped letter, for words of 4 or more letters) says **🔥 So close!** only to that player, so it doesn't help anyone else. Wrong guesses show in a list everyone sees.
- **🗣️ Said out loud:** with 🎤 on, someone may just shout the answer. The drawer taps **✅ Someone said it!** (or **My team said it!**) and picks who.
- **💡 Hints** (host's choice in the lobby): **📏 how many letters** (blanks, right away / after 15 s / after 30 s / never) and **🔤 show letters** (off / after 20 s / 40 s / 1 min). Once letters start, one more appears every 15 seconds, in a random order, never more than half the word.
- **📚 Words:** about 360 kid-friendly things to draw in `words.js`: 🙂 Easy (cat, pizza, rainbow), 😎 Medium (lighthouse, roller coaster, mermaid), 🤯 Hard (hide and seek, brain freeze, traffic jam), or 🎲 Mix. A word isn't used twice in a game until the list runs out.

## Three ways to play

- **⚡ First to Guess:** one person draws and everyone else guesses. The drawer picks 1 of 3 words. The **first person to guess it gets +1**, the drawer gets **+1**, and the round ends. Everyone takes a turn drawing (1, 2 or 3 times each, host's choice). Most points wins.
- **⭐ Speed Points** (like Skribbl): the same, but **everyone who guesses it scores**, and the round goes on until everyone has it or time runs out (no points then). A guess is worth **10 points right at the start**, going down to 2 as the drawing time runs out (over 2 minutes when there's no time limit), and **1 less for every letter the hint shows**, but never less than 1. Guessers see what a guess is worth right now. The **drawer gets the average of everyone's points** (people who didn't get it count as 0), so the more people get it, and the faster, the more the drawer gets. For example, with 3 guessers scoring 10, 4 and 0, the drawer gets 5.
- **🏁 Team Race:** players split into 2, 3 or 4 teams (host's choice). **Each player taps Join on the team they want**; the host can also 🔀 mix them up or tap 🔁 to move someone (every team needs 2 or more). Each round, **one person on every team draws the same word** at the same time, and **each team only sees its own drawer's picture**. Everyone sees every team's wrong guesses, so you can learn from the other teams. The **first team to guess it gets +1 ⭐** and the round ends. Drawers take turns inside each team; the number of rounds is the biggest team's size times the "times around" setting. Most stars wins (ties share the win). At the answer, everyone sees every team's drawing side by side.
- **🗳️ Players vote:** instead of picking the mode, the host can set **Who picks the game → 🗳️ Players vote**. Everyone in the room taps the mode they want (tap again to take a vote back), and the votes show live. When the host taps **Count the votes**, the most votes wins (a tie is picked at random; no votes means the host's last mode). If Team Race wins, everyone picks a team and the host taps Start (or 🗳️ Vote again).
- **Joining late:** people can join after the game starts. In First to Guess and Speed Points they guess; in Team Race they join the smallest team and take their turn drawing.

## 📬 Take turns with a friend (no need to be online together)

The start screen's **📬 Take turns** box: pick a friend (or 🔗 send a link to anyone, who can play as a guest), the words (Easy, Medium, Hard or Mix) and the ⏰ time for each turn, then **draw the first one**: pick 1 of 3 words, draw it and tap **✅ Send**. When your friend opens it and taps Start, they get **1 minute** to guess (the clock keeps going if they leave). The drawing appears line by line, blanks show how many letters, and a letter shows at 30 and 45 seconds (never more than half). Then they draw one back for you, so there's always a turn waiting for one of you.

It's a **team game**: two people trading drawings can't fairly beat each other (drawing badly would win), so you score together. A right guess earns **10 ⭐ points**, going down to 2 by the end of the minute, and **🔥** counts drawings guessed in a row (the best streak is kept). Either player can 🏁 stop the game. It has no win–loss record and pays no Bricks.

It runs on the shared take-your-time games (`pinochle/js/async.js`, `jg_async_games`, game `draw-guess`): the 🔔 Your move list, notifications, ⏰ time limits and challenge links work as in the other challenges. Only the last two drawings are kept in a game (the one waiting and the last one guessed), squeezed small; the word waiting to be guessed is scrambled in the saved game. A drawing in progress and a finished guess that couldn't be sent yet are kept on the device until they are.

## Host tools (so nobody gets stuck)

- **Time limits** (lobby): 🤔 picking a word 15 s / 30 s / none (not in Team Race; when it runs out the game picks one), 🎨 drawing 1 min / 90 s / 2 min / 3 min / none (90 s to start), and ⏭️ next round after 8/15/30 seconds or when the host taps. The timer shows on everyone's screen.
- **⏭️ Go on now:** "Pick for them", "Show the answer now" / "End drawing", and "Next round".
- **➕ 30 s**, **⏸️ Wait** (stops the next-round countdown) and **🔄 New word** (before anyone has got it; while picking, it deals 3 other words).
- **👥 Players:** who is drawing or guessing, and the room code. **✖ Take out** removes someone so the game stops waiting for them (their device is told). In First to Guess and Speed Points, if they were drawing, the answer is shown and their turns still to come are skipped. In Team Race their team sits out the rest of that round. Their points are kept, and they can join again with the code or the host can tap **↩️ Let back in**.
- Players whose connection drops (💤) are never waited for, and a drawer who is away while picking is skipped. If the host reloads, the room re-opens with the same code, the drawing so far comes back, and everyone reconnects.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules: rounds, picking words, checking guesses, hints, scoring, teams, joining late and taking players out (no screen code; also runs in Node) |
| `words.js` | The word lists |
| `pad.js` | The drawing canvas: strokes in a fixed 800×600 space, the brush tools, and the small "ops" that send a drawing as it's made |
| `game.js` | Screens, controls, timers, host tools, online play (including passing drawings on), camera/mic and stats |
| `net.js` | Online rooms (shared: `pinochle/js/rooms.js`) |
| `turns.js` | 📬 Take turns: the rules (scoring, streaks, hints, packing drawings small; also runs in Node) |
| `duel.js` | 📬 Take turns: its box on the start screen and its screens (new challenge, pick a word, draw, guess) |
| `supabase/draw_guess.sql` | Stats tables, security rules and stats functions |
| `test/engine.test.js` | Rules checks: `node draw-guess/test/engine.test.js` |
| `test/turns.test.mjs` | Take-turns checks: `node draw-guess/test/turns.test.mjs` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js` and `../pinochle/js/media.js`, so one sign-in works across the games.

**How drawings travel:** the drawer's device sends each stroke as it's drawn (a start, then more points every 50 ms, undo and clear) to the host. The host keeps the whole picture and passes each change on only to the people allowed to see it. Changes are numbered, so a device that missed one (or joined late, or reloaded) asks the host for the whole picture.

**Privacy inside the game:** the host's device runs the game. Other devices never get the word list, the word (except the drawers, until the answer), the 3 choices (except the drawer), anyone else's "so close" guesses, or, in Team Race, another team's drawing before the answer.

**Player limit:** 16. Camera and mic are sent from each person to every other person, so with many cameras on at once, older iPads may slow down.

To test camera and mic without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `draw_guess_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/draw_guess.sql`](supabase/draw_guess.sql) and click **Run**. It's safe to run again (and needs running again after an update that adds a mode, like ⭐ Speed Points; until then those games are saved as First to Guess).

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up. The Family Stats page (`stats/`) picks up `draw_guess_leaderboard()` automatically, with "Best artist" and "Best guesser" trophies.

**Security:** anyone can read stats. Games can only be added through `draw_guess_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores (in Team Race, everyone on a team has the team's score). Players the host took out aren't included.
