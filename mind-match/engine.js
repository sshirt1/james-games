// Mind Match rules (no screen code; also runs in Node for the tests).
// Everyone at the table gets the same 54 picture cards. Each round shows a topic word, and every player
// secretly picks the 3 or 5 pictures that fit it best, in order. Then everyone's picks are shown.
//  - Teams mode: partners score 1 point for each picture they both picked. With the order bonus on, +1 more
//    for each spot that matches from the top (1st, 2nd, ...) until the first spot that's different.
//  - Everyone mode: you score 1 point for each picture you share with each other player (and the order
//    bonus with each other player, counted the same way).
//  - Duo mode: exactly 2 players on one team, no opponents. Scored like teams; you play a set number
//    of rounds and try to beat your best score.
// The game ends at a target score or after a set number of rounds, as the host chose (Duo: always rounds).
(function (root) {
  'use strict';

  const DECK_SIZE = 54;

  // Each word, with the picture themes it fits (cards.js gives every picture its themes as t).
  // A game only uses words that at least MIN_FIT of its 54 pictures fit, so every word has some good picks.
  const TOPIC_THEMES = {
    "Summer": "summer beach hot", "Winter": "winter holiday", "Spring": "spring garden", "Fall": "fall",
    "Scary": "mystery night weather wild", "Birthday": "party sweet surprise", "Grandma": "old family love cozy", "Grandpa": "old family love",
    "School": "school kids", "Yummy": "food sweet", "Gross": "food weather", "Loud": "loud music crowd",
    "Quiet": "quiet sleepy", "Fast": "fast wheels sports", "Slow": "sleepy quiet old", "Soft": "cozy baby tiny pets",
    "Happy": "happy fun party", "Sad": "weather quiet old", "Funny": "happy fun show", "Silly": "happy fun show",
    "Beach": "beach water summer", "Camping": "adventure nature fire night", "Christmas": "holiday winter party", "Halloween": "mystery night holiday",
    "Space": "space sky night", "Ocean": "water beach", "Farm": "farm animals", "Zoo": "animals wild",
    "Jungle": "wild nature adventure", "Kitchen": "food home", "Bedtime": "sleepy night cozy", "Morning": "sleepy home food weather",
    "Party": "party music happy", "Music": "music show", "Sports": "sports active", "Teacher": "school kids",
    "Superhero": "fast sky active show", "Princess": "royal fancy", "Robot": "machines space", "Magic": "mystery show night",
    "Dreams": "sleepy sky space quiet", "Vacation": "travel beach summer", "Rainy day": "weather water", "Snow day": "winter",
    "Weekend": "fun family home", "Breakfast": "food sweet home", "Dessert": "sweet", "Rich": "money royal fancy",
    "Old": "old", "New": "baby machines spring", "Tiny": "tiny baby", "Huge": "big crowd",
    "Heavy": "big machines", "Hot": "hot fire summer", "Cold": "winter water", "Sweet": "sweet love baby",
    "Shiny": "royal money night party", "Colorful": "colors party", "Round": "sports food toys", "Bouncy": "fun active toys",
    "Noisy": "loud music", "Dangerous": "fast adventure fire wild", "Cozy": "cozy home sleepy", "Fancy": "fancy royal",
    "Cute": "baby tiny pets", "Cool": "fast winter music", "Weird": "mystery show", "Adventure": "adventure travel",
    "Family": "family love", "Friends": "happy crowd love", "Mom": "family love home", "Dad": "family",
    "Baby": "baby", "Pets": "pets animals", "Garden": "garden spring", "City": "town crowd",
    "Desert": "hot", "Mountains": "nature adventure winter", "Island": "beach water", "Travel": "travel wheels sky",
    "Airport": "travel sky", "Restaurant": "food town fancy", "Picnic": "food summer nature", "Movie night": "show night cozy",
    "Sleepover": "sleepy cozy happy", "Video games": "machines fun toys", "Art": "colors school", "Science": "school space machines",
    "Reading": "school quiet", "Playground": "fun kids", "Circus": "show fun", "Fair": "fun party crowd",
    "Treasure": "money royal adventure", "Royal": "royal fancy", "Wild": "wild animals adventure", "Strong": "big sports machines active",
    "Brave": "adventure fire sports", "Lazy": "sleepy pets", "Busy": "crowd town work", "Night": "night",
    "Sunshine": "summer hot happy", "Rainbow": "colors weather", "Storm": "weather", "Fire": "fire hot",
    "Water": "water", "Sky": "sky", "Underground": "mystery adventure", "Bath time": "water home baby",
    "Exercise": "active sports", "Healthy": "healthy active", "Junk food": "food", "Chores": "home work",
    "Money": "money", "Gift": "party holiday love", "Surprise": "surprise party", "Lucky": "money party happy",
    "Mystery": "mystery", "Monster": "mystery wild big", "Wizard": "mystery royal night", "Fairy tale": "royal old mystery",
    "Cowboy": "farm animals", "Chef": "food work", "Farmer": "farm work", "Firefighter": "fire work",
    "Musician": "music show", "Athlete": "sports active", "Astronaut": "space sky", "Grown-ups": "family work old",
    "Kids": "kids fun", "Old-fashioned": "old", "The future": "machines space fast", "Celebration": "party holiday crowd",
    "Thanksgiving": "family food fall", "Valentine's Day": "love sweet", "Easter": "holiday spring", "New Year": "party night holiday",
    "Road trip": "travel wheels", "Museum": "old school", "Library": "school quiet", "Shopping": "money town",
    "Arctic": "winter", "Wedding": "love fancy party", "Love": "love family", "Teamwork": "sports crowd work family",
    "Relaxing": "sleepy quiet beach cozy", "Exciting": "fast fun adventure surprise", "Boring": "quiet work old", "Messy": "kids food weather colors",
    "Clean": "home water", "Wet": "water weather", "Hairy": "animals wild pets", "Delicious": "food sweet",
    "Expensive": "money fancy royal", "Useful": "machines work home", "Pretty": "garden spring colors fancy", "Fun": "fun happy",
    "Things that fly": "sky", "Things that swim": "water beach", "Things with wheels": "wheels", "Makes a noise": "loud music machines",
    "Fits in a pocket": "tiny money machines", "Bigger than a car": "big", "At the beach": "beach", "I want one!": "toys pets sweet machines",
    "Best day ever": "happy fun party", "Worst day ever": "weather work", "Snack time": "food sweet", "Pajamas": "sleepy cozy",
    "Holiday": "holiday travel", "Outdoors": "nature adventure", "Indoors": "home cozy", "Hard work": "work sports",
    "Super easy": "sleepy quiet", "Grandparents' house": "old cozy family", "Bad weather": "weather", "Good luck": "sports party",
    "Danger!": "fast adventure fire wild", "Sleepy": "sleepy", "Hungry": "food", "Thirsty": "hot water food",
    "Nature": "nature", "Machines": "machines wheels", "Water fun": "water beach summer fun", "Winter sports": "winter sports",
    "Hot day": "hot summer", "Dance": "music show active", "Friendship": "happy love", "Excited": "surprise happy party",
    "Proud": "sports party school", "Peaceful": "quiet nature sleepy", "Home": "home family cozy", "Far away": "travel space sky",
    "Hometown": "town home", "Wow!": "big surprise sky", "Feelings": "happy love surprise quiet",
    "Clothes": "clothes", "Dress up": "clothes show royal fancy", "Hats": "clothes",
  };
  const TOPICS = Object.keys(TOPIC_THEMES);
  const MIN_FIT = 6;

  // The words that fit this deck well enough (all words when the pictures have no themes, as in the tests).
  function wordsFor(deck, tags) {
    if (!tags) return TOPICS.slice();
    const fits = (w) => {
      const want = TOPIC_THEMES[w].split(' ');
      return deck.filter((id) => (tags[id] || []).some((t) => want.includes(t))).length;
    };
    const ok = TOPICS.filter((w) => fits(w) >= MIN_FIT);
    return ok.length >= 20 ? ok : TOPICS.slice();
  }

  // ---------------------------------------------------------------- random numbers (seeded, so tests repeat)
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function shuffle(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  // ---------------------------------------------------------------- setup
  // opts: { players: [{name, ...}], mode: 'teams'|'everyone'|'duo', teams: [[seat, seat], ...] (teams mode),
  //         picks: 3|5, orderBonus: bool, end: {type: 'points'|'rounds', value}, bank: [ids], seed,
  //         tags: {id: [themes]} (optional: then only words that fit this deck are used) }
  function checkSetup(opts) {
    const n = opts.players.length;
    if (opts.mode === 'teams') {
      if (n < 4) return 'Teams need at least 4 players (2 teams of 2).';
      if (n % 2) return 'Teams need an even number of players.';
      const t = opts.teams || [];
      const seen = new Set();
      for (const pair of t) {
        if (!Array.isArray(pair) || pair.length !== 2) return 'Each team needs exactly 2 players.';
        for (const k of pair) { if (!(k >= 0 && k < n) || seen.has(k)) return 'Every player must be on one team.'; seen.add(k); }
      }
      if (seen.size !== n) return 'Every player must be on one team.';
    } else if (opts.mode === 'duo') {
      if (n !== 2) return 'Duo is for exactly 2 players.';
    } else if (n < 2) return 'You need at least 2 players.';
    if (![3, 5].includes(opts.picks)) return 'Pick 3 or 5 cards.';
    if ((opts.bank || []).length < DECK_SIZE) return 'Not enough picture cards.';
    return null;
  }

  // Teams by seat order: 0+1, 2+3, ...
  const defaultTeams = (n) => Array.from({ length: Math.floor(n / 2) }, (_, i) => [2 * i, 2 * i + 1]);

  function newGame(opts) {
    const err = checkSetup(opts);
    if (err) throw new Error(err);
    const r = rng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    const n = opts.players.length;
    const duo = opts.mode === 'duo';
    const teams = duo ? [[0, 1]] : opts.mode === 'teams' ? opts.teams.map((p) => p.slice()) : opts.players.map((_, k) => [k]);
    const S = {
      v: 1, id: newId(), startedAt: Date.now(),
      mode: opts.mode, pickCount: opts.picks, orderBonus: !!opts.orderBonus,
      end: { type: duo || opts.end?.type === 'rounds' ? 'rounds' : 'points', value: Math.max(1, Number(opts.end?.value) || (duo ? 8 : 15)) },
      players: opts.players.map((p) => ({ ...p, stats: { matches: 0, sameSpot: 0, perfect: 0 } })),
      sides: teams,                         // who scores together (a team of 2, or one player)
      scores: teams.map(() => 0),
      deck: shuffle(opts.bank.slice(), r).slice(0, DECK_SIZE),
      topicPool: null, topicBag: null,
      round: 0, topic: '', phase: 'pick',
      picks: Array(n).fill(null).map(() => []),
      locked: Array(n).fill(false),
      last: null,                          // the last round's reveal
      history: [],                         // [{round, topic, points:[per side]}]
      winners: null,
    };
    S.topicPool = wordsFor(S.deck, opts.tags);
    S.topicBag = shuffle(S.topicPool.slice(), r);
    startRound(S);
    return S;
  }

  function nextTopic(S) {
    if (!S.topicBag.length) S.topicBag = shuffle((S.topicPool || TOPICS).slice(), rng(Date.now()));
    return S.topicBag.pop();
  }

  function startRound(S, topic) {
    S.round += 1;
    S.topic = cleanTopic(topic) || nextTopic(S);
    S.phase = 'pick';
    S.picks = S.players.map(() => []);
    S.locked = S.players.map(() => false);
  }

  const cleanTopic = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 40);

  // The host changes the word. Everyone picks again (their picks are kept, but unlocked).
  function setTopic(S, topic) {
    if (S.phase !== 'pick') return 'You can only change the word while picking.';
    const t = topic == null ? nextTopic(S) : cleanTopic(topic);
    if (!t) return 'Type a word first.';
    S.topic = t;
    S.locked = S.players.map(() => false);
    return null;
  }

  // ---------------------------------------------------------------- picking
  function checkPicks(S, ids) {
    if (!Array.isArray(ids) || ids.length !== S.pickCount) return `Pick ${S.pickCount} cards.`;
    if (new Set(ids).size !== ids.length) return 'Each card only once.';
    if (ids.some((id) => !S.deck.includes(id))) return 'That card is not in this game.';
    return null;
  }
  // A player locks in their picks (in order, best first).
  function lockIn(S, seat, ids) {
    if (S.phase !== 'pick') return 'Not picking right now.';
    if (!S.players[seat]) return 'Unknown player.';
    const err = checkPicks(S, ids);
    if (err) return err;
    S.picks[seat] = ids.slice();
    S.locked[seat] = true;
    return null;
  }
  function unlock(S, seat) {
    if (S.phase !== 'pick' || !S.players[seat]) return 'Not picking right now.';
    S.locked[seat] = false;
    return null;
  }
  // Seats that still need to lock in, leaving out the ones in skip (players who are away).
  const waitingFor = (S, skip = []) => S.players.map((_, k) => k).filter((k) => !S.locked[k] && !skip.includes(k));
  const allIn = (S, skip = []) => S.phase === 'pick' && waitingFor(S, skip).length === 0;

  // ---------------------------------------------------------------- scoring
  // How well two players' picks match.
  function compare(a, b) {
    const shared = a.filter((id) => b.includes(id));
    // The order bonus only counts spots that match from the top: 1st, then 2nd, ... and stops at the
    // first spot that's different (a match in 3rd place alone is just a match).
    const same = [];
    for (let i = 0; i < a.length && a[i] === b[i]; i++) same.push(a[i]);
    return { shared, same };
  }
  const pairPoints = (S, a, b) => { const c = compare(a, b); return c.shared.length + (S.orderBonus ? c.same.length : 0); };

  // Shows everyone's picks and scores the round. Players who never locked in pick nothing (score 0).
  function reveal(S) {
    if (S.phase !== 'pick') return 'Not picking right now.';
    const n = S.players.length;
    const picks = S.players.map((_, k) => (S.locked[k] ? S.picks[k].slice() : []));
    const playerPts = Array(n).fill(0);
    const pairs = [];   // [{a, b, shared:[ids], same:[ids], pts}]
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const c = compare(picks[a], picks[b]);
        const pts = c.shared.length + (S.orderBonus ? c.same.length : 0);
        pairs.push({ a, b, shared: c.shared, same: c.same, pts });
      }
    }
    const sidePts = S.sides.map(() => 0);
    if (S.mode !== 'everyone') {   // teams and duo: partners score together
      S.sides.forEach(([a, b], i) => {
        const p = pairs.find((x) => x.a === Math.min(a, b) && x.b === Math.max(a, b));
        sidePts[i] = p.pts;
        for (const k of [a, b]) {
          playerPts[k] = p.pts;
          S.players[k].stats.matches += p.shared.length;
          S.players[k].stats.sameSpot += p.same.length;
          if (picks[k].length && p.shared.length === S.pickCount) S.players[k].stats.perfect += 1;
        }
      });
    } else {
      for (const p of pairs) {
        playerPts[p.a] += p.pts; playerPts[p.b] += p.pts;
        for (const k of [p.a, p.b]) { S.players[k].stats.matches += p.shared.length; S.players[k].stats.sameSpot += p.same.length; }
        if (p.shared.length === S.pickCount) { S.players[p.a].stats.perfect += 1; S.players[p.b].stats.perfect += 1; }
      }
      S.sides.forEach(([k], i) => { sidePts[i] = playerPts[k]; });
    }
    sidePts.forEach((p, i) => { S.scores[i] += p; });
    // How many people picked each card (for the reveal screen).
    const counts = {};
    for (const ps of picks) for (const id of ps) counts[id] = (counts[id] || 0) + 1;
    S.last = { round: S.round, topic: S.topic, picks, pairs, playerPts, sidePts, counts };
    S.history.push({ round: S.round, topic: S.topic, points: sidePts.slice() });
    S.phase = 'reveal';
    checkEnd(S);
    return null;
  }

  function checkEnd(S) {
    const top = Math.max(...S.scores);
    let over = false;
    if (S.end.type === 'rounds') over = S.round >= S.end.value;
    else over = top >= S.end.value;
    if (!over) return;
    S.winners = S.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0);
    S.phase = 'over';
  }

  function nextRound(S, topic) {
    if (S.phase !== 'reveal') return 'The round is not over yet.';
    startRound(S, topic);
    return null;
  }

  // Place of each side (1 = best; ties share a place).
  function places(S) {
    return S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  }
  const sideOf = (S, seat) => S.sides.findIndex((t) => t.includes(seat));
  // The most points a team can get in one round (every picture matched, in the same spot with the bonus).
  const maxRound = (S) => S.pickCount * (S.orderBonus ? 2 : 1);

  const api = {
    DECK_SIZE, TOPICS, TOPIC_THEMES, MIN_FIT, wordsFor, rng, shuffle, checkSetup, defaultTeams, newGame, setTopic, lockIn, unlock, waitingFor, allIn,
    compare, pairPoints, reveal, nextRound, places, sideOf, cleanTopic, maxRound,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MindMatchEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
