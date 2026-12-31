// What search engines and link previews see. Run: node tools/seo.mjs   (then node tools/release.mjs)
//   - puts the title, description, official address and preview picture in every James Games page (between the seo marks)
//   - asks search engines to leave the PRIVATE pages out
//   - writes sitemap.xml and robots.txt
// node tools/seo.mjs --check   changes nothing; fails if something is out of date or a game has no line in PAGES
// Only for James Games itself (jamesgames.online). The owner's other projects live in their own repos, some at addresses under
// this domain, and are meant to stay unlisted: never add, link or name them in anything this writes.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SITE = 'https://jamesgames.online/';   // the official address, also in CNAME
const root = new URL('../', import.meta.url), at = (f) => new URL(f, root);
const HOME = ['James Games: free online games to play solo or with friends',
  'James Games is a free website of card, board, word, guessing and kids’ games. Play solo or online with friends using a room code, on a phone, tablet or computer. No ads and nothing to download.'];
// folder: [what follows the name in the title, description]. No other company's game names here.
// (Mystery Colors has no tile, it's inside Color Corner, but people can still find it here)
const PAGES = {
  bingo: ['free online bingo with friends', 'Play free online bingo together. Start a room, share the code, and everyone marks their own card while the calls are read aloud. Great for small groups and big parties.'],
  'bonus-round': ['free word puzzle game', 'Pick a category, choose your letters, then solve the hidden phrase before time runs out! 1,500 free word puzzles to solve on your own, plus live games and challenges with friends.'],
  'brain-wager': ['free online trivia with friends', 'A free trivia game where you bet on how sure you are. Play live with friends, take your time with a quiz, or run a tournament.'],
  'math-mountain': ['free math practice for kids, K to 8th grade', 'Learn math with picture lessons, then practice problems that get harder as you go: counting, adding, times tables, division, decimals, negative numbers and more, from kindergarten to 8th grade. Free, with a daily warm-up.'],
  'calc-quest': ['free calculator number puzzles', 'Reach the goal number on a calculator with only a few odd keys and a few presses. 360 free number puzzles from easy to very tricky, with hints. Play solo, race friends online or challenge a friend to beat your time.'],
  'capture-the-flag': ['free online strategy board game', 'Hide your flag and your army of animals, then sneak across the board to grab the other side’s flag. A free strategy board game to play online.'],
  casino: ['free online card game', 'Play the classic card game Casino free: take table cards that match or add up to yours and build big piles. Against the computer or online with friends.'],
  pinball: ['free pinball game', 'Launch the ball, flip it back up and light up the table. A free pinball game with space, sports, animal, ocean and candy themes.'],
  'charge-rush': ['free quick game for kids', 'Plug in the gadgets before their batteries run out! A free, quick tapping game for kids that plays right in the browser.'],
  'chinese-patience': ['free online card game', 'A free race to get rid of all your cards. Build up the shared piles and load cards onto the other players. Against the computer or online with friends.'],
  'cube-coach': ['learn to solve a color cube, step by step', 'Solve your real twisty color cube one easy turn at a time. A free guide for kids: match your cube to the picture, then follow the turns.'],
  cryptograms: ['free secret code word puzzles', 'Crack the secret code! 500 free cryptogram puzzles with famous lines, movie quotes and old sayings, from easy ones with letters filled in to tricky ones with none, with hints when you want them. Play solo, race friends online or challenge a friend to beat your time.'],
  'daily-five': ['free daily 5-letter word game', 'Find the secret 5-letter word in 6 guesses. A new free word every day, the same for everyone, plus unlimited free play and challenges against friends.'],
  'daily-fours': ['free daily word puzzle', 'Sort 16 words into four secret groups. A free word puzzle with a new one every day, the same for everyone, and a result you can share without spoilers.'],
  dogdoku: ['free dog logic puzzle', 'Find the hidden dogs in this free logic puzzle. Climb the Dog Path on your own or race friends online.'],
  dominoes: ['build 3D domino runs free', 'Build giant 3D domino runs and knock them down. A free building game for kids that plays right in the browser.'],
  'doodle-telephone': ['free online drawing game with friends', 'Draw it, guess it, pass it on, and see how your word changed by the end. A free online drawing party game to play with friends.'],
  'draw-guess': ['free online drawing and guessing game', 'Draw a secret word while everyone races to guess it. A free online drawing game to play with friends, with teams too.'],
  'firework-night': ['free fireworks show maker', 'Tap the night sky to set off realistic fireworks: hearts, smiley faces, golden willows and a giant mega finale over a ball game, a beach, Chicago, Paris and more. Record your own show and share it with a link. A free fireworks game for kids that plays right in the browser.'],
  'echo-cave': ['free online word clue game', 'Give a one-word clue, but if two clues match they echo away! A free online team word game to play with friends.'],
  'family-game': ['free online party question game', 'Answer funny, open-ended questions, then vote for the best answer. A free online party game to play with friends.'],
  'fill-the-blank': ['free online party word game', 'Everyone sees the same clue and secretly writes one word to finish it. Try to match another player! A free online party word game.'],
  'franchise-frenzy': ['free sports team idle game', 'Tap, upgrade and hire coaches to build a sports team empire. A free idle game that plays right in the browser.'],
  'gem-hunt': ['free online word party game', 'Think of the answer nobody else will say: the rarest answers win. A free online party game to play with friends.'],
  'germ-patrol': ['free online team board game', 'Work together to stop the germs and find 4 cures before they spread. A free online board game where everyone is on the same team, or play every role yourself on one device.'],
  hearts: ['free online card game', 'Play Hearts free against the computer or online with friends. Dodge the hearts and the queen of spades, or try to shoot the moon.'],
  'surprise-slides': ['free online presentation party game', 'Give a talk with a surprise slide show you have never seen, live on camera with friends. Thousands of silly slide decks for kids and grown-ups, with stars, awards or just for fun.'],
  'if-you-were': ['free online party game', 'If your friend were a dessert, which one would they be? Pick what everyone else will pick in this free online party game.'],
  'island-builders': ['free online trading board game', 'Collect, trade and build roads, houses and castles across the island. A free online board game, with an easier version for younger kids.'],
  'letter-dash': ['free word game, online or on one device', 'Say a word that fits the topic, tap its first letter and pass it on before time runs out. A free word game to play online or on one device.'],
  'letter-lists': ['free online category word game', 'Roll a letter, then race to think of a word for every category. A free, fast online word game to play with friends.'],
  'mind-match': ['free online picture matching party game', 'Pick the pictures that fit the word and find out who thinks like you. A free online party game to play with friends.'],
  'mind-meter': ['free online party guessing game', 'One player gives a clue, and everyone guesses the secret spot on the meter. A free online party game to play with friends.'],
  pinochle: ['free online card game', 'Play four-handed partnership pinochle (Clabyosh) free, against the computer or online with friends, with a practice hand to learn on.'],
  'pocket-pet': ['free virtual pet game', 'Hatch your own pet, then feed it, play with it and watch it grow. A free virtual pet game that plays right in the browser.'],
  'secret-agents': ['free online team word game', 'One word, one number: give clues to help your team find its hidden agents first. A free online word game to play with friends.'],
  spades: ['free online card game', 'Play Spades free with a partner against the computer or online with friends. Guess your tricks, then win just that many.'],
  'tile-tycoon': ['free online business board game', 'Place tiles to build companies, buy shares and get rich in mergers. A free strategy board game against the computer or online with friends.'],
  'plate-spotter': ['license plate game for car trips', 'Spot license plates on a road trip, tap each state and fill in the whole US map. A free car game for kids that works without a signal.'],
  'comet-keys': ['free typing game for kids', 'Type letters and words to catch comets and rescue space friends. A free typing game for kids that adjusts to their speed.'],
  'dragon-speller': ['free spelling game for kids', 'Spell words to hatch dragon eggs. A free spelling game for kids: use your own school spelling list or words picked by grade.'],
  'tick-tock-shop': ['free bakery order game for kids and grown-ups', 'Bake cupcakes, add toppings and serve every customer before they leave, then upgrade your bakery. Kids mode adds coin, money and clock games between levels.'],
  'jam-room': ['free music maker for kids', 'Tap to play a piano, guitar, drums and bells, record your own song and share it with a link. A free music maker for kids that plays right in the browser.'],
  'color-corner': ['free coloring pages and drawing for kids', 'Color a picture, learn to draw it step by step, draw on a blank page or color by number. Free online coloring for kids: tap to fill a shape, or use pens, chalk, glitter and more, then save your art and share it.'],
  'mystery-colors': ['free color by number for kids', 'Color the numbered squares and find out what’s hiding. Free color by number for kids, where the picture is a secret until you finish it.'],
  'treat-tray': ['free logic puzzle for kids', 'Read the clues and work out where every treat goes in the tray. 240 free logic puzzles, or challenge a friend to the same puzzle.'],
  'two-truths': ['play online free with friends', 'Write two true things and one fib, then see who can spot the lie. A free online party game and icebreaker for friends and groups.'],
  'word-garden': ['free online word tile game', 'Make words from your letter tiles and grow them across the garden board. A free word game against the computer or with friends, at your own pace.'],
  'word-shake': ['free online word search game', 'Swipe letters to find words before time runs out. Only words nobody else finds score! A free, fast online word game to play with friends.'],
  yaniv: ['free online card game', 'Play Yaniv free against the computer or online with friends. Get your hand down to a few points, then call Yaniv!'],
};
// Listed in search, but not games
const OTHER = {
  'dream-house': ['My House: build a 3D house on James Games', 'Play free games to earn Bricks, then build and decorate your own 3D house room by room and visit your friends’ houses. Bricks are never sold.'],
  support: ['Support James Games', 'How to help cover the costs of running James Games. For grown-ups.'] };
