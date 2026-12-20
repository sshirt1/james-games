// Draws the pet (and its egg) as SVG. Every pet is built from its look: a shape, a color, a pattern and eyes,
// and gets bigger (with feet, then arms) as it grows up. Mood changes the face.
import { COLORS } from './pet.js';

let uid = 0;
const SCALE = { egg: 1, baby: 0.62, kid: 0.76, teen: 0.88, grown: 1 };
const EYE = { baby: 1.25, kid: 1.12, teen: 1.02, grown: 0.95, egg: 1 };

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('');
}

// The body outline for each shape (used for the fill and to clip the pattern).
function bodyPath(shape) {
  switch (shape) {
    case 'octo':
      return 'M34,128 C34,70 62,52 100,52 C138,52 166,70 166,128 L166,170 Q158,186 148,170 Q138,186 128,170 Q118,186 108,170 Q100,184 92,170 Q82,186 72,170 Q62,186 52,170 Q42,186 34,170 Z';
    case 'blob':
      return 'M100,52 C112,40 122,46 118,56 C150,62 170,92 170,126 C170,164 140,184 100,184 C60,184 30,164 30,126 C30,88 58,58 100,52 Z';
    default: // kitty, bunny, bear, dino: a round body
      return 'M100,58 C142,58 168,88 168,124 C168,162 140,184 100,184 C60,184 32,162 32,124 C32,88 58,58 100,58 Z';
  }
}

function ears(shape, c, dark, inner) {
  switch (shape) {
    case 'kitty':
      return `<path d="M46,96 L50,40 L90,64 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M154,96 L150,40 L110,64 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M54,82 L56,54 L78,68 Z" fill="${inner}"/><path d="M146,82 L144,54 L122,68 Z" fill="${inner}"/>`;
    case 'bunny':
      return `<ellipse cx="76" cy="36" rx="15" ry="40" transform="rotate(-12 76 60)" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <ellipse cx="124" cy="36" rx="15" ry="40" transform="rotate(12 124 60)" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <ellipse cx="76" cy="38" rx="7" ry="28" transform="rotate(-12 76 60)" fill="${inner}"/>
        <ellipse cx="124" cy="38" rx="7" ry="28" transform="rotate(12 124 60)" fill="${inner}"/>`;
    case 'bear':
      return `<circle cx="52" cy="72" r="20" fill="${c}" stroke="${dark}" stroke-width="3"/><circle cx="148" cy="72" r="20" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <circle cx="52" cy="72" r="10" fill="${inner}"/><circle cx="148" cy="72" r="10" fill="${inner}"/>`;
    case 'dino': {
      const sp = [[62, 70], [82, 58], [104, 54], [126, 58], [146, 70]];
      return `<path d="M160,150 Q196,150 194,118 Q184,140 162,132 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`
        + sp.map(([x, y]) => `<path d="M${x - 11},${y + 8} L${x},${y - 16} L${x + 11},${y + 8} Z" fill="${inner}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`).join('');
    }
    case 'blob':
      return '';
    case 'octo':
      return '';
    default:
      return '';
  }
}

