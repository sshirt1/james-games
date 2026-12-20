// Build-your-own cartoon avatars for accounts, shared by every James Games game that has
// sign-in (Pinochle, Tile Tycoon, Yaniv, Casino, Chinese Patience) and the Leaderboard page.
// An avatar is a small object of numbers, e.g. { skin: 2, hair: 3, hc: 1, eyes: 0, ... }, saved on the
// account (pinochle_players.avatar) and drawn here as an SVG. Each number picks one option from the
// lists below, so nothing a player types ever ends up inside the picture.
import { account, supabaseClient as sb, setAvatar } from './account.js';

// ---------------------------------------------------------------- the options
// New choices are only ever added at the END of a list: saved avatars store positions in these lists.
const BG = ['#74c0fc', '#ffa8a8', '#b2f2bb', '#ffe066', '#d0bfff', '#ffc078', '#63e6be', '#f783ac', '#a5d8ff', '#ced4da',
  '#1b2a4a', '#212529', '#fff3bf', '#e599f7', '#96f2d7', '#ffd8a8'];
const SKIN = ['#ffe0c7', '#f9c9a0', '#e8a878', '#c68642', '#8d5524', '#5c3a1e', '#a9e34b', '#74c0fc',
  '#d0bfff', '#ffa8a8', '#adb5bd', '#ffd43b'];
const HAIR_COLOR = ['#2b1d0e', '#6f4518', '#b5651d', '#e8c26b', '#f4e7b5', '#c92a2a', '#868e96', '#f06595', '#4dabf7', '#82c91e',
  '#7048e8', '#f76707', '#12b886', '#ffffff', '#212529'];
const SHIRT = ['#e03131', '#1c7ed6', '#2f9e44', '#f59f00', '#7048e8', '#f06595', '#212529', '#ffffff', '#0ca678', '#fd7e14',
  '#ffd43b', '#ff8787', '#74c0fc', '#8ce99a', '#e599f7', '#868e96'];
const HAT_COLOR = '#e03131';

// How many choices each part has. brow, nose, top (clothes style) and bgp (background pattern) came later;
// avatars saved before them get 0 (none / t-shirt / plain), so they look the same as before.
const PARTS = {
  bg: { n: BG.length }, skin: { n: SKIN.length }, hc: { n: HAIR_COLOR.length }, shirt: { n: SHIRT.length },
  hair: { n: 19 }, eyes: { n: 13 }, mouth: { n: 13 }, hat: { n: 24 }, extra: { n: 13 },
  brow: { n: 6 }, nose: { n: 5 }, top: { n: 11 }, bgp: { n: 9 },
};
const DEFAULT = { bg: 0, skin: 1, hc: 1, shirt: 1, hair: 1, eyes: 1, mouth: 0, hat: 0, extra: 0, brow: 0, nose: 0, top: 0, bgp: 0 };

export function normalize(a) {
  const out = {};
  for (const [k, p] of Object.entries(PARTS)) {
    const v = Number(a?.[k]);
    out[k] = Number.isInteger(v) && v >= 0 && v < p.n ? v : DEFAULT[k];
  }
  return out;
}
export function randomAvatar() {
  const a = {};
  for (const [k, p] of Object.entries(PARTS)) a[k] = Math.floor(Math.random() * p.n);
  // keep surprises fun but not too busy
  if (Math.random() < 0.5) a.hat = 0;
  if (Math.random() < 0.5) a.extra = 0;
  if (Math.random() < 0.5) a.bgp = 0;
  if (Math.random() < 0.4) a.top = 0;
  return a;
}

// ---------------------------------------------------------------- drawing
const INK = '#2b2b2b';
function star(cx, cy, r, inner = 0.45) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(ang)).toFixed(1)} ${(cy + rr * Math.sin(ang)).toFixed(1)} `;
  }
  return d + 'Z';
}
const heart = (x, y, s) => `M${x} ${y + s} C${x - 2 * s} ${y - 0.2 * s} ${x - s} ${y - 1.4 * s} ${x} ${y - 0.5 * s} C${x + s} ${y - 1.4 * s} ${x + 2 * s} ${y - 0.2 * s} ${x} ${y + s} Z`;

function pattern(style) {
  const W = 'fill="#fff" fill-opacity=".35"';
  switch (style) {
    case 1: { let s = ''; for (let y = 8; y < 100; y += 18) for (let x = (y / 18) % 2 ? 17 : 8; x < 100; x += 18) s += `<circle cx="${x}" cy="${y}" r="3"/>`; return `<g ${W}>${s}</g>`; }
    case 2: { let s = ''; for (let i = -100; i < 100; i += 16) s += `<path d="M${i} 100 L${i + 100} 0" />`; return `<g stroke="#fff" stroke-opacity=".3" stroke-width="6">${s}</g>`; }
    case 3: return `<g ${W}>${[[14, 18, 7], [84, 22, 6], [22, 82, 5], [80, 80, 7], [50, 8, 4], [8, 50, 4], [92, 52, 4]].map(([x, y, r]) => `<path d="${star(x, y, r)}"/>`).join('')}</g>`;
    case 4: return `<g ${W}>${[[16, 20, 5], [84, 20, 5], [12, 76, 4], [88, 78, 4], [50, 8, 3]].map(([x, y, s]) => `<path d="${heart(x, y, s)}"/>`).join('')}</g>`;
    case 5: { let s = ''; for (let i = 0; i < 12; i += 2) { const a1 = (i * Math.PI) / 6, a2 = ((i + 1) * Math.PI) / 6; s += `<path d="M50 60 L${(50 + 90 * Math.cos(a1)).toFixed(1)} ${(60 + 90 * Math.sin(a1)).toFixed(1)} L${(50 + 90 * Math.cos(a2)).toFixed(1)} ${(60 + 90 * Math.sin(a2)).toFixed(1)} Z"/>`; } return `<g fill="#fff" fill-opacity=".22">${s}</g>`; }
    case 6: { let s = ''; for (let y = 0; y < 100; y += 20) for (let x = (y / 20) % 2 ? 20 : 0; x < 100; x += 40) s += `<rect x="${x}" y="${y}" width="20" height="20"/>`; return `<g fill="#fff" fill-opacity=".25">${s}</g>`; }
    case 7: return `<g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2">${[[16, 24, 8], [82, 18, 6], [88, 70, 9], [12, 72, 5], [30, 8, 4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
    case 8: return `<g fill="none" stroke-width="7" opacity=".7">${['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#9775fa'].map((c, i) => `<circle cx="50" cy="104" r="${92 - i * 7}" stroke="${c}"/>`).join('')}</g>`;
    default: return '';
  }
}

