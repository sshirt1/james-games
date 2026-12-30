// ✏️ Learn to draw: Color Corner's own pictures (pages.js), one part at a time, easiest first.
// A lesson is a page and its steps: [what to draw, [the page's shapes, by their place in PAGES[page].shapes]].
// Only the shapes in the steps are drawn (no ground, sun or clouds). Steps can be in any order: each step shows only
// the part of its shapes that isn't hidden behind a shape that comes later in the page.
// Progress is kept by the lesson's page key, so lessons can be added anywhere and moved around.
import { PAGES } from './pages.js';
const n = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);   // a to b

export const LESSONS = [
  ['cupcake', [['the frosting', [10, 11]], ['a cherry on top', [12, 13]], ['sprinkles', n(14, 21)], ['the wrapper', [8, 9]], ['a plate', [7]]]],
  ['fish', [['the body: a lemon shape', [3]], ['the tail', [4]], ['the fins', [5, 6, 12]], ['an eye', [8, 9, 10]], ['a smile and stripes', [11, 7]], ['bubbles', [21, 22, 23]]]],
  ['balloon', [['a big balloon', [7]], ['a band', [10]], ['the stripes', [8, 9]], ['stars', [11, 12, 13]], ['the basket', [15, 16, 17]], ['the ropes', [14]]]],
  ['icecream', [['whipped cream', [19]], ['a cherry', [20, 21]], ['sprinkles', n(24, 27)], ['a wafer', [22, 23]], ['the top scoop', [17]], ['the drips', [18]], ['two more scoops', [15, 16]], ['the cone', [13, 14]]]],
  ['rocket', [['the pointy nose', [18]], ['the rocket', [17]], ['a round window', [19, 20]], ['the fins', [15, 16, 23]], ['stripes', [21]], ['the bottom', [22]], ['flames', [13, 14]], ['stars', [6, 9, 10]]]],
  ['snowman', [['a top hat', [28, 29, 30]], ['the head', [27]], ['eyes and a carrot nose', [31, 32, 33]], ['a smile', n(34, 38)], ['a scarf', [39, 40, 41]], ['a middle snowball', [26]], ['a big snowball', [25]], ['stick arms', [24]], ['buttons', n(42, 45)]]],
  ['owl', [['the head', [16]], ['big eyes', n(17, 24)], ['a beak', [25]], ['wings', n(12, 15)], ['a fluffy tummy', [10, 11]], ['feet', [26, 27]], ['the body', [9]]]],
  ['penguin', [['the body', [13]], ['the face and tummy', [14]], ['flippers', [11, 12]], ['eyes', [15, 16]], ['a beak', [19]], ['cheeks', [17, 18]], ['a scarf', [20, 21, 22]], ['feet', [23, 24]]]],
  ['turtle', [['the bottom of the shell', [24]], ['the shell', [21]], ['the shell pattern', [22, 23]], ['the head', [13]], ['an eye, a smile and a cheek', [14, 15, 16]], ['legs', [18, 19, 20]], ['a tail', [17]]]],
  ['cat', [['the head', [13]], ['pointy ears', n(9, 12)], ['eyes', n(14, 19)], ['a nose and mouth', [24, 25]], ['whiskers', [20, 21]], ['cheeks and stripes', [22, 23, 26, 27, 28]], ['the tummy', [6]], ['paws', [7, 8]], ['the body', [5]], ['a curly tail', [4]]]],
  ['car', [['two wheels', n(30, 35)], ['the car', [20]], ['windows', [21, 22, 23]], ['a spoiler', [26]], ['lights', [24, 25]], ['a number', [27, 28]], ['a racing stripe', [29]]]],
  ['boat', [['waves', [29, 30]], ['the boat', [24, 25]], ['the mast', [18]], ['a big sail', [19, 20]], ['a small sail', [21, 22]], ['a flag', [23]], ['round windows', [26, 27, 28]], ['birds', [15]]]],
  ['house', [['the walls', [18]], ['the roof', [16, 17]], ['a chimney', [14, 15]], ['a door', [19, 20, 21]], ['flowers', [...n(25, 36), ...n(40, 51)]], ['flower boxes', [24, 39]], ['windows', [22, 23, 37, 38]], ['a round window', [52, 53]], ['a path', [54]]]],
  ['robot', [['the head', [8]], ['a face screen', [9]], ['eyes and a mouth', n(10, 14)], ['an antenna', [6, 7]], ['ears', [15, 16]], ['the neck and body', [17, 18]], ['a screen', [19, 20]], ['buttons', n(21, 24)], ['a belt', [25, 26]], ['arms and hands', n(27, 30)], ['legs and feet', n(31, 36)]]],
  ['elephant', [['a big ear', [17, 18]], ['the head', [16]], ['the trunk', [22, 23]], ['an eye and a cheek', [19, 20, 21, 25]], ['a smile', [24]], ['the body', [15, 26]], ['a tail', [13, 14]]]],
  ['puppy', [['floppy ears', [23, 24]], ['the head', [21]], ['a nose', [31, 32]], ['a spot', [22]], ['eyes', n(25, 30)], ['a mouth and tongue', [33, 34]], ['the tummy and paws', [16, 17, 18]], ['the body', [15]], ['a collar', [19, 20]], ['a waggy tail', [14]]]],
  ['bunny', [['the head', [27]], ['long ears', n(21, 24)], ['eyes', n(28, 33)], ['a nose, mouth and teeth', n(36, 39)], ['cheeks', [34, 35]], ['paws', [44, 45]], ['a carrot', [42, 43]], ['the tummy', [26]], ['feet', [40, 41]], ['the body', [25]]]],
  ['dino', [['the body', [27]], ['spikes', n(19, 26)], ['an eye', [31, 32, 33]], ['a smile, a nose and a cheek', [34, 35, 36]], ['an arm', [30]], ['the tummy', [28, 29]], ['spots', n(37, 40)], ['toes', [41]]]],
  ['butterfly', [['the head', [20]], ['the body', [18, 19]], ['top wings', [0, 1]], ['bottom wings', [2, 3]], ['wing patterns', [4, 5, 10, 11]], ['spots', [6, 7, 8, 9, 12, 13]], ['antennas', n(14, 17)], ['a happy face', [21, 22, 23]]]],
  ['unicorn', [['the mane', [8, 9]], ['the head and body', [7]], ['ears', [12, 13]], ['a horn', [10, 11]], ['a tail', [6]], ['an eye', n(14, 17)], ['a nose and a smile', [18, 19]], ['a cheek', [20]]]],
].map(([page, steps]) => ({ page, name: PAGES[page].name, steps: steps.map(([say, shapes]) => ({ say, shapes })) }));
export const LESSON = Object.fromEntries(LESSONS.map((l) => [l.page, l]));
// The shapes a lesson draws, in page order (back to front): [shape, its place in the page]
export const shapesOf = (l) => [...new Set(l.steps.flatMap((s) => s.shapes))].sort((a, b) => a - b).map((i) => [PAGES[l.page].shapes[i], i]);
