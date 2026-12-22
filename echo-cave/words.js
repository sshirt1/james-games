// Echo Cave's secret words, written for this game. Each tunnel is a level: how hard a word is to clue and guess.
(function (root) {
  'use strict';
  const list = (t) => t.trim().split(/\s*,\s*/);
  const WORDS = {
    easy: list(`apple, balloon, banana, basket, beach, bear, bed, bee, bicycle, bird, birthday, blanket, boat, book, boots, bread,
      bridge, broom, bubble, bus, butterfly, button, cake, camel, camera, candle, candy, carrot, castle, cat, chair, cheese, cherry, chicken,
      chocolate, circle, circus, clock, cloud, clown, coat, cookie, corn, cow, crab, crayon, crown, cupcake, desert, dinosaur, doctor, dog,
      dolphin, donut, door, dragon, drum, duck, eagle, ear, egg, elephant, farmer, feather, fence, fire, fish, flag, flower, football, forest,
      fox, frog, garden, ghost, giant, giraffe, glasses, glove, goat, grandma, grape, grass, guitar, hammer, hat, helicopter, honey, horse,
      hospital, igloo, island, jacket, jelly, juice, jungle, kangaroo, key, king, kitchen, kite, ladder, lamp, lemon, library, lion, lizard,
      lunch, magnet, map, milk, mirror, monkey, moon, mountain, mouse, mushroom, nest, noodle, nurse, ocean, octopus, onion, orange, owl,
      paint, pajamas, pancake, panda, park, parrot, peanut, pencil, penguin, piano, picnic, pillow, pirate, pizza, planet, pocket, pony,
      popcorn, potato, present, princess, pumpkin, puppy, puzzle, queen, rabbit, rain, rainbow, river, robot, rocket, sailor, sandwich, school,
      scissors, seal, shadow, shark, sheep, shoe, shower, skateboard, sled, slide, snail, snake, snow, soap, soccer, sock, soup, spider,
      spoon, squirrel, star, strawberry, submarine, sun, swing, table, teacher, tent, tiger, toast, tooth, towel, tractor, train, treasure,
      tree, truck, turtle, umbrella, unicorn, vegetable, volcano, wagon, watch, waterfall, watermelon, whale, whistle, window, witch, wizard,
      wolf, worm, zebra, zipper, zoo`),
    tricky: list(`airport, alarm, alphabet, anchor, antenna, aquarium, astronaut, attic, audience, author, avalanche, avocado, bakery, bandage,
      barbecue, battery, beard, binoculars, blender, blizzard, bookmark, boomerang, bowling, bracelet, brain, breeze, bruise, bucket, cabin,
      cactus, calendar, canyon, captain, cardboard, carnival, carpet, cartoon, ceiling, cereal, champion, chef, chess, chimney, cinnamon,
      compass, concert, costume, cousin, cricket, dentist, detective, diamond, dictionary, disguise, doorbell, dough, driveway, earthquake,
      eclipse, elbow, elevator, engine, envelope, escalator, eyebrow, factory, fingerprint, firework, flashlight, fossil, fountain, freckle,
      freezer, garlic, glacier, glitter, gravity, gymnast, hammock, harvest, headache, hedgehog, hiccup, highway, hotel, hurricane, iceberg,
      invention, jewelry, judge, kettle, knight, knot, lantern, laundry, lawnmower, lightning, lullaby, luggage, magazine, magician,
      marathon, mask, medal, melon, menu, microscope, microwave, mosquito, museum, mustache, napkin, necklace, neighbor, newspaper, nightmare,
      oasis, orchestra, origami, oven, oxygen, palace, parachute, parade, passport, password, peacock, pepper, perfume, photograph, pilot,
      plumber, pottery, propeller, pyramid, quilt, raccoon, recipe, referee, refrigerator, restaurant, sandcastle, satellite,
      sawdust, saxophone, scarecrow, sculpture, seatbelt, secret, shampoo, shipwreck, skeleton, skyscraper, sleepover, slipper, sneeze, snorkel,
      spaghetti, stadium, stapler, statue, sticker, stomach, storm, suitcase, sunburn, sunrise, surgeon, surprise, tattoo, taxi, telescope,
      theater, thermometer, thunder, tornado, tourist, traffic, trampoline, translator, trophy, tunnel, twin, uniform, vacation, vacuum,
      vampire, violin, waiter, wallet, wedding, weekend, wheelchair, windmill, wrestler, yoga`),
    deep: list(`accent, advice, adventure, ancestor, apology, argument, autumn, bargain, blueprint, boredom, bravery, budget, camouflage,
      century, chaos, childhood, clue, comet, comedy, compliment, confidence, courage, curiosity, custom, deadline, democracy, detour, dilemma,
      discount, disaster, dream, echo, election, emergency, energy, evidence, evolution, excuse, fame, fashion, fiction, forecast, fortune,
      freedom, friendship, future, gossip, growth, guilt, habit, harmony, headline, heritage, hibernation, history, homesick, horizon, humor,
      illusion, imagination, instinct, insult, interview, jealousy, journey, justice, kindness, knowledge, language, laughter, legend, leftovers,
      loyalty, luck, lyrics, manners, maze, memory, midnight, migration, miracle, mischief, motivation, mystery, myth, negotiation, noise,
      nostalgia, opinion, opposite, optimist, orbit, paradise, patience, pattern, peace, permission, plot, poison, popular, pressure, privacy,
      profit, progress, promise, proof, punishment, question, reflection, rehearsal, reputation, rescue, reward, rhythm, riddle, rival, routine,
      rumor, sacrifice, scandal, schedule, shortcut, silence, soul, souvenir, speed, stranger, strategy, style, suspense, symmetry, talent,
      teamwork, temptation, tension, tradition, trust, truth, twilight, upgrade, vintage, volunteer, warranty, wilderness, wisdom, worry`),
  };
  root.EC_WORDS = WORDS;
  if (typeof module !== 'undefined' && module.exports) module.exports = { WORDS };
})(typeof window !== 'undefined' ? window : globalThis);