// Never in search results. They still get a preview for texted links. [title, description]
const PRIVATE = {
  'bonus-round-race': ['Bonus Round Race · James Games', 'Solve the same hidden phrase live with friends, each with your own letters!'],
  challenge: ['Challenge · James Games', 'A friend challenged you to a puzzle! Tap to play, no account needed.'],
  challenges: ['Challenges · James Games', 'Your take-your-turn challenges with friends, your record and who you play most.'],
  'calc-quest-race': ['Calc Quest Race · James Games', 'Race friends online to reach every goal number first!'],
  'cryptograms-race': ['Cryptogram Race · James Games', 'Race friends online to crack the same secret quote first!'],
  'dogdoku-race': ['Sudogku Race · James Games', 'Race friends online to find the hidden dogs first!'],
  groups: ['Groups · James Games', 'Make a group to play with and invite people to join it.'],
  notifications: ['Notifications · James Games', 'Pick which notifications you get from James Games.'],
  night: ['Game night · James Games', 'See what we’re playing and when, and say if you’re coming.'],
  profile: ['Profile · James Games', 'A James Games player’s own page.'],
  stats: ['Leaderboard · James Games', 'Scores and medals from the games on James Games.'],
  vote: ['Vote together · James Games', 'Vote on which game to play next.'],
};

