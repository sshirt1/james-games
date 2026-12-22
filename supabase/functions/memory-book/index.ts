// 📖 Memory book (memories/): everything the page reads or writes goes through here.
// Deploy as "memory-book" with "Verify JWT" OFF: guests have no accounts, so this function does the checking.
// Needs memories/supabase/memory_book.sql.
//
// k      = the book's key (in the QR code): needed for everything
// tokens = secrets kept on the writer's phone: only their hash is stored, and only they can change what they added
// admin  = the owner's key: can change or remove anything, and edit the title, intro, cover and open/closed
//
// POST JSON { action: 'list' | 'save' | 'delete' | 'photo_delete' | 'book' | 'cover_delete', k, tokens, admin, ... }
// POST form  meta = JSON { action: 'photo' | 'cover', k, tokens, admin, entry, id }, file = a JPEG
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BUCKET = 'memory-book';
const MAX = { entries: 1500, perAuthor: 60, photosPerEntry: 6, photos: 1500, perMinute: 60, bytes: 3 * 1024 * 1024 };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
class Stop extends Error { constructor(public code: string, public status = 400) { super(code); } }
const reply = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY = /^[A-Za-z0-9_-]{12,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;
const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const text = (v: unknown, max: number) => {
  const s = (typeof v === 'string' ? v : '').replace(/\u0000/g, '').trim();
  if (s.length > max) throw new Stop('too_long');
  return s;
};
const must = <T>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data; };
const many = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const r = await q; if (r.error) throw r.error; return r.count ?? 0;
};
const url = (path: string) => `${URL_}/storage/v1/object/public/${BUCKET}/${path}`;
const removeFiles = async (paths: string[]) => {
  if (paths.length) must(await db.storage.from(BUCKET).remove(paths));
};
// All rows of a query, past the 1000-row limit of one request
const all = async (page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) => {
  const out: any[] = [];
  for (let at = 0; ; at += 1000) {
    const rows = must(await page(at, at + 999)) || [];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
};

async function handle(req: Request) {
  if (Number(req.headers.get('content-length') || 0) > MAX.bytes + 20000) throw new Stop('photo_too_big');
  let m: any, file: File | null = null;
  try {
    if ((req.headers.get('content-type') || '').startsWith('multipart/form-data')) {
      const f = await req.formData();
      m = JSON.parse(String(f.get('meta')));
      const x = f.get('file');
      if (x instanceof File) file = x;
    } else m = await req.json();
  } catch { throw new Stop('bad_request'); }
  if (!m || typeof m !== 'object' || !KEY.test(m.k || '')) throw new Stop('no_book', 404);

  const book: any = must(await db.from('memory_books').select('*').eq('key', m.k).maybeSingle());
  if (!book) throw new Stop('no_book', 404);
  const admin = typeof m.admin === 'string' && TOKEN.test(m.admin) && (await sha(m.admin)) === book.admin_hash;
  const tokens = (Array.isArray(m.tokens) ? m.tokens : []).filter((t: unknown) => typeof t === 'string' && TOKEN.test(t)).slice(0, 10);
  const mine: string[] = await Promise.all(tokens.map(sha));
  const needAdmin = () => { if (!admin) throw new Stop('not_owner', 403); };
  const needOpen = () => { if (!book.open && !admin) throw new Stop('closed', 403); };
  const entry = async (id: unknown) => {
    if (typeof id !== 'string' || !UUID.test(id)) throw new Stop('bad_request');
    return must(await db.from('memory_entries').select('*').eq('id', id).eq('book_id', book.id).maybeSingle()) as any;
  };
  const myEntry = async (id: unknown) => {
    const e = await entry(id);
    if (!e) throw new Stop('gone', 404);
    if (!admin && !mine.includes(e.author_hash)) throw new Stop('not_yours', 403);
    return e;
  };
  const jpeg = async () => {
    if (!file) throw new Stop('bad_request');
    if (file.size > MAX.bytes) throw new Stop('photo_too_big');
    const b = new Uint8Array(await file.arrayBuffer());
    if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new Stop('not_a_photo');
    return b;
  };
  const store = async (b: Uint8Array) => {
    const path = `${crypto.randomUUID()}.jpg`;
    must(await db.storage.from(BUCKET).upload(path, b, { contentType: 'image/jpeg', cacheControl: '31536000' }));
    return path;
  };

  switch (m.action) {
    case 'list': {
      const rows = await all((a, b) => db.from('memory_entries')
        .select('id, author_hash, name, relation, body, created_at, memory_photos(id, path, created_at)')
        .eq('book_id', book.id).order('created_at', { ascending: false }).order('id').range(a, b));
      return {
        book: { title: book.title, intro: book.intro, open: book.open, cover: book.cover_path && url(book.cover_path) },
        admin,
        entries: rows.map((e) => ({
          id: e.id, name: e.name, relation: e.relation, body: e.body, at: e.created_at, mine: mine.includes(e.author_hash),
          photos: e.memory_photos.sort((a: any, b: any) => a.created_at < b.created_at ? -1 : 1).map((p: any) => ({ id: p.id, url: url(p.path) })),
        })),
      };
    }
    case 'save': {
      needOpen();
      const row = { name: text(m.name, 60), relation: text(m.relation, 80), body: text(m.body, 10000) };
      if (!row.name) throw new Stop('no_name');
      if (await entry(m.id)) {
        await myEntry(m.id);
        must(await db.from('memory_entries').update({ ...row, updated_at: new Date().toISOString() }).eq('id', m.id));
        return { ok: true };
      }
      if (m.isNew !== true) throw new Stop('gone', 404);
      if (!mine.length) throw new Stop('bad_request');
      const base = () => db.from('memory_entries').select('id', { count: 'exact', head: true }).eq('book_id', book.id);
      const [total, author, minute] = await Promise.all([
        many(base()), many(base().eq('author_hash', mine[0])),
        many(base().gte('created_at', new Date(Date.now() - 60000).toISOString())),
      ]);
      if (total >= MAX.entries || author >= MAX.perAuthor) throw new Stop('full');
      if (minute >= MAX.perMinute) throw new Stop('busy', 429);
      must(await db.from('memory_entries').insert({ id: m.id, book_id: book.id, author_hash: mine[0], ...row }));
      return { ok: true };
    }
    case 'delete': {
      needOpen();
      const e = await myEntry(m.id);
      const ph = must(await db.from('memory_photos').select('path').eq('entry_id', e.id)) as any[];
      await removeFiles(ph.map((p) => p.path));
      must(await db.from('memory_entries').delete().eq('id', e.id));
      return { ok: true };
    }
    case 'photo': {
      needOpen();
      const e = await myEntry(m.entry);
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      const have = must(await db.from('memory_photos').select('id').eq('entry_id', e.id)) as any[];
      if (have.some((p) => p.id === m.id)) return { ok: true };   // the first try did arrive
      if (have.length >= MAX.photosPerEntry) throw new Stop('too_many_photos');
      const total = await many(db.from('memory_photos').select('id, memory_entries!inner(book_id)', { count: 'exact', head: true }).eq('memory_entries.book_id', book.id));
      if (total >= MAX.photos) throw new Stop('full');
      const path = await store(await jpeg());
      const r = await db.from('memory_photos').insert({ id: m.id, entry_id: e.id, path });
      if (r.error) { await removeFiles([path]); throw r.error; }
      return { ok: true };
    }
    case 'photo_delete': {
      needOpen();
      const e = await myEntry(m.entry);
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      const p = must(await db.from('memory_photos').select('id, path').eq('id', m.id).eq('entry_id', e.id).maybeSingle()) as any;
      if (p) {
        await removeFiles([p.path]);
        must(await db.from('memory_photos').delete().eq('id', p.id));
      }
      return { ok: true };
    }
    case 'book': {
      needAdmin();
      const title = text(m.title, 80);
      if (!title) throw new Stop('no_name');
      must(await db.from('memory_books').update({ title, intro: text(m.intro, 600), open: m.open !== false }).eq('id', book.id));
      return { ok: true };
    }
    case 'cover':
    case 'cover_delete': {
      needAdmin();
      const path = m.action === 'cover' ? await store(await jpeg()) : null;
      must(await db.from('memory_books').update({ cover_path: path }).eq('id', book.id));
      if (book.cover_path) await removeFiles([book.cover_path]);
      return { ok: true };
    }
  }
  throw new Stop('bad_request');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'bad_request' }, 405);
  try { return reply(await handle(req)); } catch (e) {
    if (e instanceof Stop) return reply({ error: e.code }, e.status);
    console.error(e);
    return reply({ error: 'server' }, 500);
  }
});
