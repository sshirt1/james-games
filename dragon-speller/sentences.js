// 💬 One sentence a word, like a teacher says it on a test: "mopped. She mopped the kitchen floor. mopped."
// Each has its word once, spelled the same; the page shows it with a blank. The recordings in voice/ are made from these (tools/make-voice.py),
// so a new or changed sentence needs its recording made again.
const S = `
accompany|Will you accompany me to the store?
admitted|He admitted that he ate the last cookie.
appearing|Stars are appearing in the night sky.
beginning|Start reading at the beginning of the book.
believable|Her story was funny but not believable.
benefiting|The plants are benefiting from the rain.
book|I read a good book before bed.
books|The library has thousands of books.
chin|He has a little dimple on his chin.
cloudiness|The cloudiness made the day look gray.
collage|We cut up magazines to make a collage.
college|My cousin is going away to college.
committing|She is committing to practice every day.
complaining|Stop complaining and finish your dinner.
concentration|Chess takes a lot of concentration.
considerable|It took a considerable amount of time.
controlled|The pilot controlled the airplane.
dangerous|It is dangerous to play in the street.
developing|The artist is developing a new style.
editing|I am editing my story to fix mistakes.
embarrass|Please do not embarrass me in front of my friends.
entering|Wipe your feet before entering the house.
equipping|They are equipping the boat with new sails.
especially|I love fruit, especially strawberries.
evaluating|The judges are evaluating each cake.
eventually|The rain will eventually stop.
exciting|The last game was very exciting.
exhausting|Climbing the mountain was exhausting.
exiting|Please push the door when exiting the building.
expelling|The whale is expelling water into the air.
explaining|The teacher is explaining the math problem.
february|Valentine's Day is in February.
fiery|The dragon let out a fiery breath.
five|A starfish has five arms.
forbidding|The sign is forbidding people from swimming.
forgetting|I keep forgetting my lunch box.
fourth|She finished in fourth place.
frustrating|A puzzle with a missing piece is frustrating.
government|The government makes the laws.
grateful|I am grateful for my family.
grinned|He grinned when he saw the puppy.
harass|It is not kind to harass the cat.
humorous|The humorous clown made us laugh.
improving|Your handwriting is improving every week.
inferred|From the clues, she inferred who did it.
interesting|The museum was very interesting.
investigating|The detective is investigating the case.
knitting|Grandma is knitting a warm scarf.
limiting|Mom is limiting how much candy we eat.
loose|My front tooth is loose.
maneuver|The driver had to maneuver around the cones.
measuring|Use a measuring cup for the flour.
money|I am saving money for a new bike.
monkey|The monkey swung from tree to tree.
mopped|She mopped the kitchen floor.
nautical|The sailor had a nautical map.
necessary|Water is necessary for life.
ninety|My great grandfather is ninety years old.
noticeable|There was a noticeable stain on his shirt.
occasion|A wedding is a special occasion.
occurrence|Snow in May is a rare occurrence.
opinion|In my opinion, summer is the best season.
parallel|Train tracks are parallel lines.
peculiar|There was a peculiar smell in the attic.
perishable|Milk is a perishable food.
permitted|Dogs are not permitted in the store.
plugged|He plugged the lamp into the wall.
powerful|The powerful engine pulled the train.
privilege|Staying up late is a special privilege.
probably|It will probably rain tomorrow.
pronouncing|I need help pronouncing this long name.
referred|The doctor referred him to a specialist.
regrettable|Breaking the vase was a regrettable mistake.
regretting|He is regretting that he skipped breakfast.
replacing|Dad is replacing the broken window.
rubbing|The cat is rubbing against my leg.
rugged|The truck drove over the rugged road.
running|She is running to catch the bus.
ship|The ship sailed across the ocean.
slamming|Please stop slamming the door.
speculating|Fans are speculating about who will win.
stepped|I stepped in a puddle.
stopping|The bus is stopping at the corner.
suffering|He is suffering from a bad cold.
suggested|She suggested that we play outside.
then|First we ate, and then we played.
this|I made this card for you.
threatening|Dark, threatening clouds filled the sky.
tolerating|The dog is tolerating the new kitten.
upsetting|Losing my favorite toy was upsetting.
winning|Our team is winning by two points.
cat|The cat is asleep on the couch.
dog|The dog wagged its tail.
sun|The sun is bright today.
hat|Put a hat on your head.
bed|It is time to go to bed.
pig|The pig rolled in the mud.
run|I can run very fast.
big|An elephant is a big animal.
red|The fire truck is red.
cup|I drank a cup of milk.
box|What is inside the box?
fox|A fox ran into the woods.
hop|A rabbit can hop.
map|Look at the map to find the way.
net|He caught a fish in a net.
pen|I wrote my name with a pen.
sit|Please sit in your chair.
ten|I have ten fingers.
top|We climbed to the top of the hill.
van|Our van has seven seats.
bug|A little bug crawled on the leaf.
jam|I like jam on my toast.
lip|She bit her lip.
mud|The boots are covered in mud.
nap|The baby is taking a nap.
pot|The soup is cooking in the pot.
rug|The dog is lying on the rug.
web|A spider made a web.
yes|She said yes to the party.
zip|Can you zip up my coat?
fish|The fish swims in the pond.
shop|We went to the shop for bread.
that|Who is that over there?
with|Come with me to the park.
when|Tell me when you are ready.
much|How much does it cost?
duck|The duck swam across the pond.
back|I will be right back.
bell|The bell rang at noon.
hill|We rolled down the hill.
jump|How high can you jump?
hand|Raise your hand to ask a question.
nest|The bird built a nest.
frog|A green frog sat on the log.
flag|The flag is waving in the wind.
stop|Cars must stop at the red light.
swim|I learned to swim last summer.
snack|I ate an apple for a snack.
plant|Water the plant every day.
cake|We had chocolate cake at the party.
bike|I ride my bike to school.
home|Let's go home for dinner.
game|This is my favorite game.
name|What is your name?
nose|The clown has a red nose.
rain|Take an umbrella in the rain.
play|Let's play outside.
green|The grass is green.
sleep|I sleep in a warm bed.
boat|The boat floats on the lake.
road|Look both ways before you cross the road.
night|The moon shines at night.
light|Please turn on the light.
house|We live in a yellow house.
mouse|The mouse ate the cheese.
bird|The bird is singing in the tree.
girl|The girl won the race.
farm|There are cows on the farm.
star|I see a bright star in the sky.
storm|The storm had loud thunder.
happy|I am happy to see you.
funny|That joke was really funny.
puppy|The puppy chewed my shoe.
apple|I ate a crunchy red apple.
little|The little kitten is sleepy.
water|I would like a glass of water.
after|We will play after lunch.
under|The ball rolled under the bed.
seven|There are seven days in a week.
never|I have never been to the moon.
sister|My sister is older than me.
winter|It snows in the winter.
summer|We go to the beach in the summer.
party|I am having a birthday party.
table|Dinner is on the table.
because|I am tired because I stayed up late.
friend|My best friend lives next door.
people|Many people came to the show.
school|I take the bus to school.
family|My family eats dinner together.
animal|What is your favorite animal?
center|The table is in the center of the room.
circle|We sat in a circle.
special|Today is a special day.
picture|I drew a picture of my dog.
monster|There is no monster under your bed.
rabbit|The rabbit ate a carrot.
kitchen|We bake cookies in the kitchen.
problem|Can you solve this math problem?
weather|The weather is sunny today.
garden|Tomatoes grow in the garden.
finger|I have a ring on my finger.
morning|I eat breakfast in the morning.
yellow|A banana is yellow.
laughing|We could not stop laughing.
enough|Do we have enough chairs for everyone?
thought|I thought it was Saturday.
brought|He brought his lunch to school.
believe|I believe you are telling the truth.
favorite|Blue is my favorite color.
tomorrow|We are leaving tomorrow.
surprise|The party was a big surprise.
important|It is important to brush your teeth.
different|My two socks are different colors.
beautiful|The sunset was beautiful.
island|There is water all around an island.
answer|Do you know the answer to the question?
listen|Please listen to the teacher.
castle|The king lives in a castle.
knife|Cut the bread with a knife.
wrist|I wear a watch on my wrist.
autumn|Leaves fall from the trees in autumn.
library|I borrowed a book from the library.
calendar|Mark your birthday on the calendar.
separate|Put the red and blue blocks in separate piles.
remember|Did you remember your homework?
terrible|The rotten egg had a terrible smell.
possible|Is it possible to walk there?
invisible|The magic cloak made him invisible.
adventure|The pirates went on an adventure.
furniture|A couch is a piece of furniture.
creature|A strange creature lives in the cave.
vacation|We went to the beach on vacation.
direction|Which direction is the park?
attention|Pay attention to the teacher.
musician|The musician plays the violin.
electric|We have an electric car.
distance|The mountains look small from a distance.
language|Spanish is a beautiful language.
neighbor|Our neighbor has a big dog.
exercise|Swimming is good exercise.
business|My aunt started her own business.
minute|There are sixty seconds in a minute.
fortunate|We were fortunate to get tickets.
rhythm|Clap to the rhythm of the music.
environment|Recycling helps the environment.
restaurant|We ate pizza at a restaurant.
temperature|The temperature dropped below freezing.
vegetable|Broccoli is a green vegetable.
definitely|I will definitely come to your party.
immediately|Call me immediately if you need help.
recommend|What book do you recommend?
schedule|The train is running on schedule.
mischievous|The mischievous puppy hid my shoes.
conscience|My conscience told me to tell the truth.
accommodate|The hotel can accommodate fifty guests.
achievement|Winning the race was a great achievement.
exaggerate|Do not exaggerate how big the fish was.
nuisance|The buzzing fly was a nuisance.
guarantee|I guarantee that you will like it.
lightning|We saw lightning during the storm.
immigrant|My grandfather was an immigrant from Italy.
competition|She won the swimming competition.
civilization|Egypt was an ancient civilization.
communicate|Whales communicate with songs.
independent|My little brother is very independent.
ingredient|Flour is the main ingredient in bread.
knowledge|Reading gives you knowledge.
than|An elephant is bigger than a mouse.
mapped|Explorers mapped the new land.
clogged|The sink is clogged with food.
there|Put the box over there.
their|The children put on their coats.
two|I have two hands.
too|This soup is too hot.
for|This present is for you.
four|A dog has four legs.
forth|The swing went back and forth.
here|Please come over here.
hear|I can hear the music.
your|Is this your jacket?
where|Where are my shoes?
wear|I will wear my blue shirt.
which|Which color do you like best?
witch|The witch flew on a broom.
whether|I can't decide whether to go.
right|Turn right at the corner.
write|Please write your name on the paper.
know|I know how to swim.
no|There are no cookies left.
knew|She knew all the answers.
new|I got new shoes today.
one|I have one brother.
won|Our team won the game.
son|The king had a daughter and a son.
sea|Dolphins live in the sea.
see|I can see the moon.
meet|I will meet you at the park.
meat|Lions eat meat.
week|There are seven days in a week.
weak|The sick kitten was very weak.
piece|May I have a piece of cake?
peace|After the war, there was peace.
break|Be careful not to break the glass.
brake|Step on the brake to stop the car.
buy|I want to buy a new game.
by|The house is by the lake.
hour|The movie starts in one hour.
our|We painted our house.
some|Would you like some milk?
sum|The sum of two and three is five.
would|I would like some juice.
wood|The table is made of wood.
threw|He threw the ball to me.
through|We drove through the tunnel.
blue|The sky is blue.
blew|The wind blew my hat off.
flour|Bread is made with flour.
flower|She picked a pink flower.
whole|I ate the whole pizza.
hole|The dog dug a hole in the yard.
wait|Please wait for me.
weight|The doctor checked my height and weight.
eight|An octopus has eight arms.
ate|We ate pizza for dinner.
made|I made a birthday card.
sail|The boat has a white sail.
sale|The shoes are on sale.
tail|The monkey has a long tail.
tale|Grandpa told us a tall tale.
stairs|We walked up the stairs.
stares|The cat stares out the window.
plain|I like plain yogurt.
plane|The plane landed at the airport.
pair|I need a new pair of socks.
pear|I ate a juicy pear.
bear|A big brown bear caught a fish.
bare|He walked on the sand with bare feet.
hair|I brush my hair every morning.
hare|The tortoise raced the hare.
steel|The bridge is made of steel.
steal|It is wrong to steal.
principal|The principal runs the school.
principle|Honesty is an important principle.
stationary|The parked car was stationary.
stationery|She wrote a letter on pretty stationery.
desert|Camels live in the desert.
dessert|We had ice cream for dessert.
affect|The rain will not affect our plans.
effect|The medicine had a good effect.
accept|Please accept this gift.
except|Everyone came except Tom.
lose|I do not want to lose my keys.
quiet|Please be quiet in the library.
quite|It is quite cold outside.
quit|Do not quit before you finish.
passed|She passed the ball to me.
past|We walked past the bakery.
allowed|Food is not allowed in the pool.
aloud|The teacher read the story aloud.
capital|Paris is the capital of France.
capitol|The senators met at the capitol building.
compliment|She gave me a nice compliment.
complement|The scarf and coat complement each other.
council|The city council voted on the new park.
counsel|A lawyer can counsel you about the law.
patients|The doctor has many patients.
patience|Fishing takes a lot of patience.
presents|We opened our birthday presents.
presence|We felt the presence of someone in the room.
`;
export const SENTENCES = Object.fromEntries(S.trim().split('\n').map((l) => l.split('|')));
export const blank = (w) => { const s = SENTENCES[w]; return s ? s.replace(new RegExp(`\\b${w}\\b`, 'i'), '_____') : ''; };
