// 🧁 One level at the bakery, as plain state with no page code, so the page and the tests (test/bake.test.mjs) play the same
// game. The page calls tick(seconds) every frame and the actions on taps, then draws what it sees and plays the events.
import { BASES, DRINKS, isDrink, same, pay, stars } from './bake.js';
const BAKE = Object.fromEntries(BASES.map((x) => [x[0], x[3]])), POUR = Object.fromEntries(DRINKS.map((x) => [x[0], x[3]]));
export class Shift {
  constructor(plan, k) {
    this.p = plan; this.k = k; this.t = 0; this.coins = 0; this.next = 0; this.done = false; this.happy = 0; this.lost = 0; this.ev = [];
    this.ovens = Array.from({ length: k.ovens }, () => null);       // { b, t: seconds left, of: seconds in all } (t <= 0: ready, waiting for a plate)
    this.machines = Array.from({ length: k.drinks }, () => null);
    this.plates = Array.from({ length: k.plates }, () => null);      // { b, t: [toppings] }
    this.seats = Array.from({ length: plan.seats }, () => null);     // { face, order, got: [true…], wait, left: seconds }
  }
  emit(e) { this.ev.push(e); }
  tick(dt) {
    if (this.done) return; this.t += dt;
    for (const list of [this.ovens, this.machines]) list.forEach((o, i) => { if (!o) return; const from = (list === this.ovens ? 'o' : 'm') + i; if (o.t > 0 && (o.t -= dt) <= 0) this.emit({ k: 'ready', b: o.b, from }); if (o.t <= 0) { const f = this.plates.indexOf(null); if (f >= 0) { this.plates[f] = { b: o.b, t: [] }; list[i] = null; this.emit({ k: 'plate', i: f, b: o.b, from }); } } });
    this.seats.forEach((s, i) => { if (s && (s.left -= dt) <= 0) { this.seats[i] = null; this.lost++; this.emit({ k: 'leave', i, face: s.face }); } });
    while (this.next < this.p.people.length && this.p.people[this.next].at <= this.t) { const f = this.seats.indexOf(null); if (f < 0) break; const c = this.p.people[this.next++]; this.seats[f] = { face: c.face, order: c.order, got: c.order.map(() => false), wait: c.wait * this.k.wait, left: c.wait * this.k.wait }; this.emit({ k: 'arrive', i: f }); }
    // nobody waiting to sit: let the next customer come in now rather than wait for their time
    if (this.next < this.p.people.length && this.seats.every((s) => !s)) this.p.people[this.next].at = Math.min(this.p.people[this.next].at, this.t);
    if (this.next >= this.p.people.length && this.seats.every((s) => !s)) { this.done = true; this.emit({ k: 'end', stars: stars(this.p, this.coins) }); }
  }
  // gives back where it went ('o0' = the first oven, 'm0' = the first drink machine), or false
  bake(b) { const list = isDrink(b) ? this.machines : this.ovens, f = list.indexOf(null); if (f < 0) return false; const of = (isDrink(b) ? POUR[b] * this.k.pour : BAKE[b] * this.k.bake); list[f] = { b, t: of, of }; return (isDrink(b) ? 'm' : 'o') + f; }
  top(i, x) { const p = this.plates[i]; if (!p || isDrink(p.b) || p.t.includes(x) || p.t.length >= 3) return false; p.t.push(x); return true; }
  toss(i) { if (!this.plates[i]) return false; this.plates[i] = null; return true; }
  // which order item of seat s this plate would fill, or -1
  fits(s, i) { const c = this.seats[s], p = this.plates[i]; return !c || !p ? -1 : c.order.findIndex((it, j) => !c.got[j] && same(it, p)); }
  serve(s, i) {
    const j = this.fits(s, i); if (j < 0) return false; const c = this.seats[s]; c.got[j] = true; this.plates[i] = null;
    if (c.got.every(Boolean)) { const m = pay(c.order, c.left / c.wait, this.k); this.coins += m; this.happy++; this.seats[s] = null; this.emit({ k: 'paid', i: s, m, face: c.face }); } else this.emit({ k: 'got', i: s });
    return true;
  }
}
