-- 権限のテスト（ローカルの PostgreSQL で、Supabase の auth を模した状態で実行する）
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant usage on schema public to authenticated;
alter default privileges in schema public grant all on tables to authenticated;
alter default privileges in schema public grant all on sequences to authenticated;
\i schema.sql
\set ON_ERROR_STOP 0
-- users: A=admin(1st), B=team1 player, C=team2 player, D=team1 supporter, S=staff
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x'),('00000000-0000-0000-0000-00000000000b','b@x'),('00000000-0000-0000-0000-00000000000c','c@x'),('00000000-0000-0000-0000-00000000000d','d@x'),('00000000-0000-0000-0000-00000000000e','s@x');
insert into teams (id,name) values ('11111111-1111-1111-1111-111111111111','三和酒類株式会社'),('22222222-2222-2222-2222-222222222222','大分クラブ');
set role authenticated;
set request.uid='00000000-0000-0000-0000-00000000000a'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'a@x','管理者',null,'supporter');
set request.uid='00000000-0000-0000-0000-00000000000b'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'b@x','永松','11111111-1111-1111-1111-111111111111','player');
set request.uid='00000000-0000-0000-0000-00000000000c'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'c@x','相手','22222222-2222-2222-2222-222222222222','player');
set request.uid='00000000-0000-0000-0000-00000000000d'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'d@x','応援','11111111-1111-1111-1111-111111111111','supporter');
set request.uid='00000000-0000-0000-0000-00000000000e'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'s@x','店員',null,'supporter');
reset role; set request.uid=''; update members set is_admin=true where email='a@x'; set role authenticated;
\echo '--- B tries to make himself admin (should be blocked silently)'
set request.uid='00000000-0000-0000-0000-00000000000b'; update members set is_admin=true, is_team_leader=true where user_id=auth.uid();
reset role; select name,is_admin,is_team_leader,member_no from members order by member_no; set role authenticated;
\echo '--- admin sets B leader, E staff'
set request.uid='00000000-0000-0000-0000-00000000000a';
update members set is_team_leader=true where name='永松';
update members set staff_store_id=(select id from stores where name='BAR LUMOS') where name='店員';
\echo '--- B writes a game (private) and a play'
set request.uid='00000000-0000-0000-0000-00000000000b';
insert into team_records(id,team_id,tbl,data) values ('g1','11111111-1111-1111-1111-111111111111','games','{"date":"2026-12-20"}');
insert into team_records(id,team_id,tbl,data,game_id) values ('p1','11111111-1111-1111-1111-111111111111','plays','{"seq":1}','g1');
\echo '--- B writes to team2 (should fail)'
insert into team_records(id,team_id,tbl,data) values ('x1','22222222-2222-2222-2222-222222222222','games','{}');
\echo '--- D supporter writes (should fail)'
set request.uid='00000000-0000-0000-0000-00000000000d';
insert into team_records(id,team_id,tbl,data) values ('x2','11111111-1111-1111-1111-111111111111','games','{}');
\echo '--- C sees team1 records? (expect 0)'
set request.uid='00000000-0000-0000-0000-00000000000c'; select count(*) from team_records where team_id='11111111-1111-1111-1111-111111111111';
\echo '--- B publishes game'
set request.uid='00000000-0000-0000-0000-00000000000b'; select hide_scores from set_team_privacy('11111111-1111-1111-1111-111111111111', false, true);
set request.uid='00000000-0000-0000-0000-00000000000c'; select id,tbl from team_records where team_id='11111111-1111-1111-1111-111111111111' order by id;
\echo '--- rule + lock + issue'
set request.uid='00000000-0000-0000-0000-00000000000a';
insert into coupon_rules(name,trigger_kind,recipients,benefit,valid_days) values ('勝利クーポン','win','played','1杯無料',30),('本塁打クーポン','hr','achiever','おつまみ1品',30),('応援クーポン','win','supporters','1杯無料',30);
set request.uid='00000000-0000-0000-0000-00000000000b';
select issue_game_coupons('g1','{}'::jsonb);
update team_records set data=data||'{"locked":"1"}' where id='g1';
select issue_game_coupons('g1','{"result":"win","our":5,"opp":2,"played":["00000000-0000-0000-0000-00000000000b"],"stats":{"00000000-0000-0000-0000-00000000000b":{"hr":1}}}');
select issue_game_coupons('g1','{"result":"win","our":5,"opp":2,"played":["00000000-0000-0000-0000-00000000000b"],"stats":{"00000000-0000-0000-0000-00000000000b":{"hr":1}}}');
\echo '--- C (not leader) tries issuing / non-leader edit locked'
set request.uid='00000000-0000-0000-0000-00000000000c'; select issue_game_coupons('g1','{"result":"win"}');
\echo '--- B coupons'
set request.uid='00000000-0000-0000-0000-00000000000b'; select title,reason,benefit from coupons order by title;
\echo '--- D coupons'
set request.uid='00000000-0000-0000-0000-00000000000d'; select title from coupons;
\echo '--- B tries to use own coupon (fail), staff uses'
set request.uid='00000000-0000-0000-0000-00000000000b'; select use_coupon((select id from coupons where title='勝利クーポン' limit 1),(select id from stores where name='BAR LUMOS'));
set request.uid='00000000-0000-0000-0000-00000000000e'; select used_at is not null from use_coupon((select id from coupons where title='勝利クーポン' limit 1),(select id from stores where name='BAR LUMOS'));
select use_coupon((select id from coupons where title='勝利クーポン' limit 1),(select id from stores where name='BAR LUMOS'));
\echo '--- B direct insert coupon (fail)'
set request.uid='00000000-0000-0000-0000-00000000000b'; insert into coupons(member_id,title,benefit) values (auth.uid(),'偽','x');
reset role; insert into auth.users values ('00000000-0000-0000-0000-00000000000f','f@x');
set role authenticated; set request.uid='00000000-0000-0000-0000-00000000000f';
insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'f@x','一般選手','11111111-1111-1111-1111-111111111111','player');
\echo '--- F edits play of locked game (fail)'
update team_records set data='{"seq":9}' where id='p1';
\echo '--- F adds new event (ok)'
insert into team_records(id,team_id,tbl,data) values ('e1','11111111-1111-1111-1111-111111111111','events','{"title":"練習"}');
\echo '--- B (leader) edits locked play (ok)'
set request.uid='00000000-0000-0000-0000-00000000000b'; update team_records set data='{"seq":2}' where id='p1';
\echo '--- C (other team) sees event e1 (expect 0) and public p1 (1)'
set request.uid='00000000-0000-0000-0000-00000000000c'; select id from team_records order by id;