function pattern(kind, c, id) {
  const light = shade(c, 0.45), dark = shade(c, -0.18);
  switch (kind) {
    case 'spots':
      return `<g clip-path="url(#${id})" fill="${dark}" opacity=".55"><circle cx="58" cy="98" r="11"/><circle cx="148" cy="112" r="9"/><circle cx="64" cy="160" r="8"/><circle cx="142" cy="160" r="12"/><circle cx="118" cy="72" r="7"/></g>`;
    case 'stripes':
      return `<g clip-path="url(#${id})" stroke="${dark}" stroke-width="9" fill="none" opacity=".5" stroke-linecap="round"><path d="M30,96 Q46,100 52,116"/><path d="M28,132 Q44,134 50,148"/><path d="M170,96 Q154,100 148,116"/><path d="M172,132 Q156,134 150,148"/><path d="M90,56 Q100,70 110,56"/></g>`;
    case 'belly':
      return `<g clip-path="url(#${id})"><ellipse cx="100" cy="166" rx="44" ry="34" fill="${light}"/></g>`;
    case 'hearts': {
      const ht = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0,4 C-6,-4 -14,2 0,12 C14,2 6,-4 0,4 Z"/>`;
      return `<g clip-path="url(#${id})" fill="${shade(c, -0.25)}" opacity=".6">${ht(54, 96, 1.1)}${ht(146, 104, 1)}${ht(62, 156, 0.9)}${ht(140, 156, 1.2)}${ht(120, 66, 0.7)}</g>`;
    }
    case 'stars': {
      const st = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0,-10 L3,-3 L10,-3 L4,2 L6,10 L0,5 L-6,10 L-4,2 L-10,-3 L-3,-3 Z"/>`;
      return `<g clip-path="url(#${id})" fill="#fff" opacity=".7">${st(54, 98, 1)}${st(148, 108, 0.9)}${st(66, 158, 0.8)}${st(138, 160, 1.1)}${st(122, 70, 0.7)}${st(82, 70, 0.5)}</g>`;
    }
    case 'patch':
      return `<g clip-path="url(#${id})"><ellipse cx="124" cy="108" rx="24" ry="20" fill="${dark}" opacity=".5"/><ellipse cx="62" cy="160" rx="20" ry="16" fill="${dark}" opacity=".5"/></g>`;
    case 'socks':
      return `<g clip-path="url(#${id})"><path d="M0,0 H200 V84 Q100,64 0,84 Z" fill="${light}"/></g>`;
    default:
      return '';
  }
}

function eyes(kind, moodName, gaze, size, c) {
  const L = 76, R = 124, Y = 112;
  if (moodName === 'sleeping') {
    return `<g stroke="#2b2d42" stroke-width="4" fill="none" stroke-linecap="round"><path d="M${L - 11},${Y} Q${L},${Y + 8} ${L + 11},${Y}"/><path d="M${R - 11},${Y} Q${R},${Y + 8} ${R + 11},${Y}"/></g>`;
  }
  if (moodName === 'joy') {
    return `<g stroke="#2b2d42" stroke-width="5" fill="none" stroke-linecap="round"><path d="M${L - 11},${Y + 4} Q${L},${Y - 10} ${L + 11},${Y + 4}"/><path d="M${R - 11},${Y + 4} Q${R},${Y - 10} ${R + 11},${Y + 4}"/></g>`;
  }
  const big = kind === 'big' ? 1.25 : 1;
  const w = 12 * size * big, p = (kind === 'sparkle' ? 9 : 7) * size * big;
  const gx = gaze === 'left' ? -5 : gaze === 'right' ? 5 : 0, gy = gaze ? 0 : 1;
  const one = (x) => {
    let s = `<circle cx="${x}" cy="${Y}" r="${w}" fill="#fff" stroke="#2b2d42" stroke-width="2.5"/>
      <circle cx="${x + gx}" cy="${Y + gy}" r="${p}" fill="#2b2d42"/>
      <circle cx="${x + gx + p * 0.35}" cy="${Y + gy - p * 0.4}" r="${p * 0.35}" fill="#fff"/>`;
    if (kind === 'sparkle') s += `<circle cx="${x + gx - p * 0.4}" cy="${Y + gy + p * 0.35}" r="${p * 0.18}" fill="#fff"/>`;
    if (kind === 'lashes') {
      const side = x < 100 ? -1 : 1;
      s += `<g stroke="#2b2d42" stroke-width="3" stroke-linecap="round"><path d="M${x + side * w * 0.6},${Y - w * 0.8} l${side * 5},-6"/><path d="M${x + side * w * 0.95},${Y - w * 0.3} l${side * 7},-3"/></g>`;
    }
    // droopy lids when sick, sad brows when sad
    if (moodName === 'sick') s += `<path d="M${x - w - 2},${Y - 1} A${w + 2},${w + 2} 0 0 1 ${x + w + 2},${Y - 1} Z" fill="${c}" stroke="#2b2d42" stroke-width="2.5"/>`;
    if (moodName === 'sad') s += `<path d="M${x - w},${Y - w - 8} L${x + w},${Y - w - 8 + (x < 100 ? -7 : 7)}" stroke="#2b2d42" stroke-width="4" stroke-linecap="round"/>`;
    return s;
  };
  return one(L) + one(R);
}