function hairBack(style, c) {
  switch (style) {
    case 3: return `<path d="M17 56 Q15 14 50 14 Q85 14 83 56 L86 96 Q50 104 14 96 Z" fill="${c}"/>`;          // long
    case 4: return `<g fill="${c}"><circle cx="50" cy="30" r="24"/><circle cx="28" cy="40" r="17"/><circle cx="72" cy="40" r="17"/><circle cx="24" cy="58" r="12"/><circle cx="76" cy="58" r="12"/></g>`; // curly
    case 5: return `<path d="M76 36 Q98 44 90 78 Q84 64 74 52 Z" fill="${c}"/>`;                                   // ponytail
    case 8: return `<path d="M20 56 Q16 20 50 18 Q84 20 80 56 L78 74 L22 74 Z" fill="${c}"/>`;                     // bob
    case 9: return `<g fill="${c}"><circle cx="12" cy="66" r="10"/><circle cx="88" cy="66" r="10"/></g>`;          // pigtails
    case 14: return `<path d="M18 52 Q14 12 50 12 Q86 12 82 52 Q90 62 84 72 Q92 82 84 92 Q88 100 80 104 L20 104 Q12 100 16 92 Q8 82 16 72 Q10 62 18 52 Z" fill="${c}"/>`; // long wavy
    case 16: { let s = ''; for (let y = 58; y <= 98; y += 8) s += `<circle cx="18" cy="${y}" r="5.5"/><circle cx="82" cy="${y}" r="5.5"/>`; return `<g fill="${c}" stroke="rgba(0,0,0,.15)">${s}</g>`; } // braids
    default: return '';
  }
}
function hairFront(style, c) {
  const top = `<path d="M21 54 Q19 20 50 20 Q81 20 79 54 Q74 36 52 34 Q30 33 21 54 Z" fill="${c}"/>`;
  const fringe = `<path d="M22 56 Q18 18 50 18 Q82 18 78 56 Q70 34 56 38 Q52 30 46 38 Q30 34 22 56 Z" fill="${c}"/>`;
  switch (style) {
    case 1: return top;                                                                                             // short
    case 2: return `<path d="M21 52 L22 30 L30 34 L33 16 L42 28 L50 10 L58 28 L67 16 L70 34 L78 30 L79 52 Q72 36 50 35 Q28 36 21 52 Z" fill="${c}"/>`; // spiky
    case 3: case 8: case 14: return fringe;                                                                         // long, bob, wavy
    case 4: return `<g fill="${c}"><circle cx="36" cy="28" r="11"/><circle cx="50" cy="24" r="12"/><circle cx="64" cy="28" r="11"/></g>`;
    case 5: return top + `<circle cx="78" cy="38" r="5" fill="#f06595"/>`;
    case 6: return `<rect x="43" y="8" width="14" height="34" rx="7" fill="${c}"/>`;                              // mohawk
    case 7: return top + `<circle cx="50" cy="15" r="11" fill="${c}"/>`;                                             // bun
    case 9: return top + `<g fill="#f06595"><circle cx="19" cy="60" r="3.5"/><circle cx="81" cy="60" r="3.5"/></g>`; // pigtails' ties
    case 10: return `<path d="M21 56 Q16 16 50 17 Q84 18 80 52 Q74 32 58 34 Q38 36 28 48 Q24 52 21 56 Z" fill="${c}"/>`; // side swoop
    case 11: return `<path d="M22 50 Q22 23 50 23 Q78 23 78 50 Q72 33 50 32 Q28 33 22 50 Z" fill="${c}" fill-opacity=".65"/>`; // buzz cut
    case 12: return `<g fill="${c}"><circle cx="26" cy="22" r="13"/><circle cx="74" cy="22" r="13"/></g>` + top; // afro puffs
    case 13: return top + `<g fill="${c}" stroke="rgba(0,0,0,.2)" stroke-width="2"><circle cx="30" cy="20" r="8"/><circle cx="70" cy="20" r="8"/></g>`; // space buns
    case 15: return top + `<ellipse cx="50" cy="14" rx="8" ry="10" fill="${c}"/><rect x="44" y="20" width="12" height="4" rx="2" fill="#f06595"/>`; // top knot
    case 16: return top;                                                                                            // braids
    case 17: return `<path d="M22 50 L22 14 L78 14 L78 50 Q72 33 50 33 Q28 33 22 50 Z" fill="${c}"/>`;            // flat top
    case 18: return `<path d="M21 56 Q18 18 50 18 Q82 18 79 56 Q74 32 53 30 L50 36 L47 30 Q26 32 21 56 Z" fill="${c}"/>`; // middle part
    default: return '';                                                                                             // 0: no hair
  }
}
function brows(style, c) {
  const line = (d, w = 2.8) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  switch (style) {
    case 1: return line('M33 45 Q39 41 45 45') + line('M55 45 Q61 41 67 45');
    case 2: return line('M33 42 Q39 36 45 42') + line('M55 42 Q61 36 67 42');
    case 3: return line('M33 43 L45 47', 3.2) + line('M55 47 L67 43', 3.2);
    case 4: return line('M32 45 Q39 40 46 45', 5) + line('M54 45 Q61 40 68 45', 5);
    case 5: return line('M33 47 L45 43') + line('M55 43 L67 47');
    default: return '';
  }
}
function eyes(style) {
  const pair = (f) => f(39) + f(61);
  switch (style) {
    case 0: return pair((x) => `<circle cx="${x}" cy="54" r="4" fill="${INK}"/>`);
    case 1: return pair((x) => `<circle cx="${x}" cy="53" r="7" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + 1}" cy="54" r="3.6" fill="${INK}"/><circle cx="${x + 2.3}" cy="52.4" r="1.2" fill="#fff"/>`);
    case 2: return pair((x) => `<path d="M${x - 5} 56 Q${x} 49 ${x + 5} 56" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`);
    case 3: return `<circle cx="39" cy="54" r="4" fill="${INK}"/><path d="M56 55 Q61 51 66 55" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case 4: return `<g fill="#1b1b1b"><rect x="28" y="47" width="20" height="13" rx="5"/><rect x="52" y="47" width="20" height="13" rx="5"/><rect x="46" y="50" width="8" height="3"/></g><path d="M31 50 L36 50" stroke="#fff" stroke-width="2" opacity=".6"/>`;
    case 5: return pair((x) => `<path d="M${x} 59 L${x - 6} 52 Q${x - 6} 47 ${x - 3} 47 Q${x} 47 ${x} 50 Q${x} 47 ${x + 3} 47 Q${x + 6} 47 ${x + 6} 52 Z" fill="#e03131"/>`);
    case 6: return pair((x) => `<path d="M${x - 6} 53 Q${x} 61 ${x + 6} 53 Z" fill="${INK}"/><path d="M${x - 7} 53 L${x + 7} 53" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`); // sleepy
    case 7: return pair((x) => `<circle cx="${x}" cy="53" r="8" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="${x}" cy="53" r="2.5" fill="${INK}"/>`); // surprised
    case 8: return `<circle cx="39" cy="54" r="4.5" fill="${INK}"/><circle cx="61" cy="54" r="4.5" fill="${INK}"/><path d="M35 51 l-3 -3 M37.5 49.5 l-1.5 -4 M65 51 l3 -3 M62.5 49.5 l1.5 -4" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`; // lashes
    case 9: return pair((x) => `<ellipse cx="${x}" cy="54" rx="6.5" ry="5.5" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + 3}" cy="54" r="3" fill="${INK}"/>`); // side glance
    case 10: return pair((x) => `<path d="${star(x, 54, 7.5)}" fill="#ffd43b" stroke="#f08c00" stroke-width="1.2" stroke-linejoin="round"/>`); // star eyes
    case 11: return `<circle cx="39" cy="53" r="8.5" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="37" cy="56" r="3.6" fill="${INK}"/><circle cx="61" cy="53" r="8.5" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="63" cy="50" r="3.6" fill="${INK}"/>`; // googly
    case 12: return pair((x) => `<ellipse cx="${x}" cy="54" rx="5" ry="7" fill="${INK}"/><circle cx="${x + 1.6}" cy="51" r="2" fill="#fff"/><circle cx="${x - 1.8}" cy="57" r="1" fill="#fff"/>`); // sparkly
    default: return '';
  }
}
function nose(style) {
  switch (style) {
    case 1: return `<ellipse cx="50" cy="62" rx="2.4" ry="1.8" fill="rgba(0,0,0,.35)"/>`;
    case 2: return `<circle cx="50" cy="61" r="4" fill="rgba(0,0,0,.12)"/>`;
    case 3: return `<path d="M50 55 Q45 62 51 63" fill="none" stroke="rgba(0,0,0,.4)" stroke-width="2" stroke-linecap="round"/>`;
    case 4: return `<g fill="rgba(0,0,0,.35)"><circle cx="47.5" cy="62" r="1.4"/><circle cx="52.5" cy="62" r="1.4"/></g>`;
    default: return '';
  }
}
function mouth(style) {
  const smile = `<path d="M41 67 Q50 76 59 67" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
  const grin = `<path d="M37 65 Q50 84 63 65 Z" fill="#8b1a1a"/><path d="M39 66 L61 66 L60 69 L40 69 Z" fill="#fff"/>`;
  switch (style) {
    case 0: return smile;
    case 1: return grin;
    case 2: return `<ellipse cx="50" cy="70" rx="5" ry="6" fill="#8b1a1a"/>`;
    case 3: return `<path d="M40 66 Q50 76 60 66 Z" fill="#8b1a1a"/><path d="M45 70 Q50 82 55 70 Z" fill="#f783ac"/>`;
    case 4: return `<path d="M42 70 Q52 72 59 65" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case 5: return `<path d="M42 67 Q46 72 50 67 Q54 72 58 67" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`; // cat
    case 6: return `<path d="M40 66 Q50 77 60 66 Z" fill="#8b1a1a"/><g fill="#fff"><path d="M43 66.5 L45 72 L47 67 Z"/><path d="M53 67 L55 72 L57 66.5 Z"/></g>`; // fangs
    case 7: return grin + `<path d="M40 67.5 L60 67.5" stroke="#868e96" stroke-width="1.6"/><g fill="#adb5bd">${[43, 47, 51, 55].map((x) => `<rect x="${x}" y="66.3" width="2.4" height="2.4"/>`).join('')}</g>`; // braces
    case 8: return `<circle cx="54" cy="70" r="3.5" fill="none" stroke="${INK}" stroke-width="2.6"/>`; // whistle
    case 9: return `<path d="M53 70 Q58 81 62 70.5 Z" fill="#f783ac"/>` + smile; // tongue to the side
    case 10: return `<path d="M36 64 Q50 90 64 64 Z" fill="#8b1a1a"/><path d="M38 65 L62 65 L61 68 L39 68 Z" fill="#fff"/><ellipse cx="50" cy="78" rx="7" ry="4" fill="#f783ac"/>`; // big laugh
    case 11: return grin + `<rect x="49" y="66" width="2.4" height="3.2" fill="#8b1a1a"/>`; // gap tooth
    case 12: return `<path d="M41 70 Q45.5 66 50 70 Q54.5 74 59 70" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`; // wobbly
    default: return '';
  }
}
// Extras drawn under the eyes and mouth; the rest go on top.
const UNDER = new Set([1, 2, 5, 9, 11]);
function extra(style, hc) {
  switch (style) {
    case 1: return `<g fill="#b5651d" opacity=".7"><circle cx="32" cy="63" r="1.4"/><circle cx="36" cy="66" r="1.4"/><circle cx="30" cy="67" r="1.4"/><circle cx="68" cy="63" r="1.4"/><circle cx="64" cy="66" r="1.4"/><circle cx="70" cy="67" r="1.4"/></g>`;
    case 2: return `<g fill="#ff6b6b" opacity=".45"><ellipse cx="31" cy="65" rx="6" ry="4"/><ellipse cx="69" cy="65" rx="6" ry="4"/></g>`;
    case 3: return `<g fill="none" stroke="${INK}" stroke-width="2.2"><circle cx="39" cy="54" r="9"/><circle cx="61" cy="54" r="9"/><path d="M48 53 L52 53"/></g>`;
    case 4: return `<path d="M36 66 Q43 59 50 64 Q57 59 64 66 Q57 64 50 67 Q43 64 36 66 Z" fill="${hc}"/>`;
    case 5: return `<path d="M23 56 Q25 92 50 93 Q75 92 77 56 Q73 74 61 75 Q50 70 39 75 Q27 74 23 56 Z" fill="${hc}"/>`; // beard
    case 6: return `<path d="M24 46 L78 60" stroke="#212529" stroke-width="2"/><ellipse cx="61" cy="54" rx="8.5" ry="7.5" fill="#212529"/>`; // eye patch
    case 7: return `<g transform="rotate(-25 68 66)"><rect x="61" y="63" width="14" height="6" rx="3" fill="#ffc9a0" stroke="#e8a878"/><rect x="66" y="63.5" width="4" height="5" fill="#e8a878" opacity=".5"/></g>`; // bandage
    case 8: return `<path d="M34 64 L18 61 M34 67 L17 68 M34 70 L19 75 M66 64 L82 61 M66 67 L83 68 M66 70 L81 75" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`; // whiskers
    case 9: return `<g fill="#f06595" opacity=".8"><path d="${heart(31, 64, 3.2)}"/><path d="${heart(69, 64, 3.2)}"/></g>`; // heart cheeks
    case 10: return `<g stroke="#fff" stroke-width="2.4"><rect x="29" y="47" width="19" height="13" rx="3" fill="#ff6b6b" fill-opacity=".85"/><rect x="52" y="47" width="19" height="13" rx="3" fill="#4dabf7" fill-opacity=".85"/><path d="M48 52 L52 52"/></g>`; // 3D glasses
    case 11: return `<path d="${star(30, 64, 5)}" fill="#ffd43b" stroke="#f08c00" stroke-width="1"/>`; // star face paint
    case 12: return `<circle cx="50" cy="62" r="5.5" fill="#e03131"/><circle cx="48" cy="60" r="1.6" fill="#fff" opacity=".7"/>`; // clown nose
    default: return '';
  }
}
function hat(style, hc) {
  switch (style) {
    case 1: return `<path d="M20 44 Q22 13 50 13 Q78 13 80 44 Z" fill="${HAT_COLOR}"/><path d="M50 38 Q82 35 95 46 Q80 48 50 46 Z" fill="#a61e1e"/><circle cx="50" cy="14" r="3" fill="#a61e1e"/>`;
    case 2: return `<path d="M22 40 L24 12 L37 26 L50 6 L63 26 L76 12 L78 40 Z" fill="#fcc419" stroke="#e67700" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="30" r="4" fill="#e03131"/><circle cx="34" cy="33" r="3" fill="#1c7ed6"/><circle cx="66" cy="33" r="3" fill="#2f9e44"/>`;
    case 3: return `<path d="M33 34 L50 -2 L67 34 Z" fill="#7048e8"/><path d="M39 22 L61 22 M44 12 L56 12" stroke="#ffe066" stroke-width="4"/><circle cx="50" cy="0" r="5" fill="#ffe066"/>`;
    case 4: return `<path d="M19 47 Q19 11 50 11 Q81 11 81 47 Z" fill="#1c7ed6"/><rect x="17" y="40" width="66" height="10" rx="5" fill="#1864ab"/><circle cx="50" cy="9" r="7" fill="#fff"/>`;
    case 5: return `<path d="M24 38 L56 -6 L78 38 Z" fill="#5f3dc4"/><ellipse cx="50" cy="39" rx="34" ry="6" fill="#4527a0"/><path d="M50 14 l2 5 5 .5 -4 3.5 1.2 5 -4.2 -2.7 -4.2 2.7 1.2 -5 -4 -3.5 5 -.5 Z" fill="#ffe066"/>`;
    case 6: return `<path d="M18 56 Q16 10 50 10 Q84 10 82 56" fill="none" stroke="#343a40" stroke-width="6"/><rect x="11" y="46" width="13" height="22" rx="6" fill="#e03131"/><rect x="76" y="46" width="13" height="22" rx="6" fill="#e03131"/>`;
    case 7: return `<g fill="${hc}" stroke="${INK}" stroke-width="1"><path d="M22 40 L24 12 L42 26 Z"/><path d="M78 40 L76 12 L58 26 Z"/></g><g fill="#f783ac"><path d="M26 34 L27 19 L37 27 Z"/><path d="M74 34 L73 19 L63 27 Z"/></g>`;
    case 8: return `<g fill="#f06595"><path d="M66 24 L55 15 L55 33 Z"/><path d="M66 24 L77 15 L77 33 Z"/></g><circle cx="66" cy="24" r="4.5" fill="#d6336c"/>`; // bow
    case 9: return [[24, 40], [31, 31], [40, 26], [50, 24], [60, 26], [69, 31], [76, 40]].map(([x, y], i) => `<g><circle cx="${x}" cy="${y}" r="5.5" fill="${['#ff8787', '#ffd43b', '#da77f2', '#74c0fc'][i % 4]}"/><circle cx="${x}" cy="${y}" r="2" fill="#fff3bf"/></g>`).join(''); // flower crown
    case 10: return `<path d="M12 40 Q50 -6 88 40 Q50 30 12 40 Z" fill="#212529"/><circle cx="50" cy="22" r="4.5" fill="#fff"/><path d="M44 30 L56 34 M56 30 L44 34" stroke="#fff" stroke-width="2"/>`; // pirate
    case 11: return `<path d="M30 36 Q30 8 50 13 Q70 8 70 36 Z" fill="#8d5524"/><rect x="30" y="28" width="40" height="5" fill="#5c3a1e"/><ellipse cx="50" cy="37" rx="42" ry="7" fill="#6f4518"/>`; // cowboy
    case 12: return `<rect x="32" y="-2" width="36" height="36" fill="#212529"/><rect x="32" y="26" width="36" height="6" fill="#e03131"/><ellipse cx="50" cy="36" rx="30" ry="5" fill="#212529"/>`; // top hat
    case 13: return `<g stroke="#dee2e6" stroke-width="1.5"><ellipse cx="37" cy="12" rx="8" ry="20" fill="#fff"/><ellipse cx="63" cy="12" rx="8" ry="20" fill="#fff"/></g><g fill="#fcc2d7"><ellipse cx="37" cy="14" rx="4" ry="14"/><ellipse cx="63" cy="14" rx="4" ry="14"/></g>`; // bunny ears
    case 14: return `<ellipse cx="50" cy="11" rx="22" ry="6" fill="none" stroke="#fcc419" stroke-width="4"/>`; // halo
    case 15: return `<circle cx="50" cy="55" r="41" fill="#a5d8ff" fill-opacity=".25" stroke="#e9ecef" stroke-width="5"/><path d="M27 38 Q33 25 46 21" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`; // space helmet
    case 16: return `<g fill="#fff" stroke="#dee2e6" stroke-width="1.5"><circle cx="35" cy="20" r="12"/><circle cx="50" cy="13" r="14"/><circle cx="65" cy="20" r="12"/><rect x="28" y="22" width="44" height="17" rx="3"/></g>`; // chef
    case 17: return `<g fill="#e03131"><path d="M28 34 Q19 20 25 8 Q29 24 39 28 Z"/><path d="M72 34 Q81 20 75 8 Q71 24 61 28 Z"/></g>`; // little horns
    case 18: return `<path d="M44 30 L50 -2 L56 30 Z" fill="#ffd43b" stroke="#f59f00" stroke-width="1.5" stroke-linejoin="round"/><path d="M45.5 24 L54 21 M47 16 L53 13.5 M48.3 8 L51.6 7" stroke="#f59f00" stroke-width="1.5"/>`; // unicorn horn
    case 19: return `<g fill="#ff8787">${[[0, -5], [5, -1.5], [3, 4.5], [-3, 4.5], [-5, -1.5]].map(([dx, dy]) => `<circle cx="${75 + dx}" cy="${40 + dy}" r="4"/>`).join('')}</g><circle cx="75" cy="40" r="3" fill="#ffd43b"/>`; // flower
    case 20: return `<path d="M21 42 Q50 20 79 42" fill="none" stroke="#e03131" stroke-width="7" stroke-linecap="round"/>`; // headband
    case 21: return `<g fill="#f8f9fa" stroke="#ced4da"><path d="M24 36 Q4 30 8 8 Q14 26 28 28 Z"/><path d="M76 36 Q96 30 92 8 Q86 26 72 28 Z"/></g><path d="M20 44 Q20 12 50 12 Q80 12 80 44 Z" fill="#adb5bd"/><rect x="18" y="38" width="64" height="8" rx="3" fill="#868e96"/>`; // viking
    case 22: return `<ellipse cx="46" cy="24" rx="31" ry="11" fill="#c92a2a"/><circle cx="48" cy="13" r="3" fill="#c92a2a"/>`; // beret
    case 23: return `<path d="M30 28 L30 40 Q50 46 70 40 L70 28 Z" fill="#343a40"/><path d="M12 26 L50 13 L88 26 L50 39 Z" fill="#212529"/><path d="M50 26 L78 31 L78 44" fill="none" stroke="#fcc419" stroke-width="2.4"/><circle cx="78" cy="45" r="2.6" fill="#fcc419"/>`; // graduation cap
    default: return '';
  }
}
function clothes(style, c, skin, id) {
  const body = 'M14 104 Q16 80 50 80 Q84 80 86 104 Z';
  const base = `<path d="${body}" fill="${c}"/>`;
  switch (style) {
    case 1: return base + `<path d="M28 86 Q50 70 72 86 L67 92 Q50 82 33 92 Z" fill="rgba(0,0,0,.22)"/><path d="M45 86 L44 99 M55 86 L56 99" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`; // hoodie
    case 2: return base + `<g fill="#fff"><path d="M42 80.5 L50 90 L39 93 Z"/><path d="M58 80.5 L50 90 L61 93 Z"/></g><g fill="rgba(0,0,0,.35)"><circle cx="50" cy="95" r="1.3"/><circle cx="50" cy="101" r="1.3"/></g>`; // collar
    case 3: return base + `<defs><clipPath id="${id}s"><path d="${body}"/></clipPath></defs><g clip-path="url(#${id}s)" fill="#fff" fill-opacity=".55"><rect x="0" y="86" width="100" height="4"/><rect x="0" y="94" width="100" height="4"/><rect x="0" y="102" width="100" height="4"/></g>`; // stripes
    case 4: return base + `<g fill="#1971c2"><rect x="36" y="81" width="6" height="23"/><rect x="58" y="81" width="6" height="23"/><rect x="34" y="92" width="32" height="12" rx="2"/></g><g fill="#ffd43b"><circle cx="39" cy="92" r="1.6"/><circle cx="61" cy="92" r="1.6"/></g>`; // overalls
    case 5: return base + `<circle cx="50" cy="94" r="7.5" fill="#ffd43b"/><path d="M51 88 L46 95 L50 95 L48 100 L54 93 L50 93 Z" fill="#e03131"/>`; // superhero
    case 6: return base + `<path d="M43 80 L50 90 L57 80 Z" fill="${skin}"/><path d="M42 80 L50 91 L58 80" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/>`; // V-neck sweater
    case 7: return base + `<g fill="#e03131"><path d="M50 86 L41 81 L41 91 Z"/><path d="M50 86 L59 81 L59 91 Z"/></g><circle cx="50" cy="86" r="2.6" fill="#a61e1e"/>`; // bow tie
    case 8: return base + `<path d="M38 81 Q50 93 62 81" fill="none" stroke="#fcc419" stroke-width="3" stroke-dasharray="1 3.2" stroke-linecap="round"/><circle cx="50" cy="88" r="2.6" fill="#4dabf7"/>`; // necklace
    case 9: return base + `<text x="50" y="101" font-size="15" font-weight="900" text-anchor="middle" fill="#fff" stroke="rgba(0,0,0,.25)" stroke-width=".8" font-family="Arial, sans-serif">7</text>`; // jersey
    case 10: return base + `<path d="M33 80 Q50 91 67 80 L67 87 Q50 97 33 87 Z" fill="#f59f00"/><rect x="56" y="88" width="7" height="14" rx="2" fill="#f59f00"/>`; // scarf
    default: return base;                                                                                           // t-shirt
  }
}

