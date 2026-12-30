-- 任務島：貼到 Supabase 的 SQL Editor，整段按 Run。重複執行不會弄壞資料。
-- 資料表放在 app 這個不對外開放的區域，網頁只能呼叫下面的函式，函式裡會檢查「你是誰」。
create schema if not exists app;
revoke all on schema app from public, anon;

create table if not exists app.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique, name text not null default '', coat int not null default 0, motto text not null default '',
  card jsonb not null default '{}', today jsonb, at timestamptz not null default now()
);
create table if not exists app.saves (user_id uuid primary key references auth.users(id) on delete cascade, data jsonb not null, rev int not null default 1, at timestamptz not null default now());
create table if not exists app.friends (
  a uuid not null references auth.users(id) on delete cascade, b uuid not null references auth.users(id) on delete cascade,
  ok boolean not null default false, at timestamptz not null default now(), primary key (a, b), check (a <> b)
);
create unique index if not exists friends_pair on app.friends (least(a, b), greatest(a, b));
create index if not exists friends_b on app.friends (b);
create table if not exists app.posts (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade,
  key text not null, title text not null, kind text not null, note text not null default '', photo text, shared boolean not null default true, at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists posts_photo on app.posts (photo) where photo is not null;
create table if not exists app.events (
  id bigint generated always as identity primary key, to_id uuid not null references auth.users(id) on delete cascade, from_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('nudge', 'note', 'gift', 'cheer')), body text not null default '', at timestamptz not null default now(), seen timestamptz
);
create index if not exists events_to on app.events (to_id) where seen is null;
create index if not exists events_pair on app.events (from_id, to_id, at);
alter table app.profiles enable row level security;
alter table app.saves enable row level security;
alter table app.friends enable row level security;
alter table app.posts enable row level security;
alter table app.events enable row level security;

create or replace function app.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); begin if u is null then raise exception 'not signed in' using errcode = '28000'; end if; return u; end $$;
create or replace function app.is_friend(x uuid, y uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.friends f where f.ok and ((f.a = x and f.b = y) or (f.a = y and f.b = x))) $$;
create or replace function app.can_see(path text) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (split_part(path, '/', 1) = auth.uid()::text
    or exists (select 1 from app.posts p where p.photo = path and p.shared and app.is_friend(auth.uid(), p.user_id))) $$;

-- 更新自己的島民證、小島和今天的任務
create or replace function public.sync_me(p_name text, p_coat int, p_motto text, p_card jsonb, p_today jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); c text; abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; begin
  if octet_length(p_card::text) > 16000 or octet_length(coalesce(p_today::text, '')) > 8000 then raise exception 'too large'; end if;
  update app.profiles set name = left(p_name, 8), coat = least(5, greatest(0, p_coat)), motto = left(p_motto, 24), card = coalesce(p_card, '{}'), today = p_today, at = now() where id = u returning code into c;
  while c is null loop
    select string_agg(substr(abc, 1 + (get_byte(b, i) % 31), 1), '') into c from (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') b) r, unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) i;
    insert into app.profiles (id, code, name, coat, motto, card, today) values (u, c, left(p_name, 8), least(5, greatest(0, p_coat)), left(p_motto, 24), coalesce(p_card, '{}'), p_today) on conflict do nothing;
    select code into c from app.profiles where id = u;
  end loop; return c; end $$;

-- 雲端存檔：版本對不上就不覆蓋
create or replace function public.save_get() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('data', s.data, 'rev', s.rev, 'at', s.at) from app.saves s where s.user_id = app.me() $$;
create or replace function public.save_put(p_data jsonb, p_rev int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); r int; begin
  if octet_length(p_data::text) > 1500000 then raise exception 'too large'; end if;
  update app.saves set data = p_data, rev = rev + 1, at = now() where user_id = u and rev = p_rev returning rev into r;
  if r is null then insert into app.saves (user_id, data) values (u, p_data) on conflict do nothing returning rev into r; end if;
  if r is null then return jsonb_build_object('ok', false, 'rev', (select rev from app.saves where user_id = u)); end if;
  return jsonb_build_object('ok', true, 'rev', r); end $$;

-- 好友：用代碼邀請，對方答應才算
create or replace function public.friend_add(p_code text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); t uuid; f app.friends; begin
  select id into t from app.profiles where code = upper(trim(p_code)); if t is null then return 'none'; end if; if t = u then return 'self'; end if;
  select * into f from app.friends where (a = u and b = t) or (a = t and b = u);
  if found then if f.ok then return 'already'; end if; if f.a = u then return 'sent'; end if; update app.friends set ok = true where a = t and b = u; return 'friends'; end if;
  if (select count(*) from app.friends where a = u or b = u) >= 60 or (select count(*) from app.friends where b = t and not ok) >= 50 then return 'full'; end if;
  insert into app.friends (a, b) values (u, t) on conflict do nothing; return 'sent'; end $$;
create or replace function public.friend_answer(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); begin if p_ok then update app.friends set ok = true where a = p_id and b = u; else delete from app.friends where a = p_id and b = u and not ok; end if; end $$;
create or replace function public.friend_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); begin delete from app.friends where (a = u and b = p_id) or (a = p_id and b = u); delete from app.events where (from_id = u and to_id = p_id) or (from_id = p_id and to_id = u); end $$;

