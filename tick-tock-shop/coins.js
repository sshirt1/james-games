// 🪙 Our own drawings of the real US coins, so kids learn each one by its look: color, size, smooth or ridged edge, the
// face and the picture on the back, with the real lettering (LIBERTY, IN GOD WE TRUST, the year, UNITED STATES OF AMERICA,
// E PLURIBUS UNUM). The words that say what a coin is worth (ONE CENT, FIVE CENTS, ONE DIME, QUARTER DOLLAR) are left
// off on purpose, so the games can't be solved by reading them. side 0 = heads (face up), 1 = tails (face down).
// US coin designs are public domain; these are simplified drawings of them, raised like a coin (a dark copy below and
// a light copy above each shape). Sizes in style.css keep their real order: dime, penny, nickel, quarter.
export const SIDE = ['heads', 'tails'];
const METAL = { 1: ['#f7c08e', '#c97a43', '#7c3d17'], 5: ['#f6f7f8', '#b9c0c7', '#5f6a74'], 10: ['#f7f8fa', '#c4cad0', '#68737d'], 25: ['#f6f7f8', '#b8bfc6', '#5c6670'] };
const RIDGED = { 10: 1, 25: 1 }, YEAR = String(new Date().getFullYear());
const pt = (r, a) => { a = a * Math.PI / 180; return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`; };
// lettering on an arc: clockwise (tops of the letters outward) or, on the bottom, counterclockwise (tops inward)
let n = 0;
const arc = (r, a0, a1, t, size, cw = true) => { const id = `ca${n++}`, big = Math.abs(a1 - a0) > 180 ? 1 : 0; return `<path id="${id}" d="M${pt(r, a0)}A${r} ${r} 0 ${big} ${cw ? 1 : 0} ${pt(r, a1)}" fill="none"/><text font-size="${size}" letter-spacing="${size * .12}" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${t}</textPath></text>`; };
const line = (x, y, t, size, rot = 0) => `<text x="${x}" y="${y}" font-size="${size}" letter-spacing="${size * .1}" text-anchor="middle"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${t}</text>`;

// ── the faces (drawn facing left; Lincoln is turned to face right) ──
const FACE = 'M60 84C62 77 64 72 66 68C72 62 75 52 73 42C71 30 62 22 50 21C41 21 35 25 33 31C32 34 32 37 33 39C31 41 30 43 29 45L25.5 51C26 52.5 28 53 30 52.8C30 54 29.5 55 28.8 56C29.5 57 30 57.5 29.5 58.5C29 60 29.5 62 31 63.5C34 66 39 66.5 42 66C43 69 43 72 41 75C36 78 33 80 31 84Z';
const FEATURES = 'M33.2 38.4Q37 36.6 41 38.6M33.8 41.9Q36.6 40.2 39.6 42.2M34.2 42.4Q36.6 43.6 39 42.4M35.5 41.6v1.2M30 56.4L33.2 56.8M32.5 47Q34 50.5 31.4 52.4M33 63Q36 64 38 62.5';
const EAR = 'M56 43C60 42 62 46 61 50C60 54 57 55 55.5 53';
const PEOPLE = {
  // Washington: hair rolled at the side and tied back with a bow
  25: [{ s: FACE, l: FEATURES }, { h: 1, s: 'M33.5 31C35 26 38 24 41 23C44 20 49 20 52 20C56 19 61 21 64 23C69 25 72 29 73 33C75 37 75 42 74 46C74 51 72 55 70 58C69 60 67 61 66 61C65 57 63 52 61 48C59 43 55 39 50 36.5C47 35 44 34 41 34C38 33 35.5 33 33.5 33.5Z', l: 'M36 30C40 26 44 27 47 24C51 22 55 24 58 23M38 33C43 30 47 31 51 28C55 26 60 28 63 27C66 27 68 29 70 31M44 34.5C49 32 54 33 58 31C62 31 66 33 69 36M51 37C55 36 60 37 64 39C67 41 70 43 72 46M57 41C61 42 64 45 66 49C68 51 70 53 71 55M61 46C63 50 65 53 67 58' },
    { h: 1, s: 'M53 47C53 42.5 57 40.5 60.5 41.5C64 42.5 65 46.5 63 49.5C61 52.5 56 52.5 54 50.5Z M54 53C54 50 57 49 60 50C63 51 63 55 60 57C57 58 54 56 54 53Z', l: 'M55 47C56 44.5 59 43.5 61 45C62 46.5 61 48 59.5 48M56 53C57 51.5 59 51.5 60.5 53' }, { s: 'M66 58C70 55 74 56 74 59C73 61 70 61 68 60C70 63 70 66 67 66C65 64 65 61 66 58ZM68 61C70 66 72 71 71 77', l: 'M68 60L70 74' },
    { s: 'M38 77C46 73 56 73 63 76L66 84H33Z', l: 'M42 78C48 76 54 76 60 78' }],
  // Jefferson: wavy hair tied back in a ribbon, a high coat collar
  5: [{ s: FACE, l: FEATURES }, { h: 1, s: 'M33.5 30C35 26 37 24 40 22.5C43 20 48 19.5 52 19.5C57 19 62 21 66 23.5C71 27 74 32 75 38C76 43 75 49 73 53C71 57 69 59 66 60C64 54 61 49 58 45C55 40 50 37 44 35C40 34 36 33.5 33.5 33Z', l: 'M37 28C42 25 47 26 51 24C55 22 59 25 64 25M40 31C45 29 50 31 55 28C60 27 64 30 68 31M47 34C52 33 57 36 62 34C66 34 69 38 71 41M55 39C59 40 63 43 66 44M60 45C63 48 66 50 69 51' },
    { s: EAR }, { s: 'M65 59C68 57 71 58 71 61C71 63 68 63 67 62C68 65 67 67 65 67ZM67 62C69 67 70 72 69 78' },
    { s: 'M36 75C42 70 50 70 58 71C63 72 67 75 69 80L70 84H31Z', l: 'M40 77C46 74 54 74 62 77M52 72L56 84' }],
  // Roosevelt: short hair at the back and sides, a jacket collar
  10: [{ s: FACE, l: FEATURES + 'M30.5 60.5Q33 62 36 61' }, { h: 1, s: 'M46 23C51 21 56 21 61 22.5C66 24 70 28 72 33C74 38 74.5 44 73.5 49C72.5 53 70.5 56 68 58C67 53 65 49 62 46C60 40 57 35 52 31C50 29 48 27 46 26Z', l: 'M52 24C60 25 67 30 70 38M55 29C62 31 67 37 69 45M58 35C63 38 66 43 67 50' },
    { s: EAR }, { s: 'M37 76C44 72 54 72 62 74C65 76 67 79 68 84H32Z', l: 'M42 77C48 75 55 75 61 77M47 73L51 84' }],
  // Lincoln: bushy hair, a beard along the jaw and no mustache, a bow tie
  1: [{ s: FACE, l: FEATURES }, { h: 1, s: 'M33 33C33 29 35 26 38 24C41 21 46 19.5 50 19.5C54 18.5 59 19.5 63 21.5C68 24 72 28 73.5 33C75.5 38 75.5 44 74.5 48C73.5 53 71 56.5 67.5 58.5C65.5 52 62.5 47 58.5 44C52 39.5 43 36 33 35Z', l: 'M37 30C44 24 54 23 62 26M40 33C48 29 58 30 66 35M49 36C57 36 64 41 69 48M56 41C62 44 66 49 68 54' },
    { s: EAR }, { h: 1, s: 'M58 50C58 58 54 65 46 68.5C39 70.5 32.5 68 29.5 63C31 61.5 33 61 35 62C38 63 42 62.5 45.5 60.5C50 58 53.5 54 55.5 49.5Z', l: 'M33 65C37 67 42 67 47 65M38 64.5C43 64 48 61 51 57M45 66.5C50 64 54 60 56 55' },
    { s: 'M38 76C46 72 56 72 64 76L67 84H33Z', l: 'M44 73L47 77L50 73Z' }],
};
const HEADTEXT = {
  1: () => arc(37.5, -75, 75, 'IN GOD WE TRUST', 6) + line(20, 62, 'LIBERTY', 5, -90) + line(77, 72, YEAR, 5.5),
  5: () => arc(37.5, 195, 340, 'IN GOD WE TRUST', 5.6) + arc(37.5, 15, 85, 'LIBERTY', 5.6) + line(78, 70, YEAR, 5.5),
  10: () => arc(37.5, 205, 330, 'LIBERTY', 7) + line(30, 75, 'IN GOD', 4.2) + line(30, 80, 'WE TRUST', 4.2) + line(74, 76, YEAR, 5.5),
  25: () => arc(37.5, -60, 60, 'LIBERTY', 7.5) + line(26, 74, 'IN GOD WE', 3.8) + line(27, 78.5, 'TRUST', 3.8) + arc(41.5, 220, 140, YEAR, 6, false),
};
// ── the backs ──
const BACKS = {
  // the union shield, with a scroll across it
  1: () => [{ s: 'M30 29H70V51C70 64.5 61 73 50 79.5C39 73 30 64.5 30 51Z', l: [32.5, 35.5, 38.5, 41.5, 44.5, 47.5, 50.5, 53.5, 56.5, 59.5, 62.5, 65.5, 67.5].map((x) => `M${x} 40V${51 + 18 * Math.sin(Math.acos((x - 50) / 20)) * .9}`).join('') + 'M30 39.5H70', t: line(50, 36.6, 'E PLURIBUS UNUM', 3.6) },
    { s: 'M20 49C32 46 68 46 80 49L78.5 57C66 54.5 34 54.5 21.5 57ZM20 49L15 53L21.5 57M80 49L85 53L78.5 57', l: 'M22 53C34 50.5 66 50.5 78 53' }],
  // Monticello: a house with columns, a front roof and a dome
  5: () => [{ s: 'M42 38A8 8 0 0 1 58 38Z M49.2 30V28H50.8V30Z' }, { s: 'M33 46L50 37.5L67 46Z' }, { s: 'M21 47H79V64H21Z', l: [38, 42, 46, 50, 54, 58, 62].map((x) => `M${x} 47.5V63.5`).join('') + 'M24 51H31V60H24ZM69 51H76V60H69Z' },
    { s: 'M17 64H83V67H17ZM15 67H85V70H15Z' }, { t: line(50, 76.5, 'MONTICELLO', 4.4) }],
  // a torch between an olive branch and an oak branch
  10: () => [{ s: 'M47 41H53L51.5 80H48.5Z', l: 'M47 45H53M47.3 49H52.7M48 66H52M48.2 70H51.8' }, { s: 'M50 40C43 36 43 29 47 22C47.5 27 50 28 50.5 23C54 27 57 34 50 40Z', l: 'M50 38C48 34 48 30 49 27M51 37C52 34 53 31 52 29' },
    { s: [[33, 47, -40], [31, 55, -20], [33, 63, -5], [36, 70, 10], [28, 49, -70], [27, 58, -50], [29, 66, -35]].map(([x, y, r]) => { const a = r * Math.PI / 180, dx = Math.cos(a) * 5.5, dy = Math.sin(a) * 5.5; return `M${(x - dx).toFixed(1)} ${(y - dy).toFixed(1)}Q${(x - dy * .5).toFixed(1)} ${(y + dx * .5).toFixed(1)} ${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}Q${(x + dy * .5).toFixed(1)} ${(y - dx * .5).toFixed(1)} ${(x - dx).toFixed(1)} ${(y - dy).toFixed(1)}Z`; }).join(''), l: 'M45 78C36 72 30 62 30 46' },
    { s: [[67, 47], [69, 55], [67, 63], [64, 70], [73, 50], [74, 59]].map(([x, y]) => `M${x} ${y - 4}c2.5 0 3 1.5 2 3c2 0 2.5 2 .5 3c1 1.5 0 3 -2.5 3c-2.5 0 -3.5 -1.5 -2.5 -3c-2 -1 -1.5 -3 .5 -3c-1 -1.5 -.5 -3 2 -3z`).join('') + 'M60 73a2 2.4 0 1 0 .1 0z', l: 'M55 78C64 72 70 62 70 46' },
    { t: line(31.5, 82, 'E PLURI', 4) + line(68.5, 82, 'BUS UNUM', 4) }],
  // an eagle with open wings, standing on arrows, above two olive branches
  25: () => [{ h: 1, s: 'M47 50C42 40 33 35 18 34C21 37 24 39 27 40C23 40 20 41 18 43C23 44 27 44 30 45C27 46 24 47 22 50C27 50 31 50 35 51C32 53 30 55 29 58C34 57 39 56 43 55Z M53 50C58 40 67 35 82 34C79 37 76 39 73 40C77 40 80 41 82 43C77 44 73 44 70 45C73 46 76 47 78 50C73 50 69 50 65 51C68 53 70 55 71 58C66 57 61 56 57 55Z', l: 'M25 39C32 40 39 43 45 48M23 44C31 45 38 47 44 51M27 50C34 50 40 52 45 54M75 39C68 40 61 43 55 48M77 44C69 45 62 47 56 51M73 50C66 50 60 52 55 54' },
    { h: 1, s: 'M44.5 45C44.5 40.5 47 39 50 39C53 39 55.5 40.5 55.5 45L55 60L50 64L45 60Z', l: 'M46.5 47L50 50L53.5 47M46.5 52L50 55L53.5 52M47 57L50 60L53 57' }, { s: 'M50 31.5A5 5 0 1 1 49.9 31.5ZM45.5 36L41 38L45.5 39Z', l: 'M47 35.2H48.5' },
    { s: 'M38 66L62 66L62 68.5L38 68.5Z M44 64L46 66L48 64L48.5 69H43.5Z M52 64L54 66L56 64L56.5 69H51.5Z', l: 'M38 67.2L62 67.2' },
    { s: [[33, 73, 30], [39, 76, 15], [45, 77.5, 5], [55, 77.5, -5], [61, 76, -15], [67, 73, -30]].map(([x, y, r]) => { const a = r * Math.PI / 180, dx = Math.cos(a) * 3.6, dy = Math.sin(a) * 3.6; return `M${(x - dx).toFixed(1)} ${(y - dy).toFixed(1)}Q${(x - dy * .6).toFixed(1)} ${(y + dx * .6).toFixed(1)} ${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)}Q${(x + dy * .6).toFixed(1)} ${(y - dx * .6).toFixed(1)} ${(x - dx).toFixed(1)} ${(y - dy).toFixed(1)}Z`; }).join(''), l: 'M30 71C40 78 60 78 70 71' },
    { t: arc(30.5, -60, 60, 'E PLURIBUS UNUM', 3.6) }],
};
const BACKTEXT = { 1: () => arc(37.5, -100, 100, 'UNITED STATES OF AMERICA', 5), 5: () => arc(37.5, -75, 75, 'E PLURIBUS UNUM', 5.4) + arc(41.5, 260, 100, 'UNITED STATES OF AMERICA', 4.6, false), 10: () => arc(37.5, -100, 100, 'UNITED STATES OF AMERICA', 5.2), 25: () => arc(37.5, -100, 100, 'UNITED STATES OF AMERICA', 5.4) };

// one raised layer: a dark copy below, a light copy above, the shape, then lines cut into it
function raise(L, [l, m, d], g) {
  const parts = (L.s ? `<path d="${L.s}"/>` : '') + (L.t || ''); if (!parts) return '';
  return `<g fill="${d}" opacity=".75" transform="translate(.7 .9)">${parts}</g><g fill="${l}" transform="translate(-.45 -.55)">${parts}</g><g fill="url(#${L.h ? g + 'h' : g})">${parts}</g>${L.l ? `<path d="${L.l}" fill="none" stroke="${l}" stroke-width=".7" transform="translate(.35 .4)" stroke-linecap="round"/><path d="${L.l}" fill="none" stroke="${d}" stroke-width=".75" stroke-opacity=".8" stroke-linecap="round"/>` : ''}`;
}
const ridges = (d) => Array.from({ length: 100 }, (_, i) => { const a = i * 3.6; return `M${pt(46, a)}L${pt(49, a)}`; }).join('');
const done = {};
export function coinSVG(v, side = 0) {
  const k = v + '-' + side; if (done[k]) return done[k]; const M = METAL[v], [l, m, d] = M, g = `cg${k}`, f = `cf${k}`;
  const layers = side ? BACKS[v]() : PEOPLE[v], text = side ? BACKTEXT[v]() : HEADTEXT[v](), flip = !side && v === 1;
  return (done[k] = `<svg class="cs" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="${f}" cx="38%" cy="32%" r="85%"><stop offset="0" stop-color="${l}"/><stop offset=".6" stop-color="${m}"/><stop offset="1" stop-color="${d}"/></radialGradient><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l}"/><stop offset="1" stop-color="${m}"/></linearGradient><linearGradient id="${g}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m}"/><stop offset="1" stop-color="${d}" stop-opacity=".9"/></linearGradient></defs>
    <circle cx="50" cy="50" r="49.5" fill="${d}"/><circle cx="50" cy="50" r="48.5" fill="url(#${f})"/>${RIDGED[v] ? `<path d="${ridges(d)}" stroke="${d}" stroke-width="1.2" stroke-opacity=".75"/>` : ''}
    <circle cx="50" cy="50" r="44.6" fill="none" stroke="${l}" stroke-width="1.6"/><circle cx="50" cy="50" r="43.5" fill="none" stroke="${d}" stroke-width=".9" stroke-opacity=".7"/>
    <g font-family="Georgia,'Times New Roman',serif" font-weight="700">${raise({ t: text }, M, g)}
    <g${flip ? ' transform="translate(100 0) scale(-1 1)"' : ''}>${layers.map((L) => raise(L, M, g)).join('')}</g></g></svg>`);
}