function mouth(moodName, open) {
  const Y = 140;
  if (open) return `<ellipse cx="100" cy="${Y + 2}" rx="13" ry="11" fill="#7a1e2c" stroke="#2b2d42" stroke-width="3"/><ellipse cx="100" cy="${Y + 8}" rx="7" ry="4" fill="#ff8fa3"/>`;
  const st = 'stroke="#2b2d42" stroke-width="4.5" fill="none" stroke-linecap="round"';
  switch (moodName) {
    case 'happy': case 'joy': return `<path d="M84,${Y - 4} Q100,${Y + 14} 116,${Y - 4}" ${st}/>`;
    case 'okay': return `<path d="M90,${Y} Q100,${Y + 6} 110,${Y}" ${st}/>`;
    case 'sad': return `<path d="M88,${Y + 6} Q100,${Y - 6} 112,${Y + 6}" ${st}/>`;
    case 'sick': return `<path d="M86,${Y + 2} q5,-6 10,0 t10,0 t10,0" ${st}/>`;
    case 'sleeping': return `<ellipse cx="100" cy="${Y + 1}" rx="5" ry="4" fill="#2b2d42"/>`;
    default: return `<path d="M88,${Y - 2} Q100,${Y + 10} 112,${Y - 2}" ${st}/>`;
  }
}