-- 首頁：好友近況、邀請、還沒看的訊息
create or replace function public.home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := app.me(); begin return jsonb_build_object(
  'code', (select code from app.profiles where id = u), 'rev', (select rev from app.saves where user_id = u),
  'friends', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'coat', p.coat, 'motto', p.motto, 'card', p.card, 'today', p.today, 'at', p.at) order by p.at desc), '[]') from app.profiles p where app.is_friend(u, p.id)),
  'asks', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'coat', p.coat)), '[]') from app.friends f join app.profiles p on p.id = f.a where f.b = u and not f.ok),
  'events', (select coalesce(jsonb_agg(e.id order by e.id), '[]') from (select id from app.events where to_id = u and seen is null order by id limit 20) e)); end $$;

-- 打卡
create or replace function public.post_add(p_key text, p_title text, p_kind text, p_note text, p_photo text, p_shared boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); begin
  if p_photo is not null and split_part(p_photo, '/', 1) <> u::text then raise exception 'bad path'; end if;
  insert into app.posts (user_id, key, title, kind, note, photo, shared) values (u, left(p_key, 40), left(p_title, 60), left(p_kind, 12), left(p_note, 120), left(p_photo, 120), coalesce(p_shared, false)) on conflict (user_id, key) do nothing; end $$;
create or replace function public.post_del(p_key text) returns void language sql security definer set search_path = '' as $$ delete from app.posts where user_id = app.me() and key = p_key $$;
create or replace function public.posts_of(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := app.me(); begin if not app.is_friend(u, p_id) then return '[]'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.at desc), '[]') from (select title, kind, note, photo, at from app.posts where user_id = p_id and shared order by at desc limit 20) q); end $$;

-- 催促、留言、送禮、加油：只能給好友，一天有上限
create or replace function public.send(p_to uuid, p_kind text, p_body text) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); n int; begin
  if not app.is_friend(u, p_to) then return 'not friends'; end if; if p_kind not in ('nudge', 'note', 'gift', 'cheer') then return 'bad'; end if;
  if p_kind = 'gift' and p_body not in ('apple', 'flower', 'shell') then return 'bad'; end if; if p_kind = 'note' and trim(coalesce(p_body, '')) = '' then return 'bad'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text || p_to::text, 0));
  select count(*) into n from app.events where from_id = u and to_id = p_to and kind = p_kind and at > now() - interval '1 day';
  if n >= (case p_kind when 'nudge' then 5 when 'gift' then 3 else 10 end) then return 'limit'; end if;
  insert into app.events (to_id, from_id, kind, body) values (p_to, u, p_kind, left(coalesce(p_body, ''), 80)); return 'ok'; end $$;
