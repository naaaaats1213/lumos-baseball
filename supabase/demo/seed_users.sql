-- デモの3人（選手A・応援者B・店舗担当者C）
do $$
declare u record;
begin
  for u in select * from (values
    ('a0000000-0000-4000-8000-00000000000a'::uuid, 'player-a@demo.lumos-baseball.example'),
    ('b0000000-0000-4000-8000-00000000000b'::uuid, 'supporter-b@demo.lumos-baseball.example'),
    ('c0000000-0000-4000-8000-00000000000c'::uuid, 'store-c@demo.lumos-baseball.example')) as v(id, email)
  loop
    if to_regclass('auth.identities') is not null then
      execute $q$insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
        values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '') on conflict (id) do nothing$q$ using u.id, u.email;
      execute $q$insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        select gen_random_uuid(), $1, $1::text, jsonb_build_object('sub', $1::text, 'email', $2, 'email_verified', true), 'email', now(), now(), now()
        where not exists (select 1 from auth.identities where user_id = $1)$q$ using u.id, u.email;
    else
      insert into auth.users (id, email) values (u.id, u.email) on conflict do nothing;
    end if;
  end loop;
end $$;
insert into members (user_id, email, name, kana, team_id, position_type, is_team_leader, status) values
 ('a0000000-0000-4000-8000-00000000000a', 'player-a@demo.lumos-baseball.example', '野球 一郎', 'ヤキュウ イチロウ', 'd0000000-0000-4000-8000-000000000001', 'player', true, 'active'),
 ('b0000000-0000-4000-8000-00000000000b', 'supporter-b@demo.lumos-baseball.example', '応援 花子', 'オウエン ハナコ', 'd0000000-0000-4000-8000-000000000001', 'supporter', false, 'active')
on conflict (user_id) do nothing;
insert into members (user_id, email, name, kana, position_type, staff_store_id, status)
select 'c0000000-0000-4000-8000-00000000000c', 'store-c@demo.lumos-baseball.example', '店舗 三郎', 'テンポ サブロウ', 'staff', id, 'active' from stores where name = 'BAR LUMOS'
on conflict (user_id) do nothing;
insert into member_pins (user_id, pin_hash)
select id, extensions.crypt('2580', extensions.gen_salt('bf', 8)) from auth.users where email like '%@demo.lumos-baseball.example'
on conflict (user_id) do nothing;
