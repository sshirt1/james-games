// 🪙 Our own drawings of US coins, with no numbers or words on them, so kids learn each coin by its look: color, size,
// smooth or ridged edge, and the picture on each side. side 0 = heads (face up), 1 = tails (face down).
// Pennies are copper with a smooth edge; nickels are big and silver with a smooth edge; dimes are the smallest, with a
// ridged edge; quarters are the biggest, with a ridged edge. The sizes in style.css keep their real order.
export const SIDE = ['heads', 'tails'];
const METAL = { 1: ['#f6b27a', '#c8733d', '#7a3f1c'], 5: ['#f3f5f7', '#bcc3ca', '#69737c'], 10: ['#f5f7f9', '#c6ccd2', '#6f7a84'], 25: ['#f3f5f7', '#bac1c8', '#66707a'] };
const RIDGED = { 10: 1, 25: 1 };

// a head facing left (Roosevelt, Washington); flipped for Lincoln, who faces right
const HEAD = 'M64 84C64 76 65 71 69 65C75 56 75 37 63 28C53 21 38 23 33 32C31 36 31 40 30 43L26 50L30 52C30 54 28 56 30 58C29 60 30 62 33 64C36 66 40 66 42 68L43 76C36 78 30 81 27 86L73 86C71 84 67 84 64 84Z';
const face = (d, l, extra = '') => `<path d="${HEAD}" fill="${d}" fill-opacity=".5" stroke="${d}" stroke-width="1.6" stroke-linejoin="round"/>
  <path d="M33 32C31 36 31 40 30 43L26 50L30 52C30 54 28 56 30 58C29 60 30 62 33 64" fill="none" stroke="${l}" stroke-width="1.3" stroke-linecap="round"/>
  <ellipse cx="58" cy="47" rx="3.4" ry="5" fill="${l}" fill-opacity=".35" stroke="${d}" stroke-width="1.3"/><path d="M34 41l5 -1" stroke="${d}" stroke-width="1.4" stroke-linecap="round"/>${extra}`;
