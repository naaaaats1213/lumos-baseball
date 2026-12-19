-- LUMOS 野球アプリ：Supabase のテーブルと権限
-- Supabase の「SQL Editor」に全文を貼り付けて Run する。何度実行しても同じ状態になるように書いてある。

create extension if not exists pgcrypto;

-- ============================================================
-- 1. 店舗（クーポンを使える店）
-- ============================================================
create table if not exists stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 2. チーム（LUMOS の管理者が登録する）
-- ============================================================
create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text,
  note text,
  -- 非公開設定（チームごと）。true の項目は、他チームの会員には見せない（LUMOS の管理者は常に見られる）
  hide_scores boolean not null default true,   -- 試合のスコア（試合結果・メンバー表・試合の経過・集計）
  hide_players boolean not null default true,  -- 選手名・背番号
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================
-- 3. 会員（ログインした人。auth.users と 1 対 1）
-- ============================================================
create sequence if not exists member_no_seq start 1;
create table if not exists members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  member_no int not null default nextval('member_no_seq') unique,
  name text not null,
  team_id uuid references teams(id),
  -- player=選手（現役）/ ob=選手（OB）/ supporter=応援者 / staff=店舗スタッフ（チームなし）
  position_type text not null,
  -- チームの記録係・代表（スコアの確定やクーポンの発行ができる）
  is_team_leader boolean not null default false,
  -- LUMOS の管理者
  is_admin boolean not null default false,
  -- 店舗スタッフ（クーポンを使用済みにできる）
  staff_store_id uuid references stores(id),
  -- 店舗スタッフとして登録を申し込んだ店（管理者が承認すると staff_store_id に入る）
  requested_store_id uuid references stores(id),
  -- active=利用中 / pending=承認待ち / stopped=停止
  status text not null default 'active' check (status in ('active', 'pending', 'stopped')),
  birthday date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- すでに作ったデータベースにも、後から足した列・条件を反映する
alter table members add column if not exists requested_store_id uuid references stores(id);
-- 読み方（カタカナ。姓と名の間は半角スペース）
alter table members add column if not exists kana text;
-- Halo担当者（アプリの開発・設定変更をする人）。SQL でのみ指定する（アプリの画面からは付けられない）
alter table members add column if not exists is_developer boolean not null default false;
alter table members add column if not exists pt_frozen boolean not null default false;
alter table members drop constraint if exists members_position_type_check;
alter table members add constraint members_position_type_check check (position_type in ('player', 'ob', 'supporter', 'staff'));

-- ============================================================
-- 4. チームの記録（BASELINE から引き継ぐデータ）
--    BASELINE の各テーブル（players, games, plays, lineup_entries, events など）を
--    tbl 列で区別して 1 つのテーブルに持つ。data に列の値を JSON で入れる。
-- ============================================================
create table if not exists team_records (
  id text primary key,
  team_id uuid not null references teams(id),
  tbl text not null,
  data jsonb not null default '{}'::jsonb,
  -- 試合に関わる行（games, plays, lineup_entries）は game_id を入れる
  game_id text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);
create index if not exists ix_tr_team_tbl on team_records(team_id, tbl);
create index if not exists ix_tr_game on team_records(game_id);

-- ============================================================
-- 5. クーポン
-- ============================================================
-- クーポンの出し方（LUMOS の管理者が設定する）
-- trigger_kind:
--   win=勝利 / draw=引き分け / loss=敗戦 / shutout=完封 / big_score=大量得点（threshold 点以上）
--   hr=本塁打 / multi_hit=猛打賞（threshold 安打以上）/ sb=盗塁 / so=奪三振（threshold 以上）/ cg=完投
--   played=試合に出場 / match_made=アプリで練習試合が成立 / birthday=誕生日
-- recipients: played=出場した選手 / achiever=達成した選手 / team=チームの会員全員 / supporters=そのチームの応援者
create table if not exists coupon_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  trigger_kind text not null,
  threshold int,
  recipients text not null default 'played',
  benefit text not null,
  valid_days int,
  -- 使える店（空なら全店）
  store_ids uuid[] not null default '{}',
  -- 公式戦だけ / 練習試合も（all）
  game_scope text not null default 'all' check (game_scope in ('all', 'official', 'practice')),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references coupon_rules(id),
  member_id uuid not null references members(user_id) on delete cascade,
  team_id uuid references teams(id),
  game_id text,
  title text not null,
  reason text,
  benefit text not null,
  store_ids uuid[] not null default '{}',
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  used_at timestamptz,
  used_store_id uuid references stores(id),
  used_by uuid,
  voided_at timestamptz,
  voided_by uuid,
  -- 同じ試合・同じ出し方で同じ人に 2 回出さない
  unique (rule_id, member_id, game_id)
);
create index if not exists ix_coupons_member on coupons(member_id);

-- ============================================================
-- 6. 練習試合の募集・申し込み
-- ============================================================
create table if not exists match_posts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id),
  date date not null,
  time_slot text not null default 'all',  -- am=午前 / pm=午後 / all=終日 / その他は自由記述
  ground_id uuid,
  place_note text,
  note text,
  -- open=募集中 / matched=成立 / closed=締め切り
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  matched_team_id uuid references teams(id),
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists match_applies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references match_posts(id) on delete cascade,
  team_id uuid not null references teams(id),
  note text,
  -- pending=返事待ち / accepted=成立 / declined=見送り / withdrawn=取り下げ
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (post_id, team_id)
);

-- ============================================================
-- 7. グラウンド・練習場所
-- ============================================================
create table if not exists grounds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  map_url text,
  note text,
  -- 予約の方法・連絡先など
  booking_note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
-- 日ごとの使用状況（どのチームが使うか、空いているか）
create table if not exists ground_slots (
  id uuid primary key default gen_random_uuid(),
  ground_id uuid not null references grounds(id) on delete cascade,
  date date not null,
  time_slot text not null default 'all',
  -- reserved=予約済み / free=空きあり（譲れる）/ wanted=使いたい
  status text not null check (status in ('reserved', 'free', 'wanted')),
  team_id uuid references teams(id),
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists ix_gs_date on ground_slots(date);

-- ============================================================
-- 8. 権限の判定に使う関数
-- ============================================================
create or replace function me_team() returns uuid language sql stable security definer set search_path = public as $$
  select team_id from members where user_id = auth.uid() and status = 'active'
$$;
create or replace function me_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from members where user_id = auth.uid() and status = 'active'), false)
$$;
create or replace function me_is_leader() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_team_leader or is_admin from members where user_id = auth.uid() and status = 'active'), false)
$$;
create or replace function me_staff_store() returns uuid language sql stable security definer set search_path = public as $$
  select staff_store_id from members where user_id = auth.uid() and status = 'active'
$$;
-- 選手（現役・OB）としてチームに入っているか（応援者は記録を書き換えられない）
create or replace function me_can_write_team(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where user_id = auth.uid() and status = 'active'
    and (is_admin or (team_id = t and position_type in ('player', 'ob'))))
$$;
create or replace function me_is_developer() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_developer from members where user_id = auth.uid() and status = 'active'), false)
$$;

create or replace function me_active() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where user_id = auth.uid() and status = 'active')
$$;

-- ============================================================
-- 9. 行ごとの権限（RLS）
-- ============================================================
alter table stores enable row level security;
alter table teams enable row level security;
alter table members enable row level security;
alter table team_records enable row level security;
alter table coupon_rules enable row level security;
alter table coupons enable row level security;
alter table match_posts enable row level security;
alter table match_applies enable row level security;
alter table grounds enable row level security;
alter table ground_slots enable row level security;

-- 店舗・チーム：会員登録の画面でチームを選ぶため、ログイン済みなら誰でも読める。書くのは管理者のみ
drop policy if exists stores_r on stores;      create policy stores_r on stores for select to authenticated using (true);
drop policy if exists stores_w on stores;      create policy stores_w on stores for all to authenticated using (me_is_admin()) with check (me_is_admin());
drop policy if exists teams_r on teams;        create policy teams_r on teams for select to authenticated using (true);
drop policy if exists teams_w on teams;        create policy teams_w on teams for all to authenticated using (me_is_admin()) with check (me_is_admin());