export function avatarSVG(raw, { size } = {}) {
  // the clip id only depends on the avatar, so the same avatar always gives the same HTML
  const a = normalize(raw), skin = SKIN[a.skin], hc = HAIR_COLOR[a.hc], id = 'jgav-' + Object.values(a).join('-');
  const browColor = a.hair === 0 || a.hair === 11 ? INK : hc;
  const dim = size ? `width="${size}" height="${size}"` : 'width="100%" height="100%"';
  return `<svg viewBox="0 0 100 100" ${dim} xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:block">
    <defs><clipPath id="${id}"><circle cx="50" cy="50" r="50"/></clipPath></defs>
    <g clip-path="url(#${id})">
      <rect width="100" height="100" fill="${BG[a.bg]}"/>${pattern(a.bgp)}
      ${hairBack(a.hair, hc)}
      ${clothes(a.top, SHIRT[a.shirt], skin, id)}
      <rect x="43" y="74" width="14" height="${a.top === 6 ? 6 : 10}" fill="${skin}"/>
      <circle cx="22" cy="57" r="6" fill="${skin}"/><circle cx="78" cy="57" r="6" fill="${skin}"/>
      <ellipse cx="50" cy="55" rx="28" ry="29" fill="${skin}"/>
      ${hairFront(a.hair, hc)}${UNDER.has(a.extra) ? extra(a.extra, hc) : ''}${brows(a.brow, browColor)}${eyes(a.eyes)}${nose(a.nose)}${mouth(a.mouth)}${UNDER.has(a.extra) ? '' : extra(a.extra, hc)}${hat(a.hat, hc)}
    </g></svg>`;
}

