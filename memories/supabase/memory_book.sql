-- 📖 Memory book (memories/): a private guest book where people add memories and photos without an account.
-- Safe to run again. Needs the edge function supabase/functions/memory-book, which does ALL the reading and
-- writing: these tables have row level security on and no policies, so the website's public key can't touch them.
--
-- To make a book, pick two long random strings (never put them in this repo) and run:
--   insert into public.memory_books (key, admin_hash, title)
--   values ('<book key>', encode(sha256('<owner key>'::bytea), 'hex'), '<title>');
-- Guests:  memories/#k=<book key>        Owner:  memories/#k=<book key>&admin=<owner key>

create table if not exists public.memory_books (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[A-Za-z0-9_-]{12,64}$'),
  admin_hash text not null,
  title text not null check (char_length(title) between 1 and 80),
  intro text not null default '' check (char_length(intro) <= 600),
  cover_path text,
  open boolean not null default true,          -- false: everyone can still read, but nobody can add or change
  created_at timestamptz not null default now()
);

create table if not exists public.memory_entries (
  id uuid primary key,                          -- made on the phone, so trying again never adds it twice
  book_id uuid not null references public.memory_books (id) on delete cascade,
  author_hash text not null,                    -- sha256 of the secret kept on the writer's phone
  name text not null check (char_length(name) between 1 and 60),
  relation text not null default '' check (char_length(relation) <= 80),
  body text not null default '' check (char_length(body) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memory_entries_book on public.memory_entries (book_id, created_at);

create table if not exists public.memory_photos (
  id uuid primary key,
  entry_id uuid not null references public.memory_entries (id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists memory_photos_entry on public.memory_photos (entry_id);

alter table public.memory_books enable row level security;
alter table public.memory_entries enable row level security;
alter table public.memory_photos enable row level security;
revoke all on public.memory_books, public.memory_entries, public.memory_photos from anon, authenticated;
grant all on public.memory_books, public.memory_entries, public.memory_photos to service_role;

-- Photos: each has a long random file name and there are no storage policies, so files can't be listed,
-- added or removed with the public key; a photo opens only for someone who has its address from the book.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memory-book', 'memory-book', true, 3145728, array['image/jpeg'])
on conflict (id) do nothing;
