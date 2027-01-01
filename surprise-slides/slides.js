// Surprise Slides: how each kind of slide looks. A slide is plain data from engine.js (makeDeck); this turns it into
// HTML, with its charts drawn here in SVG (no pictures to download). The slide box is 16:9 and its text grows
// with it (CSS container units in index.html), so the same slide fits a phone and a TV.
const THEMES = 8;
// The same deck always gets the same look, on every device.
export function themeOf(title) {
  let h = 0; for (const c of String(title)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return h % THEMES;
}

const BULLETS = ['🔹', '✨', '👉', '⭐', '✅', '💡'];
const pick = (list, seed) => list[Math.abs(seed) % list.length];
const seedOf = (s) => { let h = 0; for (const c of JSON.stringify(s)) h = (h * 33 + c.codePointAt(0)) | 0; return h; };

// How many emojis there are (a family or a flag counts as one).
const pictures = (t) => (window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(t)].length : [...t].length / 1.5);

export function slideHTML(s, { by = '', friend = '', esc }) {
  const seed = seedOf(s);
  switch (s.k) {
    case 'title':
      return `<div class="sl s-title"><div class="deco">${pick(['📽️', '🎤', '🌟', '📊', '🚀', '🎩'], seed)}</div><h1>${esc(s.t)}</h1>${by ? `<p class="by">by ${esc(by)}</p>` : ''}</div>`;
    case 'end':
      return `<div class="sl s-end"><div class="deco">${pick(['🎉', '🙇', '👏', '🌈', '🎤', '🥳'], seed)}</div><h1>${esc(s.t)}</h1></div>`;
    case 'big':
      return `<div class="sl s-big"><h1>${esc(s.t)}</h1>${s.friend ? `<p class="tag">✍️ ${friend ? `${esc(friend)} wrote this` : 'A friend wrote this'}</p>` : ''}</div>`;
    case 'list': {
      const b = pick(BULLETS, seed);
      return `<div class="sl s-list"><h2>${esc(s.h)}</h2><ul>${s.items.map((t) => `<li><span>${b}</span>${esc(t)}</li>`).join('')}</ul></div>`;
    }
    case 'steps':
      if (s.items.length > 3) return `<div class="sl s-list s-num"><h2>${esc(s.h)}</h2><ul>${s.items.map((t, i) => `<li><b>${i + 1}</b>${esc(t)}</li>`).join('')}</ul></div>`;
      return `<div class="sl s-steps"><h2>${esc(s.h)}</h2><ol>${s.items.map((t, i) => `<li><b>${i + 1}</b><span>${esc(t)}</span></li>`).join('<li class="arrow">➜</li>')}</ol></div>`;
    case 'quote':
      return `<div class="sl s-quote"><div class="qm">“</div><blockquote>${esc(s.q)}</blockquote><p class="who">— ${esc(s.who)}</p></div>`;
    case 'pic':
      return `<div class="sl s-pic"><div class="emo${pictures(s.e) > 3 ? ' many' : ''}">${esc(s.e)}</div>${s.c ? `<p class="cap">${esc(s.c)}</p>` : ''}</div>`;
    case 'vs':
      return `<div class="sl s-vs"><h2>${esc(s.h)}</h2><div class="sides"><div><span>${esc(s.a[0])}</span><b>${esc(s.a[1])}</b></div><i>VS</i><div><span>${esc(s.b[0])}</span><b>${esc(s.b[1])}</b></div></div></div>`;
    case 'venn':
      return `<div class="sl s-chart"><h2>${esc(s.h)}</h2>${venn(s, esc)}</div>`;
    case 'bar':
      return `<div class="sl s-chart"><h2>${esc(s.h)}</h2>${bar(s, esc)}</div>`;
    case 'line':
      return `<div class="sl s-chart"><h2>${esc(s.h)}</h2>${line(s, esc)}</div>`;
    case 'pie':
      return `<div class="sl s-chart"><h2>${esc(s.h)}</h2>${pie(s, esc)}</div>`;
    default:
      return `<div class="sl s-big"><h1>${esc(s.t || '…')}</h1></div>`;
  }
}

// A long label gets a smaller font, so it stays under its bar.
const fs = (t, base, width) => Math.max(9, Math.min(base, (width * 1.9) / Math.max(1, String(t).length)));

