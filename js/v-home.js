// ホーム（メンバー向け＋リーダー向け）と「その他」
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;

  function myPending() {
    const me = A.me.player_id;
    if (!me) return [];
    const list = [];
    // 試合は日付・回答期限にかかわらず、これからの試合すべて。そのほかは3週間以内
    for (const e of A.upcoming()) {
      if (e.status === 'cancelled' || A.noRsvp(e)) continue;
      if (!A.isGameType(e.type) && e.date > A.addDays(A.today(), 21)) continue;
      const s = A.attStatus('event', e.id, me);
      if (s === 'unanswered' || s === 'maybe') list.push({ kind: 'event', ev: e, s, deadline: A.rsvpDeadline(e) });
    }
    for (const pl of A.S.polls.filter((p) => p.status === 'open')) {
      const opts = A.S.poll_options.filter((o) => o.poll_id === pl.id);
      const un = opts.filter((o) => A.attStatus('option', o.id, me) === 'unanswered').length;
      if (un) list.push({ kind: 'poll', poll: pl, n: un, deadline: pl.deadline });
    }
    return list;
  }

  function lastGame() {
    return A.S.games.find((g) => g.status === 'final' || g.date < A.today());
  }
  A.gameScore = (g) => {
    const entries = A.S.lineup_entries.filter((e) => e.game_id === g.id);
    const plays = A.S.plays.filter((p) => p.game_id === g.id);
    return Engine.replay(g, entries, plays);
  };
  A.gameLine = (g) => {
    const r = A.gameScore(g);
    const ourTop = g.our_side === 'top';
    const our = ourTop ? r.totals.top.R : r.totals.bottom.R;
    const opp = ourTop ? r.totals.bottom.R : r.totals.top.R;
    // 没収・棄権などで得点と勝敗が合わないときは、試合終了のときに選んだ勝敗（end_result）を使う
    const res = g.status !== 'final' ? '' : g.end_result || (our > opp ? '勝' : our < opp ? '負' : '分');
    return { our, opp, res, r };
  };

  // 記録中の試合：どこまで入力したか（例：7回裏 1アウト　打者：5番 永松 尚久）
  A.progressText = (g, s0) => {
    if (g.status === 'final' || g.status === 'scheduled') return '';
    if (g.score_mode === 'linescore' || g.score_mode === 'total') return '';
    const s = s0 || A.gameLine(g);
    const R = s.r, cur = R.current;
    const n = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).length;
    if (!n) return '入力前（1回表から）';
    if (cur.ended) return `${cur.inning}回${cur.half === 'top' ? '表' : '裏'}まで入力済み・試合終了にしていません`;
    const slot = cur.nextBatterSlot;
    const b = slot && (R.lineups[cur.half] || {})[slot];
    const ourBat = (g.our_side === 'top') === (cur.half === 'top');
    const name = b && b.player_id && A.P[b.player_id] ? A.P[b.player_id].name : '';
    return `${cur.inning}回${cur.half === 'top' ? '表' : '裏'} ${cur.outs}アウト　${ourBat ? '' : '相手の'}打者：${slot ? `${slot}番 ` : ''}${name || '（未登録）'}`;
  };
  const progressHtml = (g, s) => { const t = A.progressText(g, s); return t ? `<div class="gprog"><span class="gprog-k">入力</span>${esc(t)}</div>` : ''; };
  A.progressHtml = progressHtml;

  // 予定の種類 → 回答数の分類（練習・試合・その他）
  const kindOf = (e) => (e.type === 'practice' ? 'practice' : A.isGameType(e.type) ? 'game' : 'other');
  const KIND = { practice: ['練習', 'list'], game: ['試合', 'game'], other: ['その他', 'cal'] };

  A.views.home = {
    render() {
      const me = A.me.player_id;
      const next = A.upcoming().filter((e) => e.status !== 'cancelled').slice(0, 1)[0];
      const pend = myPending();
      const nextPractice = A.upcoming(14).find((e) => A.needsMenu(e));
      let menu = nextPractice && A.menusOf(nextPractice.id).find((m) => m.status === 'shared' || m.status === 'done');
      const lg = lastGame();
      let html = '';

      if (!A.ownTeam()) {
        html += `<div class="card warn"><b>はじめに自チームを登録してください</b><p class="small">「その他 › チーム・選手」でチームを作り「自チーム」に設定すると、出欠や練習メニューが使えます。</p><a class="btn primary" href="#/teams">チームを登録する</a></div>`;
      }

      // ---------- アラート（右上に、回答していない予定の数を種類別に） ----------
      const unans = pend.filter((x) => x.kind === 'event' && x.s === 'unanswered');
      const cnt = { practice: 0, game: 0, other: 0 };
      for (const x of unans) cnt[kindOf(x.ev)]++;
      const rows = [];
      // 練習試合の準備（審判・お礼品）
      const mine = (n) => n && n === A.me.name;
      for (const e of A.upcoming(30).filter((x) => x.type === 'open')) {
        if (A.umpireAlert(e) && (A.me.is_leader || mine(e.owner) || mine(e.umpire_owner))) rows.push(`<a class="arow" href="#/event/${esc(e.id)}">${A.icon('warn', 'r')}<span class="at"><b>${esc(A.fmtDate(e.date))} 審判の準備</b><span class="small muted">${esc(A.UMP[e.umpire_status || 'undecided'])}・${esc(e.umpire_owner || '担当未定')}</span></span><span class="chev">›</span></a>`);
        for (const [k, label] of A.GIFTS) {
          if (A.giftAlert(e, k) && !A.me.read_only) rows.push(`<a class="arow" href="#/event/${esc(e.id)}">${A.icon('warn', 'r')}<span class="at"><b>${esc(A.fmtDate(e.date))} ${esc(label.replace('へのお礼品', 'へのお礼'))}</b><span class="small ${A.giftOverdue(e, k) ? 'st-no' : 'muted'}">期限 ${esc(A.fmtDate(A.giftDeadline(e)))}${A.giftOverdue(e, k) ? '（期限切れ）' : ''}・${esc(e[`gift_${k}_owner`] || '担当未定')}</span></span><span class="chev">›</span></a>`);
        }
      }
      // 出欠：試合は期限にかかわらず、すべて表示
      // 試合は「ほか〇件」に隠れないよう先に表示
      for (const x of pend.filter((y) => y.kind === 'event').sort((a, b) => (kindOf(b.ev) === 'game') - (kindOf(a.ev) === 'game'))) {
        const over = A.isPast(x.deadline);
        const k = kindOf(x.ev);
        rows.push(`<div class="arow att">${A.icon(KIND[k][1], k)}<a class="at" href="#/event/${esc(x.ev.id)}"><b>${esc(A.fmtDate(x.ev.date))} ${esc(A.eventTitle(x.ev))}</b><span class="small ${over ? 'st-no' : 'muted'}">${x.s === 'maybe' ? '「未定」のまま・' : '未回答・'}期限 ${esc(A.fmtDT(x.deadline))}${over ? '（過ぎています）' : ''}</span></a><div class="aatt">${A.attButtons('event', x.ev.id, me, true)}</div></div>`);
      }
      for (const x of pend.filter((y) => y.kind === 'poll')) rows.push(`<a class="arow" href="#/poll/${esc(x.poll.id)}">${A.icon('poll')}<span class="at"><b>日程調整：${esc(x.poll.title)}</b><span class="small muted">未回答の候補日 ${x.n}件</span></span><span class="chev">›</span></a>`);
      if (A.canOpenFeat && A.canOpenFeat('purchase')) {
        const todo = (A.S.purchases || []).filter((x) => A.purchaseTodo(x) && x.is_sample !== '1');
        if (todo.length) rows.push(`<a class="arow" href="#/purchases?f=todo">${A.icon('cart')}<span class="at"><b>物品購入：あなたの対応 ${todo.length}件</b><span class="small muted">${todo.slice(0, 3).map((x) => esc(x.item)).join('・')}</span></span><span class="chev">›</span></a>`);
      }
      if (A.myTasksDue) for (const t of A.myTasksDue()) { const over = A.isPast(`${t.deadline_date}T${t.deadline_time || '23:59'}`); rows.push(`<div class="arow att">${A.icon('check')}<a class="at" href="#/task/${esc(t.id)}"><b>タスク：${esc(t.title)}</b><span class="small ${over ? 'st-no' : 'muted'}">締め切り ${esc(A.fmtDate(t.deadline_date))}${t.deadline_time ? ' ' + esc(t.deadline_time) : ''}${over ? '（過ぎています）' : ''}</span></a><div class="aatt">${A.taskDoneBtn(t)}</div></div>`); }
      if (A.myCollectionsDue) for (const c of A.myCollectionsDue()) rows.push(`<a class="arow" href="#/collection/${esc(c.id)}">${A.icon('yen')}<span class="at"><b>部費の集金 ${A.yen(c.amount)}（未納）</b><span class="small muted">期限 ${esc(A.fmtDate(c.deadline_date))} ${esc(c.deadline_time || '')}</span></span><span class="chev">›</span></a>`);
      const SHOW = 6;
      html += `<div class="card alerts ${rows.length ? '' : 'clear'}"><div class="row"><b class="ah">${A.icon('bell')}アラート</b><span class="sp"></span>
          ${['practice', 'game', 'other'].filter((k) => k !== 'other' || cnt.other).map((k) => `<span class="acnt ${cnt[k] ? 'on' : ''}" title="未回答の${KIND[k][0]}">${KIND[k][0]}<b>${cnt[k]}</b></span>`).join('')}</div>
        ${rows.length ? rows.slice(0, SHOW).join('') + (rows.length > SHOW ? `<details class="amore"><summary class="small">ほか${rows.length - SHOW}件を表示</summary>${rows.slice(SHOW).join('')}</details>` : '') : '<div class="small muted" style="margin-top:6px">対応が必要なことはありません</div>'}
        ${unans.length ? `<a class="small" href="#/attmonth" style="display:block;margin-top:8px">月の出欠表でまとめて回答 ›</a>` : ''}</div>`;

      // ---------- メニュー（アイコンのボタン） ----------
      const tile = (h, ic, t, badge) => `<a class="tile" href="${h}">${A.icon(ic)}<span>${t}</span>${badge ? `<i class="tbadge">${badge}</i>` : ''}</a>`;
      const tiles = [tile('#/schedule', 'cal', '予定'), tile('#/attmonth', 'grid', '出欠表', unans.length), tile('#/practice', 'list', '練習'), tile('#/games', 'game', '試合'),
        tile('#/goals', 'goal', '目標'), tile('#/polls', 'poll', '日程調整'), tile('#/stats', 'stats', '集計'), tile('#/teams', 'team', 'チーム')];
      if (A.canOpenFeat && A.canOpenFeat('purchase')) tiles.push(tile('#/purchases', 'cart', '物品購入'));
      if (A.canOpenFeat && A.canOpenFeat('budget')) tiles.push(tile('#/budget', 'yen', '部費'));
      if (A.canOpenFeat && A.canOpenFeat('carpool')) tiles.push(tile('#/carpool', 'car', '配車'));
      tiles.push(tile('#/more', 'more', 'その他'));
      html += `<div class="tiles">${tiles.join('')}</div>`;

      // 次の予定
      html += `<h2>次の予定<span class="sp"></span><a class="small" href="#/schedule">予定一覧 ›</a></h2>`;
      if (next) {
        html += A.eventCard(next);
        if (me) html += `<div style="margin-top:-4px">${A.attButtons('event', next.id, me)}</div>`;
      } else html += '<div class="card muted">予定はまだありません</div>';

      // ここから下（練習メニュー・試合結果・目標・リーダー用）は折りたためる
      const head = html;
      html = '';
      // 練習メニュー
      html += '<h2>直近の練習メニュー</h2>';
      if (nextPractice) {
        const ms = A.menusOf(nextPractice.id);
        menu = menu || null;
        html += `<a class="card link" href="${menu ? '#/menu/' + esc(menu.id) : '#/event/' + esc(nextPractice.id)}">
          <div class="row"><span class="small muted">${esc(A.fmtDate(nextPractice.date))} ${esc(A.eventTime(nextPractice))}</span>${menu ? A.menuBadge(menu.status) : '<span class="badge">未共有</span>'}</div>
          ${menu ? `<div class="title">${esc(menu.label || '練習メニュー')}${ms.length > 1 ? ` ほか${ms.length - 1}案` : ''}</div><div class="small">${A.menuItems(menu.id).slice(0, 5).map((i) => `${esc(i.title)} ${esc(i.minutes || '')}分`).join('・')}${A.menuItems(menu.id).length > 5 ? '…' : ''}</div>` : `<div class="small muted">メニューは共有期限 ${esc(A.fmtDT(A.menuDeadline(nextPractice)))} までに共有されます</div>`}
        </a>`;
      } else html += '<div class="card muted">2週間以内の練習予定はありません</div>';

      // 直近の試合結果
      html += `<h2>直近の試合結果<span class="sp"></span><a class="small" href="#/games">試合一覧 ›</a></h2>`;
      if (lg) {
        const s = A.gameLine(lg);
        html += `<a class="card link" href="#/game/${esc(lg.id)}"><div class="row"><span class="small muted">${esc(A.fmtDate(lg.date))} ${esc(lg.category || '')}</span>${s.res ? `<span class="badge ${s.res === '勝' ? 's-confirmed' : s.res === '負' ? 's-cancelled' : ''}">${s.res}</span>` : '<span class="badge">記録中</span>'}</div>
          <div class="title">${esc(A.teamName(lg.our_team_id))} <span class="score">${s.our} - ${s.opp}</span> ${esc(A.teamName(lg.opp_team_id))}</div>${progressHtml(lg, s)}</a>`;
      } else html += '<div class="card muted">試合記録はまだありません</div>';

      // シーズンの目標
      html += A.goalsHomeHtml();

      // リーダー向け
      if (A.me.is_leader) html += leaderPanel();
      const guideBtn = `<div class="center" style="margin:18px 0 6px"><button class="ghost sm iline" data-act="guide">${A.icon('clip')}使い方を見る</button></div>`;
      return { html: head + foldSections(html) + guideBtn, on: { guide: () => A.showGuide() }, after(root) {
        root.querySelectorAll('details.hfold').forEach((d) => d.addEventListener('toggle', () => A.setPref('hfold:' + d.dataset.k, d.open ? '1' : '0')));
      } };
    },
  };

  // <h2>見出しごとに区切って、折りたためる箱にする（開閉は端末ごとに覚える。最初は開いた状態）
  function foldSections(html) {
    return html.split(/(?=<h2>)/).map((chunk) => {
      const m = /^<h2>([\s\S]*?)<\/h2>([\s\S]*)$/.exec(chunk);
      if (!m) return chunk;
      const title = m[1].replace(/<span class="sp"><\/span>[\s\S]*$/, '').replace(/<[^>]+>/g, '').trim();
      const link = (/<a [^>]*>[\s\S]*?<\/a>/.exec(m[1].split('<span class="sp"></span>')[1] || '') || [''])[0];
      const open = A.pref('hfold:' + title, '1') === '1';
      return `<details class="hfold" data-k="${esc(title)}" ${open ? 'open' : ''}><summary><span class="ht">${esc(title)}</span>${link ? `<span class="hl">${link}</span>` : ''}</summary>${m[2]}</details>`;
    }).join('');
  }

  function leaderPanel() {
    let html = '<h2>リーダー用</h2>' + A.goalsLeaderHtml();
    const days = Number(A.pref('attRange', 14));
    const evs = A.upcoming(days).filter((e) => e.status !== 'cancelled');
    const rows = evs.map((e) => {
      const s = A.attSummary('event', e.id);
      return { e, s, wait: s.unanswered.length + s.maybe.length };
    });
    html += `<div class="card"><div class="title">出欠の回答状況</div>${A.rangeChips('attRange', days, [[7, '1週間'], [14, '2週間'], [21, '3週間'], [31, '1か月'], [62, '2か月']])}`;
    if (!rows.length) html += '<div class="small muted">対象の予定はありません</div>';
    html += '<ul class="list">' + rows.map(({ e, s, wait }) => `<li><a class="row" href="#/event/${esc(e.id)}"><span class="small" style="min-width:76px">${esc(A.fmtDate(e.date))}</span><span style="flex:1">${esc(A.eventTitle(e))}</span>
      <span class="small st-yes">参加${A.pmHtml(s.yes)}</span><span class="small ${wait ? 'st-no' : 'muted'}">回答待ち${wait}</span></a>
      ${wait && A.isPast(A.rsvpDeadline(e)) ? '<div class="small st-no">回答期限を過ぎています</div>' : ''}</li>`).join('') + '</ul></div>';

    const polls = A.S.polls.filter((p) => p.status === 'open');
    html += `<div class="card"><div class="row"><div class="title">未確定の候補日</div><span class="sp"></span><a class="small" href="#/polls">日程調整 ›</a></div>`;
    html += polls.length ? '<ul class="list">' + polls.map((p) => {
      const n = A.S.poll_options.filter((o) => o.poll_id === p.id).length;
      return `<li><a href="#/poll/${esc(p.id)}">${esc(p.title)}</a> <span class="small muted">候補${n}日${p.deadline ? '・期限 ' + esc(A.fmtDT(p.deadline)) : ''}</span></li>`;
    }).join('') + '</ul>' : '<div class="small muted">ありません</div>';
    html += '</div>';

    const practices = A.upcoming(10).filter((e) => A.needsMenu(e));
    html += '<div class="card"><div class="title">練習メニューの共有期限</div><ul class="list">';
    html += practices.map((e) => {
      const ms = A.menusOf(e.id);
      const shared = ms.some((m) => m.status !== 'planning');
      const dl = (ms[0] && ms[0].share_deadline) || A.menuDeadline(e);
      const late = !shared && A.isPast(dl);
      return `<li><a class="row" href="#/event/${esc(e.id)}"><span class="small" style="min-width:76px">${esc(A.fmtDate(e.date))}</span><span style="flex:1">${ms.length ? A.menuBadge(shared ? 'shared' : 'planning') : '<span class="badge">未作成</span>'}</span>
        <span class="small ${late ? 'st-no' : 'muted'}">期限 ${esc(A.fmtDT(dl))}${shared ? '' : '・' + esc(A.until(dl))}</span></a></li>`;
    }).join('') || '<li class="small muted">10日以内の練習予定はありません</li>';
    html += '</ul></div>';
    return html;
  }

  A.views.more = {
    render() {
      const link = (h, t, d) => `<a class="card link" href="${h}"><div class="title">${t}</div><div class="small muted">${d}</div></a>`;
      // 開発中の機能：開発者だけが開ける。ほかの人には「開発中」と表示するだけ
      const devLink = (k, h, t, d) => A.canOpenFeat(k) && A.feat(k) ? link(h, t, d) : A.feat(k)
        ? `<div class="card devoff"><div class="title">${t}</div><div class="small muted">現役選手のみ確認できます。</div></div>`
        : A.me.is_developer
        ? `<a class="card link" href="${h}"><div class="row"><div class="title" style="flex:1">${t}</div><span class="badge dev">開発中</span></div><div class="small muted">${d}</div></a>`
        : `<div class="card devoff"><div class="row"><div class="title" style="flex:1">${t}</div><span class="badge dev">開発中</span></div><div class="small muted">準備中です。公開までお待ちください。</div></div>`;
      return `<h1>その他</h1>
        ${link('#/goals', '目標・振り返り', 'シーズンのチーム・部門・選手の目標、月の練習目標と振り返り')}
        ${link('#/polls', '日程調整', '候補日を出して参加可否を集め、予定を確定')}
        ${link('#/teams', 'チーム・選手', 'チーム、選手、背番号の履歴')}
        ${link('#/venues', '球場', '練習・試合の場所の一覧（選択肢の登録・並び順）')}
        ${link('#/stats', '集計', 'チーム成績・個人打撃成績・投手成績')}
        ${devLink('purchase', '#/purchases', '物品購入', '起票 → 予算担当・キャプテン・監督の承認 → 購入 → 立替の返済')}
        ${devLink('carpool', '#/carpool', '配車', '車の台数・乗れる人数と出欠から、誰がどの車に乗るか・荷物の積み分け')}
        ${devLink('budget', '#/budget', '部費の管理', '選手部費（集金・出入り・残高）と会社部費（年度予算）')}
        ${link('#/templates', '練習種目テンプレート', 'よく使う種目の登録・編集')}
        ${link('#/settings', '設定', '自分の名前、期限・練習時間、パスワード、データの書き出し・取り込み')}`;
    },
  };
})();
