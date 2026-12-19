// LUMOS：BASELINE の画面が使う通信（/api/...）を Supabase に置き換える
// core.js の App.api を差し替えるだけで、スコア記録・集計などの画面はそのまま動く。
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;

  // BASELINE のテーブル（すべて team_records の tbl として持つ）
  const TABLES = ['venues', 'teams', 'players', 'player_numbers', 'events', 'purchases', 'budget_entries', 'collections', 'collection_pays',
    'carpools', 'guest_answers', 'polls', 'poll_options', 'attendance', 'menus', 'menu_items', 'drill_templates', 'games', 'score_requests',
    'tournaments', 'tasks', 'task_done', 'lineup_entries', 'goals', 'goal_feedback', 'plays'];
  const GAME_TABLES = new Set(['games', 'plays', 'lineup_entries', 'score_requests']);
  const DEFAULT_SETTINGS = { default_innings: '7', rsvp_deadline_days: '2', rsvp_deadline_time: '20:00', umpire_alert_days: '7',
    feat_purchase: 'dev', feat_budget: 'dev', feat_carpool: 'dev', menu_deadline_weekday: '5', menu_deadline_time: '20:00' };

  // ---------- 接続 ----------
  const cfg = window.LUMOS_CONFIG || {};
  A.sb = window.__SB_MOCK__ || (window.supabase && cfg.url && cfg.key ? window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } }) : null);
  // LUMOS の情報：ログイン中の人、会員、チーム、店舗
  A.L = { user: null, member: null, teams: [], stores: [], viewTeam: null, memberNames: {} };

  // エラーを日本語に（Supabase・ブラウザの英語のメッセージを置き換える。元の文は console に残す）
  const hasJa = (m) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(m);
  const JA = [
    [/after (\d+) seconds?/i, (m) => `安全のため、${m[1]}秒たってから、もう一度メールを送ってください。`],
    [/rate limit|too many (requests|emails)|over_email_send_rate_limit|429/i, () => 'メールを送れる回数の上限に達しました。1時間ほど待ってから、もう一度お試しください。'],
    [/signups? (are )?not allowed|user not found|otp_disabled/i, () => 'このメールアドレスは登録されていません。新規登録から進んでください。'],
    [/token has expired|invalid (otp|token)|otp_expired|email link is invalid|token.*(expired|invalid)/i, () => 'コードが違うか、有効期限が切れています。もう一度メールを送ってやり直してください。'],
    [/unable to validate email|invalid (email|format)|email address .*invalid|email_address_invalid/i, () => 'メールアドレスの形が正しくありません。'],
    [/email not confirmed/i, () => 'メールアドレスの確認が終わっていません。届いたメールのリンクを押してください。'],
    [/jwt|refresh token|session (not found|expired|missing)|auth session missing/i, () => 'ログインの有効期限が切れました。もう一度ログインしてください。'],
    [/row-level security|permission denied|not authorized|insufficient_privilege|42501/i, () => 'この操作をする権限がありません。'],
    [/duplicate key|already (exists|registered)|unique constraint|23505/i, () => 'すでに登録されています。'],
    [/violates foreign key|23503/i, () => '関連するデータが見つかりません。画面を読み込み直してください。'],
    [/violates check constraint|23514/i, () => '入力の内容が正しくありません。'],
    [/null value in column|not-null|23502/i, () => '入力されていない項目があります。'],
    [/value too long|22001/i, () => '入力が長すぎます。'],
    [/invalid input syntax|22P02|out of range/i, () => '入力の形が正しくありません。'],
    [/could not find the function|schema cache|PGRST20/i, () => 'アプリとデータベースの版が合っていません。LUMOSの管理者に連絡してください。'],
    [/failed to fetch|networkerror|network request failed|load failed|err_internet|timeout|aborted/i, () => '通信できませんでした。電波を確認して、もう一度お試しください。'],
    [/clipboard|not allowed by the user agent/i, () => 'コピーできませんでした。文字を長押しして、手でコピーしてください。'],
    [/cannot read|undefined|is not a function|typeerror|referenceerror|null/i, () => '表示の途中で問題が起きました。画面を読み込み直してください。'],
  ];
  A.jaError = (e) => {
    const m = String((e && (e.message || e.error_description || e.msg)) || e || '').trim();
    const code = String((e && (e.code || e.error_code || e.status)) || '');
    if (m && hasJa(m)) return m;
    if (m) console.warn('[LUMOS] エラーの原文:', m, code);
    for (const [re, f] of JA) { const hit = re.exec(m) || re.exec(code); if (hit) return f(hit); }
    return 'うまく処理できませんでした。時間をおいて、もう一度お試しください。';
  };
  A.sbMsg = A.jaError;
  const chk = (r) => {
    if (r && r.error) { const err = new Error(A.jaError(r.error)); err.sb = r.error; if (r.error.code === '40001') err.status = 409; throw err; }
    return r ? r.data : null;
  };
  A.sbChk = chk;

  // 1000 件ずつ読み込む（Supabase は 1 回に 1000 件まで）
  async function fetchAll(build) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const rows = chk(await build().range(from, from + 999));
      out.push(...(rows || []));
      if (!rows || rows.length < 1000) break;
    }
    return out;
  }

  // 時刻の表示：Supabase の時刻（+00:00）も日本時間で出す
  const fmtDT0 = A.fmtDT;
  A.fmtDT = (s) => {
    if (s && /[+-]\d\d(:?\d\d)?$/.test(s) && !/\+09:?00$/.test(s)) {
      const t = Date.parse(s.replace(' ', 'T'));
      if (!isNaN(t)) return fmtDT0(new Date(t + 9 * 3600e3).toISOString().slice(0, 16));
    }
    return fmtDT0(s);
  };

  // ---------- ログイン中の人と会員 ----------
  A.loadMember = async () => {
    const { data } = await A.sb.auth.getSession();
    // メールのリンクから戻ってきたとき：アドレスに付いたログイン用の文字を消す
    if (/[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
    A.L.user = data && data.session ? data.session.user : null;
    if (!A.L.user) { A.L.member = null; return null; }
    const [mem, teams, stores] = await Promise.all([
      A.sb.from('members').select('*').eq('user_id', A.L.user.id).maybeSingle(),
      A.sb.from('teams').select('*').order('sort').order('name'),
      A.sb.from('stores').select('*').order('sort'),
    ]);
    A.L.member = chk(mem) || null;
    A.L.teams = chk(teams) || [];
    A.L.stores = chk(stores) || [];
    return A.L.member;
  };
  A.myTeam = () => (A.L.member && A.L.teams.find((t) => t.id === A.L.member.team_id)) || null;
  A.lteamName = (id) => (A.L.teams.find((t) => t.id === id) || {}).name || '';
  A.canWriteTeam = () => !!A.L.member && A.L.member.status === 'active' && (A.L.member.is_admin || (!!A.L.member.team_id && ['player', 'ob'].includes(A.L.member.position_type)));
  A.isLeaderL = () => !!A.L.member && (A.L.member.is_admin || A.L.member.is_team_leader);
  // いま表示しているチーム（自チーム、または公開スコアを見ている他チーム）
  A.curTeamId = () => A.L.viewTeam || (A.L.member && A.L.member.team_id) || null;
  A.viewingOther = () => !!A.L.viewTeam && A.L.viewTeam !== (A.L.member && A.L.member.team_id);

  function buildMe() {
    const m = A.L.member;
    const S = A.S || {};
    const p = (S.players || []).find((x) => x.member_id === m.user_id);
    const lead = A.isLeaderL() && !A.viewingOther();
    return {
      player_id: p ? p.id : '', display_name: m.name, name: m.name,
      is_leader: lead, is_manager: lead, is_developer: false,
      read_only: A.viewingOther() || !A.canWriteTeam(),
    };
  }

  // ---------- データの読み込み（/api/state と同じ形にする） ----------
  const recToRow = (r) => ({ ...(r.data || {}), id: r.id, created_at: r.created_at, created_by: A.L.memberNames[r.created_by] || '', updated_at: r.updated_at, updated_by: A.L.memberNames[r.updated_by] || '', deleted_at: r.deleted_at });
  async function loadState() {
    const team = A.curTeamId();
    const S = { version: '', now: new Date().toISOString(), settings: { ...DEFAULT_SETTINGS }, push_info: { n: 0, results: [] }, players_deleted: [] };
    for (const t of TABLES) S[t] = [];
    if (!team) { S.version = 'none'; return S; }
    // 名前の表示用に、同じチームの会員の名前
    try {
      const mem = chk(await A.sb.from('members').select('user_id,name').eq('team_id', team));
      for (const x of mem || []) A.L.memberNames[x.user_id] = x.name;
    } catch (e) { /* 他チームの会員は読めない */ }
    // 自チームはそのまま読む。他チームは非公開設定に従った読み方（選手名を消したもの）で読む
    const recs = A.viewingOther()
      ? await fetchAll(() => A.sb.rpc('team_shared_records', { p_team: team }))
      : await fetchAll(() => A.sb.from('team_records').select('*').eq('team_id', team).order('id'));
    let ver = '';
    for (const r of recs) {
      if (r.updated_at > ver) ver = r.updated_at;
      if (r.tbl === 'settings') { if (!r.deleted_at && r.data) S.settings[r.data.key] = r.data.value; continue; }
      if (!S[r.tbl]) continue;
      if (r.deleted_at) { if (r.tbl === 'players') S.players_deleted.push({ id: r.id, team_id: (r.data || {}).team_id, name: (r.data || {}).name, kana: (r.data || {}).kana }); continue; }
      S[r.tbl].push(recToRow(r));
    }
    // 他チームを見るとき：チームの行（teams）が無いと表示できないため補う
    if (!S.teams.some((t) => t.id === team)) S.teams.push({ id: team, name: A.lteamName(team), is_own: '1' });
    // 選手名が非公開のチーム：メンバー表の選手を「非公開」として表示する
    if (A.viewingOther()) {
      const known = new Set(S.players.map((p) => p.id));
      let n = 0;
      const gdate = Object.fromEntries(S.games.map((g) => [g.id, g.date || '']));
      const order = S.lineup_entries.slice().sort((a, b) => (gdate[a.game_id] || '').localeCompare(gdate[b.game_id] || '') || (a.kind === 'order' ? 0 : 1) - (b.kind === 'order' ? 0 : 1) || (Number(a.slot) || 99) - (Number(b.slot) || 99));
      for (const e of order) {
        if (e.player_id && !known.has(e.player_id) && e.team_id === team) { known.add(e.player_id); n++; S.players.push({ id: e.player_id, team_id: team, name: `選手${n}（非公開）`, active: '1', _hidden: true }); }
      }
      for (const pl of S.plays) {
        if (pl.sub_player_id && !known.has(pl.sub_player_id)) { known.add(pl.sub_player_id); n++; S.players.push({ id: pl.sub_player_id, team_id: team, name: `選手${n}（非公開）`, active: '1', _hidden: true }); }
      }
    }
    if (!S.settings.own_team_id) S.settings.own_team_id = team;
    S.version = ver || 'empty';
    return S;
  }

  // 自チームを初めて開いたとき：チーム（BASELINE の「自チーム」）と、自分の選手登録を作る
  async function ensureTeamSetup(S) {
    if (A.viewingOther() || !A.canWriteTeam() || !A.L.member.team_id) return false;
    const m = A.L.member, team = m.team_id, ops = [];
    // BASELINE の「自チーム」。id は LUMOS のチームと同じにする
    if (!S.teams.some((t) => t.id === team && t.created_at)) {
      ops.push({ op: 'create', table: 'teams', id: team, data: { name: A.lteamName(team), short_name: (A.myTeam() || {}).short_name || '', is_own: '1' } });
    }
    if (['player', 'ob'].includes(m.position_type) && !S.players.some((p) => p.member_id === m.user_id)) {
      // 名簿に同じ名前（または読み）の選手がひとりだけいて、まだだれとも紐付いていなければ、その選手と紐付ける
      const key = (x) => A.kanaNorm(String(x || '').normalize('NFKC'));
      const same = S.players.filter((p) => p.team_id === team && !p.member_id && !p._hidden && (key(p.name) === key(m.name) || (m.kana && p.kana && key(p.kana) === key(m.kana))));
      if (same.length === 1) ops.push({ op: 'update', table: 'players', id: same[0].id, data: { member_id: m.user_id } });
      else ops.push({ op: 'create', table: 'players', data: { team_id: team, name: m.name, kana: m.kana || '', member_id: m.user_id, active: m.position_type === 'ob' ? '0' : '1' } });
    }
    if (!ops.length) return false;
    await rawBatch(team, ops);
    return true;
  }

  // マイページ：自分のアカウントを、名簿の別の選手と紐付け直す
  // それまで紐付いていた選手は、試合などで使われていなければ名簿から消し、使われていれば紐付けだけ外す
  A.linkPlayer = async (playerId) => {
    const m = A.L.member;
    if (!m || !A.S || A.viewingOther() || !A.canWriteTeam()) throw new Error('紐付けを変更できません');
    const to = (A.S.players || []).find((p) => p.id === playerId && p.team_id === m.team_id);
    if (!to || (to.member_id && to.member_id !== m.user_id)) throw new Error('その選手は選べません');
    const ops = [];
    const old = (A.S.players || []).find((p) => p.member_id === m.user_id && p.id !== playerId);
    if (old) {
      const used = Object.entries(A.S).some(([k, v]) => !['players', 'player_numbers', 'players_deleted'].includes(k) && Array.isArray(v) && JSON.stringify(v).includes(old.id));
      ops.push(used ? { op: 'update', table: 'players', id: old.id, data: { member_id: '' } } : { op: 'delete', table: 'players', id: old.id });
    }
    ops.push({ op: 'update', table: 'players', id: to.id, data: { member_id: m.user_id } });
    await rawBatch(m.team_id, ops);
    A.S = await loadState();
    if (A.me) Object.assign(A.me, buildMe()); else A.me = buildMe();
  };

  // マイページで名前・読みを変えたら、チームの選手名簿（BASELINE の players）にも反映する
  A.syncPlayerName = async () => {
    const m = A.L.member;
    if (!m || !A.S || A.viewingOther() || !A.canWriteTeam()) return;
    const p = (A.S.players || []).find((x) => x.member_id === m.user_id);
    if (p && (p.name !== m.name || (p.kana || '') !== (m.kana || ''))) await rawBatch(m.team_id, [{ op: 'update', table: 'players', id: p.id, data: { name: m.name, kana: m.kana || '' } }]);
  };

  // ---------- 保存（/api/batch と同じ） ----------
  const clean = (data) => {
    const out = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (v === undefined || k === 'id' || k.startsWith('_') || ['created_at', 'created_by', 'updated_at', 'updated_by', 'deleted_at'].includes(k)) continue;
      out[k] = v === null ? null : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
    }
    return out;
  };
  // BASELINE のサーバー側の入力チェック（重複など）
  function validate(o, S) {
    const cur = o.op === 'create' ? {} : (S[o.table] || []).find((x) => x.id === o.id) || {};
    const row = { ...cur, ...(o.data || {}) };
    const id = o.id || '';
    if (o.table === 'lineup_entries' && row.player_id) {
      if (S.lineup_entries.some((x) => x.game_id === row.game_id && x.team_id === row.team_id && x.player_id === row.player_id && x.id !== id)) throw new Error('同じ選手がメンバー表に重複しています');
    }
    if (o.table === 'lineup_entries' && row.kind === 'order' && row.position && row.position !== 'DH') {
      if (S.lineup_entries.some((x) => x.game_id === row.game_id && x.team_id === row.team_id && ['order', 'pitcher'].includes(x.kind) && x.position === row.position && x.id !== id)) throw new Error(`守備位置「${row.position}」が重複しています`);
    }
    if (o.table === 'player_numbers' && row.number && !row.end_date) {
      const pl = S.players.find((p) => p.id === row.player_id);
      if (pl) {
        const clash = S.player_numbers.find((n) => n.number === row.number && !n.end_date && n.player_id !== row.player_id && (S.players.find((p) => p.id === n.player_id) || {}).team_id === pl.team_id && (S.players.find((p) => p.id === n.player_id) || {}).active !== '0');
        if (clash) throw new Error(`背番号 ${row.number} は ${(S.players.find((p) => p.id === clash.player_id) || {}).name || '他の選手'} が使用中です`);
      }
    }
    if (o.table === 'games' && o.op !== 'create' && 'locked' in (o.data || {}) && String(o.data.locked) !== String(cur.locked || '') && !A.isLeaderL()) throw new Error('スコアの確定・保護と解除は、チームの代表のみ行えます');
  }
  async function rawBatch(team, ops) {
    const res = chk(await A.sb.rpc('apply_batch', { p_team: team, ops }));
    return (res || []).map(recToRow);
  }
  async function batch(ops) {
    if (A.viewingOther()) throw new Error('他チームのスコアは見るだけです');
    if (!A.canWriteTeam()) throw new Error(A.L.member && A.L.member.position_type === 'supporter' ? '応援者は記録を変更できません' : '保存する権限がありません');
    const team = A.L.member.team_id;
    const S = A.S;
    const norm = ops.map((o) => {
      if (!TABLES.includes(o.table)) throw new Error(`不明な保存先：${o.table}`);
      const n = { op: o.op, table: o.table };
      if (o.id) n.id = String(o.id);
      if (o.data) n.data = clean(o.data);
      if (o.expect_updated_at) n.expect_updated_at = o.expect_updated_at;
      if (o.op === 'delete' && o.table === 'players' && o.id === (A.me || {}).player_id) throw new Error('自分自身は削除できません');
      validate(n, S);
      return n;
    });
    const before = norm.map((o) => (o.table === 'games' && o.op === 'update' ? (S.games.find((g) => g.id === o.id) || {}).locked : null));
    const results = await rawBatch(team, norm);
    // 試合を確定したら、試合結果のクーポンを発行する
    norm.forEach((o, i) => {
      if (o.table === 'games' && o.op === 'update' && o.data && o.data.locked === '1' && before[i] !== '1') A._afterLock = (A._afterLock || []).concat(o.id);
    });
    return { results, version: '' };
  }

  async function upsertByKey(table, match, data) {
    const cur = (A.S[table] || []).find((x) => Object.entries(match).every(([k, v]) => x[k] === v));
    return batch([cur ? { op: 'update', table, id: cur.id, data } : { op: 'create', table, data: { ...match, ...data } }]);
  }

  // ---------- /api/... の置き換え ----------
  A.api = async (path, opts = {}) => {
    if (!A.sb) throw new Error('接続の設定（js/config.js）がありません');
    const body = opts.body;
    const p = path.split('?')[0];
    try {
      if (p === '/api/me') {
        if (!A.L.member) await A.loadMember();
        if (!A.L.member) { const e = new Error('ログインが必要です'); e.status = 401; throw e; }
        return buildMe();
      }
      if (p === '/api/state') {
        let S = await loadState();
        A.S = S;
        if (await ensureTeamSetup(S)) S = await loadState();
        A.S = S;
        if (A.me) Object.assign(A.me, buildMe());
        return S;
      }
      if (p === '/api/version') {
        const team = A.curTeamId();
        if (!team) return { version: 'none' };
        const r = chk(await A.sb.from('team_records').select('updated_at').eq('team_id', team).order('updated_at', { ascending: false }).limit(1));
        return { version: (r && r[0] && r[0].updated_at) || 'empty' };
      }
      if (p === '/api/batch') return batch(body.ops || []);
      if (p === '/api/attendance') {
        const { target_type, target_id, player_id, ...rest } = body;
        return upsertByKey('attendance', { target_type, target_id, player_id }, { status: rest.status || 'unanswered', late_time: rest.late_time || '', leave_time: rest.leave_time || '', comment: rest.comment || '' });
      }
      if (p === '/api/task-done') {
        const cur = A.S.task_done.find((x) => x.task_id === body.task_id && x.player_id === body.player_id);
        if (body.done && !cur) return batch([{ op: 'create', table: 'task_done', data: { task_id: body.task_id, player_id: body.player_id, done_at: A.nowStr() } }]);
        if (!body.done && cur) return batch([{ op: 'delete', table: 'task_done', id: cur.id }]);
        return { ok: true };
      }
      if (p === '/api/settings') {
        const team = A.L.member.team_id;
        const ops = Object.entries(body || {}).map(([key, value]) => {
          const id = `set:${team}:${key}`;
          const exists = A._settingIds && A._settingIds.has(id);
          return { op: exists ? 'update' : 'create', table: 'settings', id, data: { key, value: String(value) } };
        });
        // settings は BASELINE の TABLES にないので直接保存する
        for (const o of ops) {
          const r = await A.sb.from('team_records').upsert({ id: o.id, team_id: team, tbl: 'settings', data: o.data }, { onConflict: 'id' });
          chk(r);
        }
        return { ok: true };
      }
      if (p === '/api/logout') { await A.sb.auth.signOut(); A.L.member = null; A.L.user = null; return { ok: true }; }
      if (p === '/api/history') return { rows: [] };
      if (p === '/api/health') return { ok: true, now: new Date().toISOString(), commit: 'lumos', seeds: [], data: {} };
      if (p.startsWith('/api/push/')) throw new Error('LUMOSでは、スマホへの通知は準備中です');
      throw new Error('LUMOSでは使えない機能です');
    } catch (e) {
      if (e.status === 401) { A.me = null; A.renderLogin(); }
      if (!e.status && e.sb && e.sb.code === '40001') e.status = 409;
      throw e;
    }
  };

  // 保存のあと：確定した試合のクーポン発行
  const batch0 = A.batch;
  A.batch = async (ops, okMsg) => {
    const r = await batch0(ops, okMsg);
    const ids = A._afterLock || [];
    A._afterLock = [];
    for (const id of ids) { try { await A.issueCoupons(id); } catch (e) { A.toast('クーポンの発行：' + A.jaError(e), true); } }
    return r;
  };

  // 試合の成績から、クーポン発行に使う成績をまとめる
  A.couponAchievements = (gameId) => {
    const g = A.G[gameId];
    const own = A.ownTeam();
    const line = A.gameLine(g);
    const ourSide = g.our_side === 'top' ? 'top' : 'bottom';
    const entries = A.S.lineup_entries.filter((e) => e.game_id === g.id && (!own || e.team_id === own.id));
    const subs = A.S.plays.filter((p) => p.game_id === g.id && p.kind === 'sub' && (p.side || '') === ourSide).map((p) => p.sub_player_id);
    const pids = [...new Set([...entries.map((e) => e.player_id), ...subs].filter(Boolean))];
    const memberOf = (pid) => (A.P[pid] || {}).member_id || '';
    const played = pids.map(memberOf).filter(Boolean);
    const stats = {};
    const ourPitchers = pids.filter((pid) => line.r.pitching[pid]);
    for (const pid of pids) {
      const mid = memberOf(pid);
      if (!mid) continue;
      const b = line.r.batting[pid] || {}, pt = line.r.pitching[pid] || {};
      stats[mid] = { hr: b.HR || 0, h: b.H || 0, sb: b.SB || 0, so: pt.SO || 0, cg: ourPitchers.length === 1 && ourPitchers[0] === pid ? 1 : 0 };
    }
    const res = line.res === '勝' ? 'win' : line.res === '負' ? 'loss' : line.res === '分' ? 'draw' : line.our > line.opp ? 'win' : line.our < line.opp ? 'loss' : 'draw';
    return { result: res, our: line.our, opp: line.opp, official: g.category === '公式戦' || g.category === '大会', played, stats };
  };
  A.issueCoupons = async (gameId) => {
    if (!A.isLeaderL()) return 0;
    const n = chk(await A.sb.rpc('issue_game_coupons', { p_game_id: gameId, achievements: A.couponAchievements(gameId) }));
    if (n) A.toast(`試合結果のクーポンを ${n} 件発行しました`);
    return n;
  };

  // 非公開設定（チームごと）。hide_scores：試合のスコア、hide_players：選手名・背番号
  A.PRIVACY_ITEMS = [['hide_scores', '試合のスコア', '試合結果・メンバー表・試合の経過・集計'], ['hide_players', '選手名・背番号', '名簿と、メンバー表・成績に出る名前']];
  A.setTeamPrivacy = async (teamId, hideScores, hidePlayers) => {
    const t = chk(await A.sb.rpc('set_team_privacy', { p_team: teamId, p_hide_scores: !!hideScores, p_hide_players: !!hidePlayers }));
    const i = A.L.teams.findIndex((x) => x.id === teamId);
    if (i >= 0 && t) A.L.teams[i] = t;
    return t;
  };
  // 他チームの記録を見られるか（非公開設定。管理者はすべて見られる）
  A.teamShared = (t) => !!t && (A.L.member.is_admin || !t.hide_scores);

  // 他チームのスコアを見る／自チームに戻る
  A.viewTeam = async (teamId) => {
    A.L.viewTeam = teamId && teamId !== (A.L.member || {}).team_id ? teamId : null;
    A.me = buildMe();
    await A.load();
    A.go(A.L.viewTeam ? '#/games' : '#/home');
  };

  A.esc2 = esc;
})();