// Hats (on the head) and extras (face or neck). Most are an emoji placed in the right spot; a few are drawn.
// place: top (on the head), left / right (clipped on the side), face (over the eyes), neck.
const WEAR = {
  bow: ['🎀', 'right'], flower: ['🌸', 'left'], daisy: ['🌼', 'left'], hibiscus: ['🌺', 'left'], sunflower: ['🌻', 'left'],
  clover: ['🍀', 'right'], leaf: ['🍁', 'right'], feather: ['🪶', 'right'], starclip: ['🌟', 'right'], moon: ['🌙', 'right'],
  snowflake: ['❄️', 'right'], butterfly: ['🦋', 'right'], ladybug: ['🐞', 'right'], bee: ['🐝', 'right'], cherries: ['🍒', 'left'],
  lollipop: ['🍭', 'right'], balloon: ['🎈', 'right', -40], cap: ['🧢', 'top'], sunhat: ['👒', 'top'], helmet: ['⛑️', 'top'],
  strawberry: ['🍓', 'top'], mushroom: ['🍄', 'top'], pumpkin: ['🎃', 'top', 0, 54], cactus: ['🌵', 'top', 0, 52], rainbow: ['🌈', 'top', 4, 70],
  cloud: ['☁️', 'top', 4, 60], chick: ['🐥', 'top', 0, 50], frog: ['🐸', 'top', 0, 50], bird: ['🐦', 'top', 0, 50], snail: ['🐌', 'top', 0, 48],
  turtle: ['🐢', 'top', 0, 50], crab: ['🦀', 'top', 0, 50], octopus: ['🐙', 'top', 0, 52], cupcakehat: ['🧁', 'top', 0, 54], cakehat: ['🎂', 'top', 0, 58],
  donuthat: ['🍩', 'top', 2, 56], tophat: ['🎩', 'top', -4], gradcap: ['🎓', 'top', -2], crown: ['👑', 'top', -6, 58],
  goggles: ['🥽', 'face'], medal: ['🏅', 'neck'], bell: ['🔔', 'neck', 0, 28], necklace: ['📿', 'neck'], gem: ['💎', 'neck', 0, 28],
  heartpendant: ['💖', 'neck', 0, 28], ribbon: ['🎗️', 'neck', 0, 30], necktie: ['👔', 'neck', 6, 40],
};
const ln = 'stroke="#2b2d42" stroke-width="3" stroke-linejoin="round"';
function wear(id, shape) {
  const top = shape === 'blob' ? 50 : shape === 'octo' ? 52 : 58;
  const w = WEAR[id];
  if (w) {
    const [e, place, dy = 0, size] = w;
    const at = {
      top: [100, top + 12, 64], left: [62, top + 18, 40], right: [138, top + 18, 40],
      face: [100, 128, 62], neck: [100, 182, 34],
    }[place];
    return `<text x="${at[0]}" y="${at[1] + dy}" font-size="${size || at[2]}" text-anchor="middle">${e}</text>`;
  }
  switch (id) {
    case 'party':
      return `<g transform="translate(100 ${top + 4}) rotate(12)"><path d="M-22,0 L0,-62 L22,0 Z" fill="#4dabf7" ${ln}/>
        <path d="M-15,-18 L15,-18 M-8,-38 L8,-38" stroke="#ffd43b" stroke-width="7"/><circle cx="0" cy="-64" r="9" fill="#ff6b6b" ${ln}/></g>`;
    case 'halo':
      return `<ellipse cx="100" cy="${top - 18}" rx="36" ry="10" fill="none" stroke="#ffd43b" stroke-width="8"/><ellipse cx="100" cy="${top - 18}" rx="36" ry="10" fill="none" stroke="#fab005" stroke-width="2"/>`;
    case 'wizard':
      return `<g><path d="M58,${top + 6} Q100,${top + 20} 142,${top + 6} Q100,${top - 4} 58,${top + 6} Z" fill="#5f3dc4" ${ln}/>
        <path d="M74,${top + 6} Q96,${top - 80} 132,${top - 64} Q110,${top - 50} 126,${top + 6} Z" fill="#7048e8" ${ln}/>
        <text x="98" y="${top - 16}" font-size="18" text-anchor="middle">⭐</text><text x="112" y="${top - 40}" font-size="12" text-anchor="middle">✨</text></g>`;
    case 'horn':
      return `<g><path d="M88,${top + 14} L100,${top - 46} L112,${top + 14} Z" fill="#ffe066" ${ln}/>
        <path d="M91,${top + 2} L109,${top - 6} M94,${top - 12} L106,${top - 18} M97,${top - 26} L103,${top - 30}" stroke="#f59f00" stroke-width="3"/></g>`;
    case 'headphones':
      return `<g><path d="M40,112 C40,${top - 16} 160,${top - 16} 160,112" fill="none" stroke="#343a40" stroke-width="10" stroke-linecap="round"/>
        <rect x="26" y="100" width="22" height="36" rx="10" fill="#e03131" ${ln}/><rect x="152" y="100" width="22" height="36" rx="10" fill="#e03131" ${ln}/></g>`;
    case 'beanie':
      return `<g><path d="M56,${top + 14} Q56,${top - 40} 100,${top - 40} Q144,${top - 40} 144,${top + 14} Z" fill="#f03e3e" ${ln}/>
        <rect x="52" y="${top + 2}" width="96" height="18" rx="8" fill="#ffc9c9" ${ln}/><circle cx="100" cy="${top - 42}" r="12" fill="#fff" ${ln}/></g>`;
    case 'santa':
      return `<g><path d="M60,${top + 8} Q80,${top - 56} 140,${top - 30} Q150,${top - 8} 140,${top + 8} Z" fill="#e03131" ${ln}/>
        <rect x="54" y="${top}" width="92" height="18" rx="9" fill="#fff" ${ln}/><circle cx="146" cy="${top - 30}" r="11" fill="#fff" ${ln}/></g>`;
    case 'chef':
      return `<g><path d="M68,${top + 10} L68,${top - 14} Q50,${top - 30} 70,${top - 46} Q84,${top - 66} 100,${top - 50} Q116,${top - 66} 130,${top - 46} Q150,${top - 30} 132,${top - 14} L132,${top + 10} Z" fill="#fff" ${ln}/>
        <path d="M68,${top - 2} L132,${top - 2}" stroke="#dee2e6" stroke-width="3"/></g>`;
    case 'propeller':
      return `<g><path d="M58,${top + 12} Q58,${top - 28} 100,${top - 28} Q142,${top - 28} 142,${top + 12} Z" fill="#4dabf7" ${ln}/>
        <path d="M58,${top + 12} Q58,${top - 28} 100,${top - 28} L100,${top + 12} Z" fill="#ffd43b"/><path d="M58,${top + 12} Q58,${top - 28} 100,${top - 28} Q142,${top - 28} 142,${top + 12} Z" fill="none" ${ln}/>
        <path d="M100,${top - 28} V${top - 40}" ${ln}/><ellipse cx="82" cy="${top - 42}" rx="18" ry="5" fill="#f03e3e" ${ln}/><ellipse cx="118" cy="${top - 42}" rx="18" ry="5" fill="#40c057" ${ln}/></g>`;
    case 'antenna':
      return `<g><path d="M84,${top + 6} Q78,${top - 22} 68,${top - 34}" fill="none" stroke="#2b2d42" stroke-width="4"/><path d="M116,${top + 6} Q122,${top - 22} 132,${top - 34}" fill="none" stroke="#2b2d42" stroke-width="4"/>
        <circle cx="68" cy="${top - 36}" r="9" fill="#69db7c" ${ln}/><circle cx="132" cy="${top - 36}" r="9" fill="#69db7c" ${ln}/></g>`;
    case 'devil':
      return `<g fill="#e03131"><path d="M66,${top + 14} Q58,${top - 14} 70,${top - 26} Q72,${top - 6} 86,${top + 6} Z" ${ln}/><path d="M134,${top + 14} Q142,${top - 14} 130,${top - 26} Q128,${top - 6} 114,${top + 6} Z" ${ln}/></g>`;
    case 'catears':
      return `<g><path d="M56,${top + 18} L60,${top - 30} L94,${top + 2} Z" fill="#212529" ${ln}/><path d="M144,${top + 18} L140,${top - 30} L106,${top + 2} Z" fill="#212529" ${ln}/>
        <path d="M64,${top + 6} L66,${top - 16} L84,${top} Z" fill="#ff8fab"/><path d="M136,${top + 6} L134,${top - 16} L116,${top} Z" fill="#ff8fab"/></g>`;
    case 'viking':
      return `<g><path d="M60,${top + 16} Q60,${top - 30} 100,${top - 30} Q140,${top - 30} 140,${top + 16} Z" fill="#adb5bd" ${ln}/>
        <path d="M62,${top + 2} Q40,${top - 8} 36,${top - 38} Q52,${top - 16} 66,${top - 14} Z" fill="#fff9db" ${ln}/><path d="M138,${top + 2} Q160,${top - 8} 164,${top - 38} Q148,${top - 16} 134,${top - 14} Z" fill="#fff9db" ${ln}/>
        <rect x="58" y="${top + 8}" width="84" height="12" rx="5" fill="#868e96" ${ln}/><path d="M100,${top - 30} V${top + 8}" stroke="#868e96" stroke-width="6"/></g>`;
    case 'pirate':
      return `<g><path d="M44,${top + 10} Q100,${top - 70} 156,${top + 10} Q100,${top - 6} 44,${top + 10} Z" fill="#212529" ${ln}/>
        <text x="100" y="${top - 12}" font-size="24" text-anchor="middle">☠️</text></g>`;
    case 'cowboy':
      return `<g><ellipse cx="100" cy="${top + 8}" rx="64" ry="12" fill="#a0522d" ${ln}/><path d="M68,${top + 6} Q64,${top - 40} 86,${top - 34} Q100,${top - 26} 114,${top - 34} Q136,${top - 40} 132,${top + 6} Z" fill="#b5651d" ${ln}/>
        <rect x="68" y="${top - 6}" width="64" height="8" fill="#5c3317"/></g>`;
    case 'flowercrown':
      return `<g font-size="24" text-anchor="middle">${[[62, 18], [78, 4], [100, 0], [122, 4], [138, 18]].map(([x, y], i) => `<text x="${x}" y="${top + y + 4}">${['🌸', '🌼', '🌺', '🌼', '🌸'][i]}</text>`).join('')}</g>`;
    // extras
    case 'glasses':
      return `<g><rect x="56" y="100" width="40" height="26" rx="10" fill="#212529" ${ln}/><rect x="104" y="100" width="40" height="26" rx="10" fill="#212529" ${ln}/>
        <path d="M96,110 L104,110" stroke="#2b2d42" stroke-width="4"/><path d="M62,106 L74,106" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/><path d="M110,106 L122,106" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/></g>`;
    case 'nerdglasses':
      return `<g fill="#fff" fill-opacity=".25" stroke="#2b2d42" stroke-width="4"><circle cx="76" cy="112" r="17"/><circle cx="124" cy="112" r="17"/><path d="M93,110 Q100,104 107,110" fill="none"/></g>`;
    case 'heartglasses': {
      const h = (x) => `<path transform="translate(${x} 104) scale(1.6)" d="M0,4 C-6,-4 -14,2 0,12 C14,2 6,-4 0,4 Z" fill="#f03e3e" ${ln}/>`;
      return `<g>${h(76)}${h(124)}<path d="M90,112 L110,112" stroke="#2b2d42" stroke-width="4"/></g>`;
    }
    case 'starglasses': {
      const st = (x) => `<path transform="translate(${x} 112) scale(1.9)" d="M0,-10 L3,-3 L10,-3 L4,2 L6,10 L0,5 L-6,10 L-4,2 L-10,-3 L-3,-3 Z" fill="#fcc419" stroke="#2b2d42" stroke-width="1.6" stroke-linejoin="round"/>`;
      return `<g>${st(76)}${st(124)}<path d="M94,110 L106,110" stroke="#2b2d42" stroke-width="4"/></g>`;
    }
    case 'monocle':
      return '<g><circle cx="124" cy="112" r="18" fill="#fff" fill-opacity=".25" stroke="#fab005" stroke-width="4"/><path d="M140,120 Q150,150 140,170" fill="none" stroke="#fab005" stroke-width="2"/></g>';
    case 'mustache':
      return `<path d="M100,132 Q88,124 76,130 Q70,140 80,140 Q90,138 100,134 Q110,138 120,140 Q130,140 124,130 Q112,124 100,132 Z" fill="#5c3317" ${ln}/>`;
    case 'clownnose':
      return `<circle cx="100" cy="128" r="11" fill="#f03e3e" ${ln}/><circle cx="96" cy="124" r="3" fill="#fff" opacity=".7"/>`;
    case 'bowtie':
      return `<g><path d="M100,170 L76,158 L76,182 Z M100,170 L124,158 L124,182 Z" fill="#e64980" ${ln}/><circle cx="100" cy="170" r="7" fill="#c2255c" ${ln}/></g>`;
    case 'scarf':
      return `<g><path d="M50,160 Q100,184 150,160 L152,174 Q100,198 48,174 Z" fill="#1c7ed6" ${ln}/><path d="M118,176 L126,204 L140,200 L132,172 Z" fill="#1c7ed6" ${ln}/>
        <path d="M60,168 L62,180 M80,174 L80,186 M100,176 L100,190" stroke="#fff" stroke-width="4" opacity=".6"/></g>`;
    case 'bandana':
      return `<g><path d="M54,160 Q100,180 146,160 L100,198 Z" fill="#e03131" ${ln}/><circle cx="90" cy="176" r="3" fill="#fff"/><circle cx="110" cy="176" r="3" fill="#fff"/><circle cx="100" cy="186" r="3" fill="#fff"/></g>`;
    case 'lei':
      return `<g font-size="20" text-anchor="middle">${[[56, 164], [72, 174], [90, 180], [110, 180], [128, 174], [144, 164]].map(([x, y], i) => `<text x="${x}" y="${y}">${['🌺', '🌼', '🌸'][i % 3]}</text>`).join('')}</g>`;
    case 'pearls':
      return `<g fill="#fff" stroke="#adb5bd" stroke-width="1.5">${Array.from({ length: 11 }, (_, i) => { const a = Math.PI * (0.15 + (0.7 * i) / 10); return `<circle cx="${100 - Math.cos(a) * 50}" cy="${150 + Math.sin(a) * 22}" r="5.5"/>`; }).join('')}</g>`;
    default: return '';
  }
}

