// 🎓 The practice-round coach shared by every game (Pinochle has its own older one in tutorial.js).
// A big tip box that explains what's happening and what to do next, with a pulsing 👆 ring on the thing to tap.
// It's a plain script (no import/export), so it works from both kinds of game page:
//   <script src="../pinochle/js/coach.js"></script>            (plain-script games)
//   import '../pinochle/js/coach.js';                            (module games)
// and then use window.JGCoach.
//
// How a game uses it:
//   const coach = new JGCoach({ name: '🃏 Yaniv', onExit: () => leavePractice() });
//   // every render, in practice mode, work out the tip for the current moment:
//   coach.show({ title: 'Your turn!', body: '<p>Tap a card…</p>', point: '#hand .card.ok', next: false });
//   coach.done({ title: '🎉 You did it!', body: '…', buttons: [['▶️ Play a real game', () => …], ['🔁 Again', () => …]] });
//   coach.close();                                    // when practice ends
// Tip fields:
//   title, body (HTML)  what to say. Keep it short: kids aged 6–10 read this.
//   point               a CSS selector (or element) to ring with a pulsing 👆, or null
//   next                true: show a ▶️ Next button (and the game should wait for it); a function: called on Next
//   back                a function: show a ◀️ Back button
//   step                e.g. '2/5', shown in the badge
//   key                 the same key means "the same tip", so it isn't redrawn or read aloud again
//   where               'top' or 'bottom' to force the box's place
//   avoid               more CSS selectors the box shouldn't cover just now (added to the game's own `avoid`)
// The box goes where it covers the least of the ring's target and the game's `avoid` list (new JGCoach({ avoid:
// '#hand, #bar' })): the bottom or the top, or on a wide screen one of the corners.
// Read aloud: the 🔊 button reads the tip (speechSynthesis), and once turned on, each new tip is read by itself.
(function () {
  'use strict';
  if (window.JGCoach) return;
  const SPEAK_KEY = 'jamesGames.coach.speak';
  const MIN_KEY = 'jamesGames.coach.min';

  const css = `
.jgc{position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:9000;width:min(560px,calc(100vw - 20px));
  background:#fffdf3;color:#2b2140;border-radius:20px;box-shadow:0 10px 30px rgba(0,0,0,.35),0 0 0 4px #ffd43b;
  font:500 18px/1.35 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:12px 14px 12px;transition:top .25s,bottom .25s}
.jgc.top{bottom:auto;top:12px}
.jgc.c{width:min(400px,calc(50vw - 20px));transform:none}
.jgc.c.l{left:10px}.jgc.c.r{left:auto;right:10px}
.jgc .jgc-head{display:flex;align-items:center;gap:8px;margin-bottom:4px}
.jgc .jgc-badge{background:#ffd43b;color:#5c3d00;border-radius:999px;padding:2px 10px;font-weight:800;font-size:14px;white-space:nowrap}
.jgc .jgc-title{font-weight:800;font-size:20px;flex:1;min-width:0}
.jgc .jgc-ic{min-width:44px;min-height:44px;border:0;border-radius:12px;background:#f1ecff;font-size:20px;cursor:pointer;color:#2b2140}
.jgc .jgc-ic.on{background:#b2f2bb}
.jgc .jgc-body p{margin:4px 0}
.jgc .jgc-body b{color:#7048e8}
.jgc .jgc-body ul{margin:4px 0;padding-left:22px}
.jgc .jgc-acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:8px}
.jgc .jgc-btn{min-height:48px;padding:0 18px;border:0;border-radius:14px;font:800 18px system-ui,sans-serif;cursor:pointer;background:#e9e4f5;color:#2b2140}
.jgc .jgc-btn.go{background:#2bb673;color:#fff;box-shadow:0 4px 0 #1b7f4e}
.jgc .jgc-btn.quiet{background:transparent;color:#6b5f80;font-weight:700;font-size:15px;padding:0 8px}
.jgc.min .jgc-body,.jgc.min .jgc-acts{display:none}
.jgc.min{width:auto;max-width:calc(100vw - 20px)}
.jgc.done{top:50%;bottom:auto;transform:translate(-50%,-50%);text-align:center}
.jgc.done .jgc-acts{justify-content:center}
.jgc-ring{position:fixed;z-index:8999;pointer-events:none;border-radius:16px;border:5px solid #ffd43b;
  box-shadow:0 0 0 4px rgba(255,212,59,.35),0 0 24px #ffd43b;animation:jgcPulse 1.1s ease-in-out infinite}
.jgc-hand{position:fixed;z-index:8999;pointer-events:none;font-size:40px;line-height:1;animation:jgcTap 1.1s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
@keyframes jgcPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.06);opacity:.7}}
@keyframes jgcTap{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@media (max-width:600px){.jgc{font-size:16px;padding:10px 12px}.jgc .jgc-title{font-size:18px}.jgc-hand{font-size:32px}}
@media print{.jgc,.jgc-ring,.jgc-hand{display:none!important}}`;

  function addStyle() {
    if (document.getElementById('jgc-style')) return;
    const s = document.createElement('style'); s.id = 'jgc-style'; s.textContent = css;
    document.head.appendChild(s);
  }
  const textOf = (html) => { const d = document.createElement('div'); d.innerHTML = html || ''; return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

  class JGCoach {
    constructor(opts = {}) {
      this.opts = opts;
      this.name = opts.name || '';
      this.tip = null;
      this.key = null;
      this.min = localStorage.getItem(MIN_KEY) === '1';
      this.speakOn = localStorage.getItem(SPEAK_KEY) === '1';
      this.box = null; this.ring = null; this.hand = null; this.timer = 0;
      this._userAt = 0; this._autoAt = 0;
      // the player scrolling by hand: leave them be for a moment
      for (const ev of ['wheel', 'touchmove']) addEventListener(ev, () => { this._userAt = Date.now(); }, { passive: true });
    }
    get active() { return !!this.box; }

    _build() {
      if (this.box) return;
      addStyle();
      this.box = document.createElement('div');
      this.box.className = 'jgc';
      this.box.setAttribute('role', 'dialog');
      this.box.setAttribute('aria-live', 'polite');
      this.box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-jgc]'); if (!b) return;
        e.stopPropagation();
        const a = b.dataset.jgc;
        if (a === 'next') { const f = this.tip?.next; if (typeof f === 'function') f(); else this.opts.onNext?.(); }
        else if (a === 'back') { const f = this.tip?.back; if (typeof f === 'function') f(); }
        else if (a === 'min') { this.min = !this.min; localStorage.setItem(MIN_KEY, this.min ? '1' : '0'); this._draw(); }
        else if (a === 'speak') { this.speakOn = !this.speakOn; localStorage.setItem(SPEAK_KEY, this.speakOn ? '1' : '0'); if (this.speakOn) this.say(); else this.hush(); this._draw(); }
        else if (a === 'exit') this.exit();
        else if (a.startsWith('btn')) { const f = this.tip?.buttons?.[+a.slice(3)]?.[1]; if (f) f(); }
      });
      document.body.appendChild(this.box);
      this.ring = document.createElement('div'); this.ring.className = 'jgc-ring'; this.ring.hidden = true;
      this.hand = document.createElement('div'); this.hand.className = 'jgc-hand'; this.hand.textContent = '👆'; this.hand.hidden = true;
      document.body.append(this.ring, this.hand);
      this.timer = setInterval(() => this._place(), 200);
      addEventListener('resize', this._onResize = () => this._place());
    }

    // Show a tip (only redraws when it changed).
    show(tip) {
      if (!tip) { this.hidePoint(); return; }
      this._build();
      const key = tip.key ?? `${tip.title}|${tip.body}|${tip.next ? 1 : 0}|${tip.point || ''}`;
      this.tip = tip;
      if (key === this.key) { this._place(); return; }
      const fresh = textOf(tip.title + ' ' + tip.body) !== textOf((this._last?.title || '') + ' ' + (this._last?.body || ''));
      this.key = key; this._last = tip;
      this._draw();
      if (fresh && this.speakOn) this.say();
    }
    // The end-of-practice card, in the middle of the screen.
    done(tip) { this.show({ ...tip, done: true, point: null }); }

    _draw() {
      const t = this.tip; if (!t || !this.box) return;
      this.box.className = 'jgc' + (this.min && !t.done ? ' min' : '') + (t.done ? ' done' : '');
      this._at = null;
      const btns = (t.buttons || []).map((b, i) => `<button class="jgc-btn ${i === 0 ? 'go' : ''}" data-jgc="btn${i}">${b[0]}</button>`).join('');
      this.box.innerHTML = `<div class="jgc-head"><span class="jgc-badge">🎓 Practice${t.step ? ` · ${t.step}` : ''}</span>
        <span class="jgc-title">${t.title || ''}</span>
        ${'speechSynthesis' in window ? `<button class="jgc-ic ${this.speakOn ? 'on' : ''}" data-jgc="speak" aria-label="Read the tips out loud" title="Read out loud">${this.speakOn ? '🔊' : '🔈'}</button>` : ''}
        ${t.done ? '' : `<button class="jgc-ic" data-jgc="min" aria-label="${this.min ? 'Show the tip' : 'Hide the tip'}" title="${this.min ? 'Show' : 'Hide'}">${this.min ? '▴' : '▾'}</button>`}</div>
        <div class="jgc-body">${t.body || ''}</div>
        <div class="jgc-acts">${t.done ? btns : `<button class="jgc-btn quiet" data-jgc="exit">✖ Stop practice</button>${t.back ? '<button class="jgc-btn" data-jgc="back">◀️ Back</button>' : ''}${t.next ? '<button class="jgc-btn go" data-jgc="next">Next ▶️</button>' : ''}${btns}`}</div>`;
      this._place();
    }

    hidePoint() { if (this.ring) { this.ring.hidden = true; this.hand.hidden = true; } }

    // Put the ring on the target and move the box out of its way.
    _place() {
      if (!this.box || !this.tip) return;
      let el = null;
      const p = this.tip.point;
      if (p) {
        const list = typeof p === 'string' ? [...document.querySelectorAll(p)] : [p];
        el = list.find((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(x).visibility !== 'hidden'; }) || null;
      }
      if (!el || this.tip.done) this.hidePoint();
      if (el && !this.tip.done) {
        // bring the thing to tap into view: once for each tip, and again if a redraw moved it away
        // (but not while the player is scrolling by hand)
        const r0 = el.getBoundingClientRect(), now = Date.now();
        // hidden: off the screen, or under something else (like a top bar that stays put)
        const hit = r0.width && r0.bottom > 0 && r0.top < innerHeight ? document.elementFromPoint(r0.left + r0.width / 2, Math.min(innerHeight - 2, Math.max(1, r0.top + r0.height / 2))) : null;
        const covered = !!hit && !el.contains(hit) && !hit.contains(el) && !hit.closest('.jgc');
        const away = r0.bottom < 0 || r0.top > innerHeight || covered;
        const again = away && now - this._userAt > 3000 && now - this._autoAt > 1500;
        if (this._scrolled !== this.key || again) {
        this._scrolled = this.key;
        if (r0.top < 0 || r0.bottom > innerHeight || covered) { this._autoAt = now; try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); } }
        }
      }
      if (el && !this.tip.done) {
        const r = el.getBoundingClientRect(), pad = 6;
        Object.assign(this.ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
        this.ring.hidden = false;
        const below = r.bottom + 44 < innerHeight;
        this.hand.style.left = `${r.left + r.width / 2 - 18}px`;
        this.hand.style.top = below ? `${r.bottom - 6}px` : `${r.top - 42}px`;
        this.hand.style.transform = below ? '' : 'scaleY(-1)';
        this.hand.hidden = false;
      }
      if (this.tip.done) return;
      // Where should the box go? Try each place and keep the one that covers least of what matters.
      const keep = [];
      if (el) keep.push(el.getBoundingClientRect());
      const sel = [this.opts.avoid, this.tip.avoid].filter(Boolean).join(',');
      if (sel) for (const x of document.querySelectorAll(sel)) { const r = x.getBoundingClientRect(); if (r.width && r.height) keep.push(r); }
      const places = this.tip.where ? [this.tip.where === 'top' ? 't' : 'b'] : (innerWidth >= 900 ? ['b', 't', 'bl', 'br', 'tl', 'tr'] : ['b', 't']);
      const cls = { b: '', t: 'top', bl: 'c l', br: 'c r', tl: 'top c l', tr: 'top c r' };
      const base = 'jgc' + (this.min ? ' min' : '');
      let best = null;
      for (const at of places) {
        this.box.className = `${base} ${cls[at]}`;
        const b = this.box.getBoundingClientRect();
        let cover = 0;
        keep.forEach((r, i) => {
          const w = Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)), h = Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top));
          cover += w * h * (i === 0 && el ? 1000 : 1);   // covering the thing to tap is worst
        });
        if (at === this._at) cover -= 1;   // ties: stay put, so the box doesn't jump around
        if (!best || cover < best.cover) best = { at, cover };
      }
      this._at = best.at;
      this.box.className = `${base} ${cls[best.at]}`;
      // Still covering the thing to tap (a small screen)? Scroll it out from under the box, once per tip.
      if (el && this._unhid !== this.key) {
        const b = this.box.getBoundingClientRect(), r = el.getBoundingClientRect();
        if (r.bottom > b.top && r.top < b.bottom && r.right > b.left && r.left < b.right) {
          this._unhid = this.key;
          const dy = b.top > innerHeight / 3 ? r.bottom - b.top + 12 : r.top - b.bottom - 12;
          let sc = el.parentElement;
          while (sc && sc !== document.body) { const st = getComputedStyle(sc); if (/(auto|scroll)/.test(st.overflowY) && sc.scrollHeight > sc.clientHeight) break; sc = sc.parentElement; }
          (sc && sc !== document.body ? sc : window).scrollBy({ top: dy, behavior: 'smooth' });
        }
      }
    }

    say() {
      if (!('speechSynthesis' in window) || !this.tip) return;
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(textOf(`${this.tip.title}. ${this.tip.body}`).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ''));
        u.rate = 0.95;
        speechSynthesis.speak(u);
      } catch (e) { /* no voice */ }
    }
    hush() { try { speechSynthesis.cancel(); } catch (e) { /* */ } }

    // ✖ Stop practice: ask first (the game's onExit leaves the practice round).
    exit() {
      if (this._asking) return;
      this._asking = true;
      const keep = this.tip;
      this.tip = { title: 'Stop practicing?', body: '<p>You can start the practice again any time from the start screen.</p>', done: true,
        buttons: [['▶️ Keep practicing', () => { this._asking = false; this.key = null; this.show(keep); }], ['🚪 Stop', () => { this._asking = false; this.close(); this.opts.onExit?.(); }]] };
      this.key = 'exit'; this._draw();
    }

    close() {
      this.hush();
      clearInterval(this.timer);
      removeEventListener('resize', this._onResize);
      this.box?.remove(); this.ring?.remove(); this.hand?.remove();
      this.box = this.ring = this.hand = null; this.tip = null; this.key = null; this._last = null; this._asking = false;
    }
  }
  window.JGCoach = JGCoach;
})();
