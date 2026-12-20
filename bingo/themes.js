// Bingo themes. A theme has 5 columns (like B-I-N-G-O); each column is a category with at least 15 items.
// A card takes 5 items from each column. Each item is written 'text|emoji|small text|what the caller says',
// and the parts at the end can be left off. The caller's words default to the small text + text
// (so "New York" + "Giants" is read as "NFL: New York Giants").
// Team names are plain words in the league's colour: no logos (those are trademarks).

const n = (from) => Array.from({ length: 15 }, (_, i) => String(from + i));

// Times-table and other facts: the card shows the answer, the caller reads the problem.
const fact = (answers, problem, say) => answers.map((a) => `${a}|||${problem(a)}|${say(a)}`);
const add = fact([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], (a) => { const x = 2 + (a * 7) % (a - 3); return `${x} + ${a - x}`; }, (a) => { const x = 2 + (a * 7) % (a - 3); return `${x} plus ${a - x}`; });
const sub = fact([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], (a) => { const k = 1 + (a * 5) % 9; return `${a + k} − ${k}`; }, (a) => { const k = 1 + (a * 5) % 9; return `${a + k} minus ${k}`; });
const TIMES = { 6: '2 × 3', 8: '2 × 4', 9: '3 × 3', 12: '3 × 4', 14: '2 × 7', 15: '3 × 5', 16: '4 × 4', 18: '3 × 6', 20: '4 × 5', 21: '3 × 7', 24: '4 × 6', 25: '5 × 5', 27: '3 × 9', 28: '4 × 7', 30: '5 × 6' };
const times = fact(Object.keys(TIMES).map(Number), (a) => TIMES[a], (a) => TIMES[a].replace('×', 'times'));
const div = fact([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], (a) => { const d = 2 + (a % 4); return `${a * d} ÷ ${d}`; }, (a) => { const d = 2 + (a % 4); return `${a * d} divided by ${d}`; });
const dbl = fact([2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30], (a) => `${a / 2} + ${a / 2}`, (a) => `double ${a / 2}`);

