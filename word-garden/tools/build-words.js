// Builds two of Word Garden's word lists:
//   words.txt     📚 All words: every word in the word list, odd ones like QI, ZA and XU too (about 168,000).
//   common.txt   the simplest words (about 39,000), for the computer players and Word Shake's grids.
// The list people play with, everyday.txt (🗣️ Everyday words), is made from these two by build-everyday.py: run it next.
//
//   node word-garden/tools/build-words.js path/to/enable1.txt path/to/scowl-2020.12.07/final
//
// Sources:
// - ENABLE (Enhanced North American Benchmark Lexicon), public domain, about 173,000 words:
//   https://github.com/dolph/dictionary/blob/master/enable1.txt
// - SCOWL (Spell Checker Oriented Word Lists) 2020.12.07 by Kevin Atkinson, sizes 10–35 (its common words):
//   http://wordlist.aspell.net/ (copyright notice in word-garden/SCOWL-COPYRIGHT.txt)
// Both keep words of 2–15 letters (a–z only) and take out swear words, slurs and grown-up words, since the
// game is for kids. To let a word back in (or keep another one out), edit the lists below and run this again.
const fs = require('fs');
const path = require('path');

// Whole words that are taken out (with their plurals and other endings listed one by one,
// because "hell" must go but "hello" must stay).
const WORDS = `
crap craps crapped crapping crapper crappers crappier crappiest crappy
damn damns damned damning damnit damndest damneder damnedest damnable damnably
hell hells hellish hellishly hellhole hellholes
piss pissed pisses pissing pisser pissers pissant pissants
ass asses arse arses arsehole assholes asshole
dick dicks dicked dicking dickhead dickheads
cock cocks cocksucker cocksuckers cocky cockier cockiest
prick pricks
tit tits titty titties titted
boob boobs boobies booby boobie
pussy pussies
penis penises penile vagina vaginae vaginal vaginally vaginas
sex sexed sexes sexing sexier sexiest sexily sexiness sexinesses sexy sexual sexually sexuality sexualities sexpot sexpots
orgasm orgasms orgasmic semen semens erection erections erectile horny
rape raped raper rapers rapes raping rapist rapists
turd turds
queer queered queerer queerest queering queerish queerly queers
homo homos
dyke dyked dykes dykey
chink chinks chinked chinky chinkier chinkiest
spic spics spick spicks
gook gooks gooky
retard retards retarded
nazi nazis
cum cums cumming
fag fags fagot fagots abo abos wog wogs jew jews jewed jewing spaz spazzes gyp gyps gypped gypping gypper gyppers
mulatto mulattos mulattoes lez lezzy lezzes lezzie lezzies darkey darkeys poon shiksa shiksas shikse shikses
anal anally anus anuses bollocks boner boners douche douched douches douching foreskin foreskins genital genitalia genitally genitals nipple nippled nipples orgies orgy smegma smegmas sodom sodomies sodomist sodomists sodomite sodomites sodomitic sodomitical sodomize sodomized sodomizes sodomizing sodoms sodomy
`.trim().split(/\s+/);

// Word beginnings that are taken out with every word that starts with them.
const ROOTS = ['fuck', 'shit', 'cunt', 'nigger', 'nigga', 'faggot', 'fagged', 'fagging', 'faggy', 'whore', 'slut', 'dildo', 'porn',
  'bitch', 'bastard', 'twat', 'wank', 'jizz', 'masturbat', 'kike', 'wetback', 'clit', 'scrotum', 'testicle', 'orgasm',
  'erotic', 'blowjob', 'motherf', 'bullshit', 'horseshit', 'jackass', 'dumbass', 'smartass', 'badass', 'hardass', 'kickass',
  'fellat', 'cunnil', 'pedophil', 'paedophil', 'pederast', 'buggery', 'bugger', 'pimp', 'hooker', 'prostitut',
  'gonorrh', 'syphil', 'condom', 'coitus', 'coital', 'copulat', 'fornicat', 'incest', 'nympho', 'lesbo', 'tranny',
  'spastic', 'cretin', 'darkie', 'darky', 'honkie', 'honky', 'redskin', 'squaw', 'coon', 'jap', 'japs', 'wop', 'dago', 'kraut', 'gringo', 'paki', 'yid', 'heeb', 'hebe',
];
// A few words that start with a root above but are fine.
const KEEP = new Set(['japan', 'japans', 'japanned', 'japanning', 'jape', 'japed', 'japer', 'japers', 'japeries', 'japery', 'japes', 'japing',
  'japingly', 'japonica', 'japonicas', 'coonhound', 'coonhounds', 'coonskin', 'coonskins', 'raccoon', 'cocoon', 'cocoons', 'tycoon',
  'pimpernel', 'pimpernels', 'pimple', 'pimpled', 'pimples', 'pimplier', 'pimpliest', 'pimply', 'buggeries', 'wopr', 'hebetate',
  'hebetates', 'hebetated', 'hebetating', 'hebetation', 'hebetations', 'hebetude', 'hebetudes', 'hebetic', 'heebie', 'heebies',
  'condominium', 'condominiums']);

