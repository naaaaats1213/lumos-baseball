-- デモだけ：応援ptを使う設定にし、毎日の戻し（0:05）で応援の例（ひとこと・公開）・ptの例・利用規約の同意を戻す
-- pg_cron の lumos-demo-reset から demo_reset() のあとに呼ぶ
create or replace function demo_reset_pt() returns void language plpgsql security definer set search_path = public as $$
declare st uuid; p timestamptz := now() - interval '6 days'; e timestamptz := now() - interval '6 days' + interval '6 months';
  a uuid := 'a0000000-0000-4000-8000-00000000000a'; b uuid := 'b0000000-0000-4000-8000-00000000000b'; c uuid := 'c0000000-0000-4000-8000-00000000000c';
  tm uuid := 'd0000000-0000-4000-8000-000000000001'; l1 uuid := 'f1000000-0000-4000-8000-000000000001';
  c1 uuid := 'f2000000-0000-4000-8000-000000000001'; c2 uuid := 'f2000000-0000-4000-8000-000000000002'; c3 uuid := 'f2000000-0000-4000-8000-000000000003';
begin
  select id into st from stores where name = 'BAR LUMOS';
  insert into app_settings (key, value) values ('pt_enabled', 'true') on conflict (key) do update set value = 'true';
  update members set terms_version = '2026-12-19', terms_agreed_at = now() where user_id in (a, b, c);
  delete from pt_events; delete from cheers; delete from pt_lots where from_lot is not null; delete from pt_lots;
  update members set pt_frozen = false;
  insert into pt_lots (id, member_id, amount, remaining, purchased_at, expires_at, source, store_id, sold_by, created_at) values (l1, b, 3000, 1500, p, e, 'purchase', st, c, p);
  insert into pt_lots (member_id, amount, remaining, purchased_at, expires_at, source, from_lot, created_at) values (a, 1000, 1000, p, e, 'cheer', l1, now() - interval '1 hour');
  insert into pt_lots (team_id, amount, remaining, purchased_at, expires_at, source, from_lot, created_at) values (tm, 500, 500, p, e, 'cheer', l1, now() - interval '30 minutes');
  insert into cheers (id, from_member, anonymous, to_member, to_team, pt, message, is_public, created_at) values
    (c1, b, false, a, null, 0, 'ナイスバッティング！次も期待しています', true, now() - interval '2 hours'),
    (c2, b, false, a, null, 1000, '先週のホームラン、お店で見ていました', false, now() - interval '1 hour'),
    (c3, b, true, null, tm, 500, 'チームのみなさん、がんばってください', true, now() - interval '30 minutes');
  insert into pt_events (kind, member_id, team_id, amount, store_id, by_member, cheer_id, created_at) values
    ('purchase', b, null, 3000, st, c, null, p),
    ('cheer_out', b, null, 1000, null, b, c2, now() - interval '1 hour'),
    ('cheer_in', a, null, 1000, null, b, c2, now() - interval '1 hour'),
    ('cheer_out', b, null, 500, null, b, c3, now() - interval '30 minutes'),
    ('cheer_in', null, tm, 500, null, b, c3, now() - interval '30 minutes');
end $$;
revoke all on function demo_reset_pt() from public, anon, authenticated;
