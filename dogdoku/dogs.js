// The Dogdoku dogs: 24 breeds, each drawn as a cartoon face in SVG (viewBox 0 0 100 100).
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
    fact: 'Dobermans are fast, strong and loyal. They are great guard dogs!' },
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
