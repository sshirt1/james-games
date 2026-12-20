// Authoritative game state machine. Runs on the host's browser (or locally for solo play).
import { deal, sortHand, teamOf, partnerOf, suitOf, pointsOf, SUIT_NAMES, SUIT_SYMBOLS, cardLabel, LAST_TRICK_BONUS } from './cards.js';
import { calcMeld, contribution } from './meld.js';
import { legalCards, trickWinnerIndex, trickPoints, scoreRound, checkWinner, bidBonus,
  MIN_BID, BID_STEP, FORCED_DEALER_BID, GAME_TARGET, SERIES_GAMES, seriesOutcome } from './rules.js';
import { botBid, botTrump, botPlay } from './bot.js';

export const SEAT_DIRS = ['South', 'West', 'North', 'East'];
const BOT_NAMES = ['Herman', 'Selwin', 'Gramps', 'Sadie', 'Morty', 'Bubbie'];
// Usual computer player for each seat (South, West, North, East). North is South's partner,
// so in a one-player game your partner is Gramps and Herman and Selwin are the opponents.
const SEAT_BOT_NAMES = ['Sadie', 'Herman', 'Gramps', 'Selwin'];

export class GameHost {
  constructor({ onChange = () => {}, rng = Math.random, delays = {}, settings = {}, botsPass = false } = {}) {
    this.onChange = onChange;
    this.botsPass = botsPass; // tutorial: computer players pass in the auction
    this.rng = rng;
    this.delays = { bot: 900, trick: 1600, ...delays };
    this.timer = null;
    this.s = {
      phase: 'lobby',
      seats: [0, 1, 2, 3].map((i) => ({ type: 'open', name: '', token: null, connected: false })),
      settings: { target: GAME_TARGET, ...settings },
      scores: [0, 0],
      money: { bonus: [0, 0], baits: [0, 0] },
      history: [],
      log: [],
      round: 0,
      dealer: Math.floor(rng() * 4),
    };
  }

  // ---------------------------------------------------------------- seats / lobby
  setSeat(i, patch) { Object.assign(this.s.seats[i], patch); this.changed(); }
  addBot(i, notify = true) {
    const used = new Set(this.s.seats.map((x) => x.name.replace(' 🤖', '')));
    const name = [SEAT_BOT_NAMES[i], ...BOT_NAMES].find((n) => !used.has(n)) || 'Bot';
    Object.assign(this.s.seats[i], { type: 'bot', name: name + ' 🤖', connected: true, token: null, userId: null });
    if (notify) this.changed();
  }
  fillBots() {
    this.s.seats.forEach((seat, i) => { if (seat.type === 'open') this.addBot(i, false); });
    this.changed();
  }
  seatOfToken(token) { return this.s.seats.findIndex((x) => x.type === 'human' && x.token === token); }
  isAuto(seat) { const x = this.s.seats[seat]; return x.type === 'bot' || !x.connected; }
  log(msg) { this.s.log.push(msg); if (this.s.log.length > 60) this.s.log.shift(); }

  // Start a new match (two games to 100).
  start() {
    if (this.s.seats.some((x) => x.type === 'open')) return { ok: false, error: 'All four seats must be filled.' };
    this.s.series = { game: 1, results: [], outcome: null };
    return this.startGame();
  }

  // Game 2 of the match: scores start again from 0, and the deal keeps moving left.
  nextGame() {
    const s = this.s;
    if (s.phase !== 'gameOver' || !s.series || s.series.game >= SERIES_GAMES) return { ok: false, error: 'The match is over.' };
    s.series.game++;
    s.dealer = (s.dealer + 1) % 4;
    return this.startGame();
  }

