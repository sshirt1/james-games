// Fill the Blank: the built-in cues, written for this game. "_" is the blank: "snow _" or "_ ball".
// EASY: for ages 6 to 10 (short words, lots of everyday answers). REGULAR: for the whole family.
// Every cue should have several good one-word answers. Kid-friendly, no brands. Add more freely.
(function (root) {
  'use strict';
  const list = (t) => t.split(',').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const EASY = list(`
    snow _, ice _, sun _, rain _, moon _, star _, fire _, water _, sand _, sea _, wind _, mud _,
    _ ball, _ cake, _ cream, _ pie, _ juice, _ milk, _ soup, _ bread, _ cookie, _ sandwich, _ egg, _ pizza,
    hot _, cold _, big _, little _, happy _, funny _, silly _, scary _, sleepy _, super _, magic _, baby _,
    red _, blue _, green _, yellow _, black _, white _, orange _, pink _, brown _, golden _, purple _, rainbow _,
    _ dog, _ cat, _ bear, _ fish, _ bird, _ bug, _ fly, _ horse, _ monkey, _ pig, _ shark, _ monster,
    dog _, cat _, bird _, fish _, bear _, horse _, monkey _, dragon _, pirate _, robot _, bunny _, dinosaur _,
    _ house, _ room, _ bed, _ chair, _ door, _ box, _ bag, _ book, _ light, _ table, _ park, _ yard,
    book _, bed _, bath _, door _, play _, birthday _, school _, tooth _, foot _, hand _, eye _, hair _,
    _ game, _ toy, _ party, _ hat, _ shoes, _ coat, _ time, _ day, _ night, _ boat, _ car, _ truck,
    apple _, banana _, chocolate _, cheese _, peanut _, lemon _, strawberry _, pop _, jelly _, candy _, butter _, pan _,
    race _, jump _, swimming _, soccer _, tree _, flower _, garden _, farm _, beach _, camp _, treasure _, secret _,
    lost my _, look at the _, I love _, ride a _, brush your _, eat your _, open the _, let's go _, time for _, clean your _, climb a _, wash your _,
    _ tree, _ pants, _ shirt, _ socks, _ boots, _ glasses, _ jar, _ candy, _ chips, _ dough, _ butter, _ nut,
    _ berry, _ corn, _ lunch, _ tooth, _ hair, _ face, _ nose, _ feet, _ tail, _ queen, _ princess, _ fairy,
    _ friend, _ teacher, _ doll, _ puppet, _ bus, _ train, _ bike, _ plane, _ wagon, _ ship, _ slide, _ swing,
    _ castle, _ camp, _ farm, _ fort, _ bow, _ fire, _ moon, _ clown, _ balloon, _ bee, _ frog, _ worm,
    _ bunny, _ turtle, pizza _, cookie _, egg _, corn _, pumpkin _, cow _, pig _, spider _, lion _, shark _,
    puppy _, turtle _, bee _, bug _, mouse _, belly _, ear _, arm _, shoe _, hat _, rocket _, car _,
    train _, bus _, bike _, boat _, toy _, story _, color _, paint _, puppet _, pajama _, pillow _, castle _,
    giant _, tiny _, loud _, soft _, wet _, stinky _, sticky _, zoo _, ball _, bat _, fairy _, monster _,
    cup _, new _, best _, my favorite _
  `);
  const REGULAR = list(`
    back _, break _, down _, up _, over _, under _, out _, in _, free _, long _, short _, high _,
    _ board, _ card, _ head, _ line, _ man, _ paper, _ stick, _ stone, _ stop, _ storm, _ town, _ way,
    air _, blood _, bottle _, brain _, bread _, bridge _, bubble _, business _, cable _, camera _, carpet _, chain _,
    _ cup, _ bank, _ bar, _ band, _ bell, _ belt, _ bill, _ block, _ boot, _ bowl, _ brush, _ button,
    circus _, city _, coffee _, common _, computer _, cotton _, country _, credit _, cross _, crystal _, dance _, dead _,
    _ call, _ case, _ chain, _ change, _ check, _ club, _ code, _ court, _ cover, _ cut, _ dance, _ deal,
    deep _, dinner _, double _, dream _, drive _, drop _, dry _, dust _, early _, earth _, easy _, electric _,
    _ dish, _ down, _ dress, _ drop, _ drum, _ end, _ engine, _ field, _ film, _ finger, _ floor, _ food,
    family _, fast _, field _, finger _, first _, flash _, flat _, floor _, food _, fresh _, front _, full _,
    _ frame, _ garden, _ glass, _ ground, _ guard, _ guitar, _ hall, _ heart, _ hill, _ hole, _ hour, _ job,
    general _, ghost _, glass _, good _, grand _, grass _, ground _, guest _, half _, hard _, head _, heart _,
    _ key, _ king, _ knife, _ lamp, _ land, _ leaf, _ letter, _ list, _ lock, _ machine, _ map, _ market,
    heavy _, holiday _, home _, honey _, horror _, human _, jet _, key _, kitchen _, last _, late _, laundry _,
    _ mate, _ mark, _ mask, _ meal, _ mouse, _ movie, _ music, _ net, _ news, _ number, _ office, _ oil,
    left _, letter _, life _, light _, living _, lost _, love _, lucky _, lunch _, mail _, main _, master _,
    _ paint, _ party, _ pass, _ pen, _ phone, _ pit, _ place, _ plant, _ plate, _ point, _ pool, _ pot,
    middle _, money _, morning _, mountain _, movie _, music _, natural _, neck _, night _, north _, ocean _, office _,
    _ power, _ press, _ print, _ race, _ ring, _ road, _ rock, _ roll, _ rope, _ sale, _ salad, _ sauce,
    old _, open _, paper _, parking _, party _, perfect _, personal _, phone _, photo _, picnic _, pocket _, police _,
    _ school, _ screen, _ seat, _ shop, _ show, _ side, _ sign, _ song, _ space, _ spoon, _ spot, _ star,
    post _, power _, pressure _, private _, public _, quick _, quiet _, real _, remote _, river _, road _, rock _,
    _ station, _ store, _ story, _ street, _ suit, _ table, _ tape, _ tea, _ test, _ ticket, _ tie, _ top,
    roller _, royal _, rubber _, safety _, salt _, second _, shopping _, side _, silver _, sleeping _, slow _, small _,
    _ tower, _ track, _ trip, _ wall, _ watch, _ wave, _ wheel, _ window, _ wood, _ word, _ work, _ zone,
    social _, sound _, space _, speed _, spring _, steel _, street _, strong _, summer _, sweet _, table _, talent _,
    tea _, thunder _, ticket _, time _, toilet _, tour _, traffic _, true _, video _, wild _, winter _, world _,
    _ age, _ alarm, _ angel, _ attack, _ back, _ base, _ beach, _ beat, _ bite, _ body, _ bone, _ bottle,
    _ break, _ bridge, _ builder, _ building, _ cap, _ captain, _ chart, _ chase, _ chest, _ city, _ class, _ clock,
    _ cloud, _ coach, _ coffee, _ collar, _ color, _ computer, _ control, _ corner, _ counter, _ crew, _ cross, _ crown,
    _ desk, _ doctor, _ dream, _ driver, _ dust, _ eye, _ fan, _ fight, _ force, _ gate, _ gear, _ gift,
    _ group, _ gum, _ hammer, _ holder, _ horn, _ hotel, _ ice, _ island, _ jack, _ jacket, _ jam, _ kick,
    _ kit, _ ladder, _ league, _ lesson, _ level, _ life, _ log, _ love, _ magazine, _ maker, _ match, _ mirror,
    _ model, _ money, _ mountain, _ nail, _ name, _ note, _ opener, _ pack, _ pad, _ page, _ pan, _ partner,
    _ path, _ pepper, _ picture, _ pin, _ pipe, _ player, _ pole, _ price, _ pump, _ punch, _ rack, _ record,
    _ report, _ ride, _ saw, _ season, after _, alarm _, animal _, art _, baseball _, basketball _, battle _, bell _,
    blind _, body _, bone _, bow _, box _, brick _, broken _, cash _, chicken _, child _, clean _, cloud _,
    club _, cook _, cool _, corner _, court _, crazy _, daily _, dark _, day _, desk _, diamond _, dirty _,
    dish _, drum _, emergency _, empty _, evil _, extra _, face _, false _, fan _, fashion _, final _, fishing _,
    flying _, football _, forest _, french _, frozen _, fruit _, game _, gift _, gold _, golf _, gum _, gym _,
    hammer _, health _, hidden _, house _, iron _, job _, junk _, land _, lip _, lock _, loose _, low _,
    sugar _, maple _, market _, match _, metal _, missing _, mother _, motor _, nail _, name _, news _, oil _,
    pay _, pet _, pine _, plastic _, pool _, potato _, stage _, rest _, ring _, rough _, round _, science _,
    screen _, self _, shadow _, show _, sign _, sky _, smart _, smoke _
  `);
  const api = { EASY, REGULAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FTB_CUES = api;
})(typeof window !== 'undefined' ? window : globalThis);