// opts: { look, stage ('baby'…'grown'), mood ('happy','okay','sad','sick','sleeping','joy'), hat, extra, gaze ('left'|'right'), open (mouth) }
export function petSVG({ look, stage = 'kid', mood = 'happy', hat: hatId = '', extra = '', gaze = '', open = false } = {}) {
  const l = look || {};
  const c = COLORS[l.color] || COLORS[0], dark = shade(c, -0.45), inner = shade(c, 0.5);
  const id = 'pp' + ++uid;
  const s = SCALE[stage] || 1, es = EYE[stage] || 1;
  const shape = l.shape || 'blob';
  const legs = stage === 'baby' || shape === 'octo' ? '' : `<ellipse cx="72" cy="184" rx="20" ry="11" fill="${shade(c, -0.15)}" stroke="${dark}" stroke-width="3"/><ellipse cx="128" cy="184" rx="20" ry="11" fill="${shade(c, -0.15)}" stroke="${dark}" stroke-width="3"/>`;
  const arms = stage === 'teen' || stage === 'grown'
    ? `<ellipse cx="34" cy="138" rx="12" ry="20" transform="rotate(25 34 138)" fill="${c}" stroke="${dark}" stroke-width="3"/><ellipse cx="166" cy="138" rx="12" ry="20" transform="rotate(-25 166 138)" fill="${c}" stroke="${dark}" stroke-width="3"/>` : '';
  const body = bodyPath(shape);
  const sickTint = mood === 'sick' ? `<path d="${body}" fill="#94d82d" opacity=".28"/>` : '';
  const sweat = mood === 'sick' ? '<path d="M150,92 q8,12 0,18 q-8,-6 0,-18 Z" fill="#74c0fc" stroke="#1c7ed6" stroke-width="2"/>' : '';
  const blush = mood === 'sick' ? '' : `<ellipse cx="62" cy="134" rx="10" ry="6" fill="#ff6b9a" opacity=".38"/><ellipse cx="138" cy="134" rx="10" ry="6" fill="#ff6b9a" opacity=".38"/>`;
  const shine = `<ellipse cx="70" cy="80" rx="14" ry="8" transform="rotate(-30 70 80)" fill="#fff" opacity=".35"/>`;
  const octoMarks = shape === 'octo' ? `<g fill="${inner}" opacity=".8"><circle cx="58" cy="164" r="3"/><circle cx="80" cy="166" r="3"/><circle cx="120" cy="166" r="3"/><circle cx="142" cy="164" r="3"/></g>` : '';
  const kittyWhiskers = shape === 'kitty' ? `<g stroke="${dark}" stroke-width="2.5" stroke-linecap="round" opacity=".7"><path d="M52,132 L30,128 M52,140 L30,144 M148,132 L170,128 M148,140 L170,144"/></g>` : '';
  const nose = shape === 'bear' || shape === 'kitty' ? `<ellipse cx="100" cy="128" rx="6" ry="4.5" fill="${dark}"/>` : '';
  return `<svg viewBox="-20 -50 240 250" xmlns="http://www.w3.org/2000/svg" class="petsvg" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${body}"/></clipPath></defs>
    <ellipse cx="100" cy="192" rx="${62 * s}" ry="${8 * s}" fill="#000" opacity=".18"/>
    <g transform="translate(100 192) scale(${s}) translate(-100 -192)">
      ${ears(shape, c, dark, inner)}${legs}${arms}
      <path d="${body}" fill="${c}" stroke="${dark}" stroke-width="3.5" stroke-linejoin="round"/>
      ${pattern(l.pattern, c, id)}${octoMarks}${shine}${sickTint}${blush}${kittyWhiskers}
      ${eyes(l.eyes, mood, gaze, es, c)}${nose}${mouth(mood, open)}${sweat}
      ${wear(extra, shape)}${wear(hatId, shape)}
    </g>
  </svg>`;
}

