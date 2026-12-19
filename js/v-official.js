// スコアの保護・修正依頼、公式戦の大会（トーナメント・リーグ戦の対戦表と結果）
(function () {
  'use strict';
  const A = window.App;
  const E = window.Engine;
  const esc = A.esc;
  const HALF = { top: '表', bottom: '裏' };
  const pname = (id) => (A.P[id] ? A.P[id].name : '');
  const jparse = (s, d) => { try { const v = JSON.parse(s || ''); return v == null ? d : v; } catch (e) { return d; } };
  const nowIso = () => new Date().toISOString();
  const fmtAt = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const gameTitle = (g) => `${A.fmtDate(g.date, true)} vs ${A.teamName(g.opp_team_id)}`;

  // =====================================================================
  // スコアの保護
  // =====================================================================
  A.lockGame = async (g) => {
    if (!A.isManager()) return A.toast('記録の確定・保護はマネージャーのみ行えます', true);
    if (!A.confirm('この試合の記録を確定し、保護します。\n保護すると、スコアとメンバー表の修正はマネージャーのみになり、ほかの人は「スコア修正依頼」から依頼します。')) return;
    await A.update('games', g.id, { status: 'final', locked: '1', locked_at: nowIso(), locked_by: A.me.player_id || '' }, '記録を確定し、保護しました');
    A.render();
  };
  A.unlockGame = async (g) => {
    if (!A.isManager()) return A.toast('保護の解除はマネージャーのみ行えます', true);
    if (!A.confirm('スコアの保護を解除しますか？（解除すると、誰でもスコアを修正できる状態に戻ります）')) return;
    await A.update('games', g.id, { locked: '0' }, '保護を解除しました');
    A.render();
  };
  // スコア入力・メンバー表の画面で、保護中の試合をマネージャー以外が開いたとき
  A.lockedNotice = (g) => `<div class="card lockcard"><div class="row" style="gap:8px">${A.icon('lock')}<b>この試合のスコアは確定・保護されています</b></div>
    <div class="small" style="margin-top:6px">${g.locked_at ? `${esc(fmtAt(g.locked_at))} に${g.locked_by && pname(g.locked_by) ? `${esc(pname(g.locked_by))}が` : ''}確定しました。` : ''}スコアやメンバー表の修正はマネージャーが行います。直したいところがあれば、修正依頼を起票してください。</div>
    <div class="actions"><a class="btn" href="#/game/${esc(g.id)}">試合詳細へ</a><button class="primary" data-act="lockReq" data-g="${esc(g.id)}">${A.icon('fix')}修正依頼</button></div></div>`;
  A.lockedBanner = (g) => `<div class="lockbar">${A.icon('lock')}<span>スコア保護中（マネージャーとして修正できます）</span></div>`;

  // =====================================================================
  // スコア修正依頼
  // =====================================================================
  const ST = { review: 'マネージャー確認待ち', fixing: '修正待ち', check: '起票者の確認待ち', done: '完了', returned: '差し戻し', withdrawn: '取り下げ' };
  const STEPS = [['request', '起票', '起票者'], ['review', '確認', 'マネージャー'], ['fixing', '修正', 'マネージャー'], ['check', '確認', '起票者']];
  const stepIdx = (st) => ({ review: 1, returned: 1, fixing: 2, check: 3, done: 4, withdrawn: 0 })[st] ?? 0;
  const reqs = () => (A.S.score_requests || []).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const myTurn = (q) => {
    const me = A.me && A.me.player_id;
    if (['review', 'fixing'].includes(q.status)) return A.isManager();
    if (q.status === 'check' || q.status === 'returned') return q.requester_id === me;
    return false;
  };
  A.scoreReqTodo = () => reqs().filter(myTurn);
  A.scoreReqOpen = () => reqs().filter((q) => !['done', 'withdrawn'].includes(q.status));

  // 試合の場面の一覧（打席・交代など）
  const scenesOf = (g) => {
    const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
    const plays = A.S.plays.filter((p) => p.game_id === g.id).sort((a, b) => Number(a.seq) - Number(b.seq));
    if (!plays.length) return [];
    let R; try { R = E.replay(g, entries, plays); } catch (e) { return []; }
    return R.rows.filter((r) => r.play && r.play.kind !== 'end').map((r) => {
      const p = r.play;
      const bat = r.batter && r.batter.player_id ? pname(r.batter.player_id) : '';
      const what = p.kind === 'sub' ? `交代（${p.sub_type || ''}${p.sub_player_id ? ' ' + pname(p.sub_player_id) : ''}）` : E.shortLabel(p);
      return { id: p.id, inning: r.inning, half: r.half, label: `${r.inning}回${HALF[r.half]} ${r.outsBefore}アウト${bat ? `　${bat}` : ''}　${what}` };
    });
  };

  // 起票のシート（試合 → 場面 → 理由）
  A.scoreReqSheet = (gid0) => {
    if (!A.me || !A.me.player_id) return A.toast('修正依頼は、自分の名前を選んでから起票してください', true);
    const st = { y: gid0 && A.G[gid0] ? A.G[gid0].date.slice(0, 4) : A.curSeason(), g: gid0 || '', play: '', reason: '' };
    const years = [...new Set(A.S.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
    const draw = () => {
      const list = A.S.games.filter((g) => (!st.y || g.date.startsWith(st.y)) && (g.status === 'final' || g.locked === '1')).sort((a, b) => b.date.localeCompare(a.date));
      const g = A.G[st.g];
      const sc = g ? scenesOf(g) : [];
      const byInn = {};
      for (const x of sc) (byInn[`${x.inning}${x.half}`] = byInn[`${x.inning}${x.half}`] || []).push(x);
      return `<h2>${A.icon('fix')} スコア修正依頼</h2>
        <div class="small muted">確定した試合のスコアを直したいときに起票します。マネージャーが確認・修正し、最後に起票した人が確認します。</div>
        <div class="reqflow">${STEPS.map(([, l, who], i) => `<span class="rqs"><b>${i + 1}</b>${l}<small>${who}</small></span>`).join('<i></i>')}</div>
        <label class="f">1. 試合を選ぶ</label>
        <div class="row" style="gap:6px"><select data-chg="rqY" style="width:auto">${years.map((x) => `<option value="${x}" ${st.y === x ? 'selected' : ''}>${x}年</option>`).join('')}</select>
        <select data-chg="rqG" style="flex:1"><option value="">試合を選んでください</option>${list.map((x) => `<option value="${esc(x.id)}" ${st.g === x.id ? 'selected' : ''}>${esc(gameTitle(x))}${x.locked === '1' ? '（保護中）' : ''}</option>`).join('')}</select></div>
        ${!list.length ? '<div class="small muted">この年に、試合終了・確定した試合はありません</div>' : ''}
        <label class="f">2. 直したい場面</label>
        ${!g ? '<div class="small muted">先に試合を選んでください</div>' : `<select data-chg="rqP"><option value="">場面を選ばない（試合全体・メンバー表・試合情報など）</option>${Object.values(byInn).map((L) => `<optgroup label="${L[0].inning}回${HALF[L[0].half]}">${L.map((x) => `<option value="${esc(x.id)}" ${st.play === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</optgroup>`).join('')}</select>
          ${g.score_mode === 'linescore' || g.score_mode === 'total' ? '<div class="tiny muted">この試合は打席ごとの記録がないため、場面は選べません</div>' : ''}`}
        <label class="f">3. 修正理由（どこを、どう直したいか）</label>
        <textarea data-chg="rqR" placeholder="例：3回裏の永松の打球はショートゴロではなくショートのエラー。紙のスコアで確認しました" style="min-height:90px">${esc(st.reason)}</textarea>
        <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="rqSend">起票する</button></div>`;
    };
    const re = () => { const b = document.getElementById('sheet-body'); if (b) b.innerHTML = draw(); };
    A.sheet(draw(), {
      close: A.closeSheet,
      rqY: (el) => { st.y = el.value; st.g = ''; st.play = ''; re(); },
      rqG: (el) => { st.g = el.value; st.play = ''; re(); },
      rqP: (el) => { st.play = el.value; },
      rqR: (el) => { st.reason = el.value; },
      rqSend: async () => {
        const ta = document.querySelector('#sheet-body textarea'); if (ta) st.reason = ta.value;
        const g = A.G[st.g];
        if (!g) return A.toast('試合を選んでください', true);
        if (!st.reason.trim()) return A.toast('修正理由を入力してください', true);
        const sc = st.play ? scenesOf(g).find((x) => x.id === st.play) : null;
        const id = A.uid();
        await A.batch([{ op: 'create', table: 'score_requests', id, data: { game_id: g.id, play_id: st.play, scene: sc ? sc.label : '試合全体', reason: st.reason.trim(), requester_id: A.me.player_id, status: 'review', steps: JSON.stringify([{ step: 'request', action: 'request', by: A.me.player_id, at: nowIso() }]) } }], 'スコア修正依頼を起票しました。マネージャーの確認を待ちます');
        A.closeSheet();
        A.go(`#/score-req/${id}`);
      },
    });
  };

  const stepper = (q) => {
    const k = stepIdx(q.status);
    return `<div class="reqflow big">${STEPS.map(([, l, who], i) => `<span class="rqs ${q.status === 'withdrawn' ? '' : i < k || q.status === 'done' ? 'done' : i === k ? 'now' : ''}"><b>${i < k || q.status === 'done' ? A.icon('check') : i + 1}</b>${l}<small>${who}</small></span>`).join('<i></i>')}</div>`;
  };
  const stBadge = (q) => `<span class="badge rqb rq-${q.status}">${ST[q.status] || q.status}</span>`;
  const reqCard = (q) => {
    const g = A.G[q.game_id];
    return `<a class="card link" href="#/score-req/${esc(q.id)}"><div class="row">${stBadge(q)}${myTurn(q) ? '<span class="badge rqb rq-me">あなたの番</span>' : ''}<span class="sp"></span><span class="tiny muted">${esc(fmtAt(q.created_at))}</span></div>
      <div class="title" style="margin-top:4px">${g ? esc(gameTitle(g)) : '（試合が見つかりません）'}</div>
      <div class="small">${esc(q.scene || '')}</div><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(q.reason || '')}</div>
      <div class="tiny muted">起票：${esc(pname(q.requester_id))}</div></a>`;
  };

  A.views['score-reqs'] = {
    tab: 'games',
    render(r) {
      const f = r.q.get('f') || 'open';
      const all = reqs();
      const list = f === 'open' ? all.filter((q) => !['done', 'withdrawn'].includes(q.status)) : f === 'me' ? all.filter(myTurn) : all;
      return {
        html: `<div class="row"><h1 style="flex:1">スコア修正依頼</h1><button class="primary sm" data-act="rqNew">${A.icon('fix')}起票する</button></div>
          <div class="small muted">確定・保護した試合のスコアの修正は、この依頼で進めます。起票者 → マネージャー（確認）→ マネージャー（修正）→ 起票者（確認）の順です。</div>
          <div class="chips" style="margin:10px 0">${[['me', `あなたの番（${all.filter(myTurn).length}）`], ['open', `対応中（${all.filter((q) => !['done', 'withdrawn'].includes(q.status)).length}）`], ['all', `すべて（${all.length}）`]].map(([k, l]) => `<a class="chip ${f === k ? 'on' : ''}" href="#/score-reqs?f=${k}">${l}</a>`).join('')}</div>
          ${list.map(reqCard).join('') || '<div class="card muted">該当する依頼はありません</div>'}`,
        on: { rqNew: () => A.scoreReqSheet() },
      };
    },
  };

  A.views['score-req'] = {
    tab: 'games',
    render(r) {
      const q = (A.S.score_requests || []).find((x) => x.id === r.args[0]);
      if (!q) return '<div class="card">依頼が見つかりません</div>';
      const g = A.G[q.game_id];
      const me = A.me && A.me.player_id;
      const mine = q.requester_id === me;
      const mgr = A.isManager();
      const steps = jparse(q.steps, []);
      const ACT = { request: '起票', approve: '確認（修正へ）', return: '差し戻し', fixed: '修正しました', ok: '確認・完了', redo: 'まだ直っていない', resubmit: '再提出', withdraw: '取り下げ' };
      const btns = [];
      if (q.status === 'review' && mgr) btns.push('<button data-act="rqRet">差し戻す</button>', '<button class="primary" data-act="rqOk1">内容を確認した（修正へ）</button>');
      if (q.status === 'fixing' && mgr) btns.push(g ? `<a class="btn" href="#/score/${esc(g.id)}${q.play_id ? `?play=${esc(q.play_id)}` : ''}">${A.icon('fix')}スコアを開く</a>` : '', '<button class="primary" data-act="rqFixed">修正した（起票者の確認へ）</button>');
      if (q.status === 'check' && mine) btns.push('<button data-act="rqRedo">まだ直っていない</button>', '<button class="primary" data-act="rqDone">確認した（完了）</button>');
      if (q.status === 'returned' && mine) btns.push('<button data-act="rqWd">取り下げる</button>', '<button class="primary" data-act="rqResub">理由を直して再提出</button>');
      if (q.status === 'review' && mine) btns.push('<button data-act="rqWd">取り下げる</button>');
      const waitWho = { review: 'マネージャーの確認待ちです', fixing: 'マネージャーの修正待ちです', check: `${pname(q.requester_id)}さんの確認待ちです`, returned: `差し戻されました。${pname(q.requester_id)}さんが理由を直して再提出するか、取り下げます`, done: '完了しました', withdrawn: '取り下げられました' }[q.status];
      const step = async (status, action, comment, extra) => {
        const list = [...steps, { step: q.status, action, by: me || '', at: nowIso(), comment: comment || '' }];
        await A.update('score_requests', q.id, { status, steps: JSON.stringify(list), ...(extra || {}) }, `${ACT[action]}にしました`);
        A.render();
      };
      const ask = (title, ph, required, cb) => {
        A.sheet(`<h2>${esc(title)}</h2><textarea id="rqc" placeholder="${esc(ph)}" style="min-height:90px"></textarea><div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="ok">送る</button></div>`, {
          close: A.closeSheet,
          ok: async () => { const v = document.getElementById('rqc').value.trim(); if (required && !v) return A.toast('内容を入力してください', true); A.closeSheet(); await cb(v); },
        });
      };
      return {
        html: `<h1>スコア修正依頼</h1>
          ${stepper(q)}
          <div class="card"><div class="row">${stBadge(q)}<span class="sp"></span><span class="tiny muted">起票 ${esc(fmtAt(q.created_at))}</span></div>
            <div class="small" style="margin-top:6px">${esc(waitWho || '')}</div>
            <dl class="rqdl"><dt>試合</dt><dd>${g ? `<a href="#/game/${esc(g.id)}">${esc(gameTitle(g))}</a>${g.locked === '1' ? ` <span class="badge rec lock">${A.icon('lock')}保護中</span>` : ''}` : '（見つかりません）'}</dd>
            <dt>場面</dt><dd>${esc(q.scene || '試合全体')}${g && q.play_id ? `　<a class="small" href="#/gamelog/${esc(g.id)}">試合の経過で見る</a>` : ''}</dd>
            <dt>修正理由</dt><dd style="white-space:pre-wrap">${esc(q.reason || '')}</dd>
            <dt>起票者</dt><dd>${esc(pname(q.requester_id))}</dd>
            ${q.fix_note ? `<dt>修正の内容</dt><dd style="white-space:pre-wrap">${esc(q.fix_note)}</dd>` : ''}</dl>
            ${btns.length ? `<div class="actions">${btns.join('')}</div>` : ''}</div>
          <h2>経過</h2>
          <div class="card">${steps.map((x) => `<div class="rqlog"><b>${esc(ACT[x.action] || x.action)}</b><span>${esc(pname(x.by) || '')}</span><span class="tiny muted">${esc(fmtAt(x.at))}</span>${x.comment ? `<div class="small" style="white-space:pre-wrap">${esc(x.comment)}</div>` : ''}</div>`).join('')}</div>`,
        on: {
          rqOk1: () => step('fixing', 'approve'),
          rqRet: () => ask('差し戻す理由', '例：紙のスコアでも記録どおりでした', true, (v) => step('returned', 'return', v)),
          rqFixed: () => ask('修正の内容', '例：3回裏2打席目を「6-3」から「E6」に修正しました', true, (v) => step('check', 'fixed', v, { fix_note: v })),
          rqRedo: () => ask('まだ直っていないところ', '例：打点が残ったままです', true, (v) => step('fixing', 'redo', v)),
          rqDone: () => step('done', 'ok'),
          rqWd: () => { if (A.confirm('この依頼を取り下げますか？')) step('withdrawn', 'withdraw'); },
          rqResub: () => {
            A.sheet(`<h2>理由を直して再提出</h2><textarea id="rqc" style="min-height:110px">${esc(q.reason || '')}</textarea><div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="ok">再提出</button></div>`, {
              close: A.closeSheet,
              ok: async () => { const v = document.getElementById('rqc').value.trim(); if (!v) return A.toast('修正理由を入力してください', true); A.closeSheet(); await step('review', 'resubmit', '', { reason: v }); },
            });
          },
        },
      };
    },
  };

  // =====================================================================
  // 公式戦の大会（トーナメント・リーグ戦）
  // =====================================================================
  const tours = (y) => (A.S.tournaments || []).filter((t) => !y || String(t.season) === String(y)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ja'));
  A.tourOf = (g) => (g.tournament_id && (A.S.tournaments || []).find((t) => t.id === g.tournament_id)) || null;
  const teamsOf = (t) => jparse(t.teams, []);
  const matchesOf = (t) => jparse(t.matches, {});
  const own = () => A.ownTeam();
  const tn = (id) => (id ? A.teamName(id) : '');
  // その大会の自チームの試合（大会の登録か、同じ年・同じ大会名）
  const ourGames = (t) => A.S.games.filter((g) => (g.tournament_id === t.id || (!g.tournament_id && g.tournament && g.tournament === t.name && g.date.startsWith(String(t.season)))));
  // 自チームの試合記録から、対戦の結果を出す
  const fromGame = (t, x, y) => {
    const o = own(); if (!o || (x !== o.id && y !== o.id)) return null;
    const opp = x === o.id ? y : x;
    const g = ourGames(t).find((gg) => gg.opp_team_id === opp && gg.status !== 'scheduled');
    if (!g) return null;
    const s = A.gameLine(g);
    if (s.our === '' || s.our == null) return null;
    const ourS = Number(s.our), oppS = Number(s.opp);
    const res = s.res === '勝' ? 'our' : s.res === '負' ? 'opp' : '';
    return { as: x === o.id ? ourS : oppS, bs: x === o.id ? oppS : ourS, w: res ? ((res === 'our') === (x === o.id) ? 'a' : 'b') : '', date: g.date, game: g, note: g.end_reason || '' };
  };
  // ---------- トーナメント ----------
  const partsOf = (t) => jparse(t.parts, []).filter(Boolean);
  const bracket = (t) => {
    const teams = teamsOf(t);
    const P = Math.max(1, partsOf(t).length);
    const n = teams.length;
    const size = Math.max(2 * P, 2 ** Math.ceil(Math.log2(Math.max(2 * P, n))));
    // 足りない枠は不戦にする（上のチームから順にシード＝1回戦なし）
    let fill = size - n;
    const slots = [];
    for (const id of teams) { slots.push(id); if (fill > 0 && slots.length % 2 === 1 && id) { slots.push(''); fill--; } }
    while (slots.length < size) slots.push('');
    const M = matchesOf(t);
    const rounds = [];
    // bye: 不戦（組み合わせの空き枠）。勝者が決まっていない枠（未定）とは区別する
    let cur = slots.map((id) => ({ id, bye: !id }));
    let r = 0;
    while (cur.length > P) {
      const ms = [];
      for (let i = 0; i < cur.length; i += 2) {
        const a = cur[i].id, b = cur[i + 1].id, ya = cur[i].bye, yb = cur[i + 1].bye;
        const key = `r${r}m${i / 2}`;
        let m = { ...(M[key] || {}) };
        const auto = a && b ? fromGame(t, a, b) : null;
        if (auto && m.as == null) m = { ...auto, ...m, auto: true };
        else if (auto) m.game = auto.game;
        let w = '';
        if (a && yb) w = 'a'; else if (b && ya) w = 'b';
        else if (!a || !b) w = '';
        else if (m.w) w = m.w;
        else if (m.as != null && m.bs != null && m.as !== '' && m.bs !== '' && Number(m.as) !== Number(m.bs)) w = Number(m.as) > Number(m.bs) ? 'a' : 'b';
        const bye = ya || yb;
        ms.push({ key, r, i: i / 2, a, b, ya, yb, m, w, bye, win: w === 'a' ? a : w === 'b' ? b : '', allBye: ya && yb });
      }
      rounds.push(ms);
      cur = ms.map((x) => ({ id: x.win, bye: x.allBye }));
      r++;
    }
    return { size, rounds, P, parts: partsOf(t) };
  };
  const roundName = (r, total, P) => (r === total - 1 ? (P > 1 ? '代表決定戦' : '決勝') : r === total - 2 ? '準決勝' : r === total - 3 ? '準々決勝' : `${r + 1}回戦`);
  // 自チームの成績（トーナメント：どこまで勝ち進んだか／リーグ：勝敗と順位）
  A.tourResult = (t) => {
    const o = own(); if (!o) return '';
    if (t.format === 'league') {
      const tb = leagueTable(t);
      const k = tb.rows.findIndex((x) => x.id === o.id);
      if (k < 0) return '';
      const x = tb.rows[k];
      return x.g ? `${x.w}勝${x.l}敗${x.d ? `${x.d}分` : ''}・${x.rank}位` : '';
    }
    const { rounds, P, parts } = bracket(t);
    if (!rounds.length) return '';
    const total = rounds.length;
    let last = -1, lost = false;
    for (const ms of rounds) for (const m of ms) if ((m.a === o.id || m.b === o.id) && !m.bye) { last = m.r; if (m.win && m.win !== o.id) lost = true; }
    if (last < 0) return '';
    if (P > 1) {
      const k = rounds[total - 1].findIndex((m) => m.win === o.id);
      if (k >= 0) return `${parts[k] || `${k + 1}パート`}代表`;
      if (lost) return last === total - 1 ? '代表決定戦で敗退' : `${roundName(last, total, P)}敗退`;
      return `${roundName(last, total, P)}に進出`;
    }
    const fin = rounds[total - 1][0];
    if (fin.win === o.id) return '優勝';
    if (lost) return last === total - 1 ? '準優勝' : last === total - 2 ? 'ベスト4' : last === total - 3 ? 'ベスト8' : `${roundName(last, total)}敗退`;
    return `${roundName(last, total)}に進出`;
  };
  // ---------- リーグ戦 ----------
  const lkey = (x, y) => (x < y ? `${x}_${y}` : `${y}_${x}`);
  const lmatch = (t, x, y) => {
    const M = matchesOf(t);
    const k = lkey(x, y);
    const raw = M[k];
    const flip = !(x < y); // 保存は id の小さい方が a
    let m = raw ? { ...raw } : null;
    const auto = fromGame(t, x < y ? x : y, x < y ? y : x);
    if (!m && auto) m = { ...auto, auto: true };
    if (!m || m.as == null || m.as === '') return null;
    return flip ? { ...m, as: m.bs, bs: m.as, w: m.w === 'a' ? 'b' : m.w === 'b' ? 'a' : '' } : m;
  };
  const leagueTable = (t) => {
    const ids = teamsOf(t).filter(Boolean);
    const rows = ids.map((id) => {
      const x = { id, g: 0, w: 0, l: 0, d: 0, rf: 0, ra: 0 };
      for (const o of ids) {
        if (o === id) continue;
        const m = lmatch(t, id, o);
        if (!m) continue;
        x.g++; x.rf += Number(m.as) || 0; x.ra += Number(m.bs) || 0;
        const w = m.w || (Number(m.as) > Number(m.bs) ? 'a' : Number(m.as) < Number(m.bs) ? 'b' : '');
        if (w === 'a') x.w++; else if (w === 'b') x.l++; else x.d++;
      }
      x.pct = x.w + x.l ? x.w / (x.w + x.l) : null;
      return x;
    });
    rows.sort((a, b) => b.w - a.w || a.l - b.l || (b.rf - b.ra) - (a.rf - a.ra) || b.rf - a.rf);
    let rank = 0, prev = null;
    rows.forEach((x, i) => { const key = `${x.w}-${x.l}-${x.rf - x.ra}`; if (key !== prev) { rank = i + 1; prev = key; } x.rank = rank; });
    return { ids, rows };
  };

  // 試合結果を入力するシート
  const matchSheet = (t, key, a, b, round) => {
    const M = matchesOf(t);
    const m = M[key] || {};
    const auto = fromGame(t, a, b);
    A.sheet(`<h2>${esc(round || '試合結果')}</h2>
      <div class="mtx"><div><b>${esc(tn(a))}</b><input type="number" min="0" inputmode="numeric" id="mA" value="${esc(m.as ?? (auto ? auto.as : ''))}"></div><span>-</span><div><input type="number" min="0" inputmode="numeric" id="mB" value="${esc(m.bs ?? (auto ? auto.bs : ''))}"><b>${esc(tn(b))}</b></div></div>
      ${auto ? `<div class="small muted">自チームの試合記録（${esc(A.fmtDate(auto.date))}）の得点を表示しています。<a href="#/game/${esc(auto.game.id)}">試合詳細</a></div>` : ''}
      <label class="f">勝ったチーム（同点で抽選・タイブレークなどのとき）</label>
      <div class="seg"><button type="button" class="${!m.w ? 'on' : ''}" data-act="mW" data-v="">得点で決める</button><button type="button" class="${m.w === 'a' ? 'on' : ''}" data-act="mW" data-v="a">${esc(tn(a))}</button><button type="button" class="${m.w === 'b' ? 'on' : ''}" data-act="mW" data-v="b">${esc(tn(b))}</button></div>
      <div class="grid2"><div><label class="f">日付</label><input type="date" id="mD" value="${esc(m.date || (auto ? auto.date : ''))}"></div><div><label class="f">メモ</label><input id="mN" value="${esc(m.note || '')}" placeholder="例：7回コールド"></div></div>
      <div class="actions"><button data-act="mClr">結果を消す</button><button class="primary" data-act="mOk">保存</button></div>`, {
      mW: (el) => { m._w = el.dataset.v; document.querySelectorAll('[data-act=mW]').forEach((x) => x.classList.toggle('on', x === el)); },
      mClr: async () => { const M2 = matchesOf(t); delete M2[key]; await A.update('tournaments', t.id, { matches: JSON.stringify(M2) }, '結果を消しました'); A.closeSheet(); A.render(); },
      mOk: async () => {
        const as = document.getElementById('mA').value, bs = document.getElementById('mB').value;
        const M2 = matchesOf(t);
        M2[key] = { as: as === '' ? '' : Number(as), bs: bs === '' ? '' : Number(bs), w: m._w !== undefined ? m._w : m.w || '', date: document.getElementById('mD').value, note: document.getElementById('mN').value.trim() };
        await A.update('tournaments', t.id, { matches: JSON.stringify(M2) }, '結果を保存しました');
        A.closeSheet(); A.render();
      },
    });
  };

  // 大会の登録・名前の変更（試合情報の画面からも使う）
  A.tourEditSheet = (t0, opt = {}) => {
    const t = t0 || { season: opt.season || A.curSeason(), name: opt.name || '', format: 'tournament' };
    A.sheet(`<h2>${t0 ? '大会の名前・形式' : '大会を追加'}</h2>
      <label class="f">大会名</label><input id="tN" value="${esc(t.name || '')}" placeholder="例：天皇賜杯 大分県予選">
      <div class="grid2"><div><label class="f">シーズン</label><input id="tY" type="number" value="${esc(t.season || '')}"></div>
      <div><label class="f">形式</label><select id="tF"><option value="tournament" ${t.format !== 'league' ? 'selected' : ''}>トーナメント</option><option value="league" ${t.format === 'league' ? 'selected' : ''}>リーグ戦</option></select></div></div>
      <label class="f">パート（トーナメントで、全体の決勝をせずパートごとに代表を決めるとき）</label><input id="tP" value="${esc(partsOf(t).join('、'))}" placeholder="例：Aパート、Bパート（なければ空欄）">
      <label class="f">大会の要項・メモ</label><textarea id="tM" style="min-height:80px" placeholder="例：9回戦。コールドは5回以降7点差">${esc(t.note || '')}</textarea>
      ${t0 ? '<div class="tiny muted">名前を直すと、この大会の試合記録の大会名もあわせて直ります。</div>' : ''}
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="tOk">保存</button></div>`, {
      close: A.closeSheet,
      tOk: async () => {
        const name = document.getElementById('tN').value.trim(), season = document.getElementById('tY').value.trim(), format = document.getElementById('tF').value;
        const parts = JSON.stringify(document.getElementById('tP').value.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean));
        const note = document.getElementById('tM').value.trim();
        if (!name) return A.toast('大会名を入力してください', true);
        const ops = [];
        let id = t0 && t0.id;
        if (t0) {
          ops.push({ op: 'update', table: 'tournaments', id, data: { name, season, format, parts, note } });
          if (name !== t0.name) for (const g of ourGames(t0)) if (g.id !== opt.skip && (g.locked !== '1' || A.isManager())) ops.push({ op: 'update', table: 'games', id: g.id, data: { tournament: name, tournament_id: id } });
        } else {
          id = A.uid();
          const o = own();
          ops.push({ op: 'create', table: 'tournaments', id, data: { name, season, format, parts, note, teams: JSON.stringify(o ? [o.id] : []), matches: '{}' } });
          // 同じ年・同じ大会名の試合記録をこの大会につなぐ
          for (const g of A.S.games) if (g.id !== opt.skip && !g.tournament_id && g.tournament === name && g.date.startsWith(season) && (g.locked !== '1' || A.isManager())) ops.push({ op: 'update', table: 'games', id: g.id, data: { tournament_id: id } });
        }
        await A.batch(ops, t0 ? '保存しました' : '大会を追加しました');
        A.closeSheet();
        if (opt.onSaved) opt.onSaved(id, name); else A.render();
      },
    });
  };

  // ---------- 組合せ表の取り込み（JSON） ----------
  // 形式：{ format:"baseline-tournament", name, season, type:"tournament"|"league", parts:[...], note,
  //         teams:[{name, aliases?:[...]}], slots:[チーム名 or ""], results:[{a, b, as, bs, date, note, w?}] }
  // チーム名は登録チームと照らし合わせる（(株)・株式会社・空白・字体の違いを無視、部分一致も候補にする）
  const normName = (x) => String(x || '').normalize('NFKC').replace(/醬/g, '醤').replace(/[（(]株[）)]|株式会社|医療法人\S*?会|[（(][^（）()]*[）)]$|[\s・　]/g, '').toLowerCase();
  const matchTeam = (nm, aliases) => {
    const keys = [nm, ...(aliases || [])].map(normName).filter(Boolean);
    const teams = A.S.teams;
    for (const k of keys) { const hit = teams.filter((t) => normName(t.name) === k || normName(t.short_name) === k); if (hit.length) { const o = own(); return (o && hit.find((t) => t.id === o.id)) || hit[0]; } }
    for (const k of keys) { if (k.length < 3) continue; const hit = teams.filter((t) => { const n = normName(t.name); return n.length >= 3 && (n.includes(k) || k.includes(n)); }); if (hit.length === 1) return hit[0]; }
    return null;
  };
  const importSheet = () => {
    let data = null, map = {}, err = '', target = '', linkG = {};
    const parse = (txt) => {
      err = ''; data = null;
      try { data = JSON.parse(txt); } catch (e) { err = 'ファイルの形式が読み取れません（JSON）'; return; }
      if (!data || !Array.isArray(data.slots || data.teams)) { err = '組合せ表のデータが見つかりません'; data = null; return; }
      map = {};
      for (const t of data.teams || []) { const hit = matchTeam(t.name, t.aliases); map[t.name] = hit ? hit.id : '__new'; }
      const same = tours(String(data.season)).find((t) => normName(t.name) === normName(data.name) || (normName(t.name).length >= 4 && normName(data.name).includes(normName(t.name))));
      target = same ? same.id : '';
    };
    const ownGames = () => {
      if (!data) return [];
      const o = own(); if (!o) return [];
      const dates = (data.results || []).map((x) => x.date).filter(Boolean).sort();
      const opp = new Set();
      for (const x of data.results || []) { const a = map[x.a], b = map[x.b]; if (a === o.id && b && b !== '__new') opp.add(b); if (b === o.id && a && a !== '__new') opp.add(a); }
      return A.S.games.filter((g) => opp.has(g.opp_team_id) && (!dates.length || (g.date >= dates[0] && g.date <= dates[dates.length - 1])));
    };
    const draw = () => {
      if (!data) return `<h2>${A.icon('bracket')} 組合せ表を取り込む</h2>
        <div class="small muted">大会の組合せ表（トーナメント表）のデータファイル（.json）を選ぶと、大会・参加チーム・対戦結果をまとめて登録します。登録されていないチームは、取り込む前にお知らせします。</div>
        <label class="f">データファイル</label><input type="file" id="impF" accept=".json,application/json">
        <label class="f">または内容を貼り付け</label><textarea id="impT" style="min-height:80px" placeholder='{"format":"baseline-tournament", ...}'></textarea>
        ${err ? `<div class="small" style="color:#c0392b">${esc(err)}</div>` : ''}
        <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="impRead">読み込む</button></div>`;
      const unknown = (data.teams || []).filter((t) => map[t.name] === '__new');
      const gs = ownGames();
      const cand = tours(String(data.season));
      return `<h2>${A.icon('bracket')} 取り込む内容の確認</h2>
        <dl class="rqdl"><dt>大会名</dt><dd>${esc(data.name)}</dd><dt>シーズン</dt><dd>${esc(data.season)}年</dd><dt>形式</dt><dd>${data.type === 'league' ? 'リーグ戦' : 'トーナメント'}${(data.parts || []).length > 1 ? `（${esc(data.parts.join('・'))}。パートごとに代表を決める）` : ''}</dd><dt>結果</dt><dd>${(data.results || []).length}試合</dd></dl>
        <label class="f">登録先</label>
        <select data-chg="impTo"><option value="">新しい大会として登録</option>${cand.map((t) => `<option value="${esc(t.id)}" ${target === t.id ? 'selected' : ''}>「${esc(t.name)}」を上書き（名前も変更）</option>`).join('')}</select>
        ${unknown.length ? `<div class="impwarn">${A.icon('warn')}<div><b>登録されていないチームが${unknown.length}チームあります</b><div class="small">${unknown.map((t) => esc(t.name)).join('、')}</div><div class="tiny">下の一覧で、登録済みのチームを選ぶか「新しく登録」のまま取り込んでください。</div></div></div>` : '<div class="small" style="color:#1d6b52;margin-top:8px">参加チームはすべて登録済みのチームと照らし合わせできました。</div>'}
        <label class="f">参加チームの照らし合わせ（${(data.teams || []).length}チーム）</label>
        <div class="impmap">${(data.teams || []).map((t) => `<div class="impr ${map[t.name] === '__new' ? 'new' : ''}"><span>${esc(t.name)}</span><select data-chg="impM" data-v="${esc(t.name)}"><option value="__new" ${map[t.name] === '__new' ? 'selected' : ''}>新しく登録する</option>${A.teamOptions(A.S.teams, map[t.name])}</select></div>`).join('')}</div>
        ${gs.length ? `<label class="f">自チームの試合記録</label><div class="small muted">この大会の試合として、つなぎます。大会名と区分（公式戦）もそろえます。</div>${gs.map((g) => `<label class="gfi"><input type="checkbox" data-chg="impG" data-v="${esc(g.id)}" ${linkG[g.id] === false ? '' : 'checked'}><span>${esc(gameTitle(g))}（${esc(g.category || '')}${g.tournament ? `・${esc(g.tournament)}` : ''}）</span>${g.locked === '1' && !A.isManager() ? '<span class="tiny muted">保護中のため変更不可</span>' : ''}</label>`).join('')}` : ''}
        <div class="actions"><button data-act="impBack">ファイルを選び直す</button><button class="primary" data-act="impGo">取り込む</button></div>`;
    };
    const re = () => { const b = document.getElementById('sheet-body'); if (b) { const y0 = b.scrollTop; b.innerHTML = draw(); b.scrollTop = y0; } };
    A.sheet(draw(), {
      close: A.closeSheet,
      impRead: async () => {
        const f = document.getElementById('impF').files[0];
        const txt = f ? await f.text() : document.getElementById('impT').value;
        if (!txt.trim()) { err = 'ファイルを選ぶか、内容を貼り付けてください'; return re(); }
        parse(txt); re();
      },
      impBack: () => { data = null; re(); },
      impTo: (el) => { target = el.value; },
      impM: (el) => { map[el.dataset.v] = el.value; re(); },
      impG: (el) => { linkG[el.dataset.v] = el.checked; },
      impGo: async () => {
        const unknown = (data.teams || []).filter((t) => map[t.name] === '__new');
        if (unknown.length && !A.confirm(`登録されていない${unknown.length}チームを、新しいチームとして登録します。\n${unknown.map((t) => t.name).join('\n')}`)) return;
        const ops = [];
        const idOf = {};
        for (const t of data.teams || []) {
          if (map[t.name] === '__new') { const id = A.uid(); idOf[t.name] = id; ops.push({ op: 'create', table: 'teams', id, data: { name: t.name, is_own: '0', prefecture: t.prefecture || '', branch: t.branch || '' } }); }
          else idOf[t.name] = map[t.name];
        }
        const slots = (data.slots || (data.teams || []).map((t) => t.name)).map((nm) => (nm ? idOf[nm] || '' : ''));
        const tid = target || A.uid();
        const parts = JSON.stringify(data.parts || []);
        const base = { name: data.name, season: String(data.season), format: data.type === 'league' ? 'league' : 'tournament', parts, note: data.note || '', teams: JSON.stringify(slots) };
        // 結果は、組合せから試合の位置を求めて入れる（日付順）
        const tmp = { ...base, id: tid, matches: '{}' };
        const M = {};
        const res = (data.results || []).slice().sort((x, y) => String(x.date || '').localeCompare(String(y.date || '')));
        const miss = [];
        for (const x of res) {
          const a = idOf[x.a], b = idOf[x.b];
          if (tmp.format === 'league') { const k = lkey(a, b); M[k] = a < b ? { as: x.as, bs: x.bs, w: x.w || '', date: x.date || '', note: x.note || '' } : { as: x.bs, bs: x.as, w: x.w === 'a' ? 'b' : x.w === 'b' ? 'a' : '', date: x.date || '', note: x.note || '' }; continue; }
          tmp.matches = JSON.stringify(M);
          const mm = bracket(tmp).rounds.flat().find((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a));
          if (!mm) { miss.push(`${x.a} 対 ${x.b}`); continue; }
          const flip = mm.a === b;
          M[mm.key] = { as: flip ? x.bs : x.as, bs: flip ? x.as : x.bs, w: x.w ? ((x.w === 'a') !== flip ? 'a' : 'b') : '', date: x.date || '', note: x.note || '' };
        }
        base.matches = JSON.stringify(M);
        const old = target ? (A.S.tournaments || []).find((t) => t.id === target) : null;
        ops.push(target ? { op: 'update', table: 'tournaments', id: tid, data: base } : { op: 'create', table: 'tournaments', id: tid, data: base });
        const linked = new Set();
        for (const g of ownGames()) if (linkG[g.id] !== false && (g.locked !== '1' || A.isManager())) { ops.push({ op: 'update', table: 'games', id: g.id, data: { tournament: data.name, tournament_id: tid, category: '公式戦' } }); linked.add(g.id); }
        if (old) for (const g of ourGames(old)) if (!linked.has(g.id) && (g.locked !== '1' || A.isManager())) ops.push({ op: 'update', table: 'games', id: g.id, data: { tournament: data.name, tournament_id: tid } });
        await A.batch(ops, `${data.name}を取り込みました`);
        if (miss.length) A.toast(`組合せの中に見つからない対戦がありました：${miss.join('、')}`, true);
        A.closeSheet();
        A.go(`#/tournament/${tid}`);
      },
    });
    // ファイルを選んだらすぐ読む
    setTimeout(() => { const f = document.getElementById('impF'); if (f) f.onchange = async () => { if (f.files[0]) { parse(await f.files[0].text()); re(); } }; }, 0);
  };

  A.views.tournaments = {
    tab: 'games',
    render(r) {
      const y = r.q.has('y') ? r.q.get('y') : A.curSeason(); // '' = すべてのシーズン
      const years = [...new Set([...A.S.games.map((g) => g.date.slice(0, 4)), ...(A.S.tournaments || []).map((t) => String(t.season))])].filter(Boolean).sort().reverse();
      const list = tours(y);
      // 登録していない大会名（試合記録の大会名だけある）
      const names = [...new Set(A.S.games.filter((g) => g.category === '公式戦' && g.tournament && !g.tournament_id && (!y || g.date.startsWith(y)) && !list.some((t) => t.name === g.tournament)).map((g) => g.tournament))];
      const card = (t) => {
        const gs = ourGames(t);
        const res = A.tourResult(t);
        let w = 0, l = 0, d = 0;
        for (const g of gs) { const s = A.gameLine(g); if (s.res === '勝') w++; else if (s.res === '負') l++; else if (s.res === '分') d++; }
        return `<a class="card link" href="#/tournament/${esc(t.id)}"><div class="row"><span class="tour-ic">${A.icon(t.format === 'league' ? 'grid' : 'bracket')}</span><div style="flex:1;min-width:0"><div class="title">${esc(t.name)}</div>
          <div class="small muted">${t.format === 'league' ? 'リーグ戦' : 'トーナメント'}・${teamsOf(t).filter(Boolean).length}チーム・自チームの試合 ${gs.length}（${w}勝${l}敗${d ? `${d}分` : ''}）</div></div>${res ? `<span class="badge tres">${esc(res)}</span>` : ''}</div></a>`;
      };
      return {
        html: `<div class="row" style="gap:6px;flex-wrap:wrap"><h1 style="flex:1">公式戦一覧</h1><button class="sm" data-act="tImp">${A.icon('bracket')}組合せ表を取り込む</button><button class="primary sm" data-act="tAdd">＋大会を追加</button></div>
          <div class="fsel"><label><span class="tiny muted">シーズン</span><select data-chg="tY"><option value="" ${y === '' ? 'selected' : ''}>すべてのシーズン</option>${years.map((x) => `<option value="${x}" ${y === x ? 'selected' : ''}>${x}年</option>`).join('')}</select></label></div>
          ${y ? (list.map(card).join('') || '<div class="card muted">この年の大会はまだ登録されていません</div>') : (years.map((yy) => { const L = tours(yy); return L.length ? `<h2>${yy}年</h2>${L.map(card).join('')}` : ''; }).join('') || '<div class="card muted">大会はまだ登録されていません</div>')}
          ${names.length ? `<h2>試合記録にある大会名</h2><div class="small muted">試合記録に大会名だけがあり、大会として登録されていないものです。登録すると対戦表と結果を作れます。</div>${names.map((nm) => `<div class="card row"><span style="flex:1">${esc(nm)}</span><button class="sm" data-act="tReg" data-v="${esc(nm)}">大会として登録</button></div>`).join('')}` : ''}`,
        on: {
          tY: (el) => A.go(`#/tournaments?y=${el.value}`),
          tAdd: () => A.tourEditSheet(null, { season: y || A.curSeason() }),
          tImp: () => importSheet(),
          tReg: (el) => A.tourEditSheet(null, { season: y || A.curSeason(), name: el.dataset.v }),
        },
      };
    },
  };

  // チームを選ぶ（登録チームから／新しく追加）
  const teamPickSheet = (t, onPick, exclude) => {
    const ex = new Set(exclude || []);
    const cand = A.S.teams.filter((x) => !ex.has(x.id));
    A.sheet(`<h2>チームを選ぶ</h2>
      <select id="tpS"><option value="">登録チームから選ぶ</option>${A.teamOptions(cand, '')}</select>
      <label class="f">または新しいチームを追加</label><input id="tpN" placeholder="チーム名">
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="tpOk">決定</button></div>`, {
      close: A.closeSheet,
      tpOk: async () => {
        const sel = document.getElementById('tpS').value, nm = document.getElementById('tpN').value.trim();
        if (!sel && !nm) return A.toast('チームを選ぶか、名前を入力してください', true);
        let id = sel;
        if (!id) {
          const exist = A.S.teams.find((x) => x.name === nm);
          if (exist) id = exist.id;
          else { id = A.uid(); await A.batch([{ op: 'create', table: 'teams', id, data: { name: nm, is_own: '0' } }]); }
        }
        A.closeSheet();
        await onPick(id);
      },
    });
  };

  A.views.tournament = {
    tab: 'games',
    render(r) {
      const t = (A.S.tournaments || []).find((x) => x.id === r.args[0]);
      if (!t) return '<div class="card">大会が見つかりません</div>';
      const o = own();
      const teams = teamsOf(t);
      const isL = t.format === 'league';
      const ed = r.q.get('e') === '1';
      const save = async (data, msg) => { await A.update('tournaments', t.id, data, msg); A.render(); };
      const gs = ourGames(t).sort((a, b) => a.date.localeCompare(b.date));
      const tname = (id) => (id ? `<span class="${o && id === o.id ? 'ownt' : ''}">${esc(tn(id))}</span>` : '<span class="muted">（不戦）</span>');
      // 参加チームの編集
      const teamEditor = `<div class="card"><div class="row"><b style="flex:1">参加チーム（${teams.filter(Boolean).length}）</b><button class="sm" data-act="tmAdd">＋チーム</button>${isL ? '' : '<button class="sm" data-act="tmBye">＋不戦（シード）</button>'}</div>
        <div class="small muted">${isL ? '総当たりの対戦表を作ります。' : '並び順がトーナメントの組み合わせです（上から1-2、3-4…が1回戦）。「不戦」を入れると、隣のチームはシード（1回戦なし）になります。チーム数が2・4・8・16でないときは、足りない分を自動で不戦にします。'}</div>
        ${teams.map((id, i) => `<div class="tmrow"><span class="tiny muted">${i + 1}</span><span style="flex:1">${tname(id)}</span><button class="sm ghost" data-act="tmUp" data-i="${i}" aria-label="上へ">↑</button><button class="sm ghost" data-act="tmDn" data-i="${i}" aria-label="下へ">↓</button><button class="sm ghost" data-act="tmDel" data-i="${i}">外す</button></div>`).join('')}</div>`;
      let body = '';
      if (isL) {
        const tb = leagueTable(t);
        const ids = tb.ids;
        body = ids.length < 2 ? '<div class="card muted">参加チームを2チーム以上登録してください</div>' : `
          <h2>順位</h2><div class="card scroll-x"><table class="tbl"><thead><tr><th>順位</th><th class="l">チーム</th><th>試合</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>得点</th><th>失点</th><th>得失点差</th></tr></thead><tbody>
          ${tb.rows.map((x) => `<tr class="${o && x.id === o.id ? 'ownrow' : ''}"><td>${x.rank}</td><td class="l">${esc(tn(x.id))}</td><td>${x.g}</td><td>${x.w}</td><td>${x.l}</td><td>${x.d}</td><td>${x.pct == null ? '-' : x.pct.toFixed(3).replace(/^0/, '')}</td><td>${x.rf}</td><td>${x.ra}</td><td>${x.rf - x.ra > 0 ? '+' : ''}${x.rf - x.ra}</td></tr>`).join('')}</tbody></table></div>
          <h2>対戦表</h2><div class="small muted">マスを押すと結果を入力できます（行のチームから見た得点）。自チームの試合は、試合記録の得点が自動で入ります。</div>
          <div class="card scroll-x"><table class="tbl lgx"><thead><tr><th></th>${ids.map((id) => `<th>${esc(tn(id))}</th>`).join('')}</tr></thead><tbody>
          ${ids.map((x) => `<tr><th class="l">${esc(tn(x))}</th>${ids.map((y) => { if (x === y) return '<td class="lgself"></td>'; const m = lmatch(t, x, y); const w = m ? m.w || (Number(m.as) > Number(m.bs) ? 'a' : Number(m.as) < Number(m.bs) ? 'b' : '') : ''; return `<td class="lgc ${w === 'a' ? 'win' : w === 'b' ? 'lose' : m ? 'draw' : ''}" data-act="lgM" data-a="${esc(x)}" data-b="${esc(y)}">${m ? `<b>${w === 'a' ? '○' : w === 'b' ? '●' : '△'}</b> ${esc(m.as)}-${esc(m.bs)}` : '<span class="muted">-</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
      } else {
        const { rounds, P, parts } = bracket(t);
        const total = rounds.length;
        // 1試合の箱。不戦どうしは空き、片方だけ不戦なら勝ち上がるチーム名だけを薄く出す
        const box = (m, r) => {
          if (m.allBye) return '<div class="brk-cell"></div>';
          if (m.bye) return `<div class="brk-cell"><div class="brk-seed">${tname(m.win)}</div></div>`;
          const rn = roundName(r, total, P);
          return `<div class="brk-cell"><div class="brk-m ${(o && (m.a === o.id || m.b === o.id)) ? 'own' : ''}" ${m.a && m.b ? `data-act="brM" data-k="${esc(m.key)}" data-a="${esc(m.a)}" data-b="${esc(m.b)}" data-r="${esc(rn)}"` : ''}>
            <div class="brk-t ${m.w === 'a' ? 'win' : ''}">${m.a ? tname(m.a) : '<span class="muted">未定</span>'}<b>${esc(m.m.as ?? '')}</b></div>
            <div class="brk-t ${m.w === 'b' ? 'win' : ''}">${m.b ? tname(m.b) : '<span class="muted">未定</span>'}<b>${esc(m.m.bs ?? '')}</b></div>
            ${m.m.date || m.m.note ? `<div class="brk-n">${m.m.date ? esc(A.fmtDate(m.m.date)) : ''}${m.m.note ? ' ' + esc(m.m.note) : ''}</div>` : ''}</div></div>`;
        };
        // パートごとに表を分ける（パートなしは1つ）
        const one = (k) => {
          const cols = rounds.map((ms, r) => { const per = ms.length / P; return `<div class="brk-col"><div class="brk-h">${roundName(r, total, P)}</div><div class="brk-ms">${ms.slice(k * per, (k + 1) * per).map((m) => box(m, r)).join('')}</div></div>`; }).join('');
          const top = rounds[total - 1][k];
          const last = `<div class="brk-col"><div class="brk-h">${P > 1 ? '代表' : '優勝'}</div><div class="brk-ms"><div class="brk-cell"><div class="brk-m champ">${top && top.win ? `${A.icon('trophy')}${tname(top.win)}` : '<span class="muted">未定</span>'}</div></div></div></div>`;
          return `${P > 1 ? `<h3 class="brk-part">${esc(parts[k] || `${k + 1}パート`)}</h3>` : ''}<div class="card scroll-x"><div class="brk" style="--rounds:${total}">${cols}${last}</div></div>`;
        };
        // ---- 日付ごとの試合一覧（案3）----
        const partOf = (m) => { const per = rounds[m.r].length / P; return P > 1 ? (parts[Math.floor(m.i / per)] || `${Math.floor(m.i / per) + 1}パート`) : ''; };
        const tmOf = (m) => { const x = /(\d{1,2}):(\d{2})/.exec(m.m.note || ''); return x ? Number(x[1]) * 60 + Number(x[2]) : 9999; };
        // 試合の行き先（勝者が次に当たる試合）。片方不戦の試合は飛ばす
        const srcLabel = (r, i) => { const s = rounds[r] && rounds[r][i]; if (!s) return ''; if (s.win) return tn(s.win); if (s.bye) return tn(s.a || s.b); return s.a && s.b ? `${tn(s.a)}／${tn(s.b)}の勝者` : '未定'; };
        const nextOf = (m) => {
          let r = m.r, i = m.i;
          while (r + 1 < total) {
            const nx = rounds[r + 1][i >> 1];
            const oppSide = i % 2 === 0 ? 'b' : 'a';
            if (nx[oppSide === 'a' ? 'ya' : 'yb']) { r++; i >>= 1; continue; }
            const opp = nx[oppSide] ? tn(nx[oppSide]) : srcLabel(r, i ^ 1);
            const dt = nx.m.date ? `${A.fmtDate(nx.m.date)} ` : '';
            return `${roundName(r + 1, total, P)}（${dt}vs ${esc(opp)}）`;
          }
          return P > 1 ? `${esc(partOf(m))}代表` : '優勝';
        };
        const card = (m) => {
          const rn = roundName(m.r, total, P);
          const pt = partOf(m);
          const ownM = o && (m.a === o.id || m.b === o.id);
          const done = !!m.win;
          const tr = (id, side, sc) => `<div class="tdm-t ${m.w === side ? 'win' : m.w ? 'lose' : ''}">${id ? tname(id) : `<span class="muted">${esc(srcLabel(m.r - 1, m.i * 2 + (side === 'a' ? 0 : 1)) || '未定')}</span>`}<b>${esc(sc ?? '')}</b></div>`;
          return `<div class="tdm ${ownM ? 'own' : ''} ${done ? '' : 'yet'}" ${m.a && m.b ? `data-act="brM" data-k="${esc(m.key)}" data-a="${esc(m.a)}" data-b="${esc(m.b)}" data-r="${esc(rn)}"` : ''}>
            <div class="tdm-h"><span class="tdm-r">${esc(rn)}</span>${pt ? `<span class="tdm-p">${esc(pt)}</span>` : ''}<span class="tdm-v">${esc(m.m.note || '')}</span></div>
            ${tr(m.a, 'a', m.m.as)}${tr(m.b, 'b', m.m.bs)}
            ${done ? `<div class="tdm-n">${A.icon('arrow')}<span>${esc(tn(m.win))}</span><span class="muted">→ ${nextOf(m)}</span></div>` : ''}</div>`;
        };
        const all = rounds.flat().filter((m) => !m.bye && !m.allBye);
        const byDate = {};
        for (const m of all) (byDate[m.m.date || ''] = byDate[m.m.date || ''] || []).push(m);
        const dates = Object.keys(byDate).filter(Boolean).sort();
        const top = rounds[total - 1];
        const champ = top.filter((m) => m.win).map((m, k) => `<div class="tchamp">${A.icon('trophy')}<span class="tiny muted">${P > 1 ? esc(parts[top.indexOf(m)] || `${k + 1}パート`) + '代表' : '優勝'}</span>${tname(m.win)}</div>`).join('');
        const dayList = dates.map((d) => {
          const ms = byDate[d].sort((x, y) => tmOf(x) - tmOf(y) || x.r - y.r || x.i - y.i);
          return `<div class="tday"><div class="tday-h">${esc(A.fmtDate(d))}<span>${ms.length}試合</span></div><div class="tday-ms">${ms.map(card).join('')}</div></div>`;
        }).join('');
        const und = (byDate[''] || []).sort((x, y) => x.r - y.r || x.i - y.i);
        const undList = und.length ? `<div class="tday"><div class="tday-h">日程未定<span>${und.length}試合</span></div><div class="tday-ms">${und.map(card).join('')}</div></div>` : '';
        body = teams.filter(Boolean).length < 2 ? '<div class="card muted">参加チームを2チーム以上登録してください</div>' : `${champ ? `<div class="tchamps">${champ}</div>` : ''}
          <h2>試合日程と結果</h2><div class="small muted">試合を押すと結果を入力できます。自チームの試合は青で示し、試合記録の得点が自動で入ります。${P > 1 ? 'この大会は全体の決勝を行わず、パートごとに代表を決めます。' : ''}</div>
          ${dayList}${undList}
          <details class="tbrk"><summary>トーナメント表（全体）を見る</summary>${Array.from({ length: P }, (_, k) => one(k)).join('')}</details>`;
      }
      return {
        html: `<div class="row"><h1 style="flex:1">${esc(t.name)}</h1><button class="sm" data-act="tEdit">名前・形式</button></div>
          <div class="small muted">${esc(t.season)}年・${isL ? 'リーグ戦' : 'トーナメント'}${A.tourResult(t) ? `　自チーム：<b>${esc(A.tourResult(t))}</b>` : ''}</div>
          ${t.note ? `<details class="card tnote"><summary>大会の要項・メモ</summary><div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(t.note)}</div></details>` : ''}
          ${body}
          <div class="row" style="margin-top:10px"><span style="flex:1"></span><a class="btn sm" href="#/tournament/${esc(t.id)}${ed ? '' : '?e=1'}">${ed ? '参加チームの編集を閉じる' : '参加チームを編集'}</a></div>
          ${ed ? teamEditor : ''}
          <h2>自チームの試合</h2>
          ${gs.map((g) => { const s = A.gameLine(g); return `<a class="card link row" href="#/game/${esc(g.id)}"><span class="small muted">${esc(A.fmtDate(g.date, true))}</span><span style="flex:1">vs ${esc(A.teamName(g.opp_team_id))}</span><b>${s.our ?? ''} - ${s.opp ?? ''}</b>${s.res ? `<span class="badge ${s.res === '勝' ? 's-confirmed' : s.res === '負' ? 's-cancelled' : ''}">${s.res}</span>` : ''}</a>`; }).join('') || '<div class="card muted">この大会の試合記録はまだありません（試合情報で大会を選ぶとつながります）</div>'}
          <div class="actions"><button class="danger" data-act="tDel">この大会を削除</button></div>`,
        on: {
          tEdit: () => A.tourEditSheet(t),
          brM: (el) => matchSheet(t, el.dataset.k, el.dataset.a, el.dataset.b, el.dataset.r),
          lgM: (el) => { const a = el.dataset.a, b = el.dataset.b; const [x, y] = a < b ? [a, b] : [b, a]; matchSheet(t, lkey(a, b), x, y, `${tn(x)} 対 ${tn(y)}`); },
          tmAdd: () => teamPickSheet(t, (id) => save({ teams: JSON.stringify([...teams, id]) }, 'チームを追加しました'), teams),
          tmBye: () => save({ teams: JSON.stringify([...teams, '']) }, '不戦の枠を追加しました'),
          tmDel: (el) => { const i = Number(el.dataset.i); save({ teams: JSON.stringify(teams.filter((_, k) => k !== i)) }, '外しました'); },
          tmUp: (el) => { const i = Number(el.dataset.i); if (i < 1) return; const L = teams.slice(); [L[i - 1], L[i]] = [L[i], L[i - 1]]; save({ teams: JSON.stringify(L) }); },
          tmDn: (el) => { const i = Number(el.dataset.i); if (i >= teams.length - 1) return; const L = teams.slice(); [L[i + 1], L[i]] = [L[i], L[i + 1]]; save({ teams: JSON.stringify(L) }); },
          tDel: async () => {
            if (!A.confirm('この大会（対戦表と結果）を削除しますか？試合記録は残ります。')) return;
            const ops = [{ op: 'delete', table: 'tournaments', id: t.id }];
            for (const g of A.S.games) if (g.tournament_id === t.id && (g.locked !== '1' || A.isManager())) ops.push({ op: 'update', table: 'games', id: g.id, data: { tournament_id: '' } });
            await A.batch(ops, '削除しました');
            A.go(`#/tournaments?y=${t.season}`);
          },
        },
      };
    },
  };
})();
