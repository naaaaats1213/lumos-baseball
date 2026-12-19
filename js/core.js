// 共通：通信・状態・日付（日本時間）・画面切替・部品
(function () {
  'use strict';
  const App = (window.App = { views: {}, S: null, me: null, version: 0, dirty: false });

  // ---------- 文字・HTML ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const opt = (v, label, sel, dis) => `<option value="${esc(v)}"${String(sel) === String(v) ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(label)}</option>`;
  App.esc = esc;
  // crypto.randomUUID は https 以外（LAN内のhttp等）では使えないため代替あり
  App.uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
  App.opt = opt;

  // ---------- 日付（日本時間で扱う） ----------
  const jstNow = () => new Date(Date.now() + 9 * 3600e3);
  App.today = () => jstNow().toISOString().slice(0, 10);
  App.nowStr = () => jstNow().toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM（日本時間）
  App.dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  App.addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
  App.DOW = ['日', '月', '火', '水', '木', '金', '土'];
  App.fmtDate = (d, withYear) => {
    if (!d) return '';
    const [y, m, dd] = d.split('-');
    const w = App.DOW[App.dow(d)];
    return `${withYear || y !== App.today().slice(0, 4) ? y + '/' : ''}${Number(m)}/${Number(dd)}(${w})`;
  };
  App.fmtDT = (s) => {
    if (!s) return '';
    // UTC（末尾Z）の時刻は日本時間に直して表示
    if (/Z$/.test(s)) { const j = new Date(Date.parse(s) + 9 * 3600e3).toISOString(); s = j; }
    const d = s.slice(0, 10);
    const t = s.slice(11, 16);
    return `${App.fmtDate(d)} ${t}`;
  };
  // 期限までの残り表示
  App.until = (dt) => {
    if (!dt) return '';
    const ms = Date.parse(dt.slice(0, 16) + ':00+09:00') - Date.now();
    if (ms < 0) return '期限切れ';
    const h = Math.floor(ms / 3600e3);
    if (h < 24) return `あと${h}時間${Math.floor((ms % 3600e3) / 60e3)}分`;
    return `あと${Math.floor(h / 24)}日`;
  };
  App.isPast = (dt) => dt && Date.parse(dt.slice(0, 16) + ':00+09:00') < Date.now();
  App.minutesBetween = (a, b) => {
    if (!a || !b) return 0;
    const m = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    return Math.max(0, m(b) - m(a));
  };
  App.addMin = (t, n) => {
    const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + n;
    return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  };

  // ---------- 定義 ----------
  App.EVENT_TYPES = { practice: '練習', official: '公式戦', open: 'オープン戦', trip: '遠征', meeting: 'ミーティング', lottery: '抽選日', branch: '支部会議', drinks: '飲み会', other: 'その他', ground: 'グラウンド使用（他チーム）' };
  // 出欠を取らない予定（他チームのグラウンド使用）
  App.noRsvp = (e) => !!e && e.type === 'ground';
  // 同じ日に他チームがグラウンドを使う予定（場所が同じか、どちらかの場所が空欄）
  App.groundUsesFor = (e) => (!e || e.type === 'ground' ? [] : App.S.events.filter((g) => g.type === 'ground' && g.status !== 'cancelled' && g.date === e.date && (!g.place || !e.place || g.place === e.place)));
  // 練習などで、他チームの使用開始までにグラウンドを空ける必要があるか
  App.groundNote = (e) => App.groundUsesFor(e).map((g) => {
    const team = g.ground_team || '他チーム';
    const clash = g.start_time && (!e.end_time || e.end_time > g.start_time) && (!g.end_time || !e.start_time || e.start_time < g.end_time);
    return { g, team, clash, text: clash ? `${g.start_time}までにグラウンドを空ける（${team}が${g.start_time}${g.end_time ? '–' + g.end_time : ''}に使用）` : `この日は${team}がグラウンドを使用（${g.start_time || ''}${g.end_time ? '–' + g.end_time : ''}）` };
  });
  App.EVENT_STATUS = { confirmed: '確定', tentative: '調整中', postponed: '延期', cancelled: '中止' };
  App.ATT = { yes: '参加', no: '不参加', maybe: '未定', unanswered: '未回答' };
  App.MENU_STATUS = { planning: '計画中', shared: '共有済み', done: '実施済み' };
  App.TARGETS = ['全体', '投手', '野手', '内野', '外野', '捕手', 'その他'];
  // LINE履歴の部門制（投手〔バッテリー〕・走塁・守備・打撃チーム）に合わせた担当部門
  App.DEPTS = ['全体', '投手', '走塁', '守備', '打撃'];
  // 役職（複数選択可）。役職が1つでもある人は管理権限（設定・パスワード・候補日の確定など）を持つ
  // ただし「部費管理」だけの人は管理権限を持たない（部費の記録と購入の承認のみ）
  App.ROLES = ['相談役', '部長', '副部長', '監督', '監督補佐', 'キャプテン', '副キャプテン', 'マネージャー', 'リーダー', '会計総括', '部費管理（会社）', '部費管理（選手）'];
  // 会計の役職（これだけでは管理権限を持たない）。会計総括は選手部費・会社部費の両方を扱える
  App.MONEY_ROLES = ['会計総括', '部費管理（会社）', '部費管理（選手）'];
  App.leaderFlag = (roles) => (splitListAll(roles).some((r) => !App.MONEY_ROLES.includes(r)) ? '1' : '0');
  function splitListAll(v) { return (Array.isArray(v) ? v : String(v || '').split(/[,、\s]+/)).filter(Boolean); }
  App.POS_FULL = { P: '投手', C: '捕手', '1B': '一塁手', '2B': '二塁手', '3B': '三塁手', SS: '遊撃手', LF: '左翼手', CF: '中堅手', RF: '右翼手' };
  App.HANDS = ['右', '左', '両'];
  const splitList = (v) => String(v || '').split(/[,、\s]+/).filter(Boolean);
  App.rolesOf = (p) => {
    if (!p) return [];
    const r = splitList(p.roles).filter((x) => App.ROLES.includes(x)).sort((a, b) => App.ROLES.indexOf(a) - App.ROLES.indexOf(b));
    return r.length ? r : p.is_leader === '1' ? ['リーダー'] : [];
  };
  App.positionsOf = (p) => splitList(p && p.positions);
  // ポジションを1文字の丸印で（投=赤、捕=青、内野=黄、外野=緑。文字は黒）
  App.POS_SHORT = { P: ['投', 'p'], C: ['捕', 'c'], '1B': ['一', 'i'], '2B': ['二', 'i'], '3B': ['三', 'i'], SS: ['遊', 'i'], LF: ['左', 'o'], CF: ['中', 'o'], RF: ['右', 'o'], DH: ['指', 'd'] };
  App.posMarks = (p) => {
    const order = Object.keys(App.POS_SHORT);
    return `<span class="posm">${App.positionsOf(p).slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((x) => { const s = App.POS_SHORT[x]; return s ? `<i class="pm-${s[1]}" title="${esc(App.POS_FULL[x] || x)}">${s[0]}</i>` : `<i class="pm-d">${esc(x)}</i>`; }).join('')}</span>`;
  };
  App.posText = (p) => App.positionsOf(p).map((x) => App.POS_FULL[x] || x).join('・');
  // 投打 "右投左打" → {t:'右', b:'左'}（旧形式の自由入力「右投げ左打ち」なども読み取る）
  App.parseHands = (v) => {
    const s = String(v || '');
    const t = (s.match(/(右|左|両)投/) || [])[1] || '';
    const b = (s.match(/(右|左|両)打/) || [])[1] || '';
    return { t, b };
  };
  App.handsText = (t, b) => (t || b ? `${t ? t + '投' : ''}${b ? b + '打' : ''}` : '');
  // 選択式のチップ（multi=true で複数選択）。値は hidden の input[name] に入る
  App.chipSelect = (name, options, selected, multi) => {
    const sel = Array.isArray(selected) ? selected : splitList(selected);
    return `<div class="chips" data-chipgroup="${esc(name)}" data-multi="${multi ? '1' : ''}">${options.map(([v, l]) => `<button type="button" class="${sel.includes(v) ? 'on' : ''}" data-act="chip" data-v="${esc(v)}">${esc(l)}</button>`).join('')}<input type="hidden" name="${esc(name)}" value="${esc(sel.join(','))}"></div>`;
  };
  // いまのシーズン：今年の試合があれば今年、なければ試合がある一番新しい年
  App.curSeason = () => {
    const years = [...new Set(App.S.games.map((g) => String(g.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    const now = String(new Date().getFullYear());
    return years.includes(now) ? now : years[0] || '';
  };
  App.GAME_CATS = ['公式戦', '大会', 'オープン戦', 'その他'];
  App.WEATHER = ['晴れ', '曇り', '雨', '小雨', '雪', '室内'];
  App.isGameType = (t) => t === 'official' || t === 'open';
  // 審判の準備（練習試合）
  App.UMP = { undecided: '未定', own: '自チームで手配', opponent: '相手チームが準備', league: '連盟・協会から派遣', none: '不要' };
  App.umpireNeedsCheck = (e) => e.type === 'open' && e.status !== 'cancelled' && e.date >= App.today() && e.umpire_done !== '1' && e.umpire_status !== 'none';
  App.umpireAlert = (e) => App.umpireNeedsCheck(e) && e.date <= App.addDays(App.today(), Number(App.setting('umpire_alert_days', 7)));
  // 自主練（練習メニューを事前に決めない練習。メニューの共有期限の対象外）
  App.isSelfPractice = (e) => e.type === 'practice' && e.self_practice === '1';
  App.needsMenu = (e) => e.type === 'practice' && e.self_practice !== '1' && e.status !== 'cancelled';
  // 練習試合のお礼品（審判へ・相手チームへ）。期限は試合前の最後の平日
  App.GIFTS = [['ump', '審判へのお礼品'], ['opp', '相手チームへのお礼品']];
  App.giftDeadline = (e) => {
    let d = App.addDays(e.date, -1);
    while (App.dow(d) === 0 || App.dow(d) === 6) d = App.addDays(d, -1);
    return d;
  };
  App.giftNeeds = (e, k) => e.type === 'open' && e.status !== 'cancelled' && e.date >= App.today() && e[`gift_${k}_status`] !== 'none' && e[`gift_${k}_done`] !== '1';
  App.giftAlert = (e, k) => App.giftNeeds(e, k) && App.today() >= App.addDays(App.giftDeadline(e), -Number(App.setting('umpire_alert_days', 7)));
  App.giftOverdue = (e, k) => App.giftNeeds(e, k) && App.today() > App.giftDeadline(e);
  // 担当者のプルダウン（選手から選ぶ。保存は名前）
  App.ownerSelect = (name, cur, attrs = '') => {
    const names = App.members().map((p) => p.name);
    const extra = cur && !names.includes(cur) ? [cur] : [];
    return `<select name="${esc(name)}" ${attrs}>${opt('', '（未設定）', cur || '')}${[...names, ...extra].map((n) => opt(n, n, cur || '')).join('')}</select>`;
  };

  // ---------- 通信 ----------
  async function api(path, opts = {}) {
    // 通信が止まったまま待ち続けないよう、一定時間で打ち切る（電波が弱い・アプリを裏に回したあとなど）
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), opts.timeout || 20000) : 0;
    let res;
    try {
      res = await fetch(path, {
        method: opts.method || (opts.body ? 'POST' : 'GET'),
        headers: opts.body ? { 'Content-Type': 'application/json' } : {},
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: ctl ? ctl.signal : undefined,
      });
    } catch (e) {
      const err = new Error(e && e.name === 'AbortError' ? '通信に時間がかかっています。電波の良い場所で、もう一度押してください' : '通信できませんでした。電波を確認して、もう一度押してください');
      err.network = true;
      throw err;
    } finally {
      clearTimeout(timer);
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* noop */ }
    if (res.status === 401 && path !== '/api/login') {
      App.me = null;
      App.renderLogin();
      throw new Error('ログインが必要です');
    }
    if (!res.ok) {
      const err = new Error(data.error || `エラー (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }
  App.api = api;

  App.load = async () => {
    const s = await App.api('/api/state');
    App.S = s;
    App.version = s.version;
    App.index();
    App.setSync('ok');
    return s;
  };
  // 書き込み（まとめて1トランザクション）
  // ---------- 通知するかどうか ----------
  // 予定の登録・変更・中止、試合終了、スコアの保護、タスクの追加など、メンバーに通知が届く操作の前に聞く
  const NOTIFY_CHG = ['date', 'start_time', 'meet_time', 'place', 'type'];
  App.notifyReasons = (ops) => {
    const S = App.S || {};
    const info = S.push_info || { n: 0, results: [] };
    if (!info.n) return [];
    const today = App.today();
    const out = [];
    const evName = (e) => `${App.fmtDate(e.date)} ${App.eventTitle ? App.eventTitle(e) : ''}`.trim();
    for (const o of ops) {
      const d = o.data || {};
      if (o.table === 'events' && o.op === 'create') {
        if (d.type !== 'ground' && (d.date || '') >= today && d.status !== 'cancelled') out.push(`予定の追加：${evName(d)}`);
      } else if (o.table === 'events' && o.op === 'update') {
        const prev = (S.events || []).find((x) => x.id === o.id);
        if (!prev || prev.type === 'ground') continue;
        const nx = { ...prev, ...d };
        if (nx.date < today) continue;
        if (d.status === 'cancelled' && prev.status !== 'cancelled') out.push(`予定の中止：${evName(nx)}`);
        else if (nx.status !== 'cancelled' && NOTIFY_CHG.some((k) => k in d && (prev[k] || '') !== (d[k] || ''))) out.push(`予定の変更：${evName(nx)}`);
      } else if (o.table === 'games' && o.op === 'update') {
        const prev = (S.games || []).find((x) => x.id === o.id);
        if (!prev || info.results.includes(o.id)) continue;
        const fin = (d.status === 'final' && prev.status !== 'final') || (d.locked === '1' && prev.locked !== '1');
        if (fin) out.push(`試合結果：${App.fmtDate(prev.date)} vs ${App.teamName ? App.teamName(prev.opp_team_id) : ''}`);
      } else if (o.table === 'tasks' && o.op === 'create') out.push(`タスクの追加：${d.title || ''}`);
    }
    return out;
  };
  // 戻り値：true（通知する）/ false（通知しない）/ null（やめる）
  App.askNotify = (reasons) => new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'nask';
    const list = reasons.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('') + (reasons.length > 4 ? `<li>ほか${reasons.length - 4}件</li>` : '');
    wrap.innerHTML = `<div class="nask-box" role="dialog" aria-modal="true"><div class="nask-h">${App.icon('bell')}<b>メンバーに通知しますか？</b></div>
      <ul class="nask-l">${list}</ul><div class="small muted">通知を受け取る設定にしている人のスマホに届きます。</div>
      <div class="nask-b"><button class="primary" data-v="1">通知する</button><button data-v="0">通知しない</button></div><button class="ghost sm nask-x" data-v="x">保存をやめる</button></div>`;
    const done = (v) => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (b) done(b.dataset.v === '1' ? true : b.dataset.v === '0' ? false : null); });
    document.body.appendChild(wrap);
  });
  App.batch = async (ops, okMsg) => {
    let notify;
    const reasons = App.notifyReasons(ops);
    if (reasons.length) {
      notify = await App.askNotify(reasons);
      if (notify === null) { App.toast('保存をやめました'); const e = new Error('保存をやめました'); e.cancelled = true; throw e; }
    }
    try {
      const r = await App.api('/api/batch', { body: { ops, ...(notify === false ? { notify: false } : {}) } });
      await App.load();
      if (okMsg) App.toast(okMsg);
      return r.results;
    } catch (e) {
      App.toast(e.message, true);
      if (e.status === 409) await App.load();
      throw e;
    }
  };
  App.create = (table, data, msg) => App.batch([{ op: 'create', table, data }], msg).then((r) => r[0]);
  App.update = (table, id, data, msg, expect) => App.batch([{ op: 'update', table, id, data, expect_updated_at: expect }], msg).then((r) => r[0]);
  App.remove = (table, id, msg) => App.batch([{ op: 'delete', table, id }], msg);
  App.answer = async (target_type, target_id, player_id, fields) => {
    const cur = App.att(target_type, target_id, player_id) || {};
    await App.api('/api/attendance', { body: { target_type, target_id, player_id, status: cur.status, late_time: cur.late_time, leave_time: cur.leave_time, comment: cur.comment, ...fields } });
    await App.load();
  };

  // ---------- 索引と派生データ ----------
  App.index = () => {
    const S = App.S;
    const by = (arr) => Object.fromEntries(arr.map((r) => [r.id, r]));
    App.T = by(S.teams);
    App.P = { ...by((S.players_deleted || []).map((p) => ({ ...p, active: '0', removed: '1' }))), ...by(S.players) };
    App.E = by(S.events);
    App.G = by(S.games);
    App.M = by(S.menus);
    App.attIndex = {};
    for (const a of S.attendance) App.attIndex[`${a.target_type}:${a.target_id}:${a.player_id}`] = a;
    S.events.sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || '')));
    S.games.sort((a, b) => (b.date + (b.start_time || '')).localeCompare(a.date + (a.start_time || '')));
  };
  App.setting = (k, d) => (App.S.settings[k] != null ? App.S.settings[k] : d);
  App.ownTeam = () => App.T[App.setting('own_team_id')] || App.S.teams.find((t) => t.is_own === '1') || null;
  App.teamPlayers = (teamId, includeInactive) => App.S.players.filter((p) => p.team_id === teamId && (includeInactive || p.active !== '0')).sort((a, b) => (Number(App.numberOf(a.id)) || 999) - (Number(App.numberOf(b.id)) || 999) || a.name.localeCompare(b.name, 'ja'));
  App.members = () => (App.ownTeam() ? App.teamPlayers(App.ownTeam().id) : []);
  App.leaders = () => App.members().filter((p) => p.is_leader === '1');
  // 指定日時点の背番号（過去の試合は当時の番号）
  App.numberOf = (playerId, date) => {
    const d = date || App.today();
    const hist = App.S.player_numbers.filter((n) => n.player_id === playerId).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
    const hit = hist.find((n) => (!n.start_date || n.start_date <= d) && (!n.end_date || n.end_date >= d));
    return hit ? hit.number : '';
  };
  App.pname = (id, date) => {
    const p = App.P[id];
    if (!p) return '';
    const n = App.numberOf(id, date);
    return n !== '' ? `${p.name}（${n}）` : p.name;
  };
  App.att = (type, tid, pid) => App.attIndex[`${type}:${tid}:${pid}`];
  App.attStatus = (type, tid, pid) => (App.att(type, tid, pid) || {}).status || 'unanswered';
  // 参加人数をプレイヤー（P）とマネージャー（M）に分けて表示する
  // マネージャー＝役職「マネージャー」で背番号のない人（背番号のある選手兼マネージャーはP）
  App.isManagerOnly = (p) => !!p && App.rolesOf(p).includes('マネージャー') && !App.numberOf(p.id);
  App.isOB = (p) => !!p && p.active === '0';
  // 故障者（選手の状態）。参加人数では P・M・OB とは別に数える
  App.isInjured = (p) => !!p && p.injured === '1' && p.active !== '0';
  // マネージャー業務を兼任する故障者は「故/M」
  App.injMgr = (p) => App.isInjured(p) && p.mgr_duty === '1';
  App.injTag = (p, short) => (App.isInjured(p) ? `<i class="mtag injtag" title="${esc(p.injury_note || '故障中')}">${App.injMgr(p) ? '故/M' : short ? '故' : '故障'}</i>` : '');
  App.pmCount = (list) => {
    const o = list.filter(App.isOB).length;
    const i = list.filter((p) => !App.isOB(p) && App.isInjured(p)).length;
    const m = list.filter((p) => !App.isOB(p) && !App.isInjured(p) && App.isManagerOnly(p)).length;
    const im = list.filter((p) => !App.isOB(p) && App.injMgr(p)).length;
    return { n: list.length, p: list.length - m - o - i, m, o, i, im };
  };
  // 参加人数の内訳をアイコンで（P＝プレイヤー、M＝マネージャー、故障、OB）
  const PMI = {
    p: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="4.6" r="2.8"/><path d="M2.6 15c.4-3.4 2.6-5.4 5.4-5.4s5 2 5.4 5.4z"/></svg>',
    m: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2.6" width="10" height="12.4" rx="1.6"/><rect x="5.6" y="1.2" width="4.8" height="3" rx="1" class="pc"/><path d="M5.4 7.6h5.2M5.4 10.4h3.6" class="pl"/></svg>',
    i: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="3.2"/><path d="M8 4.4v7.2M4.4 8h7.2" class="pl" style="stroke-width:2.2"/></svg>',
    o: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l7 3.4-7 3.4L1 5.4z"/><path d="M4 7.2v3.4c1 1.3 2.4 1.9 4 1.9s3-.6 4-1.9V7.2L8 9.2z"/></svg>',
  };
  App.PMI = PMI;
  App.pmChips = (list) => {
    const c = App.pmCount(list);
    if (!c.m && !c.o && !c.i) return '';
    const chip = (k, n, t, extra = '') => (n ? `<span class="pmc pmc-${k}" title="${t}">${PMI[k]}${n}${extra}</span>` : '');
    return `<span class="pmi">${chip('p', c.p, 'プレイヤー')}${chip('m', c.m, 'マネージャー')}${chip('i', c.i, c.im ? `故障（うちマネージャー業務兼任${c.im}人）` : '故障', '')}${chip('o', c.o, 'OB・引退')}</span>`;
  };
  App.pmHtml = (list) => `${list.length}${App.pmChips(list)}`;
  // 文字だけの内訳（LINEなどにコピーするとき）
  App.pmText = (list, unit = '') => { const c = App.pmCount(list); const d = [c.m || c.o || c.i ? `P${c.p}` : '', c.m ? `M${c.m}` : '', c.i ? `故障${c.i}` : '', c.o ? `OB${c.o}` : ''].filter(Boolean); return `${c.n}${unit}${d.length ? `（${d.join('・')}）` : ''}`; };
  // 【OBの参加】練習・試合などに、OB・引退した人が「参加」で加わる
  App.obJoined = (type, tid) => (type === 'event' && !App.drinkExclude(type, tid) ? App.allPlayers().filter((p) => App.isOB(p) && App.attStatus(type, tid, p.id) === 'yes') : []);
  App.obJoinSheet = (eventId) => {
    const draw = () => {
      const obs = App.allPlayers().filter(App.isOB);
      const me = App.me.player_id;
      const list = [...obs.filter((p) => p.id === me), ...obs.filter((p) => p.id !== me)];
      return `<h2>OBの参加</h2><p class="small muted">参加するOB・引退した人の名前を押すと「参加」に名前が入ります。もう一度押すと取り消せます。</p>
        <input id="obq" placeholder="ふりがなで検索（例：なが）" style="margin-bottom:6px">
        <div class="oblist">${list.map((p) => { const on = App.attStatus('event', eventId, p.id) === 'yes'; return `<button class="block obrow ${on ? 'on' : ''}" data-act="obt" data-id="${esc(p.id)}" data-k="${esc(App.kanaNorm(p.kana))}" data-n="${esc(App.kanaNorm(p.name))}"><span>${esc(p.name)}${p.id === me ? '<span class="tiny muted">（自分）</span>' : ''}</span><span class="small">${on ? '<b class="st-yes">参加</b>（押すと取り消し）' : '参加にする'}</span></button>`; }).join('') || '<p class="small muted">OB・引退の人が登録されていません</p>'}</div>
        <button class="block" data-act="close" style="margin-top:8px">閉じる</button>`;
    };
    const bind = () => { const q = document.getElementById('obq'); if (q) q.oninput = () => { const k = App.kanaNorm(q.value); document.querySelectorAll('.obrow').forEach((b) => { b.hidden = !!k && !b.dataset.k.startsWith(k) && !b.dataset.n.includes(k); }); }; };
    App.sheet(draw(), {
      close: () => { App.closeSheet(); App.render(); },
      obt: async (el) => {
        const id = el.dataset.id;
        const on = App.attStatus('event', eventId, id) === 'yes';
        try {
          await App.api('/api/attendance', { body: { target_type: 'event', target_id: eventId, player_id: id, status: on ? 'no' : 'yes' } });
          await App.load();
          App.toast(`${App.pname(id)}さんを${on ? '参加から外しました' : '参加にしました'}`);
          document.getElementById('sheet-body').innerHTML = draw(); bind();
        } catch (e) { App.toast(e.message, true); }
      },
    });
    bind();
  };
  // チームに登録されたことのある人すべて（現役が先、OB・引退があと）
  App.allPlayers = () => (App.ownTeam() ? App.teamPlayers(App.ownTeam().id, true).sort((a, b) => (a.active === '0') - (b.active === '0')) : []);
  // 飲み会（確定した飲み会／飲み会の日程調整の候補日）なら、対象から外した人のID一覧を返す。飲み会でなければ null
  App.drinkExclude = (type, tid) => {
    let src = null;
    if (type === 'event') { const e = App.E[tid]; if (e && e.type === 'drinks') src = e; }
    else if (type === 'option') { const o = App.S.poll_options.find((x) => x.id === tid); const pl = o && App.S.polls.find((x) => x.id === o.poll_id); if (pl && pl.kind === 'drinks') src = pl; }
    if (!src) return null;
    try { return new Set(JSON.parse(src.drink_exclude || '[]')); } catch (e) { return new Set(); }
  };
  // 出欠の対象者：飲み会は登録されたことのある人全員（幹事が外した人を除く）、それ以外は現役メンバー
  App.attPeople = (type, tid) => { const ex = App.drinkExclude(type, tid); return ex ? App.allPlayers().filter((p) => !ex.has(p.id)) : App.members(); };
  // ふりがな検索：ひらがな・カタカナどちらでも、1文字目から一致。漢字は名前の一部でも一致
  App.kanaNorm = (s) => String(s || '').replace(/[\s\u3000]+/g, '').replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  App.matchPlayer = (p, q) => { const k = App.kanaNorm(q); if (!k) return true; return App.kanaNorm(p.kana).startsWith(k) || App.kanaNorm(p.name).includes(k); };
  // 飲み会の対象メンバーを選ぶ（幹事が不要な人を外す）
  App.drinkPicker = (exclude) => {
    const ex = new Set(exclude || []);
    const all = App.allPlayers();
    const row = (p) => `<label class="chk dpk" data-k="${esc(App.kanaNorm(p.kana))}" data-n="${esc(App.kanaNorm(p.name))}"><input type="checkbox" data-dpk="${esc(p.id)}" ${ex.has(p.id) ? '' : 'checked'}>${esc(p.name)}${p.active === '0' ? '<span class="tiny muted">（OB・引退）</span>' : ''}</label>`;
    return App.fsec('対象メンバー', `<b id="dpN">${all.length - all.filter((p) => ex.has(p.id)).length}</b>人／${all.length}人`, `
      <div class="small muted">チームに登録されたことのある人全員が対象です。誘わない人のチェックを外してください。</div>
      <div class="row" style="gap:6px;margin:6px 0"><input id="dpQ" placeholder="ふりがなで検索（例：なが）" style="flex:1"><button type="button" class="sm" data-dpall="1">全員</button><button type="button" class="sm" data-dpall="act">現役のみ</button></div>
      <div class="dplist">${all.filter((p) => p.active !== '0').map(row).join('')}${all.some((p) => p.active === '0') ? `<div class="tiny muted" style="margin:6px 0 2px">OB・引退</div>${all.filter((p) => p.active === '0').map(row).join('')}` : ''}</div>`, false, 'dpBox');
  };
  App.drinkPickerBind = (root) => {
    const box = root.querySelector('#dpBox'); if (!box) return;
    const cnt = () => { box.querySelector('#dpN').textContent = box.querySelectorAll('[data-dpk]:checked').length; };
    box.addEventListener('change', cnt);
    box.querySelector('#dpQ').oninput = (ev) => { const k = App.kanaNorm(ev.target.value); box.querySelectorAll('.dpk').forEach((l) => { l.hidden = !!k && !l.dataset.k.startsWith(k) && !l.dataset.n.includes(k); }); };
    box.querySelectorAll('[data-dpall]').forEach((b) => (b.onclick = () => {
      const act = new Set(App.members().map((p) => p.id));
      box.querySelectorAll('[data-dpk]').forEach((c) => { c.checked = b.dataset.dpall === '1' || act.has(c.dataset.dpk); });
      cnt(); App.dirty = true;
    }));
  };
  App.drinkPickerVal = (root) => JSON.stringify([...root.querySelectorAll('[data-dpk]')].filter((c) => !c.checked).map((c) => c.dataset.dpk));
  App.attSummary = (type, tid) => {
    const out = { yes: [], no: [], maybe: [], unanswered: [] };
    for (const p of App.attPeople(type, tid)) out[App.attStatus(type, tid, p.id)].push(p);
    out.yes.push(...App.obJoined(type, tid));
    return out;
  };
  // 出欠の回答期限（予定に個別設定がなければ「n日前の時刻」）
  App.rsvpDeadline = (ev) => {
    if (ev.rsvp_deadline) return ev.rsvp_deadline;
    const days = Number(App.setting('rsvp_deadline_days', 2));
    return `${App.addDays(ev.date, -days)}T${App.setting('rsvp_deadline_time', '20:00')}`;
  };
  // 練習メニューの共有期限（既定：直前の金曜20時。6日以上前になる場合は前日）
  App.menuDeadline = (ev) => {
    const wd = Number(App.setting('menu_deadline_weekday', 5));
    const time = App.setting('menu_deadline_time', '20:00');
    let d = App.addDays(ev.date, -1);
    for (let i = 0; i < 7 && App.dow(d) !== wd; i++) d = App.addDays(d, -1);
    if (App.dow(d) !== wd || Date.parse(ev.date) - Date.parse(d) > 6 * 86400e3) d = App.addDays(ev.date, -1);
    return `${d}T${time}`;
  };
  App.plannedMinutes = (ev) => {
    const m = App.minutesBetween(ev.start_time, ev.end_time);
    if (m) return m;
    const w = App.dow(ev.date);
    return Number(w === 6 ? App.setting('practice_minutes_sat', 210) : w === 0 ? App.setting('practice_minutes_sun', 120) : App.setting('practice_minutes_default', 150));
  };
  App.upcoming = (days, withInfo) => {
    const t = App.today();
    const lim = days ? App.addDays(t, days) : '9999';
    return App.S.events.filter((e) => e.date >= t && e.date <= lim && (withInfo || !App.noRsvp(e)));
  };
  App.menusOf = (eventId) => App.S.menus.filter((m) => m.event_id === eventId).sort((a, b) => (b.is_primary === '1') - (a.is_primary === '1') || (a.created_at || '').localeCompare(b.created_at || ''));
  App.menuItems = (menuId) => App.S.menu_items.filter((i) => i.menu_id === menuId).sort((a, b) => Number(a.sort) - Number(b.sort));
  // チームの区分（都道府県 › クラス）
  App.CLASSES = ['A', 'B', 'C', 'D'];
  App.classLabel = (c) => (c ? `${c}級` : 'クラス未設定');
  App.teamGroups = (teams) => {
    const prefs = {};
    for (const t of teams) {
      const p = t.prefecture || '都道府県未設定';
      const c = t.league_class || '';
      ((prefs[p] = prefs[p] || {})[c] = prefs[p][c] || []).push(t);
    }
    const prefOrder = Object.keys(prefs).sort((a, b) => (a === '都道府県未設定') - (b === '都道府県未設定') || a.localeCompare(b, 'ja'));
    return prefOrder.map((p) => ({ pref: p, classes: Object.keys(prefs[p]).sort((a, b) => (a === '') - (b === '') || a.localeCompare(b)).map((c) => ({ cls: c, teams: prefs[p][c].sort((x, y) => x.name.localeCompare(y.name, 'ja')) })) }));
  };
  // 対戦相手などのチーム選択（クラスごとにまとめる）
  App.teamOptions = (teams, cur) => App.teamGroups(teams).map((g) => g.classes.map((c) => `<optgroup label="${esc(g.pref)} ${esc(App.classLabel(c.cls))}">${c.teams.map((t) => opt(t.id, t.name, cur)).join('')}</optgroup>`).join('')).join('');
  // 球場の選択（一覧から選ぶ。ない場合は「その他（直接入力）」）
  App.venues = () => (App.S.venues || []).slice().sort((a, b) => (b.is_home === '1') - (a.is_home === '1') || (Number(a.sort) || 999) - (Number(b.sort) || 999) || a.name.localeCompare(b.name, 'ja'));
  App.venueSelect = (key, cur, opts = {}) => {
    const vs = App.venues();
    const names = vs.map((v) => v.name);
    const other = !!cur && !names.includes(cur);
    const attr = opts.dk ? `data-k="${esc(key)}"` : `name="${esc(key)}"`;
    const attrO = opts.dk ? `data-k="${esc(key)}__other"` : `name="${esc(key)}__other"`;
    const home = vs.filter((v) => v.is_home === '1'), rest = vs.filter((v) => v.is_home !== '1');
    return `<div class="vsel"><select ${attr} data-chg="venueSel">${opt('', opts.blank || '（未設定）', other ? '__other' : cur || '')}
      ${home.length ? `<optgroup label="自チーム">${home.map((v) => opt(v.name, v.name, other ? '' : cur)).join('')}</optgroup>` : ''}
      ${rest.length ? `<optgroup label="球場">${rest.map((v) => opt(v.name, v.name, other ? '' : cur)).join('')}</optgroup>` : ''}
      ${opt('__other', 'その他（直接入力）', other ? '__other' : '')}</select>
      <input ${attrO} value="${esc(other ? cur : '')}" placeholder="球場・場所を入力" ${other ? '' : 'hidden'} style="margin-top:6px"></div>`;
  };
  // 試合の記録の保管状況（紙のスコア・動画）
  // 動画のURL欄：1行に1つ「URL ラベル」（ラベルは省略可。カンマ区切りの古い形式も読める）
  App.videos = (row) => String((row && row.video_url) || '').split(/\n|,(?=\s*https?:)/).flatMap((line) => {
    const parts = line.trim().split(/\s+/);
    const urls = parts.filter((x) => /^https?:\/\//.test(x));
    const label = parts.filter((x) => !/^https?:\/\//.test(x)).join(' ');
    return urls.map((url) => ({ url, label: urls.length === 1 ? label : '' }));
  });
  App.videoUrls = (row) => App.videos(row).map((v) => v.url);
  // 試合の動画（赤）と練習の動画（青）はボタンの色と文言で区別する
  App.videoBtns = (row, kind) => {
    const list = App.videos(row);
    const name = kind === 'practice' ? '練習の動画' : '試合の動画';
    return `<div class="vlinks">${list.map((v, i) => `<a class="btn sm vbtn ${kind === 'practice' ? 'prac' : ''}" href="${esc(v.url)}" target="_blank" rel="noopener">${App.icon('play')}${name}${v.label ? '・' + esc(v.label) : list.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}</div>`;
  };
  App.recBadges = (g, full) => {
    const b = [];
    if (g.locked === '1') b.push(`<span class="badge rec lock">${App.icon('lock')}スコア保護中</span>`);
    if (g.paper_score === '1') b.push('<span class="badge rec">紙スコア</span>');
    else if (full && g.paper_score === '0') b.push('<span class="badge rec off">紙スコアなし</span>');
    if (g.video === '1') b.push(`<span class="badge rec vid">動画${App.videoUrls(g).length ? '' : '（URL未登録）'}</span>`);
    else if (full && g.video === '0') b.push('<span class="badge rec off">動画なし</span>');
    if (g.score_mode === 'total') b.push('<span class="badge rec off">得点のみ</span>');
    return b.join('');
  };
  App.teamName = (id, fallback) => (App.T[id] ? App.T[id].name : fallback || '未設定');
  App.metaLine = (r) => (r && r.updated_at ? `<div class="meta">最終更新：${esc(r.updated_by || '')}・${esc(App.fmtDT(r.updated_at))}</div>` : '');

  // ---------- 表示部品 ----------
  App.evBadge = (t) => `<span class="badge b-${esc(t)}">${esc(App.EVENT_TYPES[t] || t)}</span>`;
  App.stBadge = (s) => (s && s !== 'confirmed' ? `<span class="badge s-${esc(s)}">${esc(App.EVENT_STATUS[s] || s)}</span>` : '');
  App.menuBadge = (s) => `<span class="badge m-${esc(s || 'planning')}">${esc(App.MENU_STATUS[s || 'planning'])}</span>`;
  App.eventTitle = (e) => e.title || (e.type === 'ground' ? `${e.ground_team || '他チーム'}がグラウンド使用` : '') || (App.isGameType(e.type) && (e.opponent_name || e.opponent_team_id) ? `vs ${App.teamName(e.opponent_team_id, e.opponent_name)}` : App.EVENT_TYPES[e.type] || '予定');
  App.eventTime = (e) => [e.meet_time ? `集合${e.meet_time}` : '', e.start_time ? `${e.start_time}${e.end_time ? '–' + e.end_time : ''}` : ''].filter(Boolean).join(' / ');
  // 予定の色分け：過ぎた予定=灰色、当日=薄緑、これから=白
  App.evTone = (e) => (e.date < App.today() ? 'ev-past' : e.date === App.today() ? 'ev-today' : '');
  // 予定の登録・変更・削除はリーダー以上（役職のある人）
  // 出欠表：見出し（日付・参加人数）と名前の列をスクロールしても固定する
  App.stickTable = (root) => {
    root.querySelectorAll('.ls.stk table').forEach((t) => {
      let top = 0;
      t.querySelectorAll('thead tr').forEach((tr) => {
        tr.querySelectorAll('th').forEach((th) => { th.style.top = top + 'px'; });
        top += tr.getBoundingClientRect().height;
      });
    });
  };
  App.canEditEvents = () => !!App.me.is_leader;
  // 飲み会の幹事（複数可）
  App.safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
  App.orgIds = (row) => { try { return JSON.parse((row && row.organizers) || '[]'); } catch (e) { return []; } };
  App.isOrganizer = (row) => !!App.me.player_id && App.orgIds(row).includes(App.me.player_id);
  App.canEditEvent = (e) => App.canEditEvents() || (!!e && e.type === 'drinks' && App.isOrganizer(e));
  App.orgNames = (row) => App.orgIds(row).map((id) => App.pname(id)).join('、');
  // 折りたたみの項目（見出し＋今の内容の要約。押すと開く）
  App.fsec = (title, sum, inner, open, id) => `<details class="fsec" ${id ? `id="${id}"` : ''} ${open ? 'open' : ''}><summary><b>${title}</b><span class="fsum">${sum || ''}</span></summary><div class="fsb">${inner}</div></details>`;
  const orgSum = (names) => (names.length ? `${names.length}人：${names.map(esc).join('、')}` : '未設定');
  // 幹事を選ぶ（複数）。タップで選択、ふりがな検索つき
  App.orgPicker = (ids) => {
    const on = new Set(ids || []);
    const all = App.allPlayers();
    return App.fsec('幹事', orgSum(all.filter((p) => on.has(p.id)).map((p) => p.name)), `
      <input id="orgQ" placeholder="ふりがなで検索（例：なが）" style="margin-bottom:6px">
      <div class="chips orgchips">${all.map((p) => `<button type="button" class="${on.has(p.id) ? 'on' : ''}" data-org="${esc(p.id)}" data-k="${esc(App.kanaNorm(p.kana))}" data-n="${esc(App.kanaNorm(p.name))}">${esc(p.name)}${p.active === '0' ? '<span class="tiny">（OB）</span>' : ''}</button>`).join('')}</div>
      <div class="small muted">複数選べます。幹事は、この飲み会の日程の確定と、場所・時間・会費の入力ができます。</div>`, false, 'orgBox');
  };
  App.orgPickerBind = (root) => {
    const box = root.querySelector('#orgBox'); if (!box) return;
    const upd = () => { box.querySelector('.fsum').innerHTML = orgSum([...box.querySelectorAll('[data-org].on')].map((b) => b.childNodes[0].textContent)); };
    box.querySelectorAll('[data-org]').forEach((b) => (b.onclick = () => { b.classList.toggle('on'); upd(); App.dirty = true; }));
    box.querySelector('#orgQ').oninput = (ev) => { const k = App.kanaNorm(ev.target.value); box.querySelectorAll('[data-org]').forEach((b) => { b.hidden = !!k && !b.dataset.k.startsWith(k) && !b.dataset.n.includes(k) && !b.classList.contains('on'); }); };
  };
  App.orgPickerVal = (root) => JSON.stringify([...root.querySelectorAll('[data-org].on')].map((b) => b.dataset.org));
  // 審判（kind='umpire'）・お礼品（'ump'/'opp'）の担当者が自分か
  App.isMyTask = (e, kind) => { const n = App.me.name; const own = kind === 'umpire' ? e.umpire_owner : e[`gift_${kind}_owner`]; return !!n && (own === n || e.owner === n); };
  // pick: LINE共有で予定を選ぶとき（タップで選択。リンクにしない）
  // シンプルな線のアイコン（アプリ全体で使う。絵文字は使わない）
  const ICON = {
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    fix: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4"/>',
    bracket: '<path d="M3 5h5v4H3zM3 15h5v4H3zM8 7h3v10H8M11 12h4M15 10h6v4h-6z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    run: '<circle cx="14.5" cy="4.5" r="1.8"/><path d="M8 21l3-6 3 2.5V21M5.5 12l3.5-3.5 4 1 3 3 3-1M11 15l-1.2-5.2"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
    arrow: '<path d="M5 19L19 5M11 5h8v8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    useradd: '<circle cx="10" cy="8" r="4"/><path d="M3 21c0-4 3-7 7-7s7 3 7 7M19 8v6M16 11h6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    game: '<path d="M12 3l9 9-9 9-9-9z"/><circle cx="12" cy="12" r="2"/>',
    goal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    poll: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8l2 2 4-4M8 15h8"/>',
    cart: '<path d="M3 4h2l2.5 11h11L21 7H6.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
    yen: '<path d="M6 3l6 8 6-8M12 11v10M7 13h10M7 17h10"/>',
    car: '<path d="M4 16v-4l2-5h12l2 5v4z"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/><path d="M4 12h16"/>',
    team: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.5c2.8.3 5 2.6 5 5.5"/>',
    stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 20a2 2 0 004 0"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    field: '<path d="M12 4l8 8-8 8-8-8z"/><path d="M12 20V12M4 12h16"/>',
    beer: '<path d="M5 8h10v11a2 2 0 01-2 2H7a2 2 0 01-2-2z"/><path d="M15 11h2.5a2 2 0 012 2v2a2 2 0 01-2 2H15"/><path d="M5 8c0-2 1.5-3.5 3.5-3.5.5-1 1.6-1.5 2.6-1.5 1.6 0 2.9 1.2 3 2.8A2.5 2.5 0 0115 8"/><path d="M8.5 12v5M11.5 12v5"/>',
    bag: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V6a3 3 0 016 0v2"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    clip: '<path d="M20 11l-8.5 8.5a5 5 0 01-7-7L13 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L14 7"/>',
    play: '<path d="M7 4l13 8-13 8z"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M7 4.5c2 2 2 13 0 15M17 4.5c-2 2-2 13 0 15"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    pie: '<path d="M12 3a9 9 0 109 9h-9z"/><path d="M15 3.5A9 9 0 0120.5 9H15z"/>',
    bars: '<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="6" width="3" height="12" rx="1"/><rect x="15.5" y="13" width="3" height="5" rx="1"/>',
    trend: '<path d="M4 20h16"/><path d="M5 16l4-5 4 3 6-8"/><path d="M15 6h4v4"/>',
    bolt: '<path d="M13 2L5 14h6l-1 8 8-12h-6z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    bat: '<path d="M19.5 3.5c1 1 .8 2.4-.3 3.5l-9.5 9.5-2.2-2.2 9.5-9.5c1.1-1.1 1.5-2.3 2.5-1.3z"/><path d="M7.5 14.3l2.2 2.2-3 3-2.2-2.2z"/><circle cx="18" cy="18" r="2"/>',
    glove: '<path d="M7 21v-6L4.5 11a1.6 1.6 0 012.6-1.8L8 10.5V5a1.5 1.5 0 013 0v4-5.5a1.5 1.5 0 013 0V9V5a1.5 1.5 0 013 0v8c0 4-2.5 8-6 8z"/>',
    mask: '<path d="M5 6c2-2 12-2 14 0v6c0 4-3 8-7 8s-7-4-7-8z"/><path d="M9 6v13M15 6v13M5 11h14M5.5 15.5h13"/>',
  };
  App.icon = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ''}</svg>`;
  App.eventCard = (e, extra = '', pick) => `
    <${pick ? 'div' : 'a'} class="card ${pick ? 'pickable' : 'link'} ${pick && pick.on ? 'picked' : ''} ${e.status === 'cancelled' ? 'cancelled' : ''} ${App.evTone(e)}" ${pick ? `data-act="pick" data-id="${esc(e.id)}"` : `href="#/event/${esc(e.id)}"`}>${pick ? `<span class="pickmark">${pick.on ? '✓' : ''}</span>` : ''}
      <div class="row">${App.evBadge(e.type)}${App.stBadge(e.status)}${App.isSelfPractice(e) ? '<span class="badge">自主練</span>' : ''}${e.type === 'practice' && App.videos(e).length ? '<span class="badge rec pvid">練習動画</span>' : ''}${App.umpireNeedsCheck(e) ? `<span class="badge ump ${App.umpireAlert(e) ? 'on' : ''}">審判 未確認</span>` : ''}${App.GIFTS.some(([k]) => App.giftNeeds(e, k)) ? `<span class="badge ump ${App.GIFTS.some(([k]) => App.giftAlert(e, k)) ? 'on' : ''}">お礼品 未準備</span>` : ''}<span class="small muted">${esc(App.fmtDate(e.date))} ${esc(App.eventTime(e))}</span></div>
      <div class="title">${esc(App.eventTitle(e))}</div>
      ${e.place ? `<div class="small muted iline">${App.icon('pin')}${esc(e.place)}</div>` : ''}
      ${e.type === 'ground' ? `<div class="small">次に使用：<b>${esc(e.ground_team || '他チーム')}</b>${e.owner ? `　窓口：${esc(e.owner)}` : ''}</div>` : ''}
      ${App.groundNote(e).map((n) => `<div class="small gnote ${n.clash ? 'clash' : ''}">${App.icon(n.clash ? 'warn' : 'field')}${esc(n.text)}</div>`).join('')}${e.type === 'ground' ? '' : extra}
    </${pick ? 'div' : 'a'}>`;
  App.attButtons = (type, tid, pid, small) => {
    const s = App.attStatus(type, tid, pid);
    return `<div class="att${App.drinkExclude(type, tid) ? ' drk' : ''}"${small ? ' style="gap:4px"' : ''}>${['yes', 'no', 'maybe'].map((k) => `<button class="${k} ${s === k ? 'on' : ''}${small ? ' sm' : ''}" data-act="ans" data-tt="${type}" data-tid="${esc(tid)}" data-pid="${esc(pid)}" data-v="${k}">${App.ATT[k]}</button>`).join('')}</div>`;
  };

  // 表示範囲など、端末ごとに覚えておく設定
  App.pref = (k, d) => { try { const v = localStorage.getItem('pref:' + k); return v === null ? d : v; } catch (e) { return d; } };
  App.setPref = (k, v) => { try { localStorage.setItem('pref:' + k, String(v)); } catch (e) { /* noop */ } };
  // 期間の切り替えチップ（data-act="rng" で切り替え、表示をやり直す）
  App.rangeChips = (key, cur, options) => `<div class="chips rng">${options.map(([v, l]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" data-act="rng" data-k="${esc(key)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

  // 分析の表で使う印：カウント（ボール＝緑・ストライク＝黄・アウト＝赤の○）と、走者（ベースの図。走者がいる塁を黄色）
  App.dots = (n, max, kind, label) => `<span class="cdots" role="img" aria-label="${label}">${Array.from({ length: max }, (_, i) => `<i class="cdot cd-${kind}${i < n ? ' on' : ''}"></i>`).join('')}</span>`;
  App.ballIc = (n) => App.dots(n, 3, 'b', `${n}ボール`);
  App.strikeIc = (n) => App.dots(n, 2, 's', `${n}ストライク`);
  App.outIc = (n) => App.dots(n, 2, 'o', `${n}アウト`);
  // key：走者がいる塁（例 '13' や '101'）
  App.baseIc = (key) => {
    const k = String(key || '');
    const on = (n) => (/^[01]{3}$/.test(k) ? k[n - 1] === '1' : k.includes(String(n)));
    const lab = [1, 2, 3].filter(on).length === 3 ? '満塁' : [1, 2, 3].filter(on).length ? `${[1, 2, 3].filter(on).map((n) => ['', '一', '二', '三'][n]).join('・')}塁` : '走者なし';
    const sq = (n, x, y) => `<rect x="${x - 4.6}" y="${y - 4.6}" width="9.2" height="9.2" transform="rotate(45 ${x} ${y})" class="bi${on(n) ? ' on' : ''}"/>`;
    return `<svg class="baseic" viewBox="0 0 34 24" role="img" aria-label="${lab}"><title>${lab}</title>${sq(2, 17, 7)}${sq(3, 6.5, 16.5)}${sq(1, 27.5, 16.5)}</svg>`;
  };
  // マネージャー（スコアの確定・保護・修正）。判定はサーバーと同じ
  App.isManager = () => !!(App.me && App.me.is_manager);
  App.isLocked = (g) => !!g && g.locked === '1';
  App.toast = (msg, err) => {
    if (err && App.jaError) msg = App.jaError(msg);
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast' + (err ? ' err' : '');
    t.hidden = false;
    clearTimeout(App._tt);
    App._tt = setTimeout(() => (t.hidden = true), err ? 4500 : 2200);
  };
  App.setSync = (s) => (document.getElementById('sync').className = 'sync ' + (s === 'ok' ? '' : s));
  App.copy = async (text) => {
    try { await navigator.clipboard.writeText(text); App.toast('コピーしました'); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); App.toast('コピーしました');
    }
  };
  // 下から出るシート（簡易ダイアログ）
  App.sheet = (html, on = {}) => {
    const sh = document.getElementById('sheet');
    const body = document.getElementById('sheet-body');
    body.innerHTML = html;
    sh.hidden = false;
    App._sheetOn = on;
    return body;
  };
  App.closeSheet = () => { document.getElementById('sheet').hidden = true; App._sheetOn = null; };
  // 画面の名前（戻るボタンの上に出す）。ホーム・予定以外の画面
  const PAGE_TITLES = { coupons: 'クーポン', places: '練習試合・グラウンド', mypage: 'マイページ', admin: 'LUMOS 管理', store: '店舗：クーポンの確認', shared: '他チームの記録', tasks: 'タスク', task: 'タスク', 'task-edit': 'タスクの作成・編集', 'score-reqs': 'スコア修正依頼', 'score-req': 'スコア修正依頼', tournaments: '公式戦一覧', tournament: '大会', games: '試合', practice: '練習', more: 'その他', game: '試合詳細', 'game-edit': '試合情報', gamelog: 'スコアの確認（試合の経過）', score: 'スコア入力・修正', lineup: 'メンバー表', stats: '集計', pstats: '選手の成績', analysis: '打撃分析', player: '選手情報', team: 'チーム', teams: 'チーム', venues: '球場', event: '予定の詳細', 'event-edit': '予定の登録・編集', order: 'オーダーを組む', recur: '繰り返し練習の登録', menu: '練習メニュー', templates: '種目テンプレート', goals: '目標・振り返り', polls: '日程調整', poll: '日程調整', 'poll-edit': '日程調整の作成・編集', attmonth: '月の出欠表', attdrinks: '飲み会の出欠表', budget: '部費の管理', 'budget-report': '部費の報告', collection: '集金', 'collection-edit': '集金の作成・編集', purchases: '物品購入', purchase: '物品購入', 'purchase-edit': '物品購入の登録・編集', 'purchase-flow': '物品購入の流れ', carpool: '配車', settings: '設定', report: 'レポート' };
  const NO_HEAD = ['home', 'schedule', 'drinks', 'card'];
  const TAB_ROOTS = ['games', 'practice', 'more', 'coupons', 'places', 'mypage'];
  // アプリ内で移動した画面の履歴（戻るボタンで1つ前に戻れるか）
  const navStack = [];
  App.noteNav = (hash) => { if (navStack.length > 1 && navStack[navStack.length - 2] === hash) navStack.pop(); else if (navStack[navStack.length - 1] !== hash) navStack.push(hash); };
  let backFallback = '';
  App.pageBack = () => {
    if (navStack.length > 1) return history.back();
    App.go(backFallback || '#/home');
  };
  // 画面の上に「画面の名前」と「戻る」を付ける。前からある「‹ ○○」のリンクは、戻る先として使い、隠す
  const addPageHead = (root, r, view) => {
    if (NO_HEAD.includes(r.name) || !App.views[r.name]) return;
    const old = [...root.querySelectorAll('a')].find((a) => /^‹\s*\S/.test(a.textContent.trim()) && !a.classList.contains('btn') && /^#\//.test(a.getAttribute('href') || ''));
    backFallback = old ? old.getAttribute('href') : view.tab && view.tab !== r.name ? `#/${view.tab}` : '#/home';
    const h1 = root.querySelector('h1');
    const title = PAGE_TITLES[r.name] || (h1 ? h1.textContent.trim() : '');
    const back = !TAB_ROOTS.includes(r.name);
    root.insertAdjacentHTML('afterbegin', `<div class="pghead"><div class="pgttl">${esc(title)}</div>${back ? `<div class="pgrow"><button type="button" class="pgback" data-act="pgBack" aria-label="ひとつ前の画面に戻る"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>戻る</button></div>` : ''}</div>`);
    if (old) {
      old.hidden = true;
      // 同じ行にあったボタン（試合情報など）は、戻るボタンの右に並べる
      const row = old.parentElement, pr = root.querySelector('.pghead .pgrow');
      if (row && row !== root && row.classList.contains('row') && pr) {
        [...row.children].filter((c) => c !== old).forEach((c) => pr.appendChild(c));
        row.hidden = true;
      } else if (row && row !== root && [...row.children].every((c) => c.hidden || c.classList.contains('sp'))) row.hidden = true;
    }
  };
  // シートの下の「閉じる」だけの行は、左上の「戻る」と同じなので出さない
  const tidySheet = () => document.querySelectorAll('#sheet-body .actions').forEach((ac) => { const bs = [...ac.children]; if (bs.length === 1 && bs[0].tagName === 'BUTTON' && bs[0].textContent.trim() === '閉じる') ac.hidden = true; });
  new MutationObserver(tidySheet).observe(document.getElementById('sheet-body'), { childList: true });
  App.form = (root) => {
    const o = {};
    root.querySelectorAll('[name]').forEach((el) => {
      if (el.type === 'checkbox') {
        if (el.dataset.multi) { o[el.name] = o[el.name] || []; if (el.checked) o[el.name].push(el.value); }
        else o[el.name] = el.checked ? '1' : '0';
      } else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
      else o[el.name] = el.value.trim();
    });
    // 球場の「その他（直接入力）」
    for (const k of Object.keys(o)) if (k.endsWith('__other')) { const base = k.slice(0, -7); if (o[base] === '__other') o[base] = o[k]; delete o[k]; }
    return o;
  };
  App.confirm = (msg) => window.confirm(msg);

  // ---------- 画面切替 ----------
  App.route = () => {
    const h = location.hash.replace(/^#\/?/, '') || 'home';
    const [pathPart, q] = h.split('?');
    const parts = pathPart.split('/');
    return { name: parts[0], args: parts.slice(1), q: new URLSearchParams(q || '') };
  };
  App.go = (hash) => { if (location.hash === hash) App.render(); else location.hash = hash; };
  // 画面を切り替えるたびに番号を進める。読み込みに時間がかかる画面は、描画前に「まだその画面にいるか」を確かめる
  App.navSeq = 0;
  App.render = () => {
    App.navSeq++;
    // ログインしていない（ログイン画面・飲み会の出欠）ときは下のタブを隠す
    document.getElementById('tabbar').hidden = !App.me;
    if (!App.me) { const m = /^#\/drinks(?:\/(poll\/)?([\w-]+))?/.exec(location.hash); return m ? (m[1] ? App.renderDrinkPoll(m[2]) : App.renderDrinks(m[2])) : App.renderLogin(); }
    if (!App.me.player_id && !App.me.display_name) return App.renderWhoAmI();
    const r = App.route();
    const view = App.views[r.name] || App.views.home;
    const tab = view.tab || r.name;
    document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    const myRoles = App.rolesOf(App.P[App.me.player_id]);
    document.getElementById('who').textContent = (App.me.name || '') + (myRoles.length ? `（${myRoles[0]}）` : App.me.read_only ? '（閲覧のみ）' : App.me.is_leader ? '（管理者）' : '');
    document.body.classList.toggle('ro', !!App.me.read_only);
    App.dirty = false;
    App.leaveGuard = null; App.leaveDiscard = null;
    const root = document.getElementById('app');
    // 同じ画面の描き直し（自動更新など）では、折りたたみの開閉とスクロール位置をそのまま残す
    const same = App._lastHash === location.hash;
    const keepY = same ? window.scrollY : null;
    const foldKey = (d, i) => `${d.id || ''}|${((d.querySelector('summary b') || d.querySelector('summary') || {}).textContent || '').replace(/\s+/g, '').slice(0, 20)}|${i}`;
    const opened = same ? new Map([...root.querySelectorAll('details')].map((d, i) => [foldKey(d, i), d.open])) : null;
    App._lastHash = location.hash;
    try {
      const out = view.render(r);
      root.innerHTML = typeof out === 'string' ? out : out.html;
      addPageHead(root, r, view);
      App._on = (out && out.on) || {};
      if (opened) root.querySelectorAll('details').forEach((d, i) => { const k = foldKey(d, i); if (opened.has(k)) d.open = opened.get(k); });
      if (out && out.after) out.after(root);
      if (keepY != null) window.scrollTo(0, keepY);
    } catch (e) {
      console.error(e);
      root.innerHTML = `<div class="card alert">${esc(App.jaError ? App.jaError(e) : '表示の途中で問題が起きました。画面を読み込み直してください。')}</div>`;
    }
  };

  // クリック・変更の委譲（data-act）
  const handle = async (ev, kind) => {
    const inSheet = ev.target.closest('#sheet-body');
    if (kind === 'click' && ev.target.id === 'sheet') return App.closeSheet();
    const el = ev.target.closest(kind === 'click' ? '[data-act]' : '[data-chg]');
    if (!el) return;
    const act = kind === 'click' ? el.dataset.act : el.dataset.chg;
    const map = inSheet ? App._sheetOn || {} : App._on || {};
    const fn = map[act] || App.globalActs[act];
    if (!fn) return;
    if (kind === 'click') ev.preventDefault();
    // 保存中のボタンは押せないようにする（二重登録を防ぎ、押したことが分かるようにする）
    const btn = kind === 'click' && el.tagName === 'BUTTON' ? el : null;
    if (btn && btn.classList.contains('busy')) return;
    let slow = 0;
    if (btn) slow = setTimeout(() => { btn.classList.add('busy'); btn.disabled = true; }, 250);
    try { await fn(el, ev); } catch (e) { console.error(e); if (!/ログイン/.test(e.message)) App.toast(e.message, true); }
    finally { if (btn) { clearTimeout(slow); btn.classList.remove('busy'); btn.disabled = false; } }
  };
  document.addEventListener('click', (e) => handle(e, 'click'));
  document.addEventListener('change', (e) => handle(e, 'change'));
  document.addEventListener('input', (e) => { if (e.target.closest('#app form, #app .editing')) App.dirty = true; });

  App.globalActs = {
    pgBack: () => App.pageBack(),
    shBack: () => App.closeSheet(),
    lockReq: (el) => App.scoreReqSheet(el.dataset.g),
    newScoreReq: () => App.scoreReqSheet(),
    ans: async (el) => {
      await App.answer(el.dataset.tt, el.dataset.tid, el.dataset.pid, { status: el.dataset.v });
      App.toast(`「${App.ATT[el.dataset.v]}」で回答しました`);
      if (!document.getElementById('sheet').hidden && App._sheetRefresh) App._sheetRefresh();
      App.render();
    },
    close: () => App.closeSheet(),
    venueSel: (el) => { const i = el.closest('.vsel').querySelector('input'); i.hidden = el.value !== '__other'; if (!i.hidden) i.focus(); },
    rng: (el) => { App.setPref(el.dataset.k, el.dataset.v); const y = window.scrollY; App.render(); window.scrollTo(0, y); },
    chip: (el) => {
      const g = el.closest('[data-chipgroup]');
      const input = g.querySelector('input[type=hidden]');
      let vals = input.value ? input.value.split(',') : [];
      const v = el.dataset.v;
      if (g.dataset.multi) vals = vals.includes(v) ? vals.filter((x) => x !== v) : [...vals, v];
      else vals = vals[0] === v ? [] : [v];
      input.value = vals.join(',');
      g.querySelectorAll('[data-act=chip]').forEach((b) => b.classList.toggle('on', vals.includes(b.dataset.v)));
      App.dirty = true;
    },
    back: () => history.back(),
  };

  // ---------- ログイン ----------
  App.renderLogin = () => {
    document.getElementById('tabbar').hidden = true;
    document.getElementById('app').innerHTML = `
      <div class="login card">
        <h1>チームにログイン</h1>
        <p class="small muted">チームの利用パスワードを入力してください。</p>
        <form id="lf"><input type="password" name="pw" inputmode="numeric" autocomplete="current-password" placeholder="パスワード" required>
        <button class="primary block" style="margin-top:10px">ログイン</button></form>
        <p id="lerr" class="small st-no"></p>
        <div class="guestlink"><button class="block" id="drinkBtn">${App.icon('beer')}飲み会の出欠入力をする</button>
        <div class="small muted" style="margin-top:4px">チームの方以外（関係者など）も、パスワードなしで飲み会の出欠を入力・確認できます。</div></div>
      </div>`;
    document.getElementById('drinkBtn').onclick = () => App.renderDrinks();
    document.getElementById('lf').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await App.api('/api/login', { body: { password: e.target.pw.value } });
        await App.boot();
      } catch (err) { document.getElementById('lerr').textContent = err.message; }
    };
  };
  // ---------- 飲み会の出欠（ログイン不要） ----------
  // 飲み会を選ぶ → 名前（フルネーム漢字／カタカナ）を入力して登録 → みんなの出欠を確認。名前はこの端末に記憶
  const GUEST_KEY = 'bs_guest_name';
  const gget = () => { try { return localStorage.getItem(GUEST_KEY) || ''; } catch (e) { return ''; } };
  const gset = (v) => { try { localStorage.setItem(GUEST_KEY, v); } catch (e) { /* noop */ } };
  const pub = async (path, body) => {
    const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `エラー (${r.status})`);
    return j;
  };
  const ATTL = { yes: '参加', no: '不参加', maybe: '未定' };
  // 名前の選び方（ログインなし）：チームのメンバー（ふりがな検索）／登録済みの関係者／新しく名前を入力
  // 値は 'p:選手ID' / 'g:名前' / 'new'
  const whoOpts = (people, gnames, sel, q) => {
    const k = App.kanaNorm(q);
    const hitP = (x) => !k || App.kanaNorm(x.kana).startsWith(k) || App.kanaNorm(x.name).includes(k);
    const hitG = (n) => !k || App.kanaNorm(n).includes(k);
    const mem = people.filter((x) => !x.ob && hitP(x)), ob = people.filter((x) => x.ob && hitP(x)), gs = gnames.filter(hitG);
    const o = (v, t) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
    const n = mem.length + ob.length + gs.length;
    return `<option value="">${k ? (n ? `（${n}人が見つかりました）` : '（該当する名前がありません）') : '（選んでください）'}</option>
      ${mem.length ? `<optgroup label="チームのメンバー">${mem.map((x) => o('p:' + x.id, x.name)).join('')}</optgroup>` : ''}
      ${ob.length ? `<optgroup label="OB・引退">${ob.map((x) => o('p:' + x.id, x.name)).join('')}</optgroup>` : ''}
      ${gs.length ? `<optgroup label="関係者（入力済み）">${gs.map((g) => o('g:' + g, g)).join('')}</optgroup>` : ''}
      <optgroup label="一覧にない方">${o('new', '名前を新しく入力する')}</optgroup>`;
  };
  const whoHtml = (people, gnames, sel) => `<label class="f">名前をさがす</label><input id="gq" placeholder="ふりがなで検索（例：なが）" autocomplete="off">
      <label class="f">名前を選ぶ</label><select id="gsel">${whoOpts(people, gnames, sel, '')}</select>
      <div id="gnew" ${sel === 'new' ? '' : 'hidden'}><input id="gname" placeholder="例：三和 太郎／サンワ タロウ" style="margin-top:6px">
      <div class="small muted">※名前はフルネームを<b>漢字、もしくはカタカナ</b>で入力してください。一度入力すると登録され、次からは一覧から選べます。</div></div>`;
  const whoBind = (people, gnames, onPick) => {
    const sel = document.getElementById('gsel'), q = document.getElementById('gq');
    q.oninput = () => {
      const before = sel.value;
      sel.innerHTML = whoOpts(people, gnames, before, q.value);
      const vis = [...sel.options].filter((op) => op.value && op.value !== 'new');
      if (q.value.trim() && vis.length === 1) sel.value = vis[0].value;
      if (sel.value !== before) sel.onchange();
    };
    sel.onchange = () => { document.getElementById('gnew').hidden = sel.value !== 'new'; onPick(sel.value); };
  };
  const whoVal = () => {
    const v = document.getElementById('gsel').value;
    if (v.startsWith('p:')) return { player_id: v.slice(2), key: v };
    if (v.startsWith('g:')) return { name: v.slice(2), key: v };
    if (v === 'new') { const n = document.getElementById('gname').value.trim(); return n ? { name: n, key: 'g:' + n } : null; }
    return null;
  };
  const savedWho = (people, gnames) => {
    let v = gget();
    if (v && !/^[pg]:/.test(v)) v = 'g:' + v; // 以前の保存形式（名前だけ）
    if (v.startsWith('p:') && people.some((x) => 'p:' + x.id === v)) return v;
    if (v.startsWith('g:')) { const n = gnames.find((g) => g.replace(/\s/g, '') === v.slice(2).replace(/\s/g, '')); if (n) return 'g:' + n; }
    return '';
  };
  const whoName = (w, people) => (w.player_id ? (people.find((x) => x.id === w.player_id) || {}).name : w.name);

  App.renderDrinks = async (eventId, msg) => {
    const seq = ++App.navSeq;
    const stale = () => seq !== App.navSeq;
    document.getElementById('tabbar').hidden = true;
    const root = document.getElementById('app');
    const back = '<button class="sm ghost" data-g="login">‹ ログイン画面へ</button>';
    let d = null;
    try {
      if (!eventId) {
        const { events, polls = [] } = await pub('/api/drinks');
        if (stale()) return;
        root.innerHTML = `<div class="card"><div class="row">${back}</div><h1 class="ih">${App.icon('beer')}飲み会の出欠</h1>
          <p class="small muted">出欠を入力する飲み会を選んでください。</p>
          ${events.map((e) => `<button class="block drinkev" data-g="ev" data-id="${esc(e.id)}"><b>${esc(App.fmtDate(e.date))} ${esc(e.title || '飲み会')}</b><div class="small muted">${esc([e.start_time ? e.start_time + (e.end_time ? '〜' + e.end_time : '') : '', e.place].filter(Boolean).join('　'))}</div></button>`).join('') || (polls.length ? '' : '<p class="muted">これからの飲み会はありません</p>')}
          ${polls.length ? `<h2 style="margin-top:12px">日にちを決めている飲み会</h2><p class="small muted">候補日ごとに、参加できるかを回答してください。</p>
          ${polls.map((pl) => `<button class="block drinkev" data-g="poll" data-id="${esc(pl.id)}"><b>${esc(pl.title || '飲み会')}</b><span class="badge s-tentative" style="margin-left:6px">日程調整中</span><div class="small muted">候補 ${pl.options.map((o) => esc(App.fmtDate(o.date))).join('・')}${pl.deadline ? `<br>回答期限 ${esc(App.fmtDT(pl.deadline))}` : ''}</div></button>`).join('')}` : ''}</div>`;
      } else {
        d = await pub('/api/drinks/' + encodeURIComponent(eventId));
        if (stale()) return;
        const e = d.event;
        const people = d.people || [];
        const gnames = d.guests.map((g) => g.name);
        const all = [...d.members.map((m) => ({ ...m, member: true })), ...d.guests];
        const grp = (k) => all.filter((x) => x.status === k);
        const sel = savedWho(people, gnames);
        const curOf = (v) => (v.startsWith('p:') ? d.members.find((m) => m.player_id === v.slice(2)) : v.startsWith('g:') ? d.guests.find((g) => g.name === v.slice(2)) : null) || {};
        const cur = curOf(sel);
        root.innerHTML = `<div class="card"><div class="row"><button class="sm ghost" data-g="list">‹ 飲み会を選ぶ</button><span class="sp"></span>${back}</div>
          <h1 class="ih">${App.icon('beer')}${esc(e.title || '飲み会')}</h1>
          <dl class="kv"><dt>日付</dt><dd>${esc(App.fmtDate(e.date, true))}</dd>${e.start_time ? `<dt>時間</dt><dd>${esc(e.start_time)}${e.end_time ? '〜' + esc(e.end_time) : ''}</dd>` : ''}${e.place || App.safeUrl(e.place_url) ? `<dt>場所</dt><dd>${esc(e.place || '')}${App.safeUrl(e.place_url) ? `<div><a href="${esc(App.safeUrl(e.place_url))}" target="_blank" rel="noopener">お店・地図を開く</a></div>` : ''}</dd>` : ''}${e.fee ? `<dt>会費</dt><dd>${esc(e.fee)}</dd>` : ''}${e.note ? `<dt>備考</dt><dd style="white-space:pre-wrap">${esc(e.note)}</dd>` : ''}</dl></div>
          ${msg ? `<div class="card ok small"><b>${esc(msg)}</b></div>` : ''}
          <h2>出欠を入力する</h2>
          <div class="card">${whoHtml(people, gnames, sel)}
            <label class="f">出欠</label><div class="att3">${['yes', 'no', 'maybe'].map((k) => `<button data-g="st" data-v="${k}" class="${cur.status === k ? 'on-' + k : ''}">${ATTL[k]}</button>`).join('')}</div>
            <label class="f">ひとこと（任意）</label><input id="gcm" value="${esc(cur.comment || '')}" placeholder="例：遅れて参加します">
            <p id="gerr" class="small st-no"></p></div>
          <h2>みんなの出欠</h2>
          <div class="card"><div class="counts"><div><b class="st-yes">${grp('yes').length}</b><span class="small">参加</span></div><div><b class="st-maybe">${grp('maybe').length}</b><span class="small">未定</span></div><div><b class="st-no">${grp('no').length}</b><span class="small">不参加</span></div></div>
            ${['yes', 'maybe', 'no'].map((k) => grp(k).length ? `<h3 class="st-${k}">${ATTL[k]}（${grp(k).length}）</h3><div>${grp(k).map((x) => `<span class="badge attb" style="margin:2px">${esc(x.name)}${x.member ? '' : '<i class="gtagx">関係者</i>'}${String(x.comment || '').trim() ? `<span class="msgm">${App.MSG_ICON || ''}</span>` : ''}</span>`).join('')}</div>` : '').join('')}
            ${(() => { const ms = ['yes', 'maybe', 'no'].flatMap((k) => grp(k).filter((x) => String(x.comment || '').trim()).map((x) => ({ k, x }))); return ms.length ? `<h3 class="msgh"><span class="msgm">${App.MSG_ICON || ''}</span>ひとこと（${ms.length}）</h3><ul class="msgl">${ms.map(({ k, x }) => `<li><div class="row" style="gap:6px"><b>${esc(x.name)}</b><span class="tiny st-${k} msgst">${ATTL[k]}</span></div><div class="msgt">${esc(String(x.comment).trim())}</div></li>`).join('')}</ul>` : ''; })()}
            ${!all.length ? '<p class="small muted">まだ誰も入力していません</p>' : ''}</div>`;
        whoBind(people, gnames, (v) => {
          const c = curOf(v);
          root.querySelectorAll('[data-g=st]').forEach((b) => { b.className = c.status === b.dataset.v ? 'on-' + b.dataset.v : ''; });
          document.getElementById('gcm').value = c.comment || '';
        });
        root.dataset.ev = e.id;
      }
    } catch (err) { if (stale()) return; root.innerHTML = `<div class="card"><p class="st-no">${esc(err.message)}</p><button data-g="login">ログイン画面へ</button></div>`; }
    root.onclick = async (ev) => {
      const b = ev.target.closest('[data-g]');
      if (!b) return;
      const g = b.dataset.g;
      if (g === 'login') { root.onclick = null; App.renderLogin(); }
      else if (g === 'list') App.renderDrinks();
      else if (g === 'ev') App.renderDrinks(b.dataset.id);
      else if (g === 'poll') App.renderDrinkPoll(b.dataset.id);
      else if (g === 'st') {
        const w = whoVal();
        if (!w) { document.getElementById('gerr').textContent = '名前を選ぶか、入力してください'; return; }
        try {
          await pub('/api/drinks/' + encodeURIComponent(root.dataset.ev), { player_id: w.player_id, name: w.name, status: b.dataset.v, comment: document.getElementById('gcm').value.trim() });
          gset(w.key);
          App.renderDrinks(root.dataset.ev, `${whoName(w, d.people || [])}さんの出欠を「${ATTL[b.dataset.v]}」で登録しました`);
        } catch (err) { document.getElementById('gerr').textContent = err.message; }
      }
    };
  };
  // 飲み会の日程調整（候補日ごとに回答）。ログイン不要
  App.renderDrinkPoll = async (pollId, msg) => {
    const seq = ++App.navSeq;
    document.getElementById('tabbar').hidden = true;
    const root = document.getElementById('app');
    const back = '<button class="sm ghost" data-g="login">‹ ログイン画面へ</button>';
    let d;
    try { d = await pub('/api/drinks/poll/' + encodeURIComponent(pollId)); if (seq !== App.navSeq) return; }
    catch (err) { if (seq !== App.navSeq) return; root.innerHTML = `<div class="card"><p class="st-no">${esc(err.message)}</p><button data-g="list">飲み会を選ぶ</button></div>`; root.onclick = (ev) => { if (ev.target.closest('[data-g]')) App.renderDrinks(); }; return; }
    const p = d.poll, opts = d.options, people = d.people || [];
    const gnames = [...new Map(opts.flatMap((o) => o.guests).map((g) => [g.name.replace(/\s/g, ''), g.name])).values()];
    const ansOf = (v) => {
      const r = {}; let cm = '';
      for (const o of opts) {
        const x = v.startsWith('p:') ? o.members.find((m) => m.player_id === v.slice(2)) : v.startsWith('g:') ? o.guests.find((g) => g.name === v.slice(2)) : null;
        if (x) { r[o.id] = x.status; cm = x.comment || cm; }
      }
      return { r, cm };
    };
    const sel = savedWho(people, gnames);
    const cur = ansOf(sel);
    const open = p.status === 'open';
    const optCard = (o) => {
      const all = [...o.members.map((m) => ({ ...m, member: true })), ...o.guests];
      const n = (k) => all.filter((x) => x.status === k);
      return `<div class="card" data-o="${esc(o.id)}"><div class="row"><b>${esc(App.fmtDate(o.date, true))}</b><span class="small">${esc(o.start_time || '')}${o.end_time ? '〜' + esc(o.end_time) : ''}</span></div>
        ${o.place ? `<div class="small muted">${esc(o.place)}</div>` : ''}
        ${open ? `<div class="att3" style="margin-top:6px">${['yes', 'no', 'maybe'].map((k) => `<button data-g="pick" data-v="${k}" class="${cur.r[o.id] === k ? 'on-' + k : ''}">${ATTL[k]}</button>`).join('')}</div>` : ''}
        <div class="small" style="margin-top:6px"><span class="st-yes">参加 ${n('yes').length}</span>・<span class="st-maybe">未定 ${n('maybe').length}</span>・<span class="st-no">不参加 ${n('no').length}</span></div>
        ${n('yes').length + n('maybe').length ? `<div>${['yes', 'maybe'].map((k) => n(k).map((x) => `<span class="badge" style="margin:2px"><span class="st-${k}">${ATTL[k]}</span> ${esc(x.name)}${x.member ? '' : '<i class="gtagx">関係者</i>'}</span>`).join('')).join('')}</div>` : ''}</div>`;
    };
    root.innerHTML = `<div class="card"><div class="row"><button class="sm ghost" data-g="list">‹ 飲み会を選ぶ</button><span class="sp"></span>${back}</div>
      <h1 class="ih">${App.icon('beer')}${esc(p.title || '飲み会')}</h1><span class="badge s-tentative">${open ? '日程調整中' : '締め切り'}</span>
      ${p.note ? `<div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(p.note)}</div>` : ''}
      ${p.deadline ? `<div class="small muted" style="margin-top:4px">回答期限 ${esc(App.fmtDT(p.deadline))}</div>` : ''}
      <div class="small muted" style="margin-top:4px">日にちが決まったら、この飲み会の出欠にそのまま引き継がれます。</div></div>
      ${msg ? `<div class="card ok small"><b>${esc(msg)}</b></div>` : ''}
      ${open ? `<h2>名前</h2><div class="card">${whoHtml(people, gnames, sel)}</div>` : ''}
      <h2>候補日ごとの回答</h2>${opts.map(optCard).join('')}
      ${open ? `<div class="card"><label class="f">ひとこと（任意）</label><input id="gcm" value="${esc(cur.cm)}" placeholder="例：12/4は遅れて参加します">
        <p id="gerr" class="small st-no"></p><button class="primary block" data-g="send">回答する</button></div>` : ''}`;
    const pick = { ...cur.r };
    const paint = () => root.querySelectorAll('[data-o]').forEach((c) => c.querySelectorAll('[data-g="pick"]').forEach((b) => { b.className = pick[c.dataset.o] === b.dataset.v ? 'on-' + b.dataset.v : ''; }));
    if (open) whoBind(people, gnames, (v) => {
      const a = ansOf(v);
      for (const k of Object.keys(pick)) delete pick[k];
      Object.assign(pick, a.r); document.getElementById('gcm').value = a.cm; paint();
    });
    root.onclick = async (ev) => {
      const b = ev.target.closest('[data-g]');
      if (!b) return;
      const g = b.dataset.g;
      if (g === 'login') { root.onclick = null; App.renderLogin(); }
      else if (g === 'list') App.renderDrinks();
      else if (g === 'pick') { pick[b.closest('[data-o]').dataset.o] = b.dataset.v; paint(); }
      else if (g === 'send') {
        const err = document.getElementById('gerr');
        const w = whoVal();
        if (!w) { err.textContent = '名前を選ぶか、入力してください'; return; }
        if (!Object.keys(pick).length) { err.textContent = '候補日ごとに参加・不参加・未定を選んでください'; return; }
        try {
          await pub('/api/drinks/poll/' + encodeURIComponent(p.id), { player_id: w.player_id, name: w.name, answers: pick, comment: document.getElementById('gcm').value.trim() });
          gset(w.key);
          App.renderDrinkPoll(p.id, `${whoName(w, people)}さんの回答を登録しました`);
          window.scrollTo(0, 0);
        } catch (e2) { err.textContent = e2.message; }
      }
    };
  };
  App.renderWhoAmI = () => {
    const all = App.allPlayers();
    const label = (p) => App.pname(p.id) + (p.active === '0' ? '（OB・引退）' : '');
    document.getElementById('app').innerHTML = `
      <div class="card"><h1>あなたは誰ですか？</h1>
      <p class="small muted">出欠の回答と、更新者の表示に使います。この端末に記憶されます。</p>
      ${all.length ? `<label class="f">名前をさがす</label><input id="wq" placeholder="ふりがなで検索（例：なが）" autocomplete="off">
      <label class="f">名前を選ぶ</label><select id="wsel"></select>
      <div class="small muted" id="wcnt"></div>
      <button class="primary block" data-act="pick" style="margin-top:8px">この名前で始める</button>
      <div class="small muted" style="margin-top:6px">OB・引退した人は閲覧のみです（飲み会の出欠は回答できます）。</div>` : '<p class="small">まだ選手が登録されていません。名前を入力して始めてください（後で「その他 › チーム」から登録できます）。</p>'}
      <label class="f" style="margin-top:14px">一覧にない場合（関係者など。閲覧のみになります）</label>
      <div class="row"><input id="dn" placeholder="表示名" style="flex:1"><button data-act="named">決定</button></div></div>`;
    const sel = document.getElementById('wsel');
    const fill = (q) => {
      if (!sel) return;
      const hit = all.filter((p) => App.matchPlayer(p, q));
      const act = hit.filter((p) => p.active !== '0'), ob = hit.filter((p) => p.active === '0');
      sel.innerHTML = (hit.length ? '' : '<option value="">該当する名前がありません</option>') + (act.length ? `<optgroup label="現役">${act.map((p) => `<option value="${esc(p.id)}">${esc(label(p))}</option>`).join('')}</optgroup>` : '') + (ob.length ? `<optgroup label="OB・引退">${ob.map((p) => `<option value="${esc(p.id)}">${esc(label(p))}</option>`).join('')}</optgroup>` : '');
      if (!q && hit.length) sel.insertAdjacentHTML('afterbegin', '<option value="" selected>（選んでください）</option>');
      document.getElementById('wcnt').textContent = q ? `${hit.length}人が見つかりました` : `${all.length}人`;
    };
    fill('');
    const wq = document.getElementById('wq');
    if (wq) wq.oninput = () => fill(wq.value);
    App._on = {
      pick: async () => { if (!sel.value) return App.toast('名前を選んでください', true); App.me = await App.api('/api/me', { body: { player_id: sel.value } }); App.render(); },
      named: async () => { const v = document.getElementById('dn').value.trim(); if (!v) return; App.me = await App.api('/api/me', { body: { display_name: v } }); App.render(); },
    };
  };

  // ---------- 他端末の更新を検知 ----------
  App.poll = async () => {
    if (!App.me || document.hidden) return;
    try {
      const { version } = await App.api('/api/version');
      if (version !== App.version) {
        const editing = App.dirty || !document.getElementById('sheet').hidden || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName);
        if (editing) {
          App.setSync('stale');
          const b = document.getElementById('banner');
          b.innerHTML = '他の端末で更新がありました <button class="sm" id="reload">最新を表示</button>';
          b.hidden = false;
          document.getElementById('reload').onclick = async () => { b.hidden = true; await App.load(); App.render(); };
        } else {
          await App.load();
          App.render();
        }
      } else App.setSync('ok');
    } catch (e) { App.setSync('err'); }
  };

  App.boot = async () => {
    try { App.me = await App.api('/api/me'); } catch (e) { App.me = null; return App.render(); }
    await App.load();
    App.render();
  };
  App.start = () => {
    // 保存していない変更がある画面（App.leaveGuard）から移動するときは確認する
    let lastHash = location.hash, skip = false;
    App.noteNav(location.hash);
    window.addEventListener('hashchange', () => {
      if (skip) { skip = false; return; }
      const msg = App.leaveGuard && App.leaveGuard();
      if (msg && !window.confirm(msg)) { skip = true; location.hash = lastHash; return; }
      if (msg && App.leaveDiscard) App.leaveDiscard();
      // 同じ画面で絞り込み（年・期間など ?以降）だけ変わったときは、スクロール位置をそのままにする
      const samePage = lastHash.split('?')[0] === location.hash.split('?')[0];
      const y0 = window.scrollY;
      lastHash = location.hash;
      App.noteNav(location.hash);
      document.getElementById('banner').hidden = true; App.closeSheet(); App.render(); window.scrollTo(0, samePage ? y0 : 0);
    });
    window.addEventListener('beforeunload', (e) => { if (App.leaveGuard && App.leaveGuard()) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => !document.hidden && App.poll());
    setInterval(App.poll, 15000);
    // iPhoneで、キーボードを閉じたあとや画面の高さが変わったあとに、下のタブが画面の途中に浮いたままになるのを直す
    const bar = document.getElementById('tabbar');
    let fixT = 0;
    const fixBar = () => {
      clearTimeout(fixT);
      fixT = setTimeout(() => {
        bar.style.display = 'none';
        void bar.offsetHeight; // 位置を計算し直させる
        bar.style.display = '';
        if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) window.scrollTo(window.scrollX, window.scrollY);
      }, 120);
    };
    document.addEventListener('focusout', fixBar);
    window.addEventListener('orientationchange', fixBar);
    window.addEventListener('pageshow', fixBar);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', fixBar);
    // オープニング・使い方（表示中もデータの読み込みは裏で進める）
    if (App.introOnStart) App.introOnStart();
    App.boot();
  };
})();