const check = process.argv.includes('--check'), off = [];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const read = (f) => readFileSync(at(f), 'utf8');
function save(f, text) {
  if (existsSync(at(f)) && read(f) === text) return;
  off.push(f); if (!check) writeFileSync(at(f), text);
}
const home = read('index.html');
const GAMES = new Function(`return ${/const GAMES = (\[[\s\S]*?\n\]);/.exec(home)[1]}`)();
const shown = GAMES.filter((g) => !g.hidden || PAGES[g.folder]).sort((a, b) => a.name.localeCompare(b.name));
const missing = GAMES.filter((g) => !(g.card ? OTHER : g.hidden && !PAGES[g.folder] ? PRIVATE : PAGES)[g.folder]).map((g) => g.folder);
if (missing.length) { console.error(`Add a line to PAGES in tools/seo.mjs for: ${missing.join(', ')}`); process.exit(1); }

function tags({ path, title, desc, img, app, hide, more = '' }) {
  const [src, w, h] = img, t = esc(title), d = esc(desc);
  return `<title>${t}</title>
<!-- seo: written by tools/seo.mjs -->
<meta name="description" content="${d}">
${app ? `<meta name="apple-mobile-web-app-title" content="${esc(app)}">\n` : ''}${hide ? '<meta name="robots" content="noindex">\n' : `<link rel="canonical" href="${SITE}${path}">\n`}<meta property="og:site_name" content="James Games">
<meta property="og:type" content="website">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}${src}">
<meta property="og:image:width" content="${w}">
<meta property="og:image:height" content="${h}">
<meta name="twitter:card" content="summary_large_image">
${more}<!-- /seo -->`;
}
function put(file, o) {
  const html = read(file), re = /<title>[^<]*<\/title>(\n<!-- seo: [\s\S]*?<!-- \/seo -->)?/;
  if (!re.test(html)) throw new Error(`no <title> in ${file}`);
  return html.replace(re, () => tags(o));
}
const OG = ['og.jpg', 1200, 630];
const thumb = (f) => [`${f}/thumb.jpg`, 960, f === 'charge-rush' ? 523 : 600];

