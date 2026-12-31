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

  // ── The 8 places for money makers. Every level uses the first n of them (more in later levels); what's in each, see KINDS. ──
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
  // ── Kinds of money maker. The 8 above are places in the line-up (what things cost and earn); each place has its own kinds,
  //    which take turns from season to season and event to event. The first kind of each place is there from the start, the
  //    others join on the way, one every 2 levels from level 6 to 52 (`from`: the level, 0-based), each with its own athletes, who can't be found any sooner.
  //    pace: how long a run takes; it earns as much more, so every kind of a place is worth the same over time. ──
  const KINDS = STATIONS.map((s) => [{ id: s.id, emoji: s.emoji, name: s.name, from: 0, pace: 1 }]);
  const NEW_KINDS = [ // in the order they join: [place, id, emoji, name, pace, from]
    [1, 'lemonade', '🍋', 'Lemonade Cart', 0.7, 5],   [3, 'funrun', '🏃', 'Fun Run', 1.5, 7],          [0, 'parking', '🅿️', 'Parking Lot', 2, 9],
    [6, 'radio', '📻', 'Radio Show', 0.5, 11],        [4, 'scoreboard', '📊', 'Scoreboard Ads', 0.5, 13], [2, 'cards', '🃏', 'Trading Cards', 0.5, 15],
    [7, 'movie', '🎬', 'Movie Deal', 1.5, 17],        [5, 'diner', '🍽️', 'Stadium Diner', 0.5, 19],      [1, 'icecream', '🍦', 'Ice Cream Truck', 1.5, 21],
    [3, 'fanclub', '🙌', 'Fan Club', 0.7, 23],        [0, 'fingers', '☝️', 'Foam Fingers', 1.5, 25],     [6, 'podcast', '🎙️', 'Podcast Studio', 0.7, 27],
    [4, 'bus', '🚌', 'Team Bus Tour', 1.5, 29],       [2, 'photo', '📸', 'Photo Booth', 0.7, 31],        [7, 'park', '🎢', 'Theme Park', 0.5, 33],
    [5, 'hotel', '🏨', 'Team Hotel', 1.5, 35],        [1, 'candy', '🍭', 'Cotton Candy', 0.5, 37],       [3, 'halftime', '🎆', 'Halftime Show', 2, 39],
    [0, 'paint', '🎨', 'Face Painting', 3, 41],       [6, 'game', '🎮', 'Video Game', 1.5, 43],          [4, 'sneakers', '👟', 'Sneaker Deal', 0.7, 45],
    [2, 'plush', '🧸', 'Mascot Plush', 1.5, 47],      [7, 'moon', '🌙', 'Moon Stadium', 2, 49],          [5, 'tours', '🚁', 'Helicopter Tours', 0.7, 51],
  ];
  for (const [k, id, emoji, name, pace, from] of NEW_KINDS) KINDS[k].push({ id, emoji, name, pace, from });
  const KIND = Object.fromEntries(KINDS.flatMap((list, k) => list.map((x) => [x.id, { ...x, place: k }])));
  // The line-up of season L: kinds that have joined take turns, each place at its own point in the round, never the same one
  // twice running. A new one plays in the season it joins.
  const lineups = [];
  function lineup(L) {
    for (let l = lineups.length; l <= L; l++) lineups.push(KINDS.map((list, k) => {
      const have = k < stationCount(l) ? list.filter((x) => x.from <= l) : [list[0]], fresh = l > 0 && have.find((x) => x.from === l);
      let i = (l + k) % have.length; if (have.length > 1 && l > 0 && have[i].id === lineups[l - 1][k]) i = (i + 1) % have.length;
      return (fresh || have[i]).id;
    }));
    return lineups[L];
  }
  // An event's line-up: the kinds the player has, taking turns from event to event (not the same ones as the season's).
  const eventLineup = (slot, level) => KINDS.map((list, k) => { const have = list.filter((x) => x.from <= level); return have[(((slot + k * 2) % have.length) + have.length) % have.length].id; });
  const itemsOf = (B) => B.items || (B.event ? KINDS.map((x) => x[0].id) : lineup(B.L));
  const itemOf = (B, k) => KIND[itemsOf(B)[k]];
  // Seconds a run takes (with S: sped up by ⚡ speedsters and Fast Lanes; speed: boardSpeeds(S, B), if you have it already).
  const runTime = (B, k, S, speed) => STATIONS[k].time * itemOf(B, k).pace / ((speed || (S ? boardSpeeds(S, B) : null) || [])[k] || 1);
  const joining = (L) => Object.values(KIND).filter((x) => x.from === L && L > 0);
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
  // Real stars, shown by first initial and last name with their team (trades happen: check them about once a year).
  // [name, team, team color, number color, jersey number, position, rarity, place]: the bigger the star, the rarer. Each money
  // maker (place 0–7) has two athletes of every sport here and the same mix: 2 epic, 4 rare, 4 common (the test checks).
  // The 9th of each sport is its all-time legend, the 18th a 🌟 Hall of Famer: both boost everything (Hall of Famers only from
  // scouting with Fame, never in boxes). Teams are as of Dec 2026. An athlete's id is its place in the list: never reorder.
  const ROSTER = {
    baseball: [['F. Lindor', 'NYM', '#002D72', '#FF5910', 12, 'Shortstop', 'common', 0], ['B. Harper', 'PHI', '#E81828', '#fff', 3, 'First Base', 'rare', 4], ['P. Skenes', 'PIT', '#27251F', '#FDB827', 30, 'Pitcher', 'rare', 2],
      ['M. Betts', 'LAD', '#005A9C', '#fff', 50, 'Shortstop', 'rare', 3], ['J. Soto', 'NYM', '#002D72', '#FF5910', 22, 'Right Field', 'epic', 0], ['B. Witt Jr.', 'KC', '#004687', '#BD9B60', 7, 'Shortstop', 'rare', 5],
      ['A. Judge', 'NYY', '#0C2340', '#fff', 99, 'Right Field', 'epic', 1], ['S. Ohtani', 'LAD', '#005A9C', '#fff', 17, 'Pitcher & Hitter', 'epic', 7], ['B. Ruth', 'NYY', '#0C2340', '#fff', 3, 'Legend'],
      ['J. Rodríguez', 'SEA', '#0C2C56', '#C4CED4', 44, 'Center Field', 'common', 6], ['C. Raleigh', 'SEA', '#0C2C56', '#C4CED4', 29, 'Catcher', 'common', 1], ['G. Henderson', 'BAL', '#DF4601', '#000', 2, 'Shortstop', 'common', 2],
      ['R. Acuña Jr.', 'ATL', '#13274F', '#fff', 13, 'Right Field', 'common', 3], ['F. Freeman', 'LAD', '#005A9C', '#fff', 5, 'First Base', 'common', 4], ['Y. Álvarez', 'HOU', '#002D62', '#EB6E1F', 44, 'Designated Hitter', 'common', 5],
      ['T. Skubal', 'NYM', '#002D72', '#FF5910', 29, 'Pitcher', 'rare', 6], ['V. Guerrero Jr.', 'TOR', '#134A8E', '#fff', 27, 'First Base', 'rare', 7], ['H. Aaron', 'ATL', '#13274F', '#fff', 44, 'Hall of Famer']],
    soccer: [['J. Bellingham', 'Real Madrid', '#FFFFFF', '#00529F', 5, 'Midfielder', 'rare', 6], ['M. Salah', 'Trabzonspor', '#7B1734', '#7FC4E8', 10, 'Winger', 'rare', 1], ['C. Pulisic', 'AC Milan', '#FB090B', '#000', 11, 'Winger', 'common', 7],
      ['E. Haaland', 'Man City', '#6CABDD', '#1C2C5B', 9, 'Striker', 'rare', 4], ['L. Yamal', 'Barcelona', '#A50044', '#EDBB00', 10, 'Winger', 'epic', 4], ['V. Júnior', 'Real Madrid', '#FFFFFF', '#00529F', 7, 'Winger', 'rare', 5],
      ['K. Mbappé', 'Real Madrid', '#FFFFFF', '#00529F', 10, 'Striker', 'epic', 0], ['L. Messi', 'Inter Miami', '#F7B5CD', '#231F20', 10, 'Forward', 'epic', 2], ['D. Maradona', 'Napoli', '#12A0D7', '#fff', 10, 'Legend'],
      ['B. Saka', 'Arsenal', '#EF0107', '#fff', 7, 'Winger', 'common', 0], ['P. Foden', 'Man City', '#6CABDD', '#1C2C5B', 47, 'Midfielder', 'common', 1], ['S. Wilson', 'Portland Thorns', '#971D1F', '#fff', 9, 'Forward', 'common', 5],
      ['H. Kane', 'Bayern', '#DC052D', '#fff', 9, 'Striker', 'rare', 3], ['Pedri', 'Barcelona', '#A50044', '#EDBB00', 8, 'Midfielder', 'common', 6], ['K. De Bruyne', 'Napoli', '#12A0D7', '#fff', 11, 'Midfielder', 'rare', 2],
      ['C. Ronaldo', 'Al Nassr', '#FCD116', '#002F87', 7, 'Forward', 'epic', 3], ['A. Putellas', 'London City', '#0B1F3A', '#fff', 11, 'Midfielder', 'rare', 7], ['Pelé', 'Santos', '#FFFFFF', '#000', 10, 'Hall of Famer']],
    basketball: [['J. Tatum', 'BOS', '#007A33', '#fff', 0, 'Forward', 'rare', 0], ['A. Edwards', 'MIN', '#0C2340', '#78BE20', 5, 'Guard', 'common', 1], ['V. Wembanyama', 'SAS', '#C4CED4', '#000', 1, 'Center', 'epic', 2],
      ['N. Jokić', 'DEN', '#0E2240', '#FEC524', 15, 'Center', 'epic', 5], ['G. Antetokounmpo', 'MIA', '#98002E', '#fff', 7, 'Forward', 'rare', 1], ['L. Dončić', 'LAL', '#552583', '#FDB927', 77, 'Guard', 'rare', 3],
      ['L. James', 'PHI', '#006BB6', '#fff', 23, 'Forward', 'epic', 6], ['S. Curry', 'GSW', '#1D428A', '#FFC72C', 30, 'Point Guard', 'epic', 7], ['M. Jordan', 'CHI', '#CE1141', '#fff', 23, 'Legend'],
      ['D. Booker', 'PHX', '#1D1160', '#E56020', 1, 'Guard', 'common', 0], ['J. Brunson', 'NYK', '#006BB6', '#F58426', 11, 'Guard', 'common', 4], ['A. Davis', 'WAS', '#002B5C', '#fff', 23, 'Forward', 'common', 2],
      ['J. Embiid', 'PHI', '#006BB6', '#fff', 21, 'Center', 'common', 4], ['C. Clark', 'IND Fever', '#002D62', '#E03A3E', 22, 'Guard', 'rare', 3], ['A. Wilson', 'LV Aces', '#000000', '#C4CED4', 22, 'Forward', 'rare', 5],
      ['S. Gilgeous-Alexander', 'OKC', '#007AC1', '#fff', 2, 'Guard', 'rare', 6], ['K. Durant', 'HOU', '#CE1141', '#fff', 7, 'Forward', 'rare', 7], ['K. Abdul-Jabbar', 'LAL', '#552583', '#FDB927', 33, 'Hall of Famer']],
    football: [['S. Barkley', 'PHI', '#004C54', '#fff', 26, 'Running Back', 'rare', 0], ['J. Chase', 'CIN', '#FB4F14', '#000', 1, 'Wide Receiver', 'rare', 1], ['M. Garrett', 'LAR', '#003594', '#FFD100', 95, 'Defensive End', 'rare', 2],
      ['L. Jackson', 'BAL', '#241773', '#fff', 8, 'Quarterback', 'epic', 5], ['J. Jefferson', 'MIN', '#4F2683', '#FFC62F', 18, 'Wide Receiver', 'rare', 7], ['T. Kelce', 'KC', '#E31837', '#FFB81C', 87, 'Tight End', 'rare', 5],
      ['J. Allen', 'BUF', '#00338D', '#fff', 17, 'Quarterback', 'epic', 6], ['P. Mahomes', 'KC', '#E31837', '#FFB81C', 15, 'Quarterback', 'epic', 4], ['T. Brady', 'NE', '#002244', '#fff', 12, 'Legend'],
      ['C. McCaffrey', 'SF', '#AA0000', '#B3995D', 23, 'Running Back', 'common', 0], ['J. Smith-Njigba', 'SEA', '#002244', '#69BE28', 11, 'Wide Receiver', 'common', 1], ['D. Henry', 'BAL', '#241773', '#fff', 22, 'Running Back', 'common', 2],
      ['J. Burrow', 'CIN', '#FB4F14', '#000', 9, 'Quarterback', 'rare', 6], ['C. Lamb', 'DAL', '#041E42', '#fff', 88, 'Wide Receiver', 'common', 4], ['T. Watt', 'PIT', '#101820', '#FFB612', 90, 'Linebacker', 'common', 3],
      ['J. Hurts', 'PHI', '#004C54', '#fff', 1, 'Quarterback', 'common', 3], ['J. Daniels', 'WAS', '#5A1414', '#FFB612', 5, 'Quarterback', 'common', 7], ['J. Rice', 'SF', '#AA0000', '#B3995D', 80, 'Hall of Famer']],
    hockey: [['L. Draisaitl', 'EDM', '#041E42', '#FF4C00', 29, 'Center', 'rare', 0], ['N. Kucherov', 'TBL', '#002868', '#fff', 86, 'Right Wing', 'rare', 1], ['I. Shesterkin', 'NYR', '#0038A8', '#fff', 31, 'Goalie', 'common', 6],
      ['N. MacKinnon', 'COL', '#6F263D', '#A2AAAD', 29, 'Center', 'rare', 2], ['A. Matthews', 'TOR', '#00205B', '#fff', 34, 'Center', 'rare', 4], ['C. Makar', 'COL', '#6F263D', '#A2AAAD', 8, 'Defense', 'rare', 0],
      ['A. Ovechkin', 'WSH', '#C8102E', '#fff', 8, 'Left Wing', 'epic', 3], ['C. McDavid', 'EDM', '#041E42', '#FF4C00', 97, 'Center', 'epic', 1], ['W. Gretzky', 'EDM', '#041E42', '#FF4C00', 99, 'Legend'],
      ['D. Pastrňák', 'BOS', '#000000', '#FFB81C', 88, 'Right Wing', 'common', 7], ['J. Hughes', 'NJD', '#CE1126', '#fff', 86, 'Center', 'common', 5], ['K. Kaprizov', 'MIN', '#154734', '#fff', 97, 'Left Wing', 'common', 2],
      ['Q. Hughes', 'MIN', '#154734', '#fff', 43, 'Defense', 'common', 3], ['S. Crosby', 'PIT', '#000000', '#FCB514', 87, 'Center', 'rare', 4], ['A. Vasilevskiy', 'TBL', '#002868', '#fff', 88, 'Goalie', 'common', 5],
      ['M. Marner', 'VGK', '#B4975A', '#333F42', 93, 'Right Wing', 'common', 6], ['C. Bedard', 'CHI', '#CF0A2C', '#fff', 98, 'Center', 'common', 7], ['B. Orr', 'BOS', '#000000', '#FFB81C', 4, 'Hall of Famer']],
  };
  // All-time greats: three sets, each with one athlete per sport for one new kind of money maker in every place
  // (1 epic, 2 rare, 2 common for each), then a legend (boosts everything). They can be found from the season their money maker joins. Saves hold the ids: only add at the end.
  const GREATS = {
    baseball: [
      [['O. Smith', 'STL', '#C41E3A', '#fff', 1, 'Shortstop', 'common', 0], ['T. Gwynn', 'SD', '#2F241D', '#FFC425', 19, 'Right Field', 'common', 7], ['R. Johnson', 'ARI', '#A71930', '#E3D4AD', 51, 'Pitcher', 'rare', 2],
        ['C. Ripken Jr.', 'BAL', '#DF4601', '#000', 8, 'Shortstop', 'rare', 6], ['G. Maddux', 'ATL', '#13274F', '#fff', 31, 'Pitcher', 'common', 4], ['I. Suzuki', 'SEA', '#0C2C56', '#C4CED4', 51, 'Right Field', 'epic', 1],
        ['K. Griffey Jr.', 'SEA', '#0C2C56', '#C4CED4', 24, 'Center Field', 'epic', 3], ['R. Clemente', 'PIT', '#27251F', '#FDB827', 21, 'Right Field', 'rare', 5], ['W. Mays', 'SF', '#FD5A1E', '#27251F', 24, 'Legend']],
      [['W. Boggs', 'BOS', '#BD3039', '#fff', 26, 'Third Base', 'common', 0], ['R. Henderson', 'OAK', '#003831', '#EFB21E', 24, 'Left Field', 'rare', 1], ['N. Ryan', 'TEX', '#003278', '#fff', 34, 'Pitcher', 'epic', 4],
        ['C. Jones', 'ATL', '#13274F', '#fff', 10, 'Third Base', 'common', 6], ['M. Piazza', 'NYM', '#002D72', '#FF5910', 31, 'Catcher', 'common', 2], ['P. Martínez', 'BOS', '#BD3039', '#fff', 45, 'Pitcher', 'rare', 5],
        ['S. Koufax', 'LAD', '#005A9C', '#fff', 32, 'Pitcher', 'rare', 3], ['M. Mantle', 'NYY', '#0C2340', '#fff', 7, 'Center Field', 'epic', 7], ['J. Robinson', 'LAD', '#005A9C', '#fff', 42, 'Legend']],
      [['F. Valenzuela', 'LAD', '#005A9C', '#fff', 34, 'Pitcher', 'common', 4], ['I. Rodríguez', 'TEX', '#003278', '#fff', 7, 'Catcher', 'rare', 0], ['C. Biggio', 'HOU', '#002D62', '#EB6E1F', 7, 'Second Base', 'common', 6],
        ['T. Glavine', 'ATL', '#13274F', '#fff', 47, 'Pitcher', 'common', 3], ['F. Thomas', 'CHW', '#27251F', '#C4CED4', 35, 'First Base', 'rare', 2], ['J. Bench', 'CIN', '#C6011F', '#fff', 5, 'Catcher', 'rare', 5],
        ['A. Pujols', 'STL', '#C41E3A', '#fff', 5, 'First Base', 'epic', 1], ['T. Williams', 'BOS', '#BD3039', '#fff', 9, 'Left Field', 'epic', 7], ['L. Gehrig', 'NYY', '#0C2340', '#fff', 4, 'Legend']],
    ],
    soccer: [
      [['L. Donovan', 'LA Galaxy', '#00245D', '#FFD200', 10, 'Forward', 'common', 2], ['P. Čech', 'Chelsea', '#034694', '#fff', 1, 'Goalkeeper', 'common', 1], ['Xavi', 'Barcelona', '#A50044', '#EDBB00', 6, 'Midfielder', 'rare', 0],
        ['A. Iniesta', 'Barcelona', '#A50044', '#EDBB00', 8, 'Midfielder', 'rare', 3], ['D. Beckham', 'Man United', '#DA291C', '#fff', 7, 'Midfielder', 'epic', 4], ['R. Carlos', 'Real Madrid', '#FFFFFF', '#00529F', 3, 'Defender', 'common', 5],
        ['T. Henry', 'Arsenal', '#EF0107', '#fff', 14, 'Striker', 'rare', 6], ['Ronaldinho', 'Barcelona', '#A50044', '#EDBB00', 10, 'Forward', 'epic', 7], ['J. Cruyff', 'Ajax', '#D2122E', '#fff', 14, 'Legend']],
      [['T. Howard', 'Everton', '#003399', '#fff', 24, 'Goalkeeper', 'common', 7], ['C. Dempsey', 'Fulham', '#FFFFFF', '#000', 23, 'Forward', 'common', 1], ['F. Lampard', 'Chelsea', '#034694', '#fff', 8, 'Midfielder', 'common', 6],
        ['S. Gerrard', 'Liverpool', '#C8102E', '#fff', 8, 'Midfielder', 'epic', 3], ['D. Drogba', 'Chelsea', '#034694', '#fff', 11, 'Striker', 'rare', 4], ['P. Maldini', 'AC Milan', '#FB090B', '#000', 3, 'Defender', 'rare', 0],
        ['G. Buffon', 'Juventus', '#000000', '#fff', 1, 'Goalkeeper', 'rare', 2], ['A. Wambach', 'USA', '#0A3161', '#fff', 20, 'Forward', 'epic', 5], ['F. Beckenbauer', 'Bayern', '#DC052D', '#fff', 5, 'Legend']],
      [['A. Shearer', 'Newcastle', '#241F20', '#fff', 9, 'Striker', 'common', 0], ['A. Cole', 'Chelsea', '#034694', '#fff', 3, 'Defender', 'common', 3], ['X. Alonso', 'Real Madrid', '#FFFFFF', '#00529F', 14, 'Midfielder', 'common', 7],
        ['I. Casillas', 'Real Madrid', '#FFFFFF', '#00529F', 1, 'Goalkeeper', 'epic', 2], ['L. Figo', 'Real Madrid', '#FFFFFF', '#00529F', 10, 'Winger', 'rare', 6], ['A. Pirlo', 'Juventus', '#000000', '#fff', 21, 'Midfielder', 'rare', 5],
        ['W. Rooney', 'Man United', '#DA291C', '#fff', 10, 'Forward', 'epic', 4], ['C. Lloyd', 'USA', '#0A3161', '#fff', 10, 'Midfielder', 'rare', 1], ['Eusébio', 'Portugal', '#DA291C', '#fff', 13, 'Legend']],
    ],
    basketball: [
      [['V. Carter', 'TOR', '#753BBD', '#fff', 15, 'Guard', 'common', 6], ['T. Parker', 'SAS', '#C4CED4', '#000', 9, 'Guard', 'common', 1], ['D. Rodman', 'CHI', '#CE1141', '#fff', 91, 'Forward', 'rare', 5],
        ['R. Miller', 'IND', '#002D62', '#FDBB30', 31, 'Guard', 'common', 4], ['S. Pippen', 'CHI', '#CE1141', '#fff', 33, 'Forward', 'rare', 3], ['A. Iverson', 'PHI', '#006BB6', '#fff', 3, 'Guard', 'epic', 0],
        ['D. Nowitzki', 'DAL', '#00538C', '#fff', 41, 'Forward', 'epic', 2], ['H. Olajuwon', 'HOU', '#CE1141', '#fff', 34, 'Center', 'rare', 7], ['B. Russell', 'BOS', '#007A33', '#fff', 6, 'Legend']],
      [['S. Nash', 'PHX', '#1D1160', '#E56020', 13, 'Guard', 'common', 0], ['P. Pierce', 'BOS', '#007A33', '#fff', 34, 'Forward', 'common', 5], ['K. Garnett', 'MIN', '#0C2340', '#78BE20', 21, 'Forward', 'rare', 6],
        ['P. Ewing', 'NYK', '#006BB6', '#F58426', 33, 'Center', 'rare', 3], ['J. Stockton', 'UTA', '#002B5C', '#F9A01B', 12, 'Guard', 'common', 4], ['C. Barkley', 'PHX', '#1D1160', '#E56020', 34, 'Forward', 'epic', 2],
        ['D. Wade', 'MIA', '#98002E', '#fff', 3, 'Guard', 'epic', 1], ['L. Leslie', 'LA Sparks', '#552583', '#FDB927', 9, 'Center', 'rare', 7], ['W. Chamberlain', 'LAL', '#552583', '#FDB927', 13, 'Legend']],
      [['M. Ginóbili', 'SAS', '#C4CED4', '#000', 20, 'Guard', 'rare', 7], ['C. Webber', 'SAC', '#5A2D81', '#fff', 4, 'Forward', 'common', 1], ['D. Mutombo', 'DEN', '#0E2240', '#FEC524', 55, 'Center', 'common', 2],
        ['T. McGrady', 'ORL', '#0077C0', '#fff', 1, 'Guard', 'rare', 3], ['G. Payton', 'SEA', '#00653A', '#FFC200', 20, 'Guard', 'common', 5], ['D. Robinson', 'SAS', '#C4CED4', '#000', 50, 'Center', 'rare', 4],
        ['J. Erving', 'PHI', '#006BB6', '#fff', 6, 'Forward', 'epic', 6], ['S. Bird', 'SEA Storm', '#2C5234', '#FEE11A', 10, 'Guard', 'epic', 0], ['O. Robertson', 'MIL', '#00471B', '#EEE1C6', 1, 'Legend']],
    ],
    football: [
      [['D. Hester', 'CHI', '#0B162A', '#C83803', 23, 'Returner', 'common', 0], ['M. Strahan', 'NYG', '#0B2265', '#fff', 92, 'Defensive End', 'common', 6], ['T. Polamalu', 'PIT', '#101820', '#FFB612', 43, 'Safety', 'common', 7],
        ['M. Faulk', 'STL', '#003594', '#FFD100', 28, 'Running Back', 'common', 3], ['D. Sanders', 'DAL', '#041E42', '#fff', 21, 'Cornerback', 'rare', 4], ['R. Moss', 'MIN', '#4F2683', '#FFC62F', 84, 'Wide Receiver', 'rare', 1],
        ['L. Taylor', 'NYG', '#0B2265', '#fff', 56, 'Linebacker', 'rare', 2], ['B. Sanders', 'DET', '#0076B6', '#fff', 20, 'Running Back', 'epic', 5], ['J. Montana', 'SF', '#AA0000', '#B3995D', 16, 'Legend']],
      [['T. Gonzalez', 'KC', '#E31837', '#FFB81C', 88, 'Tight End', 'common', 5], ['B. Urlacher', 'CHI', '#0B162A', '#C83803', 54, 'Linebacker', 'common', 1], ['E. Reed', 'BAL', '#241773', '#fff', 20, 'Safety', 'common', 2],
        ['R. Lewis', 'BAL', '#241773', '#fff', 52, 'Linebacker', 'common', 3], ['D. Brees', 'NO', '#D3BC8D', '#101820', 9, 'Quarterback', 'rare', 4], ['B. Favre', 'GB', '#203731', '#FFB612', 4, 'Quarterback', 'rare', 6],
        ['D. Marino', 'MIA', '#008E97', '#fff', 13, 'Quarterback', 'epic', 0], ['J. Elway', 'DEN', '#FB4F14', '#002244', 7, 'Quarterback', 'rare', 7], ['J. Brown', 'CLE', '#311D00', '#FF3C00', 32, 'Legend']],
      [['W. Welker', 'NE', '#002244', '#fff', 83, 'Wide Receiver', 'common', 0], ['J. Witten', 'DAL', '#041E42', '#fff', 82, 'Tight End', 'common', 1], ['D. Ware', 'DAL', '#041E42', '#fff', 94, 'Linebacker', 'common', 7],
        ['C. Woodson', 'GB', '#203731', '#FFB612', 21, 'Cornerback', 'rare', 2], ['L. Tomlinson', 'SD', '#002A5E', '#FFC20E', 21, 'Running Back', 'rare', 4], ['T. Owens', 'SF', '#AA0000', '#B3995D', 81, 'Wide Receiver', 'common', 5],
        ['A. Peterson', 'MIN', '#4F2683', '#FFC62F', 28, 'Running Back', 'rare', 6], ['C. Johnson', 'DET', '#0076B6', '#fff', 81, 'Wide Receiver', 'epic', 3], ['D. Butkus', 'CHI', '#0B162A', '#C83803', 51, 'Legend']],
    ],
    hockey: [
      [['C. Chelios', 'CHI', '#CF0A2C', '#fff', 7, 'Defense', 'common', 5], ['T. Selänne', 'ANA', '#532D6D', '#fff', 8, 'Right Wing', 'common', 3], ['M. Modano', 'DAL', '#006847', '#fff', 9, 'Center', 'common', 2],
        ['J. Sakic', 'COL', '#6F263D', '#A2AAAD', 19, 'Center', 'rare', 1], ['S. Yzerman', 'DET', '#CE1126', '#fff', 19, 'Center', 'rare', 4], ['M. Messier', 'NYR', '#0038A8', '#fff', 11, 'Center', 'epic', 6],
        ['D. Hašek', 'BUF', '#003087', '#FFB81C', 39, 'Goalie', 'rare', 0], ['M. Brodeur', 'NJD', '#CE1126', '#fff', 30, 'Goalie', 'rare', 7], ['M. Richard', 'MTL', '#AF1E2D', '#fff', 9, 'Legend']],
      [['H. Lundqvist', 'NYR', '#0038A8', '#fff', 30, 'Goalie', 'rare', 0], ['M. St. Louis', 'TBL', '#002868', '#fff', 26, 'Right Wing', 'common', 4], ['B. Hull', 'STL', '#002F87', '#FCB514', 16, 'Right Wing', 'rare', 2],
        ['P. Forsberg', 'COL', '#6F263D', '#A2AAAD', 21, 'Center', 'common', 3], ['N. Lidström', 'DET', '#CE1126', '#fff', 5, 'Defense', 'rare', 5], ['P. Coffey', 'EDM', '#041E42', '#FF4C00', 7, 'Defense', 'common', 7],
        ['R. Bourque', 'BOS', '#000000', '#FFB81C', 77, 'Defense', 'epic', 6], ['H. Wickenheiser', 'Canada', '#D80621', '#fff', 22, 'Center', 'rare', 1], ['J. Béliveau', 'MTL', '#AF1E2D', '#fff', 4, 'Legend']],
      [['J. Thornton', 'SJS', '#006D75', '#fff', 19, 'Center', 'rare', 0], ['Z. Chára', 'BOS', '#000000', '#FFB81C', 33, 'Defense', 'rare', 1], ['P. Kariya', 'ANA', '#532D6D', '#fff', 9, 'Left Wing', 'common', 2],
        ['C. Joseph', 'TOR', '#00205B', '#fff', 31, 'Goalie', 'common', 6], ['J. Iginla', 'CGY', '#C8102E', '#F1BE48', 12, 'Right Wing', 'rare', 3], ['B. Leetch', 'NYR', '#0038A8', '#fff', 2, 'Defense', 'rare', 7],
        ['P. Bure', 'VAN', '#000000', '#FFB81C', 10, 'Right Wing', 'epic', 5], ['D. Gilmour', 'TOR', '#00205B', '#fff', 93, 'Center', 'common', 4], ['M. Bossy', 'NYI', '#00539B', '#F47D30', 22, 'Legend']],
    ],
  };
  const LEGENDS_FROM = [10, 25, 40]; // each set's legends join one season after another, in their own sport's season
  const CARDS = [];
  SPORTS.forEach((sp, si) => ROSTER[sp.id].forEach(([name, team, color, ink, num, pos, rarity, place], i) => {
    CARDS.push({ id: ['bb', 'sc', 'bk', 'fb', 'hk'][si] + i, name, team, color, ink, num, pos, sport: si, rarity: rarity || 'legendary',
      station: rarity ? STATIONS[place].id : null, hof: i === 17 });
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
  // Each time the five events have all been round (17½ days), they bring their next legend, then start over.
  const MORE_STARS = {
    allstar:  [['M. Johnson', 'LAL', '#552583', '#FDB927', 32, 'All-Star Legend', 2], ["S. O'Neal", 'LAL', '#552583', '#FDB927', 34, 'All-Star Legend', 2], ['T. Duncan', 'SAS', '#C4CED4', '#000', 21, 'All-Star Legend', 2]],
    playoffs: [['M. Rivera', 'NYY', '#0C2340', '#fff', 42, 'Playoff Legend', 0], ['D. Ortiz', 'BOS', '#BD3039', '#fff', 34, 'Playoff Legend', 0], ['R. Jackson', 'NYY', '#0C2340', '#fff', 44, 'Playoff Legend', 0]],
    worldcup: [['Ronaldo', 'Brazil', '#FFDF00', '#009C3B', 9, 'World Cup Legend', 1], ['M. Hamm', 'USA', '#0A3161', '#fff', 9, 'World Cup Legend', 1], ['M. Klose', 'Germany', '#FFFFFF', '#000', 11, 'World Cup Legend', 1]],
    winter:   [['G. Howe', 'DET', '#CE1126', '#fff', 9, 'Hockey Legend', 4], ['J. Jagr', 'PIT', '#000000', '#FCB514', 68, 'Hockey Legend', 4], ['P. Roy', 'COL', '#6F263D', '#A2AAAD', 33, 'Hockey Legend', 4]],
    rivalry:  [['W. Payton', 'CHI', '#0B162A', '#C83803', 34, 'Rivalry Legend', 3], ['P. Manning', 'IND', '#002C5F', '#fff', 18, 'Rivalry Legend', 3], ['E. Smith', 'DAL', '#041E42', '#fff', 22, 'Rivalry Legend', 3]],
  };
  SPORTS.forEach((sp, si) => GREATS[sp.id].forEach((list, g) => list.forEach(([name, team, color, ink, num, pos, rarity, place], i) => {
    CARDS.push({ id: ['bb', 'sc', 'bk', 'fb', 'hk'][si] + (18 + g * 9 + i), name, team, color, ink, num, pos, sport: si, rarity: rarity || 'legendary', station: rarity ? KINDS[place][g + 1].id : null, hof: false, set: g + 1, from: rarity ? KINDS[place][g + 1].from : LEGENDS_FROM[g] + si });
  })));
  for (const ev of EVENTS) MORE_STARS[ev.id].forEach(([name, team, color, ink, num, pos, look], i) => {
    CARDS.push({ id: `ev-${ev.id}-${i + 2}`, name, team, color, ink, num, pos, sport: null, look, event: ev.id, rarity: 'legendary', station: null, special: true }); });
  // ── ⚡ Speedsters: athletes famous for being fast. They don't add coins: they make money makers run faster (so they earn
  //    more often). Each speeds up one spot in the line-up, whichever kind of money maker is there (legends: every spot),
  //    in every season and event. Never in boxes: only from 💎 the daily speedster deal or 🌟 signing. Ids at the end only. ──
  // [spot (0–7, or null for all), rarity, name, team, team color, number color, number, position, sport]
  const SPEEDSTERS = [
    [0, 'common', 'E. De La Cruz', 'CIN', '#C6011F', '#fff', 44, 'Shortstop', 0], [1, 'common', 'A. Davies', 'Bayern', '#DC052D', '#fff', 19, 'Defender', 1],
    [2, 'common', 'T. Maxey', 'PHI', '#006BB6', '#fff', 0, 'Guard', 2],          [3, 'rare', 'X. Worthy', 'KC', '#E31837', '#FFB81C', 1, 'Wide Receiver', 3],
    [4, 'rare', 'D. Larkin', 'MTL', '#AF1E2D', '#fff', 71, 'Center', 4],          [5, 'rare', 'J. Morant', 'POR', '#E03A3E', '#fff', 1, 'Guard', 2],
    [6, 'epic', 'A. Hakimi', 'PSG', '#004170', '#DA291C', 2, 'Defender', 1],      [7, 'epic', "D. Achane", 'MIA', '#008E97', '#fff', 28, 'Running Back', 3],
    [null, 'legendary', 'L. Brock', 'STL', '#C41E3A', '#fff', 20, 'Speed Legend', 0], [null, 'legendary', 'B. Hayes', 'DAL', '#041E42', '#fff', 22, 'Speed Legend', 3],
  ];
  SPEEDSTERS.forEach(([spot, rarity, name, team, color, ink, num, pos, sport], i) => {
    CARDS.push({ id: 'sp' + i, name, team, color, ink, num, pos, sport, rarity, station: null, fast: true, spot, hof: false,
      from: spot == null || spot < 3 ? 0 : 2 * (spot - 2) }); // from the season their spot opens
  });
  const SPEED = { common: 0.05, rare: 0.06, epic: 0.08, legendary: 0.04 }; // faster per athlete level (they add up: top speed takes most of a year)
  const SPEED_MAX = 3;                                                  // a run never gets more than 3 times as fast
  const speedBoost = (card, lv) => (lv ? 1 + SPEED[card.rarity] * lv : 1);
  const FIRST_STARS_TO = 104; // up to this slot every event had its first legend
  function eventStar(slot) {
    const id = EVENTS[((slot % EVENTS.length) + EVENTS.length) % EVENTS.length].id;
    const turn = slot <= FIRST_STARS_TO ? 0 : (Math.floor((slot - FIRST_STARS_TO - 1) / EVENTS.length) + 1) % 4;
    return `ev-${id}${turn ? '-' + (turn + 1) : ''}`;
  }
  const openAt = (c) => c.from || 0; // the level (0-based) from which this athlete can be found
  const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));
  const EVENT_EPOCH = Date.UTC(2026, 0, 5); // a Monday
  const EVENT_LENGTH = 84 * 3600e3;         // 3½ days: Monday → Thursday noon → Monday (UTC)
  const EVENT_TIERS = 30;

  // Copies needed in all to reach each athlete level (level 1 = 1 copy, level 2 = 3, level 3 = 6, …).
  const CARD_LEVELS = Array.from({ length: 25 }, (_, i) => (i + 1) * (i + 2) / 2);
  const cardLevel = (copies) => { let lv = 0; for (const need of CARD_LEVELS) if (copies >= need) lv++; else break; return lv; };
  const cardCopiesForNext = (copies) => CARD_LEVELS.find((n) => n > copies) || null;
  const SPECIAL_BOOST = 0.3; // event athletes
  // What this athlete alone makes its money maker (or everything) earn in a season of `sport`: 1.5 is +50%. Athletes add up
  // (+50% and +25% are +75%), so a team's boost grows steadily, into the hundreds over a year, instead of exploding.
  function cardBoost(card, lv, sport) {
    if (!lv) return 1;
    const b = card.special ? SPECIAL_BOOST : RARITY[card.rarity].boost;
    return 1 + b * lv * (sport != null && card.sport === sport ? 2 : 1);
  }

  // ── 🌟 Fame: won from seasons and events, spent on scouting (pick the athlete you want) and front-office upgrades ──
  const SCOUT = { common: 25, rare: 60, epic: 150, legendary: 400, hof: 500 }; // Fame for one copy
  const scoutPrice = (c) => (c.hof ? SCOUT.hof : SCOUT[c.rarity]);
  const canScout = (c, S) => !c.special && (!S || S.level >= openAt(c)); // event legends are only won in their event
  function scout(S, id) {
    const c = CARD[id]; if (!c || !canScout(c, S)) return false;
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
    { id: 'speed',  emoji: '⚡', name: 'Fast Lanes',    max: 10, base: 15, text: (lv) => `All money makers run ${10 * lv}% faster` },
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
  function dealsFor(day, level = 0) {
    let x = (day * 2654435761) >>> 0; const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = (rarities) => { const pool = CARDS.filter((c) => rarities.includes(c.rarity) && !c.special && !c.hof && !c.fast && level >= openAt(c)); return pool[Math.floor(rnd() * pool.length)].id; };
    const out = [pick(['common', 'rare'])]; let b; do b = pick(['rare', 'epic']); while (out.includes(b)); out.push(b);
    let c; do c = pick(rnd() < 0.3 ? ['legendary'] : ['epic']); while (out.includes(c)); out.push(c);
    // ⚡ a fourth deal: one speedster a day (its own random numbers, so the first three stay as they were)
    const fast = CARDS.filter((x) => x.fast && level >= openAt(x)), y = ((day * 40503 + 7) >>> 0) % 997;
    if (fast.length) out.push(fast[y % fast.length].id);
    return out.map((id) => ({ id, price: DEAL_PRICE[CARD[id].rarity] }));
  }
  function buyDeal(S, i, now = Date.now()) {
    const day = dealDay(now), d = dealsFor(day, S.level)[i]; if (!d) return false;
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
  if (!DATA.challenges) DATA.challenges = root.FF_CHALLENGES || (typeof require === 'function' ? require('./challenges.js') : {});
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
    if (B.size) return (DATA.challenges[B.stations.length] || NO_PRICES);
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
    const x = itemOf(B, k), s = { ...STATIONS[k], ...x, time: runTime(B, k) };
    if (x.id !== 'snacks') return s;
    if (B.event) return { ...s, emoji: '🍔', name: 'Burger Grill' };
    const sp = SPORTS[B.L % SPORTS.length]; return { ...s, emoji: sp.snack[0], name: sp.snack[1] };
  }
  const boardSport = (B) => (B.event ? null : B.L % SPORTS.length);

  // ── Money maths ──
  // Events with challenges are sized to your team, so a strong team can't rush through one: what your athletes and
  // 📈 Marketing multiplied each money maker by when it started (B.size) gives a small head start (×HEAD_START at most),
  // and what you add during the event helps too, but toned down (or boxes saved up for it would win it in a day).
  const HEAD_START = 1.25, ADDED = 0.4;
  // ⚡ Speed counts as part of the team too: a run twice as fast earns as much as twice the coins.
  const placeMults = (S, B) => { const m = boostMults(S, boardSport(B)); return itemsOf(B).slice(0, B.stations.length).map((id) => m[id]); };
  const sizeFor = (S, B) => { const v = speedMults(S); return placeMults(S, B).map((x, k) => +(x * v[k]).toPrecision(6)); };
  // What each money maker on this board is multiplied by now (mult: coins a run, by its place's id, whichever kind is
  // there; speed: how many times as fast it runs, by place). In a sized event the toned-down total is shared between them.
  function boardBoosts(S, B) {
    const mult = {}, speed = [], v = speedMults(S);
    placeMults(S, B).forEach((m, k) => {
      const x = B.size && B.size[k];
      if (!x) { mult[STATIONS[k].id] = m; speed.push(v[k]); return; }
      const all = m * v[k], t = Math.min(HEAD_START, Math.pow(x, 0.15)) * Math.pow(Math.max(1, all / x), ADDED);
      const share = all > 1 ? Math.log(v[k]) / Math.log(all) : 0;
      mult[STATIONS[k].id] = Math.pow(t, 1 - share); speed.push(Math.pow(t, share));
    });
    return { mult, speed };
  }
  // Seasons are sized too, but gently: when one starts (from level FIT_FROM + 1 on), B.fit[k] sets what money maker k pays so that
  // a team stronger than usual for that level (par) gets through quicker and a weaker one slower: twice the boost always starts
  // the season with 1.3 times the coins (FIT). One weak money maker could hold up everything after it, so FIT_LOW keeps those
  // close; FIT_HIGH is far above any real team. Athletes and upgrades added during the season count in full.
  const FIT_FROM = 4, FIT = 0.4, FIT_LOW = 0.5, FIT_HIGH = 6;
  const par = (L) => 1 + 0.04 * Math.pow(L, 2.2); // the usual team's boost, speed included (from playing a year with keen and casual players)
  function fitFor(S, B) {
    if (B.event || B.L < FIT_FROM) return null;
    const v = speedMults(S);
    return placeMults(S, B).map((m, k) => { const all = m * v[k], t = Math.min(FIT_HIGH, Math.max(FIT_LOW, Math.pow(all / par(B.L), FIT))); return +(t / all).toPrecision(6); });
  }
  const boardMults = (S, B) => boardBoosts(S, B).mult;
  const boardSpeeds = (S, B) => boardBoosts(S, B).speed;
  function cardMults(cards, sport) {
    const m = Object.fromEntries(Object.keys(KIND).map((id) => [id, 1])); let all = 0;
    for (const c of CARDS) {
      if (c.fast) continue; // ⚡ speedsters change speed, not coins
      const lv = cardLevel((cards && cards[c.id]) || 0); if (!lv) continue;
      const b = cardBoost(c, lv, sport) - 1; if (c.station) m[c.station] += b; else all += b;
    }
    for (const k in m) m[k] += all;
    return m;
  }
  // Everything that multiplies money in a season: the athletes together, then 📈 Marketing.
  function boostMults(S, sport) {
    const m = cardMults(S.cards, sport), f = 1 + 0.2 * perkLevel(S, 'money');
    for (const k in m) m[k] *= f;
    return m;
  }
  // ⚡ How many times as fast each spot (0–7) runs, in every season and event: speedsters and ⚡ Fast Lanes added up, at most SPEED_MAX.
  function speedMults(S) {
    const v = STATIONS.map(() => 1); let all = 0.1 * perkLevel(S, 'speed');
    for (const c of CARDS) {
      if (!c.fast) continue;
      const lv = cardLevel((S.cards && S.cards[c.id]) || 0); if (!lv) continue;
      const b = speedBoost(c, lv) - 1; if (c.spot == null) all += b; else v[c.spot] += b;
    }
    return v.map((x) => Math.min(SPEED_MAX, x + all));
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
  // A coach's price is set by the level (or event) alone: it never goes up with athletes or upgrades.
  // (Only the 🧢 Coaching Clinic front-office upgrade changes it, and only down.)
  const coachCost = (L, k, cm = 1) => STATIONS[k].coach * cm * levelScale(L);
  // The same, for a board (using its level's or event's prices).
  const bProfit = (B, k, lv, mults) => profitAt(B.L, k, lv, mults, pricesFor(B).tier[k]) * itemOf(B, k).pace * (B.fit ? B.fit[k] : 1);
  const bCost = (B, k, lv, n) => costOf(B.L, k, lv, n, pricesFor(B).tier[k]);
  const bCoach = (S, B, k) => coachCost(B.L, k, pricesFor(B).coach[k]) * Math.pow(0.85, perkLevel(S, 'coach'));

  // ── Saves ──
  function newBoard(L, event) {
    const B = { L, coins: 0, earned: 0, claimed: [],
      stations: Array.from({ length: event ? Math.max(4, stationCount(L)) : stationCount(L) }, (_, k) => ({ lv: k === 0 ? 1 : 0, prog: 0, run: false, coach: false })) };
    if (event) B.event = true;
    return B;
  }
  // The board for season L, sized to the team that starts it.
  function newSeason(S, L) {
    const B = newBoard(L); B.p = PRICES;
    const fit = fitFor(S, B); if (fit) B.fit = fit;
    return B;
  }
  // levels.js was made again on 31 Dec 2026 (PRICES 2: money makers open one by one, no long wait at the end). A season from
  // FIT_FROM on that was being played at the old prices keeps its money makers' levels and coaches; its coins move to the new
  // scale (by what the best open money maker costs), and its tasks are looked at afresh.
  // PRICES 3 (Jan 2027): athletes add up instead of multiplying, and the line-ups changed. The levels' prices are the same, so a
  // season goes on where it was, sized again to the team; so is the event being played.
  const PRICES = 3;
  // (the old prices of the levels anybody could have been on)
  const OLD_TIERS = {
    4: [1, 1.84e6, 3.19e11, 6.6e10, 9.25e15, 1, 1, 1],
    5: [1, 1.56e6, 1.9e11, 3.62e10, 5.07e15, 1, 1, 1],
    6: [1, 1.53e7, 1.7e6, 1.92e11, 3.13e17, 5.31e16, 1, 1],
    7: [1, 3.03e8, 2.81e14, 1e21, 1.22e26, 4.32e31, 1, 1],
    8: [1e6, 6.76e12, 8.56e19, 1.43e19, 1.27e26, 8.17e25, 3.34e32, 1],
    9: [1e7, 2.07e15, 4.86e14, 1.64e14, 7.86e21, 8.4e28, 8.19e35, 1],
    10: [1e6, 3.56e14, 2.5e22, 1.46e29, 1.22e28, 1.01e27, 7.62e31, 6.07e35],
    11: [1, 2.38e6, 4.03e5, 59400, 3.57e13, 9.49e20, 1.94e29, 3.32e36],
    12: [10, 4.13e11, 1.95e20, 5.88e28, 3.64e28, 4.41e27, 2.28e36, 5.74e35],
    13: [10000, 8.85e10, 6.71e10, 1.5e10, 1.21e20, 3.04e19, 1.37e28, 7.57e36],
    14: [1e11, 7.4e21, 1.73e31, 5.79e30, 7.24e29, 9.59e28, 2.75e38, 8.07e37],
    15: [1000, 5.71e10, 2.41e10, 4.43e9, 8.68e19, 2.67e19, 9.29e28, 8.59e36],
    16: [1, 1.59e11, 2.48e21, 9.27e20, 1.29e20, 4.6e29, 6.02e36, 4.08e40],
    17: [1, 1.62e8, 1.78e8, 2.66e7, 2.5e15, 9.73e19, 9.71e29, 1.58e40],
    18: [1e6, 2.14e17, 1.22e28, 5.07e27, 7.62e26, 1.58e37, 2.65e36, 1.81e43],
    19: [1, 1.28e9, 6.49e8, 8.98e7, 5.63e19, 4.71e18, 3.33e29, 2.05e40],
  };
  function repriced(S) {
    const B = S.main; if (!B || B.p === PRICES) return S;
    if (S.cards) giveStarters(S);
    if (S.event && S.event.board && S.event.board.size) S.event.board.size = sizeFor(S, S.event.board);
    if (B.p === 2) { B.p = PRICES; const fit = fitFor(S, B); if (fit) B.fit = fit; else delete B.fit; return S; }
    if (B.L < FIT_FROM) { B.p = PRICES; return S; }
    const N = newSeason(S, B.L), top = Math.max(0, B.stations.reduce((a, st, k) => (st.lv > 0 ? k : a), 0));
    const was = OLD_TIERS[B.L], x = was ? pricesFor(N).tier[top] / was[top] : 0;
    N.stations = B.stations; N.coins = B.coins * x; N.earned = B.earned * x;
    S.main = N; return S;
  }
  function newGame(now = Date.now()) {
    return { v: 2, level: 0, main: { ...newBoard(0), p: PRICES }, event: null, gems: 10, trophies: 0, cards: {}, boxes: { locker: 1, big: 0 },
      freeBoxAt: now + FREE_BOX_EVERY, hypeUntil: 0, hypeReadyAt: 0, last: now, lifetime: 0, opened: 0, buy: 1, created: now,
      franchise: { city: CITIES[Math.floor(Math.random() * CITIES.length)], mascot: MASCOTS[Math.floor(Math.random() * MASCOTS.length)], named: false },
      eventsPlayed: 0, eventTiers: 0, saved: 0, fame: 0, perks: {}, deals: null };
  }
  // Older saves (version 1 had one board right in the save).
  function migrate(S) {
    if (!S || typeof S !== 'object') return null;
    if (S.v === 2) { if (S.fame == null) S.fame = 0; if (!S.perks) S.perks = {}; return repriced(S); }
    if (S.v === 1 && Array.isArray(S.stations)) {
      const N = newGame(S.created || Date.now());
      const main = { L: S.level, coins: S.coins, earned: S.earned, claimed: S.claimed || [], stations: S.stations };
      const cards = {}; // the old staff cards become gems: 5 each
      const oldCopies = Object.values(S.cards || {}).reduce((a, b) => a + b, 0);
      return repriced({ ...N, level: S.level, main, gems: (S.gems || 0) + oldCopies * 5, trophies: S.trophies || 0, cards, boxes: S.boxes || N.boxes,
        freeBoxAt: S.freeBoxAt || N.freeBoxAt, hypeUntil: S.hypeUntil || 0, hypeReadyAt: S.hypeReadyAt || 0, last: S.last || Date.now(),
        lifetime: S.lifetime || 0, opened: S.opened || 0, buy: S.buy || 1, champion: undefined });
    }
    return null;
  }
  // Which save is further along (for choosing between this device and the account).
  const progressScore = (S) => [S.level || 0, (S.main && S.main.claimed || []).filter(Boolean).length, S.lifetime || 0];
  function further(a, b) { const x = progressScore(a), y = progressScore(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? a : b; return (a.saved || 0) >= (b.saved || 0) ? a : b; }

  // Run the clock forward dt ms on one board. Coached stations loop; a tapped station finishes its one run.
  // Returns coins earned and which stations finished a run (for the little "+🪙" pops).
  function advanceBoard(S, B, dt, now) {
    const { mult: mults, speed } = boardBoosts(S, B);
    let earned = 0, hyped = 0; const done = [];
    // Split at the moment Hype runs out so the double money stops on time.
    const hypeLeft = Math.max(0, Math.min(dt, S.hypeUntil - (now - dt)));
    const parts = hypeLeft > 0 && hypeLeft < dt ? [[hypeLeft, 2], [dt - hypeLeft, 1]] : [[dt, hypeLeft > 0 ? 2 : 1]];
    for (const [ms, hype] of parts) {
      const before = earned;
      B.stations.forEach((st, k) => {
        if (st.lv <= 0 || (!st.coach && !st.run)) return;
        const t = runTime(B, k, S, speed) * 1000, p = bProfit(B, k, st.lv, mults) * hype;
        st.prog += ms / t;
        if (st.coach) {
          const runs = Math.floor(st.prog); st.prog -= runs; st.run = true;
          if (runs > 0) { earned += runs * p; done.push(k); }
        } else if (st.prog >= 1) { earned += p; st.prog = 0; st.run = false; done.push(k); }
      });
      if (hype > 1) hyped += earned - before;
    }
    B.coins += earned; B.earned += earned;
    if (B.size && hyped) B.hyped = (B.hyped || 0) + hyped;   // for the "during 📣 Hype" challenges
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
    const { mult: mults, speed } = boardBoosts(S, B);
    return B.stations.reduce((sum, st, k) => sum + (st.coach && st.lv > 0 ? bProfit(B, k, st.lv, mults) / runTime(B, k, S, speed) : 0), 0);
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
  // and only in events: { t:'stars', n } ⭐ milestones on all money makers · { t:'hype', n } times · { t:'haul', n } coins during Hype
  const starsOf = (B) => B.stations.reduce((a, st) => a + (st.lv > 0 ? milestonesHit(st.lv) : 0), 0);
  function taskProgress(B, task) {
    const st = B.stations[task.s];
    switch (task.t) {
      case 'earn': return Math.min(1, B.earned / task.n);
      case 'open': return st && st.lv > 0 ? 1 : 0;
      case 'coach': return st && st.coach ? 1 : 0;
      case 'level': return st ? Math.min(1, st.lv / task.n) : 0;
      case 'stars': return Math.min(1, starsOf(B) / task.n);
      case 'hype': return Math.min(1, (B.hypes || 0) / task.n);
      case 'haul': return Math.min(1, (B.hyped || 0) / task.n);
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
  // (The first 10 levels fly by, often in one sitting, so they pay less: otherwise a new player has half the athletes in a day.)
  const QUICK = 10;
  const taskReward = (L, i) => (L < QUICK ? { gems: 1, box: i === 2 ? 'locker' : null } : { gems: 3 + Math.floor(Math.min(L, 80) / 2), box: i % 3 === 2 ? 'locker' : null });
  const levelReward = (L) => ({ gems: L < QUICK ? 6 + L : 15 + 3 * Math.min(L, 80), box: L < QUICK ? 'locker' : 'big', trophies: 1, fame: 10 + 2 * Math.min(L, 80) });
  function claimTask(S, i) {
    const task = tasksFor(S.level)[i];
    if (!task || S.main.claimed[i] || !taskDone(S.main, task) || !visibleTasks(S).includes(i)) return null;
    S.main.claimed[i] = true;
    const r = taskReward(S.level, i);
    S.gems += r.gems; if (r.box) S.boxes[r.box] = (S.boxes[r.box] || 0) + 1;
    return r;
  }
  const levelComplete = (S) => { const t = tasksFor(S.level); return t.length > 0 && t.every((_, i) => S.main.claimed[i]); };
  // A new kind of money maker brings one free athlete (its athletes can't be found before it joins). Returns their ids.
  function giveStarters(S) {
    return Object.values(KIND).filter((x) => x.from && x.from <= S.level).map((x) => CARDS.filter((c) => c.station === x.id))
      .filter((who) => !who.some((c) => S.cards[c.id])).map((who) => { const c = who.find((q) => q.sport === who[0].from % 5); S.cards[c.id] = 1; return c.id; });
  }
  function nextLevel(S) {
    if (!levelComplete(S)) return null;
    const r = levelReward(S.level);
    S.gems += r.gems; S.boxes[r.box] = (S.boxes[r.box] || 0) + 1; S.trophies += r.trophies; S.fame = (S.fame || 0) + r.fame;
    S.level++; r.starters = giveStarters(S); S.main = newSeason(S, S.level);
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
  // ── Events with challenges (every event from slot CHALLENGES_FROM on; an event already being played keeps its old goals) ──
  // 12 different things to do, one after the other, made by tools/tune-events.js: the last ones need most of the 3½ days.
  // Each event has its own list. Coin goals grow with the league.
  const CHALLENGES_FROM = 103;       // Thursday 31 Dec 2026, noon UTC
  const CHALLENGES = 12;
  const eventPrizes = (slot) => (slot >= CHALLENGES_FROM ? CHALLENGES : EVENT_TIERS);
  function challengesFor(ev) {
    const B = ev.board, d = DATA.challenges[B.stations.length];
    return d.lists[ev.id].map((t) => (t.t === 'earn' || t.t === 'haul' ? { t: t.t, n: niceNum(t.n * levelScale(B.L)) } : t));
  }
  // Fewer prizes than before, each about as much bigger, so a whole event is worth the same.
  function challengeReward(E, i) {
    const r = { gems: 9 + Math.floor(Math.min(E, 80) / 2) + 2 * i, box: null, star: 0, fame: 0 };
    if (i % 2 === 1) r.fame = 5 + Math.floor(Math.min(E, 80) / 4) + i;
    if (i === 3 || i === 7) r.star = 1;
    if (i === 11) r.star = 2;
    if ([0, 1, 2, 4, 6, 8].includes(i)) r.box = 'locker';
    if ([5, 9, 10].includes(i)) r.box = 'big';
    return r;
  }
  const prizeFor = (ev, i) => (ev.board.size ? challengeReward(ev.E, i) : eventReward(ev.E, i));
  // The event's goals as tasks, whichever kind of event it is.
  const eventTasks = (ev) => (ev.board.size ? challengesFor(ev) : eventGoals(ev.E).map((n) => ({ t: 'earn', n })));

  // For the event leaderboard: prizes won, plus how far to the next (everyone's goals are sized to their level, so this is fair).
  function eventScore(S) {
    const ev = S.event; if (!ev) return 0;
    if (ev.board.size) { const t = eventTasks(ev)[ev.tier]; return ev.tier + (t ? Math.min(0.999, taskProgress(ev.board, t)) : 0); }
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
    if (info.slot >= CHALLENGES_FROM) { S.event.board.items = eventLineup(info.slot, S.level); S.event.board.size = sizeFor(S, S.event.board); }
    if (owed && owed.length) return owed;
    return null;
  }
  function eventTierProgress(S) {
    const ev = S.event; if (!ev) return null;
    const goals = eventTasks(ev);
    return { goals, given: ev.tier, next: goals[ev.tier] || null };
  }
  // Give every tier reached and not yet given. Returns [{ i, reward }].
  function grantEventTiers(S) {
    const ev = S.event; if (!ev) return [];
    const goals = eventTasks(ev), out = [];
    while (ev.tier < goals.length && taskDone(ev.board, goals[ev.tier])) {
      const i = ev.tier, r = prizeFor(ev, i);
      S.gems += r.gems; if (r.box) S.boxes[r.box] = (S.boxes[r.box] || 0) + 1; if (r.fame) S.fame = (S.fame || 0) + r.fame;
      if (r.star) { const star = eventStar(ev.slot); S.cards[star] = (S.cards[star] || 0) + r.star; }
      ev.tier++; S.eventTiers = (S.eventTiers || 0) + 1;
      if (i === 0) S.eventsPlayed = (S.eventsPlayed || 0) + 1;
      out.push({ i, reward: r });
    }
    return out;
  }

  // ── Boxes, Hype, Time Warp ──
  // (now: the kinds of money maker in this season's line-up. At least half of a box are athletes who help it.)
  function rollCards(kind, rnd = Math.random, extra = 0, level = 0, now = null) {
    const box = BOXES[kind], out = [];
    for (let i = 0; i < box.cards + extra; i++) {
      let r = rnd() * 100, rarity = 'common';
      for (const [name, w] of Object.entries(box.odds)) { if (r < w) { rarity = name; break; } r -= w; }
      const pool = CARDS.filter((c) => c.rarity === rarity && !c.special && !c.hof && !c.fast && level >= openAt(c) && (!now || i % 2 || !c.station || now.includes(c.station)));
      out.push(pool[Math.floor(rnd() * pool.length)].id);
    }
    return out;
  }
  function openBox(S, kind, rnd) {
    if (!(S.boxes[kind] > 0)) return null;
    S.boxes[kind]--; S.opened++;
    const ids = rollCards(kind, rnd, perkLevel(S, 'scout'), S.level, itemsOf(S.main).slice(0, S.main.stations.length));
    return ids.map((id) => {
      const before = cardLevel(S.cards[id] || 0);
      S.cards[id] = (S.cards[id] || 0) + 1;
      const after = cardLevel(S.cards[id]);
      return { id, isNew: before === 0, levelUp: after > before && before > 0, level: after };
    });
  }
  function buyBox(S, kind) { const p = BOXES[kind].price; if (S.gems < p) return false; S.gems -= p; S.boxes[kind] = (S.boxes[kind] || 0) + 1; return true; }
  function claimFreeBox(S, now = Date.now()) { if (now < S.freeBoxAt) return false; S.boxes.locker = (S.boxes.locker || 0) + 1; S.freeBoxAt = now + freeBoxEvery(S); return true; }
  function startHype(S, now = Date.now()) { if (now < S.hypeReadyAt) return false; S.hypeUntil = now + hypeLength(S); S.hypeReadyAt = now + HYPE_EVERY;
    if (S.event && S.event.board && S.event.board.size && now < S.event.endsAt) S.event.board.hypes = (S.event.board.hypes || 0) + 1;
    return true; }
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
    teamName, stationInfo, boardSport, profitAt, costOf, maxAffordable, coachCost, pricesFor, bProfit, bCost, bCoach, newBoard, newSeason, FIT_FROM, par, PRICES, newGame, migrate, further, progressScore,
    advance, advanceBoard, awayRate, tap, buyCount, buy, hire, taskProgress, taskDone, visibleTasks, taskReward, levelReward, claimTask,
    levelComplete, nextLevel, giveStarters, seasonsBySport, eventSlot, eventInfo, eventReward, eventScore, ensureEvent, eventTierProgress, grantEventTiers,
    KINDS, KIND, lineup, eventLineup, itemsOf, itemOf, runTime, joining, openAt, eventStar, CHALLENGES_FROM, CHALLENGES, eventPrizes, eventTasks, prizeFor, challengeReward, starsOf, sizeFor,
    SPEED, SPEED_MAX, speedBoost, speedMults, boardBoosts, boardSpeeds,
    SCOUT, scoutPrice, canScout, scout, PERKS, PERK, perkLevel, perkPrice, buyPerk, freeBoxEvery, hypeLength, awayCap, boostMults, boardMults,
    DEAL_PRICE, dealDay, dealsFor, buyDeal, dealBought,
    rollCards, openBox, buyBox, claimFreeBox, startHype, timeWarp, athletesOwned, niceNum, fmt, fmtTime };
  if (typeof module === 'object' && module.exports) module.exports = FF; else root.FF = FF;
})(typeof window !== 'undefined' ? window : globalThis);
