// The Sudogku dogs: 60 breeds, each drawn as a cartoon face in SVG (viewBox 0 0 100 100).
// Order matters: it is the order breeds are met on the Dog Path (the first 9 are there from Level 1;
// see STARTER and UNLOCK_EVERY in engine.js). Add new breeds at the end.
// sound: how the bark sounds (pitch 1 = a middle-sized dog; howl = a husky "awoo").

export const BREEDS = [
  { id: 'beagle', name: 'Beagle', fur: '#c2702a', ear: 'flop', earC: '#7a3f12', blaze: '#fff', muzzle: '#ffffff', pitch: 1.1,
    fact: 'Beagles have amazing noses. They can sniff out almost anything!' },
  { id: 'dalmatian', name: 'Dalmatian', fur: '#fbfbfb', ear: 'flop', earC: '#2f2f2f', muzzle: '#ffffff', pitch: 1,
    spots: [[30, 44, 3.4], [67, 40, 4], [72, 62, 3], [33, 66, 2.6], [57, 35, 2.6], [43, 37, 2], [64, 72, 2], [26, 56, 2]],
    fact: 'Dalmatian puppies are born all white. Their spots come later!' },
  { id: 'corgi', name: 'Corgi', fur: '#e8892b', ear: 'point', earC: '#e8892b', blaze: '#fff', muzzle: '#ffffff', tongue: true, pitch: 1.2,
    fact: 'Corgis have short legs but they are fast runners. Queens love them!' },
  { id: 'pug', name: 'Pug', fur: '#ebc690', ear: 'small', earC: '#3a2a20', muzzle: '#3a2a20', wrinkles: true, bigEyes: true, hw: 1.07, tail: 'curl', pitch: 1.3,
    fact: 'Pugs snore, snort and sneeze. Their curly tails look like donuts!' },
  { id: 'husky', name: 'Husky', fur: '#7c8794', ear: 'point', earC: '#7c8794', face: '#fff', muzzle: '#ffffff', eye: '#4dabf7', howl: true, pitch: 0.9,
    fact: 'Huskies pull sleds through the snow. They sing "awoo" instead of barking!' },
  { id: 'poodle', name: 'Poodle', fur: '#f6d2a8', ear: 'puff', earC: '#eebb86', top: '#eebb86', bow: '#ff6fae', muzzle: '#f9dfbf', pitch: 1.15,
    fact: 'Poodles are super smart and love to swim. Their fur is curly!' },
  { id: 'golden', name: 'Golden Retriever', fur: '#e8b65c', ear: 'flop', earC: '#d39a3e', muzzle: '#f4d495', tongue: true, pitch: 0.95,
    fact: 'Golden Retrievers love to fetch. They can carry an egg without breaking it!' },
  { id: 'dachshund', name: 'Dachshund', fur: '#a14e20', ear: 'long', earC: '#6e3313', muzzle: '#b8632f', hw: 0.92, pitch: 1.2,
    fact: 'Dachshunds are long like hot dogs. They were made to dig into burrows!' },
  { id: 'chihuahua', name: 'Chihuahua', fur: '#e6b97c', ear: 'big', earC: '#e6b97c', muzzle: '#f3d6ad', bigEyes: true, hw: 0.95, pitch: 1.8,
    fact: 'Chihuahuas are the tiniest dogs of all. Some fit in a teacup!' },
  { id: 'shiba', name: 'Shiba Inu', fur: '#dc7a2e', ear: 'point', earC: '#dc7a2e', cheeks: '#fff', muzzle: '#ffffff', brows: '#fff', tail: 'curl', pitch: 1.15,
    fact: 'Shiba Inus come from Japan. When they are excited they do a "Shiba scream"!' },
  { id: 'bulldog', name: 'Bulldog', fur: '#d8b28a', ear: 'small', earC: '#b98d64', blaze: '#fff', muzzle: '#ffffff', jowls: true, teeth: true, hw: 1.13, pitch: 0.7,
    fact: 'Bulldogs are wrinkly and cuddly. They love long naps!' },
  { id: 'collie', name: 'Border Collie', fur: '#262626', ear: 'flop', earC: '#262626', blaze: '#fff', muzzle: '#ffffff', pitch: 1,
    fact: 'Border Collies are the smartest dogs. They herd sheep with just a look!' },
  { id: 'schnauzer', name: 'Schnauzer', fur: '#8a9099', ear: 'small', earC: '#6f757d', brows: '#e3e6ea', bigBrows: true, beard: '#e3e6ea', muzzle: '#c6cbd1', pitch: 1.1,
    fact: 'Schnauzers have bushy eyebrows and a beard, like a little grandpa!' },
  { id: 'stbernard', name: 'Saint Bernard', fur: '#ffffff', ear: 'flop', earC: '#a0522d', patches: '#a0522d', muzzle: '#ffffff', hw: 1.08, pitch: 0.6,
    fact: 'Saint Bernards are giant rescue dogs that helped people lost in the snowy mountains.' },
  { id: 'lab', name: 'Black Lab', fur: '#2d2d2d', ear: 'flop', earC: '#1d1d1d', muzzle: '#3b3b3b', tongue: true, pitch: 0.9,
    fact: 'Labradors love water. Their tails work like a boat rudder!' },
  { id: 'boxer', name: 'Boxer', fur: '#c7803d', ear: 'small', earC: '#a5652b', blaze: '#fff', muzzle: '#2e2420', pitch: 0.85,
    fact: 'Boxers jump and wiggle when they are happy. It is called the "kidney bean" dance!' },
  { id: 'basset', name: 'Basset Hound', fur: '#c98b4a', ear: 'long', earC: '#7a4a22', blaze: '#fff', muzzle: '#ffffff', droopy: true, pitch: 0.7,
    fact: 'Basset Hounds have super long ears that help sweep smells up to their nose!' },
  { id: 'samoyed', name: 'Samoyed', fur: '#ffffff', ear: 'point', earC: '#ffffff', ruff: '#ffffff', muzzle: '#ffffff', tongue: true, pitch: 1.05,
    fact: 'Samoyeds always look like they are smiling. Their fluffy fur keeps them warm!' },
  { id: 'bernese', name: 'Bernese Mountain Dog', fur: '#232323', ear: 'flop', earC: '#232323', brows: '#c0612f', cheeks: '#c0612f', blaze: '#fff', muzzle: '#ffffff', pitch: 0.7,
    fact: 'Bernese Mountain Dogs are big and gentle. Long ago they pulled carts of milk!' },
  { id: 'shepherd', name: 'German Shepherd', fur: '#c98a3c', ear: 'point', earC: '#2b2118', cap: '#2b2118', muzzle: '#2b2118', pitch: 0.85,
    fact: 'German Shepherds are brave helpers. Many work with police and firefighters!' },
  { id: 'pomeranian', name: 'Pomeranian', fur: '#f29b3f', ear: 'point', earC: '#f29b3f', ruff: '#f6ad5c', muzzle: '#f8c48a', hw: 0.92, bigEyes: true, pitch: 1.7,
    fact: 'Pomeranians are little fluff balls who think they are big dogs!' },
  { id: 'yorkie', name: 'Yorkie', fur: '#caa06a', ear: 'point', earC: '#caa06a', cap: '#5f6c7b', top: '#5f6c7b', bow: '#ff5c8a', muzzle: '#d9b585', hw: 0.92, pitch: 1.7,
    fact: 'Yorkies are tiny but brave. Their silky hair keeps growing like people hair!' },
  { id: 'frenchie', name: 'French Bulldog', fur: '#e9dccd', ear: 'bat', earC: '#e9dccd', muzzle: '#cdb7a0', wrinkles: true, hw: 1.06, pitch: 1.1,
    fact: 'French Bulldogs have big bat ears. They cannot swim, so they splash in puddles!' },
  { id: 'doberman', name: 'Doberman', fur: '#1f1f1f', ear: 'point', earC: '#1f1f1f', brows: '#b8682a', muzzle: '#b8682a', hw: 0.94, pitch: 0.8,
    fact: 'Dobermans are fast, strong and loyal. They are great guard dogs!' },  // ── more breeds (the first 24 run out at Level 91; with these, a new one keeps arriving every 6 levels up to Level 307)
  { id: 'cavalier', name: 'Cavalier King Charles', fur: '#ffffff', ear: 'long', earC: '#a0522d', patches: '#a0522d', blaze: '#fff', muzzle: '#ffffff', bigEyes: true, hw: 0.95, pitch: 1.3,
    fact: 'Cavaliers were the favorite lap dogs of kings. They love to cuddle!' },
  { id: 'maltese', name: 'Maltese', fur: '#ffffff', ear: 'long', earC: '#f2f2f2', top: '#ffffff', bow: '#ff6fae', muzzle: '#ffffff', hw: 0.9, pitch: 1.75,
    fact: 'Maltese dogs have long, silky white hair that can touch the floor!' },
  { id: 'shihtzu', name: 'Shih Tzu', fur: '#f1e3c8', ear: 'long', earC: '#b98a52', top: '#b98a52', bow: '#6fb8ff', beard: '#ffffff', muzzle: '#ffffff', pitch: 1.6,
    fact: 'Shih Tzu means "little lion". They lived in palaces in China!' },
  { id: 'akita', name: 'Akita', fur: '#d9853b', ear: 'point', earC: '#d9853b', face: '#fff', muzzle: '#ffffff', tail: 'curl', hw: 1.06, pitch: 0.8,
    fact: 'Akitas come from the snowy mountains of Japan. They are loyal best friends.' },
  { id: 'greatdane', name: 'Great Dane', fur: '#9aa3ad', ear: 'point', earC: '#8b939c', muzzle: '#7d858e', hw: 0.94, pitch: 0.45,
    fact: 'Great Danes are some of the tallest dogs. Standing up, they are taller than a grown-up!' },
  { id: 'rottweiler', name: 'Rottweiler', fur: '#1d1d1d', ear: 'small', earC: '#1d1d1d', brows: '#a5582a', cheeks: '#a5582a', muzzle: '#a5582a', jowls: true, hw: 1.08, pitch: 0.6,
    fact: 'Rottweilers are strong helpers. Long ago they pulled carts to market!' },
  { id: 'bloodhound', name: 'Bloodhound', fur: '#b4642c', ear: 'long', earC: '#7a3f12', muzzle: '#8a4a20', droopy: true, wrinkles: true, jowls: true, pitch: 0.55,
    fact: 'Bloodhounds have the best noses of all. They can follow a smell for days!' },
  { id: 'springer', name: 'Springer Spaniel', fur: '#ffffff', ear: 'long', earC: '#5a3a22', patches: '#5a3a22', blaze: '#fff', muzzle: '#ffffff', tongue: true, pitch: 1.1,
    fact: 'Springer Spaniels got their name because they spring and bounce everywhere!' },
  { id: 'aussie', name: 'Australian Shepherd', fur: '#8a8f98', ear: 'flop', earC: '#2f2f2f', blaze: '#fff', muzzle: '#ffffff', eye: '#4dabf7',
    spots: [[30, 42, 3.6], [68, 44, 4.2], [74, 60, 2.6], [27, 58, 2.4], [60, 33, 2.2]], pitch: 1,
    fact: 'Aussies often have one blue eye and one brown eye. They love to herd!' },
  { id: 'malamute', name: 'Alaskan Malamute', fur: '#5f646b', ear: 'point', earC: '#5f646b', cap: '#3d4046', face: '#fff', muzzle: '#ffffff', howl: true, hw: 1.08, pitch: 0.7,
    fact: 'Malamutes are huge, fluffy sled dogs. They can pull heavy loads through the snow!' },
  { id: 'westie', name: 'Westie', fur: '#ffffff', ear: 'point', earC: '#ffffff', ruff: '#ffffff', beard: '#f4f4f4', muzzle: '#ffffff', hw: 0.95, pitch: 1.5,
    fact: 'West Highland Terriers are little white dogs from Scotland. They love to dig!' },
  { id: 'scottie', name: 'Scottish Terrier', fur: '#2a2a2a', ear: 'point', earC: '#2a2a2a', brows: '#6a6a6a', bigBrows: true, beard: '#3a3a3a', muzzle: '#3a3a3a', pitch: 1.3,
    fact: 'Scotties have big beards and bushy eyebrows. They are brave little dogs!' },
  { id: 'bichon', name: 'Bichon Frise', fur: '#fffaf2', ear: 'puff', earC: '#fff6ea', top: '#ffffff', ruff: '#fffaf2', muzzle: '#ffffff', hw: 0.95, pitch: 1.65,
    fact: 'Bichons look like fluffy clouds. They love to do tricks and make people laugh!' },
  { id: 'boston', name: 'Boston Terrier', fur: '#202020', ear: 'bat', earC: '#202020', blaze: '#fff', muzzle: '#ffffff', bigEyes: true, hw: 1.04, pitch: 1.2,
    fact: 'Boston Terriers look like they wear a little tuxedo. They are called American Gentlemen!' },
  { id: 'greyhound', name: 'Greyhound', fur: '#b0a79a', ear: 'small', earC: '#9a9184', muzzle: '#c4bcb0', hw: 0.85, pitch: 1,
    fact: 'Greyhounds are the fastest dogs. They run as fast as a car in town!' },
  { id: 'whippet', name: 'Whippet', fur: '#e7d2b4', ear: 'small', earC: '#d1b892', blaze: '#fff', muzzle: '#ffffff', hw: 0.86, pitch: 1.15,
    fact: 'Whippets zoom super fast, then curl up for very long naps.' },
  { id: 'newfie', name: 'Newfoundland', fur: '#1c1c1c', ear: 'flop', earC: '#1c1c1c', muzzle: '#2a2a2a', jowls: true, tongue: true, hw: 1.14, pitch: 0.5,
    fact: 'Newfoundlands have webbed feet like ducks. They are great swimmers and lifeguards!' },
  { id: 'sheltie', name: 'Sheltie', fur: '#d08a3a', ear: 'small', earC: '#d08a3a', ruff: '#ffffff', blaze: '#fff', muzzle: '#ffffff', hw: 0.9, pitch: 1.3,
    fact: 'Shelties look like tiny Lassies. They herd sheep on windy islands!' },
  { id: 'papillon', name: 'Papillon', fur: '#ffffff', ear: 'big', earC: '#8b4513', patches: '#8b4513', blaze: '#fff', muzzle: '#ffffff', hw: 0.88, pitch: 1.75,
    fact: 'Papillon means "butterfly". Their big fluffy ears look like butterfly wings!' },
  { id: 'havanese', name: 'Havanese', fur: '#d9c2a3', ear: 'long', earC: '#b89c78', top: '#b89c78', muzzle: '#efe2cf', bigEyes: true, pitch: 1.5,
    fact: 'Havanese dogs come from Cuba. They follow their people everywhere like a shadow!' },
  { id: 'mastiff', name: 'Mastiff', fur: '#d3a56c', ear: 'small', earC: '#3a2a20', muzzle: '#3a2a20', jowls: true, wrinkles: true, hw: 1.16, pitch: 0.42,
    fact: 'Mastiffs are among the heaviest dogs. Some weigh as much as a grown-up!' },
  { id: 'weimaraner', name: 'Weimaraner', fur: '#a7a9ab', ear: 'flop', earC: '#9a9c9e', muzzle: '#b8babc', eye: '#e3b341', pitch: 0.9,
    fact: 'Weimaraners are silver-gray with golden eyes. People call them gray ghosts!' },
  { id: 'vizsla', name: 'Vizsla', fur: '#c0662e', ear: 'flop', earC: '#a8551f', muzzle: '#cf7a42', eye: '#e3b341', pitch: 1,
    fact: 'Vizslas are called velcro dogs because they stick right next to you!' },
  { id: 'pointer', name: 'Pointer', fur: '#ffffff', ear: 'flop', earC: '#6b3e1e', muzzle: '#ffffff', spots: [[31, 40, 3], [70, 42, 3.4], [66, 66, 2.4], [35, 64, 2.2]], pitch: 1,
    fact: 'Pointers freeze and point their nose at what they find. It is their special trick!' },
  { id: 'cocker', name: 'Cocker Spaniel', fur: '#e0a75c', ear: 'long', earC: '#cf8f40', top: '#cf8f40', muzzle: '#efc78f', bigEyes: true, pitch: 1.25,
    fact: 'Cocker Spaniels have long wavy ears and very happy tails!' },
  { id: 'jackrussell', name: 'Jack Russell Terrier', fur: '#ffffff', ear: 'small', earC: '#b0703a', patches: '#b0703a', blaze: '#fff', muzzle: '#ffffff', hw: 0.94, pitch: 1.45,
    fact: 'Jack Russells are full of energy. They can jump five times their own height!' },
  { id: 'sharpei', name: 'Shar Pei', fur: '#c89662', ear: 'small', earC: '#b07e4c', muzzle: '#b9875a', wrinkles: true, jowls: true, hw: 1.1, pitch: 0.8,
    fact: 'Shar Pei puppies are covered in wrinkles, like they wear a coat that is too big!' },
  { id: 'chowchow', name: 'Chow Chow', fur: '#c7622a', ear: 'small', earC: '#c7622a', ruff: '#c7622a', muzzle: '#d57a42', tail: 'curl', hw: 1.06, pitch: 0.75,
    fact: 'Chow Chows have blue-black tongues and look like fluffy lions!' },
  { id: 'basenji', name: 'Basenji', fur: '#b86a32', ear: 'point', earC: '#b86a32', blaze: '#fff', muzzle: '#ffffff', wrinkles: true, tail: 'curl', howl: true, pitch: 1.1,
    fact: 'Basenjis do not bark. They make a funny yodel sound instead!' },
  { id: 'airedale', name: 'Airedale Terrier', fur: '#c98a4a', ear: 'small', earC: '#a86c32', cap: '#2a2a2a', brows: '#d9a066', bigBrows: true, beard: '#c98a4a', muzzle: '#d9a066', pitch: 0.95,
    fact: 'Airedales are the biggest terriers. They are called the King of Terriers!' },
  { id: 'afghan', name: 'Afghan Hound', fur: '#e9c99a', ear: 'long', earC: '#e0b77e', top: '#e0b77e', muzzle: '#3a2a20', hw: 0.9, pitch: 0.9,
    fact: 'Afghan Hounds have long flowing hair, like they just came from the salon!' },
  { id: 'leonberger', name: 'Leonberger', fur: '#c88a3e', ear: 'flop', earC: '#5a3a1e', ruff: '#c88a3e', muzzle: '#2a2018', hw: 1.12, pitch: 0.55,
    fact: 'Leonbergers are giant fluffy dogs with a mane, made to look like lions!' },
  { id: 'lhasa', name: 'Lhasa Apso', fur: '#e2cfa8', ear: 'long', earC: '#c6a874', top: '#c6a874', beard: '#efe2c6', muzzle: '#efe2c6', pitch: 1.5,
    fact: 'Lhasa Apsos guarded temples high in the mountains of Tibet!' },
  { id: 'goldendoodle', name: 'Goldendoodle', fur: '#e6b980', ear: 'puff', earC: '#dca86a', top: '#dca86a', muzzle: '#f1cf9f', tongue: true, pitch: 1,
    fact: 'Goldendoodles are half Golden Retriever and half Poodle. Curly and friendly!' },
  { id: 'pekingese', name: 'Pekingese', fur: '#e1a96a', ear: 'long', earC: '#b0743b', ruff: '#e1a96a', muzzle: '#2a2018', bigEyes: true, hw: 1.04, pitch: 1.6,
    fact: 'Pekingese were royal dogs in China. Emperors carried them in their sleeves!' },
  { id: 'irishsetter', name: 'Irish Setter', fur: '#a8401c', ear: 'long', earC: '#8e3414', muzzle: '#b9502a', pitch: 1,
    fact: 'Irish Setters have shiny red coats and love to run and play all day!' },
];
export const BREED_BY_ID = Object.fromEntries(BREEDS.map((b, i) => [b.id, { ...b, index: i }]));

