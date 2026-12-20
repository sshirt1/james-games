// Words to draw, picked to be drawable and known by kids about 6–10.
// Easy: simple things. Medium: a bit more to draw. Hard: actions, places and trickier ideas.
(function (root) {
  'use strict';
  const W = {
    easy: `apple banana cat dog fish bird sun moon star tree flower house car bus boat ball hat shoe sock cup
      bed chair table door key book pencil clock cake cookie pizza egg ice cream lollipop candy heart smile
      snowman rainbow cloud rain snake spider bee ant butterfly frog duck pig cow horse sheep chicken mouse
      rabbit bear lion monkey elephant giraffe turtle whale octopus crab shark dinosaur dragon robot rocket
      kite balloon drum guitar bell gift crown ghost pumpkin cheese bread carrot corn grapes cherry pear
      lemon strawberry watermelon donut hot dog burger fries spoon fork bowl glasses umbrella phone train
      plane bike tent castle bridge mountain island volcano leaf grass mushroom cactus egg hand foot eye
      nose ear tooth bone baby sandwich teddy bear sunglasses ladder window candle sword shield flag
      snail worm owl penguin bat hammer cupcake popcorn`,
    medium: `airplane alligator astronaut backpack bathtub beach bicycle birthday broom bubble bucket camera
      campfire caterpillar chimney chocolate circus computer cowboy crayon cupboard dentist diamond doctor
      dolphin dragonfly elevator envelope fairy fence firefighter fireworks flashlight football garden
      ghost hamburger helicopter hippo igloo jellyfish kangaroo king queen knight ladybug lighthouse
      lizard magnet mermaid microphone mittens moose motorcycle necklace nest ninja paintbrush pajamas
      panda parachute parrot peacock pillow pirate planet playground police car present puppet puzzle
      race car raccoon rain boots robot dog roller coaster sailboat sandcastle scarecrow school bus
      scissors seahorse skateboard skeleton sled slide snowflake soccer spaceship squirrel stairs
      starfish submarine superhero swing taco tiger toaster toothbrush tornado tractor treasure
      trampoline treehouse trophy tv unicorn vampire wagon waterfall watermelon wizard witch zebra zipper
      zoo hot air balloon map compass bowling cheeseburger fire truck ice skates lemonade marshmallow
      owl pancake peanut pineapple porcupine pretzel rattle robot hand sneeze spider web sunflower
      swimming pool teapot tooth fairy toy box volcano wheelbarrow`,
    hard: `alarm clock allergy applause archery avalanche barbecue blizzard bouncy castle camping
      cartwheel checkmate chef choir clown car cobweb constellation daydream dizzy earthquake echo
      escalator explorer family fishing gardener gingerbread house gravity hiccup hide and seek high five
      homework hopscotch invisible jump rope karate laundry lightning magician marathon midnight museum
      nightmare orchestra photographer picnic pillow fight popcorn machine quicksand recycling referee
      sandstorm scuba diver shadow sleepwalking snore snowball fight spring break stopwatch sunburn
      surfing tag teacher thunderstorm time machine tightrope traffic jam treasure map tug of war
      upside down vacation video game waiter wedding wheelchair yawn yoga zip line juggling sneezing
      sleepover bubble bath brain freeze haunted house hot chocolate ice skating lemonade stand
      playing cards snow angel`,
  };
  // The lists are split on spaces, so words with a space in them are listed in MULTI too.
  const MULTI = ['ice cream', 'hot dog', 'teddy bear', 'police car', 'race car', 'rain boots',
    'robot dog', 'roller coaster', 'school bus', 'hot air balloon', 'fire truck', 'ice skates', 'robot hand',
    'spider web', 'swimming pool', 'tooth fairy', 'toy box', 'alarm clock', 'bouncy castle', 'clown car',
    'gingerbread house', 'hide and seek', 'high five', 'jump rope', 'pillow fight', 'popcorn machine',
    'scuba diver', 'snowball fight', 'spring break', 'time machine', 'traffic jam', 'treasure map', 'tug of war',
    'upside down', 'video game', 'zip line', 'bubble bath', 'brain freeze', 'haunted house', 'hot chocolate',
    'ice skating', 'lemonade stand', 'playing cards', 'snow angel'];
  function split(text) {
    let t = ' ' + text.replace(/\s+/g, ' ').trim() + ' ';
    const out = [];
    for (const m of MULTI) {
      const pat = ' ' + m + ' ';
      if (t.includes(pat)) { out.push(m); t = t.split(pat).join(' '); }
    }
    for (const w of t.trim().split(' ')) if (w) out.push(w);
    return [...new Set(out)];
  }
  const words = { easy: split(W.easy), medium: split(W.medium), hard: split(W.hard) };
  if (typeof module !== 'undefined' && module.exports) module.exports = words;
  else root.DrawGuessWords = words;
})(typeof window !== 'undefined' ? window : globalThis);
