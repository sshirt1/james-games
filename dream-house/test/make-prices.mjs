// Writes supabase/my_house_prices.sql from prices.js: node dream-house/test/make-prices.mjs
import { writeFileSync } from 'node:fs'; import { ITEMS } from '../prices.js';
export const sql = `-- 🧱 My House prices, written by dream-house/test/make-prices.mjs from dream-house/prices.js. Don't change it by hand. Safe to run again.
-- comes: the color a thing comes in, which it can always have.
create table if not exists public.my_house_prices (item text primary key, price int not null check (price >= 0), comes int);
alter table public.my_house_prices enable row level security;
revoke all on public.my_house_prices from anon, authenticated;
insert into public.my_house_prices (item, price, comes) values
${ITEMS.map(([k, n, c]) => `  ('${k}', ${n}, ${c ?? 'null'})`).join(',\n')}
on conflict (item) do update set price = excluded.price, comes = excluded.comes;
`;
if (process.argv[1]?.endsWith('make-prices.mjs')) writeFileSync(new URL('../supabase/my_house_prices.sql', import.meta.url), sql);
