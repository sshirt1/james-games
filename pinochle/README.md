# Clabyosh Pinochle

Four-handed partnership pinochle, played the family way (Lawndale "clabyosh" rules):
the auction goes around **once**, the dealer bids last, and if everyone passes the dealer
is stuck at 170.

You can play it in the browser on a phone or a computer:

- **Practice hand (tutorial)**: a guided hand for new players. A coach box explains the
  bid, trump, meld, each play (with a suggested card and the reason) and the scoring.
- **Solo**: you and three computer players.
- **Last trick**: tap “↺ Last trick” in the corner of the table to see the cards of the trick that was just taken, laid out as they were played, with the winning card outlined.
- **Online**: one person hosts a room and shares a link. Up to 4 people join from their
  own phones or computers. Empty seats can be filled with computer players. For example,
  two people sitting South and North can partner up against two bots.
- **Spectators**: anyone with the code or link can tap **Watch**, even when all four seats are
  taken. Spectators see the table, meld and score (never anyone's cards), can chat, and can
  turn on their camera and mic to talk with the players. A spectator can take a computer
  player's seat at any time, or an open seat in the lobby.
- **Camera and mic (optional)**: turn on your camera and your video shows in place of
  your avatar at the table. Turn on your mic to talk to the table.
- **Helper panel** (💡), with two switches you can turn on or off:
  - *Show bid suggestions*: a recommended bid using the family conventions (partner,
    selfish, option and saving bids), with the reasoning spelled out. It also reads
    your partner's signal.
  - *Show & highlight my meld*: lists your meld and highlights those cards in your hand.
    It also shows your "contributable points" (meld + 20 per ace) and what each suit
    would be worth as trump.

## Running it

It's a static site with no build step and no server code.

```bash
python3 -m http.server 8080   # from this folder, then open http://localhost:8080
```

Engine tests (Node 18+), from this folder:

```bash
npm test
```

## Where it lives

**Play it:** https://sshirt1.github.io/james-games/pinochle/

The game is the `pinochle/` folder of the James Games site, served by GitHub Pages from `main`.
It uses relative paths only, so it works from any folder. (It used to live in its own
`sshirt1/Pinochle` repository; that old address now forwards here.)

## How online play works

GitHub Pages can only serve static files, so the game runs **in the host's browser**.
Other players connect straight to the host over WebRTC, using [PeerJS](https://peerjs.com).
PeerJS's free public broker is only used to introduce the browsers to each other.
Video and audio also go directly between players.

- The host must **keep their tab open**. If the host leaves, the game ends.
- If another player drops, a computer plays their seat. They can reload the page and
  join again with the same code to take their seat back. Their browser remembers them.
- A new person can join mid-game by taking over a computer player's seat. If no seat is free, they watch instead.
- Each player only receives their own cards, so other hands can't be read from the browser.

## Host tools (online)
So nobody gets stuck, the host picks a **⏱️ time for each turn** in the lobby (1, 2 or 5 min, or none; 2 min to start). Everyone sees the countdown. When a person's time runs out, the computer makes that bid, trump pick or card play for them, and they play their next turn as normal. On the meld and hand-result screens, the same time limit moves everyone on. The host's **👥** button (in the top bar during a game, and **👥 Players** in the lobby) lists the players and can **✖ take out** someone who is stuck: the computer plays their seat until they join again with the code. Someone whose connection drops is played by the computer the same way. The shared code is `pinochle/js/hosttools.js`.

## Accounts & stats (Supabase)

Players can sign in with just a **name and a PIN**. The game then records every finished
game for them, solo or online, and shows:

- their overall record, record with real people, and money won or lost
- how often they make their bids, their biggest bid, and how often they set opponents bait
- their **record with each partner**, and their record against each other person
- recent games, a win-% trend, and a table of everyone

For now the data lives in the **Gold-Star-Grove Supabase project**, which is already set up in `js/config.js`.
Everything for pinochle is prefixed `pinochle_` and is walled off from that app's data.

**Moving it to its own project later:**
1. Run `supabase/pinochle.sql` in the new project and turn off "Confirm email".
2. Copy the rows of the four `pinochle_*` tables across. Players will need to make their accounts again, or the `auth.users` rows need copying too.
3. Put the new URL and key in `js/config.js`.

**One-time setup:**
1. ~~Create a project~~ (using Gold-Star-Grove's for now).
2. In the project, open **SQL Editor → New query**, paste all of [`supabase/pinochle.sql`](supabase/pinochle.sql), and click **Run**.
3. Open **Authentication → Sign In / Providers → Email** and turn **off** "Confirm email".
   Names become pretend email addresses, so no email can ever be confirmed.
4. Open **Project Settings → API** (or the **Connect** button). Copy the **Project URL** and the **publishable key** into [`js/config.js`](js/config.js).
   - Both values are meant to be public.
   - Never use the `service_role` / secret key.

Until `js/config.js` is filled in, the game works as before, just without accounts.

**Security:**
- The tables can only be written through the database functions in `pinochle.sql`.
- A game can only be recorded by a signed-in player who sat at that table.
- Each game is recorded once.

## Code layout

| File | What it does |
|---|---|
| `js/cards.js` | Deck, dealing three at a time, sorting |
| `js/meld.js` | Meld rules (categories A, B, C) and contributable points |
| `js/rules.js` | Legal plays (follow suit, must beat, must trump), trick winner, scoring, money |
| `js/tutorial.js` | The practice hand: fixed deal and the coach text for each step |
| `js/advisor.js` | Hand evaluation and bid suggestions using the conventions |
| `js/bot.js` | Computer player |
| `js/game.js` | Game state machine (runs on the host) |
| `js/net.js` | PeerJS host and client |
| `js/media.js` | Camera and mic mesh |
| `js/hosttools.js` | Host tools shared by the online turn games: the 👥 players panel, the countdown pill and the turn clock |
| `js/account.js` | Sign-in, game reporting, stats screen |
| `js/config.js` | Supabase project URL + publishable key |
| `supabase/pinochle.sql` | Tables, security rules and stats functions |
| `js/main.js` | UI |

## House rules (confirmed)

- **Pack** counts only when it's in trump. In any other suit, its king and queen are just a marriage.
- **Double sets** (double aces, kings and so on) score twice the single value. Double pinochle is the exception at 140.
- **Out of the led suit**: you must trump, over-trumping if you can. If you can't beat the trump already played, you still have to play a trump.
- **Scoring in tens**: each hand's points are divided by 10 and rounded to the nearest ten (357 → 36). Whether the bid was made is checked on the exact count first, so rounding up never makes a bid. A game is to 100. Bids stay in full numbers (150, 210, …).
- **Two-game match**: you play two games to 100. Money only changes hands if one team wins both games (they collect for both); if each team wins one, it's a wash. The top bar shows "Game 1 of 2" / "Game 2 of 2" and who won game 1.
- **No tricks, no meld**: a team that wins no tricks scores 0 for its meld.
- **Dealer's partner** may only bid 150/160 with a real opener (80+ in meld and aces).
- **Bidders out**: if both teams reach 100 in the same hand, the bidding team wins. Near the end, the bid suggestions and the computer players stretch their bids.

## Computer players

- **Bidding** follows the family conventions. The card-point estimate behind it was fitted
  from thousands of simulated hands. In simulated games the bidding team makes its bid
  about 90% of the time. Most misses are a dealer forced to take it at 170.
- **Card play** remembers every card played and every card shown in meld. It works out
  who is out of a suit or out of trump, and uses the must-beat rule to work out who can't
  hold higher cards.
- **Close decisions**: before playing, it imagines the unseen cards dealt out many
  different ways that fit what it knows. It plays each layout out and picks the card
  that scores best for its team. It tries 200 layouts per decision.
- **Keeps its winners**: it won't throw a side-suit ace onto a trick that already has the
  same ace in it (it can't win, and the ace would take a trick of its own later). It only
  plays one there when it's the only card of that suit it holds, as the follow-suit rule
  requires.
- In head-to-head tests over 1,200 hands, these changes scored about 5 card points a
  hand more than the earlier computer players.
