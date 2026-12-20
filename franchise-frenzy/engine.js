// Franchise Frenzy: the game rules, with no screen code, so they can be tested and tuned in Node.
// The browser loads this as a plain script (window.FF); Node can require() it.
//
// A save (S) is one player's franchise: gems, star athletes, boxes, Hype, and two "boards":
//   S.main  the season you're playing (level S.level), and
//   S.event the live event (one is always running; each lasts 3½ days).
// A board is { L, coins, earned, stations: [{ lv, prog, run, coach }], claimed: [] }.
(function (root) {
  'use strict';

  // ── Sports and leagues. Level L is sport L%5 in league floor(L/5). ──
  const SPORTS = [
    { id: 'baseball',   emoji: '⚾', name: 'Baseball',   snack: ['🌭', 'Hot Dog Cart'],  field: ['#2f8f46', '#c9965b'] },
    { id: 'soccer',     emoji: '⚽', name: 'Soccer',     snack: ['🥨', 'Pretzel Stand'], field: ['#2b9348', '#55a630'] },
    { id: 'basketball', emoji: '🏀', name: 'Basketball', snack: ['🍿', 'Popcorn Stand'], field: ['#c77d3a', '#e9a55a'] },
    { id: 'football',   emoji: '🏈', name: 'Football',   snack: ['🍕', 'Pizza Stand'],   field: ['#237a3b', '#3a9d4f'] },
    { id: 'hockey',     emoji: '🏒', name: 'Hockey',     snack: ['☕', 'Cocoa Hut'],     field: ['#8ecae6', '#cfe8f5'] },
  ];
  const LEAGUES = [
    { name: 'Backyard League', emoji: '🏡' }, { name: 'Little League', emoji: '🧢' },
    { name: 'High School League', emoji: '🏫' }, { name: 'College League', emoji: '🎓' },
    { name: 'Minor League', emoji: '🚌' }, { name: 'Pro League', emoji: '🏟️' },
    { name: 'All-Star League', emoji: '⭐' }, { name: 'World League', emoji: '🌍' },
    { name: 'Galaxy League', emoji: '🌌' }, { name: 'Legends League', emoji: '🏛️' },
    { name: 'Hall of Fame League', emoji: '👑' }, { name: 'Dynasty League', emoji: '🐉' },
  ];
  // After the last league it keeps going: Dynasty League 2, 3, 4…
  function leagueOf(L) {
    const i = Math.floor(L / 5), last = LEAGUES.length - 1;
    if (i <= last) return LEAGUES[i];
    return { name: `${LEAGUES[last].name} ${i - last + 1}`, emoji: LEAGUES[last].emoji };
  }
  // Franchise names: a city and a mascot, picked once and used by every team in the franchise.
  const CITIES = ['Lakeside', 'Riverside', 'Maple City', 'Harbor Bay', 'Thunder Valley', 'Pine Ridge', 'Sunnyvale', 'Iron Peak', 'Coral Coast', 'Frost Falls',
    'Canyon City', 'Prairie Hill', 'Metro City', 'Liberty Bay', 'Golden Gate', 'Storm Point', 'Cedar Creek', 'Sky Harbor', 'Desert Springs', 'North Shore'];
  const MASCOTS = ['Lions', 'Rockets', 'Hawks', 'Bulldogs', 'Comets', 'Wolves', 'Sharks', 'Eagles', 'Dragons', 'Bears',
    'Panthers', 'Storm', 'Titans', 'Falcons', 'Thunder', 'Mustangs', 'Owls', 'Gators', 'Knights', 'Foxes'];

  // ── The 8 money makers. Every level uses the first n of them (more in later levels). ──
  // cost: first buy · grow: price grows this much each level · time: seconds per run · profit: per run at level 1 · coach: hire price
  const STATIONS = [
    { id: 'tickets',  emoji: '🎟️', name: 'Ticket Booth', cost: 4,      grow: 1.07, time: 1,   profit: 1,       coach: 1000 },
    { id: 'snacks',   emoji: '🌭', name: 'Snack Stand',  cost: 60,     grow: 1.15, time: 3,   profit: 60,      coach: 5e4 },
    { id: 'shop',     emoji: '👕', name: 'Team Shop',    cost: 720,    grow: 1.14, time: 6,   profit: 540,     coach: 1e6 },
    { id: 'camp',     emoji: '🏕️', name: 'Sports Camp',  cost: 8640,   grow: 1.13, time: 12,  profit: 4320,    coach: 2.5e7 },
    { id: 'sponsors', emoji: '🤝', name: 'Sponsors',     cost: 103680, grow: 1.12, time: 24,  profit: 51840,   coach: 5e8 },
    { id: 'suites',   emoji: '🛋️', name: 'VIP Suites',   cost: 1.24e6, grow: 1.11, time: 48,  profit: 622080,  coach: 1e10 },
    { id: 'tv',       emoji: '📺', name: 'TV Deal',      cost: 1.49e7, grow: 1.10, time: 96,  profit: 7.46e6,  coach: 2e11 },
    { id: 'world',    emoji: '🛰️', name: 'World TV',     cost: 1.79e8, grow: 1.09, time: 192, profit: 8.96e7,  coach: 5e12 },
  ];
  // Reaching one of these levels doubles a money maker's profit (and every 100 after 1000).
  const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
  const milestonesHit = (lv) => { let n = 0; for (const m of MILESTONES) if (lv >= m) n++; else break; if (lv >= 1100) n += Math.floor((lv - 1000) / 100); return n; };
  const nextMilestone = (lv) => MILESTONES.find((m) => m > lv) || (Math.floor(lv / 100) + 1) * 100;

  // ── Star athletes (from 🎁 boxes and events). They stay forever and boost one money maker in every
  //    level, twice as much in seasons of their own sport. Legendaries boost everything. ──
  const RARITY = {
    common:    { name: 'Common',    color: '#74c0fc', boost: 0.25 },
    rare:      { name: 'Rare',      color: '#b197fc', boost: 0.5 },
    epic:      { name: 'Epic',      color: '#ff922b', boost: 1 },
    legendary: { name: 'Legendary', color: '#ffd43b', boost: 0.2 },
  };
  const SLOT_RARITY = ['common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic', 'legendary'];
  // Real stars, shown by first initial and last name with their team (as of the 2025 seasons; trades happen!).
  // [name, team, team color, number color, jersey number, position] for money makers 0–7 in order,
  // then the sport's all-time legend (boosts everything), then a second star for money makers 0–7,
  // then a 🌟 Hall of Famer (boosts everything; only from scouting with Fame, never in boxes).
  const ROSTER = {
    baseball: [['F. Lindor', 'NYM', '#002D72', '#FF5910', 12, 'Shortstop'], ['B. Harper', 'PHI', '#E81828', '#fff', 3, 'First Base'], ['P. Skenes', 'PIT', '#27251F', '#FDB827', 30, 'Pitcher'],
      ['M. Betts', 'LAD', '#005A9C', '#fff', 50, 'Shortstop'], ['J. Soto', 'NYM', '#002D72', '#FF5910', 22, 'Right Field'], ['B. Witt Jr.', 'KC', '#004687', '#BD9B60', 7, 'Shortstop'],
      ['A. Judge', 'NYY', '#0C2340', '#fff', 99, 'Right Field'], ['S. Ohtani', 'LAD', '#005A9C', '#fff', 17, 'Pitcher & Hitter'], ['B. Ruth', 'NYY', '#0C2340', '#fff', 3, 'Legend'],
      ['J. Rodríguez', 'SEA', '#0C2C56', '#C4CED4', 44, 'Center Field'], ['C. Raleigh', 'SEA', '#0C2C56', '#C4CED4', 29, 'Catcher'], ['G. Henderson', 'BAL', '#DF4601', '#000', 2, 'Shortstop'],
      ['R. Acuña Jr.', 'ATL', '#13274F', '#fff', 13, 'Right Field'], ['F. Freeman', 'LAD', '#005A9C', '#fff', 5, 'First Base'], ['Y. Álvarez', 'HOU', '#002D62', '#EB6E1F', 44, 'Designated Hitter'],
      ['T. Skubal', 'DET', '#0C2340', '#FA4616', 29, 'Pitcher'], ['V. Guerrero Jr.', 'TOR', '#134A8E', '#fff', 27, 'First Base'], ['H. Aaron', 'ATL', '#13274F', '#fff', 44, 'Hall of Famer']],
    soccer: [['J. Bellingham', 'Real Madrid', '#FFFFFF', '#00529F', 5, 'Midfielder'], ['M. Salah', 'Liverpool', '#C8102E', '#fff', 11, 'Winger'], ['C. Pulisic', 'AC Milan', '#FB090B', '#000', 11, 'Winger'],
      ['E. Haaland', 'Man City', '#6CABDD', '#1C2C5B', 9, 'Striker'], ['L. Yamal', 'Barcelona', '#A50044', '#EDBB00', 10, 'Winger'], ['V. Júnior', 'Real Madrid', '#FFFFFF', '#00529F', 7, 'Winger'],
      ['K. Mbappé', 'Real Madrid', '#FFFFFF', '#00529F', 10, 'Striker'], ['L. Messi', 'Inter Miami', '#F7B5CD', '#231F20', 10, 'Forward'], ['D. Maradona', 'Napoli', '#12A0D7', '#fff', 10, 'Legend'],
      ['B. Saka', 'Arsenal', '#EF0107', '#fff', 7, 'Winger'], ['P. Foden', 'Man City', '#6CABDD', '#1C2C5B', 47, 'Midfielder'], ['S. Smith', 'Portland Thorns', '#971D1F', '#fff', 9, 'Forward'],
      ['H. Kane', 'Bayern', '#DC052D', '#fff', 9, 'Striker'], ['Pedri', 'Barcelona', '#A50044', '#EDBB00', 8, 'Midfielder'], ['K. De Bruyne', 'Napoli', '#12A0D7', '#fff', 11, 'Midfielder'],
      ['C. Ronaldo', 'Al Nassr', '#FCD116', '#002F87', 7, 'Forward'], ['A. Putellas', 'Barcelona', '#A50044', '#EDBB00', 11, 'Midfielder'], ['Pelé', 'Santos', '#FFFFFF', '#000', 10, 'Hall of Famer']],
    basketball: [['J. Tatum', 'BOS', '#007A33', '#fff', 0, 'Forward'], ['A. Edwards', 'MIN', '#0C2340', '#78BE20', 5, 'Guard'], ['V. Wembanyama', 'SAS', '#C4CED4', '#000', 1, 'Center'],
      ['N. Jokić', 'DEN', '#0E2240', '#FEC524', 15, 'Center'], ['G. Antetokounmpo', 'MIL', '#00471B', '#EEE1C6', 34, 'Forward'], ['L. Dončić', 'LAL', '#552583', '#FDB927', 77, 'Guard'],
      ['L. James', 'LAL', '#552583', '#FDB927', 23, 'Forward'], ['S. Curry', 'GSW', '#1D428A', '#FFC72C', 30, 'Point Guard'], ['M. Jordan', 'CHI', '#CE1141', '#fff', 23, 'Legend'],
      ['D. Booker', 'PHX', '#1D1160', '#E56020', 1, 'Guard'], ['J. Brunson', 'NYK', '#006BB6', '#F58426', 11, 'Guard'], ['A. Davis', 'DAL', '#00538C', '#fff', 3, 'Forward'],
      ['J. Embiid', 'PHI', '#006BB6', '#fff', 21, 'Center'], ['C. Clark', 'IND Fever', '#002D62', '#E03A3E', 22, 'Guard'], ['A. Wilson', 'LV Aces', '#000000', '#C4CED4', 22, 'Forward'],
      ['S. Gilgeous-Alexander', 'OKC', '#007AC1', '#fff', 2, 'Guard'], ['K. Durant', 'HOU', '#CE1141', '#fff', 7, 'Forward'], ['K. Abdul-Jabbar', 'LAL', '#552583', '#FDB927', 33, 'Hall of Famer']],
    football: [['S. Barkley', 'PHI', '#004C54', '#fff', 26, 'Running Back'], ['J. Chase', 'CIN', '#FB4F14', '#000', 1, 'Wide Receiver'], ['M. Garrett', 'CLE', '#311D00', '#FF3C00', 95, 'Defensive End'],
      ['L. Jackson', 'BAL', '#241773', '#fff', 8, 'Quarterback'], ['J. Jefferson', 'MIN', '#4F2683', '#FFC62F', 18, 'Wide Receiver'], ['T. Kelce', 'KC', '#E31837', '#FFB81C', 87, 'Tight End'],
      ['J. Allen', 'BUF', '#00338D', '#fff', 17, 'Quarterback'], ['P. Mahomes', 'KC', '#E31837', '#FFB81C', 15, 'Quarterback'], ['T. Brady', 'NE', '#002244', '#fff', 12, 'Legend'],
      ['C. McCaffrey', 'SF', '#AA0000', '#B3995D', 23, 'Running Back'], ['T. Hill', 'MIA', '#008E97', '#fff', 10, 'Wide Receiver'], ['D. Henry', 'BAL', '#241773', '#fff', 22, 'Running Back'],
      ['J. Burrow', 'CIN', '#FB4F14', '#000', 9, 'Quarterback'], ['C. Lamb', 'DAL', '#041E42', '#fff', 88, 'Wide Receiver'], ['T. Watt', 'PIT', '#101820', '#FFB612', 90, 'Linebacker'],
      ['J. Hurts', 'PHI', '#004C54', '#fff', 1, 'Quarterback'], ['J. Daniels', 'WAS', '#5A1414', '#FFB612', 5, 'Quarterback'], ['J. Rice', 'SF', '#AA0000', '#B3995D', 80, 'Hall of Famer']],
    hockey: [['L. Draisaitl', 'EDM', '#041E42', '#FF4C00', 29, 'Center'], ['N. Kucherov', 'TBL', '#002868', '#fff', 86, 'Right Wing'], ['I. Shesterkin', 'NYR', '#0038A8', '#fff', 31, 'Goalie'],
      ['N. MacKinnon', 'COL', '#6F263D', '#A2AAAD', 29, 'Center'], ['A. Matthews', 'TOR', '#00205B', '#fff', 34, 'Center'], ['C. Makar', 'COL', '#6F263D', '#A2AAAD', 8, 'Defense'],
      ['A. Ovechkin', 'WSH', '#C8102E', '#fff', 8, 'Left Wing'], ['C. McDavid', 'EDM', '#041E42', '#FF4C00', 97, 'Center'], ['W. Gretzky', 'EDM', '#041E42', '#FF4C00', 99, 'Legend'],
      ['D. Pastrňák', 'BOS', '#000000', '#FFB81C', 88, 'Right Wing'], ['J. Hughes', 'NJD', '#CE1126', '#fff', 86, 'Center'], ['K. Kaprizov', 'MIN', '#154734', '#fff', 97, 'Left Wing'],
      ['Q. Hughes', 'VAN', '#00205B', '#fff', 43, 'Defense'], ['S. Crosby', 'PIT', '#000000', '#FCB514', 87, 'Center'], ['A. Vasilevskiy', 'TBL', '#002868', '#fff', 88, 'Goalie'],
      ['M. Marner', 'VGK', '#B4975A', '#333F42', 93, 'Right Wing'], ['C. Bedard', 'CHI', '#CF0A2C', '#fff', 98, 'Center'], ['B. Orr', 'BOS', '#000000', '#FFB81C', 4, 'Hall of Famer']],
  };
  const CARDS = [];
  SPORTS.forEach((sp, si) => ROSTER[sp.id].forEach(([name, team, color, ink, num, pos], i) => {
    const slot = i < 9 ? i : i - 9, hof = i === 17; // 0–8 the first set, 9–16 the second, 17 the Hall of Famer
    CARDS.push({ id: ['bb', 'sc', 'bk', 'fb', 'hk'][si] + i, name, team, color, ink, num, pos, sport: si, rarity: hof ? 'legendary' : SLOT_RARITY[slot],
      station: slot < 8 && !hof ? STATIONS[slot].id : null, hof });
  }));

  // ── Events: one is always on. Each lasts 3½ days and has its own board, prizes and a special athlete. ──
  const EVENTS = [
    { id: 'allstar',  emoji: '⭐', name: 'All-Star Weekend', color: ['#5f3dc4', '#7950f2'], star: ['K. Bryant', 'LAL', '#552583', '#FDB927', 24, 'All-Star Legend', 2] },
    { id: 'playoffs', emoji: '🏆', name: 'Playoff Push',     color: ['#c92a2a', '#e03131'], star: ['D. Jeter', 'NYY', '#0C2340', '#fff', 2, 'Playoff Legend', 0] },
    { id: 'worldcup', emoji: '🌍', name: 'World Cup Fever',  color: ['#1864ab', '#1c7ed6'], star: ['Z. Zidane', 'France', '#002395', '#fff', 10, 'World Cup Legend', 1] },
    { id: 'winter',   emoji: '❄️', name: 'Winter Classic',   color: ['#0b7285', '#15aabf'], star: ['M. Lemieux', 'PIT', '#000000', '#FCB514', 66, 'Hockey Legend', 4] },
    { id: 'rivalry',  emoji: '🔥', name: 'Rivalry Week',     color: ['#d9480f', '#f76707'], star: ['L. Bird', 'BOS', '#007A33', '#fff', 33, 'Rivalry Legend', 2] },
  ];
  // Event stars boost everything everywhere (no home-sport bonus); `look` is just the sport on their card.
  for (const ev of EVENTS) { const [name, team, color, ink, num, pos, look] = ev.star;
    CARDS.push({ id: 'ev-' + ev.id, name, team, color, ink, num, pos, sport: null, look, event: ev.id, rarity: 'legendary', station: null, special: true }); }
  const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));
  const EVENT_EPOCH = Date.UTC(2026, 0, 5); // a Monday
  const EVENT_LENGTH = 84 * 3600e3;         // 3½ days: Monday → Thursday noon → Monday (UTC)
  const EVENT_TIERS = 30;

  // Copies needed in all to reach each athlete level (level 1 = 1 copy, level 2 = 3, level 3 = 6, …).
  const CARD_LEVELS = Array.from({ length: 25 }, (_, i) => (i + 1) * (i + 2) / 2);
  const cardLevel = (copies) => { let lv = 0; for (const need of CARD_LEVELS) if (copies >= need) lv++; else break; return lv; };
  const cardCopiesForNext = (copies) => CARD_LEVELS.find((n) => n > copies) || null;
  const SPECIAL_BOOST = 0.3; // event athletes
  // How much this athlete multiplies its money maker (or everything) in a season of `sport`.
  function cardBoost(card, lv, sport) {
    if (!lv) return 1;
    const b = card.special ? SPECIAL_BOOST : RARITY[card.rarity].boost;
    return 1 + b * lv * (sport != null && card.sport === sport ? 2 : 1);
  }

  // ── 🌟 Fame: won from seasons and events, spent on scouting (pick the athlete you want) and front-office upgrades ──
  const SCOUT = { common: 25, rare: 60, epic: 150, legendary: 400, hof: 500 }; // Fame for one copy
  const scoutPrice = (c) => (c.hof ? SCOUT.hof : SCOUT[c.rarity]);
  const canScout = (c) => !c.special; // event legends are only won in their event
  function scout(S, id) {
    const c = CARD[id]; if (!c || !canScout(c)) return false;
    const p = scoutPrice(c); if ((S.fame || 0) < p) return false;
    S.fame -= p; S.cards[id] = (S.cards[id] || 0) + 1; return true;
  }
  // Front-office upgrades: they stay forever. Price in Fame for the next level: base × 1, 3, 6, 10, …
  const PERKS = [
    { id: 'money',  emoji: '📈', name: 'Marketing',     max: 10, base: 30, text: (lv) => `All money ×${(1 + 0.2 * lv).toFixed(1)}` },
    { id: 'coach',  emoji: '🧢', name: 'Coaching Clinic', max: 5, base: 40, text: (lv) => `Coaches cost ${Math.round((1 - Math.pow(0.85, lv)) * 100)}% less` },
    { id: 'boxes',  emoji: '⏰', name: 'Equipment Room', max: 6, base: 40, text: (lv) => `Free box every ${fmtTime(FREE_BOX_EVERY - lv * 20 * 60e3)}` },
    { id: 'hype',   emoji: '📣', name: 'Hype Squad',    max: 4,  base: 50, text: (lv) => `Hype lasts ${fmtTime(HYPE_LENGTH + lv * 15 * 60e3)}` },
    { id: 'away',   emoji: '🌙', name: 'Night Shift',   max: 6,  base: 40, text: (lv) => `Coaches work ${12 + 2 * lv} hours while you're away` },
    { id: 'scout',  emoji: '🔍', name: 'Scouting Team', max: 3,  base: 80, text: (lv) => `${4 + lv} athletes in a Locker Box, ${10 + lv} in a Trophy Box` },
  ];
  const PERK = Object.fromEntries(PERKS.map((p) => [p.id, p]));
  const perkLevel = (S, id) => (S.perks && S.perks[id]) || 0;
  const perkPrice = (S, id) => { const lv = perkLevel(S, id), p = PERK[id]; return lv >= p.max ? null : p.base * (lv + 1) * (lv + 2) / 2; };
  function buyPerk(S, id) {
    const p = perkPrice(S, id); if (p == null || (S.fame || 0) < p) return false;
    S.fame -= p; S.perks = S.perks || {}; S.perks[id] = perkLevel(S, id) + 1; return true;
  }
  const freeBoxEvery = (S) => FREE_BOX_EVERY - perkLevel(S, 'boxes') * 20 * 60e3;
  const hypeLength = (S) => HYPE_LENGTH + perkLevel(S, 'hype') * 15 * 60e3;
  const awayCap = (S) => AWAY_CAP + perkLevel(S, 'away') * 2 * 3600e3;

  // ── 💎 Today's deals: three athletes you can buy with gems, new every day (midnight UTC), the same for everyone ──
  const DEAL_PRICE = { common: 15, rare: 35, epic: 80, legendary: 180 };
  const dealDay = (now) => Math.floor(now / 86400e3);
  function dealsFor(day) {
    let x = (day * 2654435761) >>> 0; const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = (rarities) => { const pool = CARDS.filter((c) => rarities.includes(c.rarity) && !c.special && !c.hof); return pool[Math.floor(rnd() * pool.length)].id; };
    const out = [pick(['common', 'rare'])]; let b; do b = pick(['rare', 'epic']); while (out.includes(b)); out.push(b);
    let c; do c = pick(rnd() < 0.3 ? ['legendary'] : ['epic']); while (out.includes(c)); out.push(c);
    return out.map((id) => ({ id, price: DEAL_PRICE[CARD[id].rarity] }));
  }
  function buyDeal(S, i, now = Date.now()) {
    const day = dealDay(now), d = dealsFor(day)[i]; if (!d) return false;
    if (!S.deals || S.deals.day !== day) S.deals = { day, bought: [] };
    if (S.deals.bought.includes(i) || S.gems < d.price) return false;
    S.gems -= d.price; S.deals.bought.push(i); S.cards[d.id] = (S.cards[d.id] || 0) + 1; return true;
  }
  const dealBought = (S, i, now = Date.now()) => !!(S.deals && S.deals.day === dealDay(now) && S.deals.bought.includes(i));

  // ── Boxes ──
  const BOXES = {
    locker: { name: 'Locker Box', emoji: '🎁', cards: 4,  price: 30,  odds: { common: 68, rare: 26, epic: 5, legendary: 1 } },
    big:    { name: 'Trophy Box', emoji: '🏆', cards: 10, price: 100, odds: { common: 50, rare: 33, epic: 13, legendary: 4 } },
  };
  const FREE_BOX_EVERY = 4 * 3600e3;   // a free Locker Box every 4 hours
  const HYPE_LENGTH = 3600e3;          // 📣 Hype: double money for 1 hour…
  const HYPE_EVERY = 4 * 3600e3;       // …ready again 4 hours after you use it
  const AWAY_CAP = 12 * 3600e3;        // coaches keep earning up to 12 hours while you're away
  const WARP = { gems: 25, hours: 1 }; // ⏩ Time Warp: 1 hour of coach money now

  // ── Levels (made by tools/tune.js). Past the tuned ones they keep going forever. ──
  let DATA = root.FF_LEVELS || (typeof require === 'function' ? require('./levels.js') : null);
  if (!DATA || !Array.isArray(DATA.levels)) DATA = { levels: [], events: [], grow: 3, eventGrow: 3 };
  const TUNED = DATA.levels.length;
  const stationCount = (L) => Math.min(8, 3 + Math.floor(L / 2));
  const levelScale = (L) => Math.pow(10, Math.floor(L / 5)); // bigger numbers in bigger leagues
  // Level L past the tuned ones copies a tuned level of the same sport, with bigger goals.
  function templateOf(L, have) {
    if (L < have) return { T: L, cycles: 0 };
    const T = have - 5 + (L % 5), cycles = Math.floor((L - T) / 5);
    return { T, cycles };
  }
  const taskCache = new Map();
  function tasksFor(L) {
    if (taskCache.has(L)) return taskCache.get(L);
    if (!TUNED) return [];
    const { T, cycles } = templateOf(L, TUNED);
    const base = DATA.levels[T].tasks;
    const tasks = cycles === 0 ? base : base.map((t) => t.t === 'earn' ? { ...t, n: niceNum(t.n * levelScale(L) / levelScale(T) * Math.pow(DATA.grow, cycles)) }
      : t.t === 'level' ? { ...t, n: Math.round(t.n * (1 + 0.04 * cycles) / 5) * 5 } : t);
    taskCache.set(L, tasks);
    return tasks;
  }
  function eventGoals(E) {
    const have = DATA.events.length; if (!have) return [];
    const { T, cycles } = templateOf(E, have);
    const goals = DATA.events[T].goals.map((n) => cycles ? niceNum(n * levelScale(E) / levelScale(T) * Math.pow(DATA.eventGrow, cycles)) : n);
    for (let i = 1; i < goals.length; i++) if (goals[i] <= goals[i - 1]) goals[i] = niceNum(goals[i - 1] * 1.15);
    return goals;
  }
  // Each level (and event) has its own prices: tier[k] multiplies money maker k's prices AND profits,
  // so each new one is on a bigger scale than the last and takes over; coach[k] multiplies its coach's price.
  // tools/tune.js picks them so money makers open spread across the level, each coach some time later.
  const NO_PRICES = { tier: [1, 1, 1, 1, 1, 1, 1, 1], coach: [1, 1, 1, 1, 1, 1, 1, 1] };
  function pricesFor(B) {
    const list = B.event ? DATA.events : DATA.levels; if (!list.length) return NO_PRICES;
    const d = list[templateOf(B.L, list.length).T];
    return d && d.tier ? d : NO_PRICES;
  }
  const niceNum = (n) => { if (n < 100) return Math.floor(n); const e = Math.floor(Math.log10(n)) - 1; return Number(Math.floor(n / Math.pow(10, e)) + 'e' + e); };
  function levelInfo(L) {
    const sport = SPORTS[L % SPORTS.length];
    return { L, sport, sportIndex: L % SPORTS.length, league: leagueOf(L), n: stationCount(L), scale: levelScale(L), tasks: tasksFor(L) };
  }
  function teamName(S, L) {
    const f = S.franchise || {}; return `${f.city || 'Lakeside'} ${f.mascot || 'Lions'}`;
  }
  function stationInfo(B, k) {
    const s = STATIONS[k];
    if (s.id !== 'snacks') return s;
    if (B.event) return { ...s, emoji: '🍔', name: 'Burger Grill' };
    const sp = SPORTS[B.L % SPORTS.length]; return { ...s, emoji: sp.snack[0], name: sp.snack[1] };
  }
  const boardSport = (B) => (B.event ? null : B.L % SPORTS.length);

  // ── Money maths ──
  function cardMults(cards, sport) {
    const m = Object.fromEntries(STATIONS.map((s) => [s.id, 1])); let all = 1;
    for (const c of CARDS) {
      const lv = cardLevel((cards && cards[c.id]) || 0); if (!lv) continue;
      if (c.station) m[c.station] *= cardBoost(c, lv, sport); else all *= cardBoost(c, lv, sport);
    }
    for (const k in m) m[k] *= all;
    return m;
  }
  // Everything that multiplies money in a season: athletes, then 📈 Marketing.
  function boostMults(S, sport) {
    const m = cardMults(S.cards, sport), f = 1 + 0.2 * perkLevel(S, 'money');
    for (const k in m) m[k] *= f;
    return m;
  }
  // Money for one run of station k at level lv (without Hype).
  // (tm: the level's price tier for this money maker, see pricesFor)
  function profitAt(L, k, lv, mults, tm = 1) {
    if (lv <= 0) return 0;
    return STATIONS[k].profit * tm * levelScale(L) * lv * Math.pow(2, milestonesHit(lv)) * (mults ? mults[STATIONS[k].id] : 1);
  }
  // Price to buy n more levels from level lv.
  function costOf(L, k, lv, n, tm = 1) {
    const s = STATIONS[k], g = s.grow, first = s.cost * tm * levelScale(L) * Math.pow(g, lv);
    return first * (Math.pow(g, n) - 1) / (g - 1);
  }
  function maxAffordable(L, k, lv, coins, tm = 1) {
    const s = STATIONS[k], g = s.grow, first = s.cost * tm * levelScale(L) * Math.pow(g, lv);
    if (coins < first) return 0;
    let n = Math.floor(Math.log(coins * (g - 1) / first + 1) / Math.log(g));
    while (n > 0 && costOf(L, k, lv, n, tm) > coins * (1 + 1e-9)) n--;
    return n;
  }
  // Coaches cost more when your athletes boost that money maker, so hiring one always takes some
  // tapping and upgrading first, even late in the game with a strong roster.
  const coachCost = (L, k, mults, cm = 1) => STATIONS[k].coach * cm * levelScale(L) * (mults ? mults[STATIONS[k].id] : 1);
  // The same, for a board (using its level's or event's prices).
  const bProfit = (B, k, lv, mults) => profitAt(B.L, k, lv, mults, pricesFor(B).tier[k]);
  const bCost = (B, k, lv, n) => costOf(B.L, k, lv, n, pricesFor(B).tier[k]);
  const bCoach = (S, B, k) => coachCost(B.L, k, cardMults(S.cards, boardSport(B)), pricesFor(B).coach[k]) * Math.pow(0.85, perkLevel(S, 'coach'));

  // ── Saves ──
  function newBoard(L, event) {
    const B = { L, coins: 0, earned: 0, claimed: [],
      stations: Array.from({ length: event ? Math.max(4, stationCount(L)) : stationCount(L) }, (_, k) => ({ lv: k === 0 ? 1 : 0, prog: 0, run: false, coach: false })) };
    if (event) B.event = true;
    return B;
  }
  function newGame(now = Date.now()) {
    return { v: 2, level: 0, main: newBoard(0), event: null, gems: 10, trophies: 0, cards: {}, boxes: { locker: 1, big: 0 },
      freeBoxAt: now + FREE_BOX_EVERY, hypeUntil: 0, hypeReadyAt: 0, last: now, lifetime: 0, opened: 0, buy: 1, created: now,
      franchise: { city: CITIES[Math.floor(Math.random() * CITIES.length)], mascot: MASCOTS[Math.floor(Math.random() * MASCOTS.length)], named: false },
      eventsPlayed: 0, eventTiers: 0, saved: 0, fame: 0, perks: {}, deals: null };
  }
  // Older saves (version 1 had one board right in the save).
  function migrate(S) {
    if (!S || typeof S !== 'object') return null;
    if (S.v === 2) { if (S.fame == null) S.fame = 0; if (!S.perks) S.perks = {}; return S; }
    if (S.v === 1 && Array.isArray(S.stations)) {
      const N = newGame(S.created || Date.now());
      const main = { L: S.level, coins: S.coins, earned: S.earned, claimed: S.claimed || [], stations: S.stations };
      const cards = {}; // the old staff cards become gems: 5 each
      const oldCopies = Object.values(S.cards || {}).reduce((a, b) => a + b, 0);
      return { ...N, level: S.level, main, gems: (S.gems || 0) + oldCopies * 5, trophies: S.trophies || 0, cards, boxes: S.boxes || N.boxes,
        freeBoxAt: S.freeBoxAt || N.freeBoxAt, hypeUntil: S.hypeUntil || 0, hypeReadyAt: S.hypeReadyAt || 0, last: S.last || Date.now(),
        lifetime: S.lifetime || 0, opened: S.opened || 0, buy: S.buy || 1, champion: undefined };
    }
    return null;
  }
  // Which save is further along (for choosing between this device and the account).
  const progressScore = (S) => [S.level || 0, (S.main && S.main.claimed || []).filter(Boolean).length, S.lifetime || 0];
  function further(a, b) { const x = progressScore(a), y = progressScore(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b; return (a.saved || 0) >= (b.saved || 0) ? a : b; }

  // Run the clock forward dt ms on one board. Coached stations loop; a tapped station finishes its one run.
  // Returns coins earned and which stations finished a run (for the little "+🪙" pops).
  function advanceBoard(S, B, dt, now) {
    const mults = boostMults(S, boardSport(B));
    let earned = 0; const done = [];
    // Split at the moment Hype runs out so the double money stops on time.
    const hypeLeft = Math.max(0, Math.min(dt, S.hypeUntil - (now - dt)));
    const parts = hypeLeft > 0 && hypeLeft < dt ? [[hypeLeft, 2], [dt - hypeLeft, 1]] : [[dt, hypeLeft > 0 ? 2 : 1]];
    for (const [ms, hype] of parts) {
      B.stations.forEach((st, k) => {
        if (st.lv <= 0 || (!st.coach && !st.run)) return;
        const t = STATIONS[k].time * 1000, p = bProfit(B, k, st.lv, mults) * hype;
        st.prog += ms / t;
        if (st.coach) {
          const runs = Math.floor(st.prog); st.prog -= runs; st.run = true;
          if (runs > 0) { earned += runs * p; done.push(k); }
        } else if (st.prog >= 1) { earned += p; st.prog = 0; st.run = false; done.push(k); }
      });
    }
    B.coins += earned; B.earned += earned;
    return { coins: earned, done };
  }
  function advance(S, dt, now = Date.now()) {
    if (dt <= 0) return { coins: 0, done: [], event: { coins: 0, done: [] } };
    const r = advanceBoard(S, S.main, dt, now);
    S.lifetime += r.coins;
    // The event board only runs while its event is on.
    if (S.event && S.event.board) {
      const end = S.event.endsAt, from = now - dt;
      const evDt = Math.max(0, Math.min(now, end) - from);
      r.event = evDt > 0 ? advanceBoard(S, S.event.board, evDt, Math.min(now, end)) : { coins: 0, done: [] };
    } else r.event = { coins: 0, done: [] };
    return r;
  }
  // Coins per second from coached stations (what a board earns while you're away).
  function awayRate(S, B) {
    const mults = boostMults(S, boardSport(B));
    return B.stations.reduce((sum, st, k) => sum + (st.coach && st.lv > 0 ? bProfit(B, k, st.lv, mults) / STATIONS[k].time : 0), 0);
  }

  function tap(B, k) { const st = B.stations[k]; if (st.lv > 0 && !st.coach && !st.run) { st.run = true; st.prog = 0; return true; } return false; }
  function buyCount(S, B, k) {
    const st = B.stations[k], mode = S.buy;
    if (st.lv === 0) return 1;
    if (mode === 'max') return Math.max(1, maxAffordable(B.L, k, st.lv, B.coins, pricesFor(B).tier[k]));
    if (mode === 'next') return nextMilestone(st.lv) - st.lv;
    return mode;
  }
  function buy(S, B, k, n = buyCount(S, B, k)) {
    const st = B.stations[k], c = bCost(B, k, st.lv, n);
    if (B.coins < c * (1 - 1e-9)) return false;
    B.coins = Math.max(0, B.coins - c); st.lv += n; return true;
  }
  function hire(S, B, k) {
    const st = B.stations[k], c = bCoach(S, B, k);
    if (st.lv <= 0 || st.coach || B.coins < c) return false;
    B.coins -= c; st.coach = true; st.run = true; return true;
  }

  // ── Season tasks ──
  // { t:'earn', n } · { t:'open', s } · { t:'coach', s } · { t:'level', s, n }
  function taskProgress(B, task) {
    const st = B.stations[task.s];
    switch (task.t) {
      case 'earn': return Math.min(1, B.earned / task.n);
      case 'open': return st && st.lv > 0 ? 1 : 0;
      case 'coach': return st && st.coach ? 1 : 0;
      case 'level': return st ? Math.min(1, st.lv / task.n) : 0;
    }
    return 0;
  }
  const taskDone = (B, task) => taskProgress(B, task) >= 1;
  // The tasks on screen: the first 3 not yet claimed.
  function visibleTasks(S) {
    const tasks = tasksFor(S.level), out = [];
    for (let i = 0; i < tasks.length && out.length < 3; i++) if (!S.main.claimed[i]) out.push(i);
    return out;
  }
  const taskReward = (L, i) => ({ gems: 3 + Math.floor(Math.min(L, 80) / 2), box: i % 3 === 2 ? 'locker' : null });
  const levelReward = (L) => ({ gems: 15 + 3 * Math.min(L, 80), box: 'big', trophies: 1, fame: 10 + 2 * Math.min(L, 80) });
  function claimTask(S, i) {
    const task = tasksFor(S.level)[i];
    if (!task || S.main.claimed[i] || !taskDone(S.main, task) || !visibleTasks(S).includes(i)) return null;
    S.main.claimed[i] = true;
    const r = taskReward(S.level, i);
    S.gems += r.gems; if (r.box) S.boxes[r.box] = (S.boxes[r.box] || 0) + 1;
    return r;
  }
  const levelComplete = (S) => { const t = tasksFor(S.level); return t.length > 0 && t.every((_, i) => S.main.claimed[i]); };
  function nextLevel(S) {
    if (!levelComplete(S)) return null;
    const r = levelReward(S.level);
    S.gems += r.gems; S.boxes[r.box] = (S.boxes[r.box] || 0) + 1; S.trophies += r.trophies; S.fame = (S.fame || 0) + r.fame;
    S.level++; S.main = newBoard(S.level);
    return r;
  }
  // Seasons won in each sport so far (for the franchise screen).
  function seasonsBySport(S) { return SPORTS.map((_, i) => (S.level > i ? Math.floor((S.level - 1 - i) / 5) + 1 : 0)); }

  // ── Events ──
  const eventSlot = (now) => Math.floor((now - EVENT_EPOCH) / EVENT_LENGTH);
  function eventInfo(slot) {
    const def = EVENTS[((slot % EVENTS.length) + EVENTS.length) % EVENTS.length];
    return { slot, def, startsAt: EVENT_EPOCH + slot * EVENT_LENGTH, endsAt: EVENT_EPOCH + (slot + 1) * EVENT_LENGTH };
  }
  // Prize for reaching event tier i (0-based). Event athlete copies at tiers 5, 10 and 15.
  // Prize for reaching event tier i (0-based): gems every tier, boxes along the way, the event's star at 10, 20 and 30.
  function eventReward(E, i) {
    const r = { gems: 3 + Math.floor(Math.min(E, 80) / 5) + Math.floor(i / 3), box: null, star: 0, fame: 0 };
    if (i % 5 === 4) r.fame = 5 + Math.floor(Math.min(E, 80) / 4) + 2 * Math.floor(i / 5); // 🌟 every 5th prize
    if (i === 9 || i === 19) r.star = 1;
    if (i === 29) r.star = 2;
    if ([2, 6, 12, 16, 22, 26].includes(i)) r.box = 'locker';
    if ([14, 24, 28].includes(i)) r.box = 'big';
    return r;
  }
  // For the event leaderboard: prizes won, plus how far to the next (everyone's goals are sized to their level, so this is fair).
  function eventScore(S) {
    const ev = S.event; if (!ev) return 0;
    const goals = eventGoals(ev.E), prev = goals[ev.tier - 1] || 0, next = goals[ev.tier];
    return ev.tier + (next ? Math.max(0, Math.min(0.999, (ev.board.earned - prev) / (next - prev))) : 0);
  }
  // Start this slot's event (with goals sized to how far the player is) when it's a new one.
  // Returns the prizes the old event still owed (tiers reached but not yet given), if any.
  function ensureEvent(S, now = Date.now()) {
    const info = eventInfo(eventSlot(now));
    if (S.event && S.event.slot === info.slot) return null;
    let owed = null;
    if (S.event && S.event.board) owed = grantEventTiers(S);
    const E = Math.max(0, S.level - 1);
    S.event = { slot: info.slot, id: info.def.id, endsAt: info.endsAt, E, tier: 0, board: newBoard(E, true) };
    if (owed && owed.length) return owed;
    return null;
  }
  function eventTierProgress(S) {
    const ev = S.event; if (!ev) return null;
    const goals = eventGoals(ev.E), reached = goals.filter((g) => ev.board.earned >= g).length;
    return { goals, reached, given: ev.tier, next: goals[reached] || null };
  }
  // Give every tier reached and not yet given. Returns [{ i, reward }].
  function grantEventTiers(S) {
    const ev = S.event; if (!ev) return [];
    const goals = eventGoals(ev.E), out = [];
    while (ev.tier < goals.length && ev.board.earned >= goals[ev.tier]) {
      const i = ev.tier, r = eventReward(ev.E, i);
      S.gems += r.gems; if (r.box) S.boxes[r.box] = (S.boxes[r.box] || 0) + 1; if (r.fame) S.fame = (S.fame || 0) + r.fame;
      if (r.star) S.cards['ev-' + ev.id] = (S.cards['ev-' + ev.id] || 0) + r.star;
      ev.tier++; S.eventTiers = (S.eventTiers || 0) + 1;
      if (i === 0) S.eventsPlayed = (S.eventsPlayed || 0) + 1;
      out.push({ i, reward: r });
    }
    return out;
  }

  // ── Boxes, Hype, Time Warp ──
  function rollCards(kind, rnd = Math.random, extra = 0) {
    const box = BOXES[kind], out = [];
    for (let i = 0; i < box.cards + extra; i++) {
      let r = rnd() * 100, rarity = 'common';
      for (const [name, w] of Object.entries(box.odds)) { if (r < w) { rarity = name; break; } r -= w; }
      const pool = CARDS.filter((c) => c.rarity === rarity && !c.special && !c.hof);
      out.push(pool[Math.floor(rnd() * pool.length)].id);
    }
    return out;
  }
  function openBox(S, kind, rnd) {
    if (!(S.boxes[kind] > 0)) return null;
    S.boxes[kind]--; S.opened++;
    const ids = rollCards(kind, rnd, perkLevel(S, 'scout'));
    return ids.map((id) => {
      const before = cardLevel(S.cards[id] || 0);
      S.cards[id] = (S.cards[id] || 0) + 1;
      const after = cardLevel(S.cards[id]);
      return { id, isNew: before === 0, levelUp: after > before && before > 0, level: after };
    });
  }
  function buyBox(S, kind) { const p = BOXES[kind].price; if (S.gems < p) return false; S.gems -= p; S.boxes[kind] = (S.boxes[kind] || 0) + 1; return true; }
  function claimFreeBox(S, now = Date.now()) { if (now < S.freeBoxAt) return false; S.boxes.locker = (S.boxes.locker || 0) + 1; S.freeBoxAt = now + freeBoxEvery(S); return true; }
  function startHype(S, now = Date.now()) { if (now < S.hypeReadyAt) return false; S.hypeUntil = now + hypeLength(S); S.hypeReadyAt = now + HYPE_EVERY; return true; }
  function timeWarp(S, B, now = Date.now()) {
    if (S.gems < WARP.gems) return null;
    const rate = awayRate(S, B); if (rate <= 0) return null;
    S.gems -= WARP.gems; const c = rate * WARP.hours * 3600 * (now < S.hypeUntil ? 2 : 1);
    B.coins += c; B.earned += c; if (!B.event) S.lifetime += c; return c;
  }
  const athletesOwned = (S) => CARDS.filter((c) => (S.cards[c.id] || 0) > 0).length;

  // ── Numbers: 1.2K, 3.4M, 5.6B, 7.8T, 9AA … ──
  // After T come letter pairs: AA, AB, … AZ, BA, … (each one ×1000), all the way to ZZ.
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const UNITS = ['', 'K', 'M', 'B', 'T'];
  for (const x of A) for (const y of A) UNITS.push(x + y);
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : String(Math.floor(n));
    const u = Math.floor(Math.log10(n) / 3); if (u >= UNITS.length) return n.toExponential(2).replace('+', '');
    const v = n / Math.pow(1000, u) * (1 + 1e-12); // (so 2.3 doesn't show as 2.29)
    return (v >= 100 ? Math.floor(v) : v >= 10 ? (Math.floor(v * 10) / 10) : (Math.floor(v * 100) / 100)) + UNITS[u];
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60); if (m < 60) return m + 'm ' + String(s % 60).padStart(2, '0') + 's';
    const h = Math.floor(m / 60); if (h < 48) return h + 'h ' + String(m % 60).padStart(2, '0') + 'm';
    return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
  }

  const FF = { SPORTS, LEAGUES, CITIES, MASCOTS, STATIONS, MILESTONES, RARITY, CARDS, CARD, CARD_LEVELS, BOXES, EVENTS, EVENT_LENGTH, EVENT_TIERS,
    FREE_BOX_EVERY, HYPE_LENGTH, HYPE_EVERY, AWAY_CAP, WARP, TUNED,
    leagueOf, milestonesHit, nextMilestone, cardLevel, cardCopiesForNext, cardBoost, cardMults, stationCount, levelScale, levelInfo, tasksFor, eventGoals,
    teamName, stationInfo, boardSport, profitAt, costOf, maxAffordable, coachCost, pricesFor, bProfit, bCost, bCoach, newBoard, newGame, migrate, further, progressScore,
    advance, advanceBoard, awayRate, tap, buyCount, buy, hire, taskProgress, taskDone, visibleTasks, taskReward, levelReward, claimTask,
    levelComplete, nextLevel, seasonsBySport, eventSlot, eventInfo, eventReward, eventScore, ensureEvent, eventTierProgress, grantEventTiers,
    SCOUT, scoutPrice, canScout, scout, PERKS, PERK, perkLevel, perkPrice, buyPerk, freeBoxEvery, hypeLength, awayCap, boostMults,
    DEAL_PRICE, dealDay, dealsFor, buyDeal, dealBought,
    rollCards, openBox, buyBox, claimFreeBox, startHype, timeWarp, athletesOwned, niceNum, fmt, fmtTime };
  if (typeof module === 'object' && module.exports) module.exports = FF; else root.FF = FF;
})(typeof window !== 'undefined' ? window : globalThis);
