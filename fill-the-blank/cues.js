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
    lost my _, look at the _, I love _, ride a _, brush your _, eat your _, open the _, let's go _, time for _, clean your _, climb a _, wash your _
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
    tea _, thunder _, ticket _, time _, toilet _, tour _, traffic _, true _, video _, wild _, winter _, world _
  `);
  const api = { EASY, REGULAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FTB_CUES = api;
})(typeof window !== 'undefined' ? window : globalThis);
