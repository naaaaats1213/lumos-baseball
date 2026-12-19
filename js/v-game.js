// 試合：一覧、試合情報、メンバー表、スコア入力・修正、試合詳細
(function () {
  'use strict';
  const A = window.App;
  const E = window.Engine;
  const esc = A.esc;
  const opt = A.opt;
  const HALF = { top: '表', bottom: '裏' };

  const sideTeam = (g, side) => ((g.our_side === 'top') === (side === 'top') ? g.our_team_id : g.opp_team_id);
  const teamSideOf = (g, teamId) => { const our = g.our_side === 'top' ? 'top' : 'bottom'; return teamId === g.our_team_id ? our : our === 'top' ? 'bottom' : 'top'; };
  // DH：'0'=なし、'1'=DHあり（投手の代わりに打つ）、'2'=DHあり（全位置：投手以外の守備の選手の代わりに打つ）
  // 過去の試合（今日より前）のスコア入力では、OB・引退の選手も選べる（在籍中に戻さなくてよい）
  const isPastGame = (g) => !!g.date && g.date < A.today();
  A.isPastGame = isPastGame;
  A.gamePlayers = (g, teamId) => {
    const act = A.teamPlayers(teamId);
    const used = new Set(A.S.lineup_entries.filter((x) => x.game_id === g.id).map((x) => x.player_id).concat(A.S.plays.filter((x) => x.game_id === g.id).map((x) => x.sub_player_id)).filter(Boolean));
    const ob = A.teamPlayers(teamId, true).filter((p) => p.active === '0' && (isPastGame(g) || used.has(p.id)));
    return [...act, ...ob];
  };
  const obMark = (p) => (p && p.active === '0' ? '（OB）' : '');
  const dhMode = (g, teamId) => String((teamId === g.our_team_id ? g.use_dh_our : g.use_dh_opp) || '0');
  const dhFor = (g, teamId) => dhMode(g, teamId) !== '0';
  const DH_LABEL = { 0: 'DHなし', 1: 'DHあり（投手）', 2: 'DHあり（全位置）' };
  const dhSelect = (name, cur, attrs = '') => `<select name="${name}" ${attrs}>${['0', '1', '2'].map((v) => `<option value="${v}" ${String(cur || '0') === v ? 'selected' : ''}>${DH_LABEL[v]}</option>`).join('')}</select>`;
  A.sideTeam = sideTeam;

  // 打順・交代を考慮した選手名（試合日の背番号）
  const pn = (g, pid, snap) => {
    if (!pid) return snap || '（未設定）';
    const p = A.P[pid];
    const n = A.numberOf(pid, g.date);
    return `${p ? p.name : snap || '?'}${n !== '' ? ' #' + n : ''}`;
  };

  // ---------- 一覧 ----------
  A.views.games = {
    render(r) {
      const y = r.q.has('y') ? r.q.get('y') : A.curSeason();
      const games = A.S.games.filter((g) => !y || g.date.startsWith(y));
      const years = [...new Set(A.S.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
      let w = 0, l = 0, d = 0;
      // 相手チームごとの通算戦績（全シーズン、終わった試合）
      const h2h = {};
      for (const g of A.S.games) {
        if (!g.opp_team_id) continue;
        const res = A.gameLine(g).res;
        if (!res) continue;
        const o = (h2h[g.opp_team_id] = h2h[g.opp_team_id] || { w: 0, l: 0, d: 0 });
        if (res === '勝') o.w++; else if (res === '負') o.l++; else if (res === '分') o.d++;
      }
      const h2hHtml = (id) => { const o = h2h[id]; if (!o || !(o.w + o.l + o.d)) return ''; return `<span class="h2h"><span class="tiny muted">通算</span><b>${o.w}勝${o.l}敗${o.d ? `${o.d}分` : ''}</b></span>`; };
      const cards = games.map((g) => {
        const s = A.gameLine(g);
        if (s.res === '勝') w++; else if (s.res === '負') l++; else if (s.res === '分') d++;
        return `<a class="card link${/^(公式戦|大会)/.test(g.category || '') ? ' gofficial' : ''}" href="#/game/${esc(g.id)}"><div class="row"><span class="small muted">${esc(A.fmtDate(g.date, true))} ${esc(g.category || '')}${g.tournament ? '・' + esc(g.tournament) : ''}</span><span class="sp"></span>
          ${s.res ? `<span class="badge ${s.res === '勝' ? 's-confirmed' : s.res === '負' ? 's-cancelled' : ''}">${g.end_reason ? esc(g.end_reason) + ' ' : ''}${s.res}</span>` : (g.status === 'live' ? '<span class="lz-livetag"><i aria-hidden="true"></i>LIVE中</span>' : `<span class="badge s-tentative">${g.status === 'scheduled' ? '予定' : '記録中'}</span>`)}</div>
          <div class="row" style="align-items:center;gap:8px"><div class="title" style="flex:1;min-width:0">vs ${esc(A.teamName(g.opp_team_id))} <span class="score">${s.our} - ${s.opp}</span></div>${h2hHtml(g.opp_team_id)}</div>
          ${A.progressHtml(g, s)}
          <div class="row small muted" style="gap:6px">${esc(g.ballpark || '')}${g.side_unknown === '1' ? '' : `　${g.our_side === 'top' ? '先攻' : '後攻'}`}<span class="sp"></span>${A.recBadges(g)}</div></a>`;
      });
      // 試合の予定（公式戦・オープン戦・練習試合）
      const range = Number(A.pref('gameRange', 31));
      const t = A.today();
      const plans = A.S.events.filter((e) => A.isGameType(e.type) && e.status !== 'cancelled' && e.date >= t && (!range || e.date <= A.addDays(t, range)));
      const me = A.me.player_id;
      const planHtml = plans.map((e) => {
        const s = A.attSummary('event', e.id);
        const g = e.game_id && A.G[e.game_id];
        const mine = me ? A.attStatus('event', e.id, me) : null;
        return `<div class="card plan ${e.status === 'tentative' ? 'tent' : ''} ${A.evTone(e)}">
          <a class="link" href="#/event/${esc(e.id)}" style="color:inherit;display:block">
            <div class="row">${A.evBadge(e.type)}${A.stBadge(e.status)}${A.umpireNeedsCheck(e) ? `<span class="badge ump ${A.umpireAlert(e) ? 'on' : ''}">審判 未確認</span>` : ''}${A.GIFTS.some(([k]) => A.giftNeeds(e, k)) ? `<span class="badge ump ${A.GIFTS.some(([k]) => A.giftAlert(e, k)) ? 'on' : ''}">お礼品 未準備</span>` : ''}</div>
            <div class="row" style="margin-top:2px"><b style="font-size:16px">${esc(A.fmtDate(e.date))}</b><span class="small muted">${esc(A.eventTime(e))}</span></div>
            <div class="title">${esc(A.eventTitle(e))}</div>
            ${e.place ? `<div class="small muted iline">${A.icon('pin')}${esc(e.place)}</div>` : ''}
            <div class="small" style="margin-top:4px"><span class="st-yes">参加${A.pmHtml(s.yes)}</span>・<span class="st-maybe">未定${s.maybe.length}</span>・<span class="muted">未回答${s.unanswered.length}</span>${mine ? `　自分：<b class="st-${mine}">${A.ATT[mine]}</b>` : ''}</div>
          </a>
          <div class="row" style="margin-top:8px">${g ? `<a class="btn sm" href="#/lineup/${esc(g.id)}">メンバー表</a><a class="btn sm" href="#/score/${esc(g.id)}">スコア入力</a>` : `<button class="sm" data-act="mkGame" data-id="${esc(e.id)}">試合記録を作成</button>`}</div>
        </div>`;
      }).join('');
      // 動画の一覧から取り込んだが、どの試合か決められなかった動画
      let um = [];
      try { um = JSON.parse(A.setting('video_unmatched', '[]')) || []; } catch (e) { um = []; }
      const unmatchedHtml = um.length ? `<details class="card umv"><summary><b>試合が見つからない動画 ${um.length}件</b><div class="small muted">日付の試合記録がないため、どの試合か決められなかった動画です。${A.me.is_leader ? '「試合に追加」で結びつけてください。' : ''}</div></summary>
        ${um.map((v, i) => `<div class="umrow"><div class="small"><b>${esc(A.fmtDate(v.date, true))}</b> ${esc(v.title)}${v.label ? `<span class="muted">（${esc(v.label)}）</span>` : ''}</div>
          <div class="row" style="gap:6px;margin-top:4px"><a class="btn sm vbtn" href="${esc(v.url)}" target="_blank" rel="noopener">${A.icon('play')}見る</a>${A.me.is_leader ? `<button class="sm" data-act="umAdd" data-i="${i}">試合に追加</button><button class="sm ghost" data-act="umDel" data-i="${i}">一覧から外す</button>` : ''}</div></div>`).join('')}</details>` : '';
      const umSave = async (list) => { await A.api('/api/settings', { body: { video_unmatched: JSON.stringify(list) } }); await A.load(); A.render(); };
      return {
        html: `<div class="row" style="gap:6px;flex-wrap:wrap"><h1 style="flex:1">試合</h1>${A.canEditEvents() ? '<button class="primary sm" data-act="newPlan">＋試合の予定</button>' : ''}<button class="sm" data-act="newScoreReq">${A.icon('fix')}スコア修正依頼</button></div>
          ${(() => { const todo = A.scoreReqTodo(), open = A.scoreReqOpen(); return open.length ? `<a class="card link row reqnote" href="#/score-reqs?f=${todo.length ? 'me' : 'open'}">${A.icon('fix')}<span style="flex:1">スコア修正依頼：対応中 <b>${open.length}件</b>${todo.length ? `（あなたの番 <b>${todo.length}件</b>）` : ''}</span><span class="small muted">一覧 ›</span></a>` : ''; })()}
          <h2>試合の予定</h2>
          ${A.rangeChips('gameRange', range, [[14, '2週間'], [31, '1か月'], [92, '3か月'], [0, 'すべて']])}
          ${planHtml || `<div class="card muted">${range ? 'この期間に' : ''}試合の予定はありません</div>`}
          <h2>試合結果<span class="sp"></span><button class="ghost sm" data-act="new">＋記録だけ作成</button></h2>
          <div class="fsel"><label><span class="tiny muted">シーズン</span><select data-chg="y"><option value="">すべて</option>${years.map((x) => `<option value="${x}" ${y === x ? 'selected' : ''}>${x}年</option>`).join('')}</select></label></div>
          <div class="row" style="gap:8px;margin:6px 0"><a class="btn iconbtn" href="#/tournaments?y=${esc(y || A.curSeason())}">${A.icon('trophy')}<span>公式戦一覧</span></a><a class="btn iconbtn" href="#/score-reqs">${A.icon('fix')}<span>修正依頼の一覧</span></a></div>
          <div class="card"><div class="counts"><div><b>${games.length}</b><span class="small">試合</span></div><div><b class="st-yes">${w}</b><span class="small">勝</span></div><div><b class="st-no">${l}</b><span class="small">敗</span></div><div><b>${d}</b><span class="small">分</span></div></div></div>
          ${cards.join('') || '<div class="card muted">試合記録はまだありません</div>'}
          ${unmatchedHtml}`,
        on: {
          new: () => A.go('#/game-edit/new'),
          newPlan: () => A.go(`#/event-edit/new?type=open&date=${A.addDays(t, 7)}`),
          mkGame: (el) => A.createGameFromEvent(A.E[el.dataset.id]),
          y: (el) => A.go(`#/games?y=${el.value}`),
          umDel: async (el) => { if (!confirm('この動画を一覧から外しますか？（試合には登録されません）')) return; await umSave(um.filter((_, i) => i !== Number(el.dataset.i))); },
          umAdd: (el) => {
            const v = um[Number(el.dataset.i)];
            const near = A.S.games.filter((g) => Math.abs(Date.parse(g.date) - Date.parse(v.date)) <= 7 * 86400e3).sort((a, b) => a.date.localeCompare(b.date));
            A.sheet(`<h2>どの試合の動画ですか？</h2><div class="small muted">${esc(A.fmtDate(v.date))} ${esc(v.title)}</div>
              ${near.map((g) => `<button class="block" style="margin-top:6px" data-act="umPick" data-g="${esc(g.id)}">${esc(A.fmtDate(g.date))} vs ${esc(A.teamName(g.opp_team_id))}</button>`).join('') || '<div class="card muted">前後1週間に試合記録がありません。先に試合記録を作成してください。</div>'}`, {
              umPick: async (b) => {
                const g = A.G[b.dataset.g];
                const lines = String(g.video_url || '').split('\n').filter((l) => l.trim());
                if (!lines.some((l) => l.split(/\s+/)[0] === v.url)) lines.push(v.label ? `${v.url} ${v.label}` : v.url);
                await A.update('games', g.id, { video: '1', video_url: lines.join('\n') }, '試合に動画を追加しました');
                A.closeSheet();
                await umSave(um.filter((x) => x !== v));
              },
            });
          },
        },
      };
    },
  };

  // 予定から試合記録を作成
  A.createGameFromEvent = async (e) => {
    const own = A.ownTeam();
    if (!own) return A.toast('先に自チームを登録してください', true);
    const ops = [];
    let opp = e.opponent_team_id;
    if (!opp) {
      const name = e.opponent_name || '対戦相手未定';
      const exist = A.S.teams.find((t) => t.name === name);
      if (exist) opp = exist.id;
      else { opp = A.uid(); ops.push({ op: 'create', table: 'teams', id: opp, data: { name, is_own: '0' } }); }
    }
    const gid = A.uid();
    ops.push({ op: 'create', table: 'games', id: gid, data: { event_id: e.id, date: e.date, ballpark: e.place, start_time: e.start_time, category: e.type === 'official' ? '公式戦' : 'オープン戦', tournament: e.type === 'official' ? e.title : '', tournament_id: e.type === 'official' ? (((A.S.tournaments || []).find((t) => t.name === e.title && String(t.season) === String(e.date).slice(0, 4)) || {}).id || '') : '', our_team_id: own.id, opp_team_id: opp, our_side: 'top', innings: A.setting('default_innings', '7'), use_dh_our: '0', use_dh_opp: '0', status: 'scheduled', score_mode: 'plays' } });
    ops.push({ op: 'update', table: 'events', id: e.id, data: { game_id: gid, opponent_team_id: opp } });
    await A.batch(ops, '試合記録を作成しました。先攻・後攻などを確認してください');
    A.go(`#/game-edit/${gid}?next=lineup`);
  };

  // ---------- 試合情報の登録・編集 ----------
  A.views['game-edit'] = {
    tab: 'games',
    render(r) {
      const id = r.args[0];
      const isNew = id === 'new';
      const own = A.ownTeam();
      const g = isNew ? { date: A.today(), our_team_id: own ? own.id : '', our_side: 'top', innings: A.setting('default_innings', '7'), category: 'オープン戦', status: 'scheduled', score_mode: 'plays' } : A.G[id];
      if (!g) return '<div class="card">試合が見つかりません</div>';
      if (!isNew && g.locked === '1' && !A.isManager()) return A.lockedNotice(g);
      const teams = A.S.teams;
      const tourOpts = (yr, cur) => (A.S.tournaments || []).filter((t) => String(t.season) === String(yr)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ja')).map((t) => `<option value="${esc(t.id)}" ${cur === t.id ? 'selected' : ''}>${esc(t.name)}（${t.format === 'league' ? 'リーグ戦' : 'トーナメント'}）</option>`).join('');
      const isOff = (c) => c === '公式戦' || c === '大会';
      const html = `<h1>${isNew ? '試合を登録' : '試合情報'}</h1><form id="gf" class="card">
        <div class="grid2"><div><label class="f">日付</label><input type="date" name="date" value="${esc(g.date)}" required></div><div><label class="f">開始時間</label><input type="time" name="start_time" value="${esc(g.start_time || '')}"></div></div>
        <label class="f">球場</label>${A.venueSelect('ballpark', g.ballpark || '')}
        <div class="grid2"><div><label class="f">天気</label><select name="weather"><option value="">-</option>${[...A.WEATHER, ...(g.weather && !A.WEATHER.includes(g.weather) ? [g.weather] : [])].map((w) => opt(w, w, g.weather)).join('')}</select></div>
        <div><label class="f">区分</label><select name="category">${A.GAME_CATS.map((c) => opt(c, c, g.category)).join('')}</select></div></div>
        <div id="tourBox" ${isOff(g.category) ? '' : 'hidden'}><label class="f">大会</label>
          <div class="row" style="gap:6px"><select name="tournament_id" style="flex:1"><option value="">（大会を選ぶ）</option>${tourOpts((g.date || A.today()).slice(0, 4), g.tournament_id || '')}<option value="__new">＋新しい大会を追加</option></select><button type="button" class="sm" data-act="tRen">名前を直す</button></div>
          <div class="tiny muted">大会を選ぶと、公式戦一覧の対戦表と結果につながります。</div></div>
        <label class="f" id="tnLab">${isOff(g.category) ? '大会名（大会を選ぶと自動で入ります）' : '大会名・試合名（任意）'}</label><input name="tournament" value="${esc(g.tournament || '')}">
        <label class="f">自チーム</label><select name="our_team_id">${teams.map((t) => opt(t.id, t.name, g.our_team_id)).join('')}</select>
        <label class="f">対戦相手</label><select name="opp_team_id"><option value="">選択してください</option>${A.teamOptions(teams.filter((t) => t.id !== g.our_team_id), g.opp_team_id)}${opt('__new', '＋新しいチームを登録')}</select>
        <input name="new_opp" placeholder="新しいチーム名" hidden style="margin-top:6px">
        <label class="f">自チームは</label><div class="seg"><button type="button" class="${g.our_side === 'top' ? 'on' : ''}" data-act="side" data-v="top">先攻（表）</button><button type="button" class="${g.our_side !== 'top' ? 'on' : ''}" data-act="side" data-v="bottom">後攻（裏）</button></div>
        <input type="hidden" name="our_side" value="${esc(g.our_side || 'top')}"><input type="hidden" name="side_unknown" value="${esc(g.side_unknown || '0')}">
        ${g.side_unknown === '1' ? '<div class="small muted">先攻・後攻は記録がありません（選ぶと記録されます）</div>' : ''}
        <div class="grid2"><div><label class="f">イニング数</label><select name="innings">${[5, 6, 7, 9].map((n) => opt(n, n + '回', g.innings || 7)).join('')}</select></div>
        <div><label class="f">記録方法</label><select name="score_mode">${opt('plays', '打席ごとに記録', g.score_mode)}${opt('linescore', 'イニングの得点のみ', g.score_mode)}${opt('total', '得点と勝敗のみ', g.score_mode)}</select></div></div>
        <div class="row" style="gap:8px"><div style="flex:1"><label class="f">自チームのDH</label>${dhSelect('use_dh_our', g.use_dh_our)}</div><div style="flex:1"><label class="f">相手のDH</label>${dhSelect('use_dh_opp', g.use_dh_opp)}</div></div>
        <div class="tiny muted">DHあり（全位置）：故障などで、投手以外の選手（例：一塁手）の代わりにDHが打つとき</div>
        <h3 style="margin-top:14px">記録の保管</h3>
        <label class="f">紙のスコア</label>${A.chipSelect('paper_score', [['1', 'ある'], ['0', 'ない']], [g.paper_score || ''])}
        <label class="f">試合の動画</label>${A.chipSelect('video', [['1', 'ある'], ['0', 'ない']], [g.video || ''])}
        <div id="vurl" ${g.video === '1' ? '' : 'hidden'}><label class="f">動画のURL（YouTubeなど。1行に1つ。URLのあとに空白をあけて「センター」などの名前を書けます）</label><textarea name="video_url" placeholder="https://youtu.be/..." style="min-height:60px">${esc(g.video_url || '')}</textarea></div>
        <label class="f">メモ</label><textarea name="note">${esc(g.note || '')}</textarea>
        ${A.metaLine(g)}
        <div class="actions"><button type="button" data-act="back">戻る</button><button class="primary">${r.q.get('next') === 'lineup' ? '保存してメンバー表へ' : '保存'}</button></div></form>
        ${isNew ? '' : '<div class="actions"><button class="danger" data-act="del">この試合記録を削除</button></div>'}`;
      return {
        html,
        on: {
          tRen: () => {
            const f = document.getElementById('gf');
            const t = (A.S.tournaments || []).find((x) => x.id === f.tournament_id.value);
            if (!t) return A.toast('先に大会を選んでください', true);
            A.tourEditSheet(t, { skip: g.id, onSaved: (id, name) => { const o = f.tournament_id.querySelector(`option[value="${id}"]`); if (o) o.textContent = name; f.tournament.value = name; A.closeSheet(); } });
          },
          side: (el) => { const f = document.getElementById('gf'); f.our_side.value = el.dataset.v; f.side_unknown.value = '0'; f.querySelectorAll('[data-act=side]').forEach((b) => b.classList.toggle('on', b === el)); },
          del: async () => {
            if (!A.confirm('この試合記録を削除しますか？（バックアップから復元可能です）')) return;
            const ops = [{ op: 'delete', table: 'games', id: g.id }];
            if (g.event_id && A.E[g.event_id]) ops.push({ op: 'update', table: 'events', id: g.event_id, data: { game_id: '' } });
            await A.batch(ops, '削除しました');
            A.go('#/games');
          },
        },
        after(root) {
          const form = root.querySelector('#gf');
          form.opp_team_id.onchange = () => (form.new_opp.hidden = form.opp_team_id.value !== '__new');
          const syncTour = () => { const off = isOff(form.category.value); root.querySelector('#tourBox').hidden = !off; root.querySelector('#tnLab').textContent = off ? '大会名（大会を選ぶと自動で入ります）' : '大会名・試合名（任意）'; };
          form.category.onchange = syncTour;
          form.date.addEventListener('change', () => { const cur = form.tournament_id.value; form.tournament_id.innerHTML = `<option value="">（大会を選ぶ）</option>${tourOpts(form.date.value.slice(0, 4), cur)}<option value="__new">＋新しい大会を追加</option>`; });
          form.tournament_id.onchange = () => {
            const v = form.tournament_id.value;
            if (v === '__new') {
              form.tournament_id.value = '';
              A.tourEditSheet(null, { skip: g.id, season: (form.date.value || A.today()).slice(0, 4), name: form.tournament.value, onSaved: (id, name) => {
                const o = document.createElement('option'); o.value = id; o.textContent = name; form.tournament_id.insertBefore(o, form.tournament_id.lastElementChild);
                form.tournament_id.value = id; form.tournament.value = name;
              } });
              return;
            }
            const t = (A.S.tournaments || []).find((x) => x.id === v);
            if (t) form.tournament.value = t.name;
          };
          form.querySelector('[data-chipgroup=video]').addEventListener('click', () => setTimeout(() => (root.querySelector('#vurl').hidden = form.video.value !== '1'), 0));
          form.onsubmit = async (ev) => {
            ev.preventDefault();
            const f = A.form(form);
            const ops = [];
            if (f.opp_team_id === '__new') {
              if (!f.new_opp) return A.toast('チーム名を入力してください', true);
              f.opp_team_id = A.uid();
              ops.push({ op: 'create', table: 'teams', id: f.opp_team_id, data: { name: f.new_opp, is_own: '0' } });
            }
            if (!f.opp_team_id) return A.toast('対戦相手を選択してください', true);
            if (f.opp_team_id === f.our_team_id) return A.toast('自チームと対戦相手が同じです', true);
            delete f.new_opp;
            if (!isOff(f.category) || f.tournament_id === '__new') f.tournament_id = '';
            const gid = isNew ? A.uid() : g.id;
            ops.push(isNew ? { op: 'create', table: 'games', id: gid, data: f } : { op: 'update', table: 'games', id: gid, data: f, expect_updated_at: g.updated_at });
            await A.batch(ops, '保存しました');
            A.go(r.q.get('next') === 'lineup' || isNew ? `#/lineup/${gid}` : `#/game/${gid}`);
          };
        },
      };
    },
  };

  // ---------- メンバー表 ----------
  const luDrafts = {};
  A.views.lineup = {
    tab: 'games',
    render(r) {
      const g = A.G[r.args[0]];
      if (!g) return '<div class="card">試合が見つかりません</div>';
      if (g.locked === '1' && !A.isManager()) return A.lockedNotice(g);
      const which = r.q.get('t') || 'our';
      const teamId = which === 'our' ? g.our_team_id : g.opp_team_id;
      const key = g.id + ':' + teamId;
      const useDh = dhFor(g, teamId);
      const anyDh = dhMode(g, teamId) === '2';
      const saved = A.S.lineup_entries.filter((x) => x.game_id === g.id && x.team_id === teamId);
      const D = (luDrafts[key] = luDrafts[key] || {
        order: Array.from({ length: 9 }, (_, i) => { const x = saved.find((s) => s.kind === 'order' && Number(s.slot) === i + 1) || {}; return { player_id: x.player_id || '', position: x.position || '' }; }),
        pitcher: (saved.find((s) => s.kind === 'pitcher') || {}).player_id || '',
        exPos: (saved.find((s) => s.kind === 'pitcher') || {}).position || '',
        bench: saved.filter((s) => s.kind === 'bench').map((s) => s.player_id),
      });
      const players = A.gamePlayers(g, teamId);
      const actP = players.filter((p) => p.active !== '0'), obP = players.filter((p) => p.active === '0');
      const ev = g.event_id && A.E[g.event_id];
      const st = (pid) => (ev && teamId === g.our_team_id ? A.attStatus('event', ev.id, pid) : null);
      const used = new Set([...D.order.map((o) => o.player_id), D.pitcher].filter(Boolean));
      const exPos = anyDh ? D.exPos || '' : 'P';
      const usedPos = new Set([...D.order.map((o) => o.position), useDh ? exPos : ''].filter((p) => p && p !== 'DH'));
      const playerSelect = (cur, attrs) => {
        const groups = [...(ev && teamId === g.our_team_id ? [['参加', actP.filter((p) => st(p.id) === 'yes')], ['未定・遅刻など', actP.filter((p) => st(p.id) === 'maybe')], ['未回答', actP.filter((p) => st(p.id) === 'unanswered')], ['不参加', actP.filter((p) => st(p.id) === 'no')]] : [['選手', actP]]), ['OB・引退（過去の試合）', obP]];
        return `<select ${attrs}><option value="">—</option>${groups.filter(([, ps]) => ps.length).map(([l, ps]) => `<optgroup label="${l}">${ps.map((p) => opt(p.id, `${A.numberOf(p.id, g.date) || '-'} ${p.name}${obMark(p)}`, cur, used.has(p.id) && p.id !== cur)).join('')}</optgroup>`).join('')}</select>`;
      };
      const posSelect = (cur, i) => `<select data-chg="pos" data-i="${i}"><option value="">—</option>${E.POSITIONS.filter((p) => useDh || p !== 'DH').filter((p) => !(useDh && !anyDh && p === 'P')).map((p) => opt(p, `${E.POS_LABEL[p]} ${p}`, cur, usedPos.has(p) && p !== cur)).join('')}</select>`;
      const entries = [...D.order.map((o, i) => ({ kind: 'order', slot: i + 1, ...o })), ...(useDh ? [{ kind: 'pitcher', player_id: D.pitcher, position: exPos }] : D.pitcher && !D.order.some((o) => o.position === 'P') ? [{ kind: 'pitcher', player_id: D.pitcher, position: 'P' }] : []), ...D.bench.map((b) => ({ kind: 'bench', player_id: b }))];
      const errs = E.validateLineup(entries, anyDh ? 'any' : useDh);
      const benchCands = players.filter((p) => !used.has(p.id));
      const hasPlays = A.S.plays.some((p) => p.game_id === g.id);
      const html = `<div class="row"><a class="small" href="#/game/${esc(g.id)}">‹ 試合</a></div>
        <h1>メンバー表</h1>
        <div class="seg"><button class="${which === 'our' ? 'on' : ''}" data-act="t" data-v="our">${esc(A.teamName(g.our_team_id))}</button><button class="${which === 'opp' ? 'on' : ''}" data-act="t" data-v="opp">${esc(A.teamName(g.opp_team_id))}</button></div>
        <div class="card editing">
          <div class="row"><span class="small muted">${esc(A.fmtDate(g.date, true))}　${teamSideOf(g, teamId) === 'top' ? '先攻' : '後攻'}</span><span class="sp"></span>${dhSelect('_dh', dhMode(g, teamId), 'data-chg="dh" style="width:auto;min-width:11.5em"')}</div>
          ${ev && teamId === g.our_team_id ? '<div class="small muted">選手は出欠の「参加」を先頭に表示しています。</div>' : ''}
          <table class="lineup"><thead><tr><th>打順</th><th class="l">選手</th><th>守備</th></tr></thead><tbody>
          ${D.order.map((o, i) => `<tr><td>${i + 1}</td><td>${playerSelect(o.player_id, `data-chg="pl" data-i="${i}"`)}</td><td style="width:34%">${posSelect(o.position, i)}</td></tr>`).join('')}
          ${useDh && !anyDh ? `<tr><td>投</td><td colspan="2">${playerSelect(D.pitcher, 'data-chg="pit"')}<div class="small muted">DH制の先発投手（打順には入りません）</div></td></tr>` : ''}
          ${!useDh && !D.order.some((o) => o.position === 'P') ? `<tr><td>投</td><td colspan="2">${playerSelect(D.pitcher, 'data-chg="pit"')}<div class="small muted">守備位置が入力できないときは、ここで投手だけ選べます（打順にいる選手を選ぶと、その選手の守備が「投」になります）</div></td></tr>` : ''}
          ${anyDh ? `<tr><td>外</td><td>${playerSelect(D.pitcher, 'data-chg="pit"')}</td><td style="width:34%"><select data-chg="expos"><option value="">—</option>${E.POSITIONS.filter((p) => p !== 'DH').map((p) => opt(p, `${E.POS_LABEL[p]} ${p}`, D.exPos, usedPos.has(p) && p !== D.exPos)).join('')}</select></td></tr><tr><td></td><td colspan="2"><div class="small muted">打順に入らない選手（DHが代わりに打つ選手）と、その守備位置。投手は打順の中で「投」を選びます。</div></td></tr>` : ''}
          </tbody></table>
          <h3>控え選手</h3>
          <div>${benchCands.concat(players.filter((p) => D.bench.includes(p.id) && used.has(p.id))).map((p) => `<label class="chk"><input type="checkbox" data-chg="bench" value="${esc(p.id)}" ${D.bench.includes(p.id) ? 'checked' : ''}>${esc(A.numberOf(p.id, g.date) || '-')} ${esc(p.name)}${st(p.id) ? ` <span class="small st-${st(p.id)}">${A.ATT[st(p.id)]}</span>` : ''}</label>`).join('') || '<span class="small muted">なし</span>'}</div>
          ${ev && teamId === g.our_team_id ? '<button class="sm" data-act="benchYes">参加者を控えに入れる</button>' : ''}
          ${errs.length ? `<div class="small st-no" style="margin-top:8px">${errs.map(esc).join('<br>')}</div>` : '<div class="small st-yes" style="margin-top:8px">メンバー表に問題はありません</div>'}
          ${hasPlays ? '<div class="small st-maybe">※ プレー記録があります。先発を変更すると、記録済みの打者も変わります（途中の交代は「スコア入力 › 交代」で記録してください）。</div>' : ''}
        </div>
        <div class="card"><div class="small muted">このチームの選手を追加</div><div class="row"><input id="npn" placeholder="氏名" style="flex:2"><input id="npno" placeholder="背番号" inputmode="numeric" style="flex:1"><button class="sm" data-act="addPl">追加</button></div>${isPastGame(g) ? '<label class="chk small" style="margin-top:6px"><input type="checkbox" id="npob" checked>すでに在籍していない選手（OB）として追加する（出欠には出ません）</label>' : ''}</div>
        <div class="actions"><button data-act="reset">元に戻す</button><button class="primary" data-act="save">保存</button></div>
        <div class="actions"><a class="btn" href="#/score/${esc(g.id)}">スコア入力へ ›</a></div>`;
      const rr = () => { const y = window.scrollY; A.render(); window.scrollTo(0, y); };
      return {
        html,
        on: {
          t: (el) => A.go(`#/lineup/${g.id}?t=${el.dataset.v}`),
          pl: (el) => { D.order[el.dataset.i].player_id = el.value; const p = A.P[el.value]; if (p && !D.order[el.dataset.i].position && p.positions) { const pos = p.positions.split(/[,、\s]+/)[0]; if (E.POSITIONS.includes(pos) && !usedPos.has(pos)) D.order[el.dataset.i].position = pos; } D.bench = D.bench.filter((b) => b !== el.value); A.dirty = true; rr(); },
          pos: (el) => { D.order[el.dataset.i].position = el.value; A.dirty = true; rr(); },
          pit: (el) => { if (!useDh) { const o = D.order.find((x) => x.player_id && x.player_id === el.value); if (o) { o.position = 'P'; D.pitcher = ''; A.dirty = true; return rr(); } } D.pitcher = el.value; D.bench = D.bench.filter((b) => b !== el.value); if (anyDh && !D.exPos) { const pp = A.P[el.value]; const pos0 = pp && pp.positions ? pp.positions.split(/[,、\s]+/)[0] : ''; if (E.POSITIONS.includes(pos0) && pos0 !== 'DH' && !usedPos.has(pos0)) D.exPos = pos0; } rr(); },
          expos: (el) => { D.exPos = el.value; A.dirty = true; rr(); },
          bench: (el) => { D.bench = el.checked ? [...D.bench, el.value] : D.bench.filter((b) => b !== el.value); },
          benchYes: () => { D.bench = [...new Set([...D.bench, ...players.filter((p) => st(p.id) === 'yes' && !used.has(p.id)).map((p) => p.id)])]; rr(); },
          dh: async (el) => {
            const k = teamId === g.our_team_id ? 'use_dh_our' : 'use_dh_opp';
            const v = el.value;
            if (v === '0') { D.order.forEach((o) => { if (o.position === 'DH') o.position = ''; }); D.pitcher = ''; D.exPos = ''; }
            if (v === '1') { D.order.forEach((o) => { if (o.position === 'P') o.position = ''; }); D.exPos = ''; }
            await A.update('games', g.id, { [k]: v });
            rr();
          },
          reset: () => { delete luDrafts[key]; rr(); },
          addPl: async () => {
            const name = document.getElementById('npn').value.trim();
            const no = document.getElementById('npno').value.trim();
            if (!name) return A.toast('氏名を入力してください', true);
            const pid = A.uid();
            const ob = !!(document.getElementById('npob') || {}).checked;
            const ops = [{ op: 'create', table: 'players', id: pid, data: { team_id: teamId, name, active: ob ? '0' : '1' } }];
            if (no) ops.push({ op: 'create', table: 'player_numbers', data: { player_id: pid, number: no, start_date: '' } });
            await A.batch(ops, `${name}を${ob ? 'OBとして' : ''}追加しました`);
            rr();
          },
          save: async () => {
            const dups = errs.filter((x) => /重複/.test(x));
            if (dups.length) return A.toast(dups[0], true);
            if (errs.length && !A.confirm('未設定の項目があります。このまま保存しますか？\n' + errs.join('\n'))) return;
            const ops = saved.map((s) => ({ op: 'delete', table: 'lineup_entries', id: s.id }));
            for (const e of entries) {
              if (!e.player_id && e.kind !== 'order') continue;
              ops.push({ op: 'create', table: 'lineup_entries', data: { game_id: g.id, team_id: teamId, kind: e.kind, slot: e.kind === 'order' ? String(e.slot) : '', player_id: e.player_id || '', position: e.position || '', number_snapshot: e.player_id ? A.numberOf(e.player_id, g.date) : '', name_snapshot: e.player_id && A.P[e.player_id] ? A.P[e.player_id].name : '' } });
            }
            await A.batch(ops, 'メンバー表を保存しました');
            delete luDrafts[key];
            rr();
          },
        },
      };
    },
  };

  // スコア入力画面は v-score.js（ここでは交代・得点のみ入力・イニング表を共通で提供）

  // 交代
  // 交代の記録・修正。あとからでも、交代した時点（どの打席の前か）を選んで記録・修正できる
  function subSheet(g, R, existing, savePlay, preset) {
    const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
    const allPlays = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
    const others = allPlays.filter((p) => !existing || p.id !== existing.id);
    // 交代のタイミングの候補：各プレーの「前」と「いちばん最後」
    const rowOf = Object.fromEntries(R.rows.map((x) => [x.play.id, x]));
    const timingLabel = (p) => {
      const row = rowOf[p.id];
      if (!row) return '';
      const hf = `${row.inning}回${HALF[row.half]}`;
      if (p.kind === 'pa') return `${hf}　${row.batter ? row.batter.slot + '番 ' + pn(g, row.batter.player_id) + ' ' : ''}の打席の前`;
      if (p.kind === 'sub') return `${hf}　交代（${(row.sub && row.sub.type) || ''}）の前`;
      if (p.kind === 'end') return `${hf}　回の終了の前`;
      return `${hf}　走者のプレー（${E.shortLabel(p)}）の前`;
    };
    let at = 'end';
    if (existing) { const nx = others.find((p) => Number(p.seq) > Number(existing.seq)); at = nx ? nx.id : 'end'; }
    else if (preset && preset.beforeId) at = preset.beforeId;
    const seqFor = (key) => {
      if (key === 'end') return others.length ? Math.floor(Number(others[others.length - 1].seq)) + 1 : 1;
      const i = others.findIndex((p) => p.id === key);
      const nxt = Number(others[i].seq), prv = i > 0 ? Number(others[i - 1].seq) : 0;
      return (prv + nxt) / 2;
    };
    // その時点の出場メンバー（交代の直前）
    const stateAt = (key) => {
      const before = key === 'end' ? others : others.slice(0, others.findIndex((p) => p.id === key));
      return E.replay(g, entries, before);
    };
    let side = existing ? existing.side : (preset && preset.side) || R.current.half;
    let f0 = existing || preset || {};
    const draw = () => {
      const st = stateAt(at);
      const cur = st.current;
      const teamId = sideTeam(g, side);
      const lu = st.lineups[side];
      const inLu = new Set(Object.values(lu).map((x) => x.player_id).filter(Boolean));
      const players = A.gamePlayers(g, teamId);
      const ex = f0;
      const slotDefault = ex.sub_slot || (side === cur.half ? cur.nextBatterSlot : '');
      return `<h2>${existing ? '交代を修正' : '交代'}</h2>
        <div class="seg">${['top', 'bottom'].map((s) => `<button class="${side === s ? 'on' : ''}" data-act="side" data-v="${s}">${esc(A.teamName(sideTeam(g, s)))}</button>`).join('')}</div>
        <label class="f">交代した時点</label><select name="_at" data-chg="sat"><option value="end" ${at === 'end' ? 'selected' : ''}>いちばん最後（今）</option>${others.filter((p) => rowOf[p.id]).map((p) => `<option value="${esc(p.id)}" ${at === p.id ? 'selected' : ''}>${esc(timingLabel(p))}</option>`).join('')}</select>
        <div class="tiny muted">あとから記録・修正するときは、交代した打席の前を選びます。打順の名前は、その時点の出場選手です。</div>
        <label class="f">種類</label><select name="sub_type">${['代打', '代走', '守備交代', '投手交代', '守備位置の変更'].map((t) => opt(t, t, ex.sub_type)).join('')}</select>
        <label class="f">交代する打順</label><select name="sub_slot">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => opt(n, `${n}番 ${pn(g, (lu[String(n)] || {}).player_id)}`, slotDefault)).join('')}${dhFor(g, teamId) ? opt('P', `打順外（DH制・${E.POS_LABEL[(lu.P || {}).position] || '投'}） ${pn(g, (lu.P || {}).player_id)}`, ex.sub_slot) : lu.P ? opt('P', `打順外（投手） ${pn(g, lu.P.player_id)}`, ex.sub_slot || (ex.sub_type === '投手交代' ? 'P' : '')) : ''}</select>
        <label class="f">入る選手（守備位置の変更のみなら空欄）</label><select name="sub_player_id"><option value="">（同じ選手）</option>${players.map((p) => opt(p.id, `${A.numberOf(p.id, g.date) || '-'} ${p.name}${obMark(p)}${inLu.has(p.id) ? '（出場中）' : ''}`, ex.sub_player_id)).join('')}</select>
        <label class="f">守備位置</label><select name="sub_position"><option value="">（変更なし）</option>${E.POSITIONS.map((p) => opt(p, `${E.POS_LABEL[p]} ${p}`, ex.sub_position)).join('')}</select>
        <div class="actions">${existing ? '<button class="danger" data-act="del">削除</button>' : ''}<button data-act="close">やめる</button><button class="primary" data-act="ok">${existing ? '修正を保存' : '記録'}</button></div>`;
    };
    const redraw = () => {
      // 入力中の内容を残したまま描き直す
      const body = document.getElementById('sheet-body');
      const f = A.form(body);
      f0 = { ...f0, sub_type: f.sub_type, sub_slot: f.sub_slot, sub_player_id: f.sub_player_id, sub_position: f.sub_position };
      body.innerHTML = draw();
    };
    const on = {
      side: (el) => { const body = document.getElementById('sheet-body'); const f = A.form(body); f0 = { ...f0, sub_type: f.sub_type, sub_player_id: f.sub_player_id, sub_position: f.sub_position, sub_slot: '' }; side = el.dataset.v; body.innerHTML = draw(); },
      sat: (el) => { at = el.value; redraw(); },
      close: A.closeSheet,
      del: async () => { if (!A.confirm('この交代の記録を削除しますか？後の状況は自動で再計算されます')) return; A.closeSheet(); await A.remove('plays', existing.id, '削除しました'); A.render(); },
      ok: async () => {
        const f = A.form(document.getElementById('sheet-body'));
        delete f._at;
        const data = { kind: 'sub', side, ...f };
        const moved = existing ? (others.find((p) => Number(p.seq) > Number(existing.seq)) || { id: 'end' }).id !== at : at !== 'end';
        if (moved) data.seq = String(seqFor(at));
        A.closeSheet();
        if (existing) { await A.update('plays', existing.id, data, '交代を修正しました'); A.render(); }
        else if (savePlay) await savePlay(data);
        else {
          if (!data.seq) data.seq = String(seqFor('end'));
          await A.create('plays', { game_id: g.id, ...data }, '交代を記録しました');
          A.render();
        }
      },
    };
    A.sheet(draw(), on);
  }

  // ---------- 守備の交代（ダイヤモンドで見ながら、タップで入れ替え・交代） ----------
  const POS_NO = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
  const FIELD_XY = { LF: [17, 25], CF: [50, 10], RF: [83, 25], SS: [33, 45], '2B': [67, 45], '3B': [15, 66], '1B': [85, 66], P: [50, 63], C: [50, 88] };
  // 守備位置の移り変わり（選手ごと・守備位置ごと）
  function defHistory(g, R, side) {
    const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
    const dh = dhFor(g, sideTeam(g, side));
    const lu0 = E.buildLineups(g, entries).lu[side];
    const cur = {};
    for (const [k, v] of Object.entries(lu0)) if (k !== 'P' || dh) cur[k] = { player_id: v.player_id, position: v.position };
    const byP = {}, byPos = {};
    const add = (pid, pos, inn) => {
      if (!pid) return;
      const h = (byP[pid] = byP[pid] || []);
      if (!h.length || h[h.length - 1].pos !== pos) h.push({ pos, inn });
      if (pos && pos !== 'DH') { const q = (byPos[pos] = byPos[pos] || []); if (!q.length || q[q.length - 1].pid !== pid) q.push({ pid, inn }); }
    };
    for (const v of Object.values(cur)) add(v.player_id, v.position, 1);
    for (const row of R.rows) {
      if (!row.sub || row.sub.side !== side) continue;
      const slot = row.sub.slot;
      if (slot === 'P' && !dh) continue;
      const prev = cur[slot] || {};
      const nx = { player_id: row.sub.to || prev.player_id, position: row.sub.position || prev.position };
      if (prev.player_id && prev.player_id !== nx.player_id) { const h = byP[prev.player_id]; if (h) h.push({ pos: 'OUT', inn: row.inning }); }
      cur[slot] = nx;
      add(nx.player_id, nx.position, row.inning);
    }
    return { byP, byPos, dh };
  }
  const trail = (h) => (h || []).map((x) => (x.pos === 'OUT' ? '退' : POS_NO[x.pos] || E.POS_LABEL[x.pos] || x.pos || '?')).join('→');
  // 守備の種類の交代（守備交代・投手交代・守備位置の変更）か
  const DEF_TYPES = ['守備交代', '投手交代', '守備位置の変更'];
  const isDefSub = (p) => p && p.kind === 'sub' && DEF_TYPES.includes(p.sub_type || '');
  // 同じ時点・同じチームで続けて記録した交代をまとめる（ダイヤモンドでまとめて修正するため）
  function subGroupOf(plays, play) {
    const i = plays.findIndex((x) => x.id === play.id);
    if (i < 0) return [play];
    const same = (x) => x && x.kind === 'sub' && x.side === play.side;
    let a = i, b = i;
    while (a > 0 && same(plays[a - 1])) a--;
    while (b < plays.length - 1 && same(plays[b + 1])) b++;
    return plays.slice(a, b + 1);
  }
  // 交代した時点の選択肢（各プレーの「前」と「いちばん最後」）
  function timingOptions(g, R, others, at) {
    const rowOf = Object.fromEntries(R.rows.map((x) => [x.play.id, x]));
    const label = (p) => {
      const row = rowOf[p.id];
      const hf = `${row.inning}回${HALF[row.half]}`;
      if (p.kind === 'pa') return `${hf}　${row.batter ? row.batter.slot + '番 ' + pn(g, row.batter.player_id) + ' ' : ''}の打席の前`;
      if (p.kind === 'sub') return `${hf}　交代（${(row.sub && row.sub.type) || ''}）の前`;
      if (p.kind === 'end') return `${hf}　回の終了の前`;
      return `${hf}　走者のプレー（${E.shortLabel(p)}）の前`;
    };
    return `<option value="end" ${at === 'end' ? 'selected' : ''}>いちばん最後（今）</option>${others.filter((p) => rowOf[p.id]).map((p) => `<option value="${esc(p.id)}" ${at === p.id ? 'selected' : ''}>${esc(label(p))}</option>`).join('')}`;
  }
  // 時点 at の位置に n 件入れるときの seq
  function seqsFor(others, at, n) {
    if (at === 'end') { const b = others.length ? Math.floor(Number(others[others.length - 1].seq)) + 1 : 1; return Array.from({ length: n }, (_, i) => b + i); }
    const i = others.findIndex((p) => p.id === at);
    const nxt = Number(others[i].seq), prv = i > 0 ? Number(others[i - 1].seq) : 0;
    return Array.from({ length: n }, (_, k) => prv + ((nxt - prv) * (k + 1)) / (n + 1));
  }

  // 守備の交代：ダイヤモンドで入れ替え・交代。opts.at（どのプレーの前か）、opts.group（修正する交代のまとまり）、opts.side
  function defenseSheet(g, R, opts = {}) {
    const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
    const allPlays = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
    const group = opts.group || [];
    const gids = new Set(group.map((x) => x.id));
    const others = allPlays.filter((p) => !gids.has(p.id));
    let at = opts.at || 'end';
    if (group.length) { const last = group[group.length - 1]; const nx = others.find((p) => Number(p.seq) > Number(last.seq)); at = nx ? nx.id : 'end'; }
    const before = () => (at === 'end' ? others : others.slice(0, others.findIndex((p) => p.id === at)));
    // 交代の方法：order＝打席中心（代打・代走）、field＝守備中心（守備の交代）。新しく記録するときは、まず方法を選ぶ
    let focus = opts.focus || (group.length ? (group.some((x) => x.sub_type === '代打' || x.sub_type === '代走') ? 'order' : 'field') : null);
    const sideFor = (f) => { const h = E.replay(g, entries, before()).current.half; return f === 'order' ? h : h === 'top' ? 'bottom' : 'top'; };
    let side = opts.side || (group[0] && group[0].side) || sideFor(focus || 'field'); // 交代する側のチーム
    let work, orig, sel = null, oslot = null, hist, delta = null, dhPick = false, confirming = false, confirmed = false, timing = null;
    // 修正のときは、まとまりを当てた後の形を「変更」として持つ
    if (group.length) {
      const pre = before();
      const R0 = E.replay(g, entries, pre), R1 = E.replay(g, entries, [...pre, ...group]);
      delta = {};
      for (const [k, v] of Object.entries(R1.lineups[side])) { const o = R0.lineups[side][k] || {}; if (o.player_id !== v.player_id || o.position !== v.position) delta[k] = { player_id: v.player_id, position: v.position }; }
      for (const x of group) if ((x.sub_type === '代打' || x.sub_type === '代走' || x.sub_type === 'DH解除') && delta[String(x.sub_slot)]) delta[String(x.sub_slot)].how = x.sub_type;
      if (R0.lineups[side].P && !R1.lineups[side].P) delta.P = null;
    }
    const init = () => {
      const Rb = E.replay(g, entries, before());
      hist = defHistory(g, Rb, side);
      // 代打のタイミング：選んだ時点で打席に入る打者（攻撃中でなければ、次の攻撃の先頭打者）
      timing = Rb.current.ended ? null : { slot: String(Number(Rb.current.next[side]) || 1), now: Rb.current.half === side };
      orig = {};
      for (const [k, v] of Object.entries(Rb.lineups[side])) if (k !== 'P' || hist.dh) orig[k] = { player_id: v.player_id, position: v.position };
      work = JSON.parse(JSON.stringify(orig));
      if (delta) for (const [k, v] of Object.entries(delta)) { if (v === null) delete work[k]; else if (work[k]) work[k] = { ...v }; }
      sel = null; oslot = null; dhPick = false;
    };
    init();
    const slotAt = (pos) => Object.keys(work).find((k) => work[k].position === pos);
    // 表示は苗字。同じチームに同じ苗字がいるときは「苗字(名前の1文字目)」
    const splitName = (name) => {
      const n = String(name || '').replace(/[（(][^）)]*[）)]\s*$/, '').trim();
      const sp = n.split(/[\s　]+/);
      if (sp.length > 1) return [sp[0], sp.slice(1).join('')];
      const L = n.length <= 2 ? n.length : n.length >= 5 || n[2] === '々' ? 3 : 2;
      return [n.slice(0, L), n.slice(L)];
    };
    const surCount = {};
    for (const p of A.gamePlayers(g, sideTeam(g, side))) { const sn = splitName(p.name)[0]; surCount[sn] = (surCount[sn] || 0) + 1; }
    const short = (pid) => { const p = A.P[pid]; if (!p) return ''; const [sn, gn] = splitName(p.name); return surCount[sn] > 1 && gn ? `${sn}(${gn[0]})` : sn || p.name; };
    const noOf = (pid) => { const n = pid ? A.numberOf(pid, g.date) : ''; return n !== '' && n != null ? `#${n}` : ''; };
    const changes = () => {
      const out = Object.keys(work).filter((k) => orig[k] && (work[k].player_id !== orig[k].player_id || work[k].position !== orig[k].position)).map((k) => ({ slot: k, from: orig[k], to: work[k] }));
      if (orig.P && !work.P) out.push({ slot: 'P', from: orig.P, to: { player_id: '', position: '' }, dhEnd: true });
      return out;
    };
    // DH解除：指名打者が守備位置 pos につく。そこにいた選手は退き、打順外の選手（投手など）がその打順に入る
    const dhEnd = (pos) => {
      const kd = Object.keys(work).find((k) => work[k].position === 'DH');
      const ko = slotAt(pos);
      if (!kd || !work.P) return;
      work[kd] = { ...work[kd], position: pos, how: 'DH解除' };
      if (ko && ko !== 'P') work[ko] = { player_id: work.P.player_id, position: work.P.position, how: 'DH解除' };
      delete work.P;
    };
    const typeOf = (c) => (c.dhEnd || c.to.how === 'DH解除' ? 'DH解除' : c.from.player_id !== c.to.player_id ? c.to.how || (c.to.position === 'P' ? '投手交代' : '守備交代') : '守備位置の変更');
    // DH解除のときだけ：記録する前に、オーダー表で打順と守備位置を確認・修正する
    const confirmHtml = () => {
      const teamId = sideTeam(g, side);
      const slots = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].filter((k) => work[k]);
      const inOrig = [...new Set(Object.values(orig).map((v) => v.player_id).filter(Boolean))];
      const bench = A.gamePlayers(g, teamId).filter((p) => !inOrig.includes(p.id));
      const ids = slots.map((k) => work[k].player_id);
      const poss = slots.map((k) => work[k].position).filter(Boolean);
      const warn = [];
      const dupId = ids.filter((x, i) => x && ids.indexOf(x) !== i);
      if (dupId.length) warn.push(`同じ選手が2つの打順に入っています：${[...new Set(dupId)].map((x) => short(x)).join('・')}`);
      const dupPos = poss.filter((x, i) => poss.indexOf(x) !== i);
      if (dupPos.length) warn.push(`守備位置が重なっています：${[...new Set(dupPos)].map((x) => E.POS_LABEL[x] || x).join('・')}`);
      const miss = REQ_POS.filter((x) => !poss.includes(x));
      if (miss.length) warn.push(`守る選手がいない守備位置：${miss.map((x) => E.POS_LABEL[x] || x).join('・')}`);
      if (poss.includes('DH')) warn.push('まだ指名打者（DH）が残っています');
      const pOpt = (cur) => `<optgroup label="出場していた選手">${inOrig.map((pid) => `<option value="${esc(pid)}" ${pid === cur ? 'selected' : ''}>${esc(pn(g, pid))}</option>`).join('')}</optgroup>${bench.length ? `<optgroup label="控え">${bench.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(A.numberOf(p.id, g.date) || '-')} ${esc(p.name)}</option>`).join('')}</optgroup>` : ''}`;
      return `<h2>DH解除のあとのオーダー確認</h2>
        <div class="small muted">指名打者を解除すると打順が入れ替わります。この形で正しいか確認してください。違うところは、選手や守備位置を選び直せます。</div>
        <table class="lineup ochk"><thead><tr><th>打順</th><th class="l">選手</th><th>守備</th></tr></thead><tbody>
        ${slots.map((k) => {
          const o = orig[k], w = work[k], chg = o.player_id !== w.player_id || o.position !== w.position;
          return `<tr class="${chg ? 'chg' : ''}"><td><b>${k}</b></td><td><select data-chg="cpl" data-k="${k}">${pOpt(w.player_id)}</select>${chg ? `<div class="tiny muted">前：${esc(short(o.player_id))}（${esc(E.POS_LABEL[o.position] || o.position || '')}）</div>` : ''}</td><td style="width:34%"><select data-chg="cps" data-k="${k}">${E.POSITIONS.filter((x) => x !== 'DH' || w.position === 'DH').map((x) => `<option value="${x}" ${w.position === x ? 'selected' : ''}>${E.POS_LABEL[x]} ${x}</option>`).join('')}</select></td></tr>`;
        }).join('')}
        </tbody></table>
        <div class="small muted">退く選手：${inOrig.filter((pid) => !ids.includes(pid)).map((pid) => esc(pn(g, pid))).join('・') || 'なし'}</div>
        ${warn.length ? `<div class="card serr small">${warn.map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '<div class="small st-yes" style="margin-top:6px">打順と守備位置に問題はありません</div>'}
        <div class="actions"><button data-act="cback">ダイヤモンドに戻る</button><button class="primary" data-act="cok" ${warn.length ? 'disabled' : ''}>このオーダーで記録する</button></div>`;
    };
    const methodSeg = () => `<div class="seg dmeth">${[['order', '打席中心', '代打・代走'], ['field', '守備中心', '守備の交代']].map(([v, a, b]) => `<button class="${focus === v ? 'on' : ''}" data-act="dmeth" data-v="${v}">${a}<br><small>${b}</small></button>`).join('')}</div>`;
    const draw = () => {
      if (confirming) return confirmHtml();
      if (!focus) {
        return `<h2>選手交代</h2>
          <label class="f">交代の方法を選んでください</label>
          <div class="dmpick">
            <button data-act="dmeth" data-v="order"><b>打席中心</b><small>代打・代走。打順を押して、出る選手を選びます</small></button>
            <button data-act="dmeth" data-v="field"><b>守備中心</b><small>守備の交代・投手交代。ダイヤモンドで入れ替えます</small></button>
          </div>
          <div class="actions"><button data-act="close">閉じる</button></div>`;
      }
      const teamId = sideTeam(g, side);
      const ch = changes();
      const chSlots = new Set(ch.map((c) => c.slot));
      const posBtn = (pos) => {
        const k = slotAt(pos);
        const v = k ? work[k] : null;
        const t = v && v.player_id ? trail([...(hist.byP[v.player_id] || []), ...(chSlots.has(k) && orig[k].player_id === v.player_id ? [{ pos }] : [])].filter((x, i, a) => !i || a[i - 1].pos !== x.pos)) : '';
        const [x, y] = (A.FIELD_PCT || FIELD_XY)[pos];
        return `<button type="button" class="dpos ${sel === pos ? 'sel' : ''} ${k && chSlots.has(k) ? 'chg' : ''}" style="left:${x}%;top:${y}%" data-act="dsel" data-v="${pos}">
          <span class="dp">${E.POS_LABEL[pos]}<i>${POS_NO[pos]}</i></span><b>${v && v.player_id ? `${esc(short(v.player_id))}${noOf(v.player_id) ? `<em class="dno">${noOf(v.player_id)}</em>` : ''}` : '－'}</b>${t && t.includes('→') ? `<small>${esc(t)}</small>` : ''}</button>`;
      };
      const dhK = Object.keys(work).find((k) => work[k].position === 'DH');
      let panel = '';
      if (sel) {
        const k = slotAt(sel);
        const here = k ? work[k].player_id : '';
        const fielders = Object.keys(work).filter((x) => x !== k && work[x].player_id && work[x].position && work[x].position !== 'DH');
        const inGame = new Set(Object.values(work).map((v) => v.player_id).filter(Boolean));
        const left = new Set(Object.keys(hist.byP).filter((pid) => !inGame.has(pid)));
        const bench = A.gamePlayers(g, teamId).filter((p) => !inGame.has(p.id));
        const ph = hist.byPos[sel] || [];
        panel = `<div class="card dpanel"><b>${esc(A.POS_FULL[sel] || sel)}（${POS_NO[sel]}）${here ? `：${esc(pn(g, here))}` : ''}</b>
          ${ph.length ? `<div class="small muted">この守備位置の履歴：${ph.map((x) => `${x.inn}回〜${esc(short(x.pid))}`).join(' → ')}</div>` : ''}
          <div class="small" style="margin-top:6px">守備についている選手と入れ替える</div>
          <div class="chips">${fielders.map((x) => `<button type="button" data-act="dswap" data-v="${esc(x)}">${E.POS_LABEL[work[x].position] || ''} ${esc(short(work[x].player_id))}</button>`).join('') || '<span class="small muted">なし</span>'}</div>
          ${k ? `<div class="small" style="margin-top:6px">ベンチから出場する（${esc(short(here) || 'この選手')}と交代）</div>
          <div class="chips">${bench.map((p) => `<button type="button" data-act="din" data-v="${esc(p.id)}">${esc(A.numberOf(p.id, g.date) || '-')} ${esc(p.name)}${left.has(p.id) ? '<span class="tiny">（退いた選手）</span>' : ''}</button>`).join('') || '<span class="small muted">控えの選手がいません</span>'}</div>` : ''}</div>`;
      }
      const lbl = (v) => `${esc(short(v.player_id) || '－')}（${E.POS_LABEL[v.position] || v.position || '－'}）`;
      // 打順の一覧：押すと代打・代走を選べる
      const inGame0 = new Set(Object.values(work).map((v) => v.player_id).filter(Boolean));
      const bench0 = A.gamePlayers(g, teamId).filter((p) => !inGame0.has(p.id));
      const ordList = `<div class="olu">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].filter((k) => work[k]).map((k) => {
        const o = orig[k], w = work[k], chg = o.player_id !== w.player_id;
        const tim = focus === 'order' && timing && timing.slot === k;
        return `<button type="button" class="olr ${oslot === k ? 'sel' : ''} ${chg || o.position !== w.position ? 'chg' : ''} ${tim ? 'tim' : ''}" data-act="osl" data-v="${k}"><span class="oln">${k}</span>${tim ? `<i class="oltm">${timing.now ? 'この打席' : '次の回の先頭'}</i>` : ''}<span class="olm">${chg ? `${esc(short(o.player_id))} → <b>${esc(short(w.player_id))}</b>${noOf(w.player_id) ? ` <span class="muted small">${noOf(w.player_id)}</span>` : ''}${w.how ? `<i class="olh">${esc(w.how)}</i>` : ''}` : `<b>${esc(short(w.player_id) || '－')}</b>${noOf(w.player_id) ? ` <span class="muted small">${noOf(w.player_id)}</span>` : ''}`}</span><span class="olp">${esc(E.POS_LABEL[w.position] || w.position || '')}</span></button>`;
      }).join('')}</div>`;
      let opanel = '';
      if (oslot) {
        const o = orig[oslot], w = work[oslot];
        opanel = `<div class="card dpanel"><b>${oslot}番：${esc(pn(g, o.player_id))}${o.player_id !== w.player_id ? ` → ${esc(pn(g, w.player_id))}` : ''}</b>
          <div class="small" style="margin-top:6px">代打で出る選手</div>
          <div class="chips">${bench0.map((p) => `<button type="button" data-act="oph" data-v="${esc(p.id)}">${esc(A.numberOf(p.id, g.date) || '-')} ${esc(p.name)}</button>`).join('') || '<span class="small muted">控えの選手がいません</span>'}</div>
          <div class="small" style="margin-top:6px">代走で出る選手</div>
          <div class="chips">${bench0.map((p) => `<button type="button" data-act="opr" data-v="${esc(p.id)}">${esc(A.numberOf(p.id, g.date) || '-')} ${esc(p.name)}</button>`).join('') || '<span class="small muted">控えの選手がいません</span>'}</div>
          ${o.player_id !== w.player_id || o.position !== w.position ? '<div class="actions"><button data-act="ounset">この打順の交代を取り消す</button></div>' : ''}
          <div class="small muted" style="margin-top:4px">代打・代走の選手は、前の選手の守備位置をそのまま引き継ぎます。守りにつくときは、次の守りの前の時点で「守備の交代」として記録します。</div></div>`;
      }
      const ordSec = `<h3 class="dh3">打順（代打・代走）</h3><div class="small muted">打順を押して、代打・代走の選手を選びます。${focus === 'order' && timing ? '薄黄色が、選んだ時点で打席に入る打者です。' : ''}</div>${ordList}${opanel}`;
      const title = group.length ? '交代を修正' : focus === 'order' ? '代打・代走' : '守備の交代';
      return `<h2>${title}</h2>
        ${group.length ? '' : methodSeg()}
        <div class="seg">${['top', 'bottom'].map((s) => `<button class="${side === s ? 'on' : ''}" data-act="dside" data-v="${s}">${esc(A.teamName(sideTeam(g, s)))}</button>`).join('')}</div>
        <label class="f">交代した時点</label><select data-chg="dat">${timingOptions(g, R, others, at)}</select>
        ${focus === 'order' ? ordSec : ''}
        <h3 class="dh3">守備（ダイヤモンド）</h3>
        <div class="small muted">選んだ時点の守備の形です。守備位置をタップして、入れ替える選手や交代で入る選手を選びます。名前の下は守備位置の移り変わりです（例：8→1→7）。</div>
        <div class="dfield">${A.fieldSvg || ''}${['LF', 'CF', 'RF', 'SS', '2B', '3B', '1B', 'P', 'C'].map(posBtn).join('')}</div>
        ${dhK && work.P ? `<div class="dhbox ${dhPick ? 'on' : ''}"><div class="small">指名打者：<b>${esc(pn(g, work[dhK].player_id))}</b>（${esc(dhK)}番）　打順外：<b>${esc(pn(g, work.P.player_id))}</b>（${esc(E.POS_LABEL[work.P.position] || '')}）</div>
          ${dhPick ? `<div class="small" style="margin-top:4px"><b>指名打者がつく守備位置をダイヤモンドでタップしてください。</b>そこにいた選手は退き、${esc(pn(g, work.P.player_id))}がその選手の打順に入ります（${esc(pn(g, work.P.player_id))}の守備位置にDHがつくときは、${esc(pn(g, work.P.player_id))}が退きます）。</div><div class="actions"><button class="sm" data-act="dhcancel">やめる</button></div>` : '<div class="actions"><button class="sm" data-act="dhpick">DHを解除して守備につかせる</button></div>'}</div>` : dhK ? `<div class="small">指名打者：${esc(pn(g, work[dhK].player_id))}</div>` : orig.P && !work.P ? '<div class="small st-maybe">この時点でDHを解除します（打順外の枠はなくなります）</div>' : ''}
        ${panel}
        ${ch.length ? `<div class="card dchg"><b>${group.length ? 'この時点の変更' : '今回の変更'}</b>${ch.map((c) => c.dhEnd ? `<div class="small">DH解除：打順外の枠をなくします（${esc(short(c.from.player_id))}）</div>` : c.from.player_id !== c.to.player_id
          ? `<div class="small">${c.slot === 'P' ? '打順外' : c.slot + '番'}：${lbl(c.from)} → <b>${lbl(c.to)}</b>（${typeOf(c)}）</div>`
          : `<div class="small">${esc(short(c.to.player_id))}：${E.POS_LABEL[c.from.position] || '－'}（${POS_NO[c.from.position] || ''}） → <b>${E.POS_LABEL[c.to.position] || '－'}（${POS_NO[c.to.position] || ''}）</b></div>`).join('')}</div>` : ''}
        <div class="actions">${group.length ? '<button class="danger" data-act="ddel">削除</button>' : ''}${ch.length ? '<button data-act="dreset">元に戻す</button>' : '<button data-act="close">閉じる</button>'}<button class="primary" data-act="dok" ${ch.length || group.length ? '' : 'disabled'}>${group.length ? '修正を保存' : '記録する'}</button></div>`;
    };
    const re = () => { document.getElementById('sheet-body').innerHTML = draw(); };
    const keepDelta = () => { delta = {}; for (const c of changes()) delta[c.slot] = { ...c.to }; };
    const on = {
      close: A.closeSheet,
      dside: (el) => { side = el.dataset.v; delta = null; init(); re(); },
      dmeth: (el) => {
        const f = el.dataset.v;
        if (f === focus) return;
        focus = f;
        // まだ何も変えていなければ、方法に合わせてチームを切り替える（代打は攻撃側、守備は守り側）
        if (!changes().length && !opts.side) { side = sideFor(f); delta = null; init(); }
        sel = null; oslot = null; re();
      },
      dat: (el) => { keepDelta(); at = el.value; init(); re(); },
      dsel: (el) => {
        if (dhPick) { dhEnd(el.dataset.v); dhPick = false; sel = null; return re(); }
        sel = sel === el.dataset.v ? null : el.dataset.v; oslot = null; re();
      },
      dhpick: () => { dhPick = true; sel = null; oslot = null; re(); },
      dhcancel: () => { dhPick = false; re(); },
      osl: (el) => { oslot = oslot === el.dataset.v ? null : el.dataset.v; sel = null; re(); },
      oph: (el) => { work[oslot] = { ...work[oslot], player_id: el.dataset.v, position: orig[oslot].position, how: '代打' }; oslot = null; re(); },
      opr: (el) => { work[oslot] = { ...work[oslot], player_id: el.dataset.v, position: orig[oslot].position, how: '代走' }; oslot = null; re(); },
      ounset: () => { work[oslot] = { ...orig[oslot] }; oslot = null; re(); },
      dswap: (el) => {
        const k = slotAt(sel), b = el.dataset.v;
        const bp = work[b].position;
        work[b].position = sel;
        if (k) work[k].position = bp;
        sel = null; re();
      },
      din: (el) => { const k = slotAt(sel); if (!k) return; work[k].player_id = el.dataset.v; delete work[k].how; sel = null; re(); },
      dreset: () => { work = JSON.parse(JSON.stringify(orig)); sel = null; dhPick = false; re(); },
      ddel: async () => {
        if (!A.confirm('この時点の交代をすべて削除しますか？後の状況は自動で再計算されます')) return;
        A.closeSheet();
        await A.batch(group.map((x) => ({ op: 'delete', table: 'plays', id: x.id })), '削除しました');
        A.render();
      },
      cpl: (el) => { const k = el.dataset.k; work[k] = { ...work[k], player_id: el.value, how: 'DH解除' }; re(); },
      cps: (el) => { const k = el.dataset.k; work[k] = { ...work[k], position: el.value, how: work[k].how || (work[k].player_id !== orig[k].player_id ? 'DH解除' : undefined) }; re(); },
      cback: () => { confirming = false; re(); },
      cok: () => { confirming = false; confirmed = true; on.dok(); },
      dok: async () => {
        const ch = changes();
        if (dhPick) return A.toast('指名打者がつく守備位置をタップしてください', true);
        // DH解除が含まれるときは、まずオーダー表で確認する
        if (ch.some((c) => c.dhEnd) && !confirmed) { confirming = true; return re(); }
        confirmed = false;
        const pos = Object.values(work).map((v) => v.position).filter((x) => x && x !== 'DH');
        if (pos.length !== new Set(pos).size) return A.toast('守備位置が重複しています', true);
        const list = ch.map((c) => c.dhEnd ? { kind: 'sub', side, sub_slot: 'P', sub_player_id: '', sub_position: '', sub_type: 'DH解除' } : ({
          kind: 'sub', side, sub_slot: c.slot,
          sub_player_id: c.from.player_id !== c.to.player_id ? c.to.player_id : '',
          // 代打・代走で守備位置が変わらないときは空欄（前の選手の守備位置を引き継ぐ）
          sub_position: c.to.how && c.to.position === c.from.position ? '' : c.to.position || '',
          sub_type: typeOf(c),
        }));
        if (group.length && !list.length && !A.confirm('変更がないため、この時点の交代を削除します。よろしいですか？')) return;
        const seqs = seqsFor(others, at, list.length);
        const ops = [...group.map((x) => ({ op: 'delete', table: 'plays', id: x.id })), ...list.map((d, i) => ({ op: 'create', table: 'plays', data: { game_id: g.id, seq: String(seqs[i]), ...d } }))];
        if (!ops.length) return A.closeSheet();
        if (g.status === 'scheduled') ops.push({ op: 'update', table: 'games', id: g.id, data: { status: 'live' } });
        A.closeSheet();
        await A.batch(ops, group.length ? '交代を修正しました' : `交代を${list.length}件記録しました`);
        A.render();
      },
    };
    A.sheet(draw(), on);
  }
  // ---------- スコアエラー（交代の矛盾・不明点と、プレーの確認が必要な箇所） ----------
  const REQ_POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  function scoreIssues(g, R) {
    const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
    const plays = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
    const lu0 = E.buildLineups(g, entries).lu;
    const lu = { top: {}, bottom: {} };
    for (const sd of ['top', 'bottom']) for (const [k, v] of Object.entries(lu0[sd])) lu[sd][k] = { player_id: v.player_id, position: v.position };
    const complete = {};
    for (const sd of ['top', 'bottom']) { const ps = new Set(Object.values(lu[sd]).map((v) => v.position)); complete[sd] = REQ_POS.every((x) => ps.has(x)); }
    const rowOf = Object.fromEntries(R.rows.map((x) => [x.play.id, x]));
    const nm = (pid) => pn(g, pid);
    const issues = [];
    const entered = { top: new Set(), bottom: new Set() }, left = { top: new Set(), bottom: new Set() };
    for (const sd of ['top', 'bottom']) for (const v of Object.values(lu[sd])) if (v.player_id) entered[sd].add(v.player_id);
    const stateIssues = (sd) => {
      const out = {};
      const slots = Object.entries(lu[sd]);
      const byPid = {};
      for (const [k, v] of slots) if (v.player_id) (byPid[v.player_id] = byPid[v.player_id] || []).push(k);
      for (const [pid, ks] of Object.entries(byPid)) if (ks.length > 1) out[`dupP:${pid}`] = `${nm(pid)}が${ks.map((k) => (k === 'P' ? '打順外' : k + '番')).join('と')}の2か所に入っています`;
      const byPos = {};
      for (const [k, v] of slots) if (v.position && v.position !== 'DH') (byPos[v.position] = byPos[v.position] || []).push(v.player_id);
      for (const [pos, ps] of Object.entries(byPos)) if (new Set(ps).size > 1) out[`dupPos:${pos}`] = `${E.POS_LABEL[pos] || pos}に${[...new Set(ps)].map(nm).join('・')}の${new Set(ps).size}人がいます`;
      if (complete[sd]) for (const pos of REQ_POS) if (!byPos[pos]) out[`noPos:${pos}`] = `${E.POS_LABEL[pos] || pos}を守る選手がいません`;
      return out;
    };
    let prev = { top: stateIssues('top'), bottom: stateIssues('bottom') };
    let i = 0;
    while (i < plays.length) {
      if (plays[i].kind !== 'sub') { i++; continue; }
      // 同じ時点の交代（続けて記録したもの）をまとめて調べる
      let j = i;
      while (j < plays.length && plays[j].kind === 'sub') j++;
      const grp = plays.slice(i, j);
      const enteredHere = {};
      for (const p of grp) {
        const sd = p.side === 'top' || p.side === 'bottom' ? p.side : (rowOf[p.id] || {}).half;
        if (!sd) continue;
        const slot = String(p.sub_slot || '');
        if (slot === 'P' && p.sub_type === 'DH解除' && !p.sub_player_id) { delete lu[sd].P; continue; }
        const before = lu[sd][slot] || {};
        const to = p.sub_player_id || before.player_id;
        const row = rowOf[p.id] || {};
        const add = (code, msg) => issues.push({ key: `${p.id}:${code}`, playId: p.id, inning: row.inning, half: row.half, side: sd, msg });
        if (!lu[sd][slot] && slot) add('noslot', `${slot === 'P' ? '打順外（DH制）' : slot + '番'}はメンバー表にない打順です`);
        if (p.sub_player_id && left[sd].has(p.sub_player_id)) add('reentry', `一度退いた${nm(p.sub_player_id)}が再出場しています`);
        if (p.sub_type === '投手交代' && p.sub_position && p.sub_position !== 'P') add('pitchpos', `投手交代ですが、${nm(to)}の守備位置が${E.POS_LABEL[p.sub_position] || p.sub_position}になっています`);
        if (enteredHere[`${sd}:${before.player_id}`] && before.player_id !== to) add('quick', `${nm(before.player_id)}は出場してすぐ交代しています（プレーに関わっていません）`);
        if (before.player_id && to !== before.player_id) { left[sd].add(before.player_id); entered[sd].add(to); enteredHere[`${sd}:${to}`] = true; }
        lu[sd][slot] = { player_id: to, position: p.sub_position || before.position };
      }
      // 交代のあとの形の矛盾（この時点で新しく起きたもの）
      for (const sd of ['top', 'bottom']) {
        const now = stateIssues(sd);
        for (const [code, msg] of Object.entries(now)) if (!prev[sd][code]) {
          const last = grp[grp.length - 1];
          const row = rowOf[last.id] || {};
          issues.push({ key: `${last.id}:${code}`, playId: last.id, inning: row.inning, half: row.half, side: sd, msg });
        }
        prev[sd] = now;
      }
      i = j;
    }
    // プレーの記録で確認が必要な箇所（打者の順番・走者の重なりなど）
    for (const w of R.warnings) {
      const p = plays.find((x) => String(x.seq) === String(w.seq));
      if (!p) continue;
      const row = rowOf[p.id] || {};
      issues.push({ key: `${p.id}:w:${w.msg}`, playId: p.id, inning: row.inning, half: row.half, side: null, msg: w.msg, play: true });
    }
    const ack = new Set(E.parseJson(g.score_ack, []) || []);
    return issues.map((x) => ({ ...x, ok: ack.has(x.key) }));
  }
  A.scoreIssues = scoreIssues;
  // スコアエラーの表示（試合詳細の上に出す）
  function scoreIssueHtml(g, R) {
    const all = scoreIssues(g, R);
    const open = all.filter((x) => !x.ok);
    if (!open.length) return all.length ? `<div class="small muted" style="margin:4px 2px">スコアエラー：確認済み ${all.length}件（OKにしたもの）<button class="ghost sm" data-act="ackReset">OKを取り消す</button></div>` : '';
    return `<div class="card serr"><div class="serrh">${A.icon ? A.icon('warn') : ''}スコアエラー（${open.length}件）</div>
      <div class="small">交代やプレーの記録に、矛盾や分かりにくい点があります。確認して直すか、正しければ「OK」を押してください。</div>
      ${open.map((x) => `<div class="serri"><div><span class="tiny muted">${x.inning ? `${x.inning}回${HALF[x.half]}` : ''}${x.side ? '　' + esc(A.teamName(sideTeam(g, x.side))) : ''}</span><div>${esc(x.msg)}</div></div>
        <div class="serrb"><a class="btn sm" href="#/score/${esc(g.id)}?${x.play ? 'play' : 'sub'}=${esc(x.playId)}">確認・修正</a><button class="sm" data-act="ack" data-k="${esc(x.key)}">OK</button></div></div>`).join('')}</div>`;
  }
  A.scoreIssueHtml = scoreIssueHtml;

  // 交代の行を押したとき：守備の交代はダイヤモンドで、代打・代走はフォームで修正
  function editSub(g, R, play) {
    const plays = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
    return defenseSheet(g, R, { group: subGroupOf(plays, play) });
  }

  // イニング表の数字：試合終了後は、行われなかった回を消し、最後の裏の攻撃に「x」（サヨナラ・終了）、裏を行わなかったときは「X」
  function lineCells(g, R) {
    const top = R.line.top.map((v) => (v === undefined || v === null ? '' : String(v)));
    const bottom = R.line.bottom.map((v) => (v === undefined || v === null ? '' : String(v)));
    // コールドなどで途中で終わった試合：行わなかった回（規定の回まで）に「×」
    if (g.status === 'final' && g.end_reason && g.score_mode !== 'linescore' && g.score_mode !== 'total' && R.rows.length) {
      const played = new Set(R.rows.filter((x) => x.play.kind === 'pa' || x.play.kind === 'runner' || x.play.kind === 'end').map((x) => `${x.inning}:${x.half}`));
      const lastInn = Math.max(0, ...[...played].map((k) => Number(k.split(':')[0])));
      const botPlayed = played.has(`${lastInn}:bottom`);
      const sched = Number(g.innings) || 7;
      top.length = lastInn;
      bottom.length = botPlayed ? lastInn : lastInn - 1;
      if (!botPlayed && lastInn) bottom.push('×');
      for (let i = lastInn + 1; i <= sched; i++) { top.push('×'); bottom.push('×'); }
      for (let i = 0; i < top.length; i++) if (top[i] == null || top[i] === '') top[i] = '0';
      for (let i = 0; i < bottom.length; i++) if (bottom[i] == null || bottom[i] === '') bottom[i] = '0';
      return { top, bottom, n: Math.max(sched, top.length, bottom.length) };
    }
    if (g.status === 'final' && g.score_mode !== 'linescore' && R.rows.length) {
      const played = new Set(R.rows.filter((x) => x.play.kind === 'pa' || x.play.kind === 'runner' || x.play.kind === 'end').map((x) => `${x.inning}:${x.half}`));
      const lastInn = Math.max(0, ...[...played].map((k) => Number(k.split(':')[0])));
      if (lastInn) {
        top.length = Math.min(top.length, lastInn);
        const botPlayed = played.has(`${lastInn}:bottom`);
        const ura = (E.parseJson(g.score_ack, []) || []).includes(`ura:${lastInn}`);
        // ウラまで行った回は、裏の得点をそのまま表示（x・X は付けない）
        bottom.length = Math.min(Math.max(bottom.length, ura ? lastInn : 0), botPlayed || ura ? lastInn : lastInn - 1);
        if (ura) bottom[lastInn - 1] = bottom[lastInn - 1] || '0';
        else if (botPlayed) bottom[lastInn - 1] = (bottom[lastInn - 1] || '0') + 'x';
        else if (R.totals.bottom.R > R.totals.top.R && lastInn >= (Number(g.innings) || 7)) bottom[lastInn - 1] = 'X';
      }
    }
    const n = Math.max(Number(g.innings) || 7, top.length, bottom.length);
    return { top, bottom, n };
  }
  A.lineCells = lineCells;
  function lineScoreHtml(g, R) {
    if (g.score_mode === 'total') {
      return `<div class="card total"><div class="small muted">得点と勝敗のみの記録（イニング別の得点なし）</div>
        <div class="tot-row"><span>${esc(A.teamName(g.our_team_id))}</span><b>${R.totals[g.our_side === 'top' ? 'top' : 'bottom'].R}</b><em>-</em><b>${R.totals[g.our_side === 'top' ? 'bottom' : 'top'].R}</b><span>${esc(A.teamName(g.opp_team_id))}</span></div></div>`;
    }
    const lc = lineCells(g, R);
    const n = lc.n;
    const cell = (arr, i) => (arr[i] === undefined || arr[i] === null ? '' : arr[i]);
    const row = (side) => `<tr><td class="l"><b>${esc(A.teamName(sideTeam(g, side)))}</b></td>${Array.from({ length: n }, (_, i) => `<td>${cell(lc[side], i)}</td>`).join('')}<td class="tot">${R.totals[side].R}</td><td>${R.totals[side].H}</td><td>${R.totals[side].E}</td></tr>`;
    return `<div class="card ls"><table><thead><tr><th class="l"></th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>計</th><th>安</th><th>失</th></tr></thead><tbody>${row('top')}${row('bottom')}</tbody></table></div>`;
  }
  A.lineScoreHtml = lineScoreHtml;
  // 試合の終わり方（コールドなど）と、得点と勝敗が合わないときの勝敗・備考
  const END_REASONS = ['コールド', '時間切れ', '降雨', '没収・棄権', 'その他'];
  function endInfoHtml(g, s) {
    if (g.status !== 'final' || (!g.end_reason && !g.end_result && !g.end_note)) return '';
    const byScore = s.our > s.opp ? '勝' : s.our < s.opp ? '負' : '分';
    const resTxt = { 勝: '勝ち', 負: '負け', 分: '引き分け' }[s.res] || '';
    return `<div class="card small endinfo"><div class="row"><b>${esc(g.end_reason ? `${g.end_reason}で試合終了` : '試合終了')}</b><span class="sp"></span><button class="sm ghost" data-act="endEdit">変更</button></div>
      ${resTxt ? `<div class="muted">${esc(A.teamName(g.our_team_id))}の${resTxt}${g.end_result && g.end_result !== byScore ? `（得点は${s.our}-${s.opp}）` : ''}</div>` : ''}
      ${g.end_note ? `<div style="white-space:pre-wrap;margin-top:4px">${esc(g.end_note)}</div>` : ''}</div>`;
  }
  A.endInfoHtml = endInfoHtml;
  function finalSheet(g, after) {
    const s = A.gameLine({ ...g, status: 'final', end_result: '' });
    const byScore = s.res;
    const R = s.r;
    let reason = g.status === 'final' ? g.end_reason || '' : R.current.ended ? '' : 'コールド';
    let res = g.end_result || '';
    const resName = { 勝: '勝ち', 負: '負け', 分: '引き分け' };
    const draw = (note) => `<h2>試合終了</h2>
      <div class="small muted">${esc(A.teamName(g.our_team_id))} ${s.our} - ${s.opp} ${esc(A.teamName(g.opp_team_id))}</div>
      <label class="f">試合の終わり方</label>
      <div class="chips">${[['', '通常（規定の回・サヨナラ）'], ...END_REASONS.map((x) => [x, x])].map(([v, l]) => `<button type="button" class="${reason === v ? 'on' : ''}" data-act="ereason" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>
      ${reason ? '<div class="tiny muted">スコアの行わなかった回に「×」が付きます。</div>' : ''}
      <label class="f">勝敗</label>
      <div class="chips">${[['', `得点どおり（${resName[byScore]}）`], ['勝', '勝ち'], ['負', '負け'], ['分', '引き分け']].map(([v, l]) => `<button type="button" class="${res === v ? 'on' : ''}" data-act="eres" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>
      <div class="tiny muted">没収試合・棄権などで、得点と勝敗が合わないときに選びます。</div>
      <label class="f">備考（終わった理由など）</label>
      <textarea id="end_note" placeholder="例：相手チームに熱中症の選手が続出し、交代できる選手がいないためコールド">${esc(note)}</textarea>
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="eok">${g.status === 'final' ? '保存' : '試合終了にする'}</button></div>`;
    const noteNow = () => (document.getElementById('end_note') || {}).value ?? (g.end_note || '');
    const re = () => { document.getElementById('sheet-body').innerHTML = draw(noteNow()); };
    A.sheet(draw(g.end_note || ''), {
      close: A.closeSheet,
      ereason: (el) => { reason = el.dataset.v; re(); },
      eres: (el) => { res = el.dataset.v; re(); },
      eok: async () => {
        const note = noteNow().trim();
        A.closeSheet();
        await A.update('games', g.id, { status: 'final', end_reason: reason, end_result: res, end_note: note }, g.status === 'final' ? '保存しました' : '試合終了にしました');
        if (after) after(); else A.render();
      },
    });
  }
  A.finalSheet = finalSheet;
  A.gameHelpers = { pn, dhMode, subSheet, defenseSheet, editSub, isDefSub, linescoreEditor, sideTeam, teamSideOf, dhFor, HALF };

  // 得点と勝敗のみ
  function totalEditor(g) {
    return {
      html: `<div class="row"><a class="small" href="#/game/${esc(g.id)}">‹ 試合詳細</a></div><h1>得点の入力</h1>
        <p class="small muted">スコアがない試合の得点だけを記録します。勝敗は得点から自動で決まります。</p>
        <div class="card"><div class="grid2"><div><label class="f">${esc(A.teamName(g.our_team_id))}</label><input id="fo" type="number" inputmode="numeric" value="${esc(g.final_our || '')}"></div>
        <div><label class="f">${esc(A.teamName(g.opp_team_id))}</label><input id="fp" type="number" inputmode="numeric" value="${esc(g.final_opp || '')}"></div></div></div>
        <div class="actions"><button class="primary" data-act="save">保存</button></div>`,
      on: { save: async () => { await A.update('games', g.id, { final_our: document.getElementById('fo').value, final_opp: document.getElementById('fp').value, status: 'final' }, '保存しました', g.updated_at); A.go(`#/game/${g.id}`); } },
    };
  }

  // 得点のみ入力モード（旧データ・簡易記録）
  function linescoreEditor(g) {
    if (g.score_mode === 'total') return totalEditor(g);
    const ls = E.parseJson(g.linescore, null) || { top: [], bottom: [], hits: { top: '', bottom: '' }, errors: { top: '', bottom: '' } };
    const n = Math.max(Number(g.innings) || 7, (ls.top || []).length);
    const row = (side) => `<tr><td class="l"><b>${esc(A.teamName(sideTeam(g, side)))}</b></td>${Array.from({ length: n }, (_, i) => `<td><input data-s="${side}" data-i="${i}" inputmode="numeric" value="${esc(ls[side] && ls[side][i] != null ? ls[side][i] : '')}" style="width:34px;padding:4px;text-align:center"></td>`).join('')}
      <td><input data-h="${side}" inputmode="numeric" value="${esc((ls.hits || {})[side] || '')}" style="width:38px;padding:4px"></td><td><input data-e="${side}" inputmode="numeric" value="${esc((ls.errors || {})[side] || '')}" style="width:38px;padding:4px"></td></tr>`;
    return {
      html: `<div class="row"><a class="small" href="#/game/${esc(g.id)}">‹ 試合詳細</a></div><h1>得点の入力</h1>
        <p class="small muted">イニングごとの得点のみを記録します（打席ごとに記録する場合は「試合情報」で記録方法を変更）。空欄は未実施（×）として扱います。</p>
        <div class="card ls editing"><table><thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>安</th><th>失</th></tr></thead><tbody>${row('top')}${row('bottom')}</tbody></table></div>
        <div class="actions"><button class="primary" data-act="save">保存</button></div>`,
      on: {
        save: async () => {
          const out = { top: [], bottom: [], hits: {}, errors: {} };
          document.querySelectorAll('[data-s]').forEach((i) => (out[i.dataset.s][i.dataset.i] = i.value === '' ? null : Number(i.value)));
          document.querySelectorAll('[data-h]').forEach((i) => (out.hits[i.dataset.h] = i.value));
          document.querySelectorAll('[data-e]').forEach((i) => (out.errors[i.dataset.e] = i.value));
          await A.update('games', g.id, { linescore: JSON.stringify(out) }, '保存しました', g.updated_at);
          A.go(`#/game/${g.id}`);
        },
      },
    };
  }

  // ---------- 試合詳細 ----------
  A.views.game = {
    tab: 'games',
    render(r) {
      const g = A.G[r.args[0]];
      if (!g) return '<div class="card">試合が見つかりません</div>';
      const s = A.gameLine(g);
      const R = s.r;
      const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
      // 率の表示（.300 の形）
      const avg = (a, b) => (b ? (a / b).toFixed(3).replace(/^0(?=\.)/, '') : '-');
      // 今季打率：この試合までの、同じ年の試合の合計
      const obpOf = (H, AB, BB, HBP, SF) => { const d = AB + BB + HBP + SF; return d ? avg(H + BB + HBP, d) : '-'; };
      let seasonMap = null;
      const seasonBat = (pid) => {
        if (!seasonMap) {
          seasonMap = {};
          const y = String(g.date || '').slice(0, 4);
          for (const gg of A.S.games) {
            if (!gg.date || gg.date.slice(0, 4) !== y || gg.date > g.date || (gg.date === g.date && gg.id !== g.id && (gg.start_time || '') > (g.start_time || ''))) continue;
            const rr = gg.id === g.id ? R : A.gameLine(gg).r;
            for (const [k, st] of Object.entries(rr.batting || {})) { const m = (seasonMap[k] = seasonMap[k] || { H: 0, AB: 0, BB: 0, HBP: 0, SF: 0 }); for (const f of ['H', 'AB', 'BB', 'HBP', 'SF']) m[f] += st[f] || 0; }
          }
        }
        return seasonMap[pid];
      };
      const lineupTable = (teamId) => {
        const side = teamSideOf(g, teamId);
        const es = entries.filter((x) => x.team_id === teamId);
        const order = es.filter((x) => x.kind === 'order').sort((a, b) => a.slot - b.slot);
        if (!order.length) return '<div class="small muted">未作成</div>';
        const stats = (pid) => R.batting[pid] || {};
        // 途中出場の選手（交代）
        const subs = R.rows.filter((x) => x.sub && x.sub.side === side && x.sub.to && x.sub.to !== x.sub.from);
        const dh = R.rows.some((x) => x.sub && x.sub.side === side) ? defHistory(g, R, side) : null;
        // 守備位置は移り変わりを続けて表示（例：中投左）
        const posText = (pid, pos) => { const h = dh && dh.byP[pid] ? dh.byP[pid].filter((x) => x.pos && x.pos !== 'OUT').map((x) => E.POS_LABEL[x.pos] || x.pos) : []; return h.length ? h.join('') : E.POS_LABEL[pos] || pos || ''; };
        const rowFor = (label, pid, numSnap, nameSnap, pos, indent) => {
          const st = stats(pid);
          const n = (k) => st[k] || 0;
          const ssn = seasonBat(pid);
          return `<tr class="${indent ? 'bsub' : ''}"><td class="c1 bsl">${indent ? `<span class="tiny muted">${esc(label)}</span>` : label}</td><td class="c2">${numSnap !== '' && numSnap != null ? esc(numSnap) : ''}</td><td class="c3 l">${esc(nameSnap || (A.P[pid] || {}).name || '')}</td><td class="bpos">${esc(posText(pid, pos))}</td>`
            + [n('PA'), n('AB'), n('H'), n('RBI'), n('R'), n('2B'), n('3B'), n('HR'), n('BB'), n('HBP'), n('SO'), n('SH'), n('SF'), n('SB'), n('GDP'), n('LOB')].map((v) => `<td>${v}</td>`).join('')
            + `<td>${avg(n('H'), n('AB'))}</td><td>${ssn ? avg(ssn.H, ssn.AB) : '-'}</td><td>${obpOf(n('H'), n('AB'), n('BB'), n('HBP'), n('SF'))}</td><td>${ssn ? obpOf(ssn.H, ssn.AB, ssn.BB, ssn.HBP, ssn.SF) : '-'}</td><td>${n('RAB') || n('RPA') ? `${n('RH')}-${n('RAB')}` : '-'}</td><td>${n('RPA') ? n('RRBI') : '-'}</td></tr>`;
        };
        let rows = '';
        for (const o of order) {
          rows += rowFor(o.slot, o.player_id, o.number_snapshot, o.name_snapshot, o.position);
          for (const sb of subs.filter((x) => x.sub.slot === String(o.slot))) rows += rowFor(sb.sub.type ? sb.sub.type.slice(0, 2) : '', sb.sub.to, A.numberOf(sb.sub.to, g.date), '', sb.sub.position, true);
        }
        const pit = es.find((x) => x.kind === 'pitcher');
        const bench = es.filter((x) => x.kind === 'bench');
        return `<div class="bxs"><table class="b3"><thead><tr><th class="c1">打順</th><th class="c2">背番号</th><th class="c3 l">選手</th><th class="bpos">守備</th>${['打席', '打数', '安打', '打点', '得点', '二塁打', '三塁打', '本塁打', '四球', '死球', '三振', '犠打', '犠飛', '盗塁', '併殺打', '残塁', '打率', `今季<br>打率`, '出塁率', `今季<br>出塁率`, '得点圏<br>安打-打数', '得点圏<br>打点'].map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
          <div class="tiny muted" style="margin-top:2px">横にスクロールできます。今季打率・今季出塁率は、この試合までの同じ年の試合の合計です。出塁率＝（安打＋四死球）÷（打数＋四死球＋犠飛）。</div>
          ${pit ? `<div class="small" style="margin-top:4px">先発投手：${esc(pit.name_snapshot || (A.P[pit.player_id] || {}).name)} ${pit.number_snapshot ? '#' + esc(pit.number_snapshot) : ''}</div>` : ''}
          ${bench.length ? `<div class="small muted">控え：${bench.map((b) => esc((b.name_snapshot || (A.P[b.player_id] || {}).name) + (b.number_snapshot ? ' #' + b.number_snapshot : ''))).join('、')}</div>` : ''}`;
      };
      const ip = (outs) => `${Math.floor(outs / 3)}${outs % 3 ? ' ' + (outs % 3) + '/3' : ''}`;
      const num = (pid) => A.numberOf(pid, g.date) || '';
      const pitchTable = (teamId) => {
        const ps = A.teamPlayers(teamId, true).filter((p) => R.pitching[p.id]);
        if (!ps.length) return '';
        const head = ['投球回', '打者', '打数', '球数', 'ストラ<br>イク', 'ボール', '空振り', '安打', '本塁打', '四球', '死球', '三振', '見逃<br>三振', '暴投', 'ボーク', '失点', '自責点', '防御率', 'ストラ<br>イク率'];
        return `<h3 class="bxh">投手</h3><div class="bxs"><table><thead><tr><th class="c2">背番号</th><th class="c3 l">投手</th>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${ps.map((p) => {
          const x = R.pitching[p.id];
          const era = x.outs ? ((x.ER * 27) / x.outs).toFixed(2) : '-';
          const cells = [ip(x.outs), x.BF, x.AB, x.NP || '-', x.NP ? x.STR : '-', x.NP ? x.BL : '-', x.NP ? x.SWM : '-', x.H, x.HR, x.BB, x.HBP, x.SO, x.SOL, x.WP, x.BK, x.R, x.ER, era, x.NP ? avg(x.STR, x.NP) : '-'];
          return `<tr><td class="c2">${esc(num(p.id))}</td><td class="c3 l">${esc(p.name)}</td>${cells.map((v) => `<td>${v}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table></div>`;
      };
      // 捕手の成績（捕手として守った選手）
      const catchTable = (teamId) => {
        const mine = new Set(A.teamPlayers(teamId, true).map((p) => p.id));
        const cs = Object.entries(R.fielding || {}).filter(([pid, f]) => mine.has(pid) && (f.COUTS || f.PB || f.SBA || f.CSO));
        if (!cs.length) return '';
        return `<h3 class="bxh">捕手</h3><div class="bxs"><table><thead><tr><th class="c2">背番号</th><th class="c3 l">捕手</th><th>守備回</th><th>捕逸</th><th>許盗塁</th><th>盗塁刺</th><th>盗塁<br>阻止率</th><th>打撃<br>妨害</th></tr></thead><tbody>${cs.map(([pid, f]) => `<tr><td class="c2">${esc(num(pid))}</td><td class="c3 l">${esc((A.P[pid] || {}).name || '')}</td><td>${ip(f.COUTS || 0)}</td><td>${f.PB || 0}</td><td>${f.SBA || 0}</td><td>${f.CSO || 0}</td><td>${(f.SBA || 0) + (f.CSO || 0) ? avg(f.CSO || 0, (f.SBA || 0) + (f.CSO || 0)) : '-'}</td><td>${f.INT || 0}</td></tr>`).join('')}</tbody></table></div>`;
      };
      // 交代の記録（あとから修正できる）
      const subListHtml = () => {
        const subs = R.rows.filter((x) => x.play.kind === 'sub');
        if (!subs.length && g.score_mode !== 'plays' && g.score_mode) return '';
        // 同じ時点・同じチームの交代は1つにまとめる
        const groups = [];
        let prevIdx = -2;
        R.rows.forEach((x, i) => {
          if (x.play.kind !== 'sub') return;
          const last = groups[groups.length - 1];
          if (last && prevIdx === i - 1 && last[0].play.side === x.play.side) last.push(x);
          else groups.push([x]);
          prevIdx = i;
        });
        const one = (x) => {
          const sb = x.sub || {};
          const where = sb.position ? `（${esc(E.POS_LABEL[sb.position] || sb.position)}）` : '';
          if (sb.dhEnd) return '<div><b>DH解除</b>（打順外の枠をなくす）</div>';
          if (sb.from === sb.to) return `<div>${esc(pn(g, sb.to))} → <b>${esc(E.POS_LABEL[sb.position] || sb.position || '')}</b>　<span class="tiny muted">守備位置の変更</span></div>`;
          return `<div>${sb.slot === 'P' ? '打順外' : esc(sb.slot || '') + '番'} ${esc(pn(g, sb.from))} → <b>${esc(pn(g, sb.to))}</b>${where}　<span class="tiny muted">${esc(sb.type || '交代')}</span></div>`;
        };
        const li = groups.map((gr) => `<a class="subli" href="#/score/${esc(g.id)}?sub=${esc(gr[0].play.id)}"><span class="tiny muted">${gr[0].inning}回${HALF[gr[0].half]}</span><span><span class="small">${esc(A.teamName(sideTeam(g, gr[0].play.side)))}${gr.every((x) => isDefSub(x.play)) ? '　守備' : '　攻撃'}</span>${gr.map(one).join('')}</span><span class="muted">修正 ›</span></a>`).join('');
        return `<div class="card fcard">${A.fsec('交代の記録', `${subs.length}件`, `${li || '<div class="small muted">交代の記録はありません</div>'}<div class="small muted" style="margin-top:6px">押すと、その時点のダイヤモンドと打順で修正できます。記録し忘れた交代は下のボタンから追加できます。</div><div class="actions"><button data-act="addSub">交代を追加</button></div>`, false)}</div>`;
      };
      // 試合終了後：最終回の裏を行った（オープン戦など）ときの切り替え
      const uraKeys = (E.parseJson(g.score_ack, []) || []).filter((k) => /^ura:\d+$/.test(k));
      const uraHtml = () => {
        if (g.status !== 'final' || g.score_mode === 'linescore' || g.score_mode === 'total') return '';
        if (R.current.uraSkip) return `<div class="row small muted" style="gap:8px;margin:-4px 2px 8px"><span>オープン戦などで${R.current.uraSkip}回ウラも行った場合</span><span class="sp"></span><button class="sm" data-act="uraOn" data-k="${R.current.uraSkip}">ウラまで行った</button></div>`;
        const k = uraKeys.find((x) => !R.rows.some((r) => r.inning === Number(x.slice(4)) && r.half === 'bottom' && r.play.kind !== 'sub'));
        if (k) return `<div class="row small muted" style="gap:8px;margin:-4px 2px 8px"><span>${k.slice(4)}回ウラの打席は「スコア入力・修正」で記録できます</span><span class="sp"></span><button class="sm ghost" data-act="uraOff" data-k="${esc(k)}">ウラは行わなかった</button></div>`;
        return '';
      };
      const ev = g.event_id && A.E[g.event_id];
      const html = `<div class="row"><a class="small" href="#/games">‹ 試合一覧</a><span class="sp"></span><a class="btn sm" href="#/game-edit/${esc(g.id)}">試合情報</a></div>
        <div class="card"><div class="row"><span class="small muted">${esc(A.fmtDate(g.date, true))} ${esc(g.start_time || '')}　${esc(g.category || '')}${g.tournament ? '・' + esc(g.tournament) : ''}</span><span class="sp"></span>${s.res ? `<span class="badge ${s.res === '勝' ? 's-confirmed' : s.res === '負' ? 's-cancelled' : ''}">${g.end_reason ? esc(g.end_reason) + ' ' : ''}${s.res}</span>` : '<span class="badge s-tentative">記録中</span>'}</div>
          <div class="title" style="font-size:20px">${esc(A.teamName(g.our_team_id))} <span class="score">${s.our} - ${s.opp}</span> ${esc(A.teamName(g.opp_team_id))}</div>
          <div class="small muted">${esc(g.ballpark || '')}${g.weather ? '・' + esc(g.weather) : ''}${g.side_unknown === '1' ? '' : '・' + (g.our_side === 'top' ? '先攻' : '後攻')}${g.use_dh_our === '1' ? '・DH' : g.use_dh_our === '2' ? '・DH（全位置）' : ''}</div>
          <div class="row" style="margin-top:6px;gap:6px">${A.recBadges(g, true)}</div>
          ${A.progressHtml(g, s)}
          ${g.video === '1' ? (A.videos(g).length ? A.videoBtns(g, 'game') : `<div class="small st-maybe" style="margin-top:4px">動画はありますが、URLが未登録です。<a href="#/game-edit/${esc(g.id)}">試合情報</a>から貼り付けてください。</div>`) : ''}
          ${ev ? `<a class="small" href="#/event/${esc(ev.id)}">予定・出欠を見る ›</a>` : ''}
          ${A.metaLine(g)}</div>
        ${lineScoreHtml(g, R)}
        ${endInfoHtml(g, s)}
        ${uraHtml()}
        ${scoreIssueHtml(g, R)}
        <div class="actions"><a class="btn primary" href="#/score/${esc(g.id)}">${g.score_mode === 'linescore' || g.score_mode === 'total' ? '得点を入力' : 'スコア入力・修正'}</a><a class="btn" href="#/lineup/${esc(g.id)}">メンバー表</a></div>
        ${g.score_mode === 'linescore' || g.score_mode === 'total' ? '' : g.status === 'final' ? `<div class="actions"><a class="btn" href="#/gamelog/${esc(g.id)}">${A.icon('list')}スコアの確認（試合の経過）</a></div>` : '<div class="actions"><button disabled>スコアの確認（試合の経過）</button></div><div class="tiny muted" style="margin-top:-4px">試合終了にすると、試合の経過を確認できます。</div>'}
        ${g.score_mode === 'total' && !entries.length ? '' : `<h2>${esc(A.teamName(g.our_team_id))}</h2><div class="card">${lineupTable(g.our_team_id)}${pitchTable(g.our_team_id)}${catchTable(g.our_team_id)}</div>
        <h2>${esc(A.teamName(g.opp_team_id))}</h2><div class="card">${lineupTable(g.opp_team_id)}${pitchTable(g.opp_team_id)}${catchTable(g.opp_team_id)}</div>`}
        ${subListHtml()}
        ${g.note ? `<div class="card small" style="white-space:pre-wrap">${esc(g.note)}</div>` : ''}
        ${g.locked === '1' ? `<div class="lockbar">${A.icon('lock')}<span>記録を確定し、保護しています${g.locked_at ? `（${esc(A.fmtDate(g.locked_at.slice(0, 10)))}）` : ''}。修正はマネージャーが行います</span></div>` : ''}
        <div class="actions">${g.locked === '1' ? (A.isManager() ? '<button data-act="unlock">保護を解除</button>' : `<button data-act="lockReq" data-g="${esc(g.id)}">${A.icon('fix')}スコア修正依頼</button>`) : `${g.status === 'final' ? '<button data-act="reopen">記録中に戻す</button>' : '<button data-act="final">試合終了にする</button>'}${A.isManager() ? `<button class="primary" data-act="lock">${A.icon('lock')}記録を確定し保護する</button>` : ''}`}</div>
        <div class="actions"><button data-act="copy">結果をコピー</button></div>`;
      return {
        html,
        on: {
          final: () => finalSheet(g),
          endEdit: () => finalSheet(g),
          addSub: () => defenseSheet(g, R, {}),
          addDef: () => defenseSheet(g, R, {}),
          ack: async (el) => {
            const cur = E.parseJson(g.score_ack, []) || [];
            if (!A.confirm('確認して正しい記録として、このスコアエラーをOKにしますか？')) return;
            await A.update('games', g.id, { score_ack: JSON.stringify([...new Set([...cur, el.dataset.k])]) }, 'OKにしました');
            A.render();
          },
          uraOn: async (el) => { const a0 = E.parseJson(g.score_ack, []) || []; await A.update('games', g.id, { score_ack: JSON.stringify([...new Set([...a0, `ura:${el.dataset.k}`])]) }, `${el.dataset.k}回ウラを表示します。打席はスコア入力で記録できます`); A.render(); },
          uraOff: async (el) => { const a0 = E.parseJson(g.score_ack, []) || []; await A.update('games', g.id, { score_ack: JSON.stringify(a0.filter((k) => k !== el.dataset.k)) }, '元に戻しました'); A.render(); },
          ackReset: async () => { if (!A.confirm('OKにしたスコアエラーを、すべてもう一度表示しますか？')) return; await A.update('games', g.id, { score_ack: JSON.stringify((E.parseJson(g.score_ack, []) || []).filter((k) => /^(ura|tb|tbno):/.test(k))) }, '元に戻しました'); A.render(); },
          reopen: async () => { await A.update('games', g.id, { status: 'live' }, '記録中に戻しました'); A.render(); },
          lock: () => A.lockGame(g),
          unlock: () => A.unlockGame(g),
          copy: () => {
            const lc = lineCells(g, R);
            const n = lc.n;
            const ln = (side) => `${A.teamName(sideTeam(g, side))}｜${Array.from({ length: n }, (_, i) => (lc[side][i] == null || lc[side][i] === '' ? '-' : lc[side][i])).join(' ')}｜${R.totals[side].R}`;
            A.copy(`【試合結果】${A.fmtDate(g.date, true)} ${g.category || ''} ${g.ballpark || ''}\n${A.teamName(g.our_team_id)} ${s.our} - ${s.opp} ${A.teamName(g.opp_team_id)}${s.res ? '（' + (g.end_reason ? g.end_reason + ' ' : '') + s.res + '）' : ''}\n${ln('top')}\n${ln('bottom')}\n${g.status === 'final' && g.end_note ? g.end_note + '\n' : ''}${location.origin}/#/game/${g.id}`);
          },
        },
      };
    },
  };
})();