const HEADS = {
  1: (d, l) => `<g transform="translate(100 0) scale(-1 1)">${face(d, l, `<path d="M57 54C56 62 50 68 40 67C36 66 33 65 32 62C36 62 38 60 40 59M57 54C59 58 60 62 58 66" fill="${d}" fill-opacity=".45" stroke="${d}" stroke-width="1.3"/><path d="M36 30C44 24 56 24 64 31M40 27C47 22 58 23 66 30" fill="none" stroke="${d}" stroke-width="1.4" stroke-linecap="round"/>`)}</g>`,
  5: (d, l) => `<path d="M33 86C34 74 40 69 50 68C60 69 66 74 67 86Z" fill="${d}" fill-opacity=".38" stroke="${d}" stroke-width="1.6"/><path d="M44 68L50 78L56 68" fill="none" stroke="${d}" stroke-width="1.4"/>
    <path d="M37 44C35 30 42 22 50 22C59 22 65 30 63 44C66 46 66 52 63 55C61 64 56 69 50 69C44 69 39 64 37 55C34 52 34 46 37 44Z" fill="${d}" fill-opacity=".3" stroke="${d}" stroke-width="1.6"/>
    <path d="M37 44C38 34 43 30 50 30C57 30 62 34 63 44M34 50C30 44 31 36 36 32M66 50C70 44 69 36 64 32" fill="none" stroke="${d}" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M43 45h5M52 45h5M50 47L48 55H51M45 60C48 62 52 62 55 60" fill="none" stroke="${d}" stroke-width="1.4" stroke-linecap="round"/><path d="M40 40C44 37 47 37 49 39" stroke="${l}" stroke-width="1.2" fill="none"/>`,
  10: (d, l) => face(d, l, `<path d="M35 31C44 23 59 24 67 34" fill="none" stroke="${d}" stroke-width="1.5" stroke-linecap="round"/><path d="M60 72L70 70" stroke="${d}" stroke-width="1.3"/>`),
  25: (d, l) => face(d, l, `<path d="M36 30C46 23 60 25 67 36M64 32C70 38 71 46 66 52M60 30C66 36 67 42 64 46" fill="none" stroke="${d}" stroke-width="1.4" stroke-linecap="round"/><path d="M69 52C74 56 76 62 74 70" fill="none" stroke="${d}" stroke-width="2.4" stroke-linecap="round"/><path d="M70 55l-5 -3l1 6zM70 55l6 -2l-2 6z" fill="${d}"/>`),
};
const TAILS = {
  // a shield with stripes and a ribbon across it
  1: (d, l) => `<path d="M31 27H69V52C69 66 59 74 50 79C41 74 31 66 31 52Z" fill="${d}" fill-opacity=".3" stroke="${d}" stroke-width="1.8"/><path d="M31 37H69" stroke="${d}" stroke-width="1.6"/>
    ${[35, 39, 43, 47, 53, 57, 61, 65].map((x) => `<path d="M${x} 38V${x < 50 ? 60 + (x - 31) * .7 : 60 + (69 - x) * .7}" stroke="${d}" stroke-width="1.5"/>`).join('')}
    <path d="M24 47C34 44 66 44 76 47L74 55C64 52 36 52 26 55Z" fill="${l}" stroke="${d}" stroke-width="1.5"/><path d="M24 47L19 51L26 55M76 47L81 51L74 55" fill="none" stroke="${d}" stroke-width="1.4"/>`,
  // a big house with columns and a round roof
  5: (d, l) => `<path d="M40 40A10 10 0 0 1 60 40Z" fill="${d}" fill-opacity=".35" stroke="${d}" stroke-width="1.5"/><path d="M50 29V26" stroke="${d}" stroke-width="1.5"/>
    <path d="M33 47L50 38L67 47Z" fill="${l}" stroke="${d}" stroke-width="1.5"/><rect x="22" y="49" width="56" height="16" fill="${d}" fill-opacity=".22" stroke="${d}" stroke-width="1.5"/>
    ${[37, 42, 47, 53, 58, 63].map((x) => `<path d="M${x} 48V64" stroke="${d}" stroke-width="2"/>`).join('')}<path d="M25 53h6v8h-6zM69 53h6v8h-6z" fill="none" stroke="${d}" stroke-width="1.2"/>
    <path d="M20 65H80M18 69H82M16 73H84" stroke="${d}" stroke-width="1.6"/>`,
  // a torch between two leafy branches
  10: (d, l) => `<path d="M46 40H54L52 78H48Z" fill="${d}" fill-opacity=".35" stroke="${d}" stroke-width="1.5"/><path d="M46 46H54M47 60H53M47 70H53" stroke="${d}" stroke-width="1.4"/>
    <path d="M50 38C43 34 44 27 48 22C48 27 51 27 51 23C55 27 57 34 50 38Z" fill="${l}" stroke="${d}" stroke-width="1.5"/>
    <path d="M44 76C34 70 28 58 30 44M56 76C66 70 72 58 70 44" fill="none" stroke="${d}" stroke-width="1.6"/>
    ${[[31, 50, -50], [33, 59, -35], [37, 67, -20], [29, 42, -70]].map(([x, y, r]) => `<ellipse cx="${x - 4}" cy="${y}" rx="5" ry="2.3" transform="rotate(${r} ${x - 4} ${y})" fill="${d}" fill-opacity=".45"/>`).join('')}
    ${[[69, 50, 50], [67, 59, 35], [63, 67, 20], [71, 42, 70]].map(([x, y, r]) => `<path d="M${x} ${y}c2 -3 6 -3 7 0c-1 1 0 2 -1 3c-2 2 -5 2 -6 -3z" transform="rotate(${r} ${x} ${y})" fill="${d}" fill-opacity=".45"/>`).join('')}`,
  // an eagle with its wings open, standing on branches
  25: (d, l) => `<path d="M48 50C40 38 28 33 16 36C22 40 26 44 30 47C24 47 20 50 18 54C26 54 32 54 37 56C33 58 30 61 30 64C38 62 44 60 48 58Z" fill="${d}" fill-opacity=".35" stroke="${d}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M52 50C60 38 72 33 84 36C78 40 74 44 70 47C76 47 80 50 82 54C74 54 68 54 63 56C67 58 70 61 70 64C62 62 56 60 52 58Z" fill="${d}" fill-opacity=".35" stroke="${d}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M44 46C44 40 47 38 50 38C53 38 56 40 56 46L56 62L50 66L44 62Z" fill="${d}" fill-opacity=".5" stroke="${d}" stroke-width="1.4"/><path d="M46 48L50 52L54 48M46 54L50 58L54 54" fill="none" stroke="${l}" stroke-width="1.1"/><circle cx="50" cy="35" r="5" fill="${l}" stroke="${d}" stroke-width="1.4"/><path d="M45 35L41 37L45 38" fill="${d}"/>
    <path d="M45 64L42 72H58L55 64Z" fill="${d}" fill-opacity=".4" stroke="${d}" stroke-width="1.2"/><path d="M30 78C40 72 60 72 70 78" fill="none" stroke="${d}" stroke-width="1.6"/>
    ${[34, 41, 59, 66].map((x) => `<ellipse cx="${x}" cy="${x < 50 ? 77 - (x - 30) * .3 : 77 - (70 - x) * .3}" rx="3.6" ry="1.8" fill="${d}" fill-opacity=".5"/>`).join('')}`,
};
const ridges = (d) => Array.from({ length: 90 }, (_, i) => { const a = i * 4 * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); return `M${(50 + s * 45.6).toFixed(1)} ${(50 - c * 45.6).toFixed(1)}L${(50 + s * 48.6).toFixed(1)} ${(50 - c * 48.6).toFixed(1)}`; }).join('');
const done = {};
export function coinSVG(v, side = 0) {
  const k = v + '-' + side; if (done[k]) return done[k]; const [l, m, d] = METAL[v];
  return (done[k] = `<svg class="cs" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="g${k}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${l}"/><stop offset=".55" stop-color="${m}"/><stop offset="1" stop-color="${d}"/></radialGradient></defs>
    <circle cx="50" cy="50" r="49" fill="url(#g${k})"/>${RIDGED[v] ? `<path d="${ridges(d)}" stroke="${d}" stroke-width="1.1" stroke-opacity=".8"/>` : `<circle cx="50" cy="50" r="48.4" fill="none" stroke="${d}" stroke-width="1.2"/>`}
    <circle cx="50" cy="50" r="44" fill="none" stroke="${d}" stroke-width="1.4" stroke-opacity=".6"/><circle cx="50" cy="50" r="42.6" fill="none" stroke="${l}" stroke-width="1" stroke-opacity=".8"/>
    <path d="M${side ? '24 28A34 34 0 0 1 76 28' : '18 60A34 34 0 0 1 32 22'}" fill="none" stroke="${d}" stroke-width="2.2" stroke-dasharray="2.4 1.6" stroke-opacity=".45"/>
    ${(side ? TAILS : HEADS)[v](d, l)}</svg>`);
}