-- 会員：自分の行は読める・登録できる。同じチームの会員は読める。管理者・店舗スタッフは全員読める
drop policy if exists members_r on members;
create policy members_r on members for select to authenticated using (
  user_id = auth.uid() or me_is_admin() or me_is_developer() or me_staff_store() is not null or (team_id is not null and team_id = me_team()));
drop policy if exists members_ins on members;
create policy members_ins on members for insert to authenticated with check (
  user_id = auth.uid());
-- 自分で変えられるのは名前・誕生日だけ（権限やチームは下のトリガーで守る）。管理者は全部
drop policy if exists members_upd on members;
create policy members_upd on members for update to authenticated using (user_id = auth.uid() or me_is_admin())
  with check (user_id = auth.uid() or me_is_admin());

create or replace function members_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- SQL Editor（アプリの外）からの変更はそのまま通す
  if auth.uid() is not null and not me_is_admin() then
    new.is_admin := old.is_admin;
    new.is_team_leader := old.is_team_leader;
    new.staff_store_id := old.staff_store_id;
    new.status := old.status;
    new.team_id := old.team_id;
    new.position_type := old.position_type;
    new.requested_store_id := old.requested_store_id;
    new.pt_frozen := old.pt_frozen;
  end if;
  -- Halo担当者は、アプリの画面からは誰も変えられない（管理者も）
  if auth.uid() is not null then
    new.is_developer := old.is_developer;
    new.member_no := old.member_no;
    new.email := old.email;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_members_guard on members;
create trigger trg_members_guard before update on members for each row execute function members_guard();

-- 会員登録のときは、権限の列を必ず初期値にする（管理者・店舗スタッフは admin.sql で指定する）
create or replace function members_insert_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.is_developer := false; end if;
  if auth.uid() is not null and not me_is_admin() then
    new.is_admin := false;
    new.is_team_leader := false;
    new.staff_store_id := null;
    if new.position_type = 'staff' then
      -- 店舗スタッフは、管理者が承認するまで使えない
      new.status := 'pending';
      new.team_id := null;
    else
      new.status := 'active';
      new.requested_store_id := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_members_first_admin on members;
drop function if exists members_first_admin();
drop trigger if exists trg_members_insert_guard on members;
create trigger trg_members_insert_guard before insert on members for each row execute function members_insert_guard();