export const THEMES = [
  { id: 'numbers', name: 'Classic numbers', emoji: '🔢', blurb: 'B 1–15, I 16–30, N 31–45, G 46–60, O 61–75', numbers: true,
    cols: [
      { name: 'B', emoji: 'B', color: '#1c7ed6', items: n(1) },
      { name: 'I', emoji: 'I', color: '#e03131', items: n(16) },
      { name: 'N', emoji: 'N', color: '#2f9e44', items: n(31) },
      { name: 'G', emoji: 'G', color: '#f08c00', items: n(46) },
      { name: 'O', emoji: 'O', color: '#7048e8', items: n(61) },
    ] },
  { id: 'sports', name: 'Sports teams', emoji: '🏟️', blurb: 'MLB, NFL, NHL, NBA and WNBA teams', big: true,
    cols: [
      { name: 'MLB', emoji: '⚾', color: '#1c4e9c', items: ['Diamondbacks||Arizona', 'Braves||Atlanta', 'Orioles||Baltimore', 'Red Sox||Boston', 'Cubs||Chicago', 'White Sox||Chicago', 'Reds||Cincinnati', 'Guardians||Cleveland', 'Rockies||Colorado', 'Tigers||Detroit', 'Astros||Houston', 'Royals||Kansas City', 'Angels||Los Angeles', 'Dodgers||Los Angeles', 'Marlins||Miami', 'Brewers||Milwaukee', 'Twins||Minnesota', 'Mets||New York', 'Yankees||New York', 'Athletics||Sacramento', 'Phillies||Philadelphia', 'Pirates||Pittsburgh', 'Padres||San Diego', 'Giants||San Francisco', 'Mariners||Seattle', 'Cardinals||St. Louis', 'Rays||Tampa Bay', 'Rangers||Texas', 'Blue Jays||Toronto', 'Nationals||Washington'] },
      { name: 'NFL', emoji: '🏈', color: '#8a3b12', items: ['Cardinals||Arizona', 'Falcons||Atlanta', 'Ravens||Baltimore', 'Bills||Buffalo', 'Panthers||Carolina', 'Bears||Chicago', 'Bengals||Cincinnati', 'Browns||Cleveland', 'Cowboys||Dallas', 'Broncos||Denver', 'Lions||Detroit', 'Packers||Green Bay', 'Texans||Houston', 'Colts||Indianapolis', 'Jaguars||Jacksonville', 'Chiefs||Kansas City', 'Raiders||Las Vegas', 'Chargers||Los Angeles', 'Rams||Los Angeles', 'Dolphins||Miami', 'Vikings||Minnesota', 'Patriots||New England', 'Saints||New Orleans', 'Giants||New York', 'Jets||New York', 'Eagles||Philadelphia', 'Steelers||Pittsburgh', '49ers||San Francisco', 'Seahawks||Seattle', 'Buccaneers||Tampa Bay', 'Titans||Tennessee', 'Commanders||Washington'] },
      { name: 'NHL', emoji: '🏒', color: '#495057', items: ['Ducks||Anaheim', 'Bruins||Boston', 'Sabres||Buffalo', 'Flames||Calgary', 'Hurricanes||Carolina', 'Blackhawks||Chicago', 'Avalanche||Colorado', 'Blue Jackets||Columbus', 'Stars||Dallas', 'Red Wings||Detroit', 'Oilers||Edmonton', 'Panthers||Florida', 'Kings||Los Angeles', 'Wild||Minnesota', 'Canadiens||Montreal', 'Predators||Nashville', 'Devils||New Jersey', 'Islanders||New York', 'Rangers||New York', 'Senators||Ottawa', 'Flyers||Philadelphia', 'Penguins||Pittsburgh', 'Sharks||San Jose', 'Kraken||Seattle', 'Blues||St. Louis', 'Lightning||Tampa Bay', 'Maple Leafs||Toronto', 'Mammoth||Utah', 'Canucks||Vancouver', 'Golden Knights||Vegas', 'Capitals||Washington', 'Jets||Winnipeg'] },
      { name: 'NBA', emoji: '🏀', color: '#d9480f', items: ['Hawks||Atlanta', 'Celtics||Boston', 'Nets||Brooklyn', 'Hornets||Charlotte', 'Bulls||Chicago', 'Cavaliers||Cleveland', 'Mavericks||Dallas', 'Nuggets||Denver', 'Pistons||Detroit', 'Warriors||Golden State', 'Rockets||Houston', 'Pacers||Indiana', 'Clippers||Los Angeles', 'Lakers||Los Angeles', 'Grizzlies||Memphis', 'Heat||Miami', 'Bucks||Milwaukee', 'Timberwolves||Minnesota', 'Pelicans||New Orleans', 'Knicks||New York', 'Thunder||Oklahoma City', 'Magic||Orlando', '76ers||Philadelphia', 'Suns||Phoenix', 'Trail Blazers||Portland', 'Kings||Sacramento', 'Spurs||San Antonio', 'Raptors||Toronto', 'Jazz||Utah', 'Wizards||Washington'] },
      { name: 'WNBA', emoji: '⛹️‍♀️', color: '#c2255c', items: ['Dream||Atlanta', 'Sky||Chicago', 'Sun||Connecticut', 'Wings||Dallas', 'Valkyries||Golden State', 'Fever||Indiana', 'Aces||Las Vegas', 'Sparks||Los Angeles', 'Lynx||Minnesota', 'Liberty||New York', 'Mercury||Phoenix', 'Fire||Portland', 'Storm||Seattle', 'Tempo||Toronto', 'Mystics||Washington'] },
    ] },
  { id: 'animals', name: 'Animals', emoji: '🐾', blurb: 'Farm, ocean, wild, bugs and birds',
    cols: [
      { name: 'Farm', emoji: '🚜', color: '#e8590c', items: ['Cow|🐄', 'Pig|🐖', 'Sheep|🐑', 'Goat|🐐', 'Rooster|🐓', 'Chicken|🐔', 'Duck|🦆', 'Horse|🐎', 'Donkey|🫏', 'Turkey|🦃', 'Bunny|🐇', 'Cat|🐈', 'Dog|🐕', 'Mouse|🐁', 'Llama|🦙'] },
      { name: 'Ocean', emoji: '🌊', color: '#1c7ed6', items: ['Whale|🐳', 'Dolphin|🐬', 'Shark|🦈', 'Octopus|🐙', 'Crab|🦀', 'Sea turtle|🐢', 'Seal|🦭', 'Clownfish|🐠', 'Pufferfish|🐡', 'Squid|🦑', 'Lobster|🦞', 'Jellyfish|🪼', 'Starfish|⭐', 'Shrimp|🦐', 'Otter|🦦'] },
      { name: 'Wild', emoji: '🌴', color: '#2f9e44', items: ['Monkey|🐒', 'Gorilla|🦍', 'Tiger|🐅', 'Leopard|🐆', 'Kangaroo|🦘', 'Snake|🐍', 'Elephant|🐘', 'Hippo|🦛', 'Rhino|🦏', 'Crocodile|🐊', 'Sloth|🦥', 'Frog|🐸', 'Lizard|🦎', 'Zebra|🦓', 'Giraffe|🦒'] },
      { name: 'Bugs', emoji: '🐞', color: '#c92a2a', items: ['Bee|🐝', 'Ladybug|🐞', 'Butterfly|🦋', 'Ant|🐜', 'Caterpillar|🐛', 'Spider|🕷️', 'Cricket|🦗', 'Beetle|🪲', 'Cockroach|🪳', 'Mosquito|🦟', 'Fly|🪰', 'Snail|🐌', 'Worm|🪱', 'Scorpion|🦂', 'Germ|🦠'] },
      { name: 'Birds', emoji: '🐦', color: '#7048e8', items: ['Eagle|🦅', 'Owl|🦉', 'Peacock|🦚', 'Flamingo|🦩', 'Penguin|🐧', 'Swan|🦢', 'Dove|🕊️', 'Crow|🐦‍⬛', 'Dodo|🦤', 'Goose|🪿', 'Chick|🐥', 'Robin|🐦', 'Parrot|🦜', 'Canary|🐤', 'Bluebird|🐦'] },
    ] },
  { id: 'food', name: 'Food', emoji: '🍕', blurb: 'Fruits, veggies, desserts, breakfast and meals',
    cols: [
      { name: 'Fruits', emoji: '🍎', color: '#e03131', items: ['Apple|🍎', 'Banana|🍌', 'Grapes|🍇', 'Strawberry|🍓', 'Orange|🍊', 'Lemon|🍋', 'Watermelon|🍉', 'Pineapple|🍍', 'Mango|🥭', 'Peach|🍑', 'Cherries|🍒', 'Pear|🍐', 'Kiwi|🥝', 'Blueberries|🫐', 'Coconut|🥥'] },
      { name: 'Veggies', emoji: '🥕', color: '#2f9e44', items: ['Carrot|🥕', 'Broccoli|🥦', 'Corn|🌽', 'Cucumber|🥒', 'Tomato|🍅', 'Potato|🥔', 'Onion|🧅', 'Garlic|🧄', 'Hot pepper|🌶️', 'Bell pepper|🫑', 'Eggplant|🍆', 'Lettuce|🥬', 'Mushroom|🍄', 'Peas|🫛', 'Sweet potato|🍠'] },
      { name: 'Desserts', emoji: '🧁', color: '#d6336c', items: ['Cake|🍰', 'Cupcake|🧁', 'Cookie|🍪', 'Donut|🍩', 'Ice cream|🍦', 'Pie|🥧', 'Chocolate|🍫', 'Candy|🍬', 'Lollipop|🍭', 'Pudding|🍮', 'Birthday cake|🎂', 'Sundae|🍨', 'Mooncake|🥮', 'Dango|🍡', 'Shaved ice|🍧'] },
      { name: 'Breakfast', emoji: '🥞', color: '#f08c00', items: ['Pancakes|🥞', 'Waffles|🧇', 'Bacon|🥓', 'Fried egg|🍳', 'Croissant|🥐', 'Bagel|🥯', 'Toast|🍞', 'Cereal|🥣', 'Milk|🥛', 'Juice box|🧃', 'Boiled egg|🥚', 'Butter|🧈', 'Honey|🍯', 'Tea|🫖', 'Burrito|🌯'] },
      { name: 'Meals', emoji: '🍔', color: '#7048e8', items: ['Pizza|🍕', 'Burger|🍔', 'Hot dog|🌭', 'Fries|🍟', 'Taco|🌮', 'Popcorn|🍿', 'Pretzel|🥨', 'Cheese|🧀', 'Spaghetti|🍝', 'Sushi|🍣', 'Sandwich|🥪', 'Chicken leg|🍗', 'Dumpling|🥟', 'Noodles|🍜', 'Falafel|🧆'] },
    ] },
  { id: 'science', name: 'Space & science', emoji: '🚀', blurb: 'Space, weather, dinosaurs, your body and the lab',
    cols: [
      { name: 'Space', emoji: '🪐', color: '#364fc7', items: ['Sun|☀️', 'Moon|🌙', 'Earth|🌍', 'Mars|🔴', 'Saturn|🪐', 'Jupiter|🟠', 'Neptune|🔵', 'Milky Way|🌌', 'Comet|☄️', 'Shooting star|🌠', 'Rocket|🚀', 'Astronaut|👩‍🚀', 'Satellite|🛰️', 'Telescope|🔭', 'UFO|🛸'] },
      { name: 'Weather', emoji: '⛅', color: '#1098ad', items: ['Sunny|🌤️', 'Cloudy|⛅', 'Rain|🌧️', 'Thunderstorm|⛈️', 'Lightning|⚡', 'Rainbow|🌈', 'Snow|❄️', 'Tornado|🌪️', 'Fog|🌫️', 'Wind|💨', 'Hail|🧊', 'Hurricane|🌀', 'Heat wave|🌡️', 'Snowman|☃️', 'Sunrise|🌅'] },
      { name: 'Dinos', emoji: '🦖', color: '#2f9e44', items: ['T. rex|🦖', 'Brachiosaurus|🦕', 'Triceratops|🦖', 'Stegosaurus|🦕', 'Velociraptor|🦖', 'Pterodactyl|🦅', 'Ankylosaurus|🦕', 'Spinosaurus|🦖', 'Diplodocus|🦕', 'Parasaurolophus|🦕', 'Allosaurus|🦖', 'Iguanodon|🦕', 'Mosasaurus|🐊', 'Dilophosaurus|🦖', 'Brontosaurus|🦕'] },
      { name: 'Body', emoji: '🫀', color: '#e03131', items: ['Brain|🧠', 'Heart|❤️', 'Lungs|🫁', 'Bone|🦴', 'Tooth|🦷', 'Eye|👁️', 'Ear|👂', 'Nose|👃', 'Tongue|👅', 'Muscle|💪', 'Foot|🦶', 'Hand|✋', 'Blood|🩸', 'Leg|🦵', 'Lips|👄'] },
      { name: 'Lab', emoji: '🔬', color: '#7048e8', items: ['Magnet|🧲', 'Microscope|🔬', 'Test tube|🧪', 'Light bulb|💡', 'Battery|🔋', 'Gear|⚙️', 'DNA|🧬', 'Atom|⚛️', 'Volcano|🌋', 'Crystal|💎', 'Fire|🔥', 'Water drop|💧', 'Robot|🤖', 'Computer|💻', 'Satellite dish|📡'] },
    ] },
  { id: 'world', name: 'Around the world', emoji: '🌎', blurb: 'Countries, capitals, landmarks, US states and hello!',
    cols: [
      { name: 'Countries', emoji: '🗺️', color: '#1c7ed6', items: ['USA|🇺🇸', 'Canada|🇨🇦', 'Mexico|🇲🇽', 'Brazil|🇧🇷', 'United Kingdom|🇬🇧', 'France|🇫🇷', 'Germany|🇩🇪', 'Italy|🇮🇹', 'Spain|🇪🇸', 'Japan|🇯🇵', 'China|🇨🇳', 'India|🇮🇳', 'Australia|🇦🇺', 'Egypt|🇪🇬', 'Kenya|🇰🇪'] },
      { name: 'Capitals', emoji: '🏙️', color: '#e8590c', items: ['London|🇬🇧', 'Paris|🇫🇷', 'Tokyo|🇯🇵', 'Rome|🇮🇹', 'Madrid|🇪🇸', 'Berlin|🇩🇪', 'Ottawa|🇨🇦', 'Mexico City|🇲🇽', 'Cairo|🇪🇬', 'Beijing|🇨🇳', 'New Delhi|🇮🇳', 'Canberra|🇦🇺', 'Brasília|🇧🇷', 'Nairobi|🇰🇪', 'Washington, D.C.|🇺🇸'] },
      { name: 'Landmarks', emoji: '🗽', color: '#2f9e44', items: ['Statue of Liberty|🗽', 'Eiffel Tower|🗼', 'Great Wall|🧱', 'Pyramids|🔺', 'Taj Mahal|🕌', 'Big Ben|🕰️', 'Colosseum|🏟️', 'Grand Canyon|🏜️', 'Mount Everest|🏔️', 'Golden Gate Bridge|🌉', 'Machu Picchu|⛰️', 'Sydney Opera House|🎭', 'Niagara Falls|💦', 'Leaning Tower of Pisa|🏛️', 'Mount Rushmore|🗿'] },
      { name: 'US States', emoji: '🇺🇸', color: '#c92a2a', items: ['Alaska|🏔️', 'California|🌴', 'Texas|🤠', 'Florida|🐊', 'New York|🍎', 'Hawaii|🌺', 'Colorado|⛷️', 'Arizona|🌵', 'Ohio|🌰', 'Maine|🦞', 'Oregon|🌲', 'Georgia|🍑', 'Michigan|🚗', 'Nevada|🏜️', 'Washington|🍏'] },
      { name: 'Hello!', emoji: '👋', color: '#7048e8', items: ['Hola|🇪🇸|Spanish', 'Bonjour|🇫🇷|French', 'Ciao|🇮🇹|Italian', 'Hallo|🇩🇪|German', 'Konnichiwa|🇯🇵|Japanese', 'Nǐ hǎo|🇨🇳|Chinese', 'Namaste|🇮🇳|Hindi', 'Olá|🇧🇷|Portuguese', 'Jambo|🇰🇪|Swahili', 'Salaam|🇪🇬|Arabic', 'Shalom|🇮🇱|Hebrew', 'Annyeong|🇰🇷|Korean', 'Privet|🇷🇺|Russian', 'Hej|🇸🇪|Swedish', 'Aloha|🌺|Hawaiian'].map((s) => s + '|' + s.split('|')[2] + ' for hello: ' + s.split('|')[0]) },
    ] },
  { id: 'vehicles', name: 'Things that go', emoji: '🚗', blurb: 'Road, sky, water, rails and just for fun',
    cols: [
      { name: 'Road', emoji: '🚗', color: '#e03131', items: ['Car|🚗', 'Taxi|🚕', 'Bus|🚌', 'Police car|🚓', 'Ambulance|🚑', 'Fire truck|🚒', 'Delivery truck|🚚', 'Tractor|🚜', 'Motorcycle|🏍️', 'Bike|🚲', 'Scooter|🛴', 'Race car|🏎️', 'SUV|🚙', 'Pickup truck|🛻', 'Van|🚐'] },
      { name: 'Sky', emoji: '✈️', color: '#1c7ed6', items: ['Airplane|✈️', 'Helicopter|🚁', 'Rocket|🚀', 'Hot air balloon|🎈', 'Parachute|🪂', 'Small plane|🛩️', 'Flying saucer|🛸', 'Kite|🪁', 'Satellite|🛰️', 'Blimp|🎈', 'Jumbo jet|✈️', 'Glider|🛩️', 'Drone|🚁', 'Space shuttle|🚀', 'Jetpack|🎒'] },
      { name: 'Water', emoji: '⛵', color: '#1098ad', items: ['Sailboat|⛵', 'Speedboat|🚤', 'Cruise ship|🛳️', 'Ferry|⛴️', 'Cargo ship|🚢', 'Canoe|🛶', 'Rowboat|🚣', 'Surfboard|🏄', 'Motorboat|🛥️', 'Submarine|🫧', 'Kayak|🛶', 'Pirate ship|🏴‍☠️', 'Tugboat|🚢', 'Jet ski|🌊', 'Raft|🛟'] },
      { name: 'Rails', emoji: '🚂', color: '#495057', items: ['Steam train|🚂', 'Passenger train|🚆', 'Subway|🚇', 'Tram|🚊', 'Monorail|🚝', 'Bullet train|🚄', 'Mountain train|🚞', 'Trolley|🚋', 'Cable car|🚠', 'Gondola|🚡', 'Roller coaster|🎢', 'Caboose|🚃', 'Freight train|🚂', 'Ski lift|🚡', 'Light rail|🚈'] },
      { name: 'Fun', emoji: '🛹', color: '#7048e8', items: ['Skateboard|🛹', 'Roller skates|🛼', 'Ice skates|⛸️', 'Sled|🛷', 'Skis|⛷️', 'Snowboard|🏂', 'Shopping cart|🛒', 'Go-kart|🏎️', 'Bumper cars|🚗', 'Carousel|🎠', 'Pogo stick|🦘', 'Wheelchair|🦽', 'Tricycle|🚲', 'Wagon|🛒', 'Horse|🐎'] },
    ] },
  { id: 'holidays', name: 'Holidays', emoji: '🎉', blurb: 'Winter, Halloween, summer, birthdays and spring',
    cols: [
      { name: 'Winter', emoji: '❄️', color: '#1c7ed6', items: ['Christmas tree|🎄', 'Santa|🎅', 'Snowman|⛄', 'Reindeer|🦌', 'Present|🎁', 'Bell|🔔', 'Candle|🕯️', 'Stocking|🧦', 'Cookies|🍪', 'Snowflake|❄️', 'Menorah|🕎', 'Scarf|🧣', 'Hot cocoa|☕', 'Sleigh|🛷', 'Star|⭐'] },
      { name: 'Halloween', emoji: '🎃', color: '#e8590c', items: ['Pumpkin|🎃', 'Ghost|👻', 'Bat|🦇', 'Witch|🧙', 'Spider|🕷️', 'Spider web|🕸️', 'Skeleton|💀', 'Vampire|🧛', 'Zombie|🧟', 'Candy|🍬', 'Full moon|🌕', 'Black cat|🐈‍⬛', 'Broom|🧹', 'Haunted house|🏚️', 'Owl|🦉'] },
      { name: 'Summer', emoji: '☀️', color: '#f08c00', items: ['Beach|🏖️', 'Swimming|🏊', 'Watermelon|🍉', 'Ice cream|🍦', 'Sunglasses|🕶️', 'Flip-flops|🩴', 'Camping|🏕️', 'Fireworks|🎆', 'Hot dog|🌭', 'Seashell|🐚', 'Sunscreen|🧴', 'Kite|🪁', 'Beach umbrella|⛱️', 'Crab|🦀', 'Lemonade|🍋'] },
      { name: 'Birthday', emoji: '🎂', color: '#d6336c', items: ['Cake|🎂', 'Balloon|🎈', 'Gift|🎁', 'Party popper|🎉', 'Party face|🥳', 'Candles|🕯️', 'Confetti|🎊', 'Pizza|🍕', 'Cupcake|🧁', 'Song|🎵', 'Piñata|🪅', 'Games|🎮', 'Lollipop|🍭', 'Card|💌', 'Photo|📸'] },
      { name: 'Spring', emoji: '🌷', color: '#2f9e44', items: ['Tulip|🌷', 'Blossom|🌸', 'Chick|🐣', 'Egg hunt|🥚', 'Bunny|🐰', 'Umbrella|☔', 'Rainbow|🌈', 'Butterfly|🦋', 'Bee|🐝', 'Nest|🪺', 'Sunflower|🌻', 'Sprout|🌱', 'Clover|🍀', 'Frog|🐸', 'Bouquet|💐'] },
    ] },
  { id: 'emoji', name: 'Emoji (no reading)', emoji: '😀', blurb: 'Pictures only: great for little ones', emojiOnly: true,
    cols: [
      { name: 'Faces', emoji: '😀', color: '#f08c00', items: ['Happy|😀', 'Laughing|😂', 'In love|😍', 'Cool|😎', 'Sleepy|😴', 'Thinking|🤔', 'Scared|😱', 'Angry|😡', 'Party|🥳', 'Silly|🤪', 'Angel|😇', 'Cowboy|🤠', 'Freezing|🥶', 'Yucky|🤢', 'Nerd|🤓'] },
      { name: 'Animals', emoji: '🐶', color: '#2f9e44', items: ['Dog|🐶', 'Cat|🐱', 'Mouse|🐭', 'Bunny|🐰', 'Fox|🦊', 'Bear|🐻', 'Panda|🐼', 'Koala|🐨', 'Tiger|🐯', 'Lion|🦁', 'Cow|🐮', 'Pig|🐷', 'Frog|🐸', 'Monkey|🐵', 'Chicken|🐔'] },
      { name: 'Food', emoji: '🍎', color: '#e03131', items: ['Apple|🍎', 'Banana|🍌', 'Pizza|🍕', 'Burger|🍔', 'Fries|🍟', 'Hot dog|🌭', 'Donut|🍩', 'Cookie|🍪', 'Ice cream|🍦', 'Watermelon|🍉', 'Strawberry|🍓', 'Carrot|🥕', 'Corn|🌽', 'Cheese|🧀', 'Popcorn|🍿'] },
      { name: 'Things', emoji: '⚽', color: '#1c7ed6', items: ['Soccer ball|⚽', 'Basketball|🏀', 'Balloon|🎈', 'Present|🎁', 'Books|📚', 'Pencil|✏️', 'Guitar|🎸', 'Drum|🥁', 'Rocket|🚀', 'Car|🚗', 'Teddy bear|🧸', 'Paint|🎨', 'Alarm clock|⏰', 'Key|🔑', 'Light bulb|💡'] },
      { name: 'Nature', emoji: '🌈', color: '#7048e8', items: ['Sun|🌞', 'Moon|🌙', 'Star|⭐', 'Rainbow|🌈', 'Cloud|☁️', 'Lightning|⚡', 'Snowflake|❄️', 'Fire|🔥', 'Wave|🌊', 'Flower|🌸', 'Tree|🌳', 'Mushroom|🍄', 'Cactus|🌵', 'Leaf|🍁', 'Sunflower|🌻'] },
    ] },
  { id: 'math', name: 'Math facts', emoji: '🧮', blurb: 'The caller says a problem, your card has the answer', facts: true,
    cols: [
      { name: 'Add', emoji: '➕', color: '#2f9e44', items: add },
      { name: 'Take away', emoji: '➖', color: '#e03131', items: sub },
      { name: 'Times', emoji: '✖️', color: '#1c7ed6', items: times },
      { name: 'Divide', emoji: '➗', color: '#f08c00', items: div },
      { name: 'Doubles', emoji: '👯', color: '#7048e8', items: dbl },
    ] },
  { id: 'sight', name: 'Sight words', emoji: '📖', blurb: 'Reading words from Pre-K to 3rd grade',
    cols: [
      { name: 'Pre-K', emoji: '🐣', color: '#2f9e44', items: ['a', 'and', 'away', 'big', 'blue', 'can', 'come', 'down', 'find', 'for', 'funny', 'go', 'help', 'here', 'jump'] },
      { name: 'K', emoji: '🎒', color: '#1c7ed6', items: ['all', 'am', 'are', 'at', 'ate', 'be', 'black', 'brown', 'but', 'came', 'did', 'do', 'eat', 'four', 'get'] },
      { name: '1st', emoji: '🥇', color: '#f08c00', items: ['after', 'again', 'an', 'any', 'as', 'ask', 'by', 'could', 'every', 'fly', 'from', 'give', 'going', 'had', 'has'] },
      { name: '2nd', emoji: '🥈', color: '#e03131', items: ['always', 'around', 'because', 'been', 'before', 'best', 'both', 'buy', 'call', 'cold', 'does', 'don’t', 'fast', 'first', 'five'] },
      { name: '3rd', emoji: '🥉', color: '#7048e8', items: ['about', 'better', 'bring', 'carry', 'clean', 'cut', 'done', 'draw', 'drink', 'eight', 'fall', 'far', 'full', 'got', 'grow'] },
    ] },
  { id: 'office', name: 'Office life', emoji: '💼', blurb: 'Meeting moments and office talk: for work games', work: true,
    cols: [
      { name: 'On a call', emoji: '🎧', color: '#1c7ed6', items: ['You’re on mute|🔇', 'Can you see my screen?|🖥️', 'Sorry, go ahead|🙊', 'Dog barking|🐕', 'Frozen screen|🧊', 'Can everyone hear me?|👂', 'Next slide, please|➡️', 'Who just joined?|🚪', 'Echo… echo…|🔁', 'Kid walks in|🧒', 'Camera off|📷', 'Thumbs-up reaction|👍', 'Let’s give it 2 more minutes|⏳', 'Wrong window shared|🙈', 'I have a hard stop|🛑'] },
      { name: 'Office talk', emoji: '💬', color: '#e8590c', items: ['Let’s circle back|🔄', 'Touch base|🤝', 'Deep dive|🤿', 'Low-hanging fruit|🍎', 'Take it offline|📴', 'Ping me|📍', 'Action item|✅', 'Win-win|🏆', 'Game changer|🎮', 'Move the needle|📈', 'On my radar|📡', 'Quick question|❓', 'Per my last email|📧', 'End of day|🌇', 'Bandwidth|📶'] },
      { name: 'Break room', emoji: '☕', color: '#8a3b12', items: ['Coffee|☕', 'Donuts|🍩', 'Birthday cake|🎂', 'Microwave popcorn|🍿', 'Fridge note|📝', 'Water cooler|🚰', 'Vending machine|🥤', 'Leftover pizza|🍕', 'Favorite mug|🫖', 'Tea bags|🍵', 'Snack drawer|🍫', 'Office plant|🪴', 'Fruit bowl|🍌', 'Dishwasher|🍽️', 'Bagels|🥯'] },
      { name: 'Desk stuff', emoji: '💻', color: '#2f9e44', items: ['Stapler|📎', 'Sticky notes|🗒️', 'Highlighter|🖍️', 'Mouse|🖱️', 'Keyboard|⌨️', 'Headphones|🎧', 'Monitor|🖥️', 'Laptop|💻', 'Notebook|📓', 'Pen|🖊️', 'Desk plant|🌵', 'Calendar|📅', 'Tape|📏', 'Paper clip|📎', 'Whiteboard|📋'] },
      { name: 'Workday', emoji: '📅', color: '#7048e8', items: ['Monday|😩', 'Friday|🎉', 'Lunch break|🥪', 'All-hands|🙌', 'One-on-one|👥', 'Team lunch|🍱', 'Out of office|🏝️', 'Holiday party|🎄', 'Deadline|⏰', 'Launch day|🚀', 'Payday|💵', 'Vacation|✈️', 'First day|🌱', 'New hire|👋', 'Promotion|⭐'] },
    ] },
];

// Items come as 'text|emoji|small|call|say'; turn them into objects once.
export function parseItem(s) {
  const [t = '', e = '', sub = '', call = '', say = ''] = String(s).split('|');
  return { t: t.trim(), e: e.trim(), s: sub.trim(), c: call.trim(), say: say.trim() };
}