// ---------------------------------------------------------------- who has which avatar
// Avatars of other people are looked up by account id and remembered on this device, so they also
// show offline. Games call wantAvatars(ids) when they see account ids and avatarHTML() when drawing.
const CACHE_KEY = 'jamesGames.avatars';
const cache = new Map();
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'))) cache.set(k, v); } catch { /* */ }
const asked = new Set();
const listeners = new Set();
function saveCache() { try { localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries([...cache].slice(-200)))); } catch { /* */ } }
function changed() { saveCache(); for (const f of listeners) { try { f(); } catch (e) { console.warn(e); } } }
if (account.user?.avatar) cache.set(account.user.id, account.user.avatar);

export function onAvatars(f) { listeners.add(f); }
export function avatarOf(userId) {
  if (!userId) return null;
  if (account.user?.id === userId && account.user.avatar) return account.user.avatar;
  return cache.get(userId) || null;
}
export function rememberAvatar(userId, a) {
  if (!userId) return;
  if (a) cache.set(userId, normalize(a)); else cache.delete(userId);
  changed();
}

let pending = new Set(), batch = 0;
export function wantAvatars(ids) {
  for (const id of ids || []) if (id && /^[0-9a-f-]{36}$/i.test(id) && !asked.has(id)) { asked.add(id); pending.add(id); }
  if (!pending.size || batch || !sb) return;
  batch = setTimeout(async () => {
    const list = [...pending]; pending = new Set(); batch = 0;
    try {
      // jg_people (stats/supabase/friends.sql) gives just these accounts; the table itself only shows your own row
      let { data, error } = await sb.rpc('jg_people', { p_ids: list });
      if (error && /jg_people|schema cache|Could not find the function/i.test(error.message || '')) ({ data, error } = await sb.from('pinochle_players').select('id, avatar').in('id', list));
      if (error) throw error;
      let any = false;
      for (const r of data || []) {
        const now = r.avatar ? normalize(r.avatar) : null, before = cache.get(r.id) || null;
        if (JSON.stringify(now) !== JSON.stringify(before)) { if (now) cache.set(r.id, now); else cache.delete(r.id); any = true; }
      }
      if (any) changed();
    } catch { for (const id of list) asked.delete(id); } // offline, or avatars not set up yet: try again later
  }, 50);
}

