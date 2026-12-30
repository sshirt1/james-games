// 🪙 Real photos of both sides of the US penny, nickel, dime and quarter, so kids learn each coin by its look: color,
// size, smooth or ridged edge, the face and the picture on the back. side 0 = heads (face up), 1 = tails (face down).
// The photos (coins/<value>-<side>.webp) are United States Mint pictures, public domain as works of the US government,
// found on Wikimedia Commons, cropped round and made small. The credits are in How to play (CREDITS) and the README.
// Coins whose designs belong to someone else (the shield penny from 2010 and the newer nickel face) aren't used.
// Sizes keep the real order (dime, penny, nickel, quarter): SIZE is each coin's width compared with a quarter.
export const SIDE = ['heads', 'tails'];
export const SIZE = { 1: 19.05 / 24.26, 5: 21.21 / 24.26, 10: 17.91 / 24.26, 25: 1 };
const NAMES = { 1: 'penny', 5: 'nickel', 10: 'dime', 25: 'quarter' };
export const coinSrc = (v, side = 0) => `./coins/${v}-${SIDE[side]}.webp`;
export function coinSVG(v, side = 0) { return `<img class="cs v${v}" src="${coinSrc(v, side)}" alt="" draggable="false" decoding="async" style="--k:${SIZE[v].toFixed(3)}">`; }
export const CREDITS = `Coin photos: United States Mint (public domain), from Wikimedia Commons: ${['2005 Penny Obv Unc D', '2005 Penny Rev Unc D', 'Jefferson-Nickel-Unc-Obv', '2006 Nickel Proof Rev', '2005 Dime Obv Unc P', '2005 Dime Rev Unc P', '50 State and Territories quarter obverse (Philadelphia)', '1999 PA Proof'].join(', ')}.`;
export const coinName = (v) => NAMES[v];
