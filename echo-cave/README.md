# 🦇 Echo Cave

An original team word game for 3 to 10 players, each on their own device, joined with a room code.

One player is the explorer. Everyone else sees a secret word and shouts a one-word clue. Matching clues echo and cancel out, and the explorer gets one guess from the clues that are left.

- **Tunnels:** the explorer picks Easy (2 💎), Tricky (3 💎) or Deep (4 💎) without seeing the word.
- **Echoes:** the game matches the same word and its endings (`stem()` in `engine.js`). In the check, only the host marks matches (2 or more at once) or brings an echo back. When the host is the explorer, the next connected player does it (`checker()`).
- **Judging:** only the host can change whether a guess counts (`judgeGuess()`).
- **Torches:** shared by the crew for the whole game. Each brings one echoed clue back.
- **Gems:** right = the tunnel's gems, +1 if nothing echoed. Wrong = drop 1. A round never ends by itself during the guess: not when the clock runs out, and not when the explorer's connection drops (the host can skip it, after a check). The goal is 2 a round.
- **3 players:** the two in the crew shout two clues each.
- **Joining late:** new players can join mid-game with the code (`addPlayer()`): they sit at the end, and rounds and goal grow.

Files: `engine.js` (rules), `words.js` (secret words), `game.js` (screens and online play), `net.js` (rooms), `supabase/echo_cave.sql` (stats; run once, then `stats/supabase/medals.sql` again).

Test the rules: `node echo-cave/test/engine.test.js`