// The avatar as HTML for a round spot `size` wide (any CSS length), or `fallback` if they have none.
export function avatarHTML(userId, fallback = '', size = '1.25em') {
  const a = avatarOf(userId);
  if (!a) return fallback;
  return `<span class="jg-av" style="display:inline-block;vertical-align:middle;width:${size};height:${size};border-radius:50%;overflow:hidden;flex:none;line-height:0">${avatarSVG(a)}</span>`;
}

// ---------------------------------------------------------------- the avatar maker
const TABS = [
  { id: 'face',  icon: '🙂', label: 'Face',    parts: [{ part: 'skin', colors: SKIN }, { part: 'nose', label: '👃 Nose' }] },
  { id: 'hair',  icon: '💇', label: 'Hair',    parts: [{ part: 'hair' }, { part: 'hc', colors: HAIR_COLOR, label: '🎨 Hair color' }] },
  { id: 'eyes',  icon: '👀', label: 'Eyes',    parts: [{ part: 'eyes' }, { part: 'brow', label: '🤨 Eyebrows' }] },
  { id: 'mouth', icon: '👄', label: 'Mouth',   parts: [{ part: 'mouth' }] },
  { id: 'hat',   icon: '🎩', label: 'Hat',     parts: [{ part: 'hat' }] },
  { id: 'extra', icon: '✨', label: 'Extra',   parts: [{ part: 'extra' }] },
  { id: 'top',   icon: '👕', label: 'Clothes', parts: [{ part: 'top' }, { part: 'shirt', colors: SHIRT, label: '🎨 Color' }] },
  { id: 'bg',    icon: '🖼️', label: 'Back',    parts: [{ part: 'bg', colors: BG }, { part: 'bgp', label: '✨ Pattern' }] },
];
const CSS = `
.jgam{position:fixed;inset:0;z-index:10000;background:rgba(10,16,32,.72);display:flex;align-items:center;justify-content:center;padding:12px;
  font:18px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#1b2a4a;-webkit-user-select:none;user-select:none}
.jgam .box{background:#fff;border-radius:28px;width:min(760px,100%);max-height:100%;overflow:auto;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.jgam h2{margin:0 0 10px;text-align:center;font-size:28px}
.jgam .top{display:flex;gap:18px;align-items:center;justify-content:center;flex-wrap:wrap}
.jgam .big{width:150px;height:150px;border-radius:50%;box-shadow:0 6px 0 rgba(0,0,0,.15)}
.jgam .tabs{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:14px 0 10px}
.jgam button{font:inherit;cursor:pointer;border:0;border-radius:16px;min-height:56px;background:#eef1f7;color:#1b2a4a;font-weight:800}
.jgam .tab{padding:0 12px;min-width:64px;font-size:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}
.jgam .tab b{font-size:26px}
.jgam .tab.on{background:#1b2a4a;color:#fff}
.jgam .opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:10px}
.jgam .opt{min-height:76px;padding:6px;border:4px solid transparent}
.jgam .opt.on{border-color:#ffb703;background:#fff3bf}
.jgam .sw{min-height:60px;border:4px solid rgba(0,0,0,.08)}
.jgam .sw.on{border-color:#1b2a4a;box-shadow:0 0 0 3px #ffb703}
.jgam .sub{margin:14px 0 6px;font-weight:800;color:#4a5878}
.jgam .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px}
.jgam .act{padding:0 22px;font-size:20px;min-height:64px}
.jgam .go{background:#2bb673;color:#fff}
.jgam .msg{text-align:center;color:#c92a2a;font-weight:700;margin-top:10px}
`;

