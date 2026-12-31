// 🤖 Computers in empty online seats, for the card games whose online rooms used to need all people
// (Yaniv, Casino, Chinese Patience). People play people unless the host adds a computer in the waiting room.
// A person who joins a full room takes a computer's seat. Spades and Hearts always fill every seat (tricks/).
//
//   const bots = new BotSeats({ max: 4, names: ['Bolt', 'Pixel', 'Gizmo'], avs: ['🤖', '👾', '🦊'] });
//   bots.list                         // the computers' levels, in seat order after the people: ['medium', 'hard']
//   bots.html({ host, people })       // the waiting room's 🤖 rows (host: add, change level, take out)
//   bots.act(v, people)               // a tap on [data-a="botSeat"] with its data-v; true when something changed
//   bots.joined(people)               // a person just took a seat: drops the last computer if the table is now too full
//   bots.set(list)                    // the list from the host's lobby message, or kept for a 🔁 rematch
//   bots.cfg()                        // [{ name, av, level }] for starting the game
// The game sends bots.list with its lobby message and passes it on in takeOver, and backToLobby() puts the
// computers that were playing back in the list.
import { tip } from './lobbyhelp.js';

const LEVELS = ['easy', 'medium', 'hard'];
const LEVEL_TXT = { easy: '🟢 Easy', medium: '🔵 Medium', hard: '🔴 Hard' };
const HELP = 'The host can add computer players to fill empty seats. People play people unless the host adds one. If someone joins when the table is full, they take a computer’s seat.';

const CSS = `.bs-box{margin:10px 0}
.bs-row{display:flex;align-items:center;gap:8px;justify-content:center;margin:6px 0}
.bs-av{font-size:26px;width:36px;text-align:center;flex:none}
.bs-nm{font-weight:800;min-width:0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bs-b{font:inherit;font-weight:800;font-size:16px;color:#fff;border:0;border-radius:14px;min-height:44px;padding:0 14px;cursor:pointer;background:rgba(255,255,255,.16)}
.bs-b.lv{min-width:104px;flex:none;padding:0 10px}
.bs-b.easy{background:#2f9e44}.bs-b.medium{background:#1c7ed6}.bs-b.hard{background:#e03131}
.bs-b.add{background:#5f3dc4;min-height:52px;padding:0 18px}
.bs-b.x{min-width:44px;padding:0;flex:none}
.bs-lv{font-size:14px;opacity:.85}`;
function addCSS() {
  if (typeof document === 'undefined' || document.getElementById('bs-css')) return;
  const s = document.createElement('style'); s.id = 'bs-css'; s.textContent = CSS; document.head.appendChild(s);
}

export class BotSeats {
  constructor({ max = 4, names, avs }) {
    this.max = max; this.names = names; this.avs = avs || names.map(() => '🤖');
    this.list = [];
  }
  room(people) { return Math.max(0, this.max - people - this.list.length); }
  set(list) { this.list = (Array.isArray(list) ? list : []).filter((l) => LEVELS.includes(l)).slice(0, this.max - 1); }
  joined(people) { while (this.list.length && people + this.list.length > this.max) this.list.pop(); }
  cfg() { return this.list.map((level, i) => ({ name: this.names[i], av: this.avs[i], level })); }
  act(v, people) {
    const [what, n] = String(v).split(':'), i = +n;
    if (what === 'add') { if (this.room(people) < 1) return false; this.list.push(this.list[this.list.length - 1] || 'medium'); return true; }
    if (!(i >= 0 && i < this.list.length)) return false;
    if (what === 'lvl') { this.list[i] = LEVELS[(LEVELS.indexOf(this.list[i]) + 1) % 3]; return true; }
    if (what === 'drop') { this.list.splice(i, 1); return true; }
    return false;
  }
  // The rows under the people in the waiting room. Nothing for players when there are no computers.
  html({ host, people }) {
    addCSS();
    if (!host && !this.list.length) return '';
    const rows = this.list.map((lv, i) => `<div class="bs-row"><span class="bs-av">${this.avs[i]}</span><span class="bs-nm">${this.names[i]}</span>
      ${host ? `<button class="bs-b lv ${lv}" data-a="botSeat" data-v="lvl:${i}" aria-label="${this.names[i]}: ${LEVEL_TXT[lv].split(' ')[1]}. Tap to change.">${LEVEL_TXT[lv]}</button>
        <button class="bs-b x" data-a="botSeat" data-v="drop:${i}" aria-label="Take out ${this.names[i]}">✖</button>` : `<span class="bs-lv">${LEVEL_TXT[lv]}</span>`}</div>`).join('');
    const add = host && this.room(people) > 0 ? `<div class="bs-row"><button class="bs-b add" data-a="botSeat" data-v="add">➕ 🤖 Add a computer</button></div>` : '';
    return `<div class="bs-box">${host ? `<div class="bs-row">${tip('🤖 Computer players', HELP)}</div>` : ''}${rows}${add}</div>`;
  }
}