const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'James Games', alternateName: ['JamesGames', 'jamesgames.online'], url: SITE };
let index = put('index.html', { path: '', title: HOME[0], desc: HOME[1], img: OG, more: `<script type="application/ld+json">${JSON.stringify(ld)}</script>\n` });
// plain links to every game, for anything that reads the page without running its scripts
index = index.replace(/<main id="games">(<noscript>[\s\S]*?<\/noscript>)?<\/main>/,
  () => `<main id="games"><noscript><ul>${shown.map((g) => `<li><a href="${g.folder}/">${esc(g.name)}</a>: ${esc(g.blurb)}</li>`).join('')}</ul></noscript></main>`);
save('index.html', index);
for (const g of shown) {
  const [what, desc] = PAGES[g.folder];
  save(`${g.folder}/index.html`, put(`${g.folder}/index.html`, { path: `${g.folder}/`, title: `${g.name}: ${what}`, desc, img: thumb(g.folder), app: g.name }));
}
for (const [f, [title, desc]] of Object.entries(OTHER)) save(`${f}/index.html`, put(`${f}/index.html`, { path: `${f}/`, title, desc, img: f === 'dream-house' ? thumb(f) : OG, app: f === 'dream-house' ? 'My House' : '' }));
for (const [f, [title, desc]] of Object.entries(PRIVATE)) {
  const race = { 'dogdoku-race': 'Sudogku Race', 'cryptograms-race': 'Cryptogram Race', 'calc-quest-race': 'Calc Quest Race', 'bonus-round-race': 'Bonus Round Race' }[f];
  save(`${f}/index.html`, put(`${f}/index.html`, { path: `${f}/`, title, desc, img: race ? thumb(f) : OG, app: race || '', hide: true }));
}
const urls = ['', ...shown.map((g) => `${g.folder}/`), ...Object.keys(OTHER).map((f) => `${f}/`)];
save('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
// Private pages aren't blocked here: a search engine has to be able to open them to see their noindex.
save('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);

if (check && off.length) { console.error(`Out of date: ${off.join(', ')}\nRun: node tools/seo.mjs`); process.exit(1); }
console.log(check ? `OK: ${urls.length} pages in the sitemap` : `${off.length} files changed, ${urls.length} pages in the sitemap`);