-- 他チームに見せてよい記録か（チームの非公開設定で判定）
create or replace function team_record_visible(t uuid, tb text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when tb in ('games', 'plays', 'lineup_entries', 'teams', 'venues', 'tournaments') then not coalesce((select hide_scores from teams where id = t), true)
    when tb in ('players', 'player_numbers') then not coalesce((select hide_players from teams where id = t), true)
    else false end
$$;
-- チームの記録：自チームと LUMOS の管理者はすべて読める。他チームの会員は、非公開にしていない項目だけ読める
-- 書くのは自チームの選手（現役・OB）と管理者
-- 直接読めるのは自チームと管理者だけ。他チームの記録は下の team_shared_records() で、非公開の項目を除いて読む
drop policy if exists tr_r on team_records;
create policy tr_r on team_records for select to authenticated using (me_is_admin() or team_id = me_team());
drop policy if exists tr_ins on team_records;
create policy tr_ins on team_records for insert to authenticated with check (me_can_write_team(team_id));
drop policy if exists tr_upd on team_records;
create policy tr_upd on team_records for update to authenticated using (me_can_write_team(team_id)) with check (me_can_write_team(team_id));

-- 確定（保護）した試合は、チームの代表と管理者しか書き換えられない
create or replace function team_records_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare locked boolean;
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then new.created_by := auth.uid(); end if;
  -- SQL Editor（アプリの外。ログインした会員がいない）からの修正は止めない
  if new.game_id is not null and auth.uid() is not null and not me_is_leader() then
    select (data->>'locked') = '1' into locked from team_records
      where id = new.game_id and tbl = 'games' and deleted_at is null;
    if coalesce(locked, false) then
      raise exception '確定した試合は、チームの代表のみ修正できます';
    end if;
  end if;
  if new.tbl = 'games' then new.game_id := new.id; end if;
  return new;
end $$;
drop trigger if exists trg_tr_guard on team_records;
create trigger trg_tr_guard before insert or update on team_records for each row execute function team_records_guard();

drop trigger if exists trg_tr_cascade on team_records;
drop function if exists team_records_cascade_public();

drop policy if exists tr_r_players on team_records;

-- 他チームの記録を読む（非公開設定に従う）。選手名を非公開にしているチームは、メンバー表に残る名前・背番号の写しも消して返す
create or replace function team_shared_records(p_team uuid) returns setof team_records
language sql stable security definer set search_path = public as $$
  select r.id, r.team_id, r.tbl,
    case when r.tbl = 'lineup_entries' and tm.hide_players then r.data - 'name_snapshot' - 'number_snapshot' else r.data end,
    r.game_id, r.created_at, null::uuid, r.updated_at, null::uuid, r.deleted_at
  from team_records r join teams tm on tm.id = r.team_id
  where r.team_id = p_team and r.deleted_at is null and me_active()
    and (me_is_admin() or r.team_id = me_team() or team_record_visible(r.team_id, r.tbl))
  order by r.id
$$;
grant execute on function team_shared_records(uuid) to authenticated;

-- 非公開設定の変更（そのチームの代表か管理者）
create or replace function set_team_privacy(p_team uuid, p_hide_scores boolean, p_hide_players boolean) returns teams
language plpgsql security definer set search_path = public as $$
declare t teams;
begin
  if not (me_is_admin() or (me_is_leader() and coalesce(me_team() = p_team, false))) then
    raise exception '非公開設定を変えられるのは、そのチームの代表か管理者です';
  end if;
  update teams set hide_scores = p_hide_scores, hide_players = p_hide_players where id = p_team returning * into t;
  return t;
end $$;
grant execute on function set_team_privacy(uuid, boolean, boolean) to authenticated;

-- クーポンの出し方：会員は読める。書くのは管理者
drop policy if exists cr_r on coupon_rules;    create policy cr_r on coupon_rules for select to authenticated using (me_active());
drop policy if exists cr_w on coupon_rules;    create policy cr_w on coupon_rules for all to authenticated using (me_is_admin()) with check (me_is_admin());

-- クーポン：自分のものは読める。店舗スタッフ・管理者は全部読める。発行・使用は下の関数経由のみ
drop policy if exists cp_r on coupons;
create policy cp_r on coupons for select to authenticated using (
  member_id = auth.uid() or me_is_admin() or me_staff_store() is not null);

-- 練習試合：会員は読める。募集・申し込みは各チームの選手。返事は募集したチーム
drop policy if exists mp_r on match_posts;     create policy mp_r on match_posts for select to authenticated using (me_active());
drop policy if exists mp_w on match_posts;     create policy mp_w on match_posts for all to authenticated using (me_can_write_team(team_id)) with check (me_can_write_team(team_id));
drop policy if exists ma_r on match_applies;   create policy ma_r on match_applies for select to authenticated using (me_active());
drop policy if exists ma_ins on match_applies; create policy ma_ins on match_applies for insert to authenticated with check (me_can_write_team(team_id) and status = 'pending');
drop policy if exists ma_upd on match_applies;
create policy ma_upd on match_applies for update to authenticated using (
  me_can_write_team(team_id) or exists (select 1 from match_posts p where p.id = post_id and me_can_write_team(p.team_id)));

-- グラウンド：会員は読める・登録できる。消すのは登録した人か管理者
drop policy if exists gr_r on grounds;         create policy gr_r on grounds for select to authenticated using (me_active());
drop policy if exists gr_ins on grounds;       create policy gr_ins on grounds for insert to authenticated with check (me_active());
drop policy if exists gr_upd on grounds;       create policy gr_upd on grounds for update to authenticated using (created_by = auth.uid() or me_is_admin());
drop policy if exists gr_del on grounds;       create policy gr_del on grounds for delete to authenticated using (created_by = auth.uid() or me_is_admin());
drop policy if exists gs_r on ground_slots;    create policy gs_r on ground_slots for select to authenticated using (me_active());
drop policy if exists gs_ins on ground_slots;  create policy gs_ins on ground_slots for insert to authenticated with check (me_active() and (team_id is null or me_can_write_team(team_id)));
drop policy if exists gs_upd on ground_slots;  create policy gs_upd on ground_slots for update to authenticated using (created_by = auth.uid() or me_is_admin());
drop policy if exists gs_del on ground_slots;  create policy gs_del on ground_slots for delete to authenticated using (created_by = auth.uid() or me_is_admin());

-- ============================================================
-- 10. クーポンの発行・使用（不正を防ぐため、直接の書き込みはさせず関数で行う）
-- ============================================================
-- 試合を確定したときに、チームの代表が呼ぶ。
-- achievements: 画面側で BASELINE の計算エンジンから出した成績
--   {"result":"win|draw|loss","our":5,"opp":2,"official":false,
--    "played":["<members.user_id>",...],
--    "stats":{"<members.user_id>":{"hr":1,"h":3,"sb":0,"so":0,"cg":0}}}
-- 同じ試合で同じ人に同じ出し方のクーポンは 1 回しか出ない。
create or replace function issue_game_coupons(p_game_id text, achievements jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare
  g record; r record; m record; cnt int := 0; t uuid; res text; ok boolean; val int;
  st jsonb; reason text; is_official boolean;
begin
  select * into g from team_records where id = p_game_id and tbl = 'games' and deleted_at is null;
  if g is null then raise exception '試合が見つかりません'; end if;
  t := g.team_id;
  if not (me_is_admin() or (me_is_leader() and coalesce(me_team() = t, false))) then
    raise exception 'クーポンを発行できるのは、そのチームの代表か管理者です';
  end if;
  if coalesce(g.data->>'locked', '') <> '1' then raise exception '試合を確定してから発行してください'; end if;
  res := achievements->>'result';
  is_official := coalesce((achievements->>'official')::boolean, false);

  for r in select * from coupon_rules where active order by sort loop
    if r.game_scope = 'official' and not is_official then continue; end if;
    if r.game_scope = 'practice' and is_official then continue; end if;
    for m in select * from members where team_id = t and status = 'active' loop
      ok := false; reason := null;
      st := coalesce(achievements->'stats'->(m.user_id::text), '{}'::jsonb);
      -- チームの結果で出すもの
      if r.trigger_kind in ('win', 'draw', 'loss', 'shutout', 'big_score', 'played') then
        if r.trigger_kind = 'win' and res = 'win' then ok := true; reason := '勝利';
        elsif r.trigger_kind = 'draw' and res = 'draw' then ok := true; reason := '引き分け';
        elsif r.trigger_kind = 'loss' and res = 'loss' then ok := true; reason := '敗戦';
        elsif r.trigger_kind = 'shutout' and res = 'win' and coalesce((achievements->>'opp')::int, 1) = 0 then ok := true; reason := '完封';
        elsif r.trigger_kind = 'big_score' and coalesce((achievements->>'our')::int, 0) >= coalesce(r.threshold, 10) then ok := true; reason := '大量得点';
        elsif r.trigger_kind = 'played' then ok := true; reason := '試合に出場';
        end if;
        if ok then
          if r.recipients = 'played' then ok := achievements->'played' ? m.user_id::text;
          elsif r.recipients = 'supporters' then ok := m.position_type = 'supporter';
          elsif r.recipients = 'team' then ok := true;
          else ok := achievements->'played' ? m.user_id::text;
          end if;
        end if;
      else
        -- 個人の成績で出すもの（達成した本人に出す）
        val := case r.trigger_kind
          when 'hr' then coalesce((st->>'hr')::int, 0)
          when 'multi_hit' then coalesce((st->>'h')::int, 0)
          when 'sb' then coalesce((st->>'sb')::int, 0)
          when 'so' then coalesce((st->>'so')::int, 0)
          when 'cg' then coalesce((st->>'cg')::int, 0)
          else 0 end;
        ok := val >= coalesce(r.threshold, 1);
        reason := case r.trigger_kind when 'hr' then '本塁打' when 'multi_hit' then '猛打賞' when 'sb' then '盗塁'
          when 'so' then '奪三振' when 'cg' then '完投' else r.name end;
      end if;
      if ok then
        insert into coupons (rule_id, member_id, team_id, game_id, title, reason, benefit, store_ids, expires_at)
        values (r.id, m.user_id, t, p_game_id, r.name,
          coalesce(to_char(nullif(g.data->>'date', '')::date, 'YYYY/FMMM/FMDD') || ' ', '') || reason, r.benefit, r.store_ids,
          case when r.valid_days is null then null else now() + make_interval(days => r.valid_days) end)
        on conflict (rule_id, member_id, game_id) do nothing;
        if found then cnt := cnt + 1; end if;
      end if;
    end loop;
  end loop;
  return cnt;
end $$;

-- 練習試合が成立したときのクーポン（両チームの会員に出す）
create or replace function issue_match_coupons(p_post_id uuid) returns int language plpgsql security definer set search_path = public as $$
declare p record; r record; m record; cnt int := 0;
begin
  select * into p from match_posts where id = p_post_id and status = 'matched';
  if p is null then raise exception '成立した練習試合が見つかりません'; end if;
  if not (me_is_admin() or me_can_write_team(p.team_id)) then raise exception '発行できません'; end if;
  for r in select * from coupon_rules where active and trigger_kind = 'match_made' loop
    for m in select * from members where team_id in (p.team_id, p.matched_team_id) and status = 'active'
        and position_type in ('player', 'ob') loop
      insert into coupons (rule_id, member_id, team_id, game_id, title, reason, benefit, store_ids, expires_at)
      values (r.id, m.user_id, m.team_id, 'match:' || p.id, r.name, to_char(p.date, 'YYYY/FMMM/FMDD') || ' 練習試合の成立', r.benefit, r.store_ids,
        case when r.valid_days is null then null else now() + make_interval(days => r.valid_days) end)
      on conflict (rule_id, member_id, game_id) do nothing;
      if found then cnt := cnt + 1; end if;
    end loop;
  end loop;
  return cnt;
end $$;

-- 店でクーポンを使用済みにする（店舗スタッフか管理者）
create or replace function use_coupon(p_coupon_id uuid, p_store_id uuid) returns coupons
language plpgsql security definer set search_path = public as $$
declare c coupons;
begin
  if not (me_is_admin() or coalesce(me_staff_store() = p_store_id, false)) then raise exception 'この店のスタッフのみ使用済みにできます'; end if;
  select * into c from coupons where id = p_coupon_id for update;
  if c is null then raise exception 'クーポンが見つかりません'; end if;
  if c.voided_at is not null then raise exception 'このクーポンは取り消されています'; end if;
  if c.used_at is not null then raise exception 'このクーポンは使用済みです'; end if;
  if c.expires_at is not null and c.expires_at < now() then raise exception '有効期限が切れています'; end if;
  if cardinality(c.store_ids) > 0 and not (p_store_id = any(c.store_ids)) then raise exception 'この店では使えないクーポンです'; end if;
  update coupons set used_at = now(), used_store_id = p_store_id, used_by = auth.uid() where id = p_coupon_id returning * into c;
  return c;
end $$;

-- 管理者がクーポンを取り消す
create or replace function void_coupon(p_coupon_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not me_is_admin() then raise exception '管理者のみ取り消せます'; end if;
  update coupons set voided_at = now(), voided_by = auth.uid() where id = p_coupon_id and used_at is null;
end $$;

-- 会員番号から会員を探す（店舗で会員証を確認するとき）
create or replace function find_member_by_no(p_no int) returns table (user_id uuid, member_no int, name text, team_name text, position_type text)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.member_no, m.name, t.name, m.position_type from members m left join teams t on t.id = m.team_id
  where m.member_no = p_no and (me_is_admin() or me_staff_store() is not null)
$$;

grant execute on function issue_game_coupons(text, jsonb), issue_match_coupons(uuid), use_coupon(uuid, uuid),
  void_coupon(uuid), find_member_by_no(int) to authenticated;

-- ============================================================
-- 10b. チームの記録をまとめて保存する（BASELINE の /api/batch と同じ。全部成功か、全部やめるか）
--      ops: [{"op":"create|update|delete","table":"games","id":"…","data":{…},"expect_updated_at":"…"}]
--      権限（RLS）はそのまま効く（security invoker）
-- ============================================================
create or replace function apply_batch(p_team uuid, ops jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare o jsonb; res jsonb := '[]'::jsonb; rid text; cur team_records; t text; gid text;
begin
  for o in select * from jsonb_array_elements(ops) loop
    t := o->>'table';
    if t is null or t = '' then raise exception '保存先がありません'; end if;
    if o->>'op' = 'create' then
      rid := coalesce(nullif(o->>'id', ''), gen_random_uuid()::text);
      gid := case when t = 'games' then rid when t in ('plays', 'lineup_entries', 'score_requests') then nullif(o->'data'->>'game_id', '') end;
      insert into team_records (id, team_id, tbl, data, game_id)
      values (rid, p_team, t, coalesce(o->'data', '{}'::jsonb), gid)
      returning * into cur;
    else
      select * into cur from team_records where id = o->>'id' and team_id = p_team;
      if cur.id is null then raise exception '対象が見つかりません'; end if;
      if nullif(o->>'expect_updated_at', '') is not null and cur.updated_at <> (o->>'expect_updated_at')::timestamptz then
        raise exception '他の人が先に更新しています。最新を読み込んでからやり直してください' using errcode = '40001';
      end if;
      if o->>'op' = 'update' then
        update team_records set data = data || coalesce(o->'data', '{}'::jsonb)
          where id = cur.id returning * into cur;
      elsif o->>'op' = 'delete' then
        update team_records set deleted_at = now() where id = cur.id returning * into cur;
      else
        raise exception '不明な操作です';
      end if;
      if cur.id is null then raise exception '保存する権限がありません'; end if;
    end if;
    res := res || jsonb_build_array(to_jsonb(cur));
  end loop;
  return res;
end $$;
grant execute on function apply_batch(uuid, jsonb) to authenticated;

-- ============================================================
-- 10c. Data API からの利用を許可する（「Grant API access to new tables automatically」を外していても動くように）
--      ログインした会員（authenticated）だけに許可し、ログインしていない人（anon）には何も許可しない。
--      実際に読める・書ける行は、上の RLS で絞っている
-- ============================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- ============================================================
-- 10e. 試合を見る（LIVE・共有URL）
--      p_game_id：アプリの中から見るとき（自チーム・管理者・スコアを公開しているチーム）
--      p_token：共有URLから見るとき（ログイン不要。試合か試合の予定に付けた share の値）
--      選手名を非公開にしているチームは、自チームと管理者以外には名前を出さない
-- ============================================================
create or replace function game_view(p_game_id text default null, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g team_records; ev team_records; tm teams; redact boolean; ok boolean; gid text;
begin
  if nullif(p_token, '') is not null then
    if length(p_token) < 16 then raise exception '共有URLが正しくありません'; end if;
    select * into g from team_records where tbl = 'games' and data->>'share' = p_token and deleted_at is null limit 1;
    if g.id is null then
      select * into ev from team_records where tbl = 'events' and data->>'share' = p_token and deleted_at is null limit 1;
      if ev.id is null then raise exception 'この共有URLは使えません（共有が止められたか、URLが違います）'; end if;
      gid := nullif(ev.data->>'game_id', '');
      if gid is not null then select * into g from team_records where id = gid and tbl = 'games' and deleted_at is null; end if;
      if g.id is null then select * into g from team_records where tbl = 'games' and team_id = ev.team_id and data->>'event_id' = ev.id and deleted_at is null limit 1; end if;
    end if;
    ok := true;
  else
    select * into g from team_records where id = p_game_id and tbl = 'games' and deleted_at is null;
    if g.id is null then raise exception '試合が見つかりません'; end if;
    select * into tm from teams where id = g.team_id;
    ok := me_is_admin() or coalesce(me_team() = g.team_id, false) or (me_active() and not tm.hide_scores);
    if not ok then raise exception 'このチームは試合のスコアを公開していません'; end if;
  end if;
  if ev.id is null and g.id is not null and nullif(g.data->>'event_id', '') is not null then
    select * into ev from team_records where id = g.data->>'event_id' and tbl = 'events' and deleted_at is null;
  end if;
  select * into tm from teams where id = coalesce(g.team_id, ev.team_id);
  redact := tm.hide_players and not (me_is_admin() or coalesce(me_team() = tm.id, false));
  return jsonb_build_object(
    'team_id', tm.id, 'team_name', tm.name, 'redact', redact,
    -- 予定は、日時・場所・相手などの項目だけを出す（チーム内のメモ・担当者などは出さない）
    'event', case when ev.id is null then null else (select coalesce(jsonb_object_agg(k, ev.data->k), '{}'::jsonb) from unnest(array['type','title','date','start_time','end_time','meet_time','place','place_url','opponent_team_id','opponent_name','status','status_note']) k where ev.data ? k) || jsonb_build_object('id', ev.id) end,
    'game', case when g.id is null then null else (g.data - 'share' - 'note' - 'video_notes' - 'video_url' - 'video_start' - 'video_sync') || jsonb_build_object('id', g.id, 'updated_at', g.updated_at) end,
    'teams', coalesce((select jsonb_object_agg(r.id, r.data->>'name') from team_records r where r.team_id = tm.id and r.tbl = 'teams' and r.deleted_at is null), '{}'::jsonb),
    'entries', coalesce((select jsonb_agg(case when redact then r.data - 'name_snapshot' - 'number_snapshot' else r.data end || jsonb_build_object('id', r.id))
      from team_records r where g.id is not null and r.game_id = g.id and r.tbl = 'lineup_entries' and r.deleted_at is null), '[]'::jsonb),
    'plays', coalesce((select jsonb_agg(r.data || jsonb_build_object('id', r.id) order by (r.data->>'seq')::numeric)
      from team_records r where g.id is not null and r.game_id = g.id and r.tbl = 'plays' and r.deleted_at is null), '[]'::jsonb),
    'players', case when redact then '{}'::jsonb else coalesce((select jsonb_object_agg(r.id, r.data->>'name') from team_records r
      where r.team_id = tm.id and r.tbl = 'players' and r.deleted_at is null), '{}'::jsonb) end,
    'updated_at', (select max(r.updated_at) from team_records r where g.id is not null and (r.game_id = g.id or r.id = g.id))
  );
end $$;

-- いま LIVE 中の試合（見られるチームのものだけ）
create or replace function live_now() returns table (game_id text, team_id uuid, team_name text, opp_name text, date text, start_time text, ballpark text)
language sql stable security definer set search_path = public as $$
  select g.id, g.team_id, tm.name,
    coalesce((select o.data->>'name' from team_records o where o.id = g.data->>'opp_team_id' and o.team_id = g.team_id and o.tbl = 'teams'), ''),
    g.data->>'date', g.data->>'start_time', g.data->>'ballpark'
  from team_records g join teams tm on tm.id = g.team_id
  where g.tbl = 'games' and g.deleted_at is null and g.data->>'status' = 'live'
    and (g.data->>'date') between to_char((now() at time zone 'Asia/Tokyo')::date - 1, 'YYYY-MM-DD') and to_char((now() at time zone 'Asia/Tokyo')::date + 1, 'YYYY-MM-DD')
    and me_active() and (me_is_admin() or g.team_id = me_team() or not tm.hide_scores)
  order by g.data->>'start_time'
$$;

-- ============================================================
-- 10f. 差出人メールアドレスの変更依頼（店舗 → Halo担当者）と、アプリ全体の設定
-- ============================================================

-- アプリ全体の設定（いまの差出人、Halo担当者の連絡先など）。読むのは会員、書くのは Halo担当者
create table if not exists app_settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table app_settings enable row level security;
drop policy if exists as_r on app_settings; create policy as_r on app_settings for select to authenticated using (me_active());
drop policy if exists as_w on app_settings; create policy as_w on app_settings for all to authenticated using (me_is_developer()) with check (me_is_developer());

-- お客様へ送られるメール（ログイン・登録のメール）の差出人を変えてほしい、という依頼
-- status: new=新規 / accepted=対応中 / configured=設定変更済み / tested=デモで確認済み / done=連絡済み（完了）/ rejected=見送り / cancelled=取り下げ
create table if not exists sender_requests (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid default auth.uid() references members(user_id) on delete set null,
  store_id uuid references stores(id),
  sender_email text not null,
  sender_name text,
  contact text,
  note text,
  status text not null default 'new' check (status in ('new', 'accepted', 'configured', 'tested', 'done', 'rejected', 'cancelled')),
  dev_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz
);
alter table sender_requests enable row level security;
-- 見られるのは、依頼した本人・LUMOSの管理者・店舗スタッフ・Halo担当者
drop policy if exists sr_r on sender_requests;
create policy sr_r on sender_requests for select to authenticated using (requested_by = auth.uid() or me_is_admin() or me_is_developer() or me_staff_store() is not null);
-- 依頼できるのは、LUMOSの管理者と店舗スタッフ（新規の状態でだけ）
drop policy if exists sr_ins on sender_requests;
create policy sr_ins on sender_requests for insert to authenticated with check ((me_is_admin() or me_staff_store() is not null) and requested_by = auth.uid() and status = 'new');
-- 進めるのは Halo担当者。依頼した本人は「取り下げ」だけできる
drop policy if exists sr_upd on sender_requests;
create policy sr_upd on sender_requests for update to authenticated using (me_is_developer() or requested_by = auth.uid())
  with check (me_is_developer() or (requested_by = auth.uid() and status = 'cancelled'));
create or replace function sender_requests_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.status = 'done' and old.status is distinct from 'done' then new.done_at := now(); end if;
  return new;
end $$;
drop trigger if exists trg_sr_touch on sender_requests;
create trigger trg_sr_touch before update on sender_requests for each row execute function sender_requests_touch();
grant select, insert, update, delete on app_settings, sender_requests to authenticated;
revoke all on app_settings, sender_requests from anon;

-- ============================================================
-- 10d. 関数を呼べる人を絞る（ログインしていない人は呼べない。トリガー用の関数は外から呼べない）
-- ============================================================
do $$
declare f text;
begin
  foreach f in array array[
    'me_team()', 'me_is_admin()', 'me_is_leader()', 'me_staff_store()', 'me_can_write_team(uuid)', 'me_active()',
    'team_record_visible(uuid, text)', 'team_shared_records(uuid)', 'set_team_privacy(uuid, boolean, boolean)',
    'issue_game_coupons(text, jsonb)', 'issue_match_coupons(uuid)', 'use_coupon(uuid, uuid)', 'void_coupon(uuid)',
    'find_member_by_no(integer)', 'apply_batch(uuid, jsonb)', 'live_now()', 'me_is_developer()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['members_guard()', 'members_insert_guard()', 'team_records_guard()', 'sender_requests_touch()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- 共有URLはログインなしで開くため、game_view だけは anon も呼べる（中で共有の値か権限を確かめる）
  revoke all on function public.game_view(text, text) from public;
  grant execute on function public.game_view(text, text) to anon, authenticated;
end $$;

-- ============================================================
-- 11. 初期データ（系列店）。すでにあれば追加しない
-- ============================================================
insert into stores (name, sort)
select v.name, v.sort from (values ('BAR LUMOS', 1), ('BAR JUST', 2), ('スナック るーもす!', 3), ('ASOBIBA LUMOS', 4), ('都町中華 とりちゃおず', 5)) as v(name, sort)
where not exists (select 1 from stores s where s.name = v.name);

-- ============================================================
-- 10g. 4桁のパスワード（メールアドレス＋4桁でログイン）
--   ・メールでの本人確認は、新規登録のときと、パスワードを忘れたときだけ
--   ・4桁は推測されやすいので、照合はサーバー（Edge Function pin-login）だけが行い、回数を制限する
--     5回まちがえる → 15分ログインできない／続けて10回まちがえる → メールで確認して設定し直すまでログインできない
--   ・パスワードは暗号化（bcrypt）して保存し、アプリの誰からも読めない
-- ============================================================
create extension if not exists pgcrypto with schema extensions;
create table if not exists member_pins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  hard_locked boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table member_pins enable row level security;  -- ポリシーなし＝アプリからは読めない・書けない
revoke all on member_pins from anon, authenticated;

-- 自分のパスワードを設定・変更する（ログイン中のみ。メールで確認した直後に使う）
create or replace function set_my_pin(p_pin text) returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then raise exception 'ログインしてください'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'パスワードは数字4桁で入力してください'; end if;
  if p_pin ~ '^(.)\1\1\1$' or p_pin in ('0123','1234','2345','3456','4567','5678','6789','9876','8765','7654','6543','5432','4321','3210') then
    raise exception '同じ数字や連続した数字（1111、1234など）は使えません';
  end if;
  insert into member_pins(user_id, pin_hash) values (auth.uid(), crypt(p_pin, gen_salt('bf', 8)))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, fails = 0, locked_until = null, hard_locked = false, updated_at = now();
end $$;

create or replace function has_my_pin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from member_pins where user_id = auth.uid())
$$;

-- 照合（サーバーの Edge Function だけが呼べる）。結果：ok / ng / locked / hard
create or replace function pin_verify(p_email text, p_pin text) returns json language plpgsql security definer set search_path = public, extensions as $$
declare u uuid; r member_pins%rowtype;
begin
  select id into u from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if u is null then return json_build_object('result', 'ng'); end if;
  select * into r from member_pins where user_id = u for update;
  if not found then return json_build_object('result', 'ng'); end if;
  if r.hard_locked then return json_build_object('result', 'hard'); end if;
  if r.locked_until is not null and r.locked_until > now() then return json_build_object('result', 'locked', 'until', r.locked_until); end if;
  if r.pin_hash = crypt(coalesce(p_pin, ''), r.pin_hash) then
    update member_pins set fails = 0, locked_until = null where user_id = u;
    return json_build_object('result', 'ok');
  end if;
  update member_pins set fails = fails + 1,
    locked_until = case when (fails + 1) % 5 = 0 then now() + interval '15 minutes' else locked_until end,
    hard_locked = (fails + 1) >= 10
  where user_id = u returning * into r;
  if r.hard_locked then return json_build_object('result', 'hard'); end if;
  if r.locked_until is not null and r.locked_until > now() then return json_build_object('result', 'locked', 'until', r.locked_until); end if;
  return json_build_object('result', 'ng');
end $$;

do $$ begin
  revoke all on function public.set_my_pin(text) from public, anon;
  grant execute on function public.set_my_pin(text) to authenticated;
  revoke all on function public.has_my_pin() from public, anon;
  grant execute on function public.has_my_pin() to authenticated;
  revoke all on function public.pin_verify(text, text) from public, anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.pin_verify(text, text) to service_role;
  end if;
end $$;

-- ============================================================
-- 10h. 応援と応援pt
--   ・応援は無料（押すだけ）と、応援pt（500〜10,000pt、500pt単位）を添えるものがある
--   ・ptは系列店で買う（アプリ内での支払いはない）。系列店の飲食にだけ使え、現金には替えられない
--   ・有効期限は買った日から6か月。人に送っても期限は延びない（買ったときの期限を引き継ぐ）
--   ・ptの表は直接は読めない。残高・送る・売る・使うは、すべて下の関数を通す
-- ============================================================
alter table members add column if not exists pt_frozen boolean not null default false;

create table if not exists pt_lots (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references members(user_id) on delete cascade,
  team_id uuid references teams(id),
  amount int not null check (amount > 0),
  remaining int not null check (remaining >= 0),
  purchased_at timestamptz not null default now(),
  expires_at timestamptz not null,
  source text not null check (source in ('purchase', 'cheer')),
  store_id uuid references stores(id),
  sold_by uuid,
  from_lot uuid references pt_lots(id),
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((member_id is null) <> (team_id is null))
);
create index if not exists ix_pt_lots_member on pt_lots(member_id) where remaining > 0;
create index if not exists ix_pt_lots_team on pt_lots(team_id) where remaining > 0;

create table if not exists cheers (
  id uuid primary key default gen_random_uuid(),
  from_member uuid not null references members(user_id) on delete cascade,
  anonymous boolean not null default false,
  to_member uuid references members(user_id) on delete cascade,
  to_team uuid references teams(id),
  pt int not null default 0 check (pt >= 0),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  check ((to_member is null) <> (to_team is null))
);
create index if not exists ix_cheers_to_member on cheers(to_member, created_at desc);
create index if not exists ix_cheers_to_team on cheers(to_team, created_at desc);

create table if not exists pt_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('purchase', 'cheer_out', 'cheer_in', 'use', 'freeze', 'unfreeze')),
  member_id uuid,
  team_id uuid,
  amount int not null default 0,
  store_id uuid,
  by_member uuid,
  cheer_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists ix_pt_events_member on pt_events(member_id, created_at desc);

alter table pt_lots enable row level security;
alter table cheers enable row level security;
alter table pt_events enable row level security;
revoke all on pt_lots, cheers, pt_events from anon, authenticated;

-- 残高（期限内・取り消していないものの合計）と、いちばん早い期限
create or replace function pt_balance_of(m uuid, t uuid) returns table (balance int, next_expiry timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(remaining), 0)::int, min(expires_at)
  from pt_lots where remaining > 0 and voided_at is null and expires_at > now()
    and ((m is not null and member_id = m) or (t is not null and team_id = t))
$$;

-- 期限の早いものから引く。足りなければエラー。引いた分（期限ごと）を返す
create or replace function pt_take(m uuid, t uuid, amt int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l pt_lots; need int := amt; take int; res jsonb := '[]'::jsonb; bal int;
begin
  select balance into bal from pt_balance_of(m, t);
  if bal < amt then raise exception 'ptが足りません（残り %pt）', bal; end if;
  for l in select * from pt_lots where remaining > 0 and voided_at is null and expires_at > now()
      and ((m is not null and member_id = m) or (t is not null and team_id = t))
      order by expires_at, created_at for update loop
    exit when need <= 0;
    take := least(l.remaining, need);
    update pt_lots set remaining = remaining - take where id = l.id;
    res := res || jsonb_build_array(jsonb_build_object('lot', l.id, 'amount', take, 'expires_at', l.expires_at));
    need := need - take;
  end loop;
  return res;
end $$;

-- 自分のpt（チームの代表は、チームのptも）
create or replace function my_pt() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me members; b record; tb record; res jsonb;
begin
  select * into me from members where user_id = auth.uid() and status = 'active';
  if me.user_id is null then raise exception 'ログインしてください'; end if;
  select * into b from pt_balance_of(me.user_id, null);
  res := jsonb_build_object('balance', b.balance, 'next_expiry', b.next_expiry, 'frozen', me.pt_frozen,
    'lots', coalesce((select jsonb_agg(jsonb_build_object('remaining', remaining, 'expires_at', expires_at, 'source', source) order by expires_at)
      from pt_lots where member_id = me.user_id and remaining > 0 and voided_at is null and expires_at > now()), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e order by e.created_at desc) from (
      select ev.kind, ev.amount, ev.created_at, s.name as store_name from pt_events ev left join stores s on s.id = ev.store_id
      where ev.member_id = me.user_id order by ev.created_at desc limit 30) e), '[]'::jsonb));
  if me.team_id is not null and (me.is_team_leader or me.is_admin) then
    select * into tb from pt_balance_of(null, me.team_id);
    res := res || jsonb_build_object('team', jsonb_build_object('balance', tb.balance, 'next_expiry', tb.next_expiry));
  end if;
  return res;
end $$;

-- 応援できる相手（チームと選手）。選手名を非公開にしているチームの選手は、同じチームの人と管理者にだけ出す
create or replace function cheer_targets() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name) order by t.sort, t.name)
      from teams t where t.active), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.name, 'kana', m.kana, 'team_id', m.team_id, 'team_name', t.name) order by t.sort, m.kana, m.name)
      from members m join teams t on t.id = m.team_id
      where m.status = 'active' and m.position_type in ('player', 'ob') and t.active and m.user_id <> auth.uid()
        and (not t.hide_players or m.team_id = me_team() or me_is_admin())), '[]'::jsonb))
  where me_active()