-- 收信：同一則只會被領一次
create or replace function public.take_events() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); r jsonb; begin
  with t as (update app.events set seen = now() where id in (select id from app.events where to_id = u and seen is null order by id limit 20 for update skip locked) returning id, from_id, kind, body)
  select coalesce(jsonb_agg(jsonb_build_object('from', t.from_id, 'name', p.name, 'kind', t.kind, 'body', t.body) order by t.id), '[]') into r from t left join app.profiles p on p.id = t.from_id; return r; end $$;
create or replace function public.delete_me() returns void language sql security definer set search_path = '' as $$ delete from auth.users where id = app.me() $$;

-- 瓶中信：信裡不記是誰寫的；每人每天的封數另外數。到 Table Editor 選 app，看 letters
create table if not exists app.letters (id bigint generated always as identity primary key, mood int not null check (mood between 1 and 5), kind text not null check (kind in ('like', 'stuck', 'wish')), isle text not null default '', body text not null default '', meta jsonb not null default '{}', at timestamptz not null default now());
create table if not exists app.letter_count (user_id uuid not null references auth.users(id) on delete cascade, day date not null, n int not null default 1, primary key (user_id, day));
alter table app.letters enable row level security;
alter table app.letter_count enable row level security;
create or replace function public.letter_add(p_mood int, p_kind text, p_isle text, p_body text, p_meta jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := app.me(); c int; begin
  if p_mood is null or p_mood not between 1 and 5 or p_kind is null or p_kind not in ('like', 'stuck', 'wish') or octet_length(coalesce(p_meta, '{}')::text) > 500 then raise exception 'bad letter'; end if;
  insert into app.letter_count as q (user_id, day) values (u, current_date) on conflict (user_id, day) do update set n = q.n + 1 returning n into c;
  if c > 20 then raise exception 'too many'; end if;
  insert into app.letters (mood, kind, isle, body, meta) values (p_mood, p_kind, left(coalesce(p_isle, ''), 20), left(coalesce(p_body, ''), 500), coalesce(p_meta, '{}')); end $$;

-- 只有登入的人能呼叫
do $$ declare f text; begin
  foreach f in array array['sync_me(text,int,text,jsonb,jsonb)', 'save_get()', 'save_put(jsonb,int)', 'friend_add(text)', 'friend_answer(uuid,boolean)', 'friend_remove(uuid)', 'home()', 'post_add(text,text,text,text,text,boolean)', 'post_del(text)', 'posts_of(uuid)', 'send(uuid,text,text)', 'take_events()', 'letter_add(int,text,text,text,jsonb)', 'delete_me()'] loop
    execute format('revoke execute on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop; end $$;
revoke execute on all functions in schema app from public, anon;
grant usage on schema app to authenticated;
grant execute on function app.can_see(text) to authenticated;

-- 打卡照片：不公開，只收 1.5MB 以下的 JPEG
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('proofs', 'proofs', false, 1572864, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "proofs upload own" on storage.objects;
drop policy if exists "proofs read own or friend" on storage.objects;
drop policy if exists "proofs delete own" on storage.objects;
create policy "proofs upload own" on storage.objects for insert to authenticated with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "proofs read own or friend" on storage.objects for select to authenticated using (bucket_id = 'proofs' and app.can_see(name));
create policy "proofs delete own" on storage.objects for delete to authenticated using (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 同島一起玩：房間名稱是 isle:島主id，只有島主本人和已經互加的好友能進去
create or replace function app.can_join(t text) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and t like 'isle:%' and (substr(t, 6) = auth.uid()::text
    or exists (select 1 from app.friends f where f.ok and ((f.a = auth.uid() and f.b::text = substr(t, 6)) or (f.b = auth.uid() and f.a::text = substr(t, 6))))) $$;
revoke execute on function app.can_join(text) from public, anon;
grant execute on function app.can_join(text) to authenticated;
drop policy if exists "isle listen" on realtime.messages;
drop policy if exists "isle talk" on realtime.messages;
create policy "isle listen" on realtime.messages for select to authenticated using (extension in ('broadcast', 'presence') and app.can_join((select realtime.topic())));
create policy "isle talk" on realtime.messages for insert to authenticated with check (extension in ('broadcast', 'presence') and app.can_join((select realtime.topic())));
notify pgrst, 'reload schema';