// Opens the avatar maker for the signed-in player. Resolves with the saved avatar, or null if cancelled.
export function openAvatarBuilder() {
  if (!account.user) return Promise.resolve(null);
  if (!document.getElementById('jgam-css')) {
    const st = document.createElement('style'); st.id = 'jgam-css'; st.textContent = CSS; document.head.append(st);
  }
  let a = normalize(account.user.avatar || randomAvatar()), tab = account.user.avatar ? 'hair' : 'face', msg = '', busy = false;
  const el = document.createElement('div');
  el.className = 'jgam';
  document.body.append(el);
  return new Promise((done) => {
    const close = (v) => { el.remove(); done(v); };
    const draw = () => {
      const t = TABS.find((x) => x.id === tab);
      // A hat can hide the hair and an eye patch or glasses can hide the eyes, so leave those out of the little previews.
      const HIDES = { hair: 'hat', eyes: 'extra', brow: 'extra' };
      const shapes = (part) => Array.from({ length: PARTS[part].n }, (_, i) =>
        `<button class="opt ${a[part] === i ? 'on' : ''}" data-set="${part}" data-v="${i}" aria-label="${part} ${i + 1}">${avatarSVG({ ...a, ...(HIDES[part] ? { [HIDES[part]]: 0 } : {}), [part]: i }, { size: 60 })}</button>`).join('');
      const swatches = (part, colors) => colors.map((c, i) =>
        `<button class="sw ${a[part] === i ? 'on' : ''}" style="background:${c}" data-set="${part}" data-v="${i}" aria-label="${part} color ${i + 1}"></button>`).join('');
      const body = t.parts.map((x, i) => (x.label ? `<div class="sub">${x.label}</div>` : (i ? '<div class="sub"></div>' : ''))
        + `<div class="opts">${x.colors ? swatches(x.part, x.colors) : shapes(x.part)}</div>`).join('');
      el.innerHTML = `<div class="box" role="dialog" aria-label="Make your avatar">
        <h2>🎨 Make your avatar</h2>
        <div class="top"><div class="big">${avatarSVG(a)}</div>
          <button class="act" data-do="random">🎲 Surprise me</button></div>
        <div class="tabs">${TABS.map((x) => `<button class="tab ${x.id === tab ? 'on' : ''}" data-tab="${x.id}"><b>${x.icon}</b>${x.label}</button>`).join('')}</div>
        ${body}
        ${msg ? `<div class="msg">${msg}</div>` : ''}
        <div class="row"><button class="act" data-do="cancel">↩️ Cancel</button><button class="act go" data-do="save" ${busy ? 'disabled' : ''}>${busy ? '⏳ Saving…' : '✅ Save'}</button></div>
      </div>`;
    };
    el.addEventListener('click', async (e) => {
      if (e.target === el) return close(null);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) tab = b.dataset.tab;
      else if (b.dataset.set) a = normalize({ ...a, [b.dataset.set]: Number(b.dataset.v) });
      else if (b.dataset.do === 'random') a = normalize(randomAvatar());
      else if (b.dataset.do === 'cancel') return close(null);
      else if (b.dataset.do === 'save' && !busy) {
        busy = true; msg = ''; draw();
        try {
          await setAvatar(a);
          rememberAvatar(account.user.id, a);
          return close(a);
        } catch (err) { msg = String(err.message || err).replace(/[<>&]/g, ''); busy = false; }
      }
      draw();
    });
    draw();
  });
}
