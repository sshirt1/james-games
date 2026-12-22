// Secret Agents: the words on the cards. One word each, no brands or names of people.
// EASY: ages 6 to 10. REGULAR: the whole family (words with several meanings make good clues).
// engine.js never puts two words on one board that are too alike (like SNOW and SNOWMAN).
(function (root) {
  'use strict';
  const list = (t) => t.split(/[\s,]+/).filter(Boolean).map((w) => w.toUpperCase());
  const EASY = list(`
    dog, cat, rabbit, horse, cow, pig, sheep, goat, duck, chicken, frog, turtle, snake, lizard, mouse, squirrel, bear, wolf, fox, lion,
    tiger, monkey, elephant, giraffe, zebra, penguin, owl, eagle, parrot, shark, whale, dolphin, octopus, crab, bee, butterfly, spider, ant, snail, dinosaur,
    apple, banana, orange, grape, cherry, lemon, strawberry, watermelon, carrot, corn, potato, tomato, bread, cheese, egg, milk, juice, soup, pizza, sandwich,
    noodle, cookie, cake, candy, chocolate, pancake, popcorn, honey, butter, pickle, salt, sugar, pie, lollipop, cereal,
    sun, moon, star, cloud, rain, snow, wind, storm, rainbow, lightning, river, lake, ocean, beach, island, mountain, forest, desert, volcano, cave,
    tree, flower, leaf, grass, seed, garden, farm, rock, sand, mud, ice, fire, shell, stick,
    house, door, window, roof, kitchen, bed, pillow, blanket, chair, table, lamp, clock, mirror, stairs, bath, soap, towel, toothbrush, oven, fridge,
    school, teacher, pencil, crayon, paper, scissors, glue, book, desk, backpack, map, library, lunch, bell,
    car, bus, truck, train, boat, plane, bike, rocket, helicopter, tractor, wheel, road, bridge, tunnel,
    ball, kite, doll, puzzle, robot, balloon, drum, guitar, piano, whistle, swing, slide, tent, park, zoo, circus, party, present, music, movie,
    hat, shoe, sock, shirt, coat, glove, button, pocket, crown, glasses, umbrella, ring, scarf, belt,
    hand, foot, nose, ear, eye, mouth, tooth, hair, finger, knee, heart, bone,
    king, queen, knight, castle, dragon, pirate, treasure, wizard, witch, ghost, monster, giant, fairy, mermaid, superhero, clown, princess, sword,
    baby, doctor, farmer, chef, police, firefighter, astronaut, dentist, artist, soccer, baseball, bowling, race, hammer, ladder, bucket, broom, key, box, bag, rope,
    phone, camera, money, letter, flag, candle, nest, web, feather, tail, wing, bubble, magnet, mask, basket, spoon, fork, cup, plate, jar`);
  const REGULAR = list(`
    anchor, arrow, badge, bait, bank, bar, bark, barrel, bat, battery, beam, bench, bill, bit, blade, block, board, bolt, bow,
    bowl, brain, branch, brick, brush, bug, bulb, cabin, cable, calendar, canal, cannon, cap, capital, card, carpet, cast, cell, chain, chalk,
    change, channel, chart, chest, chip, church, clip, club, coach, code, coin, comet, compass, concert, cone, copper, cork, corner, cotton, court,
    cover, cowboy, crane, crash, cricket, cross, crow, crystal, current, curtain, cycle, deck, delivery, detective, diamond, diary, dice, dock, draft, drain,
    dress, drill, drop, dust, echo, elevator, engine, eraser, factory, fair, fan, fence, ferry, field, figure, file, film, fly, fog, fountain,
    frame, fuel, garage, gate, gear, gem, ghost, glass, globe, goal, gold, grill, guard, gum, gym, hall, harbor, hawk, helmet, highway,
    hole, honeycomb, hook, horn, hospital, hotel, iron, jacket, jail, jam, jewel, joker, judge, jungle, kettle, kick, kingdom, knot, lab, lace,
    lava, lawyer, light, line, link, lock, log, luck, lumber, magic, magnet, mail, marathon, marble, march, mark, market, match, medal, medicine,
    mill, mine, mint, model, mole, monument, mosquito, motor, mummy, museum, mushroom, nail, needle, net, newspaper, night, note, novel, nurse, nut,
    oil, opera, orbit, organ, oyster, pack, paint, palace, palm, pan, park, parachute, passport, paste, patch, path, peach, pearl, pepper, pilot,
    pin, pipe, pit, pitch, planet, plant, plastic, play, plot, plug, pocket, poison, pole, pool, port, post, pound, press, prince, prison,
    pump, punch, pyramid, quarter, racket, radar, radio, ranch, rattle, record, rhythm, ribbon, robe, rocket, roll, root, rose, ruler, rust,
    saddle, safe, sail, satellite, saw, scale, scarecrow, scene, scout, screen, screw, seal, season, shade, shadow, shed, shelter, ship, shop, shot,
    shuttle, signal, silk, silver, singer, skeleton, slip, sock, spike, spring, square, stable, stadium, staff, stage, stamp, statue, steam, steel, stick,
    stitch, strike, string, submarine, suit, swamp, switch, table, tank, tape, target, taxi, telescope, temple, theater, thief, thread, throne, thunder, ticket,
    tie, tip, tire, toast, torch, tower, track, trail, trap, triangle, trip, trumpet, trunk, tube, tuxedo, vacuum, valley, vampire, vault, velvet,
    violin, volume, wagon, waiter, wallet, watch, wave, wax, well, whip, wire, wood, wool, wrench, yard, zipper, zombie, avalanche, blizzard, canyon`);
  root.SA_WORDS = { EASY, REGULAR };
  if (typeof module !== 'undefined') module.exports = { EASY, REGULAR };
})(typeof window !== 'undefined' ? window : globalThis);
