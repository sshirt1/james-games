// Surprise Slides: the 🧑 Grown-ups library (office, home and everyday life; silly, never crude). One item a line.
// Same shape as decks-kids.js: {T} topic, {X} another topic, {N} a number, {P} a percent, {W} a weekday.
// A topic ending in * is a "stuff" word (coffee, laundry), kept out of lines like "Why {T} are…".
// Grown-up decks also borrow from the kids' lists now and then, so there's even more to mix.
(function (root) {
  'use strict';
  const L = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const GROWN = {
    topics: L(`
      group chats
      parking spots
      reply-all emails
      office plants
      standing desks
      meetings that could have been emails
      leftovers
      coffee*
      laundry*
      junk drawers
      spreadsheets
      passwords
      to-do lists
      Monday mornings
      self-checkout machines
      airport security*
      road trips
      minivans
      lawn mowers
      garden hoses
      houseplants
      sourdough starters
      air fryers
      slow cookers
      smart speakers
      robot vacuums
      phone chargers
      tangled cables
      remote controls
      streaming passwords
      the thermostat*
      dishwashers
      the dishwasher debate*
      grocery lists
      coupons
      loyalty cards
      receipts
      tax season*
      budgets
      piggy banks
      retirement plans
      dad jokes
      mom jeans
      sensible shoes
      cardigans
      reading glasses
      naps
      early bedtimes
      quiet weekends
      family reunions
      potlucks
      casseroles
      holiday sweaters
      fruitcake*
      gift wrapping*
      thank-you notes
      voicemails
      fax machines
      printers
      paper jams
      sticky notes
      paper clips
      staplers
      the office fridge*
      break room snacks
      team building*
      icebreakers
      name tags
      conference calls
      the mute button*
      video calls
      virtual backgrounds
      out-of-office replies
      calendar invites
      deadlines
      quarterly goals
      performance reviews
      job titles
      business cards
      buzzwords
      mission statements
      parking tickets
      speed bumps
      roundabouts
      traffic cones
      GPS directions
      car washes
      gas stations
      the neighbor's dog*
      HOA meetings
      lawn gnomes
      leaf blowers
      snow shovels
      gutters
      home improvement projects
      flat-pack furniture
      instruction manuals
      spare keys
      lost glasses
      the car keys*
      bedtime routines
      school pickup*
      carpools
      bake sales
      book clubs
      gym memberships
      step counters
      yoga pants
      smoothies
      kale*
      oat milk*
      decaf*
      brunch*
      food trucks
      dinner reservations
      tipping*
      online reviews
      unsubscribe buttons
      terms and conditions*
      software updates
      pop-up ads
      cookies (the website kind)
      captchas
      autocorrect*
      emojis
      selfies
      group photos
      vacation slideshows
      souvenirs
      packing lists
      carry-on bags
      hotel breakfasts
      middle seats
      jet lag*
      time zones
      daylight saving time*
      weather apps
      umbrellas that break
      socks with sandals
      fanny packs
      hobbies
      jigsaw puzzles
      crossword puzzles
      board game nights
      karaoke*
      dance moves
      line dancing*
      barbecues
      grilling*
      lawn chairs
      coolers
      camping trips
      bird watching*
      fishing trips
      garage sales
      antique shops
      thrift stores
      cat videos
      dog sweaters
      pet birthdays
    `),
    titles: L(`
      Why {T} are the key to world peace
      Rethinking {T} for the modern age
      The hidden cost of {T}
      A five-year plan for {T}
      {T}: a love story
      Lessons I learned from {T}
      The rise and fall of {T}
      Disrupting the {T} industry
      Why {T} deserve a raise
      How {T} explain everything
      Our quarterly report on {T}
      An honest review of {T}
      {T}: are we doing it wrong?
      Making {T} great again (but nicer)
      Living your best life with {T}
      The psychology of {T}
      Why {T} keep me up at night
      Unlocking the power of {T}
      The {T} manifesto
      Inside the world of {T}
      {T} and the meaning of life
      A beginner's guide to {T}
      Advanced {T} for professionals
      My big-stage talk about {T}
      What {T} taught me about leadership
      The future of {T} in 2050
      Why I'm running for president of {T}
      An investor pitch: {T} 2.0
      Mindfulness and {T}
      A brief history of {T}
      Why {T} and {X} can't get along
      How to survive {T}
      Myths and facts about {T}
      {T}: the untold story
      The ethics of {T}
      Our new company: {T} Inc.
      The {T} crisis and how to fix it
      Ten {T} hacks that changed my life
      My research on {T} (it took all weekend)
      Thinking outside the {T}
      Why {T} are basically a personality
      A day without {T}
      The economics of {T}
      Finding balance with {T}
      Confessions of a {T} expert
      {T} as a lifestyle
      The {T} awards: this year's winners
      Breaking up with {T}
      Why {T} are like a good marriage
      Wellness tips from {T}
      A safety briefing about {T}
      Navigating {T} with confidence
      Inspiring the next generation of {T}
      The case for more {T}
      The case against {T}
      Small talk about {T}: a masterclass
      {T}: a podcast in slides
      How {T} ruined and saved my weekend
      A team-building retreat for {T}
      My memoir: me and {T}
      Why my in-laws love {T}
      The {T} startup that will change everything
      Why I quit my job to focus on {T}
      Why the office needs a new snack policy
      How to win at small talk
      The secret to a perfect nap
      My journey to inbox zero
      How to look busy in a meeting
      Why everyone should own a label maker
      The art of the polite email
      How to survive a family road trip
      The dishwasher: a loading guide
      Why we can't find the remote
      How to fold a fitted sheet (a mystery)
      The great thermostat war
      My plan to finally clean the garage
      How to parallel park with dignity
      Why my phone is always at 3%
      The science of the perfect pancake
      Five years of my sourdough starter
      How to assemble furniture and stay married
      Why I talk to my houseplants
      A guide to grocery store etiquette
      Surviving the holidays with relatives
      How to say no to another meeting
      My midlife crisis: a hobby
      Why I bought a kayak
      The truth about our gym membership
      How to pack for a weekend in seven bags
      The perfect playlist for a road trip
      Coffee: a timeline of my day
      Why the printer hates me
      How to name your Wi-Fi network
      What my dog thinks about my job
      Why Fridays feel shorter
      Retirement plans for my cat
      The lost art of the phone call
      Why every family needs a group chat
      How to win the neighborhood lawn contest
      My strategy for the potluck
      How to eat a salad and enjoy it
      Becoming a morning person: a failure report
      Why the junk drawer is the heart of the home
      How to look good in a group photo
      What I wish I knew before buying a grill
      Managing a team of houseplants
      The power of saying "per my last email"
      How to return something without a receipt
      Why my calendar is a work of art
      Our family's five-year vacation plan
      How to be the favorite aunt or uncle
      Why I'm proud of my spreadsheet
      How to keep a New Year's resolution past January
      Lessons from my fantasy sports league
      How to choose a paint color in under a year
      Why my car is basically my office
      The return of the fanny pack
      My life as a reluctant birdwatcher
      Why I now enjoy documentaries
      The guide to grown-up birthday parties
      Why I own nine water bottles
      How to make friends as an adult
      The hidden world of HOA newsletters
      Why the self-checkout and I need counseling
      The day I finally read the manual
      How to win a game of charades
      Why breakfast for dinner is genius
      How to plan a surprise party with no budget
    `),
    heads: L(`
      Executive summary
      Key takeaways
      The problem
      Our solution
      Market research
      What the data says
      Lessons learned
      Risks and concerns
      Our core values
      The road map
      Who we are
      Why now?
      Budget overview
      Customer feedback
      Our competitive edge
      What experts are saying
      A word of caution
      Best practices
      Pain points
      Quick wins
      Long-term goals
      Our secret sauce
      Moving forward
      Action items
      Background
      The challenge
      The opportunity
      Case study
      Success stories
      Frequently asked questions
      The fine print
      In summary
      Before we begin
      A personal note
      Things I wish I knew
      What went wrong
      What went right
      The turning point
      A brief timeline
      Survey results
      The team
      Our partners
      Stakeholders
      Metrics that matter
      By the numbers
      Big picture
      Deep dive
      Let's unpack this
      Circling back
      Low-hanging fruit
      The elephant in the room
      Synergy
      Thinking ahead
      Plan B
      Plan C, just in case
      The bottom line
      A modest proposal
      Hot take
      Unpopular opinion
      The {T} situation
      {T}: key facts
      Our {T} strategy
      The {T} problem
      Rethinking {T}
      {T} at a glance
      The state of {T}
      Why {T} matter
      How {T} work
      Who's responsible for {T}?
      The {T} timeline
      {T} best practices
      Common {T} mistakes
      The cost of {T}
      Our {T} goals
      {T} in the wild
      The {T} committee
      {T}: pros and cons
      A note on {T}
      Breaking news
      Real talk
      Food for thought
    `),
    bullets: L(`
      Circle back next quarter
      Take it offline
      Let's put a pin in it
      Leverage our strengths
      Think outside the box
      Move the needle
      Touch base on Tuesday
      It's on my radar
      Low-hanging fruit
      Boil the ocean (don't)
      Synergy, but in a good way
      More meetings about meetings
      Fewer meetings about meetings
      Approved by the snack committee
      Pending legal review
      Pending my mom's review
      Budget: three gift cards
      Please read the whole email
      Nobody read the whole email
      Reply-all at your own risk
      Bring your own mug
      Wash your own mug
      Label your lunch
      Someone took my yogurt
      Restart it and see
      Have you tried unplugging it?
      Works on my machine
      It's a feature, not a bug
      Ask IT (they love that)
      Change your password again
      Must contain a symbol and a vegetable
      Must be eight to nine characters
      Remember to hydrate
      Stand up every hour
      Stretch like a cat
      Take the stairs, sometimes
      Park in the far spot
      Leave five minutes early
      Arrive five minutes late
      Coffee first, decisions later
      Decaf after 2 p.m.
      Bring snacks to the meeting
      Meetings end on time (ha)
      Mute yourself when not talking
      Unmute yourself when talking
      Your camera is still on
      Check your background
      Business on top, pajamas below
      Return all carts
      Use the express lane properly
      Twelve items or fewer
      Keep the receipt
      Ask for the manager kindly
      Read the reviews first
      Ignore the one-star reviews
      Trust the five-star reviews
      Tip your barista
      Clean out the fridge on Fridays
      Never microwave fish
      Leave the thermostat alone
      Who touched the thermostat?
      Close the garage door
      Did I lock the front door?
      Check the stove one more time
      Water the plants
      Talk nicely to the plants
      Rotate the plants for even sun
      Fold the laundry eventually
      Hide the laundry from guests
      Put it in the junk drawer
      Buy batteries in bulk
      Keep a spare charger
      Save the good wrapping paper
      Reuse the gift bags
      Write a thank-you note
      Send it by email instead
      Call your mother
      Text your mother back
      RSVP on time
      Bring a side dish
      Bring a store-bought side dish
      Pretend you made it
      Compliment the host
      Leave before the dishes
      Stay for the dishes
      Bring a folding chair
      Bring a jacket, just in case
      Check the weather app
      Ignore the weather app
      Pack light
      Pack the whole house
      Arrive at the airport three hours early
      Get the aisle seat
      Never the middle seat
      Bring a neck pillow
      Download the movie first
      Sunscreen is non-negotiable
      Hydrate on vacation
      Take a vacation from your vacation
      Measure twice, cut once
      Read the instructions after
      There's always one extra screw
      Assemble with a friend
      Remain friends after assembling
      Paint a test swatch
      Choose the beige anyway
      Recycle the box
      Keep the box forever, just in case
      Sell it at the garage sale
      Buy it back at the garage sale
      Don't feed the geese
      Respect the HOA
      Mow in straight lines
      Wave at the neighbors
      Learn the neighbors' names
      Borrow a ladder
      Return the ladder
      Find a good mechanic
      Trust that noise is normal
      Turn the radio up
      Sing in the car
      Fill up before it's empty
      Clean out the car monthly
      Find the french fry under the seat
      Get eight hours of sleep
      Get six hours of sleep
      Nap strategically
      Go to bed after one more episode
      Wake up before the kids
      Hide the good snacks
      Share the okay snacks
      Learn a new hobby
      Abandon a new hobby
      Join a book club
      Read the book (optional)
      Start a podcast
      Never start a podcast
      Stretch before pickleball
      Ice after pickleball
      Walk 10,000 steps
      Walk to the fridge 10,000 times
      Buy a standing desk
      Use it as a shelf
      Make a budget
      Look at the budget sometimes
      Cut back on takeout
      Order takeout to celebrate
      Cancel unused subscriptions
      Forget to cancel unused subscriptions
      Unsubscribe from everything
      Keep one coupon email
      Back up your photos
      Delete 4,000 blurry photos
      Update your phone
      Remind me tomorrow
      Remind me tomorrow again
      Accept the cookies
      Close the pop-up
      Prove you're not a robot
      Click all the traffic lights
      Write it on a sticky note
      Lose the sticky note
      Make a to-do list
      Make a list of to-do lists
      Cross off something easy
      Add "make a list" to the list
      Delegate it
      Delegate the delegating
      Ask for a raise
      Ask for a snack
      Update your résumé
      Polish your online profile
      Smile and nod
      Laugh at the boss's joke
      Tell a better joke
      Know when to stop talking
      Keep it short
      This slide is long on purpose
      Lead with empathy
      End with a fun fact
      Always have a plan B
      Plan B is a nap
      It's not rocket science
      Unless it is rocket science
      Probably fine
      Definitely fine
      Fine is a strong word
      Results may vary
      Not financial advice
      Not medical advice
      Not advice of any kind
      Ask your doctor about naps
      Ask your neighbor about the dog
      Ask Grandma about anything
      It worked in the eighties
      Back in my day...
      Kids these days get it
      My teenager disagrees
      My kids think it's cringe
      My dog thinks it's great
      My partner has notes
      Agree to disagree
      Pick your battles
      This is not the hill
      This is absolutely the hill
    `),
    claims: L(`
      {T} are the new {X}.
      This changes everything.
      {P}% of adults agree.
      {N} out of 10 dentists don't care.
      Our revenue grew by {P}%.
      Our costs grew by {P}%. Oops.
      We're going to need a bigger budget.
      Trust the process.
      It's not a bug. It's a feature.
      Let's take this offline.
      This could have been an email.
      Per my last slide...
      Synergy.
      We are a family. A weird family.
      The customer is always right. Mostly.
      Failure is just a learning opportunity.
      I have no idea what this graph means.
      Spoiler: it's {T}.
      Everything is on fire. Metaphorically.
      Everything is fine.
      We pivoted.
      We pivoted again.
      Think bigger.
      Think smaller.
      Think medium.
      Work smarter, not harder.
      Work harder, not smarter.
      Nap smarter.
      {T} is a lifestyle, not a choice.
      Our vision: more {T}.
      Our mission: less {X}.
      This is the moment.
      Ask me about {T}. Please.
      {N} years of experience.
      Over {N} satisfied customers.
      Rated 4.9 stars by my mom.
      As seen on a billboard, probably.
      Patent pending.
      Coming soon to a garage near you.
      Gluten-free.
      Now with 20% more {T}.
      We're disrupting {T}.
      The future is {T}.
      The past was also {T}.
      Nobody asked, but here we are.
      Big if true.
      Hear me out.
      Let that sink in.
      Is this legal? Asking for a friend.
      It's legal. We checked.
      I've thought about this a lot.
      Maybe too much.
      My therapist says it's fine. (I don't have one.)
      Retire early. Nap often.
      It's {W}. Lower your expectations.
      It's {W}. Anything is possible.
      Monday is a state of mind.
      Coffee is a love language.
      The dishwasher is loaded wrong. Again.
      It's always the thermostat.
      Love is shared streaming passwords.
      Home is where the Wi-Fi connects automatically.
      Adulthood is just saying "we should get together" forever.
      Nobody knows what they're doing.
      I read the terms and conditions. All of them.
      We need to talk about {T}.
      I regret nothing.
      I regret one thing.
      It was worth it.
      It was not worth it.
      Ten out of ten. No notes.
      One star. Would not recommend.
      Five stars. Would recommend to my enemies.
      The data doesn't lie. The chart might.
      Correlation is not causation.
      It's science.
      Mic drop.
      And that's the bottom line.
      The rest is history.
      We'll fix it in the next update.
      There's an app for that.
      There's no app for that.
      Yet.
      We did it!
      We almost did it!
      We'll do it next year.
      Stay hungry. Eat snacks.
      You can't spell success without {T}. Probably.
      Breaking news: {T} is trending.
      Let's give {T} a round of applause.
      In conclusion: {T}.
      But first, {X}.
      Wait for it...
      Plot twist.
      Not like this.
      Exactly like this.
    `),
    quotes: L(`
      Let's circle back on that.
      Can everyone see my screen?
      You're on mute.
      I think you're frozen.
      Sorry, go ahead. No, you go.
      This meeting could have been an email.
      I'll take that as an action item.
      Do we have a budget for this?
      Who moved my stapler?
      Is there coffee?
      Is there more coffee?
      I'm not a morning person.
      I'm not an afternoon person either.
      Did anyone order the pizza?
      We've always done it this way.
      Let me check my calendar.
      Per my last email...
      Happy Friday, everyone!
      Is it Friday yet?
      I'll be quick.
      I wasn't quick.
      Life is too short for bad coffee.
      It's five o'clock somewhere.
      Back in my day, we walked uphill both ways.
      Turn it off and on again.
      Just one more episode.
      I'll start the diet Monday.
      I'm just here for the snacks.
      Where are my glasses? Oh. On my head.
      Did you try the leftover lasagna?
      We should do this more often.
      Let's never do this again.
      Text me when you get home.
      Drive safe!
      Who wants the last slice?
      I have a lot of thoughts about {T}.
      {T} changed my life.
      I've never felt so seen.
      This is a safe space for {T}.
      Ask not what {T} can do for you.
      Keep calm and handle {T}.
      Dream big, budget small.
      Teamwork makes the dream work.
      There's no I in team. There is a "me" if you rearrange it.
      Fake it till you make it.
      Make it till you fake it?
      I'm a people person. Except before coffee.
      Work-life balance is a myth. Naps are real.
      Happiness is a full tank of gas.
      Happiness is a clean kitchen.
      Happiness is a canceled meeting.
      You can't buy happiness, but you can buy snacks.
      Home is where the leftovers are.
      Be the reason someone loads the dishwasher.
      The early bird gets the parking spot.
      Under-promise, over-deliver.
      Over-promise, then panic.
      Done is better than perfect.
      Perfect is better than done, says my boss.
      Let's take a five-minute break.
      That was not five minutes.
      I'm not saying it was {T}, but it was {T}.
      Nobody puts {T} in a corner.
      To {T} or not to {T}.
      I came, I saw, I took a nap.
      One small step for me, one giant leap for {T}.
      Ask your doctor if {T} is right for you.
      Hold my coffee.
      Absolutely not.
      Absolutely yes.
      Bold of you to assume I have a plan.
      Big if true.
      I'm not crying, it's allergy season.
      You had me at {T}.
      Let's agree to disagree.
      Fine. Whatever. You're right.
      I'll allow it.
      Love it. Hate the font.
      This slide sparks joy.
      Can we make the logo bigger?
      Respectfully, no.
      Respectfully, yes.
      Who wrote this?
      I'll need that in writing.
      Thanks, I hate it.
    `),
    speakers: L(`
      my boss
      my boss's boss
      the intern
      Karen from accounting
      a guy named Steve
      my neighbor, Linda
      the IT department
      the office plant
      my mother-in-law
      my high school coach
      a famous philosopher (probably)
      the guy at the hardware store
      my barista
      my dentist
      my accountant, sighing
      a motivational poster
      the HOA president
      my group chat
      Uncle Rick at Thanksgiving
      a cookbook from 1974
      my fitness tracker
      my smart speaker
      the GPS lady
      a fortune cookie
      a very confident toddler
      my teenager, rolling their eyes
      the dog, judging me
      the cat, ignoring me
      my future self
      my past self
      the weather forecaster
      a real estate agent
      a cruise ship captain
      a park ranger
      a retired pirate
      a sommelier of juice boxes
      my therapist (my dog)
      Grandma, at the reunion
      the customer service robot
      my car's check engine light
      the self-checkout machine
      the fridge, humming
      a mysterious consultant
      the head of snacks
      a keynote speaker
      a man on a podcast
      my reflection
      the printer, before it jammed
      the person who reply-all'd
      everyone, at once
    `),
    charts: L(`
      {T} over time
      Where my money goes
      Where my time goes
      Coffee vs productivity
      Meetings vs actual work
      My energy levels at work
      {T} by region
      Market share of {T}
      Customer happiness and {T}
      Hours spent on {T}
      How often I think about {T}
      Stress levels before and after {T}
      Our {T} budget
      Sleep vs screen time
      Laundry: done vs not done
      Emails received vs read
      Things in my junk drawer
      Steps walked per day
      Snacks eaten during meetings
      The family chore split
      Who controls the remote
      Thermostat settings, by person
      Moods during tax season
      Vacation: expected vs real
      Fridge contents, by mystery
      Popularity of {T}
      {T} vs {X}
      Projected growth of {T}
      Quarterly {T} results
      Customer reviews of {T}
      Weekends: plans vs naps
      My phone battery today
      Excuses used this year
      Parking distance from door
      Dishes in the sink over time
      Patience during a software update
      Leftovers eaten vs thrown out
      How much I love my couch
      Brunch spending
      Gym visits by month
      The holiday stress curve
      The great {T} survey
      {T} satisfaction scores
      Return on {T} investment
      Hobbies started vs finished
      Plants alive vs plants gone
      Calendar: free vs busy
      Grocery bill, explained
      Chances it rains on my day off
      Team morale and pizza
      Volume of my voice on calls
    `),
    labels: L(`
      Coffee
      Snacks
      Meetings
      Emails
      Naps
      Laundry
      Dishes
      Chores
      Work
      Fun
      Rent
      Takeout
      Groceries
      Gas
      Hobbies
      Pets
      Kids
      Me
      My partner
      The dog
      The cat
      The boss
      The intern
      Mom
      Dad
      In-laws
      Neighbors
      Friends
      Monday
      Tuesday
      Wednesday
      Thursday
      Friday
      Weekend
      January
      April
      July
      October
      Morning
      Noon
      Afternoon
      Evening
      Midnight
      Work mode
      Couch mode
      Panic
      Calm
      Chaos
      Hope
      Regret
      Joy
      Snacks again
      Phone
      Laptop
      TV
      Fridge
      Couch
      Bed
      Car
      Office
      Garage
      Kitchen
      Junk drawer
      Inbox
      Calendar
      To-do list
      Budget
      Savings
      Subscriptions
      Coupons
      Receipts
      Yes
      No
      Maybe
      Later
      Never
      Always
      Rarely
      Too much
      Not enough
      Just right
      Pizza
      Salad
      Leftovers
      Brunch
      Cake
      Kale
      Decaf
      Smoothies
      Tacos
      Soup
      Excuses
      Ideas
      Deadlines
      Goals
      Meetings again
      Buzzwords
      Spreadsheets
      Charts
      Slides
      Sticky notes
      Pens
      Chargers
      Batteries
      Remotes
      Keys
      Glasses
      Socks
      Plants
      Gnomes
      Ladders
      Grills
      Lawns
      Leaves
      Snow
      Rain
      Sun
      Traffic
      Parking
      Weather
      Wi-Fi
      Updates
      Passwords
      Pop-ups
      Robots
      Aliens
      Ghosts
      Luck
      Talent
      Pure guessing
      Spite
      Love
      Science
    `),
    pictures: L(`
      ☕☕☕☕ ~ Monday's plan
      📉😬 ~ Last quarter
      📈🎉 ~ This quarter (hopefully)
      🧺🧦🧦🧦 ~ The laundry situation
      🚗🅿️🚶‍♂️🚶‍♂️🚶‍♂️ ~ Where I parked
      📧📧📧📧📧📧 ~ Inbox
      🔥🗑️ ~ Our strategy
      🐢💻 ~ The Wi-Fi
      🪴💬 ~ My best listener
      🧑‍💻🐱 ~ My coworker
      🛋️😴 ~ Weekend goals
      🍕📊 ~ Pizza-based decisions
      🧾🧾🧾 ~ Expense report
      ⏰😱 ~ Deadline
      🦄💼 ~ Our startup
      🐘🛋️ ~ The elephant in the room
      🎯🙈 ~ Our targets
      🍳🔥🚒 ~ Dinner
      🧑‍🍳🥡 ~ Home cooking
      🚀🌕 ~ The vision
      🐌📦 ~ Shipping times
      🧩❓ ~ The missing piece
      🔌🔌🔌🔌 ~ Chargers, none work
      🖨️💥 ~ The printer
      📞☎️📠 ~ Our tech
      🧳🧳🧳🧳 ~ Packing light
      ✈️😴🧳 ~ Jet lag
      🏖️💻 ~ Vacation mode
      🌧️🏕️ ~ The camping trip
      🦆🦆🦆 ~ Our ducks, in a row
      🎢📈📉📈 ~ The economy
      🧠🔋 ~ Brain at 3 p.m.
      🐕🧾 ~ Who ate the receipt
      🍰🎂🍰 ~ Office birthdays
      🎤😬 ~ Me right now
      🙋‍♀️🙋‍♂️🙋 ~ Volunteers
      🙈🙉🙊 ~ Our privacy policy
      🧯📋 ~ Our safety plan
      🛒🍫🍫🍫🥦 ~ Grocery list
      🥗➡️🍔 ~ The diet
      🏋️‍♀️🛋️ ~ Gym vs couch
      🌱🌿🌳 ~ Growth
      🪦🌱 ~ My houseplants
      🗂️🗂️🗂️🗂️ ~ The filing system
      🔑❓ ~ Where are the keys
      👓🤔 ~ Where are my glasses
      🧸👶💤 ~ Finally asleep
      🍷🧀 ~ Self care
      🐦🔭 ~ The new hobby
      🧶🧣 ~ Handmade gift
      🎁🎁🎁📦 ~ Returns
      🏠🔨🔨🔨 ~ Weekend project
      🪑🔩❓ ~ Flat-pack furniture
      🚦🚗🚗🚗🚗 ~ My commute
      🛸🐄 ~ Unexplained
      🤝💼 ~ The deal
      💡💡💡 ~ Brainstorm
      ☁️⚡💻 ~ The cloud
      🐙💼 ~ Multitasking
      🦥📅 ~ My schedule
      🐝🏢 ~ The busy season
      🎻😢 ~ Budget talks
      🥇🍪 ~ Employee of the month
      🧑‍⚖️🍩 ~ The donut dispute
      📺🍿🛋️ ~ Date night
      🎄🎅💸 ~ The holidays
      🦃🗣️🗣️🗣️ ~ Thanksgiving
      🎆🧘 ~ New year, new me
      🧘‍♂️📵 ~ Digital detox (day 1)
      🌮🌮🌮🌮 ~ Tuesday
      🐟🎣😴 ~ Fishing
      ⛳🌳🌳🌳 ~ Golf
      🏓🦵🩹 ~ Pickleball
      🎲🎲🙃 ~ Game night
      🛎️🐈 ~ Room service
      🗺️📱🔋 ~ Directions
      ❓ ~
      🤔 ~
      😐 ~
      🫠 ~
      📊 ~
      ☕ ~
      🧦 ~
      🪴 ~
      🦆 ~
      🐐 ~
      🧀 ~
      🚀 ~
      🧯 ~
      🗿 ~
      🦩 ~
      🍍 ~
      🫖 ~
      🛶 ~
      🐓🌅 ~
      🚿🎤 ~
      📦📦📦 ~
      🐶🐱 ~
      🌵🧊 ~
      🍝🧠 ~ Big brain
      🛁🦆 ~ Strategy session
      🐌🏎️ ~ Fast and slow
      🎩🐇 ~ The trick
    `),
    stepHeads: L(`
      Next steps
      Action items
      The road map
      Our plan of action
      What happens next
      Phase two
      Implementation plan
      Key milestones
      The rollout
      How you can help
      Call to action
      Going forward
      The 90-day plan
      To-do list
      Homework for everyone
    `),
    steps: L(`
      Schedule a meeting
      Schedule a meeting about the meeting
      Form a committee
      Buy more {T}
      Hire a {T} consultant
      Make a spreadsheet
      Color-code the spreadsheet
      Ask for budget
      Get budget (unlikely)
      Order pizza
      Run a survey
      Ignore the survey
      Launch a pilot program
      Write a strongly worded email
      Delete the strongly worded email
      Send a polite email
      Take a long lunch
      Brainstorm
      Take a nap
      Rebrand
      Pivot
      Pivot back
      Hire an intern
      Train the intern
      Get promoted
      Retire to a beach
      Call your mother
      Clean the garage
      Fix the gutters
      Fold the laundry
      Water the plants
      Book a vacation
      Cancel the vacation
      Rebook the vacation
      Make a playlist
      Buy a label maker
      Label everything
      Celebrate with cake
      Write a memoir
      Start a podcast
      End the podcast
      Join a gym
      Go to the gym once
      Learn to say no
      Say yes anyway
      Update the software
      Restart the computer
      Find the charger
      Find another charger
      Reply to all emails
      Unsubscribe from everything
      Take a deep breath
      Go for a walk
      Meet with stakeholders
      Identify the stakeholders
      Explain what a stakeholder is
      Measure the results
      Pretend the results are good
      Throw a launch party
      Invite the neighbors
      Ask Grandma for advice
      Do the opposite
      Put {T} in the budget
      Tell the team about {T}
      Make {T} a company value
      Write a {T} policy
      Put up a {T} poster
      Host a {T} workshop
      Measure our {T}
      Win the {T} award
    `),
    ends: L(`
      Thank you. Questions?
      Questions? Please, no.
      Thank you for your time.
      Let's circle back next week.
      The End.
      Thank you! Slides will be emailed. Probably.
      That's all I've got.
      Mic drop.
      Any questions? (Keep them easy.)
      Thank you, and drive safely.
      Let's take this offline.
      Thank you! I'll see myself out.
      Thank you! Snacks are in the break room.
      That concludes my very important talk.
      In conclusion: {T}.
      Thanks! Please rate me five stars.
      Q and A starts now. Run!
      Thank you! Stay hydrated.
      The end. Back to work, everyone.
      You've been a wonderful audience.
      Thank you. My dog will take questions.
      That's a wrap!
      Thank you! Questions go to my assistant (my cat).
      Fin.
      Stay tuned for part two.
      The future is {T}. Thank you.
      Thank you! Please remember to mute.
      Thanks! Now, who wants coffee?
      Goodnight, and good luck!
      Applause is welcome.
    `),
    times: [
      ['Q1', 'Q2', 'Q3', 'Q4'],
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      ['8 a.m.', '10 a.m.', 'Noon', '3 p.m.', '5 p.m.'],
      ['2019', '2021', '2023', '2025', 'Next year'],
      ['January', 'March', 'June', 'September', 'December'],
      ['Before coffee', 'After coffee', 'Lunch', 'After lunch'],
      ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
      ['Planning', 'Doing', 'Panicking', 'Done'],
      ['Friday', 'Saturday', 'Sunday', 'Monday'],
      ['Age 20', 'Age 30', 'Age 40', 'Today'],
    ],
    sides: L(`
      ☕ Coffee
      🍵 Tea
      🏖️ Beach trip
      🏔️ Mountain trip
      🌅 Early bird
      🦉 Night owl
      📧 Email
      📞 Phone call
      🏠 Working from home
      🏢 The office
      🛒 Store-bought
      🧑‍🍳 Homemade
      🧺 Laundry
      🍽️ Dishes
      🐕 Dog people
      🐈 Cat people
      📱 Texting
      🗣️ Talking
      🚗 Driving
      🚆 The train
      🍕 Pizza night
      🥗 Salad night
      📺 Streaming
      📖 Reading
      🛋️ Staying in
      🎉 Going out
      🏃 Running
      🧘 Stretching
      🌶️ Spicy
      🧈 Mild
      🧊 Air conditioning
      🔥 Heater
      🎄 Real tree
      ✨ Fake tree
      🧦 Socks
      🩴 Sandals
      📝 Paper lists
      💻 Apps
      🗓️ Planners
      🤷 Winging it
    `),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = GROWN;
  root.SS_GROWN = GROWN;
})(typeof window !== 'undefined' ? window : globalThis);