$$;

-- 応援を送る（p_pt = 0 なら無料の応援）
create or replace function send_cheer(p_to_member uuid, p_to_team uuid, p_pt int, p_anonymous boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare me members; tm members; tt teams; cid uuid; piece jsonb; pt int := coalesce(p_pt, 0);
begin
  select * into me from members where user_id = auth.uid() and status = 'active';
  if me.user_id is null then raise exception 'ログインしてください'; end if;
  if (p_to_member is null) = (p_to_team is null) then raise exception '応援する相手を1つ選んでください'; end if;
  if p_to_member is not null then
    select * into tm from members where user_id = p_to_member and status = 'active' and position_type in ('player', 'ob');
    if tm.user_id is null then raise exception 'その選手には応援を送れません'; end if;
    if tm.user_id = me.user_id then raise exception '自分には応援を送れません'; end if;
    select * into tt from teams where id = tm.team_id;
    if tt.hide_players and not (tm.team_id = me.team_id or me.is_admin) then raise exception 'その選手には応援を送れません'; end if;
  else
    select * into tt from teams where id = p_to_team and active;
    if tt.id is null then raise exception 'そのチームには応援を送れません'; end if;
  end if;
  if pt <> 0 then
    if pt < 500 or pt > 10000 or pt % 500 <> 0 then raise exception '応援ptは500〜10,000ptの間で、500pt単位で選んでください'; end if;
    if me.pt_frozen then raise exception 'このアカウントのptは利用を止めています。LUMOSの管理者に連絡してください'; end if;
    if tm.user_id is not null and tm.pt_frozen then raise exception 'その選手は、いまptを受け取れません'; end if;
  end if;
  insert into cheers (from_member, anonymous, to_member, to_team, pt) values (me.user_id, coalesce(p_anonymous, false), p_to_member, p_to_team, pt) returning id into cid;
  if pt > 0 then
    for piece in select * from jsonb_array_elements(pt_take(me.user_id, null, pt)) loop
      insert into pt_lots (member_id, team_id, amount, remaining, purchased_at, expires_at, source, from_lot)
      select p_to_member, p_to_team, (piece->>'amount')::int, (piece->>'amount')::int, l.purchased_at, (piece->>'expires_at')::timestamptz, 'cheer', l.id
      from pt_lots l where l.id = (piece->>'lot')::uuid;
    end loop;
    insert into pt_events (kind, member_id, amount, by_member, cheer_id) values ('cheer_out', me.user_id, pt, me.user_id, cid);
    insert into pt_events (kind, member_id, team_id, amount, by_member, cheer_id) values ('cheer_in', p_to_member, p_to_team, pt, me.user_id, cid);
  end if;
  return cid;
end $$;

-- 届いた応援（自分あて＋チームあて）。匿名の応援は名前を返さない
create or replace function cheers_inbox() returns table (id uuid, from_name text, to_kind text, pt int, created_at timestamptz, seen boolean)
language sql stable security definer set search_path = public as $$
  select c.id, case when c.anonymous then null else f.name end, case when c.to_member is not null then 'me' else 'team' end,
    c.pt, c.created_at, c.seen_at is not null
  from cheers c join members f on f.user_id = c.from_member
  where me_active() and (c.to_member = auth.uid() or (c.to_team is not null and c.to_team = me_team()))
  order by c.created_at desc limit 100
$$;
-- 自分が送った応援
create or replace function cheers_sent() returns table (id uuid, to_name text, pt int, anonymous boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(m.name, t.name), c.pt, c.anonymous, c.created_at
  from cheers c left join members m on m.user_id = c.to_member left join teams t on t.id = c.to_team
  where c.from_member = auth.uid() order by c.created_at desc limit 50
$$;
create or replace function cheers_mark_seen() returns void language sql security definer set search_path = public as $$
  update cheers set seen_at = now() where seen_at is null
    and (to_member = auth.uid() or (to_team is not null and to_team = me_team() and me_is_leader()))
$$;

-- お店：会員番号でptを確認する
create or replace function pt_lookup(p_member_no int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members; b record; tb record; res jsonb;
begin
  if not (me_is_admin() or me_staff_store() is not null) then raise exception 'お店のスタッフのみ使えます'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  select * into b from pt_balance_of(m.user_id, null);
  res := jsonb_build_object('user_id', m.user_id, 'member_no', m.member_no, 'name', m.name, 'balance', b.balance, 'next_expiry', b.next_expiry, 'frozen', m.pt_frozen,
    'team_name', (select name from teams where id = m.team_id), 'is_leader', m.is_team_leader);
  if m.team_id is not null and m.is_team_leader then
    select * into tb from pt_balance_of(null, m.team_id);
    res := res || jsonb_build_object('team_balance', tb.balance, 'team_next_expiry', tb.next_expiry);
  end if;
  return res;
end $$;

-- お店：ptを販売する（代金はお店のレジで受け取る）。期限は買った日から6か月
create or replace function pt_sell(p_member_no int, p_store uuid, p_amount int) returns int
language plpgsql security definer set search_path = public as $$
declare m members; b int;
begin
  if not (me_is_admin() or coalesce(me_staff_store() = p_store, false)) then raise exception 'この店のスタッフのみ販売できます'; end if;
  if p_amount is null or p_amount < 500 or p_amount > 10000 or p_amount % 500 <> 0 then raise exception '販売するptは500〜10,000ptの間で、500pt単位で選んでください'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  if m.pt_frozen then raise exception 'この会員のptは利用を止めています'; end if;
  insert into pt_lots (member_id, amount, remaining, purchased_at, expires_at, source, store_id, sold_by)
  values (m.user_id, p_amount, p_amount, now(), now() + interval '6 months', 'purchase', p_store, auth.uid());
  insert into pt_events (kind, member_id, amount, store_id, by_member) values ('purchase', m.user_id, p_amount, p_store, auth.uid());
  select balance into b from pt_balance_of(m.user_id, null);
  return b;
end $$;

-- お店：ptを使う（飲食の代金に）。p_team = true なら、代表が持つチームのptから
create or replace function pt_use(p_member_no int, p_store uuid, p_amount int, p_team boolean) returns int
language plpgsql security definer set search_path = public as $$
declare m members; b int;
begin
  if not (me_is_admin() or coalesce(me_staff_store() = p_store, false)) then raise exception 'この店のスタッフのみ使用済みにできます'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '使うptを入力してください'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  if m.pt_frozen then raise exception 'この会員のptは利用を止めています'; end if;
  if coalesce(p_team, false) then
    if not m.is_team_leader or m.team_id is null then raise exception 'チームのptを使えるのは、チームの代表だけです'; end if;
    perform pt_take(null, m.team_id, p_amount);
    insert into pt_events (kind, member_id, team_id, amount, store_id, by_member) values ('use', m.user_id, m.team_id, p_amount, p_store, auth.uid());
    select balance into b from pt_balance_of(null, m.team_id);
  else
    perform pt_take(m.user_id, null, p_amount);
    insert into pt_events (kind, member_id, amount, store_id, by_member) values ('use', m.user_id, p_amount, p_store, auth.uid());
    select balance into b from pt_balance_of(m.user_id, null);
  end if;
  return b;
end $$;

-- 管理者：ptの利用を止める・戻す（転売などが分かったとき）
create or replace function pt_set_frozen(p_member uuid, p_frozen boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not me_is_admin() then raise exception 'LUMOSの管理者のみ変更できます'; end if;
  update members set pt_frozen = coalesce(p_frozen, false) where user_id = p_member;
  insert into pt_events (kind, member_id, by_member) values (case when p_frozen then 'freeze' else 'unfreeze' end, p_member, auth.uid());
end $$;

-- 管理者：ptの動き（販売・応援・利用）の一覧
create or replace function pt_admin_events(p_limit int default 200) returns table (kind text, amount int, member_name text, team_name text, store_name text, by_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.kind, e.amount, m.name, t.name, s.name, b.name, e.created_at
  from pt_events e left join members m on m.user_id = e.member_id left join teams t on t.id = e.team_id
    left join stores s on s.id = e.store_id left join members b on b.user_id = e.by_member
  where me_is_admin() order by e.created_at desc limit least(coalesce(p_limit, 200), 1000)
$$;

do $$
declare f text;
begin
  foreach f in array array['my_pt()', 'cheer_targets()', 'send_cheer(uuid, uuid, integer, boolean)', 'cheers_inbox()', 'cheers_sent()', 'cheers_mark_seen()',
    'pt_lookup(integer)', 'pt_sell(integer, uuid, integer)', 'pt_use(integer, uuid, integer, boolean)', 'pt_set_frozen(uuid, boolean)', 'pt_admin_events(integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['pt_balance_of(uuid, uuid)', 'pt_take(uuid, uuid, integer)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- ============================================================
-- 10i. 応援のコメント・公開/非公開、応援ptの使う/使わない、利用規約の同意
-- ============================================================

-- 応援ptを使うかどうか。app_settings の pt_enabled が 'true' のときだけ使える（本番は確認が終わるまで使わない）
create or replace function pt_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true' from app_settings where key = 'pt_enabled'), false)
$$;

-- 応援のコメント（100文字まで）と、公開/非公開（送る人が選ぶ。選手名を非公開にしているチームの選手あては公開しない）
alter table cheers add column if not exists message text;
alter table cheers add column if not exists is_public boolean not null default false;
do $$ begin
  alter table cheers add constraint cheers_message_len check (message is null or char_length(message) <= 100);
exception when duplicate_object then null; end $$;
create index if not exists ix_cheers_public on cheers(created_at desc) where is_public;

-- 利用規約の同意（版と日時）
alter table members add column if not exists terms_version text;
alter table members add column if not exists terms_agreed_at timestamptz;

create or replace function agree_terms(p_version text) returns void language sql security definer set search_path = public as $$
  update members set terms_version = left(p_version, 40), terms_agreed_at = now() where user_id = auth.uid()
$$;

create or replace function my_pt() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me members; b record; tb record; res jsonb;
begin
  select * into me from members where user_id = auth.uid() and status = 'active';
  if me.user_id is null then raise exception 'ログインしてください'; end if;
  if not pt_on() then return jsonb_build_object('enabled', false, 'balance', 0); end if;
  select * into b from pt_balance_of(me.user_id, null);
  res := jsonb_build_object('enabled', true, 'balance', b.balance, 'next_expiry', b.next_expiry, 'frozen', me.pt_frozen,
    'lots', coalesce((select jsonb_agg(jsonb_build_object('remaining', remaining, 'expires_at', expires_at, 'source', source) order by expires_at)
      from pt_lots where member_id = me.user_id and remaining > 0 and voided_at is null and expires_at > now()), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e order by e.created_at desc) from (
      select ev.kind, ev.amount, ev.created_at, s.name as store_name from pt_events ev left join stores s on s.id = ev.store_id
      where ev.member_id = me.user_id order by ev.created_at desc limit 30) e), '[]'::jsonb));
  if me.team_id is not null and (me.is_team_leader or me.is_admin) then
    select * into tb from pt_balance_of(null, me.team_id);
    res := res || jsonb_build_object('team', jsonb_build_object('balance', tb.balance, 'next_expiry', tb.next_expiry));
  end if;
  return res;
end $$;

-- 応援を送る（コメント・公開/非公開つき）
create or replace function cheer_send(p_to_member uuid, p_to_team uuid, p_pt int, p_anonymous boolean, p_message text, p_public boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare me members; tm members; tt teams; cid uuid; piece jsonb; pt int := coalesce(p_pt, 0);
  msg text := nullif(btrim(coalesce(p_message, '')), ''); pub boolean := coalesce(p_public, false);
begin
  select * into me from members where user_id = auth.uid() and status = 'active';
  if me.user_id is null then raise exception 'ログインしてください'; end if;
  if (p_to_member is null) = (p_to_team is null) then raise exception '応援する相手を1つ選んでください'; end if;
  if msg is not null and char_length(msg) > 100 then raise exception 'コメントは100文字までです'; end if;
  if p_to_member is not null then
    select * into tm from members where user_id = p_to_member and status = 'active' and position_type in ('player', 'ob');
    if tm.user_id is null then raise exception 'その選手には応援を送れません'; end if;
    if tm.user_id = me.user_id then raise exception '自分には応援を送れません'; end if;
    select * into tt from teams where id = tm.team_id;
    if tt.hide_players and not (tm.team_id = me.team_id or me.is_admin) then raise exception 'その選手には応援を送れません'; end if;
    if tt.hide_players then pub := false; end if;  -- 選手名を非公開にしているチームの選手あては公開しない
  else
    select * into tt from teams where id = p_to_team and active;
    if tt.id is null then raise exception 'そのチームには応援を送れません'; end if;
  end if;
  if pt <> 0 then
    if not pt_on() then raise exception '応援ptは、まだ使えません'; end if;
    if pt < 500 or pt > 10000 or pt % 500 <> 0 then raise exception '応援ptは500〜10,000ptの間で、500pt単位で選んでください'; end if;
    if me.pt_frozen then raise exception 'このアカウントのptは利用を止めています。LUMOSの管理者に連絡してください'; end if;
    if tm.user_id is not null and tm.pt_frozen then raise exception 'その選手は、いまptを受け取れません'; end if;
  end if;
  insert into cheers (from_member, anonymous, to_member, to_team, pt, message, is_public)
  values (me.user_id, coalesce(p_anonymous, false), p_to_member, p_to_team, pt, msg, pub) returning id into cid;
  if pt > 0 then
    for piece in select * from jsonb_array_elements(pt_take(me.user_id, null, pt)) loop
      insert into pt_lots (member_id, team_id, amount, remaining, purchased_at, expires_at, source, from_lot)
      select p_to_member, p_to_team, (piece->>'amount')::int, (piece->>'amount')::int, l.purchased_at, (piece->>'expires_at')::timestamptz, 'cheer', l.id
      from pt_lots l where l.id = (piece->>'lot')::uuid;
    end loop;
    insert into pt_events (kind, member_id, amount, by_member, cheer_id) values ('cheer_out', me.user_id, pt, me.user_id, cid);
    insert into pt_events (kind, member_id, team_id, amount, by_member, cheer_id) values ('cheer_in', p_to_member, p_to_team, pt, me.user_id, cid);
  end if;
  return cid;
end $$;

-- 届いた応援（自分あて・チームあて）
create or replace function cheer_inbox() returns table (id uuid, from_name text, to_kind text, pt int, message text, is_public boolean, created_at timestamptz, seen boolean)
language sql stable security definer set search_path = public as $$
  select c.id, case when c.anonymous then null else f.name end, case when c.to_member is not null then 'me' else 'team' end,
    c.pt, c.message, c.is_public, c.created_at, c.seen_at is not null
  from cheers c join members f on f.user_id = c.from_member
  where me_active() and (c.to_member = auth.uid() or (c.to_team is not null and c.to_team = me_team()))
  order by c.created_at desc limit 100
$$;

-- 公開の応援（ログインした会員が見られる）。p_team を入れると、そのチームとチームの選手あてだけ
create or replace function cheers_public(p_team uuid default null, p_limit int default 30)
returns table (id uuid, from_name text, to_name text, to_kind text, team_id uuid, team_name text, message text, created_at timestamptz, can_hide boolean)
language sql stable security definer set search_path = public as $$
  select c.id, case when c.anonymous then null else f.name end, coalesce(m.name, t.name), case when c.to_member is not null then 'player' else 'team' end,
    t.id, t.name, c.message, c.created_at,
    (c.from_member = auth.uid() or c.to_member = auth.uid() or (c.to_team is not null and c.to_team = me_team() and me_is_leader()) or me_is_admin())
  from cheers c join members f on f.user_id = c.from_member
    left join members m on m.user_id = c.to_member
    join teams t on t.id = coalesce(c.to_team, m.team_id)
  where me_active() and c.is_public and t.active
    and (c.to_member is null or not t.hide_players or t.id = me_team() or me_is_admin())
    and (p_team is null or t.id = p_team)
  order by c.created_at desc limit least(coalesce(p_limit, 30), 100)
$$;

-- 公開をやめる（送った人・受け取った人（チームあては代表）・LUMOSの管理者）
create or replace function cheer_hide(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update cheers c set is_public = false where c.id = p_id
    and (c.from_member = auth.uid() or c.to_member = auth.uid() or (c.to_team is not null and c.to_team = me_team() and me_is_leader()) or me_is_admin());
  if not found then raise exception 'この応援の公開はやめられません'; end if;
end $$;

create or replace function pt_lookup(p_member_no int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members; b record; tb record; res jsonb;
begin
  if not pt_on() then raise exception '応援ptは、まだ使えません'; end if;
  if not (me_is_admin() or me_staff_store() is not null) then raise exception 'お店のスタッフのみ使えます'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  select * into b from pt_balance_of(m.user_id, null);
  res := jsonb_build_object('user_id', m.user_id, 'member_no', m.member_no, 'name', m.name, 'balance', b.balance, 'next_expiry', b.next_expiry, 'frozen', m.pt_frozen,
    'team_name', (select name from teams where id = m.team_id), 'is_leader', m.is_team_leader);
  if m.team_id is not null and m.is_team_leader then
    select * into tb from pt_balance_of(null, m.team_id);
    res := res || jsonb_build_object('team_balance', tb.balance, 'team_next_expiry', tb.next_expiry);
  end if;
  return res;
end $$;

create or replace function pt_sell(p_member_no int, p_store uuid, p_amount int) returns int
language plpgsql security definer set search_path = public as $$
declare m members; b int;
begin
  if not pt_on() then raise exception '応援ptは、まだ使えません'; end if;
  if not (me_is_admin() or coalesce(me_staff_store() = p_store, false)) then raise exception 'この店のスタッフのみ販売できます'; end if;
  if p_amount is null or p_amount < 500 or p_amount > 10000 or p_amount % 500 <> 0 then raise exception '販売するptは500〜10,000ptの間で、500pt単位で選んでください'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  if m.pt_frozen then raise exception 'この会員のptは利用を止めています'; end if;
  insert into pt_lots (member_id, amount, remaining, purchased_at, expires_at, source, store_id, sold_by)
  values (m.user_id, p_amount, p_amount, now(), now() + interval '6 months', 'purchase', p_store, auth.uid());
  insert into pt_events (kind, member_id, amount, store_id, by_member) values ('purchase', m.user_id, p_amount, p_store, auth.uid());
  select balance into b from pt_balance_of(m.user_id, null);
  return b;
end $$;

create or replace function pt_use(p_member_no int, p_store uuid, p_amount int, p_team boolean) returns int
language plpgsql security definer set search_path = public as $$
declare m members; b int;
begin
  if not pt_on() then raise exception '応援ptは、まだ使えません'; end if;
  if not (me_is_admin() or coalesce(me_staff_store() = p_store, false)) then raise exception 'この店のスタッフのみ使用済みにできます'; end if;
  if p_amount is null or p_amount <= 0 then raise exception '使うptを入力してください'; end if;
  select * into m from members where member_no = p_member_no and status = 'active';
  if m.user_id is null then raise exception 'その会員番号の会員は見つかりません'; end if;
  if m.pt_frozen then raise exception 'この会員のptは利用を止めています'; end if;
  if coalesce(p_team, false) then
    if not m.is_team_leader or m.team_id is null then raise exception 'チームのptを使えるのは、チームの代表だけです'; end if;
    perform pt_take(null, m.team_id, p_amount);
    insert into pt_events (kind, member_id, team_id, amount, store_id, by_member) values ('use', m.user_id, m.team_id, p_amount, p_store, auth.uid());
    select balance into b from pt_balance_of(null, m.team_id);
  else
    perform pt_take(m.user_id, null, p_amount);
    insert into pt_events (kind, member_id, amount, store_id, by_member) values ('use', m.user_id, p_amount, p_store, auth.uid());
    select balance into b from pt_balance_of(m.user_id, null);
  end if;
  return b;
end $$;

do $$
declare f text;
begin
  foreach f in array array['pt_on()', 'agree_terms(text)', 'cheer_send(uuid, uuid, integer, boolean, text, boolean)', 'cheer_inbox()',
    'cheers_public(uuid, integer)', 'cheer_hide(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- 前の版の関数（コメントなし）は使わない
  foreach f in array array['send_cheer(uuid, uuid, integer, boolean)', 'cheers_inbox()'] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke all on function public.%s from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

-- 応援できる相手。public_ok：公開で送れるか（選手名を非公開にしているチームの選手は公開できない）
create or replace function cheer_targets() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'short_name', t.short_name, 'public_ok', true) order by t.sort, t.name)
      from teams t where t.active), '[]'::jsonb),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.name, 'kana', m.kana, 'team_id', m.team_id, 'team_name', t.name, 'public_ok', not t.hide_players) order by t.sort, m.kana, m.name)
      from members m join teams t on t.id = m.team_id
      where m.status = 'active' and m.position_type in ('player', 'ob') and t.active and m.user_id <> auth.uid()
        and (not t.hide_players or m.team_id = me_team() or me_is_admin())), '[]'::jsonb))
  where me_active()
$$;
