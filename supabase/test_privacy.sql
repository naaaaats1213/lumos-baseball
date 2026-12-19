insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x'),('00000000-0000-0000-0000-00000000000b','b@x'),('00000000-0000-0000-0000-00000000000c','c@x'),('00000000-0000-0000-0000-00000000000d','d@x');
insert into teams (id,name) values ('11111111-1111-1111-1111-111111111111','三和酒類株式会社'),('22222222-2222-2222-2222-222222222222','大分クラブ');
set role authenticated;
set request.uid='00000000-0000-0000-0000-00000000000a'; insert into members(user_id,email,name,position_type) values (auth.uid(),'a@x','管理者','supporter');
set request.uid='00000000-0000-0000-0000-00000000000b'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'b@x','永松','11111111-1111-1111-1111-111111111111','player');
set request.uid='00000000-0000-0000-0000-00000000000c'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'c@x','相手','22222222-2222-2222-2222-222222222222','player');
set request.uid='00000000-0000-0000-0000-00000000000d'; insert into members(user_id,email,name,team_id,position_type) values (auth.uid(),'d@x','相手2','22222222-2222-2222-2222-222222222222','player');
reset role; set request.uid=''; update members set is_admin=true where email='a@x'; update members set is_team_leader=true where email in ('b@x'); set role authenticated;
set request.uid='00000000-0000-0000-0000-00000000000b';
select jsonb_array_length(apply_batch('11111111-1111-1111-1111-111111111111','[{"op":"create","table":"games","id":"g1","data":{}},{"op":"create","table":"plays","data":{"game_id":"g1"}},{"op":"create","table":"lineup_entries","data":{"game_id":"g1","player_id":"pl1","name_snapshot":"永松","number_snapshot":"9"}},{"op":"create","table":"players","id":"pl1","data":{"name":"永松"}},{"op":"create","table":"events","id":"e1","data":{}}]'));
\echo '--- default: other team sees nothing (0)'
set request.uid='00000000-0000-0000-0000-00000000000c'; select count(*) from team_records where team_id='11111111-1111-1111-1111-111111111111';
\echo '--- admin sees all 4'
set request.uid='00000000-0000-0000-0000-00000000000a'; select count(*) from team_records;
\echo '--- C (not leader of team1) tries to change team1 privacy (fail)'
set request.uid='00000000-0000-0000-0000-00000000000c'; select set_team_privacy('11111111-1111-1111-1111-111111111111', false, false);
\echo '--- B opens scores only'
set request.uid='00000000-0000-0000-0000-00000000000b'; select hide_scores, hide_players from set_team_privacy('11111111-1111-1111-1111-111111111111', false, true);
set request.uid='00000000-0000-0000-0000-00000000000c'; select tbl, data from team_shared_records('11111111-1111-1111-1111-111111111111') order by tbl;
\echo '--- B opens players too'
set request.uid='00000000-0000-0000-0000-00000000000b'; select hide_players from set_team_privacy('11111111-1111-1111-1111-111111111111', false, false);
set request.uid='00000000-0000-0000-0000-00000000000c'; select tbl, data from team_shared_records('11111111-1111-1111-1111-111111111111') order by tbl;
\echo '--- B tries direct teams update (fail silently 0 rows)'
set request.uid='00000000-0000-0000-0000-00000000000b'; update teams set name='x' where id='11111111-1111-1111-1111-111111111111';
