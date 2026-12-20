# 🤥 Two Truths & a Lie

A party game for 2–16 players, played online. Each person uses their own device.

- **✏️ Writing:** at the start, everyone secretly writes 3 sentences about themselves, 2 true and 1 a lie, and taps 🤥 next to the lie. Idea buttons ("I have been to…", "I once ate…") fill in a starter. You can tap ✏️ Change until writing time is over. When everyone is done, the rounds start by themselves.
- **🤔 Guessing:** each round shows 3 sentences, and everyone who didn't write them taps the one they think is the lie. You can change your mind until the answer is shown. 🔊 reads a sentence out loud for younger readers.
- **🎉 The answer:** the lie turns red, and everyone sees who picked what.
- **⭐ Points:** +1 for finding the lie. The writer of the lie gets +1 for each person they fooled. Points add up over the whole game, and when every sentence has been played the most points wins (ties share the win).
- **🎯 Classic:** each round is one player's 3 sentences, in a random order. That player sits out (and keeps a straight face).
- **🔀 Mixed Up:** each round mixes **one player's lie with two other players' truths**, and shows who wrote each one, so you're comparing people: who is most likely to be fibbing? Every sentence is still used exactly once (each player's lie goes in one round and their two truths in two others). The 3 writers of a round sit it out. If someone picks your *truth* as the lie, you fooled them too, so you also get +1. Mixed Up needs at least 3 people who wrote and 4 players, so someone is left to guess every round. With fewer, the game says so and plays Classic.
- **Joining late:** people can join after the game starts. During writing they can write too; after that they just guess.

## 🔁 Rounds (going around more than once)

In the lobby the host picks **🔁 Rounds: 1, 2, 3 or 4**. With 3 rounds, everyone writes **3 sets** at the start (6 truths and 3 lies), each set being 2 truths and a lie. Tabs at the top switch between sets, and **✏️ Change** fixes one later. The writing time limit is per set, so 3 sets at 3 min gives 9 minutes. Then the game plays every set without stopping: round 1 goes through everyone's first set, round 2 everyone's second, and so on. The top bar shows "Round 2 of 3". In Classic each set is shown together as one turn; in Mixed Up each round's sets are mixed as usual. Someone who only finished some of their sets plays just those.

## Host tools (so nobody gets stuck)

- **Time limits** (lobby): ✏️ writing 3/5/10 minutes or none (3 minutes to start), 🤔 guessing 1 minute/90 seconds/2 minutes or none (1 minute to start), and ⏭️ next round after 8/15/30 seconds or when the host taps. The timer shows on everyone's screen. When it runs out the game goes on: writing starts the rounds with the sentences that are in, guessing shows the answer, and the answer moves to the next round.
- **⏭️ Go on now:** "Start now without them" while writing, "Show the answer now" while guessing, and "Next round".
- **➕ More time** (+1 min writing, +30 s guessing) and **⏸️ Wait** (stops the next-round countdown).
- **👥 Players:** shows who is still writing or guessing and the room code. **✖ Take out** removes someone, so the game stops waiting for them (their device is told). Their points are kept, and they can join again with the code or the host can tap **↩️ Let back in**. In Classic, a removed player's rounds that haven't been played are skipped. In Mixed Up their sentences are mixed into other rounds, so those rounds stay. The host can also ✖ people in the lobby.
- Players whose connection drops (💤) are never waited for. If the host reloads, the room re-opens with the same code and everyone reconnects.

## Files

| File | What it does |
|---|---|
| `engine.js` | The rules: writing, building Classic and Mixed Up rounds, guessing, scoring, taking players out (no screen code; also runs in Node) |
| `game.js` | Screens, controls, timers, host tools, online play and stats |
| `net.js` | PeerJS host and client (a copy of Mind Match's with its own room prefix, plus `kick()`) |
| `supabase/two_truths.sql` | Stats tables, security rules and stats functions |
| `test/engine.test.js` | Rules checks: `node two-truths/test/engine.test.js` |

It also loads `../pinochle/vendor/peerjs.min.js`, `../pinochle/vendor/supabase.js`, `../pinochle/js/account.js`, `../pinochle/js/avatar.js` and `../pinochle/js/media.js`, so one sign-in works across the games.

**Privacy inside the game:** the host's device runs the game. Each other device only gets its own sentences, the current round's 3 sentences (without saying which is the lie until the answer), and its own guess.

**Player limit:** 16. Camera and mic are sent from each person to every other person, so with many cameras on at once, older iPads may slow down. Mic only, or a few cameras, works best for big groups.

To test online play without the public PeerJS server, run a local one and add `?peerHost=127.0.0.1&peerPort=9000&peerPath=/` to the page address.

## Stats setup (one time)

Stats live in the same Supabase project as Pinochle's accounts. All tables and functions are prefixed `two_truths_`, and they use the existing `pinochle_players` table for names.

1. In Supabase, open **SQL Editor → New query**.
2. Paste all of [`supabase/two_truths.sql`](supabase/two_truths.sql) and click **Run**. It's safe to run again.

Until then the game works normally. The Stats screen says stats aren't switched on yet, and finished games are kept on the device and sent once stats are set up. The Family Stats page (`stats/`) picks up `two_truths_leaderboard()` automatically, with "Best fibber" and "Best lie detector" trophies.

**Security:** anyone can read stats. Games can only be added through `two_truths_report_game`, only by a signed-in player who was in that game, and each game is recorded once. Places are worked out on the server from the final scores. Players the host took out aren't included.
