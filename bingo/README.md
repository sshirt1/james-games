# 🎱 Bingo

Online bingo for families, classrooms and work parties. Everyone plays on their own device with a 5-letter room code; the host's device draws the calls and every device reads them aloud.

## Files
- `index.html`: the page and its styles (including the 💼 clean look and the print layout of the report).
- `game.js`: screens, host controls, joining, the backup host, the report and stats.
- `engine.js`: cards, patterns and checking (no screen or network code). Test: `node bingo/test/engine.test.js`.
- `themes.js`: the themes. Each has 5 columns of 15 or more items, written `'text|emoji|small text|what the caller shows|what the caller says'`.
- `net.js`: the room connection (Supabase Realtime).
- `sheets.js`: reads Excel (.xlsx) and CSV files for custom boards, and writes the ⬇️ template. No library: it unzips the .xlsx with the browser's `DecompressionStream`.
- `supabase/bingo.sql`: stats for signed-in players (run once, then `stats/supabase/medals.sql` again).

## How rooms work (and how big they can be)
Rooms use **Supabase Realtime broadcast**, not PeerJS like the other games, so they can be big.
- `jg-bingo-<CODE>`: everyone listens. The host sends `st` (calls, winners, hints: small, on every change and every 5 s as a heartbeat) and `ro` (the roster, settings and finished rounds: bigger, only when it changes, at most every 1.2 s).
- `jg-bingo-<CODE>-in`: only the host listens. Players send `hello`, `claim`, `media` and `bye` here over HTTPS, so other players never get them.
- Cards are never sent: each is built from the round's seed and the player's id (`engine.js makeCard`). That's how the host's 👀 panel can check every card.

**Size:** Supabase's free plan allows 200 connections at once, so a room takes up to **190 players** (`MAX_PLAYERS` in `game.js`), leaving room for the host, a backup and big screens. A test with 195 listeners and a call every second delivered every call, in about 0.05 s. On a paid plan, open the page with `?max=400` (or more) to allow more. Each device is one connection however many cards it has.

**Mic and camera** use PeerJS and Pinochle's `media.js` (everyone sends to everyone), so they only switch on in rooms of up to 12 players (`MEDIA_MAX`). For bigger games, use Teams or Zoom for talking.

## The backup host
Every device has a full copy of the game (`st` + `ro`). The host picks a ⭐ backup in 👥. If nobody hears from the host for 45 s during a round, the backup takes over: it becomes the host with a higher "epoch", and every device follows the highest epoch. If the old host comes back, it sees the higher epoch and becomes a player. After 75 s anyone can tap "Take over". The host can also hand over hosting (👑) anytime; the old host then becomes the backup. Closing the room on purpose tells everyone, so nobody takes over.

## Winners and the report
- Players who complete (automatic) or call (players call it) the pattern on the same call share a place. With 1 or 3 winners, the round ends a few seconds after the last place is filled, so a same-call bingo still counts.
- A wrong BINGO sits out 3 calls. The host can 👋 hint, 🏆 award or ↩️ undo from 👀.
- After every round the report is saved on the host's device (`bingo.reports.v1`, the last 25 games, under 📄 Past reports in the menu). It exports as CSV (round, theme, pattern, place, winner, card, the call that completed it, the call it was claimed on, how, time) or prints/saves as PDF, with each winning card (winning squares outlined) and the calls in order.

## Make your own board (✏️ My boards)
- **Type it in:** a name, 5 column names (with an emoji) and 5 or more items per column, one per line (15 or more is best, so cards look different). Start an item with an emoji (“🍕 Pizza”) to show it on the card.
- **Upload Excel or CSV** (or drag the file onto the window, handy on a computer): row 1 has the 5 column names in A1 to E1 and each column's items go underneath. Each sheet becomes its own board (hidden and empty sheets are skipped), and a file named like a board you already have replaces it. Only columns A to E are read; repeats are dropped and items are cut to 60 letters and column names to 30 (`engine.js customFromRows`), and the check screen says so. Long items get smaller text so they always fit in the square (`fitCells()` in `game.js`).
- **The check screen** shows every sheet: ✅ with the item count per column (⚠️ under 15) and a sample card (🎲 for another), or ❌ with what's wrong. 🎯 Play this board, ✏️ Fix something (opens it in the typed editor), or 📂 Upload another. While hosting, the first good board is picked for the game, and the setup screen shows its summary and 👀 Sample card before you start.
- **⬇️ Template (.xlsx)** downloads a filled-in example to copy.
- Boards are saved on the device that made them (`bingo.custom.v1`, up to 40). Players don't need them: the host sends the board to everyone in the room.

## Testing
- `?demo=1` (add `&theme=office` etc.) shows a pretend game with no network: used for `thumb.jpg`.
- `?pid=` sets the player id (for testing several players in one browser).