// A longer label goes on up to 3 lines of about `per` letters.
function wrap(t, per) {
  const out = [''];
  for (const w of String(t).split(' ')) { const l = out[out.length - 1]; if (l && (l + ' ' + w).length > per && out.length < 3) out.push(w); else out[out.length - 1] = l ? l + ' ' + w : w; }
  return out;
}
// SVG text on one or more lines; `up` centers the lines on y instead of starting there.
function label(t, x, y, cls, { per, base, width, up = false, more = '', esc }) {
  const ls = wrap(t, per), size = Math.min(...ls.map((l) => fs(l, base, width))), y0 = up ? y - ((ls.length - 1) * size * 1.1) / 2 : y;
  return `<text class="${cls}" style="font-size:${size}px">${ls.map((l, i) => `<tspan x="${x}" y="${(y0 + i * size * 1.1).toFixed(1)}">${esc(l)}${i === ls.length - 1 ? more : ''}</tspan>`).join('')}</text>`;
}

function bar(s, esc) {
  const W = 480, H = 220, n = s.values.length, max = Math.max(...s.values, 1), gap = 14, bw = (W - 40 - gap * (n - 1)) / n;
  let g = `<line x1="16" y1="${H - 40}" x2="${W - 8}" y2="${H - 40}" class="axis"/>`;
  s.values.forEach((v, i) => {
    const h = ((H - 70) * v) / max, x = 24 + i * (bw + gap), y = H - 40 - h;
    g += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="6" class="c${i % 5}"/>`;
    g += `<text x="${x + bw / 2}" y="${y - 6}" class="val">${v}</text>`;
    g += label(s.labels[i], x + bw / 2, H - 23, 'lab', { per: 12, base: 15, width: bw, esc });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Bar chart">${g}</svg>`;
}
function line(s, esc) {
  const W = 480, H = 220, n = s.values.length, max = Math.max(...s.values, 1), step = (W - 70) / Math.max(1, n - 1);
  const pts = s.values.map((v, i) => [40 + i * step, H - 44 - ((H - 80) * v) / max]);
  let g = `<line x1="24" y1="${H - 40}" x2="${W - 10}" y2="${H - 40}" class="axis"/><line x1="24" y1="16" x2="24" y2="${H - 40}" class="axis"/>`;
  g += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" class="ln"/>`;
  pts.forEach(([x, y], i) => {
    g += `<circle cx="${x}" cy="${y}" r="7" class="c${i === n - 1 ? 1 : 0}"/>`;
    g += label(s.labels[i], x, H - 23, 'lab', { per: 12, base: 15, width: step * 0.9, esc });
  });
  const [lx, ly] = pts[n - 1];
  g += `<text x="${Math.min(lx, W - 30)}" y="${Math.max(18, ly - 14)}" class="val big">${s.values[n - 1] > s.values[0] ? '📈' : '📉'}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Line chart">${g}</svg>`;
}
function pie(s, esc) {
  const W = 480, H = 220, cx = 120, cy = 110, r = 92, total = s.values.reduce((a, b) => a + b, 0) || 1;
  let a = -Math.PI / 2, g = '';
  s.values.forEach((v, i) => {
    const b = a + (2 * Math.PI * v) / total, big = b - a > Math.PI ? 1 : 0;
    const p = (t) => `${cx + r * Math.cos(t)},${cy + r * Math.sin(t)}`;
    g += v >= total ? `<circle cx="${cx}" cy="${cy}" r="${r}" class="c${i % 5}"/>` : `<path d="M${cx},${cy} L${p(a)} A${r},${r} 0 ${big} 1 ${p(b)} Z" class="c${i % 5} slice"/>`;
    const y = 40 + i * 42;
    g += `<rect x="250" y="${y - 16}" width="22" height="22" rx="5" class="c${i % 5}"/>`
      + label(s.labels[i], 282, y, 'leg', { per: 17, base: 19, width: 175, up: true, more: ` <tspan class="pct">${v}%</tspan>`, esc });
    a = b;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Pie chart">${g}</svg>`;
}
function venn(s, esc) {
  const W = 480, H = 220;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Venn diagram">
    <circle cx="180" cy="112" r="96" class="c0 see"/><circle cx="300" cy="112" r="96" class="c2 see"/>
    ${label(s.a, 128, 118, 'leg mid', { per: 11, base: 20, width: 88, up: true, esc })}
    ${label(s.b, 352, 118, 'leg mid', { per: 11, base: 20, width: 88, up: true, esc })}
    ${label(s.mid, 240, 118, 'leg mid strong', { per: 8, base: 18, width: 62, up: true, esc })}</svg>`;
}
