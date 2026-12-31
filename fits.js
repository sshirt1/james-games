// 🎯 What each game suits, shared by the home page's picker (homeplay.js) and 🗳️ Vote together (vote/).
// What each game needs. on: [fewest, most] people online, each on their own device. pass: the same, sharing one device
// (📺 one shared device: a TV, computer or tablet is best, not a phone). best: the group size it's most fun with, shown on the
// home page's 🎉 live list (every game with on needs one; test/ways.test.mjs checks it sits inside on).
// solo: fun alone (against the computer, or a one-player game). min: a usual game in minutes (real games' average is
// used instead once there is one, JG_LENGTHS). age: the youngest it suits (a guess to adjust, not a rule).
// ch: has 📬 take-turns challenges with a friend (1: head to head, 'team': played together); keep it in step with CHALLENGE_GAMES
// and TOGETHER in pinochle/js/rivals.js. group: a 📬 group challenge for many people at once, by one link or a 🏘️ group
// invite (Brain Wager's quizzes and tournaments), listed under Challenge a friend in its own part. async: its online game is take-your-time, not live (so not on the home page's 🎉 live list).
// The home page's three ways to play (ways.js) read solo, ch and on from here. test/ways.test.mjs checks they agree with the games.
// A new game needs a line here, or the picker and the three ways to play leave it out.
window.JG_FITS = {
  'bingo': { on: [2, 190], best: [5, 50], min: 15, age: 5 },
  'bonus-round': { solo: 1, on: [2, 8], best: [2, 6], ch: 1, min: 5, age: 8 },   // 🏁 the live game is inside Bonus Round
  'brain-wager': { solo: 1, on: [2, 12], best: [3, 10], group: 1, min: 15, age: 9 },   // 📬 group: its quizzes and tournaments, for many people
  'calc-quest': { solo: 1, on: [2, 8], best: [2, 6], ch: 1, min: 5, age: 8 },   // 🏁 the race is inside Calc Quest
  'capture-the-flag': { solo: 1, on: [2, 4], best: [2, 4], min: 25, age: 8 },
  'casino': { solo: 1, on: [2, 4], best: [2, 4], min: 20, age: 8 },
  'charge-rush': { solo: 1, min: 5, age: 4 },
  'chinese-patience': { solo: 1, on: [2, 4], best: [3, 4], min: 20, age: 9 },
  'cryptograms': { solo: 1, on: [2, 8], best: [2, 6], ch: 1, min: 5, age: 9 },   // 🏁 the race is inside Cryptograms
  'cube-coach': { solo: 1, min: 20, age: 6 },
  'daily-five': { solo: 1, ch: 1, min: 5, age: 8 },
  'daily-fours': { solo: 1, min: 5, age: 8 },
  'dogdoku': { solo: 1, on: [2, 8], best: [2, 6], ch: 1, min: 5, age: 6 },   // 🏁 the race is inside Sudogku
  'dominoes': { solo: 1, min: 10, age: 4 },
  'doodle-telephone': { on: [3, 16], best: [5, 10], min: 20, age: 7 },
  'draw-guess': { on: [2, 16], best: [4, 10], ch: 'team', min: 15, age: 6 },
  'echo-cave': { on: [3, 10], best: [4, 8], min: 15, age: 7 },
  'family-game': { on: [3, 10], best: [4, 8], min: 20, age: 6 },
  'fill-the-blank': { on: [3, 12], best: [4, 8], min: 12, age: 6 },
  'firework-night': { solo: 1, min: 5, age: 4 },
  'franchise-frenzy': { solo: 1, min: 5, age: 6 },
  'gem-hunt': { solo: 1, on: [2, 8], best: [3, 8], min: 10, age: 6 },
  'germ-patrol': { solo: 1, on: [2, 4], pass: [2, 4], best: [2, 4], min: 40, age: 8 },   // 📱 solo: one person plays 2 to 4 roles on one device
  'hearts': { solo: 1, on: [2, 4], best: [4, 4], min: 30, age: 9 },
  'if-you-were': { on: [3, 10], best: [4, 8], min: 12, age: 6 },
  'surprise-slides': { on: [2, 10], best: [3, 10], pass: [2, 10], min: 15, age: 7 },   // 📺 pass: everyone on one screen
  'island-builders': { solo: 1, on: [2, 4], best: [3, 4], pass: [2, 4], min: 45, age: 6 },   // 6 with 🌈 Little Builders, its easier mode
  'plate-spotter': { solo: 1, local: [1, 8], min: 30, age: 5 },
  'comet-keys': { solo: 1, ch: 1, min: 8, age: 7 },
  'pinball': { solo: 1, min: 5, age: 5 },
  'dragon-speller': { solo: 1, min: 10, age: 5 },
  'math-mountain': { solo: 1, min: 10, age: 5 },
  'tick-tock-shop': { solo: 1, min: 10, age: 5 },
  'jam-room': { solo: 1, min: 10, age: 4 },
  'letter-dash': { on: [2, 8], best: [3, 6], pass: [2, 8], min: 10, age: 7 },
  'letter-lists': { solo: 1, on: [2, 8], best: [3, 6], ch: 'team', min: 12, age: 7 },
  'mind-match': { on: [2, 8], best: [3, 8], ch: 'team', min: 15, age: 6 },
  'mind-meter': { on: [2, 10], best: [4, 10], ch: 'team', min: 15, age: 8 },
  'color-corner': { solo: 1, min: 10, age: 4 },
  'pinochle': { solo: 1, on: [2, 4], best: [2, 4], min: 45, age: 12 },
  'pocket-pet': { solo: 1, min: 5, age: 4 },
  'secret-agents': { on: [2, 12], best: [4, 8], ch: 'team', min: 20, age: 8 },
  'spades': { solo: 1, on: [2, 4], best: [4, 4], min: 30, age: 9 },
  'tile-tycoon': { solo: 1, on: [2, 6], best: [3, 6], min: 45, age: 10 },
  'treat-tray': { solo: 1, ch: 1, min: 5, age: 6 },
  'two-truths': { on: [2, 16], best: [4, 10], ch: 1, min: 15, age: 7 },
  'word-garden': { solo: 1, on: [2, 4], best: [2, 4], async: 1, ch: 1, min: 30, age: 8 },
  'word-shake': { solo: 1, on: [2, 8], best: [2, 6], ch: 1, min: 10, age: 7 },
  'yaniv': { solo: 1, on: [2, 4], best: [2, 4], min: 20, age: 8 },
};