  startGame() {
    this.s.scores = [0, 0];
    this.s.money = { bonus: [0, 0], baits: [0, 0] };
    this.s.history = [];
    this.s.round = 0;
    this.s.gameOver = null;
    this.s.gameId = (globalThis.crypto?.randomUUID?.() || `g-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    this.s.startedAt = Date.now();
    this.newRound();
    this.changed();
    return { ok: true };
  }

  newRound() {
    const s = this.s;
    s.round++;
    if (s.round > 1) s.dealer = (s.dealer + 1) % 4;
    s.hands = deal(s.dealer, this.rng);
    s.phase = 'bidding';
    s.bids = [];
    s.turn = (s.dealer + 1) % 4;
    s.highBid = null; s.highSeat = null;
    s.trump = null; s.melds = null; s.meldTeam = null;
    s.trick = []; s.lastTrick = null; s.played = []; s.tricks = [];
    s.tricksWon = [0, 0, 0, 0]; s.cardPts = [0, 0];
    s.ready = [];
    s.result = null;
    this.log(`Round ${s.round}: ${this.name(s.dealer)} deals.`);
  }

  name(seat) { return this.s.seats[seat].name || SEAT_DIRS[seat]; }

  // ---------------------------------------------------------------- actions
  act(seat, a) {
    const r = this._act(seat, a);
    if (r.ok) this.changed();
    return r;
  }

  _act(seat, a) {
    const s = this.s;
    switch (a.type) {
      case 'bid':
      case 'pass': {
        if (s.phase !== 'bidding') return err('Not bidding now.');
        if (s.turn !== seat) return err('Not your turn to bid.');
        const isDealer = seat === s.dealer;
        if (a.type === 'pass') {
          if (isDealer && s.highBid === null) return err(`Everyone passed — the dealer must take it for at least ${FORCED_DEALER_BID}.`);
          s.bids.push({ seat, amount: null });
          this.log(`${this.name(seat)} passes.`);
        } else {
          const amt = Number(a.amount);
          const min = s.highBid !== null ? s.highBid + BID_STEP : (isDealer ? FORCED_DEALER_BID : MIN_BID);
          if (!Number.isFinite(amt) || amt % BID_STEP !== 0 || amt < min) return err(`Bid must be at least ${min}, in steps of ${BID_STEP}.`);
          if (seat === partnerOf(s.dealer) && (amt === 150 || amt === 160) && contribution(s.hands[seat]).value < 80) {
            return err('The dealer\'s partner may only bid 150/160 with a real opener (80+ in meld + aces). Bid 170 to save, or pass.');
          }
          s.bids.push({ seat, amount: amt });
          s.highBid = amt; s.highSeat = seat;
          this.log(`${this.name(seat)} bids ${amt}.`);
        }
        if (isDealer) {
          s.phase = 'trump';
          s.turn = s.highSeat;
          s.bidTeam = teamOf(s.highSeat);
          this.log(`${this.name(s.highSeat)} wins the bid at ${s.highBid}.`);
        } else {
          s.turn = (seat + 1) % 4;
        }
        return ok();
      }
      case 'trump': {
        if (s.phase !== 'trump') return err('Not choosing trump now.');
        if (seat !== s.highSeat) return err('Only the bid winner names trump.');
        const suit = Number(a.suit);
        if (![0, 1, 2, 3].includes(suit)) return err('Bad suit.');
        s.trump = suit;
        s.melds = s.hands.map((h) => calcMeld(h, suit));
        s.meldTeam = [0, 1].map((t) => s.melds[t].total + s.melds[t + 2].total);
        s.phase = 'meld';
        s.ready = [];
        s.turn = s.highSeat;
        this.log(`Trump is ${SUIT_SYMBOLS[suit]} ${SUIT_NAMES[suit]}.`);
        return ok();
      }
      case 'ready': {
        if (!['meld', 'roundEnd'].includes(s.phase)) return err('Nothing to continue.');
        if (!s.ready.includes(seat)) s.ready.push(seat);
        this.maybeAdvanceReady();
        return ok();
      }
      case 'play': {
        if (s.phase !== 'play') return err('Not playing now.');
        if (s.trick.length === 4) return err('Wait for the trick to be collected.');
        if (s.turn !== seat) return err('Not your turn.');
        const card = Number(a.card);
        const hand = s.hands[seat];
        if (!hand.includes(card)) return err('You do not hold that card.');
        const legal = legalCards(hand, s.trick, s.trump);
        if (!legal.includes(card)) return err('That card is not legal: you must follow suit, beat the trick if you can, and trump if you are out of the suit.');
        hand.splice(hand.indexOf(card), 1);
        s.trick.push({ seat, card });
        if (s.trick.length < 4) s.turn = (seat + 1) % 4;
        else s.turn = null;
        return ok();
      }
      default:
        return err('Unknown action.');
    }
  }

  maybeAdvanceReady() {
    const s = this.s;
    for (let i = 0; i < 4; i++) if (this.isAuto(i) && !s.ready.includes(i)) s.ready.push(i);
    if (s.ready.length < 4) return;
    if (s.phase === 'meld') {
      s.phase = 'play';
      s.turn = s.highSeat;
      s.ready = [];
    } else if (s.phase === 'roundEnd') {
      this.newRound();
    }
  }

  collectTrick() {
    const s = this.s;
    const w = s.trick[trickWinnerIndex(s.trick, s.trump)].seat;
    const pts = trickPoints(s.trick);
    s.tricksWon[w]++;
    s.cardPts[teamOf(w)] += pts;
    s.played.push(...s.trick.map((t) => t.card));
    s.tricks.push(s.trick);
    s.lastTrick = { cards: s.trick, winner: w, points: pts };
    s.trick = [];
    if (s.hands.every((h) => h.length === 0)) {
      s.cardPts[teamOf(w)] += LAST_TRICK_BONUS;
      s.lastTrick.shtuch = true;
      this.log(`${this.name(w)} takes the shtuch (+10).`);
      this.endRound();
    } else {
      s.turn = w;
    }
    this.changed();
  }

  endRound() {
    const s = this.s;
    const bidTeam = s.bidTeam;
    const teamTricks = [s.tricksWon[0] + s.tricksWon[2], s.tricksWon[1] + s.tricksWon[3]];
    const { made, raw, gained, meldCounted } = scoreRound({ bidTeam, bid: s.highBid, meld: s.meldTeam, cardPts: s.cardPts, tricks: teamTricks });
    s.scores = [s.scores[0] + gained[0], s.scores[1] + gained[1]];
    if (made && s.highBid >= 350) s.money.bonus[bidTeam] += bidBonus(s.highBid);
    if (!made) s.money.baits[1 - bidTeam]++;
    const forced = s.highSeat === s.dealer && s.bids.slice(0, 3).every((b) => b.amount === null);
    s.result = { dealer: s.dealer, forced, bidTeam, bidder: s.highSeat, bid: s.highBid, trump: s.trump, meld: s.meldTeam.slice(), meldCounted, raw, teamTricks, cardPts: s.cardPts.slice(), made, gained, scores: s.scores.slice() };
    s.history.push(s.result);
    this.log(made ? `${this.name(s.highSeat)}'s team made ${s.highBid}.` : `${this.name(s.highSeat)}'s team went bait on ${s.highBid}!`);
    const winner = checkWinner(s.scores, bidTeam, s.settings.target);
    if (winner !== null) {
      s.phase = 'gameOver';
      const loserBaits = s.money.baits[winner];
      const perPlayer = 1.5 + s.money.bonus[winner] + loserBaits * 1.0;
      const series = s.series || (s.series = { game: 1, results: [], outcome: null });
      series.results.push({ winner, perPlayer, scores: s.scores.slice() });
      series.outcome = seriesOutcome(series.results);
      // money actually paid for this game (recorded in stats): nothing until the match is decided
      const paid = series.outcome ? series.outcome.perPlayer : 0;
      s.gameOver = { winner, perPlayer, paid, game: series.game, bonus: s.money.bonus[winner], baits: loserBaits, bidderOut: winner === bidTeam && s.scores[1 - winner] >= s.settings.target };
      this.log(`Game ${series.game} over — ${this.teamName(winner)} win!`);
    } else {
      s.phase = 'roundEnd';
      s.ready = [];
    }
  }

  teamName(t) { return `${this.name(t)} & ${this.name(t + 2)}`; }

  // ---------------------------------------------------------------- automation
  changed() {
    this.schedule();
    this.onChange(this);
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.hold?.()) return;   // a resumed ⏸️ game waits until everyone is back (main.js)
    const s = this.s;
    if (s.phase === 'play' && s.trick.length === 4) {
      this.timer = setTimeout(() => this.collectTrick(), this.delays.trick);
      return;
    }
    if (s.phase === 'meld' || s.phase === 'roundEnd') {
      for (let i = 0; i < 4; i++) if (this.isAuto(i) && !s.ready.includes(i)) s.ready.push(i);
      if (s.ready.length >= 4) this.timer = setTimeout(() => { this.maybeAdvanceReady(); this.changed(); }, this.delays.auto ?? 0);
      return;
    }
    if (['bidding', 'trump', 'play'].includes(s.phase) && s.turn !== null && this.isAuto(s.turn)) {
      const seat = s.turn;
      this.timer = setTimeout(() => this.autoMove(seat), this.delays.bot);
    }
  }

  autoMove(seat) {
    const s = this.s;
    if (s.turn !== seat) return;
    let a;
    if (s.phase === 'bidding' && this.botsPass) a = seat === s.dealer && s.highBid === null ? { type: 'bid', amount: FORCED_DEALER_BID } : { type: 'pass' };
    else if (s.phase === 'bidding') a = botBid(s.hands[seat], seat, s.dealer, s.bids, { scores: s.scores, target: s.settings.target });
    else if (s.phase === 'trump') a = botTrump(s.hands[seat]);
    else if (s.phase === 'play') {
      a = { type: 'play', card: botPlay({ hand: s.hands[seat], seat, trick: s.trick, trump: s.trump, bidSeat: s.highSeat, played: new Set(s.played), tricks: s.tricks, melds: s.melds, bid: s.highBid, meldTeam: s.meldTeam, cardPts: s.cardPts, teamTricks: [s.tricksWon[0] + s.tricksWon[2], s.tricksWon[1] + s.tricksWon[3]] }) };
    }
    if (!a) return;
    let r = this.act(seat, a);
    if (!r.ok && s.phase === 'bidding') r = this.act(seat, seat === s.dealer && s.highBid === null ? { type: 'bid', amount: FORCED_DEALER_BID } : { type: 'pass' });
    if (!r.ok) console.warn('bot move rejected', seat, a, r.error);
  }

  stop() { clearTimeout(this.timer); }

  // ---------------------------------------------------------------- views
  view(seat) {
    const s = this.s;
    const me = seat >= 0 && seat < 4 ? seat : null;
    const v = {
      phase: s.phase, mySeat: me, round: s.round, dealer: s.dealer, turn: s.turn ?? null,
      gameId: s.gameId || null, startedAt: s.startedAt || null,
      seats: s.seats.map((x, i) => ({ name: x.name || '', type: x.type, connected: x.connected, userId: x.userId || null, cardCount: s.hands ? s.hands[i].length : 0, team: teamOf(i) })),
      scores: s.scores, history: s.history, settings: s.settings, log: s.log.slice(-30),
      money: s.money, gameOver: s.gameOver || null, series: s.series || null,
    };
    if (s.phase === 'lobby') return v;
    Object.assign(v, {
      bids: s.bids, highBid: s.highBid, highSeat: s.highSeat, trump: s.trump,
      trick: s.trick, lastTrick: s.lastTrick, tricksWon: s.tricksWon,
      ready: s.ready, result: s.result, bidTeam: s.bidTeam ?? null,
    });
    if (s.melds && s.phase !== 'bidding' && s.phase !== 'trump') {
      v.melds = s.melds.map((m) => ({ total: m.total, melds: m.melds }));
      v.meldTeam = s.meldTeam;
    }
    v.cardPts = s.cardPts; // public: everyone can see the tricks that were taken
    if (me !== null) {
      v.hand = sortHand(s.hands[me], s.trump);
      if (s.phase === 'bidding' && s.turn === me) {
        v.minBid = s.highBid !== null ? s.highBid + BID_STEP : (me === s.dealer ? FORCED_DEALER_BID : MIN_BID);
        v.canPass = !(me === s.dealer && s.highBid === null);
      }
      if (s.phase === 'play' && s.turn === me && s.trick.length < 4) v.legal = legalCards(s.hands[me], s.trick, s.trump);
    }
    return v;
  }
}

function ok() { return { ok: true }; }
function err(error) { return { ok: false, error }; }
