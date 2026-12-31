// Surprise Slides: the 🧒 Kids library (gentle, silly, nothing scary or rude). One item a line.
// {T} is the talk's topic (a plural or "stuff" word: socks, pancakes, homework), {N} a number, {P} a percent,
// {X} another topic, {W} a weekday. The deck maker (engine.js) mixes these at random, so every talk is different.
// Only ever add lines: nothing saved depends on their order, but keep them kind and easy to say out loud.
(function (root) {
  'use strict';
  const L = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const KIDS = {
    topics: L(`
      socks
      pancakes
      dinosaurs
      rainbows
      bubbles
      jelly beans
      robots
      snowmen
      puddles
      pillows
      spaghetti*
      penguins
      sandcastles
      kites
      marshmallows
      backpacks
      crayons
      pirates
      unicorns
      broccoli*
      shoelaces
      bedtime stories
      giant sandwiches
      paper airplanes
      tiny hats
      rubber ducks
      treehouses
      lunch boxes
      pajamas
      cupcakes
      superheroes
      sleepy cats
      dragons
      ice cream trucks
      cardboard boxes
      bouncy balls
      water balloons
      clouds
      snails
      sneezes
      hiccups
      haircuts
      homework*
      school buses
      dentists
      vegetables
      toothbrushes
      umbrellas
      mud pies
      flying carpets
      wizards
      space aliens
      the moon*
      volcanoes
      octopuses
      mermaids
      knights
      castles
      trampolines
      roller skates
      pizza toppings
      tacos
      fortune cookies
      lemonade stands
      garden gnomes
      sock puppets
      magic tricks
      cartwheels
      yawning*
      bubble baths
      pet rocks
      ladybugs
      hamsters
      goldfish
      grumpy geese
      very small horses
      giant pumpkins
      carrots
      cheese*
      waffles
      cereal*
      toast*
      noodles
      apples
      bananas
      watermelons
      popcorn*
      cookies
      chocolate milk*
      blanket forts
      board games
      snow days
      birthday parties
      sleepovers
      the tooth fairy*
      bedtime*
      alarm clocks
      lost mittens
      glitter*
      stickers
      slime*
      play dough*
      building blocks
      sidewalk chalk*
      bicycles
      skateboards
      swimming pools
      beaches
      seashells
      starfish
      sharks
      whales
      jellyfish
      frogs
      butterflies
      bees
      ants
      worms
      squirrels
      owls
      dogs
      puppies
      kittens
      bunnies
      hedgehogs
      llamas
      giraffes
      zebras
      elephants
      monkeys
      sloths
      pandas
      koalas
      kangaroos
      chickens
      cows
      sheep
      tractors
      fire trucks
      trains
      rockets
      submarines
      hot air balloons
      maps
      treasure chests
      secret clubs
      riddles
      knock-knock jokes
      silly walks
      funny faces
      whistling*
      singing in the shower*
      tickles
      pillow fights
      thunderstorms
      snowflakes
      leaves
      acorns
      mushrooms
      sunflowers
      cactuses
      pickles
      ketchup*
      hot dogs
      meatballs
      sprinkles
      lollipops
      grandmas
      grandpas
      baby brothers
      big sisters
      teachers
      lunch ladies
      librarians
      zookeepers
      astronauts
      chefs
    `),
    // Talk titles. A line with {T} gets a topic.
    titles: L(`
      Why {T} are secretly amazing
      The secret life of {T}
      Everything you need to know about {T}
      My big plan to bring {T} to school
      How {T} will change the world
      Top secret: the truth about {T}
      A short history of {T}
      Why the world needs more {T}
      {T}: a guide for beginners
      How to make friends with {T}
      10 things nobody tells you about {T}
      The trouble with {T}
      My business plan: {T} for everyone
      Building a whole city out of {T}
      What {T} dream about at night
      A day in the life of {T}
      Why {T} should be in charge
      How I learned to love {T}
      The great {T} mystery
      {T}: friend or foe?
      Inventing a brand new kind of {T}
      Why {T} and {X} are best friends
      The {T} Olympics
      How to train your {T}
      A field trip to the land of {T}
      My report on {T}, by an expert
      The science of {T}
      {T} in outer space
      Saving the {T}
      What if {T} could talk?
      What if everything was made of {T}?
      Let's vote for {T}!
      The {T} club: rules and members
      How to draw {T} in three easy steps
      Fun facts about {T}
      The future of {T}
      Why {T} are better than {X}
      My museum of {T}
      Starting a {T} restaurant
      The {T} weather report
      Dear {T}, thank you
      A treasure map to the best {T}
      The {T} news
      Living on an island of {T}
      How {T} saved the day
      The {T} rule book
      Cooking with {T}
      A song about {T}
      Why my pet loves {T}
      The {T} game show
      Becoming the world's best {T} expert
      Lost and found: {T}
      The {T} that ate my homework
      Under the sea with {T}
      How to keep {T} happy
      {T}: the movie
      The tallest pile of {T} ever
      Why {T} are always late
      How to say sorry to {T}
      The magic of {T}
      Planning a party for {T}
      The amazing {T} invention
      My summer with {T}
      {T} around the world
      The {T} superhero team
      Teaching {T} to dance
      How to find {T} in the wild
      A bedtime story about {T}
      The case of the missing {T}
      Why I would make a great {T} mayor
      Why cats are actually in charge
      How to win a staring contest with a goldfish
      The day it rained spaghetti
      My plan to live on the moon
      How to build the perfect blanket fort
      Why Tuesday is the best day
      Ten reasons to eat dessert first
      The secret language of dogs
      How to be a superhero on a school day
      Why the floor is lava
      My invention: shoes with wheels and wings
      How to talk to a dragon politely
      The great sock disappearance
      Why grown-ups love coffee so much
      How to make bedtime fun
      A tour of my imaginary castle
      The best way to eat a sandwich
      Why we should all have a pet dinosaur
      How to tie your shoes like a pro
      My life as a famous chef
      The world's slowest race
      How to make a rainbow at home
      Why the moon follows the car
      How to keep a secret
      The perfect recess
      Being a pirate for one whole day
      My plan for a candy factory
      How to clean your room in one minute
      Why vegetables are superheroes
      The king and queen of the playground
      How to build a robot friend
      Exploring the jungle in my backyard
      My job as a zookeeper
      How snowmen stay cool
      Why some socks never match
      A visit to the bottom of the ocean
      How to make the best lemonade
      My time machine trip
      The tallest sandcastle in history
      How to be a good listener
      Why penguins wear tuxedos
      The day my shadow ran away
      How to have the best birthday ever
      Why bedtime should be later
      The secret life of my backpack
      How to talk your way out of chores
      Why giraffes have long necks
      A spaceship made of cardboard
      How to become a wizard in five easy steps
      Why naps are amazing
      The mystery of the missing cookie
      How to throw the best paper airplane
      My plan to win the science fair
      If I were the boss of the world
      How to make your teacher laugh
      My favorite smell and why
      The great hamster escape
      How to bake a cake for a giant
      Why ducks quack so loud
      The best kind of weather
      How to stop the hiccups forever
      What I would do with a million balloons
      My new holiday: Sock Day
      Why mud is the best
      How bees make honey (probably)
      The secret to a really good hug
      Why some days feel extra long
      How to be brave at the dentist
      The rules of the imaginary game
      How to grow the biggest pumpkin
      My trip to the North Pole
      How to make a new friend
      A school for monsters
      Why we have two ears and one mouth
      The best pillow in the world
      How to be a detective
      My robot does my chores
    `),
    // Headings for slides with a list, a picture or a chart.
    heads: L(`
      Why this matters
      Key facts
      The big idea
      What experts say
      Things to remember
      Warning signs
      The plan
      How it works
      Our three big ideas
      What we found out
      The problem
      The answer
      Important rules
      Questions people ask
      Before and after
      What happened next
      Top secret
      The good news
      The not-so-good news
      What my grandma says
      Fun facts
      Lessons learned
      Where it all began
      The history
      The science part
      Step one
      A closer look
      Pay attention to this
      This is very important
      Do not skip this slide
      Please do not laugh
      The tricky part
      What scientists think
      Things that surprised me
      A quick reminder
      Just so you know
      How to spot one
      Why it works
      What could go wrong
      Ways to help
      My favorite part
      The part nobody talks about
      What the map shows
      How to get there
      Our team
      The rules of {T}
      All about {T}
      {T} facts
      What {T} need
      {T} by the numbers
      Where {T} live
      How {T} feel
      What {T} eat
      Why {T} are special
      The {T} test
      Famous {T}
      Hidden {T}
      {T}, explained
      The {T} plan
      More about {T}
      The truth about {T}
      My {T} diary
      Things {T} love
      Things {T} don't love
      Questions for {T}
      If {T} ruled the world
      The best {T} ever
      Spot the {T}
      Zoom in
      Here's the twist
      A big surprise
      The secret ingredient
      Remember this
      Do try this at home
      My best guess
      The research
      Our survey
      The results are in
      Look closely
      Big picture
      In my experience
      Breaking news
      Wait for it
      Exhibit A
      Exhibit B
      Plan B
      The fine print
      Moving on
      A quick story
      What I learned
      Ask me how
    `),
    // List lines (three go on a slide).
    bullets: L(`
      Always bring a spare sock
      Never trust a quiet goose
      Count to ten very slowly
      The answer is probably cheese
      Wear a helmet, just in case
      Ask a grown-up first
      Look both ways, twice
      It works better on Tuesdays
      Nobody knows why
      It's bigger than it looks
      Smaller than a jelly bean
      Faster than a sneeze
      Louder than a lunchroom
      Softer than a cloud
      Wiggle your toes
      Take a deep breath
      Don't forget to snack
      Sharing is caring
      Hide it under the bed
      Pretend you didn't see it
      Use your inside voice
      Say please and thank you
      Practice every day
      Bring a flashlight
      Wear your fanciest hat
      Dance like nobody's watching
      Always save one cookie
      Stay hydrated
      Brush your teeth after
      It's harder than it looks
      Easier than tying shoes
      It might be magic
      My dog agrees
      It smells a little funny
      It tastes like purple
      It makes a squeaky noise
      Don't tell the cat
      Watch out for puddles
      Keep it a secret
      Tell everybody
      Do it with a friend
      It takes about a hundred years
      Only on sunny days
      Never on a full moon
      Pack a lunch
      It's very sparkly
      It glows in the dark
      It fits in your pocket
      It's as big as a bus
      Nobody has ever done it
      My cousin tried it once
      It's a family tradition
      Grown-ups don't get it
      Kids are the experts
      Ask the nearest owl
      It needs more glitter
      Add extra sprinkles
      Use both hands
      Close your eyes and wish
      Hop on one foot
      Do it backwards
      Spin around three times
      Bring snacks for everyone
      Write it down
      Draw a map
      Follow the arrows
      Trust your nose
      Listen for the beep
      Wait for the bell
      Make a silly face
      Hum a little tune
      Clap twice
      Give it a name
      Give it a hug
      Feed it carrots
      Put it in the fridge
      Never put it in the fridge
      Keep it away from ducks
      Let it nap
      Read it a story
      Teach it a trick
      It loves the rain
      It hates Mondays
      It's afraid of vacuums
      It likes classical music
      It has three wheels
      It has no wheels at all
      Made of recycled cardboard
      Powered by giggles
      Runs on pancakes
      Charges in the sun
      Comes in every color
      Only comes in beige
      Batteries not included
      Some assembly required
      Handle with care
      Very wobbly
      Extremely bouncy
      Slightly sticky
      Surprisingly heavy
      Light as a feather
      It's mostly air
      It has a secret door
      There's a tiny elevator
      It talks in its sleep
      It sings when it's happy
      It turns blue when nervous
      It can't whistle yet
      It's learning to read
      It's very good at hide and seek
      It always wins at tag
      It's a terrible swimmer
      Great at math, bad at spelling
      Loves knock-knock jokes
      Tells the best stories
      Snores really loud
      Always says hello
      Waves at airplanes
      Collects bottle caps
      Keeps a diary
      Has a best friend named Steve
      Lives in a shoe
      Moved here from the moon
      Was born on a Thursday
      Is older than my grandpa
      Turns 100 next week
      Has never seen snow
      Has seen too much snow
      Can count to a million
      Knows every dinosaur
      Eats cereal for dinner
      Only drinks bubble tea
      Puts ketchup on everything
      Never eats crusts
      Sleeps upside down
      Wakes up at 4 a.m.
      Stays up way too late
      Takes 12 naps a day
      Gets lost in the mall
      Always finds the remote
      Never finds matching socks
      It's in the junk drawer
      It's behind the couch
      Check your other pocket
      It was in the car the whole time
      Grandma has it
      The dog ate it
      It rolled under the fridge
      It flew away
      It's on the roof somehow
      Step 1: don't panic
      Step 2: panic a little
      Step 3: have a snack
      Wear sunscreen
      Bring an umbrella
      Bring two umbrellas
      Don't feed the seagulls
      Leave no crumbs behind
      Clean up afterward
      Say sorry if you bump it
      High-five everybody
      Celebrate with a dance
      Take a bow
      Ring the bell
      Blow the whistle
      Shout hooray
      Whisper it to a tree
      Write a thank-you note
      Make it a holiday
      Put it in the newspaper
      Tell the principal
      Call the mayor
      Ask the zookeeper
      Check with the librarian
      Look it up in a big book
      It's on page 47
      Scientists are still checking
      Results may vary
      Not tested on hamsters
      Approved by my mom
      My teacher said maybe
      Probably fine
      Definitely not fine
      Totally safe, I think
      Mostly harmless
      A little bit spicy
      Way too spicy
      Needs more salt
      Tastes like chicken
      Tastes like victory
      Smells like rain
      Sounds like a kazoo
      Feels like a hug
      Looks like a potato
      Looks like my uncle
      Shaped like a star
      Round on one side
      Pointy on the other
      Fuzzy in the middle
      Fun for the whole family
      Not for pets
      Pets love it
      It's on sale
      It's priceless
      Costs three buttons
      Trade it for a sticker
      It's worth a million dollars
      It's free on Fridays
      Get there early
      There's a long line
      Wear comfy shoes
      Bring a pillow
      Don't forget your pajamas
      Snacks are allowed
      No running near it
      Running is required
      You'll need a cape
      Capes are optional
      Bring a sidekick
      Ask your best friend
      Tell your parents
      Tell your goldfish
      Make a wish
      Cross your fingers
      Knock on wood
      Count the clouds
      Follow the ducks
      Listen to the wind
      Trust me on this
      I read it somewhere
      I saw it in a dream
      It happened to a friend of a friend
      I made this one up
      This is 100% true
      This part is a guess
    `),
    // Big bold sentences, one to a slide.
    claims: L(`
      {T} are the future.
      This changed everything.
      Nobody saw it coming.
      {P}% of kids agree.
      {P}% of grown-ups have no idea.
      {N} out of 10 dogs approve.
      It's bigger than we thought.
      We need more {T}. Now.
      This is not a drill.
      Trust the {T}.
      It all started with one sock.
      And then the cat got involved.
      It was a Tuesday.
      I was not ready.
      Everyone was shocked.
      Some people cried. (Happy tears.)
      The answer was right there all along.
      Spoiler: it's {T}.
      {T} never sleep.
      {T} can't be stopped.
      This is my best idea ever.
      Science says yes.
      Science says... maybe?
      This is where it gets weird.
      Hold on tight.
      Wait. There's more.
      Plot twist!
      It's called teamwork.
      The end? Not yet.
      {N} {T} can't be wrong.
      We did the math.
      The math did not work.
      Let's give it a round of applause.
      This is the best slide.
      You'll want to remember this.
      Write this down.
      Never forget.
      Seriously, never forget.
      Breaking news: {T}!
      Everything is fine.
      We're going to need a bigger box.
      It's not a phase.
      I have questions.
      Just look at it.
      Wow.
      Imagine that.
      Think about it.
      Let that sink in.
      This is my favorite slide.
      Don't try this without a grown-up.
      Do try this at home.
      Ta-da!
      It's {W}, so anything can happen.
      Every {W} at noon.
      The secret is: practice.
      The secret is: more sprinkles.
      Be kind to {T}.
      {T} are people too. Kind of.
      {T} rule. {X} drool.
      All we need is {T}.
      Also, I like {X}.
      Nobody has ever asked me this.
      I'm glad you asked.
      Big if true.
      Small but mighty.
      We are the champions of {T}.
      {N} years in the making.
      Over {N} happy customers.
      Over {N} million served.
      Coming soon to a backyard near you.
      Now with extra wiggle.
      Now in rainbow colors.
      New and improved!
      As seen in my dreams.
      This one's for Grandma.
      Gold medal idea.
      Ten out of ten.
      Five stars. Would do again.
      It's simple, really.
      It's complicated.
      Even the teacher was impressed.
      And that's how the cookie crumbles.
      That's the whole story.
      Okay, almost the whole story.
      No more questions. (Just kidding.)
      You can't make this up.
      History was made.
      The crowd went wild.
      Then the lights went out.
      Luckily, I had a flashlight.
      We'll talk about the goat later.
      Yes, really.
      It's a secret. I can't tell you.
      Okay, I'll tell you.
      Everyone wanted one.
      Nobody wanted one.
      Except me.
      The {T} are watching.
      {T} make everything better.
      Even on a rainy day.
      Especially on a rainy day.
      It's all about {T}.
      It was never about {T}.
      Remember: {X}.
      One word: {T}.
      Two words: more {T}.
    `),
    // Made-up quotes. A speaker is picked at random.
    quotes: L(`
      I've never seen so many {T} in my life.
      Wow, just wow.
      Is this a real slide?
      Could I have a little more, please?
      This is the best day ever.
      I knew it all along.
      Nobody listens to me.
      Can we do it again?
      Snacks first, then questions.
      Life is like a sandwich.
      Always follow your nose.
      I'd give it five stars.
      It's not a mess, it's art.
      Be the {T} you want to see.
      Dream big, nap often.
      Every day is a good day for {T}.
      I'm not sure what's happening.
      Hold my juice box.
      That's a lot of {T}.
      Believe in yourself and also in {T}.
      I tried it once. Never again.
      I tried it once. Every day since.
      You miss every shot you don't take.
      Brush your teeth, follow your dreams.
      The best things in life are sticky.
      Why not?
      Just keep wiggling.
      I am the boss of this house.
      Bark bark. (That means yes.)
      Meow. (That means no.)
      Ribbit.
      Who put this here?
      It's a bird! It's a plane! It's {T}!
      Practice makes pancakes.
      I'll think about it.
      Ask me again after lunch.
      That's above my pay grade.
      Is it snack time yet?
      Please clap.
      More cowbell!
      I have a great idea.
      I have a terrible idea.
      This one goes in the scrapbook.
      Look on the bright side.
      Even monsters need hugs.
      Be brave, be kind, bring snacks.
      Don't count your chickens. Count your {T}.
      Every cloud has a silver sock.
      It's raining {T}!
      You can't spell fun without {T}. Wait.
      A {T} a day keeps the boredom away.
      I'm not crying, you're crying.
      Best. Day. Ever.
      This is my happy place.
      Somebody call the zookeeper.
      Let's ask the class.
      Five more minutes, please.
      That's what I'm talking about!
      You're going to love this part.
      Nobody move.
      I can explain.
      It wasn't me.
      It was a little bit me.
      Go big or go home.
      Go home and take a nap.
      Everything I know, I learned from {T}.
      They said it couldn't be done.
      Hooray!
      Not bad for a {W}.
      I said what I said.
      Let's make it official.
      This deserves a sticker.
      Keep calm and carry {T}.
      Splendid!
      Look, a squirrel!
      I've been waiting all year for this.
      Same time next week?
      We're gonna need more glue.
      My lips are sealed.
      Trust the process.
      Trust the {T}.
      Who wants cake?
      A little help, please?
      Be like water. Unless it's bath time.
      Shhh. The {T} are sleeping.
      Laugh first, ask questions later.
      I'm a professional.
      I've got a feeling about this.
      Sounds fake, but okay.
    `),
    speakers: L(`
      Grandpa Gus
      Aunt Penny
      a very wise owl
      my goldfish, Bubbles
      Captain Sprinkles
      the Tooth Fairy (probably)
      a famous scientist
      the lunch lady
      a pirate named Pete
      my teddy bear
      a talking pancake
      the school principal
      Professor Noodle
      Dr. Wigglesworth
      a dog named Biscuit
      a cat who knows things
      the mayor of Snack Town
      Sir Reginald the Brave
      Queen Marshmallow
      a robot from the future
      the moon
      a friendly dragon
      a sleepy sloth
      my little brother
      my big sister
      the coach
      a squirrel in the park
      Mrs. Puddleton
      a very old turtle
      the ice cream truck driver
      a mermaid I met once
      the boss of the playground
      an alien named Zib
      a snowman (before he melted)
      a wizard with a long beard
      the mailman
      a penguin in a bow tie
      Chef Spatula
      a llama with opinions
      Grandma Rose
      Uncle Bob
      everybody's mom
      a giraffe, looking down
      the librarian, quietly
      an astronaut, from space
      Mr. Socks
      Little Miss Muffin
      the Easter Bunny's cousin
      a garden gnome
      a frog on a log
      the weather lady
      a knight in shiny armor
      the referee
      a famous chef
      my future self
      a ghost who is very nice
      the bus driver
      a hamster on a wheel
      the world's best babysitter
      a sock puppet
    `),
    // Chart titles.
    charts: L(`
      How much I love {T}
      {T} over time
      Where {T} come from
      What {T} are made of
      Favorite {T}, by color
      Who likes {T} the most
      How many {T} fit in a backpack
      Snack levels over time
      Happiness before and after {T}
      Giggles per minute
      Time spent looking for socks
      How loud the lunchroom gets
      Pancakes eaten per day
      My energy during the day
      How fast {T} can run
      {T} vs {X}: who wins?
      What's inside a {W}
      How my week went
      Bedtime: what I want vs what happens
      Where my allowance goes
      How many hugs I need
      Hours spent thinking about {T}
      The {T} survey results
      How sleepy I am
      Dog walks per week
      Things in my pocket
      What the class voted for
      How tall {T} grow
      How much {T} cost (in stickers)
      Rain vs sunshine
      Recess minutes vs math minutes
      Who ate the cookies
      How often {T} sneeze
      My mood during homework
      Popular {T} this year
      How shiny {T} are
      Best days for {T}
      My spelling test scores (sort of)
      How brave I feel
      Excitement levels
      How much the cat cares
      Banana ripeness
      Holes in my socks
      The great {T} count
      Time until summer
      Number of questions I asked
      How many times I said "wow"
      Where {T} like to sleep
      What {T} want for their birthday
      Noise level at my house
      The ice cream chart
      How much room is left in my brain
      {T} I have seen this week
      Stuff under my bed
      Messiness of my room
      Puddles I jumped in
      How much {T} weigh (in elephants)
      Smiles per hour
      Hiccups by day
      The snow day forecast
    `),
    // Short labels for bars, pie slices and the like.
    labels: L(`
      Me
      My dog
      Mom
      Dad
      Grandma
      The cat
      Teachers
      Kids
      Grown-ups
      Aliens
      Pirates
      Robots
      Monday
      Friday
      Weekends
      Lunch
      Recess
      Bedtime
      Breakfast
      Snacks
      Pizza
      Tacos
      Broccoli
      Ice cream
      Cookies
      Cheese
      Pickles
      Sprinkles
      Socks
      Hats
      Shoes
      Pillows
      Blankets
      Cardboard
      Glitter
      Slime
      Sand
      Mud
      Rain
      Sunshine
      Snow
      Clouds
      Wind
      Thunder
      Rainbows
      Bubbles
      Balloons
      Stickers
      Crayons
      Markers
      Glue
      Tape
      String
      Buttons
      Magic
      Luck
      Love
      Hope
      Giggles
      Wiggles
      Naps
      Hugs
      High-fives
      Noise
      Quiet
      Yes
      No
      Maybe
      Not sure
      Definitely
      Never
      Always
      Sometimes
      A lot
      A little
      Too much
      Just right
      Big
      Small
      Medium
      Huge
      Tiny
      Fast
      Slow
      Loud
      Soft
      Sticky
      Shiny
      Smelly
      Fuzzy
      Bumpy
      Cold
      Hot
      Spicy
      Sweet
      Sour
      Crunchy
      Squishy
      Red
      Blue
      Green
      Purple
      Orange
      Yellow
      Pink
      Sparkly
      Dragons
      Unicorns
      Dinosaurs
      Penguins
      Llamas
      Ducks
      Squirrels
      Frogs
      Owls
      Bees
      Worms
      Ghosts
      Wizards
      Knights
      Kings
      Queens
      Chefs
      Doctors
      Astronauts
      Firefighters
      My brother
      My sister
      The baby
      The neighbor
      The mailman
      The moon
      The sun
      Mars
      The ocean
      The park
      School
      Home
      The car
      The bus
      The fridge
      The couch
      Under the bed
      Backpack
      Pocket
      Lunchbox
      Toy box
      Closet
      Bathtub
      Treehouse
      Downstairs
      Upstairs
      Outside
      Inside
      Morning
      Night
      Noon
      Summer
      Winter
      Spring
      Fall
    `),
    // Picture slides: emoji, then ~ and a caption (or no caption: the presenter explains).
    pictures: L(`
      🦖🍕 ~ The first pizza delivery
      🐧🏖️ ~ On vacation
      🐱👑 ~ The real boss
      🧦🧦🧦🧦🧦🧦 ~ The missing ones
      🚀🌙🧀 ~ The moon mission
      🐌🏁 ~ The winner
      🌈🦄 ~ Proof
      🐶📚 ~ Doing homework
      🍌🍌🍌 ~ Our budget
      🧁🧁🧁🧁 ~ Plan A
      🐸👑 ~ The prince
      👽🛸 ~ Visitors
      🦒🎈 ~ Too tall
      🐢💨 ~ Top speed
      🏰🐉 ~ Home sweet home
      🧙‍♂️🪄✨ ~ How it works
      🐻🍯 ~ The problem
      🐝🌻 ~ Teamwork
      🍳🥞🧇 ~ The menu
      🎈🎈🎈🏠 ~ Moving day
      🌋🍦 ~ Hot and cold
      ⛄☀️ ~ Uh oh
      🐙🎸 ~ The band
      🦆🦆🦆🦆🦆 ~ The audience
      🐼🍃 ~ Lunch break
      🦥⏰ ~ Running late
      🐒🍌🍌 ~ Fair share
      🧸🛌 ~ Bedtime
      🚂🐄 ~ The cow express
      🎩🐇 ~ The trick
      📦📦📦🐱 ~ The cat's house
      🏴‍☠️🗺️💰 ~ Treasure
      🦕🦕🦖 ~ The meeting
      🐠🐟🐡 ~ The swim team
      🌧️☂️🐸 ~ Weather report
      🦄🍩 ~ Breakfast
      🧠💡 ~ The idea
      💤💤💤 ~ After lunch
      🎂🎉🦖 ~ Party time
      🐔🥚❓ ~ The big question
      🍕🍕🍕🍕🍕 ~ Dinner
      🌵🥤 ~ Thirsty
      🐳🛁 ~ Bath time
      🎒📚😴 ~ Monday
      🏖️😎 ~ Friday
      🤖❤️ ~ True friends
      🦉📖 ~ Story time
      🐶🛹 ~ Cool dog
      👻🍪 ~ Midnight snack
      🌟🌟🌟🌟🌟 ~ Reviews
      🦔🎈 ~ Careful
      🐘🐭 ~ Best friends
      🍎🐛 ~ Somebody's home
      🌙🐺🎵 ~ Night song
      🧜‍♀️🐚 ~ Phone call
      🚒🐈🌳 ~ Rescue
      🦩🦩🦩 ~ The dance team
      🐿️🥜🥜🥜 ~ Savings plan
      🍿🎬 ~ Movie night
      🏆🐌 ~ Champion
      🧦🍝 ~ A terrible mix
      🎨🐘 ~ The artist
      🌍🤗 ~ Big picture
      🛸🐄 ~ Missing cow
      🍪🍪➖🍪 ~ The math
      🥕🐰💪 ~ The secret
      🦁😴 ~ Shh
      🐣🎂 ~ Day one
      ⚽🐕 ~ Goal!
      🧊🐧🧊 ~ The neighborhood
      🍔🍟🥤 ~ Balanced meal
      🎤🐔 ~ The singer
      🦋🌸🦋 ~ Spring
      🍂🍂🐿️ ~ Fall
      ❄️⛄❄️ ~ Winter
      🌞🍉 ~ Summer
      🐙🧦🧦🧦🧦🧦🧦🧦🧦 ~ Laundry day
      🐢🏠 ~ Always home
      🍦🍦🍦🍦 ~ Tower
      🐊🦷 ~ Dentist day
      🎪🐘🤹 ~ Show time
      🛶🦫 ~ The builder
      🐑🐑🐑💤 ~ Counting
      🧲🍴 ~ Attracted to food
      🔦👻 ~ Not so scary
      🐟🚲 ~ Not a good idea
      🐕‍🦺🦮 ~ The helpers
      🎻🐱 ~ Practice
      🍓🍓🍓🍫 ~ Dessert plan
      🧹✨ ~ Clean room (almost)
      🐞🌿 ~ Tiny world
      ❓ ~
      🤔 ~
      😱 ~
      🎉 ~
      🦖 ~
      🍕 ~
      🐙 ~
      🧀 ~
      🐳 ~
      🌈 ~
      🦄 ~
      🚀 ~
      🐧 ~
      🧦 ~
      🦒 ~
      🥦 ~
      🎈 ~
      🍩 ~
      🐸 ~
      ⛄ ~
      🐢🐢 ~
      🐱🐶 ~
      🍎🍌 ~
      ☀️🌙 ~
      🐝🍯 ~
      🎃👻 ~
      🧙‍♀️🐈‍⬛ ~
      🌊🏄 ~
      🎯 ~ Nailed it
      📈🍪 ~ Cookie sales
      📉🥦 ~ Broccoli sales
      🗿 ~ Very serious
      🧩 ~ The missing piece
      🔑 ~ The key
      🎁 ~ The surprise
      🪁🌬️ ~ The windy day
      🛼🐧 ~ Fast penguin
      🦘📦 ~ Delivery
      🐫🌵🐫 ~ The long walk
      🦜💬 ~ It said this
      🐈💻 ~ Working from home
      🐕📬 ~ Mail day
      🏕️🔥🍢 ~ Camping
      🚲🦆🦆 ~ Bike parade
      🍋🍋🍋💧 ~ Lemonade
    `),
    // "Next steps" style slides.
    stepHeads: L(`
      Next steps
      What happens now
      The plan from here
      How to get started
      Your homework
      What you can do today
      The road ahead
      Coming up next
      Three easy steps
      How we get there
      Our to-do list
      Before you go
      The big plan
      What I need from you
      How to help
    `),
    steps: L(`
      Find some {T}
      Tell a friend about {T}
      Practice every morning
      Get a bigger backpack
      Ask your grown-up
      Build a model out of blocks
      Make a poster
      Start a club
      Have a snack
      Take a nap
      Write a song about it
      Do a little dance
      Count to a hundred
      Paint it purple
      Wait for a sunny day
      Get a cape
      Find a sidekick
      Train the dog
      Call Grandma
      Check under the couch
      Read a book about it
      Draw a map
      Follow the map
      Go on an adventure
      Pack some snacks
      Buy a big umbrella
      Plant a seed
      Water it every day
      Keep it a secret
      Tell everyone
      Clean your room (sorry)
      Brush your teeth
      Put on pajamas
      Make a wish
      Wait patiently
      Wait impatiently
      Win a medal
      Throw a party
      Invite the neighbors
      Bake a cake
      Eat the cake
      Share the cake
      Fly to the moon
      Come back for dinner
      Learn to juggle
      Teach a parrot to talk
      Find the treasure
      Split it fairly
      Write a thank-you note
      Take a picture
      Put it on the fridge
      Celebrate!
      Rest
      Do it again tomorrow
      Get more {T}
      Give {T} a hug
      Name your {T}
      Build a home for {T}
      Feed the {T}
      Ask the {T} what they think
      Measure the {T}
      Count all the {T}
      Teach the {T} a trick
      Throw a {T} parade
      Make {T} the class pet
      Invent a {T} machine
      Test it on a teddy bear
      Get a gold star
      High-five yourself
      Go outside and play
    `),
    // The last slide.
    ends: L(`
      Thank you! Any questions?
      The End
      Thanks for listening!
      Questions? Ask my dog.
      That's all, folks!
      Thank you, goodnight!
      Please clap.
      The end... or is it?
      To be continued...
      Thank you! Snacks are in the back.
      Mic drop.
      Ta-da!
      You've been a great crowd!
      Any questions? (Please, no hard ones.)
      Thanks! Now let's have recess.
      Thank you, and remember: {T}!
      The End. Go hug a {T}.
      Thank you! Stay curious.
      That's my talk. Bye!
      Thank you for coming!
      And they lived happily ever after.
      Applause, please!
      Thank you! Wave if you loved it.
      The end! (Really this time.)
      Questions? Ask the cat.
      Thanks! Don't forget your backpacks.
      Okay, bye!
      Peace out!
      High-fives for everyone!
      Thank you! I'll be here all week.
    `),
    // Times for line charts (one group is picked).
    times: [
      ['Morning', 'Lunch', 'After school', 'Bedtime'],
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      ['Spring', 'Summer', 'Fall', 'Winter'],
      ['Age 3', 'Age 5', 'Age 7', 'Now'],
      ['Before', 'During', 'After', 'Way after'],
      ['Breakfast', 'Lunch', 'Snack', 'Dinner'],
      ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'],
      ['January', 'March', 'June', 'October', 'December'],
      ['Sat', 'Sun', 'Mon'],
      ['Long ago', 'Last year', 'Today', 'Tomorrow'],
    ],
    // vs slides: two sides (emoji + word).
    sides: L(`
      🐱 Cats
      🐶 Dogs
      🍕 Pizza
      🌮 Tacos
      🏖️ Beach
      ⛰️ Mountains
      ☀️ Summer
      ❄️ Winter
      🦖 Dinosaurs
      🦈 Sharks
      🧛 Vampires
      🧟 Zombies
      🍦 Ice cream
      🍰 Cake
      📚 Books
      📺 TV
      🚲 Bikes
      🛴 Scooters
      🦸 Superheroes
      🦹 Villains
      🌅 Mornings
      🌃 Nights
      🍎 Apples
      🍊 Oranges
      🥞 Pancakes
      🧇 Waffles
      🐢 Turtles
      🐇 Rabbits
      🎨 Painting
      🎵 Music
      🏰 Castles
      🚀 Rockets
      🧦 Socks
      🩴 Flip-flops
      🌧️ Rainy days
      🌞 Sunny days
      🧁 Cupcakes
      🍪 Cookies
      🐉 Dragons
      🦄 Unicorns
      🏊 Swimming
      ⛸️ Skating
      🎃 Pumpkins
      🍉 Watermelons
      🐙 Octopuses
      🦑 Squids
      🤖 Robots
      👽 Aliens
      🧙 Wizards
      🧚 Fairies
    `),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = KIDS;
  root.SS_KIDS = KIDS;
})(typeof window !== 'undefined' ? window : globalThis);
