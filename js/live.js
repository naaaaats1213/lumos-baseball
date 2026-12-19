// LUMOS：試合の LIVE（一球速報のような画面）と、試合の共有URL
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  const REFRESH_MS = 10000;
  const HALF = { top: '表', bottom: '裏' };

  // ---------- 表示用のデータ ----------
  // アプリ内の自チームの試合は、読み込み済みのデータから作る（形は game_view の結果と同じ）
  A.liveFromState = (gid) => {
    const g = A.G && A.G[gid];
    if (!g) return null;
    const own = A.ownTeam();
    return {
      team_id: own ? own.id : '', team_name: own ? own.name : '', redact: false,
      event: g.event_id && A.E[g.event_id] ? A.E[g.event_id] : null,
      game: g,
      teams: Object.fromEntries(A.S.teams.map((t) => [t.id, t.name])),
      entries: A.S.lineup_entries.filter((e) => e.game_id === gid),
      plays: A.S.plays.filter((p) => p.game_id === gid),
      players: Object.fromEntries(Object.values(A.P || {}).map((p) => [p.id, p.name])),
      updated_at: g.updated_at,
    };
  };

  const statusOf = (d) => {
    if (!d.game) return d.event && d.event.status === 'cancelled' ? 'cancelled' : 'scheduled';
    if (d.game.status === 'final') return 'final';
    if (d.game.status === 'live') return 'live';
    return 'scheduled';
  };
  const STATUS_TAG = {
    live: '<span class="lz-livetag"><i aria-hidden="true"></i>LIVE中</span>',
    final: '<span class="lz-endtag">試合終了</span>',
    scheduled: '<span class="lz-pretag">試合前</span>',
    cancelled: '<span class="lz-endtag">中止</span>',
  };

  // 選手名：選手名を非公開にしているチームは「選手1」のように出す
  function nameFn(d) {
    const map = {};
    let n = 0;
    const hidden = (pid) => (map[pid] = map[pid] || `選手${++n}`);
    const own = d.game ? d.game.our_team_id : '';
    const order = (d.entries || []).slice().sort((a, b) => (a.kind === 'order' ? 0 : 1) - (b.kind === 'order' ? 0 : 1) || (Number(a.slot) || 99) - (Number(b.slot) || 99));
    if (d.redact) order.filter((e) => e.team_id === own).forEach((e) => e.player_id && hidden(e.player_id));
    const snap = Object.fromEntries((d.entries || []).filter((e) => e.player_id && e.name_snapshot).map((e) => [e.player_id, e.name_snapshot]));
    return (pid) => {
      if (!pid) return '';
      if (d.players && d.players[pid]) return d.players[pid];
      if (snap[pid]) return snap[pid];
      return d.redact ? hidden(pid) : '';
    };
  }

  // ---------- 画面 ----------
  A.renderLive = (d, opts = {}) => {
    const st = statusOf(d);
    const g = d.game;
    const ev = d.event || {};
    const ourName = d.team_name || '';
    const oppName = g ? (d.teams && d.teams[g.opp_team_id]) || '相手チーム' : (d.teams && d.teams[ev.opponent_team_id]) || ev.opponent_name || '相手未定';
    const date = (g && g.date) || ev.date || '';
    const time = (g && g.start_time) || ev.start_time || '';
    const place = (g && g.ballpark) || ev.place || '';
    const placeUrl = A.safeUrl ? A.safeUrl(ev.place_url) : '';
    const head = `<div class="lz-lv-head">
        <div class="lz-lv-meta">${STATUS_TAG[st]}<span>${esc(A.fmtDate(date, true))}${time ? ' ' + esc(time) : ''}</span>${g && g.category ? `<span>${esc(g.category)}${g.tournament ? ' ' + esc(g.tournament) : ''}</span>` : ''}</div>
        ${place ? `<div class="lz-lv-place">${A.icon('pin')}${placeUrl ? `<a href="${esc(placeUrl)}" target="_blank" rel="noopener">${esc(place)}</a>` : esc(place)}</div>` : ''}
      </div>`;

    // 試合前（記録がまだない）：予定だけを大きく出す
    if (!g || st === 'scheduled' && !(d.plays || []).length) {
      return `${head}
        <div class="lz-lv-pre">
          <div class="lz-lv-vs"><b>${esc(ourName)}</b><span>vs</span><b>${esc(oppName)}</b></div>
          <div class="lz-lv-when">${esc(A.fmtDate(date, true))}${time ? `<br><b>${esc(time)}</b> 試合開始` : ''}</div>
          ${ev.meet_time ? `<div class="small muted">集合 ${esc(ev.meet_time)}</div>` : ''}
          ${st === 'cancelled' ? `<div class="lz-lv-note">この試合は中止になりました${ev.status_note ? `：${esc(ev.status_note)}` : ''}</div>` : '<div class="small muted">試合が始まると、このページで経過（LIVE）が見られます。</div>'}
        </div>`;
    }

    const R = Engine.replay(g, d.entries || [], d.plays || []);
    const name = nameFn(d);
    const ourTop = g.our_side === 'top';
    const topName = ourTop ? ourName : oppName, botName = ourTop ? oppName : ourName;
    const innings = Math.max(Number(g.innings) || 7, R.line.top.length, R.line.bottom.length);
    const cell = (arr, i) => (arr[i] === undefined || arr[i] === null ? '' : arr[i]);
    const cur = R.current;
    const inPlay = st === 'live';
    const hl = (side, i) => (inPlay && cur.inning === i + 1 && cur.half === side ? ' class="now"' : '');
    const board = `<div class="lz-lv-board scroll"><table>
        <thead><tr><th></th>${Array.from({ length: innings }, (_, i) => `<th>${i + 1}</th>`).join('')}<th class="r">計</th><th>安</th><th>失</th></tr></thead>
        <tbody>
          <tr><th>${esc(topName)}</th>${Array.from({ length: innings }, (_, i) => `<td${hl('top', i)}>${cell(R.line.top, i)}</td>`).join('')}<td class="r">${R.totals.top.R}</td><td>${R.totals.top.H}</td><td>${R.totals.top.E}</td></tr>
          <tr><th>${esc(botName)}</th>${Array.from({ length: innings }, (_, i) => `<td${hl('bottom', i)}>${cell(R.line.bottom, i)}</td>`).join('')}<td class="r">${R.totals.bottom.R}</td><td>${R.totals.bottom.H}</td><td>${R.totals.bottom.E}</td></tr>
        </tbody></table></div>`;
    const our = ourTop ? R.totals.top.R : R.totals.bottom.R, opp = ourTop ? R.totals.bottom.R : R.totals.top.R;
    const big = `<div class="lz-lv-score"><div><b>${esc(ourName)}</b><span class="n">${our}</span></div><span class="dash">-</span><div><span class="n">${opp}</span><b>${esc(oppName)}</b></div></div>`;

    // いまの状況（LIVE中だけ）
    let now = '';
    if (inPlay && !cur.ended) {
      const side = cur.half;
      const slot = String(cur.nextBatterSlot || '');
      const bEntry = (R.lineups[side] || {})[slot] || {};
      const p = cur.pitcher || {};
      const base = (k) => `<i class="b${k}${cur.bases[k] ? ' on' : ''}" aria-label="${k}塁${cur.bases[k] ? '走者あり' : ''}"></i>`;
      const runners = ['1', '2', '3'].filter((k) => cur.bases[k]).map((k) => `${k}塁`).join('・');
      now = `<div class="lz-lv-now">
          <div class="lz-lv-inn"><b>${cur.inning}回${HALF[side]}</b><span>${side === 'top' ? esc(topName) : esc(botName)}の攻撃</span></div>
          <div class="lz-lv-sit">
            <div class="lz-dia" role="img" aria-label="走者：${runners || 'なし'}">${base('2')}${base('3')}${base('1')}<i class="home"></i></div>
            <div class="lz-outs" aria-label="${cur.outs}アウト"><span>OUT</span>${[0, 1].map((i) => `<i class="${i < cur.outs ? 'on' : ''}"></i>`).join('')}</div>
          </div>
          <div class="lz-lv-who"><div><span class="small muted">打者</span><b>${slot ? `${esc(slot)}番 ` : ''}${esc(name(bEntry.player_id) || bEntry.name || '')}</b></div>
          <div><span class="small muted">投手</span><b>${esc(name(p.player_id) || p.name || '')}</b></div></div>
        </div>`;
    }

    // 試合の経過（新しい順。回ごとにまとめる）
    const groups = [];
    for (const row of R.rows) {
      const k = `${row.inning}-${row.half}`;
      let gr = groups[groups.length - 1];
      if (!gr || gr.k !== k) groups.push((gr = { k, inning: row.inning, half: row.half, items: [] }));
      const pl = row.play;
      let text = '';
      if (pl.kind === 'sub') text = `<span class="muted">${esc(pl.sub_type || '交代')}：${esc(name(pl.sub_player_id))}${pl.sub_position ? `（${esc(Engine.POS_LABEL[pl.sub_position] || pl.sub_position)}）` : ''}</span>`;
      else {
        const lab = Engine.shortLabel(pl);
        const who = row.batter ? `${esc(row.batter.slot)}番 ${esc(name(row.batter.player_id))}` : '';
        text = `${who ? `<b>${who}</b>` : ''}<span>${esc(lab)}</span>`;
      }
      gr.items.push({ text, runs: row.runs || 0, hit: /安|本塁打|二塁打|三塁打|HR/.test(text) });
    }
    const half = (gr) => `${gr.inning}回${HALF[gr.half]}`;
    const log = groups.slice().reverse().map((gr) => {
      const runs = gr.items.reduce((s, x) => s + x.runs, 0);
      return `<div class="lz-lv-grp"><div class="lz-lv-gh"><b>${half(gr)}</b><span>${esc(gr.half === 'top' ? topName : botName)}</span>${runs ? `<em>${runs}点</em>` : ''}</div>
        <ol>${gr.items.slice().reverse().map((x) => `<li class="${x.runs ? 'run' : ''}">${x.text}${x.runs ? `<em>${x.runs}点</em>` : ''}</li>`).join('')}</ol></div>`;
    }).join('');
    const endNote = st === 'final' && (g.end_reason || g.end_note) ? `<div class="lz-lv-note">${esc([g.end_reason, g.end_note].filter(Boolean).join('：'))}</div>` : '';
    const upd = d.updated_at ? `<div class="small muted lz-lv-upd">最終更新 ${esc(A.fmtDT(d.updated_at))}${inPlay ? `・${REFRESH_MS / 1000}秒ごとに自動で更新` : ''}${d.redact ? '・このチームは選手名を公開していません' : ''}</div>` : '';
    const cheerBtn = A.L && A.L.member && A.L.member.status === 'active' && A.L.member.position_type !== 'staff' && d.team_id && A.trumpet ? `<div class="lz-lv-cheer"><a class="btn primary" href="#/cheer?t=${esc(d.team_id)}">${A.trumpet(18)} ${esc(d.team_name || 'このチーム')}を応援する</a></div>` : '';
    return `${head}${big}${cheerBtn}${board}${now}${endNote}
      <section class="lz-lv-log"><h2>試合の経過</h2>${log || '<div class="muted small">まだ記録がありません</div>'}</section>${upd}${opts.extra || ''}`;
  };

  // ---------- アプリ内の LIVE 画面（#/live/試合のid） ----------
  let timer = 0;
  const stopTimer = () => { clearInterval(timer); timer = 0; };
  window.addEventListener('hashchange', () => { if (A.route().name !== 'live') stopTimer(); });
  A.views.live = {
    tab: 'games',
    render(r) {
      const gid = r.args[0];
      return {
        html: `<h1>試合のLIVE</h1><div id="lzLive" class="lz-live"><p class="muted">読み込み中…</p></div>`,
        after: () => {
          const draw = async () => {
            const box = document.getElementById('lzLive');
            if (!box) return stopTimer();
            try {
              let d = A.liveFromState(gid);
              if (!d) d = A.sbChk(await A.sb.rpc('game_view', { p_game_id: gid }));
              const mine = d.team_id === (A.L.member || {}).team_id || (A.L.member || {}).is_admin;
              box.innerHTML = A.renderLive(d, { extra: mine && d.game ? `<div class="actions"><a class="btn" href="#/game/${esc(gid)}">スコア入力へ</a><button data-act="lzShare" data-t="games" data-id="${esc(gid)}">共有URL</button></div>` : '' });
              if (statusOf(d) !== 'live') stopTimer();
            } catch (e) { box.innerHTML = `<div class="card st-no">${esc(A.jaError(e))}</div>`; stopTimer(); }
          };
          stopTimer();
          draw();
          timer = setInterval(async () => {
            if (document.hidden) return;
            if (A.liveFromState(gid)) { try { await A.load(); } catch (e) { /* 次の回に */ } }
            draw();
          }, REFRESH_MS);
        },
        on: { lzShare: (el) => A.shareRecord(el.dataset.t, el.dataset.id) },
      };
    },
  };

  // ---------- 共有URL ----------
  const newToken = () => { const b = new Uint8Array(18); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  A.shareUrlOf = (token) => `${location.origin}${location.pathname}?s=${encodeURIComponent(token)}`;
  A.shareText = (d, url) => {
    const g = d.game, ev = d.event || {};
    const date = (g && g.date) || ev.date || '', time = (g && g.start_time) || ev.start_time || '', place = (g && g.ballpark) || ev.place || '';
    const opp = g ? (d.teams && d.teams[g.opp_team_id]) || '' : (d.teams && d.teams[ev.opponent_team_id]) || ev.opponent_name || '';
    return [`【試合のお知らせ】${d.team_name || ''}`, `${A.fmtDate(date, true)}${time ? ` ${time} 試合開始` : ''}`, opp ? `vs ${opp}` : '', place ? `会場：${place}` : '', '試合中はLIVEで経過を見られます。', url].filter(Boolean).join('\n');
  };
  // 試合（games）か試合の予定（events）に共有の値を付けて、URLと案内文をコピーする
  A.shareRecord = async (table, id) => {
    const row = table === 'games' ? A.G[id] : A.E[id];
    if (!row) return;
    let token = row.share;
    if (!token) {
      token = newToken();
      await A.batch([{ op: 'update', table, id, data: { share: token } }]);
    }
    const url = A.shareUrlOf(token);
    const d = table === 'games' ? A.liveFromState(id) : { team_name: (A.ownTeam() || {}).name, event: A.E[id], game: A.E[id].game_id ? A.G[A.E[id].game_id] : null, teams: Object.fromEntries(A.S.teams.map((t) => [t.id, t.name])) };
    const text = A.shareText(d, url);
    A.sheet(`<h2>試合の共有</h2>
      <p class="small">このURLを開くと、ログインしなくても、試合前は予定、試合中はLIVE、試合後は結果が見られます。${(A.myTeam() || {}).hide_players ? '選手名は非公開の設定なので、名前は出ません。' : ''}</p>
      <textarea class="lz-sharetext" rows="7" readonly>${esc(text)}</textarea>
      <div class="actions"><button class="primary" data-act="cpText">案内文ごとコピー</button><button data-act="cpUrl">URLだけ</button></div>
      <div class="actions"><a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">共有ページを開いて確かめる</a></div>
      <details class="small"><summary>共有を止める</summary><p>止めると、このURLは開けなくなります。もう一度共有すると、新しいURLになります。</p><button class="sm" data-act="stopShare">共有を止める</button></details>`, {
      cpText: () => A.copy(text),
      cpUrl: () => A.copy(url),
      stopShare: async () => { if (!A.confirm('このURLで見られないようにしますか？')) return; await A.batch([{ op: 'update', table, id, data: { share: '' } }], '共有を止めました'); A.closeSheet(); A.render(); },
    });
  };

  // ---------- 共有ページ（?s=…。ログイン不要） ----------
  A.startShared = (token) => {
    document.body.classList.add('lz-shared');
    document.getElementById('tabbar').hidden = true;
    const root = document.getElementById('app');
    root.innerHTML = '<div class="lz-live"><p class="muted center pad">読み込み中…</p></div>';
    const appUrl = location.origin + location.pathname;
    let t = 0;
    const draw = async () => {
      try {
        const d = A.sbChk(await A.sb.rpc('game_view', { p_token: token }));
        root.innerHTML = `<div class="lz-live">${A.renderLive(d)}
          <div class="lz-lv-foot"><button class="sm" id="cpShare">このページのURLをコピー</button><a class="small" href="${esc(appUrl)}">LUMOS アプリを開く</a></div></div>`;
        document.getElementById('cpShare').onclick = () => A.copy(location.href);
        document.title = `${d.team_name || 'LUMOS'} の試合 | LUMOS`;
        const st = statusOf(d);
        if (st === 'final' || st === 'cancelled') { clearInterval(t); t = 0; }
      } catch (e) {
        root.innerHTML = `<div class="lz-login"><div class="card"><h1>試合を表示できません</h1><p class="small">${esc(A.jaError(e))}</p><a class="btn" href="${esc(appUrl)}">LUMOS アプリを開く</a></div></div>`;
        clearInterval(t); t = 0;
      }
    };
    draw();
    t = setInterval(() => { if (!document.hidden) draw(); }, REFRESH_MS);
  };
  const start0 = A.start;
  A.start = () => {
    const token = new URLSearchParams(location.search).get('s');
    if (token) return A.startShared(token);
    start0();
  };

  // ---------- 「他の端末で更新がありました」を出さずに、裏で静かに最新にする ----------
  A.poll = async () => {
    if (!A.me || document.hidden || A.route().name === 'live') return;
    try {
      const { version } = await A.api('/api/version');
      if (version === A.version) { A.setSync('ok'); return; }
      const editing = A.dirty || !document.getElementById('sheet').hidden || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName);
      if (editing) return; // 入力中は何もしない（次の確認のときに反映する）
      await A.load();
      A.render();
    } catch (e) { A.setSync('err'); }
  };
})();
