// 🔍 Find a game: the search box at the top of the home page (index.html).
//
// Typing filters instantly. A game matches on its own name, and on the hidden KEYWORDS below:
// the names of the well-known games ours are like, other names people use for them, common
// misspellings, and plain words (cards, drawing, words…). The results only ever show OUR names,
// pictures and icons; the other names are never shown on the page.
//
// Adding a game? Add a line for its folder here too (the games themselves come from GAMES in index.html).
// Loaded with `defer`, so it runs after index.html's script has made GAMES, tile(), favs, saveFavs() and render().
(() => {
  const KEYWORDS = {
    'capture-the-flag': 'tigo, tiggo, teego, stratego, stratigo, stratago, strattego, stradego, ctf, capture flag, flag, army, armies, war, battle, soldiers, bombs, hidden army, strategy, team battle, bughouse, board game',
    'doodle-telephone': 'telestrations, telestration, telestrashuns, telistrations, telestraions, telestraitions, telestations, telephone pictionary, broken picture telephone, gartic phone, eat poop you cat, scribblish, drawing telephone, telephone, doodle, doodles, drawing, draw, guess, pass it on, party game',
    'letter-lists': 'scattergories, scattergory, scatergories, scattegories, scatagories, scattagories, scatergorys, categories, catagories, categores, category, name place animal thing, a to z, lists, list, letter, letters, word, words, party game',
    'mind-match': 'compatibility, compatability, compatibilty, compatibilaty, compatible, think alike, same brain, mind reader, telepathy, pictures, photos, match, matching, partners, team, party game',
    'secret-agents': 'two player, 2 player, take turns, async, play with a friend, challenge, codenames, code names, code name, codename, codenames duet, codnames, coadnames, duet, spy, spies, spymaster, spy master, undercover, double agent, assassin, red team, blue team, teams, clue, clues, one word clue, clue giver, word grid, guess the word, word association, words, co-op, coop, party game',
    'fill-the-blank': 'blank slate, blankslate, blank slates, blank slat, blanc slate, fill in the blank, fill in the blanks, fil the blank, fill the blanks, blank, blanks, missing word, finish the phrase, word match, match words, matching, same word, think alike, great minds, snap, match game, compound words, words, writing, slate, chalkboard, party game',
    'if-you-were': 'imagine if, imagine iff, imagin if, imagineif, if you were, if u were, what would you be, would you be, who knows who, know your friends, know your family, family quiz, all about you, vote, voting, popular, mind reader, party game, picture choices',
    'surprise-slides': 'powerpoint karaoke, power point karaoke, powerpoint, power point, ppt karaoke, slide karaoke, slideshow karaoke, battle decks, battledecks, presentation karaoke, presentation, presentations, present, presenter, slides, slide show, slideshow, deck, talk, speech, public speaking, improv, improvise, make it up, ted talk, pitch, camera, video, party game',
    'echo-cave': 'just one, justone, one word clue, one clue, matching clues, duplicate clues, cancel, echo, eco, cave, bat, explorer, cooperative, co op, coop, team up, work together, word, guess, party game',
    'mind-meter': 'wavelength, wavelenght, wave length, wavelengh, wavelegth, spectrum, on the same wavelength, meter, dial, needle, telepathy, mind reader, psychic, clue, guess, opposites, party game',
    'tile-tycoon': 'acquire, aquire, acquier, aquier, acuire, acquiring, choir, hotel, hotels, companies, company, stocks, stock market, shares, mergers, merger, business, money, tycoon, tiles, board game',
    'word-garden': 'scrabble, scrable, scrabel, scrabbel, srabble, scrabble junior, words with friends, word with friends, wwf, wordfeud, word feud, upwords, lexulous, scrabulous, bananagrams, crossword, crosswords, crossword game, letter tiles, tiles, spelling, spell, word, words, word game, take your time',
    'word-shake': 'boggle, bogle, boggel, bogel, boogle, big boggle, word hunt, wordhunt, word search, wordsearch, word find, ruzzle, wordament, letter grid, word grid, shake, word, words, word game, spelling, party game',
    'island-builders': 'catan, settlers of catan, settlers, catan junior, little builders, easy, junior, katan, cattan, caton, katon, settlers of katan, island, islands, build, builders, trade, trading, roads, houses, castles, sheep, dice, hexagon, strategy, board game',
    'germ-patrol': 'pandemic, pandemik, pandamic, pandemmic, pandemic junior, forbidden island, cooperative, co op, coop, team up, work together, germs, germ, virus, viruses, cure, cures, sick, doctor, outbreak, world, map, board game',
    'draw-guess': 'pictionary, pictionery, pictionairy, piktionary, pictonary, skribbl, skribbl io, scribble, scribbleio, gartic, draw something, drawsomething, draw something with friends, take turns, take turns drawing, two player drawing, 2 player drawing, challenge a friend, quick draw, win lose or draw, sketch, drawing, draw, doodle, guess, guessing, charades, party game',
    'letter-dash': 'tapple, taple, tappel, tapel, tapple game, 5 second rule, five second rule, letter wheel, think fast, hurry, quick, timer, letter, letters, alphabet, topics, word, words, party game',
    'brain-wager': 'sporcle, sporcle party, sporkle, sporkle party, sporcel, trivia, trivia night, pub quiz, bar trivia, quiz, quizzes, quiz night, trivial pursuit, trivia crack, jeopardy, kahoot, kahootz, questions, answers, general knowledge, confidence, bet, wager, tournament, league, brain, smart, know it all, party game',
    'gem-hunt': 'pointless, family feud, feud, survey says, outburst, rarest answer, rare, unique, trivia, questions, answers, think of, gems, treasure, party game',
    'two-truths': 'two truths and a lie, 2 truths and a lie, two truths one lie, 2 truths 1 lie, two truths, 2 truths, truth or lie, truth, truths, lie, lies, fib, fibs, liar, bluff, icebreaker, get to know you, party game',
    'family-game': 'game of things, the game of things, things, quiplash, apples to apples, cards against humanity, fill in the blank, funny questions, funny answers, questions, vote, voting, family, party game',
    'bingo': 'bingo, bngo, bigno, bingoo, lotto, loteria, tombola, housie, tambola, numbers, calls, bingo card, classroom, party game',
    'casino': 'cassino, casino card game, cazino, casio, casion, scopa, fishing card game, build, builds, cards, card game',
    'spades': 'spades, spade, spaids, trick taking, tricks, trump, bid, bidding, nil, partners, teams, cards, card game',
    'hearts': 'hearts, heart, black lady, queen of spades, shoot the moon, trick taking, tricks, pass, cards, card game',
    'yaniv': 'yaniv, yanive, yanniv, yanif, janiv, yaneev, assaf, asaf, low hand, cards, card game',
    'pinochle': 'pinochle, pinocle, pinockle, pinnocle, pinocchle, penuckle, pinuckle, pinnacle, clabyosh, klabyosh, clobyosh, klobyosh, klaberjass, kalabriasz, klob, clob, bezique, bidding, meld, trump, tricks, trick taking, partners, cards, card game',
    'chinese-patience': 'patience, solitaire, solitare, solataire, soliter, competitive solitaire, double solitaire, racing demon, nerts, pounce, dutch blitz, russian bank, spit, speed, klondike, chinese, cards, card game',
    'dogdoku-race': 'sudogku, sudogku race, sudoku dog, dogdoku, dog doku, sudoku race, sudoku, queens, queens puzzle, meowdoku, star battle, logic puzzle, puzzle race, race, racing, versus, online, multiplayer, dog, dogs, puppy',
    'dogdoku': 'sudogku, sudoku dog, dogdoku, dog doku, sudoku, suduko, soduku, sudoko, sodoku, queens, queens puzzle, meowdoku, star battle, logic puzzle, logic, puzzle, puzzles, brain, dog, dogs, puppy, puppies, dogdoku race, sudoku race, puzzle race, race, racing, versus, online, multiplayer, daily, daily puzzle, daily sudoku, puzzle of the day, challenge, challenge a friend, giant, big grid',
    'pocket-pet': 'tamagotchi, tamagochi, tamagotchie, tomagotchi, tamogotchi, virtual pet, pet, pets, nintendogs, talking tom, my talking tom, pou, neopets, webkinz, hatch, egg, animal, animals, look after, kids',
    'franchise-frenzy': 'adventure capitalist, adventure capitolist, adventure capitalists, idle, idle game, clicker, cookie clicker, tapper, tycoon, sports, sport, team, football, basketball, baseball, hockey, soccer, stadium, money, coins, business, kids',
    'dominoes': 'dominoes, domino, dominos, dominoe, domino run, domino rally, domino toppling, toppling, knock down, chain reaction, rube goldberg, building, build, 3d, kids',
    'dream-house': 'house, home, decorate, decorating, design, interior, dollhouse, doll house, sims, the sims, bloxburg, toca, room, rooms, bedroom, kitchen, furniture, build, builder, 3d, garden, pool, mansion, castle, glitter, sparkle, sparkly, unicorn, arcade, disco, theme park',
    'daily-five': 'wordle, wordel, wordl, wurdle, worldle, nyt, new york times, lingo, five letters, 5 letters, five letter word, guess the word, daily, daily puzzle, daily word, word of the day, puzzle of the day, every day, today, secret word, letters, word, words, word game, puzzle, puzzles, unlimited, versus, challenge a friend, turns, pvp, brain',
    'daily-fours': 'connections, conections, connection, nyt, new york times, only connect, daily, daily puzzle, puzzle of the day, every day, today, groups, categories, category, sort, sixteen, word, words, word game, puzzle, puzzles, brain',
    'bonus-round': 'bonus round, wheel of fortune, wheel, fortune, weel of fortune, final round, last round, bonus puzzle, hangman, hang man, guess the phrase, phrase, phrases, rstlne, r s t l n e, letters, vowel, vowels, consonants, buy a vowel, spin, game show, tv show, puzzle, puzzles, solve, word, words, word game, timer, race, live, versus, online, multiplayer, challenge, challenge a friend, two player, 2 player',
    'bonus-round-race': 'bonus round, wheel of fortune, wheel, fortune, final round, guess the phrase, phrase, hangman, letters, game show, race, racing, live, versus, online, multiplayer, word, words',
    'cryptograms': 'cryptogram, cryptograms, criptogram, cryptogam, cryptoquote, cryptoquip, cryptoquiz, crypto, celebrity cipher, cipher, cypher, code, codes, secret code, code breaker, codebreaker, decode, decoder, puzzle, puzzles, quote, quotes, famous quotes, sayings, letters, words, word game, substitution, brain, logic, cryptogram race, code race, race, racing, versus, online, multiplayer, challenge a friend, turns, pvp',
    'cryptograms-race': 'cryptogram, cryptograms, cryptogram race, cryptoquote, code race, secret code, cipher, quote, quotes, race, racing, versus, online, multiplayer, word, words',
    'firework-night': 'chicago, new york, skyline, baseball, ballpark, stadium, beach, castle, farm, mountains, mega finale, words, name, message, spell, letters, build a show, fireworks, firework, fire works, firecracker, sparkler, sparklers, rocket, rockets, boom, explosion, fourth of july, 4th of july, july 4, new year, new years, show, night sky, grand finale, record, share, kids',
    'calc-quest': 'calculator, calculator game, calculater, calc, math, maths, number, numbers, number puzzle, arithmetic, add, plus, minus, times, buttons, broken calculator, puzzle, puzzles, logic, brain, race, versus, online, multiplayer, challenge a friend, turns',
    'calc-quest-race': 'calculator, calculator race, math race, number race, math, numbers, race, racing, versus, online, multiplayer',
    'plate-spotter': 'license plate, license plates, licence, plates, car game, car games, road trip, travel, driving, trip, vacation, states, state, map, usa, america, capitals, geography, spot, spy, i spy',
    'comet-keys': 'typing, type, learn to type, touch typing, keyboard, keys, letters, words, space, comet, rocket, school, learning, educational',
    'math-mountain': 'math, maths, mathematics, arithmetic, numbers, learn math, math practice, homework, school, grade, kindergarten, first grade, second grade, third grade, fourth grade, fifth grade, sixth grade, seventh grade, eighth grade, middle school, counting, count, add, adding, addition, plus, subtract, subtracting, subtraction, minus, times, times tables, multiplication, multiply, multiplying, division, divide, dividing, divsion, multiplacation, long division, remainder, place value, tens and ones, decimals, decimal, tenths, hundredths, multiplying decimals, dividing decimals, negative numbers, integers, squares, square roots, exponents, powers, cubes, flash cards, math facts, tutor, learning, educational, ixl, prodigy, khan academy, math playground, mountain, climb',
    'dragon-speller': 'spelling, spell, spelling bee, spelling test, spelling list, words, school, homework, letters, dragon, dragons, eggs, learning, educational, grade, kindergarten',
    'tick-tock-shop': 'tick tock shop, tiktok shop, bakery, bake, baking, cooking, cook, kitchen, restaurant, diner, cafe, serve, orders, customers, cupcake, cupcakes, cookies, donuts, cake, upgrade, idle, time management, little shopkeeper, head baker, kids mode, clock, clocks, time, telling time, tell time, read a clock, money, coins, counting money, change, cash register, shop, store, quarters, dimes, nickels, pennies, learning, educational, coin sort, shopping list',
    'jam-room': 'music, midi, sheet music, learn a song, piano lessons, chords, tempo, organ, strings, music maker, piano, guitar, drums, drum, bells, xylophone, instrument, instruments, song, songs, sing, beat, band, record, keyboard, sound',
    'color-corner': 'color by number, colour by number, paint by number, coloring, colouring, coloring book, color, colour, paint, painting, pixel art, pixel, picture, art, draw, drawing, numbers, mystery colors, mystery, crayons, crayon, crayola, colering, colorring, coloring pages, colouring in, doodle, doodling, sketch, sketching, blank page, markers, art studio, glitter, mandala, fill, paint bucket, kids drawing, gallery, learn to draw, how to draw, drawing lessons, draw step by step, step by step drawing, tracing, trace, dot to dot, connect the dots, drawing for kids, art lessons, learn drawing',
    'treat-tray': 'chocolate fix, chocolate, challenge, challenge a friend, versus, chocolates, candy, cookie, cookies, treats, sweets, bakery, logic, logic puzzle, thinkfun, clues, sudoku, deduction, puzzle, puzzles, brain, shapes, colors, colours',
    'cube-coach': 'rubik, rubiks, rubix, rubics, rubicks, rubiks cube, rubix cube, magic cube, speed cube, 3x3, cube, cubes, twisty, puzzle, puzzles, solve, solver, how to solve, colors, colours, learn',
    pinball: 'pin ball, pinbal, pinbol, flipper, flippers, bumper, bumpers, arcade, ball, space, rocket, sports, animals, jungle, ocean, candy, plunger, high score, retro, quick, kids',
    'charge-rush': 'battery, batteries, charge, charger, charging, phone, phones, gadgets, plug, time management, arcade, drag, quick, kids',
  };
  // Plain words for each section of the home page, so "cards" or "board game" finds them all.
  const SECTION_WORDS = { board: 'board game, board games', word: 'word game, word games, words, spelling', guess: 'guessing game, guessing games, guess, guessing, party game', card: 'cards, card game, card games, deck', kids: 'kids, kids game, kid' };
  // Words that don't help tell games apart ("scrabble game" is the same as "scrabble").
  const SKIP = new Set(['game', 'games', 'the', 'a', 'an', 'of', 'and', 'play', 'playing', 'online', 'app', 'version', 'like', 'one', 'that', 'is']);

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const squash = (s) => s.replace(/ /g, '');
  // How many letters apart two words are (a swap of two letters next to each other counts as 1).
  function dist(a, b) {
    const m = a.length, n = b.length, d = [];
    for (let i = 0; i <= m; i++) { d[i] = [i]; }
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  }
  const slack = (len) => (len >= 8 ? 2 : len >= 5 ? 1 : 0);   // typos allowed for a word this long

  // Each game's searchable terms: its name first, then its keywords.
  const INDEX = GAMES.filter((g) => !g.hidden).map((g) => {
    const list = [g.name, g.name.replace(/^the /i, ''), ...(KEYWORDS[g.folder] || '').split(','), ...(SECTION_WORDS[g.section || 'kids'] || '').split(',')];
    const terms = list.map(norm).filter(Boolean).map((t, i) => ({ sq: squash(t), name: i < 2 }));
    // Single words that can be mixed with others ("drawing kids"): the name's words, section words and one-word keywords.
    // (A longer name like "cards against humanity" only counts as a whole, so "cards" doesn't find it.)
    const words = [g.name, ...(SECTION_WORDS[g.section || 'kids'] || '').split(','), ...list.filter((t) => !norm(t).includes(' '))];
    const tokens = new Set(words.flatMap((t) => norm(t).split(' ')).filter(Boolean));
    return { g, terms, tokens: [...tokens] };
  });

  // How well one game fits the search: 0 = not at all. `fuzzy` allows typos.
  function score(it, qn, fuzzy) {
    const qs = squash(qn);
    let best = 0;
    for (const t of it.terms) {
      if (qs.length < 2 && !t.name) continue;   // one letter: only our own names
      let s = 0;
      if (t.sq === qs) s = 100;
      else if (t.sq.startsWith(qs)) s = 80;
      else if (qs.length >= 3 && t.sq.includes(qs)) s = 60;
      else if (fuzzy && qs.length >= 5) {
        const tol = slack(qs.length);
        const whole = dist(qs, t.sq);
        if (whole <= tol) s = 50 - whole * 5;
        else if (t.sq.length > qs.length && dist(qs, t.sq.slice(0, qs.length)) <= tol) s = 40;   // still typing
      }
      if (s && t.name) s += 5;   // our own name wins a tie
      if (s > best) best = s;
    }
    // Several words ("drawing party", "scrabble game"): every word that counts has to fit this game somewhere.
    const words = qn.split(' ').filter((w) => w && !SKIP.has(w));
    if (words.length && qs.length >= 2 && (words.length > 1 || best === 0)) {
      const fits = (w) => it.tokens.some((k) => k === w || k.startsWith(w) || (fuzzy && w.length >= 5 && (dist(w, k) <= slack(w.length) || (k.length > w.length && dist(w, k.slice(0, w.length)) <= slack(w.length)))));
      if (words.every(fits)) best = Math.max(best, 30 + words.length);
    }
    return best;
  }
  function find(q) {
    const qn = norm(q);
    if (!qn) return null;
    let hits = INDEX.map((it) => ({ g: it.g, s: score(it, qn, false) })).filter((h) => h.s > 0);
    if (!hits.length) hits = INDEX.map((it) => ({ g: it.g, s: score(it, qn, true) })).filter((h) => h.s > 0);   // only then allow typos
    return hits.sort((a, b) => b.s - a.s || a.g.name.localeCompare(b.g.name)).map((h) => h.g);
  }

  const input = document.getElementById('q'), clear = document.getElementById('qx'), box = document.getElementById('results');
  if (!input || !box) return;
  function show() {
    const q = input.value;
    const found = find(q);
    clear.hidden = !q;
    document.body.classList.toggle('searching', !!found);
    if (!found) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = found.length
      ? `<div class="sechead"><div><h2 class="sec">🔍 ${found.length === 1 ? 'Found 1 game' : `Found ${found.length} games`}</h2><p class="secsub">Tap one to play!</p></div></div>`
        + `<div class="grid">${found.map(tile).join('')}</div>`
      : `<div class="sechead"><div><h2 class="sec">🔍 No games found</h2><p class="secsub">Try another word, like cards, drawing or words.</p></div></div>`;
  }
  input.addEventListener('input', show);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }          // hide the keyboard to see the games
    if (e.key === 'Escape') { input.value = ''; show(); }
  });
  clear.addEventListener('click', () => { input.value = ''; show(); input.focus(); });
  // ⭐ on a result works the same as on the home page
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fav]');
    if (!b) return;
    const f = b.dataset.fav;
    if (favs.has(f)) favs.delete(f); else favs.add(f);
    saveFavs(); render(); show();
  });
  // Coming back with the Back button can bring the old words back into the box.
  addEventListener('pageshow', show);
  show();
})();