// Newer words that many word games take but the ENABLE list (from the 1990s) doesn't have.
// QI, ZA and friends only go in the "All words" list; the rest go in both.
const ALL_EXTRA = 'qi qis za zas ew zen zens ok'.split(' ');
const BOTH_EXTRA = `emoji emojis selfie selfies app apps blog blogs blogged blogger bloggers blogging email emails emailed emailing
  online website websites texted texting texter texters podcast podcasts download downloads downloaded downloading upload uploads
  uploaded uploading username usernames hashtag hashtags smartphone smartphones laptop laptops
  duh fab vid vids meh doh eww bling glam emo wifi vlog vlogs vlogger vloggers vlogging meme memes gif gifs mic mics wiki wikis
  googled googling retweet retweets unfriend sudoku manga hangry staycation staycations frenemy frenemies bestie besties
  panini paninis boba matcha kombucha sriracha guac pho ramen chai chais queso kippah webpage webpages webcam webcams touchscreen
  touchscreens screenshot screenshots podcaster podcasters spam spams spammed spammer spammers spamming unfollow login logins logout
  scrunchie scrunchies ebook ebooks earbud earbuds cosplay emoticon emoticons spork sporks yoyo yoyos tweens velociraptor
  velociraptors photobomb barista baristas chillax ginormous upcycle upcycled crowdfund wannabe wannabes facepalm autocorrect
  cellphone cellphones skatepark skateparks jacuzzi jacuzzis pizzazz kaboom boink ribbit`.trim().split(/\s+/);

// In SCOWL's common words, but not something people would call a word (they stay in "All words" if ENABLE has them).
const NOT_COMMON = new Set('cs ms mes hes hims sames yous em mu sangs scotchs whiskys spreed swines weeing'.split(' '));

const [enableFile, scowlDir] = process.argv.slice(2);
if (!enableFile || !scowlDir) {
  console.error('usage: node word-garden/tools/build-words.js enable1.txt scowl-2020.12.07/final');
  process.exit(1);
}
const drop = new Set(WORDS);
const ok = (w) => /^[a-z]{2,15}$/.test(w) && (KEEP.has(w) || (!drop.has(w) && !ROOTS.some((r) => w.startsWith(r))));
const lines = (file, encoding = 'utf8') => fs.readFileSync(file, encoding).split(/\r?\n/).map((w) => w.trim());
// SCOWL sizes 10, 20 and 35 are its "common words" (size 35 is what small spell checkers use). Latin-1 files.
const common = new Set();
for (const kind of ['english', 'american']) {
  for (const size of [10, 20, 35]) for (const w of lines(path.join(scowlDir, `${kind}-words.${size}`), 'latin1')) if (ok(w) && !NOT_COMMON.has(w)) common.add(w);
}
for (const w of BOTH_EXTRA) if (ok(w)) common.add(w);
const all = new Set(common);
for (const w of lines(enableFile)) if (ok(w.toLowerCase())) all.add(w.toLowerCase());
for (const w of ALL_EXTRA) all.add(w);
const dir = path.join(__dirname, '..');
for (const [name, set] of [['words.txt', all], ['common.txt', common]]) {
  fs.writeFileSync(path.join(dir, name), [...set].sort().join('\n') + '\n');
  console.log(`${set.size} words written to ${name}`);
}