let uid = 0;
const shade = (hex, f) => {
  const v = parseInt(hex.slice(1), 16), ch = (s) => Math.max(0, Math.min(255, Math.round(((v >> s) & 255) * f)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};
const isDark = (hex) => { const v = parseInt(hex.slice(1), 16); return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11 < 90; };

// Ears are drawn for the left side; the right one is the mirror image.
const EAR = {
  flop: 'M27 33 C13 33 7 52 11 68 C14 79 24 79 28 69 C31 60 33 45 33 36 Z',
  long: 'M28 33 C12 35 6 60 9 80 C11 93 23 94 27 84 C31 70 33 48 33 37 Z',
  point: 'M23 45 L21 15 Q22 10 27 13 L46 31 Z',
  big: 'M26 44 L7 7 Q9 2 15 5 L46 30 Z',
  small: 'M24 37 Q16 28 25 23 Q33 22 38 31 Z',
  bat: 'M25 42 C14 33 12 13 21 10 C30 9 40 23 44 32 Z',
};
const INNER = {
  point: 'M26 40 L25 20 L40 32 Z',
  big: 'M28 38 L14 12 L40 31 Z',
  bat: 'M27 37 C20 30 19 17 23 15 C28 15 35 25 38 31 Z',
};

// The face of one breed. opts.size (CSS size), opts.cls (extra class), opts.shadow (a silhouette in one color).
export function dogSVG(id, opts = {}) {
  const b = BREED_BY_ID[id] || BREEDS[0];
  const k = 'd' + (++uid);
  const hw = b.hw || 1, rx = 30 * hw, ry = 27, cx = 50, cy = 56;
  const sil = opts.shadow; // one flat color (for dogs you haven't met)
  const C = (c) => sil || c;
  const line = sil ? sil : (isDark(b.fur) ? '#000' : 'rgba(60,30,10,.55)');
  const mirror = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/><path d="${d}" fill="${fill}" transform="translate(100 0) scale(-1 1)" ${extra}/>`;
  const earStroke = `stroke="${line}" stroke-width="1.5" stroke-linejoin="round"`;
  let back = '', front = '';

  // tail, peeking out behind the head (it wags)
  const tailD = b.tail === 'curl' ? 'M70 78 C84 80 92 70 86 62 C82 57 76 62 80 66' : 'M70 78 C80 78 90 70 92 58';
  back += `<g class="tail"><path d="${tailD}" fill="none" stroke="${C(shade(b.fur, 0.92))}" stroke-width="7" stroke-linecap="round"/></g>`;
  if (b.ruff) {
    let r = '';
    for (let a = 0; a < 360; a += 30) {
      const t = (a * Math.PI) / 180;
      r += `<circle cx="${(cx + Math.cos(t) * rx * 1.02).toFixed(1)}" cy="${(cy + 4 + Math.sin(t) * ry * 1.05).toFixed(1)}" r="9" fill="${C(b.ruff)}"/>`;
    }
    back += `<g stroke="${line}" stroke-width="1">${r}</g>`;
  }
  const earUp = ['point', 'big', 'small', 'bat'].includes(b.ear);
  let ears = '';
  if (b.ear === 'puff') {
    const puff = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${100 - x}" cy="${y}" r="${r}"/>`;
    ears = `<g fill="${C(b.earC)}" ${earStroke}>${puff(20, 48, 9)}${puff(16, 60, 10.5)}${puff(20, 72, 9)}</g>`;
  } else {
    ears = mirror(EAR[b.ear], C(b.earC), earStroke);
    if (INNER[b.ear] && !sil) ears += mirror(INNER[b.ear], '#f7b6c2');
  }
  ears = `<g class="ears">${ears}</g>`;
  if (earUp || b.ear === 'puff') back += ears;

  // head
  const clip = `<clipPath id="${k}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath>`;
  front += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${C(b.fur)}" stroke="${line}" stroke-width="1.5"/>`;
  if (!sil) {
    let m = '';
    if (b.cap) m += `<path d="M10 52 Q50 20 90 52 L90 20 L10 20 Z" fill="${b.cap}"/><path d="M44 30 Q50 44 56 30 Z" fill="${b.cap}"/>`;
    if (b.face) m += `<path d="M18 62 Q30 44 41 47 Q50 54 59 47 Q70 44 82 62 L82 90 L18 90 Z" fill="${b.face}"/><path d="M46 30 Q50 50 54 30 Z" fill="${b.face}"/>`;
    if (b.cheeks) m += `<ellipse cx="29" cy="66" rx="11" ry="9" fill="${b.cheeks}"/><ellipse cx="71" cy="66" rx="11" ry="9" fill="${b.cheeks}"/>`;
    if (b.blaze) m += `<path d="M45 26 Q50 24 55 26 L57 56 L43 56 Z" fill="${b.blaze}"/>`;
    if (b.spots) m += b.spots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#2f2f2f"/>`).join('');
    if (b.patches) m += `<ellipse cx="37" cy="49" rx="12" ry="11" fill="${b.patches}"/><ellipse cx="63" cy="49" rx="12" ry="11" fill="${b.patches}"/>`;
    if (b.top) m += `<g fill="${b.top}"><circle cx="40" cy="32" r="9"/><circle cx="50" cy="28" r="10"/><circle cx="60" cy="32" r="9"/></g>`;
    front += `<g clip-path="url(#${k})">${m}</g>`;
    if (b.top) front += `<g fill="${b.top}" stroke="${line}" stroke-width="1"><circle cx="41" cy="27" r="8"/><circle cx="59" cy="27" r="8"/><circle cx="50" cy="22" r="9"/></g>`;
    if (b.bow) front += `<g fill="${b.bow}" stroke="rgba(0,0,0,.35)" stroke-width="1"><path d="M50 18 L39 11 L39 25 Z"/><path d="M50 18 L61 11 L61 25 Z"/><circle cx="50" cy="18" r="3.4"/></g>`;
    if (b.wrinkles) front += `<g fill="none" stroke="${shade(b.fur, 0.7)}" stroke-width="1.6" stroke-linecap="round"><path d="M42 37 Q50 33 58 37"/><path d="M44 42 Q50 39 56 42"/></g>`;
  }
  if (!earUp && b.ear !== 'puff') front += ears;

  if (!sil) {
    // eyes (they blink)
    const er = b.bigEyes ? 5.6 : 4.4, ey = 51, ex = 12.5;
    const eye = (x) => `${isDark(b.fur) ? `<circle cx="${x}" cy="${ey}" r="${er + 1.3}" fill="rgba(255,255,255,.55)"/>` : ''}`
      + (b.eye ? `<circle cx="${x}" cy="${ey}" r="${er}" fill="${b.eye}"/><circle cx="${x}" cy="${ey}" r="${er * 0.55}" fill="#111"/>` : `<circle cx="${x}" cy="${ey}" r="${er}" fill="#1b1b1b"/>`)
      + `<circle cx="${x + er * 0.33}" cy="${ey - er * 0.35}" r="${er * 0.33}" fill="#fff"/>`;
    front += `<g class="eyes">${eye(cx - ex)}${eye(cx + ex)}</g>`;
    if (b.droopy) front += `<g fill="${shade(b.fur, 0.85)}"><path d="M${cx - ex - 6} ${ey - 1} Q${cx - ex} ${ey - 8} ${cx - ex + 6} ${ey - 1} Z"/><path d="M${cx + ex - 6} ${ey - 1} Q${cx + ex} ${ey - 8} ${cx + ex + 6} ${ey - 1} Z"/></g>`;
    if (b.brows) {
      front += b.bigBrows
        ? `<g fill="${b.brows}" stroke="rgba(0,0,0,.25)" stroke-width="1"><path d="M28 45 Q37 36 46 44 Q37 41 28 45Z"/><path d="M72 45 Q63 36 54 44 Q63 41 72 45Z"/></g>`
        : `<g fill="${b.brows}"><ellipse cx="${cx - ex}" cy="${ey - 9}" rx="3.4" ry="2.4"/><ellipse cx="${cx + ex}" cy="${ey - 9}" rx="3.4" ry="2.4"/></g>`;
    }
    // muzzle, nose, mouth, tongue
    const mrx = b.jowls ? 19 : 14.5, mry = b.jowls ? 12 : 11;
    if (b.beard) front += `<path d="M33 66 Q35 92 50 92 Q65 92 67 66 Z" fill="${b.beard}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>`;
    if (b.muzzle) front += `<ellipse cx="50" cy="${b.jowls ? 69 : 67}" rx="${mrx}" ry="${mry}" fill="${b.muzzle}"/>`;
    const mouthC = isDark(b.muzzle || b.fur) ? '#000' : '#3a2418';
    front += `<g class="tongue"><path d="M45.5 72 Q46 82 50 82 Q54 82 54.5 72 Z" fill="#ff7b9c" stroke="#d94a72" stroke-width="1"/></g>`;
    front += `<path d="M50 66 v4.5 M50 70.5 q-4 4.5 -8.5 1 M50 70.5 q4 4.5 8.5 1" fill="none" stroke="${mouthC}" stroke-width="2" stroke-linecap="round"/>`;
    if (b.teeth) front += '<path d="M42 72 l1.5 -4 l1.5 4 Z M55 72 l1.5 -4 l1.5 4 Z" fill="#fff"/>';
    front += `<path d="M43 60 Q50 56 57 60 Q56 66.5 50 67 Q44 66.5 43 60 Z" fill="#1d1d1d"/><ellipse cx="47.5" cy="60.2" rx="2.2" ry="1.2" fill="rgba(255,255,255,.6)"/>`;
  }
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
  return `<svg class="dog${b.tongue ? ' tongue-out' : ''}${opts.cls ? ' ' + opts.cls : ''}" viewBox="0 0 100 100"${size} aria-label="${sil ? 'A dog you haven’t met yet' : b.name}" role="img"><defs>${clip}</defs>${back}${front}</svg>`;
}