// The egg, with more cracks as it gets tapped (0–4).
export function eggSVG(look, cracks = 0) {
  const c = COLORS[look?.color] || COLORS[0], dark = shade(c, -0.4), light = shade(c, 0.55);
  const cr = [
    'M70,96 L82,104 L76,114',
    'M118,88 L128,98 L120,106 L130,114',
    'M60,128 L74,132 L70,144 L84,148',
    'M100,70 L106,82 L98,90 L108,100 L100,110',
  ].slice(0, cracks).map((d) => `<path d="${d}" stroke="#2b2d42" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return `<svg viewBox="-20 -50 240 250" xmlns="http://www.w3.org/2000/svg" class="petsvg" aria-hidden="true">
    <ellipse cx="100" cy="190" rx="52" ry="8" fill="#000" opacity=".18"/>
    <path d="M100,30 C140,30 160,100 160,130 C160,166 134,188 100,188 C66,188 40,166 40,130 C40,100 60,30 100,30 Z" fill="${light}" stroke="${dark}" stroke-width="4"/>
    <g fill="${c}"><circle cx="78" cy="80" r="12"/><circle cx="124" cy="120" r="15"/><circle cx="72" cy="150" r="10"/><circle cx="120" cy="62" r="8"/><circle cx="98" cy="166" r="9"/></g>
    <ellipse cx="74" cy="66" rx="10" ry="18" transform="rotate(25 74 66)" fill="#fff" opacity=".55"/>
    ${cr}
  </svg>`;
}
