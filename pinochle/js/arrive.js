// 🧭 How people arrive, for the owner's 📈 Usage page (stats/supabase/arrivals.sql). usage.js uses it on every page.
// It works out, from the page's address and the address of the page before it, only:
//   source: a short name for the site the visitor came from ('google', 'facebook', 'homescreen', 'direct'…) or, for any
//           other site, its bare domain (like 'example.com'), never the rest of its address;
//   tag:    a ?utm_source= or ?ref= word on the link, when there is one;
//   link:   what kind of James Games link brought them: 'room' (a room code), 'game' (a take-your-time game or challenge),
//           'challenge' (a 🔗 challenge link, which anyone can take, even as a guest),
//           'quiz' (a Brain Wager quiz), 'night', 'group', 'share' (a shared picture, house, show, list or album) or 'none'.
// Nothing about the visitor, and no codes from the link, are kept. Returns null when the visit came from inside the site.

const KNOWN = [   // [short name, domains that count as it]
  ['email', /^(mail\.google\.com|outlook\.(live|office|office365)\.com|mail\.yahoo\.com|mail\.aol\.com|(www\.)?icloud\.com)$/],
  ['google', /(^|\.)google\.[a-z.]+$/],
  ['bing', /(^|\.)bing\.com$/],
  ['duckduckgo', /(^|\.)duckduckgo\.com$/],
  ['yahoo', /(^|\.)(search\.)?yahoo\.[a-z.]+$/],
  ['messenger', /(^|\.)messenger\.com$/],
  ['facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me)$/],
  ['instagram', /(^|\.)instagram\.com$/],
  ['whatsapp', /(^|\.)(whatsapp\.(com|net)|wa\.me)$/],
  ['x', /(^|\.)(t\.co|twitter\.com|x\.com)$/],
  ['reddit', /(^|\.)(reddit\.com|redd\.it)$/],
  ['linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ['youtube', /(^|\.)(youtube\.com|youtu\.be)$/],
  ['pinterest', /(^|\.)(pinterest\.[a-z.]+|pin\.it)$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['discord', /(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/],
  ['slack', /(^|\.)slack\.com$/],
  ['oldlink', /^sshirt1\.github\.io$/],   // the site's old address, which forwards here
];
// Android apps open links with an android-app:// address instead of a website's
const APPS = { 'com.google.android.gm': 'email', 'com.google.android.googlequicksearchbox': 'google', 'com.google.android.apps.messaging': 'messages',
  'com.facebook.katana': 'facebook', 'com.facebook.orca': 'messenger', 'com.instagram.android': 'instagram', 'com.whatsapp': 'whatsapp',
  'com.twitter.android': 'x', 'com.reddit.frontpage': 'reddit', 'com.linkedin.android': 'linkedin', 'com.google.android.youtube': 'youtube',
  'org.telegram.messenger': 'telegram', 'com.discord': 'discord', 'com.Slack': 'slack', 'com.microsoft.office.outlook': 'email' };
const LINKS = [   // [kind, page folder or null for any, address words that make it that kind]; the first that fits wins
  ['challenge', 'challenge', ['c']],   // a 🔗 challenge link (stats/supabase/guests.sql)
  ['quiz', 'brain-wager', ['t']],
  ['night', 'night', ['id']],
  ['group', 'groups', ['id', 'join']],
  ['room', null, ['join', 'watch', 'host', 'resume']],
  ['game', null, ['g']],
  ['share', null, ['shared', 'album', 'pic', 'house', 'visit', 'lists']],
];

// 'www.news.example.co.uk' -> 'example.co.uk'; 'm.facebook.com' -> 'facebook.com'
function bareDomain(h) {
  const p = h.split('.').filter(Boolean);
  if (p.length <= 2) return p.join('.');
  const keep = p[p.length - 1].length === 2 && p[p.length - 2].length <= 3 ? 3 : 2;   // co.uk, com.au…
  return p.slice(-keep).join('.');
}
const clean = (s, max) => { const v = String(s || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, max); return v || null; };

// referrer: document.referrer; href: location.href; site: the site's own address (to tell inside visits from outside ones);
// standalone: opened from the Home Screen.
export function arrival({ referrer, href, site, standalone }) {
  let here, from = null;
  try { here = new URL(href); site = new URL(site); } catch (e) { return null; }
  try { if (referrer) from = new URL(referrer); } catch (e) { from = null; }
  if (from && from.host === here.host) return null;   // a page of this site opened another
  const q = here.searchParams;
  let source;
  if (from && from.protocol === 'android-app:') source = APPS[from.host] || clean(from.host, 60);
  else if (from && /^https?:$/.test(from.protocol)) {
    const h = from.hostname.toLowerCase();
    source = KNOWN.find(([, re]) => re.test(h))?.[0] || clean(bareDomain(h), 60);
  } else if (q.has('fbclid')) source = 'facebook';   // Facebook and Instagram's own browsers hide the site but add this
  else if (q.has('gclid')) source = 'google';
  else source = standalone ? 'homescreen' : 'direct';
  const folder = here.pathname.startsWith(site.pathname) ? here.pathname.slice(site.pathname.length).split('/')[0] : '';
  const link = LINKS.find(([, page, keys]) => (!page || page === folder) && keys.some((k) => q.get(k)))?.[0]
    || (/^#show=/.test(here.hash) ? 'share' : 'none');
  return { source: source || 'direct', tag: clean(q.get('utm_source') || q.get('ref'), 30), link };
}
