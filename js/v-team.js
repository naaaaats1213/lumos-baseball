// チーム・選手・背番号履歴、集計、月の出欠表、設定
(function () {
  'use strict';
  const A = window.App;
  const E = window.Engine;
  const esc = A.esc;
  const opt = A.opt;

  // ---------- チーム ----------

  // ---------- オーダー用紙（写真）の読み取り結果の取り込み ----------
  // public/sheets/order-sheets.json：写真から読み取ったチーム・選手・背番号（いつの用紙で確認したか）
  let orderData = null, orderLoading = false;
  const getOrderData = () => {
    if (!orderData && !orderLoading) {
      orderLoading = true;
      fetch('/sheets/order-sheets.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { teams: [] })).catch(() => ({ teams: [] })).then((d) => { orderData = d; A.render(); });
    }
    return orderData;
  };
  const normName = (n) => String(n || '').replace(/[\s　]+/g, '').replace(/株式会社|\(株\)|（株）/g, '');
  const sheetTeamFor = (t) => (getOrderData() || { teams: [] }).teams.find((d) => d.match.some((m) => normName(t.name).includes(normName(m))));
  const teamForSheet = (d) => A.S.teams.find((t) => d.match.some((m) => normName(t.name).includes(normName(m))));
  const fmtD = (d) => (d ? A.fmtDate(d) : '日付の記入なし');
  const sheetLabel = (d, s) => `${fmtD(s.date)}　${s.tournament}`;
  const POS_SHORT = { P: '投', C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右', DH: '指' };
  // 選手ごとの、写真で確認できた内容（どの用紙に何番・どこで載っていたか）
  const sheetInfo = (p) => {
    const d = (getOrderData() || { teams: [] }).teams.find((x) => x.players.some((y) => normName(y.name) === normName(p.name)) && (A.T[p.team_id] && x.match.some((m) => normName(A.T[p.team_id].name).includes(normName(m)))));
    if (!d) return null;
    return { d, sp: d.players.find((y) => normName(y.name) === normName(p.name)) };
  };
  // すでに登録されている選手との照合（名前の重複を作らない）
  //  1) 氏名が同じ（空白の違いは無視） 2) フリガナが同じ 3) 苗字だけの登録で、苗字が同じ（同じ苗字が複数なら背番号も一致）
  const kanaNorm = (k) => String(k || '').replace(/[\s　]+/g, '').replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const surOf = (n) => String(n || '').trim().split(/[\s　]+/)[0];
  const matchPlayers = (d, teamId) => {
    const ex = A.teamPlayers(teamId, true);
    const used = new Set();
    const res = new Map();
    const take = (sp, p) => { if (p && !used.has(p.id)) { used.add(p.id); res.set(sp.name, p); return true; } return false; };
    for (const sp of d.players) take(sp, ex.find((x) => canon(x.name) === canon(sp.name)));
    for (const sp of d.players) if (!res.has(sp.name) && sp.kana) take(sp, ex.find((x) => !used.has(x.id) && x.kana && kanaNorm(x.kana) === kanaNorm(sp.kana)));
    for (const sp of d.players) {
      if (res.has(sp.name)) continue;
      const sur = surOf(sp.name);
      const surOnly = !/[\s　]/.test(sp.name.trim());
      // 読み取りが苗字だけ → 同じ苗字の登録済み選手、読み取りが氏名 → 苗字だけの登録済み選手
      const cands = ex.filter((x) => !used.has(x.id) && (surOnly ? surOf(x.name) === sur : normName(x.name) === normName(sur)));
      const sameSur = d.players.filter((y) => surOf(y.name) === sur);
      if (cands.length === 1 && sameSur.length === 1) take(sp, cands[0]);
      else {
        const nos = sp.numbers.map((n) => String(n.number));
        const byNo = cands.filter((x) => nos.includes(String(A.numberOf(x.id) || '')));
        if (byNo.length === 1) take(sp, byNo[0]);
      }
    }
    return res;
  };
  A.importOrderSheets = async (d, teamId) => {
    const matched = matchPlayers(d, teamId);
    const ex = A.teamPlayers(teamId, true);
    const takenIds = new Set([...matched.values()].map((x) => x.id));
    const allDates = d.sheets.map((x) => x.date).sort();
    const ops = [];
    let add = 0, upd = 0;
    for (const sp of d.players) {
      const p = matched.get(sp.name);
      let pid;
      if (!p) {
        pid = A.uid(); add++;
        ops.push({ op: 'create', table: 'players', id: pid, data: { team_id: teamId, name: sp.name, kana: sp.kana || '', positions: sp.positions.join(','), active: '1', photo_check: '1', note: sp.check ? `［要確認］${sp.check}` : '' } });
      } else {
        pid = p.id; upd++;
        const data = { photo_check: '1' };
        // 苗字だけ・空白違いの登録は、読み取った氏名にそろえる
        const spFull = /[\s　]/.test(sp.name.trim());
        if (spFull && normName(p.name) !== normName(sp.name)) data.name = sp.name;
        else if (spFull && p.name !== sp.name && !/[\s　]/.test(p.name)) data.name = sp.name;
        if (!p.kana && sp.kana) data.kana = sp.kana;
        if (!p.positions && sp.positions.length) data.positions = sp.positions.join(',');
        if (sp.check && !p.note) data.note = `［要確認］${sp.check}`;
        ops.push({ op: 'update', table: 'players', id: pid, data });
      }
      // 背番号：最初に確認できた用紙の日付から、次の番号の前日まで
      const hist = p ? A.S.player_numbers.filter((n) => n.player_id === pid) : [];
      const usedH = new Set();
      sp.numbers.filter((n) => n.number !== '').forEach((n, i, nums) => {
        const start = n.dates[0];
        const next = nums[i + 1];
        let end = next ? A.addDays(next.dates[0], -1) : '';
        let note = `オーダー用紙で確認：${n.dates.map(fmtD).join('・')}`;
        if (!next) {
          // いちばん新しい用紙に載っていない選手は「最後に載っていた用紙の次の用紙の前日」まで
          const last = n.dates[n.dates.length - 1];
          const after = allDates.find((x) => x > last);
          if (after) end = A.addDays(after, -1);
          // 同じチームのほかの選手が今その番号を使っているときは、重ならないよう最後に確認した日までにする
          if (!end && A.S.player_numbers.some((x) => String(x.number) === String(n.number) && !x.end_date && x.player_id !== pid && ex.some((q) => q.id === x.player_id && q.active !== '0' && !takenIds.has(q.id)))) { end = last; note += '（同じ番号の選手が登録済み）'; }
        }
        // 同じ番号を時期を空けて使い直すこともあるので、開始日で照合（開始日なしの登録は最初の1回だけ）
        const h = hist.find((x) => !usedH.has(x.id) && String(x.number) === String(n.number) && (x.start_date === start || (!x.start_date && !nums.slice(0, i).some((y) => String(y.number) === String(n.number)))));
        if (h) usedH.add(h.id);
        if (h) ops.push({ op: 'update', table: 'player_numbers', id: h.id, data: { start_date: h.start_date && h.start_date < start ? h.start_date : start, end_date: h.end_date || end, note } });
        else ops.push({ op: 'create', table: 'player_numbers', data: { player_id: pid, number: n.number, start_date: start, end_date: end, note } });
      });
    }
    await A.batch(ops, `オーダー用紙から取り込みました（新しく${add}人・更新${upd}人）`);
  };
  const orderCardHtml = (d, t) => `<div class="card ocard"><div class="row" style="gap:8px">${A.icon('camera', 'oc-ic')}<b style="flex:1">オーダー用紙の読み取り結果</b><span class="small muted">${d.sheets.length}枚・${d.players.length}人</span></div>
    <ul class="small" style="margin:6px 0 6px 18px;padding:0">${d.sheets.map((s) => `<li>${esc(sheetLabel(d, s))}${s.side ? `（${esc(s.side)}）` : ''}</li>`).join('')}</ul>
    <div class="small muted">写真から読み取った選手名・フリガナ・背番号（どの用紙で確認できたか）を${t ? 'このチームに' : `「${esc(d.name)}」として`}取り込みます。取り込んだ選手にはカメラのマークが付き、選手を開いて確認するとマークが消えます。同じ名前の選手がいれば、その選手に背番号の履歴を足します。</div>
    <button class="primary block" style="margin-top:8px" data-act="ocImport" data-k="${esc(d.key)}">${t ? '読み取り結果を取り込む' : 'チームを作成して取り込む'}</button></div>`;
  const ocImport = async (el, t) => {
    const d = (getOrderData() || { teams: [] }).teams.find((x) => x.key === el.dataset.k);
    if (!d) return;
    let tid = t && t.id;
    const m = tid ? matchPlayers(d, tid) : new Map();
    const rows = d.players.map((sp) => { const p = m.get(sp.name); return `<tr><td class="l">${esc(sp.name)}<div class="tiny muted">${esc(sp.kana || '')}　背番号 ${sp.numbers.map((n) => esc(n.number)).join('→')}</div></td><td class="l small">${p ? `<span class="st-yes">更新</span>：${esc(p.name)}${p.name !== sp.name ? ` → ${esc(sp.name)}` : ''}` : '<span class="muted">新しく追加</span>'}</td></tr>`; }).join('');
    A.sheet(`<h2>取り込む内容の確認</h2>
      <div class="small muted">すでに登録されている選手は、その選手を更新します（同じ人を2人登録しません）。名前・フリガナ・背番号の履歴を読み取り結果にそろえ、確認用にカメラのマークを付けます。</div>
      <div class="ls" style="max-height:50vh;overflow:auto;margin-top:8px"><table class="sttb"><thead><tr><th class="l">読み取った選手</th><th class="l">登録</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="small" style="margin-top:6px">更新 ${m.size}人・新しく追加 ${d.players.length - m.size}人</div>
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="go">取り込む</button></div>`, {
      close: A.closeSheet,
      go: async () => {
        A.closeSheet();
        if (!tid) { tid = A.uid(); await A.batch([{ op: 'create', table: 'teams', id: tid, data: { name: d.name, is_own: '0', prefecture: (A.ownTeam() && A.ownTeam().prefecture) || '' } }], `${d.name}を登録しました`); }
        await A.importOrderSheets(d, tid); A.go(`#/team/${tid}?s=check`); A.render();
      },
    });
  };
  A.photoMark = (p) => (p && p.photo_check === '1' ? `<span class="pmark" title="写真から読み取り（未確認）">${A.icon('camera')}</span>` : '');

  A.views.teams = {
    tab: 'more',
    render() {
      const own = A.ownTeam();
      const groups = A.teamGroups(A.S.teams);
      let openSet = [];
      try { openSet = JSON.parse(localStorage.getItem('teamOpen') || 'null') || []; } catch (e) { /* noop */ }
      const ownKey = own ? [`p:${own.prefecture || '都道府県未設定'}`, `c:${own.prefecture || '都道府県未設定'}/${own.league_class || ''}`] : [];
      const isOpen = (k) => openSet.includes(k) || (!localStorage.getItem('teamOpen') && ownKey.includes(k));
      const row = (t) => `<a class="trow" href="#/team/${esc(t.id)}"><span style="flex:1">${esc(t.name)}</span>${own && own.id === t.id ? '<span class="badge s-confirmed">自チーム</span>' : ''}${t.branch ? `<span class="small muted">${esc(t.branch)}</span>` : ''}${A.teamPlayers(t.id).length ? `<span class="small muted">${A.teamPlayers(t.id).length}人</span>` : ''}${A.dupPairs(t.id).length ? `<span class="badge dupb">重複？${A.dupPairs(t.id).length}</span>` : ''}<span class="muted">›</span></a>`;
      return {
        html: `<div class="row"><h1 style="flex:1">チーム</h1><button class="primary sm" data-act="new">＋チーム</button></div>
          ${own ? `<a class="card link" href="#/team/${esc(own.id)}"><div class="row"><b style="flex:1;min-width:0">${esc(own.name)}</b><span class="badge s-confirmed">自チーム</span></div><div class="small muted">${esc([own.prefecture, own.league_class ? A.classLabel(own.league_class) : '', own.branch, A.teamPlayers(own.id).length + '人'].filter(Boolean).join('・'))}</div></a>` : ''}
          ${((getOrderData() || { teams: [] }).teams.filter((d) => !teamForSheet(d))).map((d) => orderCardHtml(d, null)).join('')}
          <p class="small muted">都道府県 › クラスをタップすると開閉します（全${A.S.teams.length}チーム）。</p>
          ${groups.map((g) => `<details class="tg" data-k="p:${esc(g.pref)}" ${isOpen('p:' + g.pref) ? 'open' : ''}><summary><b>${esc(g.pref)}</b><span class="small muted">${g.classes.reduce((n, c) => n + c.teams.length, 0)}チーム</span></summary>
            ${g.classes.map((c) => `<details class="tc" data-k="c:${esc(g.pref)}/${esc(c.cls)}" ${isOpen(`c:${g.pref}/${c.cls}`) ? 'open' : ''}><summary><span class="cls ${c.cls ? 'cls-' + esc(c.cls) : ''}">${esc(A.classLabel(c.cls))}</span><span class="small muted">${c.teams.length}チーム</span></summary>${c.teams.map(row).join('')}</details>`).join('')}
          </details>`).join('') || '<div class="card muted">チームを登録してください</div>'}`,
        after(root) {
          root.querySelectorAll('details.tg, details.tc').forEach((d) => d.addEventListener('toggle', () => {
            const open = [...root.querySelectorAll('details.tg[open], details.tc[open]')].map((x) => x.dataset.k);
            try { localStorage.setItem('teamOpen', JSON.stringify(open)); } catch (e) { /* noop */ }
          }));
        },
        on: {
          ocImport: (el) => ocImport(el, null),
          new: async () => {
            const name = prompt('チーム名');
            if (!name) return;
            const ops = [];
            const id = A.uid();
            ops.push({ op: 'create', table: 'teams', id, data: { name, is_own: A.ownTeam() ? '0' : '1', prefecture: (A.ownTeam() && A.ownTeam().prefecture) || '' } });
            await A.batch(ops, '登録しました');
            if (!A.ownTeam() || A.ownTeam().id === id) await A.api('/api/settings', { body: { own_team_id: id } }).then(A.load);
            A.go(`#/team/${id}`);
          },
        },
      };
    },
  };


  // ---------- 選手の重複の可能性（似た名前・読み取りの誤り） ----------
  const lev = (a, b) => {
    if (Math.abs(a.length - b.length) > 1) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const VARIANT = { '髙': '高', '﨑': '崎', '嵜': '崎', '邊': '辺', '邉': '辺', '澤': '沢', '齋': '斎', '齊': '斉', '濱': '浜', '國': '国', '廣': '広', '冨': '富', '櫻': '桜', '眞': '真', '德': '徳', '惠': '恵', '龍': '竜' };
  const canon = (n) => normName(n).replace(/./g, (c) => VARIANT[c] || c);
  const dupKey = (a, b) => [a, b].sort().join('|');
  const dupOk = (t) => { try { return JSON.parse(t.dup_ok || '[]'); } catch (e) { return []; } };
  A.dupPairs = (teamId) => {
    const t = A.T[teamId];
    if (!t) return [];
    const ok = new Set(dupOk(t));
    const ps = A.teamPlayers(teamId, true);
    const out = [];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], b = ps[j];
      if (ok.has(dupKey(a.id, b.id))) continue;
      const na = canon(a.name), nb = canon(b.name);
      const ka = kanaNorm(a.kana), kb = kanaNorm(b.kana);
      const sa = !/[\s　]/.test(a.name.trim()), sb = !/[\s　]/.test(b.name.trim());
      let why = '';
      if (na === nb) why = normName(a.name) === normName(b.name) ? '同じ名前' : '字体だけ違う同じ名前（髙／高 など）';
      else if (ka && kb && ka === kb) why = '同じフリガナ';
      else if ((sa || sb) && surOf(a.name) === surOf(b.name)) why = '苗字だけの登録と同じ苗字';
      else if (na.length >= 3 && nb.length >= 3 && lev(na, nb) === 1 && surOf(a.name) === surOf(b.name)) why = '名前が1文字だけ違う（読み取りの誤りの可能性）';
      else if (na.length >= 3 && nb.length >= 3 && lev(na, nb) === 1 && ka && ka === kb) why = '1文字違いでフリガナが同じ';
      if (why) out.push({ a, b, why });
    }
    return out;
  };
  const gamesOf = (pid) => A.S.games.filter((g) => A.S.lineup_entries.some((e) => e.game_id === g.id && e.player_id === pid) || A.S.plays.some((x) => x.game_id === g.id && x.sub_player_id === pid)).length;
  const dupCard = (x, t, own) => {
    const side = (p) => `<div class="dpp"><a href="#/player/${esc(p.id)}"><b>${esc(p.name)}</b></a>${A.photoMark(p)}<div class="tiny muted">${esc(p.kana || 'フリガナなし')}</div>
      <div class="tiny">背番号 ${esc(A.S.player_numbers.filter((n) => n.player_id === p.id).map((n) => n.number).join('・') || '-')}　試合 ${gamesOf(p.id)}件${p.active === '0' ? '　退団' : ''}</div></div>`;
    return `<div class="card dupc"><div class="small st-maybe" style="font-weight:700">${esc(x.why)}</div>
      <div class="dprow">${side(x.a)}<span class="muted">／</span>${side(x.b)}</div>
      <div class="actions">${own || !A.me.is_leader ? '' : `<button class="sm" data-act="dupMerge" data-a="${esc(x.a.id)}" data-b="${esc(x.b.id)}">同じ人なので1人にまとめる</button>`}<button class="sm primary" data-act="dupOk" data-a="${esc(x.a.id)}" data-b="${esc(x.b.id)}">別の人（確認）</button></div></div>`;
  };
  // b を a にまとめる（相手チームのみ）：試合の記録・背番号を a に移して b を削除
  const mergePlayers = async (aId, bId) => {
    const a = A.P[aId], b = A.P[bId];
    // 先に b を削除（背番号の「使用中」チェックに引っかからないように）
    const ops = [{ op: 'delete', table: 'players', id: bId }];
    for (const e of A.S.lineup_entries.filter((x) => x.player_id === bId)) ops.push({ op: 'update', table: 'lineup_entries', id: e.id, data: { player_id: aId } });
    for (const x of A.S.plays.filter((y) => y.sub_player_id === bId)) ops.push({ op: 'update', table: 'plays', id: x.id, data: { sub_player_id: aId } });
    const aNums = A.S.player_numbers.filter((n) => n.player_id === aId);
    for (const n of A.S.player_numbers.filter((x) => x.player_id === bId)) {
      if (aNums.some((m) => String(m.number) === String(n.number) && (m.start_date || '') === (n.start_date || ''))) ops.push({ op: 'delete', table: 'player_numbers', id: n.id });
      else ops.push({ op: 'update', table: 'player_numbers', id: n.id, data: { player_id: aId } });
    }
    const data = {};
    const full = (p) => /[\s　]/.test(p.name.trim());
    if (!full(a) && full(b)) data.name = b.name;
    for (const f of ['kana', 'positions', 'throws_bats', 'note']) if (!a[f] && b[f]) data[f] = b[f];
    if (a.photo_check === '1' || b.photo_check === '1') data.photo_check = '1';
    if (Object.keys(data).length) ops.push({ op: 'update', table: 'players', id: aId, data });
    await A.batch(ops, `${b.name} を ${data.name || a.name} にまとめました`);
  };

  let teamSec = 'players';
  A.views.team = {
    tab: 'more',
    render(r) {
      const t = A.T[r.args[0]];
      if (!t) return '<div class="card">チームが見つかりません</div>';
      const showAll = r.q.get('all') === '1';
      const ps = A.teamPlayers(t.id, showAll);
      const own = A.ownTeam();
      const unchecked = A.teamPlayers(t.id, true).filter((p) => p.photo_check === '1');
      const hasSheet = !(own && own.id === t.id) && !!sheetTeamFor(t);
      const dups = A.dupPairs(t.id);
      const isOwn = !!(own && own.id === t.id);
      const secs = [['players', 'team', '選手一覧'], ...(dups.length ? [['dup', 'warn', '重複の確認', dups.length]] : []), ...(unchecked.length ? [['check', 'check', '写真の確認', unchecked.length]] : []), ...(hasSheet ? [['sheet', 'camera', '読み取り結果']] : []), ['add', 'useradd', '選手を追加'], ['info', 'info', 'チーム情報']];
      if (r.q.get('s') && secs.some((x) => x[0] === r.q.get('s'))) teamSec = r.q.get('s');
      const sec = secs.some((x) => x[0] === teamSec) ? teamSec : 'players';
      return {
        html: `<div class="row"><a class="small" href="#/teams">‹ チーム</a></div>
          <h1 style="margin:4px 0 2px">${esc(t.name)}</h1>
          <div class="small muted">${esc([t.prefecture, t.league_class ? A.classLabel(t.league_class) : '', t.branch, ps.length + '人'].filter(Boolean).join('・'))}${own && own.id === t.id ? '・自チーム' : ''}</div>
          <div class="tiles">${secs.map(([k, ic, l, badge]) => `<button type="button" class="tile ${sec === k ? 'on' : ''}" data-act="tsec" data-v="${k}">${A.icon(ic)}<span>${l}</span>${badge ? `<i class="tbadge">${badge}</i>` : ''}</button>`).join('')}</div>
          ${sec === 'info' ? `<h2>チーム情報</h2>
          <div class="card"><div class="row"><input id="tn" value="${esc(t.name)}" style="flex:1;font-weight:700"><button class="sm" data-act="rename">名前を保存</button></div>
          <div class="grid3" style="margin-top:6px"><div><label class="f">都道府県</label><input id="tpref" value="${esc(t.prefecture || '')}" list="prefs" placeholder="大分県"></div>
          <div><label class="f">クラス</label><select id="tcls">${opt('', '未設定', t.league_class || '')}${A.CLASSES.map((c) => opt(c, A.classLabel(c), t.league_class || '')).join('')}</select></div>
          <div><label class="f">支部</label><input id="tbr" value="${esc(t.branch || '')}" list="branches"></div></div>
          <datalist id="prefs">${[...new Set(A.S.teams.map((x) => x.prefecture).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
          <datalist id="branches">${[...new Set(A.S.teams.map((x) => x.branch).filter(Boolean))].map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
          <button class="sm" style="margin-top:6px" data-act="saveCls">都道府県・クラス・支部を保存</button>
          ${own && own.id === t.id ? '<div class="small st-yes" style="margin-top:6px">自チーム（出欠・練習メニューの対象）</div>' : '<button class="sm" style="margin-top:6px" data-act="own">自チームに設定</button>'}${A.metaLine(t)}</div>
` : ''}
          ${sec === 'dup' ? `<h2>選手の重複の可能性（${dups.length}件）</h2>
            <div class="small muted" style="margin:0 2px 8px">似た名前・同じフリガナなど、同じ人が2人登録されている可能性があります。双子・兄弟など別の人なら「別の人（確認）」を押すと、このお知らせは消えます。${isOwn ? '自チームの選手は、試合・出欠の記録があるため、ここではまとめられません。同じ人なら、記録の少ない方の選手を開いて整理してください。' : (A.me.is_leader ? '同じ人なら「1人にまとめる」で、試合の記録と背番号を左の選手に移して、右の選手を削除します。' : '同じ人をまとめる操作は、役職のある人だけが行えます。')}</div>
            ${dups.map((x) => dupCard(x, t, isOwn)).join('')}` : ''}
          ${sec === 'sheet' && sheetTeamFor(t) ? orderCardHtml(sheetTeamFor(t), t) : ''}
          ${sec === 'check' ? `<h2>写真読み取りの確認（${unchecked.length}人）</h2>
            <div class="small muted pmnote">${A.photoMark({ photo_check: '1' })}写真から読み取った選手です。選手を押して内容を確認し、「確認しました」を押すとここから消えます。</div>
            <div class="card"><ul class="list">${unchecked.map((p) => `<li><a class="row" href="#/player/${esc(p.id)}"><b style="min-width:36px" class="num">${esc(A.numberOf(p.id) || '-')}</b><span style="flex:1">${esc(p.name)}${A.photoMark(p)}${p.note && p.note.includes('［要確認］') ? '<div class="tiny st-maybe">読みにくい所あり</div>' : ''}</span><span class="muted">›</span></a></li>`).join('') || '<li class="muted">確認が必要な選手はいません</li>'}</ul></div>` : ''}
          ${sec === 'players' ? `          <h2>選手（${ps.length}）<span class="sp"></span><a class="small" href="#/team/${esc(t.id)}?s=players${showAll ? '' : '&all=1'}">${showAll ? '在籍中のみ' : '退団者も表示'}</a></h2>
          <div class="card"><ul class="list">${ps.map((p) => `<li><a class="row" href="#/player/${esc(p.id)}"><b style="min-width:36px" class="num">${esc(A.numberOf(p.id) || '-')}</b><span style="flex:1">${esc(p.name)}${A.photoMark(p)}${p.active === '0' ? ' <span class="badge">退団</span>' : ''}${A.isInjured(p) ? ` <span class="badge inj">${A.injMgr(p) ? '故障中・M兼任' : '故障中'}</span>` : ''}${A.rolesOf(p).map((r) => ` <span class="badge">${esc(r)}</span>`).join('')}</span>${A.posMarks(p)}</a></li>`).join('') || '<li class="muted">まだいません</li>'}</ul></div>
` : ''}
          ${sec === 'add' ? `          <div class="card"><b>選手を追加</b>
            <div class="grid2"><div><label class="f">氏名</label><input id="pn"></div><div><label class="f">背番号</label><input id="pno" inputmode="numeric"></div></div>
            <div id="newp">
            <label class="f">守備位置（複数可・最初に選んだものがメイン）</label>${A.chipSelect('positions', Object.entries(A.POS_FULL), [], true)}
            <label class="f">役職（複数可）</label>${A.chipSelect('roles', A.ROLES.map((r) => [r, r]), [], true)}
            </div>
            <button class="primary block" data-act="add">追加</button></div>` : ''}`,
        on: {
          ocImport: (el) => ocImport(el, t),
          dupOk: async (el) => { const k = dupKey(el.dataset.a, el.dataset.b); await A.update('teams', t.id, { dup_ok: JSON.stringify([...new Set([...dupOk(t), k])]) }, '別の人として確認しました'); A.render(); },
          dupMerge: async (el) => { const a = A.P[el.dataset.a], b = A.P[el.dataset.b]; if (!A.confirm(`「${b.name}」を「${a.name}」にまとめます（${b.name} の試合の記録・背番号を移して削除します）。よろしいですか？`)) return; await mergePlayers(a.id, b.id); A.render(); },
          tsec: (el) => { teamSec = el.dataset.v; A.go(`#/team/${t.id}?s=${el.dataset.v}${showAll ? '&all=1' : ''}`); },
          saveCls: async () => { await A.update('teams', t.id, { prefecture: document.getElementById('tpref').value.trim(), league_class: document.getElementById('tcls').value, branch: document.getElementById('tbr').value.trim() }, '保存しました'); A.render(); },
          rename: async () => { await A.update('teams', t.id, { name: document.getElementById('tn').value.trim() }, '保存しました'); A.render(); },
          own: async () => { await A.batch(A.S.teams.map((x) => ({ op: 'update', table: 'teams', id: x.id, data: { is_own: x.id === t.id ? '1' : '0' } }))); await A.api('/api/settings', { body: { own_team_id: t.id } }); await A.load(); A.toast('自チームに設定しました'); A.render(); },
          add: async () => {
            const name = document.getElementById('pn').value.trim();
            const no = document.getElementById('pno').value.trim();
            if (!name) return A.toast('氏名を入力してください', true);
            const pid = A.uid();
            const f = A.form(document.getElementById('newp'));
            const ops = [{ op: 'create', table: 'players', id: pid, data: { team_id: t.id, name, positions: f.positions, roles: f.roles, active: '1', is_leader: A.leaderFlag(f.roles) } }];
            if (no) ops.push({ op: 'create', table: 'player_numbers', data: { player_id: pid, number: no, start_date: '' } });
            await A.batch(ops, `${name}を追加しました`);
            A.render();
          },
        },
      };
    },
  };

  // ---------- 球場 ----------
  A.views.venues = {
    tab: 'more',
    render() {
      const vs = A.venues();
      const used = (n) => A.S.events.filter((e) => e.place === n).length + A.S.games.filter((g) => g.ballpark === n).length;
      return {
        html: `<div class="row"><h1 style="flex:1">球場</h1><button class="primary sm" data-act="vnew">＋球場</button></div>
          <p class="small muted">練習・試合の場所を選ぶときの一覧です。並び順・自チームのグラウンドは編集で変更できます。</p>
          <div class="card" style="padding:0">${vs.map((v) => `<div class="vrow"><div style="flex:1;min-width:0"><b>${esc(v.name)}</b>${v.is_home === '1' ? ' <span class="badge s-confirmed">自チーム</span>' : ''}${v.address || v.note ? `<div class="small muted">${esc([v.address, v.note].filter(Boolean).join('・'))}</div>` : ''}</div>
            <span class="small muted">${used(v.name) ? used(v.name) + '件' : ''}</span><button class="sm" data-act="vedit" data-id="${esc(v.id)}">編集</button></div>`).join('') || '<div class="muted pad center">まだ登録されていません</div>'}</div>`,
        on: { vnew: () => edit({}), vedit: (el) => edit(vs.find((v) => v.id === el.dataset.id)) },
      };
      function edit(v) {
        A.sheet(`<h2>${v.id ? '球場を編集' : '球場を追加'}</h2>
          <label class="f">名前</label><input name="name" value="${esc(v.name || '')}" placeholder="例：宇佐神宮球場">
          <label class="f">住所・場所（任意）</label><input name="address" value="${esc(v.address || '')}">
          <label class="f">メモ（任意・駐車場など）</label><input name="note" value="${esc(v.note || '')}">
          <label class="f">並び順（小さいほど上）</label><input type="number" name="sort" value="${esc(v.sort || String(vs.length + 1))}">
          <label class="chk"><input type="checkbox" name="is_home" ${v.is_home === '1' ? 'checked' : ''}>自チームのグラウンド（一覧の一番上に表示）</label>
          ${v.id ? '<p class="small muted">名前を変えても、登録済みの予定・試合の場所はそのままです。</p>' : ''}
          <div class="actions">${v.id ? '<button class="danger" data-act="del">削除</button>' : ''}<button data-act="close">閉じる</button><button class="primary" data-act="save">保存</button></div>`, {
          close: A.closeSheet,
          save: async () => {
            const f = A.form(document.getElementById('sheet-body'));
            if (!f.name) return A.toast('名前を入力してください', true);
            if (A.venues().some((x) => x.name === f.name && x.id !== v.id)) return A.toast('同じ名前の球場があります', true);
            A.closeSheet();
            if (v.id) await A.update('venues', v.id, f, '保存しました'); else await A.create('venues', f, '追加しました');
            A.render();
          },
          del: async () => { if (!A.confirm(`「${v.name}」を一覧から削除しますか？（登録済みの予定の場所は残ります）`)) return; A.closeSheet(); await A.remove('venues', v.id, '削除しました'); A.render(); },
        });
      }
    },
  };

  // ---------- 選手（背番号の履歴） ----------
  A.views.player = {
    tab: 'more',
    render(r) {
      const p = A.P[r.args[0]];
      if (!p) return '<div class="card">選手が見つかりません</div>';
      if (p.removed) return `<div class="row"><a class="small" href="#/team/${esc(p.team_id)}">‹ ${esc(A.teamName(p.team_id))}</a></div><div class="card"><b>${esc(p.name)}</b><div class="small muted">この選手は削除されています。過去の試合記録などには名前が残ります。</div></div>`;
      const hist = A.S.player_numbers.filter((n) => n.player_id === p.id).sort((a, b) => (b.start_date || '0').localeCompare(a.start_date || '0'));
      const games = A.S.games.filter((g) => A.S.lineup_entries.some((e) => e.game_id === g.id && e.player_id === p.id) || A.S.plays.some((x) => x.game_id === g.id && x.sub_player_id === p.id));
      const tot = {};
      for (const g of games) {
        const st = A.gameScore(g).batting[p.id];
        if (st) for (const [k, v] of Object.entries(st)) tot[k] = (tot[k] || 0) + v;
      }
      const avg = tot.AB ? (tot.H / tot.AB).toFixed(3).replace(/^0/, '') : '-';
      return {
        html: `<div class="row"><a class="small" href="#/team/${esc(p.team_id)}">‹ ${esc(A.teamName(p.team_id))}</a><span class="sp"></span>${A.ownTeam() && p.team_id === A.ownTeam().id ? `<a class="btn sm" href="#/pstats/${esc(p.id)}">成績</a> <a class="btn sm" href="#/analysis/${esc(p.id)}">打撃分析</a>` : ''}</div>
          ${p.photo_check === '1' ? (() => { const si = sheetInfo(p); return `<div class="card pcheck"><div class="row" style="gap:8px">${A.icon('camera', 'oc-ic')}<b style="flex:1">写真から読み取った内容です</b></div>
            <div class="small">名前・フリガナ・背番号が正しいか確認してください。正しければ「確認しました」、違っていれば下で直して「保存」を押すと、カメラのマークが消えます。</div>
            ${si ? `<ul class="small" style="margin:6px 0 0 18px;padding:0">${si.sp.sheets.map((x) => { const s0 = si.d.sheets.find((y) => y.date === x.date) || {}; return `<li>${esc(fmtD(x.date))} ${esc(s0.tournament || '')}：${x.slot ? (x.slot === 'P' ? '打順外' : `${x.slot}番`) : '控え'}${x.pos ? ` ${POS_SHORT[x.pos] || x.pos}` : ''}　背番号 ${esc(x.number)}</li>`; }).join('')}</ul>${si.sp.check ? `<div class="small st-maybe" style="margin-top:4px">読みにくかった所：${esc(si.sp.check)}</div>` : ''}` : ''}
            <button class="primary block" style="margin-top:8px" data-act="photoOk">確認しました（内容は正しい）</button></div>`; })() : ''}
          <form id="pf" class="card"><div class="row"><span class="big num">${esc(A.numberOf(p.id) || '-')}</span><input name="name" value="${esc(p.name)}" style="flex:1;font-weight:700"></div>
            <label class="f">ふりがな</label><input name="kana" value="${esc(p.kana || '')}">
            <div class="grid2"><div><label class="f">投</label>${A.chipSelect('hand_t', A.HANDS.map((h) => [h, h + '投']), [A.parseHands(p.throws_bats).t])}</div>
            <div><label class="f">打</label>${A.chipSelect('hand_b', A.HANDS.map((h) => [h, h + '打']), [A.parseHands(p.throws_bats).b])}</div></div>
            <label class="f">守備位置（複数可・最初に選んだものがメイン）</label>${A.chipSelect('positions', Object.entries(A.POS_FULL), A.positionsOf(p), true)}
            <label class="f">役職（複数可）${A.me.is_leader ? '' : '<span class="muted">・変更は役職のある人のみ</span>'}</label>${A.chipSelect('roles', A.ROLES.map((r) => [r, r]), A.rolesOf(p), true)}
            <label class="f">担当部門（部門リーダーの場合・複数可）</label>${A.chipSelect('depts', A.GOAL_DEPTS.map((d) => [d, d + '部門']), String(p.depts || '').split(',').filter(Boolean), true)}
            <label class="chk"><input type="checkbox" name="active" ${p.active !== '0' ? 'checked' : ''}>在籍中</label>
            <label class="chk"><input type="checkbox" name="injured" id="injChk" ${p.injured === '1' ? 'checked' : ''}>故障中</label>
            <div id="injBox" ${p.injured === '1' ? '' : 'hidden'}><label class="f">故障の内容・復帰の見込み（任意）</label><input name="injury_note" value="${esc(p.injury_note || '')}" placeholder="例：右肩、12月中旬に復帰予定">
              <label class="chk" style="margin-top:6px"><input type="checkbox" name="mgr_duty" ${p.mgr_duty === '1' ? 'checked' : ''}>マネージャー業務を兼任する（出欠で「故/M」と表示）</label></div>
            <label class="f">メモ</label><input name="note" value="${esc(p.note || '')}">
            <button class="primary block" style="margin-top:8px">保存</button>${A.metaLine(p)}</form>
          ${A.me.is_leader && p.id !== A.me.player_id ? `<div class="card"><b>選手の削除</b>
            <div class="small muted">チームを離れた人は、削除せずに「在籍中」のチェックを外すと、OB・引退として名前が残り、飲み会の対象にもなります。誤って登録した人や、名簿から完全に消したい人だけ削除してください。過去の試合記録・出欠には名前が残ります。</div>
            <button class="danger block" style="margin-top:8px" data-act="delPlayer">この選手を削除</button></div>` : ''}
          <h2>背番号の履歴</h2>
          <div class="card"><table><thead><tr><th>番号</th><th class="l">使用期間</th><th></th></tr></thead><tbody>
            ${hist.map((n) => `<tr><td class="num"><b>${esc(n.number)}</b></td><td class="l small">${esc(n.start_date ? A.fmtDate(n.start_date, true) : '登録時')} 〜 ${esc(n.end_date ? A.fmtDate(n.end_date, true) : '現在')}${n.note ? `<div class="tiny muted">${esc(n.note)}</div>` : ''}</td><td><button class="sm ghost" data-act="editNo" data-id="${esc(n.id)}">修正</button></td></tr>`).join('') || '<tr><td colspan="3" class="muted">未登録</td></tr>'}
          </tbody></table>
          <div class="small muted" style="margin-top:6px">過去の試合のメンバー表には、その試合時点の背番号が残ります。</div>
          <h3>背番号を変更</h3><div class="grid2"><div><label class="f">新しい背番号</label><input id="nno" inputmode="numeric"></div><div><label class="f">変更日</label><input type="date" id="ndt" value="${A.today()}"></div></div>
          <button class="block" style="margin-top:8px" data-act="chg">背番号を変更</button></div>
          <h2>打撃成績（${games.length}試合）</h2>
          <div class="card"><div class="counts"><div><b>${avg}</b><span class="small">打率</span></div><div><b>${tot.H || 0}</b><span class="small">安打</span></div><div><b>${tot.RBI || 0}</b><span class="small">打点</span></div><div><b>${tot.HR || 0}</b><span class="small">本塁打</span></div></div>
          <ul class="list">${games.slice(0, 10).map((g) => { const st = A.gameScore(g).batting[p.id] || {}; return `<li><a class="row small" href="#/game/${esc(g.id)}"><span style="flex:1">${esc(A.fmtDate(g.date, true))} vs ${esc(A.teamName(g.opp_team_id))}</span><span>${st.AB || 0}打数${st.H || 0}安打${st.RBI ? ' ' + st.RBI + '打点' : ''}</span></a></li>`; }).join('')}</ul></div>`,
        on: {
          photoOk: async () => { await A.update('players', p.id, { photo_check: '' }, '確認しました'); A.render(); },
          delPlayer: async () => {
            const recs = games.length + A.S.attendance.filter((a) => a.player_id === p.id).length;
            if (!A.confirm(`${p.name} さんを削除してもよろしいですか？\n\n選手一覧・名前の選択・出欠表・飲み会の対象から外れます。${recs ? `\n試合記録・出欠など${games.length ? `（試合${games.length}件）` : ''}の名前は残ります。` : ''}`)) return;
            const ops = [{ op: 'delete', table: 'players', id: p.id }];
            for (const n of hist.filter((x) => !x.end_date && (!x.start_date || x.start_date < A.today()))) ops.push({ op: 'update', table: 'player_numbers', id: n.id, data: { end_date: A.addDays(A.today(), -1) } });
            try { await A.batch(ops, `${p.name} さんを削除しました`); A.go(`#/team/${p.team_id}`); } catch (e) { /* toast済み */ }
          },
          chg: async () => {
            const no = document.getElementById('nno').value.trim();
            const d = document.getElementById('ndt').value;
            if (!no || !d) return A.toast('背番号と変更日を入力してください', true);
            const cur = hist.find((n) => !n.end_date);
            const ops = [];
            if (cur) {
              if (cur.start_date && cur.start_date >= d) return A.toast('変更日は現在の番号の使用開始日より後にしてください', true);
              ops.push({ op: 'update', table: 'player_numbers', id: cur.id, data: { end_date: A.addDays(d, -1) } });
            }
            ops.push({ op: 'create', table: 'player_numbers', data: { player_id: p.id, number: no, start_date: d, end_date: '' } });
            await A.batch(ops, `背番号を ${no} に変更しました`);
            A.render();
          },
          editNo: (el) => {
            const n = hist.find((x) => x.id === el.dataset.id);
            A.sheet(`<h2>背番号の履歴を修正</h2><label class="f">番号</label><input name="number" value="${esc(n.number)}">
              <div class="grid2"><div><label class="f">開始日（空欄＝登録時）</label><input type="date" name="start_date" value="${esc(n.start_date || '')}"></div><div><label class="f">終了日（空欄＝現在）</label><input type="date" name="end_date" value="${esc(n.end_date || '')}"></div></div>
              <label class="f">メモ（どのオーダー用紙で確認したか など）</label><input name="note" value="${esc(n.note || '')}">
              <div class="actions"><button class="danger" data-act="del">削除</button><button data-act="close">閉じる</button><button class="primary" data-act="save">保存</button></div>`, {
              close: A.closeSheet,
              save: async () => { await A.update('player_numbers', n.id, A.form(document.getElementById('sheet-body')), '保存しました'); A.closeSheet(); A.render(); },
              del: async () => { if (A.confirm('この履歴を削除しますか？')) { await A.remove('player_numbers', n.id, '削除しました'); A.closeSheet(); A.render(); } },
            });
          },
        },
        after(root) {
          const ic = root.querySelector('#injChk');
          if (ic) ic.onchange = () => { root.querySelector('#injBox').hidden = !ic.checked; };
          root.querySelector('#pf').onsubmit = async (ev) => {
            ev.preventDefault();
            const f = A.form(ev.target);
            if (f.injured !== '1') { f.injury_note = ''; f.mgr_duty = '0'; }
            f.throws_bats = A.handsText(f.hand_t, f.hand_b);
            delete f.hand_t; delete f.hand_b;
            f.is_leader = A.leaderFlag(f.roles);
            // 役職を変えていなければ送らない（役職のない人でも自分の情報を更新できるように）
            if (f.roles === A.rolesOf(p).join(',') ) { delete f.roles; delete f.is_leader; }
            if (f.depts === String(p.depts || '')) delete f.depts;
            if (p.photo_check === '1') f.photo_check = ''; // 編集して保存＝確認済み
            await A.update('players', p.id, f, '保存しました', p.updated_at);
            if (A.me.player_id === p.id) A.me = await A.api('/api/me');
            A.render();
          };
        },
      };
    },
  };

  // ---------- 集計 ----------
  // ---------- 集計（成績・打撃分析） ----------
  const rate3 = (a, b) => (b ? (a / b).toFixed(3).replace(/^0/, '') : '-');
  const rate2 = (a, b) => (b ? (a / b).toFixed(2) : '-');
  const pct1 = (a, b) => (b ? ((a / b) * 100).toFixed(1) : '-');
  const ipText = (outs) => `${Math.floor(outs / 3)}${outs % 3 ? ' ' + (outs % 3) + '/3' : ''}`;
  const handOf = (p, k) => { const m = String((p && p.throws_bats) || '').match(k === 'bat' ? /(右|左|両)打/ : /(右|左|両)投/); return m ? m[1] : ''; };
  A.handOf = handOf;
  // 期間・区分で絞った自チームの試合と、合計の成績
  A.seasonAgg = (y, cat) => {
    const own = A.ownTeam();
    // y：年（"2026"）か、期間（"2026-01-01~2026-12-31"）
    const [yf, yt] = String(y || '').includes('~') ? String(y).split('~') : [null, null];
    const inY = (d) => (yf != null ? (!yf || d >= yf) && (!yt || d <= yt) : !y || d.startsWith(y));
    const games = A.S.games.filter((g) => (g.our_team_id === own.id || g.opp_team_id === own.id) && inY(String(g.date || '')) && A.gameMatch(g, cat));
    let w = 0, l = 0, d = 0, rf = 0, ra = 0;
    const bat = {}, pit = {}, fld = {}, fpos = {}, fgames = {}, errs = [];
    const add = (m, pid, st, gk) => { m[pid] = m[pid] || { G: 0 }; m[pid].G++; for (const [k, v] of Object.entries(st)) if (k !== 'G') m[pid][k] = (m[pid][k] || 0) + v; };
    const mine = (pid) => A.P[pid] && A.P[pid].team_id === own.id;
    for (const g of games) {
      const s = A.gameLine(g);
      if (s.res === '勝') w++; else if (s.res === '負') l++; else if (s.res === '分') d++;
      rf += s.our; ra += s.opp;
      for (const [pid, st] of Object.entries(s.r.batting)) if (mine(pid)) add(bat, pid, st);
      for (const [pid, st] of Object.entries(s.r.pitching)) if (mine(pid)) add(pit, pid, st);
      for (const [pid, st] of Object.entries(s.r.fielding || {})) if (mine(pid)) add(fld, pid, st);
      for (const [pid, m] of Object.entries(s.r.fieldingPos || {})) {
        if (!mine(pid)) continue;
        fgames[pid] = (fgames[pid] || 0) + 1;
        for (const [pos, st] of Object.entries(m)) { fpos[pid] = fpos[pid] || {}; add(fpos[pid], pos, st); }
      }
      for (const e of s.r.errLog || []) if (mine(e.pid)) errs.push({ ...e, g });
    }
    return { own, games, w, l, d, rf, ra, bat, pit, fld, fpos, fgames, errs };
  };
  const tbl = (head, rows, empty) => `<div class="card ls stk sttbl"><table><thead><tr>${head.map((h, i) => `<th class="${i === 0 ? 'l' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${head.length}" class="muted">${empty}</td></tr>`}</tbody></table></div>`;

  // ---------- 失策の内訳（円グラフ）：種類ごとの割合と、タップで直近の失策の状況 ----------
  const ERR_CATS = [
    ['ground', 'ゴロの捕球', '#2a78d6'],
    ['fly', 'フライ・ライナーの落球', '#eb6834'],
    ['catch', '捕球（打球の種類なし）', '#e87ba4'],
    ['throw', '送球', '#1baf7a'],
    ['judge', '判断', '#eda100'],
    ['fc', 'Fielder’s Choice（FC）', '#008300'],
    ['none', '種類未選択', '#a3a8a4'],
  ];
  const errState = { pid: '', cat: '', all: false };
  const errBreakdown = (ag) => {
    const list0 = ag.errs.slice().sort((a, b) => (b.g.date + (b.g.start_time || '')).localeCompare(a.g.date + (a.g.start_time || '')) || b.inning - a.inning);
    const people = [...new Set(list0.map((x) => x.pid))].filter(Boolean);
    if (errState.pid && !people.includes(errState.pid)) errState.pid = '';
    const list = list0.filter((x) => !errState.pid || x.pid === errState.pid);
    if (!list0.length) return '<div class="small muted">失策・Fielder’s Choiceの記録がありません（スコア入力で「失策で出塁」「Fielder’s Choice」を記録し、守備位置をタップすると集計されます）。</div>';
    const cnt = Object.fromEntries(ERR_CATS.map(([k]) => [k, list.filter((x) => x.cat === k).length]));
    const total = list.length;
    // 円グラフ（ドーナツ）
    const R0 = 70, C0 = 2 * Math.PI * R0;
    let off = 0;
    const segs = ERR_CATS.filter(([k]) => cnt[k]).map(([k, , col]) => {
      const len = (cnt[k] / total) * C0;
      const seg = `<circle class="eseg ${errState.cat === k ? 'on' : ''}" cx="100" cy="100" r="${R0}" fill="none" stroke="${col}" stroke-width="${errState.cat === k ? 36 : 28}" stroke-dasharray="${Math.max(0, len - 2)} ${C0}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)" data-act="errC" data-v="${k}" role="button"/>`;
      off += len;
      return seg;
    }).join('');
    const nE = list.filter((x) => x.cat !== 'fc').length, nF = cnt.fc;
    const donut = `<svg class="edonut" viewBox="0 0 200 200" aria-label="失策の内訳"><circle cx="100" cy="100" r="${R0}" fill="none" stroke="#eef1ee" stroke-width="28"/>${segs}
      <text x="100" y="78" text-anchor="middle" class="et1">失策の内訳</text><text x="100" y="120" text-anchor="middle" class="et2">${nE}<tspan class="et3">個</tspan></text>${nF ? `<text x="100" y="140" text-anchor="middle" class="et4">FC ${nF}</text>` : ''}</svg>`;
    const legend = ERR_CATS.filter(([k]) => cnt[k]).map(([k, l, col]) => `<button type="button" class="elg ${errState.cat === k ? 'on' : ''}" data-act="errC" data-v="${k}"><i style="background:${col}"></i><span class="elgl">${l}</span><b>${Math.round((cnt[k] / total) * 100)}<small>%</small></b><span class="elgn">${cnt[k]}個</span></button>`).join('');
    // コメントボックス：選んだ種類の直近の状況
    let box = '';
    if (errState.cat && cnt[errState.cat]) {
      const it = list.filter((x) => x.cat === errState.cat);
      const show = errState.all ? it : it.slice(0, 3);
      const lbl = (ERR_CATS.find(([k]) => k === errState.cat) || [])[1];
      const bases = (b) => { const on = [1, 2, 3].filter((n) => b && (b[n] || b[String(n)])); return on.length ? on.map((n) => ['', '一', '二', '三'][n]).join('・') + '塁' : '走者なし'; };
      box = `<div class="ebox"><div class="eboxh"><b>${esc(lbl)}</b>　${it.length}個${it.length > 3 ? `（${errState.all ? 'すべて' : '直近3つ'}）` : ''}<span class="sp"></span><button class="ghost sm" data-act="errC" data-v="${errState.cat}">閉じる</button></div>
        ${show.map((x) => `<div class="ebi"><div class="ebid">${esc(A.fmtDate(x.g.date))}　vs ${esc(A.teamName(x.g.our_team_id === A.ownTeam().id ? x.g.opp_team_id : x.g.our_team_id))}　<a href="#/gamelog/${esc(x.g.id)}${x.playId ? `?play=${esc(x.playId)}` : ""}">スコアのこの場面 ›</a></div>
          <div><b>${esc((A.P[x.pid] || {}).name || '')}</b>（${esc(E.POS_LABEL[x.pos] || x.pos || '')}）　<span class="tagr r-${x.cat === 'fc' ? 'other' : 'other'}">${esc(E.shortLabel({ kind: 'pa', result: x.code, fielders: x.fielders }))}</span></div>
          <div class="small muted">${x.inning}回${x.half === 'top' ? '表' : '裏'}・${x.outs}アウト・${bases(x.bases)}　打者：${esc((A.P[x.batter] || {}).name || '')}${x.err_type ? `　失策の種類：${esc(x.err_type)}` : ''}${x.runs ? `　この間に${x.runs}点` : ''}</div>
          ${x.note ? `<div class="small">${esc(x.note)}</div>` : ''}
          <div style="margin-top:4px"><a class="btn sm ${x.cat === 'none' ? 'primary' : ''}" href="#/score/${esc(x.g.id)}?play=${esc(x.playId)}">${x.cat === 'none' ? '失策の種類を選ぶ（このプレーを修正）' : 'このプレーを修正'} ›</a></div></div>`).join('')}
        ${it.length > 3 ? `<button class="sm" data-act="errAll">${errState.all ? '直近3つだけ表示' : `すべて表示（${it.length}個）`}</button>` : ''}</div>`;
    }
    const chips = `<div class="chips"><button class="${!errState.pid ? 'on' : ''}" data-act="errP" data-v="">全員</button>${people.map((pid) => `<button class="${errState.pid === pid ? 'on' : ''}" data-act="errP" data-v="${esc(pid)}">${esc((A.P[pid] || {}).name || '')}（${list0.filter((x) => x.pid === pid).length}）</button>`).join('')}</div>`;
    return `${chips}<div class="ewrap">${donut}<div class="elgs">${legend}</div></div>${box}
      <div class="small muted" style="margin-top:6px">円や種類を押すと、その失策の試合・回・アウト・走者・打者が出ます。種類は、スコア入力の「失策の種類」と「打球の種類」から分けています。失策の種類が選ばれていないものは「種類未選択」になり、そこから修正画面に移れます。Fielder’s Choiceは失策の数には入りません。</div>`;
  };
  const errOn = {
    errP: (el) => { errState.pid = el.dataset.v; errState.cat = ''; errState.all = false; A.render(); },
    errC: (el) => { errState.cat = errState.cat === el.dataset.v ? '' : el.dataset.v; errState.all = false; A.render(); },
    errAll: () => { errState.all = !errState.all; A.render(); },
  };

  // ---------- 選手ひとりの成績（走攻守・投手。全期間／シーズン／シーズンの比較） ----------
  const SEASON_COLORS = ['#2a78d6', '#eb6834', '#1baf7a'];
  const f3 = (v) => (v == null || !isFinite(v) ? '-' : v.toFixed(3).replace(/^0(?=\.)/, ''));
  const batCalc = (s) => {
    s = s || {};
    const n = (k) => s[k] || 0;
    const AB = n('AB'), H = n('H'), BB = n('BB'), HBP = n('HBP'), SF = n('SF'), TB = n('TB');
    const avg = AB ? H / AB : null, obp = AB + BB + HBP + SF ? (H + BB + HBP) / (AB + BB + HBP + SF) : null, slg = AB ? TB / AB : null;
    return { G: n('G'), PA: n('PA'), AB, H, S1: H - n('2B') - n('3B') - n('HR'), D: n('2B'), T: n('3B'), HR: n('HR'), TB, RBI: n('RBI'), R: n('R'), BB, HBP, SO: n('SO'), SH: n('SH'), SF, GDP: n('GDP'), LOB: n('LOB'), SB: n('SB'), CS: n('CS'),
      avg, obp, slg, ops: obp != null && slg != null ? obp + slg : null, isop: avg != null && slg != null ? slg - avg : null, kp: n('PA') ? n('SO') / n('PA') : null, sbp: n('SB') + n('CS') ? n('SB') / (n('SB') + n('CS')) : null,
      risp: n('RAB') ? n('RH') / n('RAB') : null, rispRbi: n('RPA') ? n('RRP') / n('RPA') : null, RAB: n('RAB'), RH: n('RH') };
  };
  const pitCalc = (s) => {
    s = s || {};
    const n = (k) => s[k] || 0, ip = n('outs') / 3;
    return { G: n('G'), outs: n('outs'), BF: n('BF'), H: n('H'), HR: n('HR'), BB: n('BB'), HBP: n('HBP'), SO: n('SO'), R: n('R'), ER: n('ER'), NP: n('NP'), STR: n('STR'), WP: n('WP'),
      era: ip ? (n('ER') * 9) / ip : null, whip: ip ? (n('H') + n('BB')) / ip : null, k9: ip ? (n('SO') * 9) / ip : null, bb9: ip ? ((n('BB') + n('HBP')) * 9) / ip : null, strp: n('NP') ? n('STR') / n('NP') : null };
  };
  const fldCalc = (s, fp) => {
    s = s || {};
    const n = (k) => s[k] || 0;
    const outs = Object.values(fp || {}).reduce((t, x) => t + (x.OUTS || 0), 0);
    return { PO: n('PO'), A: n('A'), E: n('E'), DP: n('DP'), FC: n('FC'), outs, fpct: n('PO') + n('A') + n('E') ? (n('PO') + n('A')) / (n('PO') + n('A') + n('E')) : null, COUTS: n('COUTS'), PB: n('PB'), SBA: n('SBA'), CSO: n('CSO'), cs: n('SBA') + n('CSO') ? n('CSO') / (n('SBA') + n('CSO')) : null };
  };
  const fmt2 = (v) => (v == null || !isFinite(v) ? '-' : v.toFixed(2));
  const pct = (v) => (v == null ? '-' : Math.round(v * 100) + '%');
  // 指標：[ラベル, 取り出し, 表示, 大きいほど良いか]
  const BAT_M = [['打率', (b) => b.avg, f3, 1], ['出塁率', (b) => b.obp, f3, 1], ['長打率', (b) => b.slg, f3, 1], ['OPS', (b) => b.ops, f3, 1], ['得点圏打率', (b) => b.risp, f3, 1], ['試合', (b) => b.G, String, 1], ['打席', (b) => b.PA, String, 1], ['打数', (b) => b.AB, String, 1], ['安打', (b) => b.H, String, 1], ['二塁打', (b) => b.D, String, 1], ['三塁打', (b) => b.T, String, 1], ['本塁打', (b) => b.HR, String, 1], ['打点', (b) => b.RBI, String, 1], ['四球', (b) => b.BB, String, 1], ['死球', (b) => b.HBP, String, 1], ['三振', (b) => b.SO, String, 0], ['K%', (b) => b.kp, pct, 0], ['犠打', (b) => b.SH, String, 1], ['犠飛', (b) => b.SF, String, 1], ['併殺打', (b) => b.GDP, String, 0]];
  const RUN_M = [['得点', (b) => b.R, String, 1], ['盗塁', (b) => b.SB, String, 1], ['盗塁刺', (b) => b.CS, String, 0], ['盗塁成功率', (b) => b.sbp, pct, 1]];
  const FLD_M = [['守備回', (f) => f.outs / 3, (v) => `${Math.floor(v)}${Math.round((v % 1) * 3) ? ' ' + Math.round((v % 1) * 3) + '/3' : ''}`, 1], ['刺殺', (f) => f.PO, String, 1], ['補殺', (f) => f.A, String, 1], ['失策', (f) => f.E, String, 0], ['併殺', (f) => f.DP, String, 1], ['守備率', (f) => f.fpct, f3, 1]];
  const PIT_M = [['防御率', (p) => p.era, fmt2, 0], ['WHIP', (p) => p.whip, fmt2, 0], ['奪三振率', (p) => p.k9, fmt2, 1], ['与四死球率', (p) => p.bb9, fmt2, 0], ['ストライク率', (p) => p.strp, pct, 1], ['登板', (p) => p.G, String, 1], ['投球回', (p) => p.outs / 3, (v) => `${Math.floor(v)}${Math.round((v % 1) * 3) ? ' ' + Math.round((v % 1) * 3) + '/3' : ''}`, 1], ['被安打', (p) => p.H, String, 0], ['被本塁打', (p) => p.HR, String, 0], ['奪三振', (p) => p.SO, String, 1], ['与四球', (p) => p.BB, String, 0], ['失点', (p) => p.R, String, 0], ['自責点', (p) => p.ER, String, 0], ['投球数', (p) => p.NP, String, 1]];
  const CAT_M = [['捕手回数', (f) => f.COUTS / 3, (v) => `${Math.floor(v)}${Math.round((v % 1) * 3) ? ' ' + Math.round((v % 1) * 3) + '/3' : ''}`, 1], ['捕逸', (f) => f.PB, String, 0], ['許盗塁', (f) => f.SBA, String, 0], ['盗塁刺', (f) => f.CSO, String, 1], ['盗塁阻止率', (f) => f.cs, f3, 1]];
  // まとまった数字（タイル）
  const tiles = (list) => `<div class="ptiles">${list.map(([l, v]) => `<div class="ptile"><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;
  const kvTable = (M, x) => `<div class="pkv">${M.map(([l, g, f]) => `<div><span>${l}</span><b>${f(g(x))}</b></div>`).join('')}</div>`;
  // 横棒（安打の内訳など）：1本の棒を区切りで分ける
  const splitBar = (parts) => {
    const tot = parts.reduce((t, x) => t + x[1], 0);
    if (!tot) return '<div class="small muted">記録なし</div>';
    return `<div class="sbar">${parts.filter((x) => x[1]).map(([l, v, c]) => `<i style="flex:${v};background:${c}" title="${l} ${v}"></i>`).join('')}</div><div class="sbarlg">${parts.map(([l, v, c, a]) => `<span ${v && a ? `class="tap" ${a}` : ''}><i style="background:${c}"></i>${l} <b>${v}</b></span>`).join('')}</div>`;
  };
  // 折れ線（試合ごとの通算打率の推移）
  const lineChart = (pts, label) => {
    if (pts.length < 2) return '<div class="small muted">2試合以上の記録があると、推移のグラフが出ます。</div>';
    const W = 340, H = 150, L = 34, Rr = 10, T = 12, B = 24;
    const max = Math.max(0.5, Math.ceil(Math.max(...pts.map((p) => p.v)) * 10) / 10), min = 0;
    const x = (i) => L + (i * (W - L - Rr)) / (pts.length - 1), y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
    const grid = [0, max / 2, max].map((v) => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="lgrid"/><text x="${L - 4}" y="${y(v) + 4}" text-anchor="end" class="lax">${f3(v)}</text>`).join('');
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="4" class="ldot"><title>${esc(p.l)}　${label} ${f3(p.v)}</title></circle>`).join('');
    return `<svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}の推移">${grid}<path d="${path}" class="lline"/>${dots}<text x="${L}" y="${H - 6}" class="lax">${esc(pts[0].l)}</text><text x="${W - Rr}" y="${H - 6}" text-anchor="end" class="lax">${esc(pts[pts.length - 1].l)}</text></svg><div class="tiny muted">点を押すと、その試合までの${label}が出ます。</div>`;
  };
  // シーズン比較の棒グラフ（指標ごとに、シーズンの棒を並べる）
  const groupBars = (metrics, cols, rows) => {
    const W = 340, rowH = 22 * cols.length + 18;
    const H = metrics.length * rowH + 6, Rr = 44, L = Math.min(130, Math.max(60, ...metrics.map(([l]) => txtW(l, 12) + 10)));
    let out = '';
    metrics.forEach(([l, g, f], mi) => {
      const vals = rows.map((r) => g(r) || 0);
      const max = Math.max(...vals, 0) || 1;
      const y0 = mi * rowH + 4;
      out += `<text x="0" y="${y0 + 12}" class="gbl" ${fitAttr(l, 12, L - 8)}>${l}</text>`;
      cols.forEach((c, ci) => {
        const v = vals[ci], w = Math.max(2, (v / max) * (W - L - Rr));
        out += `<rect x="${L}" y="${y0 + ci * 22}" width="${w}" height="16" rx="4" fill="${SEASON_COLORS[ci]}"><title>${c}　${l} ${f(g(rows[ci]))}</title></rect><text x="${L + w + 4}" y="${y0 + ci * 22 + 12}" class="gbv">${f(g(rows[ci]))}</text>`;
      });
    });
    return `<svg class="gbars" viewBox="0 0 ${W} ${H}" role="img">${out}</svg>`;
  };
  const pst = { mode: null };
  A.views.pstats = {
    tab: 'more',
    render(r) {
      const p = A.P[r.args[0]];
      if (!p) return '<div class="card">選手が見つかりません</div>';
      const years = [...new Set(A.S.games.map((g) => String(g.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
      const m = r.q.get('m') || 'one';
      const cat = r.q.get('c') || '';
      let y = r.q.get('y') || (years.includes(A.curSeason()) ? A.curSeason() : years[0]) || '';
      let ys = (r.q.get('ys') || '').split(',').filter((x) => years.includes(x));
      if (m === 'cmp' && ys.length < 2) {
        // 初めは、この選手の記録があるシーズンの新しい順に3つまで
        const withData = years.filter((yy) => { const ag0 = A.seasonAgg(yy, cat); return (ag0.bat[p.id] && ag0.bat[p.id].PA) || (ag0.pit[p.id] && ag0.pit[p.id].outs) || ag0.fpos[p.id]; });
        ys = (withData.length >= 2 ? withData : years).slice(0, 3);
      }
      const qs = (o) => { const q = { m, y, ys: ys.join(','), c: cat, ...o }; return `#/pstats/${p.id}?m=${q.m}&y=${encodeURIComponent(q.y)}&ys=${encodeURIComponent(q.ys)}&c=${encodeURIComponent(q.c)}`; };
      const num = A.numberOf(p.id) || '';
      const header = `<div class="row"><a class="small" href="#/stats">‹ 集計</a><span class="sp"></span><a class="btn sm" href="#/analysis/${esc(p.id)}">打撃分析</a> <a class="btn sm" href="#/player/${esc(p.id)}">選手情報</a></div>
        <h1>${esc(p.name)}<span class="small muted">　${num ? '#' + esc(num) + '　' : ''}${esc(p.throws_bats || '')}${A.positionsOf(p).length ? '　' + A.positionsOf(p).map((x) => E.POS_LABEL[x] || x).join('・') : ''}</span></h1>
        <div class="seg">${[['all', '全期間'], ['one', 'シーズン'], ['cmp', 'シーズンを比較']].map(([k, l]) => `<button class="${m === k ? 'on' : ''}" data-act="go" data-v="${esc(qs({ m: k }))}">${l}</button>`).join('')}</div>
        ${m === 'one' ? `<label class="f">シーズン</label><select data-chg="psy">${years.map((x) => `<option value="${x}" ${x === y ? 'selected' : ''}>${x}年</option>`).join('')}</select>` : ''}
        ${m === 'cmp' ? `<div class="small muted" style="margin-top:6px">比べるシーズンを2〜3つ選びます</div><div class="fsel">${[0, 1, 2].map((i) => `<label><span class="tiny muted">シーズン${i + 1}${i === 2 ? '（任意）' : ''}</span><select data-chg="psys" data-i="${i}">${i === 2 ? '<option value="">なし</option>' : ''}${years.map((x) => `<option value="${x}" ${ys[i] === x ? 'selected' : ''}>${x}年</option>`).join('')}</select></label>`).join('')}</div>` : ''}
        <div class="fsel"><label><span class="tiny muted">試合</span><button type="button" class="gfbtn" data-act="psGf">${A.icon('list')}<span>${esc(A.catLabel(cat) || 'すべての試合')}</span></button></label></div>`;
      const on = {
        go: (el) => A.go(el.dataset.v),
        psy: (el) => A.go(qs({ y: el.value })),
        psys: (el) => {
          const cur = [ys[0] || '', ys[1] || '', ys[2] || ''];
          cur[Number(el.dataset.i)] = el.value;
          const next = [...new Set(cur.filter(Boolean))].sort();
          if (next.length < 2) { A.toast('違うシーズンを2つ以上選んでください', true); return A.render(); }
          A.go(qs({ ys: next.join(',') }));
        },
        psc: (el) => A.go(qs({ c: el.value })), psGf: () => A.gameFilterSheet(cat, (c) => A.go(qs({ c })), m === 'one' ? y : ''),
        ...errOn,
      };
      // ---- シーズンの比較 ----
      if (m === 'cmp') {
        const cols = ys.slice().sort();
        const ags = cols.map((yy) => A.seasonAgg(yy, cat));
        const B = ags.map((ag) => batCalc(ag.bat[p.id]));
        const Pp = ags.map((ag) => pitCalc(ag.pit[p.id]));
        const Fd = ags.map((ag) => fldCalc(ag.fld[p.id], ag.fpos[p.id]));
        const lg = `<div class="sleg">${cols.map((c, i) => `<span><i style="background:${SEASON_COLORS[i]}"></i>${c}年</span>`).join('')}</div>`;
        const cmpTable = (M, rows) => `<div class="ls"><table class="cmpt"><thead><tr><th class="l">項目</th>${cols.map((c, i) => `<th><i class="sdot" style="background:${SEASON_COLORS[i]}"></i>${c}</th>`).join('')}</tr></thead><tbody>${M.map(([l, g, f, up]) => {
          const vals = rows.map((x) => g(x));
          const ok = vals.filter((v) => v != null && isFinite(v));
          const best = ok.length > 1 && new Set(ok).size > 1 ? (up ? Math.max(...ok) : Math.min(...ok)) : null;
          return `<tr><td class="l">${l}</td>${vals.map((v) => `<td class="${best != null && v === best ? 'best' : ''}">${f(v)}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table></div>`;
        const hasPit = Pp.some((x) => x.outs > 0), hasCat = Fd.some((x) => x.COUTS > 0);
        const html = `${header}${lg}
          <div class="card fcard">
          ${A.fsec('打撃', '', `<h3 class="dh3">率</h3>${groupBars(BAT_M.slice(0, 4), cols, B)}<h3 class="dh3">数</h3>${groupBars([BAT_M[8], BAT_M[11], BAT_M[12], BAT_M[13]], cols, B)}${cmpTable(BAT_M, B)}`, true)}
          ${A.fsec('走塁', '', `${groupBars(RUN_M.slice(0, 2), cols, B)}${cmpTable(RUN_M, B)}`, false)}
          ${A.fsec('守備', '', `${groupBars([FLD_M[1], FLD_M[2], FLD_M[3]], cols, Fd)}${cmpTable(FLD_M, Fd)}`, false)}
          ${hasPit ? A.fsec('投手', '', `${groupBars([PIT_M[0], PIT_M[1]], cols, Pp)}${groupBars([PIT_M[9], PIT_M[10]], cols, Pp)}${cmpTable(PIT_M, Pp)}`, false) : ''}
          ${hasCat ? A.fsec('捕手', '', cmpTable(CAT_M, Fd), false) : ''}
          </div><div class="small muted">表の太字は、比べたシーズンの中でいちばん良い数字です（三振・失策・防御率などは少ないほうを良いとしています）。</div>`;
        return { html, on };
      }
      // ---- 全期間／シーズン ----
      const yy = m === 'one' ? y : '';
      const ag = A.seasonAgg(yy, cat);
      const b = batCalc(ag.bat[p.id]), pt = pitCalc(ag.pit[p.id]), fd = fldCalc(ag.fld[p.id], ag.fpos[p.id]);
      // 試合ごとの通算打率の推移
      const games = ag.games.slice().sort((a, b2) => (a.date + (a.start_time || '')).localeCompare(b2.date + (b2.start_time || '')));
      let h = 0, ab = 0;
      const pts = [];
      for (const g of games) { const st = A.gameLine(g).r.batting[p.id]; if (!st || !st.PA) continue; h += st.H || 0; ab += st.AB || 0; if (ab) pts.push({ l: A.fmtDate(g.date).replace(/\(.\)/, ''), v: h / ab }); }
      const fposRows = Object.entries(ag.fpos[p.id] || {}).filter(([, x]) => x.OUTS || x.PO || x.A || x.E);
      const posTbl = fposRows.length ? `<div class="ls"><table class="cmpt"><thead><tr><th class="l">守備位置</th><th>試合</th><th>守備回</th><th>刺殺</th><th>補殺</th><th>失策</th><th>併殺</th><th>守備率</th></tr></thead><tbody>${fposRows.map(([pos, x]) => `<tr><td class="l">${esc(E.POS_LABEL[pos] || pos)}</td><td>${x.G}</td><td>${FLD_M[0][2]((x.OUTS || 0) / 3)}</td><td>${x.PO}</td><td>${x.A}</td><td>${x.E}</td><td>${x.DP}</td><td>${f3(x.PO + x.A + x.E ? (x.PO + x.A) / (x.PO + x.A + x.E) : null)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="small muted">守備の記録がありません</div>';
      const myErrs = ag.errs.filter((e) => e.pid === p.id);
      const html = `${header}
        ${b.PA ? tiles([['打率', f3(b.avg)], ['OPS', f3(b.ops)], ['本塁打', b.HR], ['打点', b.RBI], ['盗塁', b.SB], ['安打', b.H]]) : '<div class="card small muted">この期間の打席の記録がありません</div>'}
        <div class="card fcard">
        ${A.fsec('打撃', b.PA ? `${b.G}試合・${b.PA}打席` : '記録なし', b.PA ? `<h3 class="dh3">安打の内訳</h3>${splitBar([['単打', b.S1, SEASON_COLORS[0]], ['二塁打', b.D, SEASON_COLORS[1]], ['三塁打', b.T, SEASON_COLORS[2]], ['本塁打', b.HR, '#eda100']])}
          <h3 class="dh3">打席の結果</h3>${splitBar([['安打', b.H, SEASON_COLORS[0]], ['四死球', b.BB + b.HBP, SEASON_COLORS[2]], ['三振', b.SO, SEASON_COLORS[1]], ['その他', Math.max(0, b.PA - b.H - b.BB - b.HBP - b.SO), '#a3a8a4']])}
          <h3 class="dh3">打率の推移（試合ごとの通算）</h3>${lineChart(pts, '打率')}
          ${kvTable(BAT_M, b)}` : '', true)}
        ${A.fsec('走塁', `盗塁${b.SB}`, kvTable(RUN_M, b), false)}
        ${A.fsec('守備', fd.outs || fd.PO || fd.A ? `失策${fd.E}・守備率${f3(fd.fpct)}` : '記録なし', `${kvTable(FLD_M, fd)}<h3 class="dh3">守備位置別</h3>${posTbl}${myErrs.length ? `<h3 class="dh3">失策・Fielder’s Choice</h3><div class="small">${myErrs.length}件（集計の「失策の内訳」で種類と状況を見られます）</div>` : ''}`, false)}
        ${pt.outs ? A.fsec('投手', `${pt.G}登板・防御率${fmt2(pt.era)}`, `${tiles([['防御率', fmt2(pt.era)], ['WHIP', fmt2(pt.whip)], ['奪三振', pt.SO], ['投球回', PIT_M[6][2](pt.outs / 3)]])}${kvTable(PIT_M, pt)}`, false) : ''}
        ${fd.COUTS ? A.fsec('捕手', `盗塁阻止率${f3(fd.cs)}`, kvTable(CAT_M, fd), false) : ''}
        </div>
        <div class="small muted">打席ごとに記録した試合が対象です。${m === 'one' ? `${esc(y)}年` : '全期間'}${cat ? '・' + esc(A.catLabel(cat)) : ''}の成績です。</div>`;
      return { html, on };
    },
  };

  // ---------- 試合の選び方（集計・分析・レポートで共通） ----------
  // cat は、区分の名前（例 "公式戦"）か、"@" から始まる条件 {k:[区分], x:[除く大会], a:1（A級の大会だけ）}
  const parseCat = (cat) => {
    const c = String(cat || '');
    if (!c) return { k: [], x: [], a: 0 };
    if (c[0] !== '@') return { k: [c], x: [], a: 0 };
    try { const o = JSON.parse(c.slice(1)) || {}; return { k: o.k || [], x: o.x || [], a: o.a ? 1 : 0 }; } catch (e) { return { k: [], x: [], a: 0 }; }
  };
  const catOf = (o) => (!o.k.length && !o.x.length && !o.a ? '' : o.k.length === 1 && !o.x.length && !o.a ? o.k[0] : `@${JSON.stringify({ k: o.k, x: o.x, a: o.a || undefined })}`);
  A.aClassSet = () => new Set(String(A.setting('a_class_tournaments', '') || '').split('\n').map((x) => x.trim()).filter(Boolean));
  const tnOf = (g) => String(g.tournament || '').trim();
  A.gameMatch = (g, cat) => {
    const o = parseCat(cat);
    if (o.k.length && !o.k.includes(g.category)) return false;
    if (o.a && !A.aClassSet().has(tnOf(g))) return false;
    if (o.x.length && o.x.includes(tnOf(g) || '（大会名なし）')) return false;
    return true;
  };
  A.catLabel = (cat) => {
    const o = parseCat(cat);
    if (!o.k.length && !o.x.length && !o.a) return '';
    const parts = [];
    parts.push(o.a ? 'A級戦' : o.k.length ? o.k.join('・') : 'すべての区分');
    if (o.a && o.k.length) parts[0] = `A級戦（${o.k.join('・')}）`;
    if (o.x.length) parts.push(`${o.x.join('・')}を除く`);
    return parts.join('、');
  };
  A.catShort = (cat) => A.catLabel(cat).replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
  // 試合を選ぶシート。onApply(cat) で選んだ条件を返す
  A.gameFilterSheet = (cat, onApply, y) => {
    const st = parseCat(cat);
    const own = A.ownTeam();
    const [yf, yt] = String(y || '').includes('~') ? String(y).split('~') : [null, null];
    const inY = (d) => (yf != null ? (!yf || d >= yf) && (!yt || d <= yt) : !y || d.startsWith(y));
    const mine = A.S.games.filter((g) => own && (g.our_team_id === own.id || g.opp_team_id === own.id) && inY(String(g.date || '')));
    const perLab = !y ? '全期間' : yf != null ? `${yf || 'はじめ'}〜${yt || '今'}` : `${y}年`;
    const tns = () => { const m = new Map(); for (const g of mine) { if (st.k.length && !st.k.includes(g.category)) continue; const t = tnOf(g) || '（大会名なし）'; m.set(t, (m.get(t) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const allT = () => { const m = new Map(); for (const g of mine) { const t = tnOf(g); if (t) m.set(t, (m.get(t) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    let aEdit = false;
    const cnt = () => mine.filter((g) => A.gameMatch(g, catOf(st))).length;
    const draw = () => {
      const aset = A.aClassSet();
      return `<h2>集計する試合</h2>
      <label class="f">よく使う選び方</label>
      <div class="chips">${[['all', 'すべての試合'], ['off', '公式戦のみ'], ['aclass', 'A級戦のみ'], ['open', 'オープン戦のみ']].map(([k, l]) => `<button type="button" data-act="gfPre" data-v="${k}">${l}</button>`).join('')}</div>
      <label class="f">区分（複数選べます）</label>
      <div class="chips">${A.GAME_CATS.map((c) => `<button type="button" class="${st.k.includes(c) ? 'on' : ''}" data-act="gfCat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="tiny muted">何も選ばないと、すべての区分です。</div>
      <label class="f"><input type="checkbox" data-chg="gfA" ${st.a ? 'checked' : ''}> A級の大会だけにする</label>
      ${st.a && !aset.size ? '<div class="small" style="color:var(--danger,#c0392b)">A級の大会がまだ決まっていません。下の「A級の大会を決める」から選んでください。</div>' : ''}
      <label class="f">大会（チェックを外した大会は除きます。数は${esc(perLab)}の試合数）</label>
      <div class="gfl">${tns().map(([t, n]) => `<label class="gfi"><input type="checkbox" data-chg="gfT" data-v="${esc(t)}" ${st.x.includes(t) ? '' : 'checked'}><span>${esc(t)}</span>${aset.has(t) ? '<span class="gfa">A級</span>' : ''}<span class="tiny muted">${n}試合</span></label>`).join('') || '<div class="small muted">大会の試合がありません</div>'}</div>
      <button type="button" class="sm" data-act="gfAEdit" style="margin-top:8px">A級の大会を決める</button>
      ${aEdit ? `<div class="card" style="margin-top:6px"><div class="small muted">A級に入れる大会にチェックをつけてください。チームの設定として保存され、みんなの「A級戦のみ」に使われます。</div><div class="gfl">${allT().map(([t, n]) => `<label class="gfi"><input type="checkbox" data-chg="gfAT" data-v="${esc(t)}" ${aset.has(t) ? 'checked' : ''}><span>${esc(t)}</span><span class="tiny muted">${n}試合</span></label>`).join('')}</div></div>` : ''}
      <div class="small" style="margin-top:10px">選んでいる試合：<b>${cnt()}試合</b>（${esc(perLab)}・${esc(A.catLabel(catOf(st)) || 'すべての試合')}）</div>
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="gfOk">この条件で集計</button></div>`;
    };
    const re = () => { const b = document.getElementById('sheet-body'); if (b) { const y0 = b.scrollTop; b.innerHTML = draw(); b.scrollTop = y0; } };
    A.sheet(draw(), {
      close: A.closeSheet,
      gfPre: (el) => {
        const v = el.dataset.v;
        if (v === 'all') { st.k = []; st.x = []; st.a = 0; }
        if (v === 'off') { st.k = ['公式戦']; st.x = []; st.a = 0; }
        if (v === 'open') { st.k = ['オープン戦']; st.x = []; st.a = 0; }
        if (v === 'aclass') { st.k = []; st.x = []; st.a = 1; }
        re();
      },
      gfCat: (el) => { const v = el.dataset.v; st.k = st.k.includes(v) ? st.k.filter((x) => x !== v) : [...st.k, v]; re(); },
      gfA: (el) => { st.a = el.checked ? 1 : 0; re(); },
      gfT: (el) => { const v = el.dataset.v; st.x = el.checked ? st.x.filter((x) => x !== v) : [...new Set([...st.x, v])]; re(); },
      gfAEdit: () => { aEdit = !aEdit; re(); },
      gfAT: async (el) => {
        const set = A.aClassSet(); if (el.checked) set.add(el.dataset.v); else set.delete(el.dataset.v);
        await A.api('/api/settings', { body: { a_class_tournaments: [...set].join('\n') } }); await A.load(); re();
      },
      gfOk: () => { A.closeSheet(); onApply(catOf(st)); },
    });
  };
  // 期間と試合の選び方（集計・打撃分析で共通）
  A.filterSel = (y, cat) => {
    const years = [...new Set(A.S.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
    const lab = A.catLabel(cat);
    return `<div class="fsel"><label><span class="tiny muted">期間</span><select data-chg="fy"><option value="">全期間</option>${years.map((x) => `<option value="${x}" ${y === x ? 'selected' : ''}>${x}年</option>`).join('')}</select></label>
      <label><span class="tiny muted">試合</span><button type="button" class="gfbtn" data-act="gfOpen" data-v="${esc(cat)}">${A.icon('list')}<span>${esc(lab || 'すべての試合')}</span></button></label></div>`;
  };
  // ---------- 場面の一覧：集計の数字 → 試合ごと → 場面ごと（スコアの該当プレーへ） ----------
  let scnReg = {}, scnN = 0, allRowsMemo = {};
  A.scnReset = () => { scnReg = {}; scnN = 0; allRowsMemo = {}; };
  // 押せる数字にする属性。fn は [{g,row}] を返す（押したときに計算する）
  const scn = (title, fn) => { const k = 's' + ++scnN; scnReg[k] = { title, fn }; return `data-act="scn" data-k="${k}"`; };
  A.scn = scn;
  // 押せるセル（0のときは押せない）
  const tdS = (v, title, fn, bold) => (Number(v) > 0 ? `<td class="tap" ${scn(title, fn)}>${bold ? `<b>${v}</b>` : v}</td>` : `<td>${bold ? `<b>${v}</b>` : v}</td>`);
  A.tdS = tdS;
  // 期間・区分の試合のすべての行（両チーム・打席と走者のプレー）
  const allRows = (y, cat) => {
    const key = `${y}|${cat}`;
    if (allRowsMemo[key]) return allRowsMemo[key];
    const out = [];
    for (const g of A.seasonAgg(y, cat).games) for (const row of A.gameLine(g).r.rows) if (row.play.kind === 'pa' || row.play.kind === 'runner') out.push({ g, row });
    return (allRowsMemo[key] = out);
  };
  const destOf = (row) => E.parseJson(row.play.runners, {}) || {};
  const onBase = (row, pid) => ['1', '2', '3'].filter((b) => { const x = row.basesBefore && (row.basesBefore[b] || row.basesBefore[Number(b)]); return x && x.player_id === pid; });
  const isPA = (row) => row.play.kind === 'pa';
  const isRun = (row, code) => row.play.kind === 'runner' && row.play.result === code;
  const defOf = (row) => E.RESULTS[row.play.result] || {};
  const bOf = (row) => (row.batter && row.batter.player_id) || '';
  // 打者・走者の記録 → その記録になった場面
  const BAT_F = {
    PA: (r, p) => isPA(r) && bOf(r) === p,
    AB: (r, p) => isPA(r) && bOf(r) === p && defOf(r).ab,
    H: (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit,
    S1: (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit === 1,
    '2B': (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit === 2,
    '3B': (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit === 3,
    HR: (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit === 4,
    RBI: (r, p) => isPA(r) && bOf(r) === p && r.rbi > 0,
    BB: (r, p) => isPA(r) && bOf(r) === p && defOf(r).bb,
    HBP: (r, p) => isPA(r) && bOf(r) === p && defOf(r).hbp,
    SO: (r, p) => isPA(r) && bOf(r) === p && defOf(r).so,
    SH: (r, p) => isPA(r) && bOf(r) === p && defOf(r).sh,
    SF: (r, p) => isPA(r) && bOf(r) === p && defOf(r).sf,
    GDP: (r, p) => isPA(r) && bOf(r) === p && r.play.result === 'DP',
    R: (r, p) => (r.scorers || []).some((x) => x && x.player_id === p),
    SB: (r, p) => isRun(r, 'SB') && onBase(r, p).some((b) => { const d = destOf(r)[b]; return d && d !== 'O' && d !== '-'; }),
    CS: (r, p) => (isRun(r, 'SB') || isRun(r, 'CS')) && onBase(r, p).some((b) => destOf(r)[b] === 'O'),
    RPA: (r, p) => isPA(r) && bOf(r) === p && ['2', '3', 2, 3].some((b) => r.basesBefore && r.basesBefore[b]),
    RH: (r, p) => isPA(r) && bOf(r) === p && defOf(r).hit && ['2', '3', 2, 3].some((b) => r.basesBefore && r.basesBefore[b]),
  };
  // 投手・捕手の記録 → 場面
  const PIT_F = {
    BF: (r, p) => isPA(r) && r.pitcherId === p,
    AB: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).ab,
    H: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).hit,
    H2: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).hit === 2,
    H3: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).hit === 3,
    HR: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).hit === 4,
    BB: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).bb,
    HBP: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).hbp,
    SO: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).so,
    SH: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).sh,
    SF: (r, p) => isPA(r) && r.pitcherId === p && defOf(r).sf,
    WP: (r, p) => r.pitcherId === p && (isRun(r, 'WP') || r.extra === 'WP'),
    BK: (r, p) => r.pitcherId === p && isRun(r, 'BK'),
    R: (r, p) => (r.scorers || []).some((x) => x && (x.rp || r.pitcherId) === p),
    SBA: (r, p) => r.pitcherId === p && (isRun(r, 'SB') || isRun(r, 'CS')) && Object.entries(destOf(r)).some(([b, d]) => ['1', '2', '3'].includes(b) && d && d !== 'O' && d !== '-'),
    CSO: (r, p) => r.pitcherId === p && (isRun(r, 'SB') || isRun(r, 'CS')) && Object.entries(destOf(r)).some(([b, d]) => ['1', '2', '3'].includes(b) && d === 'O'),
    PB: (r, p) => r.catcherId === p && (isRun(r, 'PB') || r.extra === 'PB'),
    CSBA: (r, p) => r.catcherId === p && (isRun(r, 'SB') || isRun(r, 'CS')) && Object.entries(destOf(r)).some(([b, d]) => ['1', '2', '3'].includes(b) && d && d !== 'O' && d !== '-'),
    CCSO: (r, p) => r.catcherId === p && (isRun(r, 'SB') || isRun(r, 'CS')) && Object.entries(destOf(r)).some(([b, d]) => ['1', '2', '3'].includes(b) && d === 'O'),
  };
  // pid がないときはチーム全体（自チームの選手のだれかが当てはまる場面）
  const ownSet = () => { const id = A.ownTeam().id; return new Set(A.S.players.filter((x) => x.team_id === id).map((x) => x.id)); };
  const batScenes = (pid, f, y, cat) => {
    if (pid) return allRows(y, cat).filter((x) => BAT_F[f](x.row, pid));
    const own = ownSet();
    return allRows(y, cat).filter(({ row }) => [bOf(row), ...(row.scorers || []).map((x) => x && x.player_id), ...['1', '2', '3'].map((b) => row.basesBefore && row.basesBefore[b] && row.basesBefore[b].player_id)].some((id) => id && own.has(id) && BAT_F[f](row, id)));
  };
  const pitScenes = (pid, f, y, cat) => {
    if (pid) return allRows(y, cat).filter((x) => PIT_F[f](x.row, pid));
    const own = ownSet();
    return allRows(y, cat).filter(({ row }) => [row.pitcherId, row.catcherId, ...(row.scorers || []).map((x) => x && x.rp)].some((id) => id && own.has(id) && PIT_F[f](row, id)));
  };
  // ラベル → 記録の種類（公式記録の表を押せるようにする）
  const BAT_KEY = { 打席: 'PA', 打数: 'AB', 安打: 'H', 二塁打: '2B', 三塁打: '3B', 本塁打: 'HR', 打点: 'RBI', 四球: 'BB', 死球: 'HBP', 三振: 'SO', 犠打: 'SH', 犠飛: 'SF', 併殺打: 'GDP', 得点: 'R', 盗塁: 'SB', 盗塁刺: 'CS' };
  const kvTableS = (M, x, who, sceneOf) => `<div class="pkv">${M.map(([l, g, f]) => { const v = g(x); const k = BAT_KEY[l]; return k && Number(v) > 0 ? `<div class="tap" ${scn(`${who}：${l}`, () => sceneOf(k))}><span>${l}</span><b>${f(v)}</b></div>` : `<div><span>${l}</span><b>${f(v)}</b></div>`; }).join('')}</div>`;
  // 失策の記録（errLog）→ 場面
  const errScenes = (list) => list.map((e) => { const row = A.gameLine(e.g).r.rows.find((r) => r.play.id === e.playId); return row ? { g: e.g, row } : null; }).filter(Boolean);
  A.batScenes = batScenes; A.pitScenes = pitScenes;
  const BASE_JP3 = ['', '一', '二', '三'];
  const basesText = (b) => { const on = [1, 2, 3].filter((n) => b && (b[n] || b[String(n)])); return on.length === 3 ? '満塁' : on.length ? on.map((n) => BASE_JP3[n]).join('・') + '塁' : '走者なし'; };
  const oppName = (g) => A.teamName(g.our_team_id === A.ownTeam().id ? g.opp_team_id : g.our_team_id);
  // 結果の札：主な結果と、同時に起きた失策・暴投・捕逸（灰色）を分けて出す（スコア入力の表示と同じ）
  const tagSplit = (p, tone) => { const x = E.labelParts(p); return `<span class="tagr r-${tone}">${esc(x.main || '')}</span>${x.extra ? x.extra.split('・').map((t) => `<span class="tagr r-etc">${esc(t)}</span>`).join('') : ''}`; };
  A.tagSplit = tagSplit;
  const resTone = (p) => (p.kind !== 'pa' ? 'run' : ['1B', '2B', '3B', 'HR'].includes(p.result) ? 'hit' : ['BB', 'IBB', 'HBP'].includes(p.result) ? 'walk' : ['SF', 'SH'].includes(p.result) ? 'sac' : 'out');
  const pitchesText = (s) => String(s || '').replace(/[^BCSFX]/g, '').split('').map((c) => ({ B: 'ボ', C: '見', S: '空', F: 'フ', X: '打' }[c])).join('');
  // 場面の一覧（試合ごとにまとめ、場面を押すとスコアのそのプレーへ）
  A.sceneSheet = (title, list) => {
    const seen = new Set();
    const items = list.filter((x) => { const k = x.row.play.id; if (seen.has(k)) return false; seen.add(k); return true; });
    const byG = new Map();
    for (const x of items) { if (!byG.has(x.g.id)) byG.set(x.g.id, { g: x.g, rows: [] }); byG.get(x.g.id).rows.push(x.row); }
    const games = [...byG.values()].sort((a, b) => (b.g.date + (b.g.start_time || '')).localeCompare(a.g.date + (a.g.start_time || '')));
    const sceneHtml = (g, row) => {
      const p = row.play;
      const who = p.kind === 'pa' ? `${row.batter && row.batter.slot ? esc(row.batter.slot) + '番 ' : ''}<b>${esc(pnm(bOf(row)))}</b>` : '<span class="muted">走者のプレー</span>';
      const href = g.status === 'final' ? `#/gamelog/${esc(g.id)}?play=${esc(p.id)}` : `#/game/${esc(g.id)}`;
      const sub = [`${row.outsBefore}アウト・${basesText(row.basesBefore)}`];
      if (row.pitcherId && A.P[row.pitcherId]) sub.push(`投手 ${esc(A.P[row.pitcherId].name)}`);
      if (p.kind === 'pa' && p.pitches) sub.push('投球 ' + pitchesText(p.pitches));
      const runners = (row.scorers || []).filter(Boolean).map((x) => esc(pnm(x.player_id))).join('・');
      return `<a class="scni" href="${href}" data-act="scngo"><span class="scnin">${row.inning}回${row.half === 'top' ? '表' : '裏'}</span>
        <div class="scnim"><div>${who}　${tagSplit(p, resTone(p))}${row.runs ? `　<b class="st-no">${row.runs}点</b>` : ''}</div>
        <div class="tiny muted">${sub.join('　')}${runners ? `　生還：${runners}` : ''}</div></div><span class="scnig">›</span></a>`;
    };
    const body = games.map(({ g, rows }) => `<details class="scg" ${games.length <= 2 ? 'open' : ''}><summary><span class="scgd">${esc(A.fmtDate(g.date))}</span><span class="scgo">vs ${esc(oppName(g))}</span><span class="sp"></span><b class="scgn">${rows.length}</b></summary>
      <div class="scgl">${rows.sort((a, b) => Number(a.play.seq) - Number(b.play.seq)).map((row) => sceneHtml(g, row)).join('')}</div>
      <a class="small scgg" href="#/game/${esc(g.id)}" data-act="scngo">この試合を見る ›</a></details>`).join('');
    A.sheet(`<h2>${esc(title)}</h2>
      <div class="small muted">${items.length}場面・${games.length}試合。試合を開くと場面が並びます。場面を押すと、スコア（試合の経過）のそのプレーに移ります。</div>
      <div class="scgs">${body || '<div class="small muted">記録なし</div>'}</div>
      <div class="actions"><button data-act="close">閉じる</button></div>`, { close: () => A.closeSheet(), scngo: (el) => { A.closeSheet(); A.go(el.getAttribute('href')); } });
  };
  A.scnOn = { scn: (el) => { const s = scnReg[el.dataset.k]; if (s) A.sceneSheet(s.title, s.fn()); } };

  // ---------- 集計の項目（アイコンボタン）：押した項目の中身を下に出す ----------
  A.itemGrid = (items, sel) => {
    items = items.filter(Boolean);
    if (!items.length) return '<div class="card muted">記録がありません</div>';
    const cur = items.find((x) => x.k === sel) || items[0];
    const body = typeof cur.body === 'function' ? cur.body() : cur.body;
    return `<div class="igrid">${items.map((it) => `<button type="button" class="ibtn ${it === cur ? 'on' : ''}" data-act="isel" data-v="${esc(it.k)}">${A.icon(it.ic)}<b>${esc(it.l)}</b><small>${esc(it.sum || '')}</small></button>`).join('')}</div>
      <div class="card isec" id="isec"><h3 class="ish">${A.icon(cur.ic)}<span>${esc(cur.l)}</span></h3>${body}</div>`;
  };
  A.iselOn = {
    isel: (el) => {
      const [p, q = ''] = location.hash.split('?');
      const u = new URLSearchParams(q);
      u.set('s', el.dataset.v);
      const y0 = scrollY;
      history.replaceState(null, '', `${p}?${u}`);
      A.render();
      scrollTo(0, y0);
    },
  };
  A.views.stats = {
    tab: 'more',
    render(r) {
      const own = A.ownTeam();
      if (!own) return '<div class="card">自チームを登録してください</div>';
      const y = r.q.has('y') ? r.q.get('y') : A.curSeason();
      const cat = r.q.get('c') || '';
      const tab = r.q.get('t') || 'rec';
      const sel = r.q.get('s') || '';
      A.scnReset();
      const years = [...new Set(A.S.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
      const ag = A.seasonAgg(y, cat);
      const pp0 = r.q.get('p') || '';
      const pitchers = Object.entries(ag.pit).sort((a, b) => (b[1].outs || 0) - (a[1].outs || 0)).map(([k]) => k);
      const pp = pitchers.includes(pp0) ? pp0 : '';
      const fielders = Object.keys(ag.fpos).sort((a, b) => Object.values(ag.fpos[b]).reduce((t, x) => t + (x.OUTS || 0), 0) - Object.values(ag.fpos[a]).reduce((t, x) => t + (x.OUTS || 0), 0));
      const fpid = fielders.includes(pp0) ? pp0 : '';
      const curSel = tab === 'ana' || tab === 'run' ? (A.S.players.some((x) => x.id === pp0) ? pp0 : '') : tab === 'fld' ? fpid : pp;
      const qs = (o) => { const pv = o.t && o.t !== tab ? (o.p || '') : (o.p ?? curSel); const sv = o.t && o.t !== tab ? '' : sel; return `#/stats?y=${encodeURIComponent(o.y ?? y)}&c=${encodeURIComponent(o.c ?? cat)}&t=${o.t ?? tab}${pv ? `&p=${encodeURIComponent(pv)}` : ''}${sv ? `&s=${encodeURIComponent(sv)}` : ''}`; };
      const batters = Object.entries(ag.bat).filter(([, b]) => (b.PA || 0) > 0).sort((a, b) => (b[1].PA || 0) - (a[1].PA || 0)).map(([k]) => k);
      const bp = batters.includes(pp0) ? pp0 : '';
      const batSel = `<div class="fsel"><label><span class="tiny muted">選手</span><select data-chg="fp"><option value="">チーム全体</option>${batters.map((k) => `<option value="${esc(k)}" ${bp === k ? 'selected' : ''}>${esc(A.numberOf(k) || '-')} ${esc(A.P[k].name)}</option>`).join('')}</select></label></div>`;
      const fldSel = `<div class="fsel"><label><span class="tiny muted">選手</span><select data-chg="fp"><option value="">チーム全体</option>${fielders.map((k) => `<option value="${esc(k)}" ${fpid === k ? 'selected' : ''}>${esc(A.numberOf(k) || '-')} ${esc(A.P[k].name)}</option>`).join('')}</select></label></div>`;
      const pitSel = `<div class="fsel"><label><span class="tiny muted">投手</span><select data-chg="fp"><option value="">チーム全体</option>${pitchers.map((k) => `<option value="${esc(k)}" ${pp === k ? 'selected' : ''}>${esc(A.P[k].name)}</option>`).join('')}</select></label></div>`;
      const name = (pid) => `<a href="#/pstats/${esc(pid)}?m=${y ? 'one' : 'all'}&y=${encodeURIComponent(y)}&c=${encodeURIComponent(cat)}">${esc(A.P[pid].name)}</a>`;
      const num = (pid) => esc(A.numberOf(pid) || '');
      let body = '';
      if (tab === 'rec') {
        const B = Object.entries(ag.bat).sort((a, b) => (b[1].PA || 0) - (a[1].PA || 0));
        const brow = ([pid, s]) => {
          const obp = (s.AB + s.BB + s.HBP + s.SF) ? (s.H + s.BB + s.HBP) / (s.AB + s.BB + s.HBP + s.SF) : null;
          const avg = s.AB ? s.H / s.AB : null, slg = s.AB ? s.TB / s.AB : null;
          const f3 = (v) => (v == null ? '-' : v.toFixed(3).replace(/^0/, ''));
          const nm = A.P[pid].name;
          const c = (f, v, l, bold) => tdS(v, `${nm}：${l}`, () => batScenes(pid, f, y, cat), bold);
          return `<tr><td class="l">${name(pid)}</td><td>${handOf(A.P[pid], 'bat')}</td><td>${num(pid)}</td><td>${s.G}</td>${c('PA', s.PA, '打席')}${c('AB', s.AB, '打数')}${c('R', s.R, '得点')}${c('H', s.H, '安打', 1)}${c('S1', s.H - s['2B'] - s['3B'] - s.HR, '単打')}${c('2B', s['2B'], '二塁打')}${c('3B', s['3B'], '三塁打')}${c('HR', s.HR, '本塁打')}<td>${s.TB}</td>${c('RBI', s.RBI, '打点')}
            ${c('SB', s.SB, '盗塁')}${c('CS', s.CS || 0, '盗塁刺')}${c('SH', s.SH, '犠打')}${c('SF', s.SF, '犠飛')}${c('BB', s.BB, '四球')}${c('HBP', s.HBP, '死球')}${c('SO', s.SO, '三振')}${c('GDP', s.GDP || 0, '併殺打')}<td>${s.LOB || 0}</td>
            <td><b>${f3(avg)}</b></td><td>${f3(obp)}</td><td>${rate3(s.BB, s.SO)}</td><td>${f3(slg)}</td><td><b>${obp == null || slg == null ? '-' : f3(obp + slg)}</b></td><td>${avg == null ? '-' : f3(slg - avg)}</td><td>${avg == null || obp == null ? '-' : f3(obp - avg)}</td><td>${rate3(s.SO, s.PA)}</td><td>${rate3(s.SB, s.SB + (s.CS || 0))}</td>${c('RPA', s.RPA || 0, '得点圏の打席')}<td>${s.RAB || 0}</td>${c('RH', s.RH || 0, '得点圏の安打')}<td>${s.RRBI || 0}</td><td><b>${rate3(s.RH || 0, s.RAB || 0)}</b></td><td>${rate3(s.RRP || 0, s.RPA || 0)}</td></tr>`;
        };
        const Pt = Object.entries(ag.pit).sort((a, b) => (b[1].outs || 0) - (a[1].outs || 0));
        const prow = ([pid, s]) => { const ip = s.outs / 3; const r9 = (v) => (ip ? ((v * 9) / ip).toFixed(2) : '-');
          const nm = A.P[pid].name;
          const c = (f, v, l) => tdS(v, `${nm}：${l}`, () => pitScenes(pid, f, y, cat));
          return `<tr><td class="l">${name(pid)}</td><td>${handOf(A.P[pid], 'pit')}</td><td>${num(pid)}</td><td>${s.G}</td><td><b>${ipText(s.outs)}</b></td>${c('BF', s.BF, '対打者')}${c('AB', s.AB || 0, '対打数')}<td>${s.NP}</td><td>${s.STR}</td><td>${s.FL || 0}</td><td>${s.BL || 0}</td><td>${Math.max(0, (s.AB || 0) - s.H - s.SO)}</td>
            ${c('H', s.H, '被安打')}<td>${s.H - (s.H2 || 0) - (s.H3 || 0) - s.HR}</td>${c('H2', s.H2 || 0, '被二塁打')}${c('H3', s.H3 || 0, '被三塁打')}${c('HR', s.HR, '被本塁打')}${c('SH', s.SH || 0, '被犠打')}${c('SF', s.SF || 0, '被犠飛')}${c('BB', s.BB, '与四球')}${c('HBP', s.HBP, '与死球')}${c('SO', s.SO, '奪三振')}${c('WP', s.WP || 0, '暴投')}${c('BK', s.BK || 0, 'ボーク')}${c('R', s.R, '失点')}<td>${s.ER || 0}</td>
            <td><b>${r9(s.ER || 0)}</b></td><td>${ip ? ((s.H + s.BB) / ip).toFixed(2) : '-'}</td><td>${rate2(s.SO, s.BB)}</td><td>${rate3(s.STR, s.NP)}</td><td>${r9(s.SO)}</td><td>${r9(s.BB + s.HBP)}</td>${c('SBA', s.SBA || 0, '許盗塁')}${c('CSO', s.CSO || 0, '盗塁刺')}</tr>`; };
        const C = Object.entries(ag.fld).filter(([, s]) => s.COUTS || s.PB || s.SBA || s.CSO).sort((a, b) => b[1].COUTS - a[1].COUTS);
        const crow = ([pid, s]) => { const nm = A.P[pid].name; const c = (f, v, l) => tdS(v, `${nm}：${l}（捕手）`, () => pitScenes(pid, f, y, cat));
          return `<tr><td class="l">${name(pid)}</td><td>${num(pid)}</td><td><b>${ipText(s.COUTS)}</b></td>${c('PB', s.PB, '捕逸')}<td>${s.INT || 0}</td>${c('CSBA', s.SBA, '許盗塁')}${c('CCSO', s.CSO, '盗塁刺')}<td>${rate3(s.CSO, s.SBA + s.CSO)}</td></tr>`; };
        const F0 = { PO: 0, A: 0, E: 0, ET: 0, EC: 0, EJ: 0, DP: 0, FC: 0, G: 0 };
        const F = [...new Set([...Object.keys(ag.fld), ...Object.keys(ag.fpos)])].map((pid) => [pid, { ...F0, ...(ag.fld[pid] || {}) }]).filter(([pid, s]) => s.PO || s.A || s.E || s.DP || s.FC || ag.fpos[pid]).sort((a, b) => (b[1].PO + b[1].A) - (a[1].PO + a[1].A));
        body = A.itemGrid([
          { k: 'bat', l: '打撃成績', ic: 'bat', sum: `${B.length}人`, body: () => tbl(['選手', '打', '背番号', '試合', '打席', '打数', '得点', '安打', '単打', '二塁打', '三塁打', '本塁打', '塁打', '打点', '盗塁', '盗塁刺', '犠打', '犠飛', '四球', '死球', '三振', '併殺打', '残塁', '打率', '出塁率', 'BB/K', '長打率', 'OPS', 'IsoP', 'IsoD', 'K%', '盗塁成功率', '得点圏<br>打席', '得点圏<br>打数', '得点圏<br>安打', '得点圏<br>打点', '得点圏<br>打率', '得点圏<br>打点率'], B.map(brow).join(''), '打席ごとの記録がある試合が対象です') },
          { k: 'pit', l: '投手成績', ic: 'ball', sum: `${Pt.length}人`, body: () => tbl(['投手', '投', '背番号', '登板', '投球回', '対打者', '対打数', '投球数', 'ストライク', 'ファウル', 'ボール', '凡打（失策含）', '被安打', '被単打', '被二塁打', '被三塁打', '被本塁打', '被犠打', '被犠飛', '与四球', '与死球', '奪三振', '暴投', 'ボーク', '失点', '自責点', '防御率', 'WHIP', 'K/BB', 'ストライク率', '奪三振率', '与四死球率', '許盗塁', '盗塁刺'], Pt.map(prow).join(''), '記録なし') },
          { k: 'cat', l: '捕手成績', ic: 'mask', sum: `${C.length}人`, body: () => tbl(['捕手', '背番号', '捕手回数', '捕逸', '打撃妨害', '許盗塁', '盗塁刺', '盗塁阻止率'], C.map(crow).join(''), '記録なし') },
          { k: 'fld', l: '守備成績', ic: 'glove', sum: `${F.length}人`, body: () => A.fldBody(ag, y, cat, r.q) },
          { k: 'err', l: '失策の内訳', ic: 'pie', sum: `${ag.errs.filter((x) => x.cat !== 'fc').length}個${ag.errs.some((x) => x.cat === 'fc') ? `・FC${ag.errs.filter((x) => x.cat === 'fc').length}` : ''}`, body: () => errBreakdown(ag) },
          { k: 'rank', l: 'ランキング', ic: 'goal', sum: '項目ごとの上位5人', body: () => (A.rankingHtml ? A.rankingHtml(y, cat) : '') },
        ], sel) + `<div class="small muted">数字に下線があるものは、押すとその記録になった場面（試合ごと）を一覧で見られます。防御率・奪三振率・与四死球率は9回あたり。自責点は、失策・打撃妨害で出塁した走者の得点を除いた簡易計算です。残塁は、3アウト目の打者のときに塁に残った走者の数です。選手名を押すと、その選手の成績（走攻守・投手、シーズンの比較）を表示します。</div>`;
      } else if (tab === 'pit') body = A.itemGrid(A.pitItems(pp, y, cat), sel);
      else if (tab === 'fld') body = A.itemGrid(A.fldItems(fpid, y, cat), sel);
      else if (tab === 'run') body = A.itemGrid(A.runItems(bp, y, cat), sel);
      else body = A.itemGrid([...A.batItems(bp, y, cat), ...A.anaItems(bp || null, y, cat), A.batGamesItem(bp, y, cat)], sel);
      return {
        html: `<div class="row rp-head"><h1>集計：${esc(own.name)}</h1><span class="sp"></span><button class="btn sm rpbtn" data-act="rpOpen">${A.icon('doc')}レポートを出力</button></div>
          <div class="seg seg5" style="margin-bottom:8px">${[['rec', '全体成績'], ['ana', '打撃分析'], ['pit', '投手分析'], ['fld', '守備分析'], ['run', '走塁分析']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="go" data-v="${esc(qs({ t: k }))}">${l}</button>`).join('')}</div>
          ${A.filterSel(y, cat)}
          ${tab === 'pit' ? pitSel : tab === 'ana' || tab === 'run' ? batSel : tab === 'fld' ? fldSel : ''}
          <div class="card recsum">
            <div class="rsg r4"><div><b>${ag.games.length}</b><span>試合</span></div><div class="rw"><b>${ag.w}</b><span>勝</span></div><div class="rl"><b>${ag.l}</b><span>敗</span></div><div class="rd"><b>${ag.d}</b><span>分</span></div></div>
            ${ag.w + ag.l + ag.d ? `<div class="rbar">${ag.w ? `<i class="rw" style="flex:${ag.w}"></i>` : ''}${ag.l ? `<i class="rl" style="flex:${ag.l}"></i>` : ''}${ag.d ? `<i class="rd" style="flex:${ag.d}"></i>` : ''}</div>` : ''}
            <div class="rsg r3"><div><b>${ag.w + ag.l ? (ag.w / (ag.w + ag.l)).toFixed(3).replace(/^0/, '') : '-'}</b><span>勝率</span></div><div><b>${ag.rf}</b><span>得点</span></div><div><b>${ag.ra}</b><span>失点</span></div></div>
          </div>
          ${body}`,
        on: { go: (el) => A.go(el.dataset.v), fy: (el) => A.go(qs({ y: el.value })), fc: (el) => A.go(qs({ c: el.value })), gfOpen: (el) => A.gameFilterSheet(el.dataset.v, (c) => A.go(qs({ c })), y), fp: (el) => A.go(qs({ p: el.value })), ...A.analysisOn, ...A.pitchAnalysisOn, ...errOn, ...A.scnOn, ...A.iselOn, ...A.fldOn, rpOpen: () => A.reportSheet({ c: cat, ...(y && !String(y).includes('~') ? { y } : {}) }) },
        after(root) { A.stickTable(root); root.querySelectorAll('details.fsec').forEach((d) => d.addEventListener('toggle', () => A.stickTable(root))); },
      };
    },
  };

  // ---------- 打撃分析（打球の地点・方向・状況別・打球の強さ） ----------
  const ana = { f: 'all', sit: 'count' };
  const isHit = (c) => ['1B', '2B', '3B', 'HR'].includes(c);
  const isXbh = (c) => ['2B', '3B', 'HR'].includes(c);
  const DIR_BY_POS = { 5: 'L', 6: 'L', 7: 'L', 1: 'C', 2: 'C', 8: 'C', 3: 'R', 4: 'R', 9: 'R' };
  // 打球の方向（L=左 C=中 R=右）。地点があれば角度、なければ最初に捕った守備位置から
  const dirOf = (p) => {
    if (p.hit_x !== '' && p.hit_x != null && p.hit_y !== '' && p.hit_y != null) {
      const ang = (Math.atan2(Number(p.hit_x) * 300 - 150, 252 - Number(p.hit_y) * 262) * 180) / Math.PI;
      return ang < -15 ? 'L' : ang > 15 ? 'R' : 'C';
    }
    const f = String(p.fielders || '').split('-')[0];
    return DIR_BY_POS[f] || '';
  };
  // 自チームの打席（期間・区分・選手で絞る）
  A.anaRows = (pid, y, cat) => {
    const own = A.ownTeam();
    const out = [];
    for (const g of A.seasonAgg(y, cat).games) {
      const R = A.gameLine(g).r;
      for (const row of R.rows) {
        if (row.play.kind !== 'pa' || !row.batter || !row.batter.player_id) continue;
        const b = A.P[row.batter.player_id];
        if (!b || b.team_id !== own.id || (pid && b.id !== pid)) continue;
        const pt = A.P[row.pitcherId];
        let bh = handOf(b, 'bat');
        const ph = handOf(pt, 'pit');
        if (bh === '両') bh = ph === '左' ? '右' : '左';
        out.push({ g, row, p: row.play, code: row.play.result, def: E.RESULTS[row.play.result] || {}, bid: b.id, bh, ph, slot: row.batter.slot, count: row.count });
      }
    }
    return out;
  };
  const avgOf = (list) => { const ab = list.filter((x) => x.def.ab).length; const h = list.filter((x) => isHit(x.code)).length; return { ab, h, avg: ab ? (h / ab).toFixed(3).replace(/^0/, '') : '-' }; };
  A.analysisHtml = (pid, y, cat, sel) => A.itemGrid(A.anaItems(pid, y, cat), sel);
  A.anaItems = (pid, y, cat) => {
    const rows = A.anaRows(pid, y, cat);
    if (!rows.length) return [];
    const who = pid ? A.P[pid].name : 'チーム';
    const S = (t, list) => scn(`${who}：${t}`, () => list);
    const inPlay = rows.filter((x) => ['1B', '2B', '3B', 'HR', 'GO', 'FO', 'LO', 'DP', 'SH', 'SF', 'E', 'FC'].includes(x.code));
    // 1. 打球の地点
    const loc = inPlay.filter((x) => x.p.hit_x !== '' && x.p.hit_x != null);
    const fl = { all: () => true, hit: (x) => isHit(x.code), out: (x) => !isHit(x.code), xbh: (x) => isXbh(x.code) }[ana.f] || (() => true);
    const marks = loc.filter(fl).map((x) => {
      const cx = Number(x.p.hit_x) * 300, cy = Number(x.p.hit_y) * 262;
      const hit = `<circle cx="${cx}" cy="${cy}" r="9" fill="transparent"/>`;
      const a = `class="tapg" ${S(`${E.shortLabel(x.p)}（${A.fmtDate(x.g.date)}）`, [x])}`;
      if (isXbh(x.code)) return `<g ${a}>${hit}<rect x="${cx - 4.5}" y="${cy - 4.5}" width="9" height="9" transform="rotate(45 ${cx} ${cy})" class="mk-x"><title>${esc(E.shortLabel(x.p))}</title></rect></g>`;
      if (isHit(x.code)) return `<g ${a}>${hit}<circle cx="${cx}" cy="${cy}" r="4.5" class="mk-h"><title>${esc(E.shortLabel(x.p))}</title></circle></g>`;
      return `<g ${a}>${hit}<g class="mk-o"><path d="M${cx - 4} ${cy - 4}L${cx + 4} ${cy + 4}M${cx + 4} ${cy - 4}L${cx - 4} ${cy + 4}"></path><title>${esc(E.shortLabel(x.p))}</title></g></g>`;
    }).join('');
    const nH = loc.filter((x) => isHit(x.code)).length, nX = loc.filter((x) => isXbh(x.code)).length, nHR = loc.filter((x) => x.code === 'HR').length;
    const spray = `<div class="small muted">n=${loc.length}・ヒット${nH}（長打${nX}・本塁打${nHR}）／アウト${loc.length - nH}</div>
      <div class="seg" style="margin:6px 0">${[['all', 'すべて'], ['hit', 'ヒット'], ['out', 'アウト'], ['xbh', '長打']].map(([k, l]) => `<button class="${ana.f === k ? 'on' : ''}" data-act="anaF" data-v="${k}">${l}</button>`).join('')}</div>
      <svg class="field spray" viewBox="${A.SPRAY_VB}">${A.sprayBase(marks)}</svg>
      <div class="small legend"><span><i class="lg-h"></i>ヒット</span><span><i class="lg-o"></i>アウト</span><span><i class="lg-x"></i>長打</span></div>
      <div class="tiny muted">印を押すと、その打球の場面が出ます。</div>
      ${inPlay.length > loc.length ? `<div class="small muted">打球地点が未入力の打球が${inPlay.length - loc.length}本あります（スコア入力で地点をタップすると表示されます）</div>` : ''}`;
    // 2. 方向（引っ張り・センター・流し）
    const withDir = inPlay.map((x) => ({ ...x, d: dirOf(x.p) })).filter((x) => x.d);
    const kind = (x) => (x.d === 'C' ? 'C' : (x.d === 'L') === (x.bh !== '左') ? 'pull' : 'oppo');
    const dsets = [['pull', '引っ張り'], ['C', 'センター'], ['oppo', '流し']].map(([k, l]) => { const lst = withDir.filter((x) => kind(x) === k); return { k, l, n: lst.length, lst, ...avgOf(lst) }; });
    const dirHtml = withDir.length ? `<div class="dirs">${dsets.map((d) => `<div class="dir ${d.n ? 'tap' : ''}" ${d.n ? S(`${d.l}の打球`, d.lst) : ''}><div class="row"><b>${d.l}</b><span class="sp"></span><b>${Math.round((d.n / withDir.length) * 100)}%</b><span class="small muted">　${d.n}本</span></div>
        <div class="dbar"><i style="width:${(d.n / withDir.length) * 100}%"></i></div><div class="small">打率 <b>${d.avg}</b>（${d.h}安打／${d.ab}打数）</div></div>`).join('')}</div>
      <div class="small muted">打者の左右に合わせて計算します（右打者は左方向が引っ張り）。地点がない打球は、最初に捕った守備位置から方向を決めています。</div>` : '<div class="small muted">方向のわかる打球がありません</div>';
    // 3. 状況別
    let sit = '';
    if (ana.sit === 'count') {
      const cell = (b, st) => { const lst = rows.filter((x) => x.count && x.count.b === b && x.count.s === st); const a = avgOf(lst); const v = a.ab ? a.h / a.ab : null; return `<td class="cc${lst.length ? ' tap' : ''}" ${lst.length ? S(`${b}ボール${st}ストライクで終わった打席`, lst) : ''} style="${v == null ? '' : `background:rgba(15,110,90,${0.12 + v * 0.75})`};${v != null && v > 0.45 ? 'color:#fff' : ''}"><b>${a.avg}</b><small>${lst.length}打席</small></td>`; };
      const nCount = rows.filter((x) => x.count).length;
      sit = nCount ? `<table class="cgrid icg"><thead><tr><th class="icl">B＼S</th><th>${A.strikeIc(0)}</th><th>${A.strikeIc(1)}</th><th>${A.strikeIc(2)}</th></tr></thead><tbody>${[0, 1, 2, 3].map((b) => `<tr><th>${A.ballIc(b)}</th>${[0, 1, 2].map((st) => cell(b, st)).join('')}</tr>`).join('')}</tbody></table>
        <div class="small muted">打席が終わったときのカウント別の打率（n=${nCount}打席）。投球を記録した打席が対象です。打席数が少ないうちは決めつけず、記録を重ねて確かめましょう。</div>` : '<div class="small muted">投球（ボール・ストライク）を記録した打席がありません</div>';
    } else if (ana.sit === 'runner') {
      // 走者×アウトの表（カウント別と同じ形）：打席に入ったときの塁とアウトの数
      const onB = (x, b) => { const bs = x.row && x.row.basesBefore; return !!(bs && (bs[b] || bs[String(b)])); };
      const bkey = (x) => [1, 2, 3].filter((b) => onB(x, b)).join('');
      const RUN_G = [['', '走者なし', (x) => bkey(x) === ''], ['1', '一塁', (x) => bkey(x) === '1'], ['2', '二塁', (x) => bkey(x) === '2'], ['3', '三塁', (x) => bkey(x) === '3'], ['12', '一・二塁', (x) => bkey(x) === '12'], ['13', '一・三塁', (x) => bkey(x) === '13'], ['23', '二・三塁', (x) => bkey(x) === '23'], ['123', '満塁', (x) => bkey(x) === '123'], ['any', '走者あり', (x) => bkey(x) !== ''], ['risp', '得点圏', (x) => onB(x, 2) || onB(x, 3)]];
      const oOf = (x) => Number((x.row && x.row.outsBefore) || 0);
      const cell = (l, f, o) => {
        const lst = rows.filter((x) => f(x) && (o == null || oOf(x) === o));
        const a = avgOf(lst); const v = a.ab ? a.h / a.ab : null;
        const bb = lst.filter((x) => x.def.bb || x.def.hbp).length, sf = lst.filter((x) => x.def.sf).length;
        const obp = a.ab + bb + sf ? ((a.h + bb) / (a.ab + bb + sf)).toFixed(3).replace(/^0/, '') : '-';
        return `<td class="cc${lst.length ? ' tap' : ''}" ${lst.length ? S(`${l === '走者なし' ? '走者なし' : `走者${l}`}${o == null ? '' : `・${o}アウト`}の打席`, lst) : ''} style="${v == null ? '' : `background:rgba(15,110,90,${0.12 + v * 0.75})`};${v != null && v > 0.45 ? 'color:#fff' : ''}"><b>${a.avg}</b><small>出塁${obp}</small><small>${lst.length}打席</small></td>`;
      };
      sit = `<div class="ls"><table class="cgrid rgrid icg"><thead><tr><th class="icl">走者＼アウト</th><th>${A.outIc(0)}</th><th>${A.outIc(1)}</th><th>${A.outIc(2)}</th><th>計</th></tr></thead><tbody>${RUN_G.map(([k, l, f]) => `<tr class="${k === 'any' || k === 'risp' ? 'sumr' : ''}"><th>${k === 'any' || k === 'risp' ? l : A.baseIc(k)}</th>${[0, 1, 2].map((o) => cell(l, f, o)).join('')}${cell(l, f, null)}</tr>`).join('')}</tbody></table></div>
        <div class="small muted">打席に入ったときの走者とアウトの数ごとの打率（下は出塁率と打席数）。色が濃いほど打てています。「走者あり」「得点圏（二塁・三塁に走者）」は上の合計です。マスを押すと、その打席の一覧が出ます。</div>`;
    } else {
      // 走者のケース：打席に入ったときの塁の状況
      const onB = (x, b) => { const bs = x.row && x.row.basesBefore; return !!(bs && (bs[b] || bs[String(b)])); };
      const bkey = (x) => [1, 2, 3].filter((b) => onB(x, b)).join('');
      const RUN_G = [['', '走者なし'], ['1', '一塁'], ['2', '二塁'], ['3', '三塁'], ['12', '一・二塁'], ['13', '一・三塁'], ['23', '二・三塁'], ['123', '満塁']];
      const groups = ana.sit === 'hand' ? [['右', '右投手'], ['左', '左投手']].map(([k, l]) => [l, rows.filter((x) => x.ph === k)])
        : ana.sit === 'runner' ? [...RUN_G.map(([k, l]) => [l, rows.filter((x) => bkey(x) === k)]), ['走者あり', rows.filter((x) => bkey(x) !== ''), 'sum'], ['得点圏', rows.filter((x) => onB(x, 2) || onB(x, 3)), 'sum']]
        : Array.from({ length: 9 }, (_, i) => [`${i + 1}番`, rows.filter((x) => String(x.slot) === String(i + 1))]);
      const isRun = ana.sit === 'runner';
      sit = `<div class="ls"><table class="sttb nw"><thead><tr><th class="l">${ana.sit === 'hand' ? '相手投手' : isRun ? '走者' : '打順'}</th><th>打席</th><th>打数</th><th>安打</th><th>本塁打</th><th>四死球</th><th>三振</th>${isRun ? '<th>打点</th>' : ''}<th>打率</th><th>出塁率</th></tr></thead><tbody>${groups.filter(([, l]) => l.length).map(([l, lst, cls]) => { const a = avgOf(lst); const bb = lst.filter((x) => x.def.bb || x.def.hbp).length; const sf = lst.filter((x) => x.def.sf).length; const rbi = lst.reduce((t, x) => t + ((x.row && x.row.rbi) || 0), 0); return `<tr class="tap${cls ? ' sumr' : ''}" ${S(`${isRun ? `走者${l === '走者なし' ? 'なし' : `：${l}`}` : l}の打席`, lst)}><td class="l">${l}</td><td>${lst.length}</td><td>${a.ab}</td><td>${a.h}</td><td>${lst.filter((x) => x.code === 'HR').length}</td><td>${bb}</td><td>${lst.filter((x) => x.def.so).length}</td>${isRun ? `<td>${rbi}</td>` : ''}<td><b>${a.avg}</b></td><td>${a.ab + bb + sf ? ((a.h + bb) / (a.ab + bb + sf)).toFixed(3).replace(/^0/, '') : '-'}</td></tr>`; }).join('') || `<tr><td colspan="${isRun ? 10 : 9}" class="muted">記録なし</td></tr>`}</tbody></table></div>
        ${isRun ? '<div class="small muted">打席に入ったときの塁の状況で分けています。「走者あり」「得点圏（二塁・三塁に走者）」は上の合計です。行を押すと、その打席の一覧が出ます。</div>' : ''}
        ${ana.sit === 'hand' ? '<div class="small muted">相手投手の利き手は、選手登録の「投打」から判定します（相手チームの投手も登録が必要です）。</div>' : ''}`;
    }
    const sitHtml = `<div class="seg" style="margin-bottom:6px">${[['hand', '利き手別'], ['count', 'カウント別'], ['runner', '走者別'], ['order', '打順別']].map(([k, l]) => `<button class="${ana.sit === k ? 'on' : ''}" data-act="anaS" data-v="${k}">${l}</button>`).join('')}</div>${sit}`;
    // 4. 打球の強さ
    const pw = inPlay.filter((x) => x.p.bb_power);
    const Sc = S;
    const SP = pw.filter((x) => x.p.bb_power === 'S');
    const sOut = SP.filter((x) => !isHit(x.code));
    let pwHtml = pw.length ? `<div class="counts"><div><b>${Math.round((SP.length / pw.length) * 100)}%</b><span class="small">強い打球の割合</span></div><div ${sOut.length ? `class="tap" ${S('強い打球のアウト', sOut)}` : ''}><b>${sOut.length}本</b><span class="small">強い打球のアウト（${SP.length ? Math.round((sOut.length / SP.length) * 100) : 0}%）</span></div></div>
      <div class="row small" style="gap:12px;margin-top:6px">${[['S', '強'], ['M', '普'], ['W', '弱']].map(([k, l]) => { const L0 = pw.filter((x) => x.p.bb_power === k); return `<span ${L0.length ? `class="tap" ${Sc(`${l}い打球`, L0)}` : ''}>${l} <b>${L0.length}</b>本</span>`; }).join('')}</div>` : '<div class="small muted">打球の強さを記録した打球がありません（スコア入力で「強さ」を選ぶと集計されます）</div>';
    if (!pid && pw.length) {
      const by = {};
      for (const x of pw) (by[x.bid] = by[x.bid] || []).push(x);
      pwHtml += `<table class="sttb" style="margin-top:8px"><thead><tr><th class="l">打者</th><th>打球</th><th>強い割合</th><th>強いのにアウト</th><th>打率</th></tr></thead><tbody>${Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([bid, l]) => { const s2 = l.filter((x) => x.p.bb_power === 'S'); const r2 = s2.length / l.length; const all = rows.filter((x) => x.bid === bid); return `<tr><td class="l"><a href="#/analysis/${esc(bid)}?y=${encodeURIComponent(y)}&c=${encodeURIComponent(cat)}">${esc(A.P[bid].name)}</a></td>${tdS(l.length, `${A.P[bid].name}：強さを記録した打球`, () => l)}<td style="background:rgba(15,110,90,${0.1 + r2 * 0.6})"><b>${Math.round(r2 * 100)}%</b></td><td>${s2.filter((x) => !isHit(x.code)).length}</td><td>${avgOf(all).avg}</td></tr>`; }).join('')}</tbody></table>`;
    }
    pwHtml += '<div class="small muted">強さは記録する人が見て付けます（打球の速さを測るものではありません）。</div>';
    return [
      { k: 'spray', l: '打球の地点', ic: 'field', sum: `${loc.length}本`, body: spray },
      { k: 'dir', l: '打球の方向', ic: 'compass', sum: withDir.length ? `引っ張り${Math.round((dsets[0].n / withDir.length) * 100)}%` : 'なし', body: dirHtml },
      { k: 'sit', l: '状況別', ic: 'layers', sum: { hand: '利き手別', count: 'カウント別', runner: '走者別', order: '打順別' }[ana.sit], body: sitHtml },
      { k: 'pw', l: '打球の強さ', ic: 'bolt', sum: pw.length ? `強い打球${Math.round((SP.length / pw.length) * 100)}%` : 'なし', body: pwHtml },
      pid ? null : { k: 're24', l: 'ケース別得点率', ic: 'game', sum: '24通り', body: () => re24Html(y, cat) },
    ].filter(Boolean);
  };
  const keepOpen = () => { const o = [...document.querySelectorAll('details.fsec')].map((d) => d.open); setTimeout(() => document.querySelectorAll('details.fsec').forEach((d, i) => { if (o[i] !== undefined) d.open = o[i]; }), 0); };
  A.analysisOn = {
    re24: (el) => re24Sheet(el.dataset.k),
    anaF: (el) => { ana.f = el.dataset.v; keepOpen(); const y0 = scrollY; A.render(); scrollTo(0, y0); },
    anaS: (el) => { ana.sit = el.dataset.v; keepOpen(); const y0 = scrollY; A.render(); scrollTo(0, y0); },
  };
  // 自チームが攻撃／守備した半イニング（表・裏）
  const ourHalf = (g) => { const own = A.ownTeam(); const ourTop = (g.our_team_id === own.id) === (g.our_side === 'top'); return ourTop ? 'top' : 'bottom'; };
  // ---------- イニング別の失点（チーム・投手ごと） ----------
  let innMode = 'team';
  const innRunsHtml = (pid, y, cat) => {
    const own = A.ownTeam();
    const team = {}, teamN = {}, byP = {}, byPN = {}, evT = {}, evP = {};
    let maxInn = 0;
    for (const g of A.seasonAgg(y, cat).games) {
      const R = A.gameLine(g).r;
      const half = ourHalf(g) === 'top' ? 'bottom' : 'top';
      (R.line[half] || []).forEach((v, i) => { if (v === null || v === undefined || v === '') return; const n = i + 1; team[n] = (team[n] || 0) + (Number(v) || 0); teamN[n] = (teamN[n] || 0) + 1; maxInn = Math.max(maxInn, n); });
      const seen = new Set();
      for (const row of R.rows) {
        if (row.half !== half || !row.pitcherId || !A.P[row.pitcherId] || A.P[row.pitcherId].team_id !== own.id) continue;
        const k = row.pitcherId, n = row.inning;
        byP[k] = byP[k] || {}; byPN[k] = byPN[k] || {};
        if (row.runs > 0) (evT[n] = evT[n] || []).push({ g, row });
        // 失点は、生還した走者を出した投手につける（途中交代のとき前の投手の走者は前の投手の失点）
        for (const x of row.scorers || []) {
          const rp = (x && x.rp && A.P[x.rp] && A.P[x.rp].team_id === own.id) ? x.rp : k;
          byP[rp] = byP[rp] || {}; byPN[rp] = byPN[rp] || {};
          byP[rp][n] = (byP[rp][n] || 0) + 1;
          const e = ((evP[rp] = evP[rp] || {})[n] = evP[rp][n] || []);
          if (!e.some((x) => x.row === row)) e.push({ g, row });
        }
        if (!seen.has(`${k}:${n}`)) { seen.add(`${k}:${n}`); byPN[k][n] = (byPN[k][n] || 0) + 1; }
        maxInn = Math.max(maxInn, n);
      }
    }
    if (!maxInn) return '<div class="small muted">記録なし</div>';
    const inns = Array.from({ length: maxInn }, (_, i) => i + 1);
    const vals = pid ? byP[pid] || {} : team, cnts = pid ? byPN[pid] || {} : teamN;
    const evOf = (k, n) => (k ? (evP[k] || {})[n] : evT[n]) || [];
    const who = (k) => (k ? A.P[k].name : 'チーム');
    const S = (k, n) => scn(`${who(k)}：${n}回の失点`, () => evOf(k, n));
    // 縦棒（回ごとの失点）
    const W = 340, H = 150, L = 8, Rr = 8, T = 18, Bm = 34;
    const max = Math.max(1, ...inns.map((n) => vals[n] || 0));
    const bw = (W - L - Rr) / inns.length;
    const bars = inns.map((n, i) => {
      const v = vals[n] || 0, h = (v / max) * (H - T - Bm), x = L + i * bw + bw * 0.18, w = bw * 0.64;
      const avg = cnts[n] ? (v / cnts[n]).toFixed(2) : '-';
      const av = bw - 2, lfs = inns.length > 9 ? 10 : 12;
      const inner = `<rect x="${L + i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${x}" y="${H - Bm - h}" width="${w}" height="${Math.max(h, v ? 2 : 0)}" rx="4" fill="#c44936"><title>${n}回　失点${v}（${cnts[n] || 0}イニング・平均${avg}）</title></rect>
        <text x="${x + w / 2}" y="${H - Bm - h - 4}" text-anchor="middle" class="gbv">${v}</text>
        <text x="${x + w / 2}" y="${H - Bm + 14}" text-anchor="middle" class="gbl" font-size="${lfs}" ${fitAttr(`${n}回`, lfs, av)}>${n}回</text>
        <text x="${x + w / 2}" y="${H - Bm + 28}" text-anchor="middle" font-size="10" fill="#6b726c" ${fitAttr(avg, 10, av)}>${avg}</text>`;
      return v ? `<g class="tapg" ${S(pid, n)}>${inner}</g>` : inner;
    }).join('');
    const chart = `<svg class="gbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="イニング別の失点"><line x1="${L}" x2="${W - Rr}" y1="${H - Bm}" y2="${H - Bm}" stroke="#d9dcd6"/>${bars}</svg>
      <div class="tiny muted">棒の上は失点の合計、回の下は1イニングあたりの平均失点です。棒や表の数字を押すと、点が入った場面が出ます。</div>`;
    const rowOf = (label, v, c, k) => `<tr><td class="l">${label}</td>${inns.map((n) => `<td ${v[n] ? `class="tap" ${S(k, n)}` : ''}>${c[n] ? `<b>${v[n] || 0}</b><small class="tiny muted" style="display:block">${c[n]}回</small>` : '-'}</td>`).join('')}<td><b>${inns.reduce((t, n) => t + (v[n] || 0), 0)}</b></td></tr>`;
    const pitchers = Object.keys(byP).filter((k) => !pid || k === pid).sort((a, b) => Object.values(byPN[b]).reduce((t, x) => t + x, 0) - Object.values(byPN[a]).reduce((t, x) => t + x, 0));
    const table = `<div class="ls"><table class="sttb nw"><thead><tr><th class="l">${pid ? '投手' : ''}</th>${inns.map((n) => `<th>${n}回</th>`).join('')}<th>計</th></tr></thead><tbody>
      ${pid ? '' : rowOf('チーム', team, teamN, '')}${pitchers.map((k) => rowOf(esc(A.P[k].name), byP[k], byPN[k], k)).join('')}</tbody></table></div>
      <div class="small muted">数字は失点、下の小さい数字はそのイニングを守った（投げた）回数です。チームの行はイニング表の得点から、投手の行はその投手が投げている間に入った点から数えています（途中交代の回は、両方の投手に回数が入ります）。</div>`;
    const modeSel = `<select data-chg="innMode" style="margin-bottom:8px"><option value="team" ${innMode === 'team' ? 'selected' : ''}>${pid ? 'この投手' : 'チーム全体'}のイニング別</option><option value="each" ${innMode === 'each' ? 'selected' : ''}>各投手のイニング別</option></select>`;
    if (innMode === 'each') {
      const each = pitchers.map((k) => {
        const tot = inns.reduce((t, n) => t + (byP[k][n] || 0), 0), cnt = inns.reduce((t, n) => t + (byPN[k][n] || 0), 0);
        const items = inns.filter((n) => byPN[k][n]).map((n) => ({ l: `${n}回`, v: byP[k][n] || 0, sub: ((byP[k][n] || 0) / byPN[k][n]).toFixed(1), t: `${byPN[k][n]}イニング・平均${((byP[k][n] || 0) / byPN[k][n]).toFixed(2)}`, a: S(k, n) }));
        return `<div class="card" style="padding:10px 12px"><div class="row"><b>${esc(A.P[k].name)}</b><span class="sp"></span><span class="small muted">失点${tot}・${cnt}イニング</span></div>${vbars(items, String, '#c44936')}</div>`;
      }).join('');
      return modeSel + (each || '<div class="small muted">記録なし</div>') + '<div class="small muted">投手ごとに、その投手が投げた回だけを並べています。棒は失点の合計、回の下の数字は1イニングあたりの平均失点です（棒を押すと投げた回数も出ます）。</div>';
    }
    return modeSel + chart + table;
  };
  // ---------- アウト・走者別（24通り）の得点率 ----------
  const BASE_STATES = [['走者なし', '000'], ['一塁', '100'], ['二塁', '010'], ['三塁', '001'], ['一・二塁', '110'], ['一・三塁', '101'], ['二・三塁', '011'], ['満塁', '111']];
  let re24Ev = {};
  const pnm = (pid) => (pid && A.P[pid] ? A.P[pid].name : '（名前なし）');
  // ケースをタップ：得点した試合と関係した選手の一覧
  const re24Sheet = (key) => {
    const [o, b] = key.split(':');
    const lab = (BASE_STATES.find((x) => x[1] === b) || [''])[0];
    const list = (re24Ev[key] || []).slice().sort((x, y) => (y.g.date + y.row.play.seq).localeCompare(x.g.date + x.row.play.seq));
    const bat = {}, run = {};
    for (const { row } of list) {
      if (row.play.kind === 'pa' && row.batter && row.batter.player_id) bat[row.batter.player_id] = (bat[row.batter.player_id] || 0) + 1;
      for (const sc of row.scorers || []) if (sc && sc.player_id) run[sc.player_id] = (run[sc.player_id] || 0) + 1;
    }
    const chips = (m) => Object.entries(m).sort((x, y) => y[1] - x[1]).map(([pid, n]) => `<a class="pchip" href="#/pstats/${esc(pid)}">${esc(pnm(pid))}<b>${n}</b></a>`).join('') || '<span class="small muted">なし</span>';
    const opp = (g) => A.teamName(g.our_team_id === A.ownTeam().id ? g.opp_team_id : g.our_team_id);
    const items = list.map(({ g, row }) => {
      const p = row.play;
      const who = p.kind === 'pa' ? `${esc(row.batter && row.batter.slot ? row.batter.slot + '番 ' : '')}<b>${esc(pnm(row.batter && row.batter.player_id))}</b>` : '<span class="muted">走者のプレー</span>';
      const href = g.status === 'final' ? `#/gamelog/${esc(g.id)}?play=${esc(p.id)}` : `#/game/${esc(g.id)}`;
      return `<a class="r24i" href="${href}" data-act="r24go"><div class="r24h"><span>${esc(A.fmtDate(g.date))}　vs ${esc(opp(g))}</span><span class="tiny muted">${row.inning}回${row.half === 'top' ? '表' : '裏'}</span></div>
        <div>${who}　${tagSplit(p, resTone(p))}　<b class="st-no">${row.runs}点</b></div>
        <div class="small muted">生還：${(row.scorers || []).filter(Boolean).map((x) => esc(pnm(x.player_id))).join('・') || '-'}</div><span class="r24go">スコアを見る ›</span></a>`;
    }).join('');
    A.sheet(`<h2>${o}アウト・${esc(lab)}からの得点</h2>
      <div class="small muted">${list.length}回のプレーで得点しました。試合を押すと、その試合のスコア（試合の経過）に移ります。</div>
      <h3 class="sub">打った選手</h3><div class="pchips">${chips(bat)}</div>
      <h3 class="sub">生還した選手</h3><div class="pchips">${chips(run)}</div>
      <h3 class="sub">得点した試合</h3><div class="r24l">${items || '<div class="small muted">記録なし</div>'}</div>
      <div class="actions"><button data-act="close">閉じる</button></div>`, { close: () => A.closeSheet(), r24go: (el) => { A.closeSheet(); A.go(el.getAttribute('href')); } });
  };
  // ケース別得点率の数（Excel の出力でも使う）
  const re24Data = (y, cat) => {
    const st = {};
    re24Ev = {};
    let nHalf = 0;
    for (const g of A.seasonAgg(y, cat).games) {
      const R = A.gameLine(g).r;
      const half = ourHalf(g);
      const byInn = {};
      for (const row of R.rows) if (row.half === half && (row.play.kind === 'pa' || row.play.kind === 'runner')) (byInn[row.inning] = byInn[row.inning] || []).push(row);
      for (const list of Object.values(byInn)) {
        nHalf++;
        // その場面のプレー（場面が変わるまで）で入った点だけを数える
        let last = '', cur = null;
        for (const r of list) {
          const b = r.basesBefore || {};
          const key = `${r.outsBefore}:${[1, 2, 3].map((n) => (b[n] || b[String(n)] ? '1' : '0')).join('')}`;
          if (r.outsBefore >= 3) continue;
          if (key !== last) { st[key] = st[key] || { n: 0, scored: 0, runs: 0 }; st[key].n++; cur = { s: st[key], hit: false }; }
          last = key;
          if (r.runs > 0) { cur.s.runs += r.runs; if (!cur.hit) { cur.s.scored++; cur.hit = true; } (re24Ev[key] = re24Ev[key] || []).push({ g, row: r }); }
        }
      }
    }
    return { st, nHalf };
  };
  A.re24Data = (y, cat) => ({ ...re24Data(y, cat), states: BASE_STATES });
  const re24Html = (y, cat) => {
    const { st, nHalf } = re24Data(y, cat);
    if (!nHalf) return '<div class="small muted">打席ごとの記録がある試合がありません</div>';
    const cell = (o, b) => { const x = st[`${o}:${b}`]; if (!x) return '<td class="cc muted">-</td>'; const v = x.scored / x.n; return `<td class="cc${x.scored ? ' tap' : ''}" ${x.scored ? `data-act="re24" data-k="${o}:${b}"` : ''} style="background:rgba(15,110,90,${0.08 + v * 0.8});${v > 0.55 ? 'color:#fff' : ''}"><b>${Math.round(v * 100)}%</b><small>${x.scored}回／${x.n}回</small><small>計${x.runs}点</small></td>`; };
    return `<table class="cgrid icg"><thead><tr><th class="icl">走者＼アウト</th><th>${A.outIc(0)}</th><th>${A.outIc(1)}</th><th>${A.outIc(2)}</th></tr></thead><tbody>${BASE_STATES.map(([l, b]) => `<tr><th>${A.baseIc(b)}</th>${[0, 1, 2].map((o) => cell(o, b)).join('')}</tr>`).join('')}</tbody></table>
      <div class="small muted">そのケース（アウト・走者）のプレーで、そのまま得点できた確率です。たとえば0アウト走者なしからの得点はホームランだけなので、ホームランが出た回数が数えられます。得点があったマスを押すと、得点した試合と関係した選手が見られます。下は「得点できた回数／そのケースになった回数」と、そのケースで入った点の合計です（${nHalf}イニング分）。そのあとの打者で入った点は、次のケースの方に数えます。回数が少ないケースは、記録を重ねて確かめてください。</div>`;
  };

  // ---------- 打撃の詳細（公式記録＋参考記録：結果の内訳・打席の中身・推移・場面別） ----------
  const RES_GROUPS = [['安打', (c) => ['1B', '2B', '3B', 'HR'].includes(c), '#d6336c'], ['凡打', (c) => ['GO', 'FO', 'LO', 'DP', 'FC'].includes(c), '#1b8fc4'], ['三振', (c) => ['K', 'KL', 'KS'].includes(c), '#1864ab'], ['四死球', (c) => ['BB', 'IBB', 'HBP'].includes(c), '#5c940d'], ['犠打・犠飛', (c) => ['SH', 'SF'].includes(c), '#b08800'], ['失策・妨害', (c) => ['E', 'INT'].includes(c), '#8a919b']];
  // 文字の幅の目安（全角は1文字＝文字の大きさ、半角は0.6）。グラフの文字が重ならないように使う
  const txtW = (t, fs) => [...String(t)].reduce((w, ch) => w + (/[ -~]/.test(ch) ? 0.6 : 1) * fs, 0);
  const fitAttr = (t, fs, avail) => (txtW(t, fs) > avail ? `textLength="${Math.max(4, avail).toFixed(1)}" lengthAdjust="spacingAndGlyphs"` : '');
  A.txtW = txtW;
  const pieChart = (parts, label) => {
    const tot = parts.reduce((t, x) => t + x[1], 0);
    if (!tot) return '<div class="small muted">記録なし</div>';
    const R0 = 62, C0 = 2 * Math.PI * R0;
    let off = 0;
    const segs = parts.filter((x) => x[1]).map(([l, v, c]) => { const len = (v / tot) * C0; const sg = `<circle cx="90" cy="90" r="${R0}" fill="none" stroke="${c}" stroke-width="30" stroke-dasharray="${Math.max(0, len - 2)} ${C0}" stroke-dashoffset="${-off}" transform="rotate(-90 90 90)"><title>${esc(l)} ${v}（${Math.round((v / tot) * 100)}%）</title></circle>`; off += len; return sg; }).join('');
    return `<div class="pie"><svg viewBox="0 0 180 180" class="piesvg" role="img" aria-label="${esc(label)}">${segs}<text x="90" y="86" text-anchor="middle" class="pien">${tot}</text><text x="90" y="106" text-anchor="middle" class="piel">${esc(label)}</text></svg>
      <div class="pielg">${parts.map(([l, v, c, a]) => `<div ${v && a ? `class="tap" ${a}` : ''}><i style="background:${c}"></i><span>${esc(l)}</span><b>${v}</b><small>${tot ? Math.round((v / tot) * 100) : 0}%</small></div>`).join('')}</div></div>`;
  };
  const vbars = (items, fmt, color) => {
    if (!items.length) return '<div class="small muted">記録なし</div>';
    const W = 340, H = 150, L = 6, T = 18, Bm = 34;
    const max = Math.max(...items.map((x) => x.v || 0), 0.001);
    const bw = (W - L * 2) / items.length;
    return `<svg class="gbars" viewBox="0 0 ${W} ${H}" role="img"><line x1="${L}" x2="${W - L}" y1="${H - Bm}" y2="${H - Bm}" stroke="#d9dcd6"/>${items.map((x, i) => {
      const h = ((x.v || 0) / max) * (H - T - Bm), bx = L + i * bw + bw * 0.2, w = bw * 0.6, cx = bx + w / 2, av = bw - 4;
      const lfs = items.length > 8 ? 10 : 12, sfs = items.length > 6 ? 9 : 10, vt = x.v == null ? '-' : fmt(x.v);
      const inner = `<rect x="${L + i * bw}" y="${T - 14}" width="${bw}" height="${H - T + 14}" fill="transparent"/><rect x="${bx}" y="${H - Bm - h}" width="${w}" height="${Math.max(h, x.v ? 2 : 0)}" rx="4" fill="${color}"><title>${esc(x.l)}　${fmt(x.v)}（${esc(x.t || x.sub || '')}）</title></rect><text x="${cx}" y="${H - Bm - h - 4}" text-anchor="middle" class="gbv" ${fitAttr(vt, 10, av)}>${vt}</text><text x="${cx}" y="${H - Bm + 14}" text-anchor="middle" class="gbl" font-size="${lfs}" ${fitAttr(x.l, lfs, av)}>${esc(x.l)}</text>${items.length <= 10 && x.sub ? `<text x="${cx}" y="${H - Bm + 28}" text-anchor="middle" font-size="${sfs}" fill="#6b726c" ${fitAttr(x.sub, sfs, av)}>${esc(x.sub)}</text>` : ''}`;
      return x.a && x.v ? `<g class="tapg" ${x.a}>${inner}</g>` : inner;
    }).join('')}</svg>${items.some((x) => x.a && x.v) ? '<div class="tiny muted">棒を押すと、その場面の一覧が出ます。</div>' : ''}`;
  };
  const sumBat = (ag, pid) => { const o = {}; for (const [k, st] of Object.entries(ag.bat)) if (!pid || k === pid) for (const [f, v] of Object.entries(st)) o[f] = (o[f] || 0) + (Number(v) || 0); if (!pid) o.G = ag.games.length; return o; };
  // 凡打の内訳：打球の種類（ゴロ・フライ・ライナー・併殺打・野選）と、最初に捕った守備位置
  const OUT_KINDS = [['GO', 'ゴロ', '#1b8fc4'], ['FO', 'フライ', '#74c0fc'], ['LO', 'ライナー', '#4c6ef5'], ['DP', '併殺打', '#0b3d91'], ['FC', '野選', '#99a3ad']];
  const outMix = (rows, S) => {
    const outs = rows.filter((x) => OUT_KINDS.some(([k]) => k === x.code));
    if (!outs.length) return '<h3 class="sub">凡打の内訳</h3><div class="small muted">凡打の記録がありません</div>';
    const bar = splitBar(OUT_KINDS.map(([k, l, c]) => { const L0 = outs.filter((x) => x.code === k); return [l, L0.length, c, S(`凡打：${l}`, L0)]; }));
    const posOf = (x) => String(x.p.fielders || '').split('-').filter(Boolean)[0] || '';
    const poss = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].filter((f) => outs.some((x) => posOf(x) === f));
    const noPos = outs.filter((x) => !posOf(x));
    const kinds = OUT_KINDS.filter(([k]) => outs.some((x) => x.code === k));
    const cell = (f, k, l) => { const L0 = outs.filter((x) => posOf(x) === f && (!k || x.code === k)); return L0.length ? `<td class="tap" ${S(`凡打：${E.FIELD[f] || ''}${l || ''}`, L0)}>${L0.length}</td>` : '<td>-</td>'; };
    const tbl = poss.length ? `<div class="ls"><table class="sttb nw"><thead><tr><th class="l">捕った位置</th>${kinds.map(([, l]) => `<th>${l}</th>`).join('')}<th>計</th></tr></thead><tbody>${poss.map((f) => `<tr><td class="l">${esc(E.POS_LABEL[E.POS_BY_NO[f]] || E.FIELD[f])}</td>${kinds.map(([k, l]) => cell(f, k, l)).join('')}${cell(f, '', '')}</tr>`).join('')}</tbody></table></div>` : '';
    return `<h3 class="sub">凡打の内訳</h3>${bar}${tbl}<div class="small muted">凡打${outs.length}本（三振・犠打・犠飛・失策は含みません）。${noPos.length ? `捕った位置が未入力の凡打が${noPos.length}本あります。` : ''}数字を押すと、その打席の一覧が出ます。</div>`;
  };
  A.batItems = (pid, y, cat) => {
    const ag = A.seasonAgg(y, cat);
    const b = batCalc(sumBat(ag, pid));
    if (!b.PA) return [];
    const who = pid ? A.P[pid].name : 'チーム';
    const official = `${tiles4([['打率', f3(b.avg)], ['出塁率', f3(b.obp)], ['長打率', f3(b.slg)], ['OPS', f3(b.ops)]])}
      ${kvTableS(BAT_M.slice(4).concat([['得点', (x) => x.R, String, 1], ['盗塁', (x) => x.SB, String, 1], ['盗塁刺', (x) => x.CS, String, 0], ['残塁', (x) => x.LOB, String, 0]]), b, who, (k) => batScenes(pid, k, y, cat))}
      <div class="small muted">試合ごとのスコアから集計しています。${pid ? '' : '試合はチームの試合数です。'}数字に下線があるものは、押すとその場面（試合ごと）の一覧が出ます。</div>`;
    const rows = A.anaRows(pid || null, y, cat);
    const S = (t, list) => scn(`${who}：${t}`, () => list);
    // ① 打席結果の内訳（円グラフ）・安打の内訳
    const parts = RES_GROUPS.map(([l, f, c]) => { const L0 = rows.filter((x) => f(x.code)); return [l, L0.length, c, S(l, L0)]; });
    const mix = `${pieChart(parts, '打席')}
      <h3 class="sub">安打の内訳</h3>${splitBar([['単打', b.S1, '#f3a6c2', S('単打', rows.filter((x) => x.code === '1B'))], ['二塁打', b.D, '#e0598b', S('二塁打', rows.filter((x) => x.code === '2B'))], ['三塁打', b.T, '#c2255c', S('三塁打', rows.filter((x) => x.code === '3B'))], ['本塁打', b.HR, '#7d1238', S('本塁打', rows.filter((x) => x.code === 'HR'))]])}
      ${outMix(rows, S)}
      ${tiles4([['三振率（K%）', pct(b.kp)], ['四死球率', pct(b.PA ? (b.BB + b.HBP) / b.PA : null)], ['四球／三振', b.SO ? (b.BB / b.SO).toFixed(2) : '-'], ['長打の割合', pct(b.H ? (b.D + b.T + b.HR) / b.H : null)]])}
      <div class="small muted">長打の割合＝安打のうち二塁打以上の割合。四球／三振は1を超えると選球眼が良いとされます。</div>`;
    // ② 打席の中身（投球の記録がある打席）
    const wp = rows.filter((x) => String(x.p.pitches || '').length);
    let inside = '<div class="small muted">投球（ボール・ストライク）を記録した打席がありません。</div>';
    if (wp.length) {
      const seqs = wp.map((x) => String(x.p.pitches).replace(/[^BCSFX]/g, ''));
      const all = seqs.join('');
      const swings = [...all].filter((c) => 'SFX'.includes(c)).length;
      const firstSw = seqs.filter((q) => 'SFX'.includes(q[0])).length;
      const twoS = wp.filter((x) => { let s0 = 0; for (const c of String(x.p.pitches)) { if (c === 'C' || c === 'S') s0++; else if (c === 'F' && s0 < 2) s0++; if (s0 >= 2) return true; } return false; });
      const fp = wp.filter((x) => String(x.p.pitches).length === 1 && x.p.pitches.endsWith('X'));
      inside = `${tiles4([['1打席の球数', (all.length / wp.length).toFixed(1)], ['初球を振った', pct(firstSw / wp.length)], ['空振り率', pct(swings ? [...all].filter((c) => c === 'S').length / swings : null)], ['見逃し三振', String(wp.filter((x) => x.code === 'KL').length)]])}
        ${vbars([['初球打ち', fp], ['追い込まれた', twoS], ['追い込まれる前', wp.filter((x) => !twoS.includes(x))]].map(([l, L0]) => { const o = avgOf(L0); return { l, v: o.ab ? o.h / o.ab : null, sub: `${o.h}安打/${o.ab}打数`, a: S(l, L0) }; }), f3, '#d6336c')}
        <div class="small muted">棒は打率です。追い込まれた＝2ストライクになった打席。空振り率＝振った球のうち空振りの割合（${wp.length}打席分）。</div>`;
    }
    // ③ 試合ごとの推移
    const byG = [];
    for (const g of ag.games.slice().sort((a, c) => a.date.localeCompare(c.date))) {
      const L0 = rows.filter((x) => x.g.id === g.id);
      if (!L0.length) continue;
      byG.push({ g, L0 });
    }
    let cum = { ab: 0, h: 0, ob: 0, den: 0, tb: 0 };
    const pts = [], opsPts = [];
    for (const { g, L0 } of byG) {
      for (const x of L0) { const ab = x.def.ab ? 1 : 0; cum.ab += ab; if (isHit(x.code)) { cum.h++; cum.tb += { '1B': 1, '2B': 2, '3B': 3, HR: 4 }[x.code]; } if (['BB', 'IBB', 'HBP'].includes(x.code)) cum.ob++; cum.den += ab + (['BB', 'IBB', 'HBP', 'SF'].includes(x.code) ? 1 : 0); }
      const l = `${g.date.slice(5).replace('-', '/')}`;
      if (cum.ab) pts.push({ l, v: cum.h / cum.ab });
      if (cum.ab && cum.den) opsPts.push({ l, v: (cum.h + cum.ob) / cum.den + cum.tb / cum.ab });
    }
    const last = byG.slice(-8).map(({ g, L0 }) => ({ l: g.date.slice(5).replace('-', '/'), v: L0.filter((x) => isHit(x.code)).length, sub: `${L0.filter((x) => x.def.ab).length}打数`, a: S(`${A.fmtDate(g.date)}の安打`, L0.filter((x) => isHit(x.code))) }));
    const trend = `<h3 class="sub">通算打率の推移</h3>${lineChart(pts, '通算打率')}<h3 class="sub">通算OPSの推移</h3>${lineChart(opsPts, '通算OPS')}<h3 class="sub">直近の試合の安打数</h3>${vbars(last, String, '#d6336c')}`;
    // ④ 場面別（イニング・アウト・打順）
    const sc = { inning: [['1〜3回', (x) => x.row.inning <= 3], ['4〜6回', (x) => x.row.inning >= 4 && x.row.inning <= 6], ['7回以降', (x) => x.row.inning >= 7]], outs: [0, 1, 2].map((o) => [`${o}アウト`, (x) => x.row.outsBefore === o]), lead: [['先頭打者', (x) => x.row.outsBefore === 0 && !['1', '2', '3'].some((k) => x.row.basesBefore && x.row.basesBefore[k])], ['走者あり', (x) => ['1', '2', '3'].some((k) => x.row.basesBefore && x.row.basesBefore[k])], ['走者なし', (x) => !['1', '2', '3'].some((k) => x.row.basesBefore && x.row.basesBefore[k])]] };
    const scene = Object.entries({ inning: 'イニング', outs: 'アウト', lead: '走者' }).map(([k, t]) => `<h3 class="sub">${t}別の打率</h3>${vbars(sc[k].map(([l, f]) => { const L0 = rows.filter(f); const o = avgOf(L0); return { l, v: o.ab ? o.h / o.ab : null, sub: `${o.h}/${o.ab}`, a: S(`${l}の打席`, L0) }; }), f3, '#2a78d6')}`).join('');
    return [
      { k: 'off', l: '公式記録', ic: 'doc', sum: `打率 ${f3(b.avg)}`, body: official },
      { k: 'mix', l: '打席結果の内訳', ic: 'pie', sum: `安打${b.H}・三振${b.SO}`, body: mix },
      { k: 'in', l: '打席の中身', ic: 'grid', sum: wp.length ? `${wp.length}打席` : 'なし', body: inside },
      { k: 'tr', l: '試合ごとの推移', ic: 'trend', sum: byG.length ? `${byG.length}試合` : 'なし', body: trend },
      { k: 'sc', l: '場面別の打率', ic: 'bars', sum: rows.length ? `${rows.length}打席` : 'なし', body: scene },
    ];
  };
  // 出場した試合（打者）：試合ごとの打席結果。押すとその試合の打席の一覧
  A.batGamesItem = (pid, y, cat) => {
    const rows = A.anaRows(pid || null, y, cat);
    if (!rows.length) return null;
    const by = new Map();
    for (const x of rows) { if (!by.has(x.g.id)) by.set(x.g.id, { g: x.g, L: [] }); by.get(x.g.id).L.push(x); }
    const list = [...by.values()].sort((a, b) => (b.g.date + (b.g.start_time || '')).localeCompare(a.g.date + (a.g.start_time || '')));
    const who = pid ? A.P[pid].name : 'チーム';
    const body = () => `<div class="glist">${list.map(({ g, L }) => { const o = avgOf(L); const s0 = A.gameLine(g); return `<button type="button" class="gli" ${scn(`${who}：${A.fmtDate(g.date)} vs ${oppName(g)}の打席`, () => L)}>
        <div class="row"><span class="small muted">${esc(A.fmtDate(g.date))} ${esc(g.category || '')}</span><span class="sp"></span>${s0.res ? `<span class="badge ${s0.res === '勝' ? 's-confirmed' : s0.res === '負' ? 's-cancelled' : ''}">${s0.res}</span>` : ''}</div>
        <div><b>vs ${esc(oppName(g))}</b>　<span class="small">${s0.our}-${s0.opp}</span></div>
        <div class="small">${pid ? `${esc(L[0].slot || '')}番　` : ''}${L.length}打席 ${o.ab}打数 ${o.h}安打${pid ? `　${L.map((x) => `${tagSplit(x.p, resTone(x.p))}`).join('')}` : ''}</div></button>`; }).join('')}</div>
      <div class="small muted">試合を押すと、その試合の打席の一覧が出ます。そこから、スコアのその打席に移れます。</div>`;
    return { k: 'games', l: pid ? '出場した試合' : '試合ごとの打撃', ic: 'cal', sum: `${list.length}試合`, body };
  };
  // ---------- 投手分析（公式記録＋参考記録：カウントごとの動き・ケースごとの動き） ----------
  const pana = { sit: 'runner', cnt: 'pass' };
  const tiles4 = (list) => tiles(list).replace('class="ptiles"', 'class="ptiles t4"');
  // 自チームの投手が投げた打席（期間・区分・投手で絞る）
  A.pitRows = (pid, y, cat) => {
    const own = A.ownTeam();
    const out = [];
    for (const g of A.seasonAgg(y, cat).games) {
      const R = A.gameLine(g).r;
      const np = {};
      for (const row of R.rows) {
        if (row.play.kind !== 'pa' || !row.pitcherId) continue;
        const pt = A.P[row.pitcherId];
        const pcs = String(row.play.pitches || '').replace(/[^BCSFX]/g, '');
        const before = np[row.pitcherId] || 0;
        np[row.pitcherId] = before + pcs.length;
        if (!pt || pt.team_id !== own.id || (pid && pt.id !== pid)) continue;
        const b = row.batter && A.P[row.batter.player_id];
        let bh = handOf(b, 'bat');
        if (bh === '両') bh = handOf(pt, 'pit') === '左' ? '右' : '左';
        out.push({ g, row, code: row.play.result, def: E.RESULTS[row.play.result] || {}, pid: pt.id, pcs, npBefore: before, bh, slot: row.batter ? String(row.batter.slot) : '', outs: row.outsBefore, bases: row.basesBefore || {}, inning: row.inning, runs: row.runs || 0 });
      }
    }
    return out;
  };
  // 被打率・被出塁率など
  const oppOf = (lst) => {
    const ab = lst.filter((x) => x.def.ab).length, h = lst.filter((x) => isHit(x.code)).length;
    const bb = lst.filter((x) => x.def.bb).length, hbp = lst.filter((x) => x.def.hbp).length, sf = lst.filter((x) => x.def.sf).length, so = lst.filter((x) => x.def.so).length;
    const den = ab + bb + hbp + sf;
    return { n: lst.length, ab, h, bb, hbp, so, hr: lst.filter((x) => x.code === 'HR').length, runs: lst.reduce((t, x) => t + x.runs, 0),
      avg: ab ? h / ab : null, obp: den ? (h + bb + hbp) / den : null, kp: lst.length ? so / lst.length : null, bbp: lst.length ? (bb + hbp) / lst.length : null };
  };
  // 打席が通ったカウント（0-0 から最後の1球の前まで）
  const countsPassed = (pcs) => {
    let b = 0, s = 0;
    const seen = [[0, 0]], next = [];
    for (const ch of pcs) {
      next.push([b, s, ch]);
      if (ch === 'X') break;
      if (ch === 'B') b++; else if (ch === 'C' || ch === 'S') s++; else if (ch === 'F' && s < 2) s++;
      if (b > 3 || s > 2) break;
      if (!seen.some(([x, y2]) => x === b && y2 === s)) seen.push([b, s]);
    }
    return { seen, next };
  };
  const PITCH_KINDS = [['B', 'ボール', '#2a78d6'], ['C', '見逃し', '#eda100'], ['S', '空振り', '#eb6834'], ['F', 'ファウル', '#a3a8a4'], ['X', '打球', '#1baf7a']];
  // 横棒の比較（グループごとに 被打率・被出塁率）
  const pairBars = (groups) => {
    // 見出しの幅に合わせて棒の開始位置を決める（長い見出しが棒と重ならないように）
    const W = 340, rowH = 46, Rr = 40, H = groups.length * rowH + 4;
    const L = Math.min(140, Math.max(56, ...groups.map((g) => txtW(g.l, 12) + 10)));
    const max = Math.max(0.4, ...groups.flatMap((g) => [g.o.avg || 0, g.o.obp || 0]));
    let out = '';
    groups.forEach((g, i) => {
      const y0 = i * rowH + 4;
      let gi = `<rect x="0" y="${y0 - 2}" width="${W}" height="${rowH - 4}" fill="transparent"/><text x="0" y="${y0 + 15}" class="gbl" ${fitAttr(g.l, 12, L - 8)}>${esc(g.l)}</text><text x="0" y="${y0 + 33}" font-size="11" fill="#6b726c">${g.o.n}人</text>`;
      [['avg', 0], ['obp', 1]].forEach(([k, ci]) => {
        const v = g.o[k], w = v == null ? 0 : Math.max(2, (v / max) * (W - L - Rr));
        gi += `<rect x="${L}" y="${y0 + ci * 19}" width="${w}" height="15" rx="4" fill="${SEASON_COLORS[ci]}"><title>${esc(g.l)}　${k === 'avg' ? '被打率' : '被出塁率'} ${f3(v)}</title></rect><text x="${L + w + 4}" y="${y0 + ci * 19 + 12}" class="gbv">${f3(v)}</text>`;
      });
      out += g.a ? `<g class="tapg" ${g.a}>${gi}</g>` : gi;
    });
    return `<svg class="gbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="ケースごとの被打率と被出塁率">${out}</svg>
      <div class="sbarlg"><span><i style="background:${SEASON_COLORS[0]}"></i>被打率</span><span><i style="background:${SEASON_COLORS[1]}"></i>被出塁率</span></div>`;
  };
  A.pitchAnalysisHtml = (pid, y, cat, sel) => A.itemGrid(A.pitItems(pid, y, cat), sel);
  A.pitItems = (pid, y, cat) => {
    const ag = A.seasonAgg(y, cat);
    const who = pid ? A.P[pid].name : 'チーム';
    const S = (t, list) => scn(`${who}：${t}`, () => list);
    const PK = { 対打者: 'BF', 被安打: 'H', 被本塁打: 'HR', 与四球: 'BB', 与死球: 'HBP', 奪三振: 'SO', 暴投: 'WP', ボーク: 'BK', 失点: 'R' };
    // 公式記録（投手成績の合計）
    const sum = {};
    for (const [k, s] of Object.entries(ag.pit)) if (!pid || k === pid) for (const [f, v] of Object.entries(s)) sum[f] = (sum[f] || 0) + (Number(v) || 0);
    if (pid) sum.G = (ag.pit[pid] || {}).G || 0; else sum.G = ag.games.length;
    const P = pitCalc(sum);
    const oavg = sum.AB ? sum.H / sum.AB : null;
    const official = `${tiles4([['防御率', fmt2(P.era)], ['WHIP', fmt2(P.whip)], ['被打率', f3(oavg)], ['奪三振率', fmt2(P.k9)]])}
      <div class="pkv">${[[pid ? '登板' : '試合', sum.G || 0], ['投球回', ipText(sum.outs || 0)], ['対打者', sum.BF || 0], ['投球数', sum.NP || 0], ['被安打', sum.H || 0], ['被本塁打', sum.HR || 0], ['与四球', sum.BB || 0], ['与死球', sum.HBP || 0], ['奪三振', sum.SO || 0], ['暴投', sum.WP || 0], ['ボーク', sum.BK || 0], ['失点', sum.R || 0], ['自責点', sum.ER || 0], ['与四死球率', fmt2(P.bb9)], ['K/BB', rate2(sum.SO || 0, sum.BB || 0)], ['ストライク率', pct(P.strp)]].map(([l, v]) => (PK[l] && Number(v) > 0 ? `<div class="tap" ${scn(`${who}：${l}`, () => pitScenes(pid, PK[l], y, cat))}><span>${l}</span><b>${v}</b></div>` : `<div><span>${l}</span><b>${v}</b></div>`)).join('')}</div>
      <div class="small muted">試合ごとのスコアから集計した公式記録の形です。防御率・奪三振率・与四死球率は9回あたり、自責点は簡易計算です。数字に下線があるものは、押すとその場面（試合ごと）の一覧が出ます。</div>`;
    const rows = A.pitRows(pid, y, cat);
    // 参考記録①：カウントごとの動き
    const withP = rows.filter((x) => x.pcs.length);
    let cnt = '<div class="small muted">投球（ボール・ストライク）を記録した打席がありません。スコア入力でカウントを記録すると表示されます。</div>';
    if (withP.length) {
      const by = {}, nx = {}, fin = {};
      for (const x of withP) {
        const { seen, next } = countsPassed(x.pcs);
        for (const [b, s] of seen) (by[`${b}-${s}`] = by[`${b}-${s}`] || []).push(x);
        // 打席が完了したカウント（最後の1球を投げる前のカウント）
        const last = next[next.length - 1];
        if (last) (fin[`${last[0]}-${last[1]}`] = fin[`${last[0]}-${last[1]}`] || []).push(x);
        for (const [b, s, ch] of next) { const k = `${b}-${s}`; nx[k] = nx[k] || { B: 0, C: 0, S: 0, F: 0, X: 0, n: 0 }; nx[k][ch]++; nx[k].n++; }
      }
      const first = withP.filter((x) => 'CSFX'.includes(x.pcs[0])).length;
      const two = by['0-2'] || [], reach2 = withP.filter((x) => countsPassed(x.pcs).seen.some(([, s]) => s === 2));
      const reach3b = withP.filter((x) => countsPassed(x.pcs).seen.some(([b]) => b === 3));
      const endMode = pana.cnt === 'end';
      const cell = (b, s) => { const l = (endMode ? fin : by)[`${b}-${s}`] || []; const o = oppOf(l); const v = o.obp; return `<td class="cc${l.length ? ' tap' : ''}" ${l.length ? S(`${b}ボール${s}ストライク${endMode ? 'で打席が完了した打者' : 'を通った打者'}`, l) : ''} style="${v == null ? '' : `background:rgba(196,73,54,${0.08 + v * 0.8})`};${v != null && v > 0.5 ? 'color:#fff' : ''}"><b>${f3(o.avg)}</b><small>出塁${f3(v)}</small><small>${l.length}人</small></td>`; };
      const grid = `<table class="cgrid icg"><thead><tr><th class="icl">B＼S</th><th>${A.strikeIc(0)}</th><th>${A.strikeIc(1)}</th><th>${A.strikeIc(2)}</th></tr></thead><tbody>${[0, 1, 2, 3].map((b) => `<tr><th>${A.ballIc(b)}</th>${[0, 1, 2].map((s) => cell(b, s)).join('')}</tr>`).join('')}</tbody></table>`;
      const nextBars = ['0-0', '1-0', '0-1', '2-0', '1-1', '0-2', '3-0', '2-1', '1-2', '3-1', '2-2', '3-2'].filter((k) => nx[k]).map((k) => {
        const t = nx[k];
        return `<div class="pnx tap" ${S(`${k.replace('-', 'ボール')}ストライクを通った打者`, by[k] || [])}><span class="pnxl">${A.ballIc(Number(k[0]))}${A.strikeIc(Number(k[2]))}</span><div class="sbar">${PITCH_KINDS.filter(([c]) => t[c]).map(([c, l, col]) => `<i style="flex:${t[c]};background:${col}" title="${l} ${t[c]}球（${Math.round((t[c] / t.n) * 100)}%）"></i>`).join('')}</div><span class="pnxn">${t.n}球</span></div>`;
      }).join('');
      const tileA = (l, v, list) => `<div class="ptile${list && list.length ? ' tap' : ''}" ${list && list.length ? S(l, list) : ''}><b>${v}</b><span>${l}</span></div>`;
      cnt = `<div class="ptiles t4">${tileA('初球ストライク率', pct(first / withP.length), withP.filter((x) => 'CSFX'.includes(x.pcs[0])))}${tileA('1打者あたり球数', (withP.reduce((t, x) => t + x.pcs.length, 0) / withP.length).toFixed(1), withP)}${tileA('2ストライク後の三振', pct(reach2.length ? reach2.filter((x) => x.def.so).length / reach2.length : null), reach2.filter((x) => x.def.so))}${tileA('3ボールまで行った打者', pct(reach3b.length / withP.length), reach3b)}</div>
        <div class="seg" style="margin:12px 0 6px"><button class="${endMode ? '' : 'on'}" data-act="panaC" data-v="pass">そのカウントを<br>通った打者</button><button class="${endMode ? 'on' : ''}" data-act="panaC" data-v="end">そのカウントで<br>打席が完了した打者</button></div>
        <h3 class="sub">${endMode ? 'そのカウントで打席が完了した打者の結果' : 'そのカウントを通った打者の結果'}</h3>${grid}
        <div class="small muted">${endMode ? `数字は、そのカウントで打席が終わった打者（最後の1球を投げる前のカウント）の被打率（下は被出塁率と人数）。たとえば3B2Sは、フルカウントから打った・四球・三振になった打者です。人数の合計は${withP.length}人です。` : `数字は、そのカウントを一度でも通った打者の被打率（下は被出塁率と人数）。0-2（0B2S）を通った打者は${two.length}人です。`}色が濃いほど出塁されています。マスを押すと、その打者の場面が出ます。</div>
        <h3 class="sub">カウントごとの次の1球</h3>${nextBars}
        <div class="sbarlg">${PITCH_KINDS.map(([, l, col]) => `<span><i style="background:${col}"></i>${l}</span>`).join('')}</div>
        <div class="small muted">そのカウントで投げた次の1球の内訳です（n=${withP.length}人の打者）。棒を押すと球数と割合が出ます。人数が少ないうちは目安として見てください。</div>`;
    }
    // 参考記録②：ケースごとの動き
    const on = (x, n) => !!(x.bases[n] || x.bases[String(n)]);
    const CASES = {
      runner: ['走者', [['走者なし', (x) => !on(x, 1) && !on(x, 2) && !on(x, 3)], ['走者一塁', (x) => on(x, 1) && !on(x, 2) && !on(x, 3)], ['得点圏', (x) => on(x, 2) || on(x, 3)], ['満塁', (x) => on(x, 1) && on(x, 2) && on(x, 3)]]],
      outs: ['アウト', [0, 1, 2].map((o) => [`${o}アウト`, (x) => x.outs === o])],
      inning: ['イニング', [['1〜3回', (x) => x.inning <= 3], ['4〜6回', (x) => x.inning >= 4 && x.inning <= 6], ['7回以降', (x) => x.inning >= 7]]],
      hand: ['打者の左右', [['右打者', (x) => x.bh === '右'], ['左打者', (x) => x.bh === '左']]],
      order: ['打順', [['1〜3番', (x) => ['1', '2', '3'].includes(x.slot)], ['4〜6番', (x) => ['4', '5', '6'].includes(x.slot)], ['7〜9番', (x) => ['7', '8', '9'].includes(x.slot)]]],
      np: ['球数', [['1〜25球', (x) => x.npBefore < 25], ['26〜50球', (x) => x.npBefore >= 25 && x.npBefore < 50], ['51〜75球', (x) => x.npBefore >= 50 && x.npBefore < 75], ['76球以降', (x) => x.npBefore >= 75]]],
      lead: ['先頭打者', [['イニングの先頭', (x) => x.outs === 0 && !on(x, 1) && !on(x, 2) && !on(x, 3)], ['それ以外', (x) => !(x.outs === 0 && !on(x, 1) && !on(x, 2) && !on(x, 3))]]],
    };
    const [, defs] = CASES[pana.sit] || CASES.runner;
    const groups = defs.map(([l, f]) => { const L0 = rows.filter(f); return { l, o: oppOf(L0), a: S(`${l}の打者`, L0) }; }).filter((g) => g.o.n);
    const caseHtml = `<select data-chg="panaS" style="margin-bottom:8px">${Object.entries(CASES).map(([k, [l]]) => `<option value="${k}" ${pana.sit === k ? 'selected' : ''}>${l}別</option>`).join('')}</select>
      ${groups.length ? pairBars(groups) : '<div class="small muted">記録なし</div>'}
      <div class="ls"><table class="sttb nw" style="margin-top:8px"><thead><tr><th class="l">ケース</th><th>対打者</th><th>被安打</th><th>被本塁打</th><th>四死球</th><th>三振</th><th>失点</th><th>被打率</th><th>被出塁率</th><th>K%</th><th>四死球%</th></tr></thead><tbody>${groups.map((g) => `<tr class="tap" ${g.a}><td class="l">${esc(g.l)}</td><td>${g.o.n}</td><td>${g.o.h}</td><td>${g.o.hr}</td><td>${g.o.bb + g.o.hbp}</td><td>${g.o.so}</td><td>${g.o.runs}</td><td><b>${f3(g.o.avg)}</b></td><td>${f3(g.o.obp)}</td><td>${pct(g.o.kp)}</td><td>${pct(g.o.bbp)}</td></tr>`).join('') || '<tr><td colspan="11" class="muted">記録なし</td></tr>'}</tbody></table></div>
      <div class="small muted">打者の左右は選手登録の「投打」から判定します（相手チームの打者も登録が必要です）。球数は、その打者に投げ始める前までの、その試合での投球数です。失点は、その打席のプレーで入った点です。棒や行を押すと、そのケースの場面が出ます。</div>`;
    const all = oppOf(rows);
    return [
      { k: 'off', l: '公式記録', ic: 'doc', sum: `防御率 ${fmt2(P.era)}`, body: official },
      { k: 'cnt', l: 'カウント別', ic: 'grid', sum: withP.length ? `${withP.length}人` : 'なし', body: cnt },
      { k: 'case', l: 'ケース別', ic: 'layers', sum: rows.length ? `被打率 ${f3(all.avg)}` : 'なし', body: caseHtml },
      { k: 'inn', l: 'イニング別失点', ic: 'bars', sum: pid ? A.P[pid].name : 'チーム・投手ごと', body: () => innRunsHtml(pid, y, cat) },
      pitGamesItem(pid, y, cat),
    ].filter(Boolean);
  };
  // 登板した試合：試合ごとの投手成績。押すとその試合で投げた場面の一覧
  const pitGamesItem = (pid, y, cat) => {
    const own = A.ownTeam();
    const list = [];
    for (const g of A.seasonAgg(y, cat).games) {
      const R = A.gameLine(g).r;
      const half = ourHalf(g) === 'top' ? 'bottom' : 'top';
      const order = [];
      for (const row of R.rows) if (row.half === half && row.pitcherId && A.P[row.pitcherId] && A.P[row.pitcherId].team_id === own.id && !order.includes(row.pitcherId)) order.push(row.pitcherId);
      for (const k of order) if (!pid || k === pid) list.push({ g, k, st: R.pitching[k] || {}, start: order[0] === k, rows: R.rows.filter((r) => r.pitcherId === k && (r.play.kind === 'pa' || r.play.kind === 'runner')) });
    }
    if (!list.length) return null;
    list.sort((a, b) => (b.g.date + (b.g.start_time || '')).localeCompare(a.g.date + (a.g.start_time || '')));
    const nG = new Set(list.map((x) => x.g.id)).size;
    const body = () => `<div class="glist">${list.map(({ g, k, st, start, rows }) => { const s0 = A.gameLine(g); return `<button type="button" class="gli" ${scn(`${A.P[k].name}：${A.fmtDate(g.date)} vs ${oppName(g)}の登板`, () => rows.map((row) => ({ g, row })))}>
        <div class="row"><span class="small muted">${esc(A.fmtDate(g.date))} ${esc(g.category || '')}</span><span class="sp"></span><span class="badge">${start ? '先発' : '救援'}</span>${s0.res ? `<span class="badge ${s0.res === '勝' ? 's-confirmed' : s0.res === '負' ? 's-cancelled' : ''}">${s0.res}</span>` : ''}</div>
        <div><b>vs ${esc(oppName(g))}</b>　<span class="small">${s0.our}-${s0.opp}</span>${pid ? '' : `　<b>${esc(A.P[k].name)}</b>`}</div>
        <div class="gstat small"><span>${ipText(st.outs || 0)}回</span><span>打者${st.BF || 0}</span><span>球数${st.NP || 0}</span><span>安打${st.H || 0}</span><span>四死球${(st.BB || 0) + (st.HBP || 0)}</span><span>三振${st.SO || 0}</span><span>失点${st.R || 0}</span><span>自責${st.ER || 0}</span></div></button>`; }).join('')}</div>
      <div class="small muted">試合を押すと、その試合で投げた場面（打者ごと）の一覧が出ます。そこから、スコアのその場面に移れます。</div>`;
    return { k: 'games', l: '登板した試合', ic: 'cal', sum: `${nG}試合`, body };
  };
  A.pitchAnalysisOn = {
    innMode: (el) => { innMode = el.value; keepOpen(); const y0 = scrollY; A.render(); scrollTo(0, y0); },
    panaS: (el) => { pana.sit = el.value; keepOpen(); const y0 = scrollY; A.render(); scrollTo(0, y0); },
    panaC: (el) => { pana.cnt = el.dataset.v; const y0 = scrollY; A.render(); scrollTo(0, y0); },
  };
  // ---------- 守備分析（ダイヤモンドでポジション別・エラー率）・走塁分析 ----------
  const POS9 = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const POS_NAME = { P: '投手', C: '捕手', '1B': '一塁', '2B': '二塁', '3B': '三塁', SS: '遊撃', LF: '左翼', CF: '中堅', RF: '右翼' };
  // ボックスの中心（幅・高さに対する％）。どの画面幅でも重ならないように間をあけてある
  const DIA_XY = { CF: [50, 10], LF: [17, 25], RF: [83, 25], SS: [31, 45], '2B': [69, 45], '3B': [15, 66], '1B': [85, 66], P: [50, 66], C: [50, 88] };
  const F0 = () => ({ OUTS: 0, PO: 0, A: 0, E: 0, DP: 0, FC: 0, G: 0 });
  const fpct = (x) => rate3(x.PO + x.A, x.PO + x.A + x.E);
  // ポジションごとの合計（pid があればその選手だけ）と、ポジションごとの選手
  const posAgg = (ag, pid) => {
    const pos = {}, who = {};
    for (const [k, m] of Object.entries(ag.fpos)) {
      if (pid && k !== pid) continue;
      for (const [p, x] of Object.entries(m)) {
        const t = (pos[p] = pos[p] || F0());
        for (const f of Object.keys(t)) t[f] += Number(x[f]) || 0;
        (who[p] = who[p] || []).push([k, x]);
      }
    }
    return { pos, who };
  };
  let fldCtx = null;
  const posSheet = (p) => {
    const { ag, pid, y, cat } = fldCtx;
    const { who } = posAgg(ag, pid);
    const list = (who[p] || []).slice().sort((a, b) => (b[1].OUTS || 0) - (a[1].OUTS || 0));
    const errs = (k, f) => ag.errs.filter((e) => e.pid === k && e.pos === p && f(e));
    const rows = list.map(([k, x]) => `<tr><td class="l">${esc(A.P[k].name)}</td><td>${x.G || 0}</td><td>${ipText(x.OUTS || 0)}</td><td>${x.PO || 0}</td><td>${x.A || 0}</td>${tdS(x.E || 0, `${A.P[k].name}（${POS_NAME[p]}）：失策`, () => errScenes(errs(k, (e) => e.cat !== 'fc')), 1)}<td>${x.DP || 0}</td>${tdS(x.FC || 0, `${A.P[k].name}（${POS_NAME[p]}）：FC`, () => errScenes(errs(k, (e) => e.cat === 'fc')))}<td><b>${fpct({ PO: x.PO || 0, A: x.A || 0, E: x.E || 0 })}</b></td></tr>`).join('');
    A.sheet(`<h2>${POS_NAME[p]}の守備${pid ? `：${esc(A.P[pid].name)}` : ''}</h2>
      <div class="ls"><table class="sttb nw"><thead><tr><th class="l">選手</th><th>試合</th><th>守備回</th><th>刺殺</th><th>補殺</th><th>失策</th><th>併殺</th><th>FC</th><th>守備率</th></tr></thead><tbody>${rows || '<tr><td colspan="9" class="muted">記録なし</td></tr>'}</tbody></table></div>
      <div class="small muted">失策・FCの数字を押すと、その場面の一覧が出ます。</div>`, { ...A.scnOn });
  };
  A.fldItems = (pid, y, cat) => {
    const ag = A.seasonAgg(y, cat);
    fldCtx = { ag, pid, y, cat };
    const { pos, who } = posAgg(ag, pid);
    const tot = Object.values(pos).reduce((t, x) => { for (const f of Object.keys(t)) t[f] += x[f]; return t; }, F0());
    if (!tot.OUTS && !tot.PO && !tot.A && !tot.E) return [];
    const nm = pid ? A.P[pid].name : 'チーム';
    // 1) ダイヤモンド
    const box = (p) => {
      const x = pos[p], [cx, cy] = DIA_XY[p];
      const main = !pid && who[p] ? who[p].slice().sort((a, b) => (b[1].OUTS || 0) - (a[1].OUTS || 0))[0][0] : '';
      const has = x && (x.OUTS || x.PO || x.A || x.E);
      return `<button type="button" class="fdb ${has ? '' : 'off'}" style="left:${cx}%;top:${cy}%" ${has ? `data-act="fdpos" data-v="${p}"` : 'disabled'}>
        <b>${POS_NAME[p]}${main ? `<small>${esc(A.P[main].name.split(/\s/)[0])}</small>` : ''}</b>
        <span>守備率 <em>${has ? fpct(x) : '-'}</em></span>
        <span>${has ? `刺${x.PO} 補${x.A} <i class="${x.E ? 'fde' : ''}">失${x.E}</i>` : '記録なし'}</span></button>`;
    };
    const dia = `<div class="fdia"><svg class="fdbg" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true"><path d="M50 116 L4 66 Q50 -12 96 66 Z" fill="#e3efe7"/><path d="M50 106 L26 80 L50 56 L74 80 Z" fill="#efe3d0" stroke="#d8c7a8" stroke-width=".6"/></svg>${POS9.map(box).join('')}</div>
      <div class="small muted">${pid ? `${esc(nm)}が守ったポジションごとの数字です。` : 'チーム全体のポジションごとの数字です（名前は、そのポジションを一番長く守った選手）。'}ポジションを押すと、選手ごとの内訳と失策の場面が見られます。守備率＝（刺殺＋補殺）÷（刺殺＋補殺＋失策）。</div>
      <div class="ls"><table class="sttb nw" style="margin-top:8px"><thead><tr><th class="l">守備</th><th>守備回</th><th>刺殺</th><th>補殺</th><th>失策</th><th>併殺</th><th>FC</th><th>守備率</th></tr></thead><tbody>${POS9.filter((p) => pos[p]).map((p) => { const x = pos[p]; const el = (f) => ag.errs.filter((e) => (!pid || e.pid === pid) && e.pos === p && f(e)); return `<tr><td class="l">${POS_NAME[p]}</td><td>${ipText(x.OUTS)}</td><td>${x.PO}</td><td>${x.A}</td>${tdS(x.E, `${nm}（${POS_NAME[p]}）：失策`, () => errScenes(el((e) => e.cat !== 'fc')), 1)}<td>${x.DP}</td>${tdS(x.FC, `${nm}（${POS_NAME[p]}）：FC`, () => errScenes(el((e) => e.cat === 'fc')))}<td><b>${fpct(x)}</b></td></tr>`; }).join('')}</tbody></table></div>`;
    // 2) エラー率
    const ownSide = (g) => ourHalf(g);
    const perGame = ag.games.slice().sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || ''))).map((g) => {
      const R = A.gameLine(g).r;
      const eTeam = (R.totals[ownSide(g)] || {}).E || 0;
      const mine = ag.errs.filter((e) => e.g.id === g.id && e.cat !== 'fc' && (!pid || e.pid === pid));
      return { g, e: pid ? mine.length : eTeam, mine };
    }).filter((x) => R0has(x.g));
    const nGames = pid ? (ag.fgames[pid] || 0) : perGame.length;
    const eAll = pid ? tot.E : perGame.reduce((t, x) => t + x.e, 0);
    const ch = tot.PO + tot.A + tot.E;
    const last = perGame.slice(-10).map((x) => ({ l: x.g.date.slice(5).replace('-', '/'), v: x.e, sub: '', a: x.mine.length ? scn(`${nm}：${A.fmtDate(x.g.date)}の失策`, () => errScenes(x.mine)) : '' }));
    const ppl = pid ? '' : `<h3 class="sub">選手ごとのエラー率</h3><div class="ls"><table class="sttb nw"><thead><tr><th class="l">選手</th><th>守備機会</th><th>失策</th><th>エラー率</th><th>守備率</th></tr></thead><tbody>${Object.keys(ag.fpos).map((k) => { const t = Object.values(ag.fpos[k]).reduce((s, x) => ({ PO: s.PO + (x.PO || 0), A: s.A + (x.A || 0), E: s.E + (x.E || 0) }), { PO: 0, A: 0, E: 0 }); return [k, t]; }).filter(([, t]) => t.PO + t.A + t.E).sort((a, b) => (b[1].E / (b[1].PO + b[1].A + b[1].E)) - (a[1].E / (a[1].PO + a[1].A + a[1].E))).map(([k, t]) => `<tr><td class="l">${esc(A.P[k].name)}</td><td>${t.PO + t.A + t.E}</td>${tdS(t.E, `${A.P[k].name}：失策`, () => errScenes(ag.errs.filter((e) => e.pid === k && e.cat !== 'fc')), 1)}<td>${pct(t.E / (t.PO + t.A + t.E))}</td><td>${fpct(t)}</td></tr>`).join('')}</tbody></table></div>`;
    const rate = `<div class="ptiles t4"><div class="ptile"><b>${pct(ch ? tot.E / ch : null)}</b><span>エラー率</span></div><div class="ptile"><b>${nGames ? (eAll / nGames).toFixed(2) : '-'}</b><span>1試合あたりの失策</span></div><div class="ptile${eAll ? ' tap' : ''}" ${eAll ? scn(`${nm}：失策`, () => errScenes(ag.errs.filter((e) => e.cat !== 'fc' && (!pid || e.pid === pid)))) : ''}><b>${eAll}</b><span>失策${pid ? '' : '（チーム）'}</span></div><div class="ptile"><b>${ch}</b><span>守備機会</span></div></div>
      <h3 class="sub">直近の試合の失策</h3>${vbars(last, String, '#c44936')}
      ${ppl}
      <div class="small muted">${pid ? '' : 'エラー率＝失策÷守備機会（刺殺＋補殺＋失策）。チームの失策は、イニング表の「失」の数（守った選手を記録していない失策も含む）です。エラー率は、守った選手を記録した打球（守備機会）から計算しています。'}</div>`;
    const errHtml = () => { const keep = errState.pid; errState.pid = pid || keep; const h = errBreakdown(ag); if (pid) errState.pid = keep; return h; };
    return [
      { k: 'dia', l: 'ポジション別', ic: 'game', sum: `守備率 ${fpct(tot)}`, body: dia },
      { k: 'rate', l: 'エラー率', ic: 'warn', sum: ch ? `エラー率 ${pct(tot.E / ch)}` : 'なし', body: rate },
      { k: 'err', l: '失策の内訳', ic: 'pie', sum: `${ag.errs.filter((e) => e.cat !== 'fc' && (!pid || e.pid === pid)).length}個`, body: errHtml },
    ];
  };
  const R0has = (g) => !!A.gameLine(g).r.rows.length;
  A.fldOn = {
    fdpos: (el) => posSheet(el.dataset.v),
    // 守備成績の表示切り替え（選手／項目／ポジション と、その中の選択）
    fldv: (el) => {
      const [p, q = ''] = location.hash.split('?');
      const u = new URLSearchParams(q);
      if (el.dataset.fv) { u.set('fv', el.dataset.fv); u.delete('fp'); }
      if (el.dataset.fp != null) u.set('fp', el.dataset.fp);
      const y0 = scrollY;
      history.replaceState(null, '', `${p}?${u}`);
      A.render();
      scrollTo(0, y0);
    },
  };

  // ---------- 守備成績：選手・項目・ポジションで切り替える ----------
  // 選手：ポジションごとの率（守備率・エラー率・9イニングあたりの守備機会）
  // 項目：選んだ項目で選手を並べる（棒グラフ）
  // ポジション：グラウンドの図から選ぶと、そのポジションを守った選手の一覧
  const FLD_ITEMS = [
    { k: 'pct', l: '守備率', ic: 'shield', rate: true, v: (x) => (x.PO + x.A + x.E ? (x.PO + x.A) / (x.PO + x.A + x.E) : null), f: (v) => v.toFixed(3).replace(/^0/, ''), note: '（刺殺＋補殺）÷（刺殺＋補殺＋失策）' },
    { k: 'ch', l: '守備機会', ic: 'glove', v: (x) => x.PO + x.A + x.E, f: String, note: '刺殺＋補殺＋失策' },
    { k: 'po', l: '刺殺', ic: 'check', v: (x) => x.PO, f: String, note: '打者・走者を自分でアウトにした数' },
    { k: 'a', l: '補殺', ic: 'arrow', v: (x) => x.A, f: String, note: '送球などでアウトに関わった数' },
    { k: 'e', l: '失策', ic: 'warn', v: (x) => x.E, f: String, low: true, note: '少ないほど上' },
    { k: 'dp', l: '併殺', ic: 'layers', v: (x) => x.DP, f: String, note: '併殺に関わった数' },
    { k: 'er', l: 'エラー率', ic: 'pie', rate: true, low: true, v: (x) => (x.PO + x.A + x.E ? x.E / (x.PO + x.A + x.E) : null), f: (v) => `${(v * 100).toFixed(1)}%`, note: '失策÷守備機会。少ないほど上' },
    { k: 'rf', l: 'RF', ic: 'target', rate: true, v: (x) => (x.OUTS ? ((x.PO + x.A) * 27) / x.OUTS : null), f: (v) => v.toFixed(2), note: '9イニングあたりの（刺殺＋補殺）。守備範囲の目安' },
    { k: 'inn', l: '守備回', ic: 'clock', v: (x) => x.OUTS, f: (v) => ipText(v), note: '守った回数' },
  ];
  const fsum = (m) => Object.values(m || {}).reduce((t, x) => { for (const f of Object.keys(t)) t[f] += Number(x[f]) || 0; return t; }, F0());
  A.fldBody = (ag, y, cat, q) => {
    fldCtx = { ag, pid: '', y, cat };
    const fv = q.get('fv') || 'player';
    const fp = q.get('fp') || '';
    const pids = Object.keys(ag.fpos).filter((k) => A.P[k]).map((k) => [k, fsum(ag.fpos[k])]).filter(([, t]) => t.OUTS || t.PO || t.A || t.E)
      .sort((a, b) => b[1].OUTS - a[1].OUTS);
    if (!pids.length) return '<div class="muted">守備（捕った選手）を記録した試合がありません</div>';
    const nm = (k) => esc(A.P[k].name);
    const tabs = `<div class="fvtabs">${[['player', '選手', 'team'], ['item', '項目', 'bars'], ['pos', 'ポジション', 'field']].map(([k, l, ic]) => `<button type="button" class="${fv === k ? 'on' : ''}" data-act="fldv" data-fv="${k}">${A.icon(ic)}<span>${l}</span></button>`).join('')}</div>`;
    const errsOf = (k, p) => ag.errs.filter((e) => e.pid === k && (!p || e.pos === p) && e.cat !== 'fc');
    const eCell = (v, k, p, label) => (v > 0 ? `<b class="tap fde" ${scn(`${A.P[k].name}${p ? `（${POS_NAME[p]}）` : ''}：${label}`, () => errScenes(errsOf(k, p)))}>${v}</b>` : `<b>${v}</b>`);
    let html = '';
    if (fv === 'player') {
      const cur = pids.find(([k]) => k === fp) || pids[0];
      const [k, t] = cur;
      const btns = `<div class="fvbtns">${pids.map(([id, x]) => `<button type="button" class="fvp ${id === k ? 'on' : ''}" data-act="fldv" data-fp="${esc(id)}"><i>${esc(A.numberOf(id) || '-')}</i><span>${nm(id)}</span><small>${FLD_ITEMS[0].v(x) == null ? '-' : FLD_ITEMS[0].f(FLD_ITEMS[0].v(x))}</small></button>`).join('')}</div>`;
      const ps = Object.entries(ag.fpos[k] || {}).filter(([, x]) => x.OUTS || x.PO || x.A || x.E).sort((a, b) => POS9.indexOf(a[0]) - POS9.indexOf(b[0]));
      const rateRow = (x) => ['pct', 'er', 'rf'].map((key) => { const it = FLD_ITEMS.find((i) => i.k === key); const v = it.v({ ...F0(), ...x }); return `<div class="fvr"><b>${v == null ? '-' : it.f(v)}</b><span>${it.l}</span></div>`; }).join('');
      const posCard = ([p, x0]) => { const x = { ...F0(), ...x0 }; return `<div class="fvcard"><div class="fvch"><b>${POS_NAME[p] || p}</b><span class="small muted">${x.G || 0}試合・${ipText(x.OUTS)}回</span></div>
        <div class="fvrates">${rateRow(x)}</div>
        <div class="fvnums"><span>刺殺 <b>${x.PO}</b></span><span>補殺 <b>${x.A}</b></span><span>失策 ${eCell(x.E, k, p, '失策')}</span><span>併殺 <b>${x.DP}</b></span><span>守備機会 <b>${x.PO + x.A + x.E}</b></span></div></div>`; };
      html = `${btns}<div class="fvsel"><div class="fvch"><b class="nm">${nm(k)}</b><span class="small muted">背番号 ${esc(A.numberOf(k) || '-')}・${ag.fgames[k] || t.G || 0}試合・${ipText(t.OUTS)}回</span><a class="sm btn" style="margin-left:auto" href="#/stats?y=${encodeURIComponent(y)}&c=${encodeURIComponent(cat)}&t=fld&p=${esc(k)}">守備分析 ›</a></div>
        <div class="fvcard tot"><div class="fvch"><b>合計</b><span class="small muted">${ps.length}ポジション</span></div><div class="fvrates">${rateRow(t)}</div>
        <div class="fvnums"><span>刺殺 <b>${t.PO}</b></span><span>補殺 <b>${t.A}</b></span><span>失策 ${eCell(t.E, k, '', '失策')}</span><span>併殺 <b>${t.DP}</b></span><span>守備機会 <b>${t.PO + t.A + t.E}</b></span></div></div>
        ${ps.map(posCard).join('')}</div>`;
    } else if (fv === 'item') {
      const it = FLD_ITEMS.find((i) => i.k === fp) || FLD_ITEMS[0];
      const btns = `<div class="fvbtns items">${FLD_ITEMS.map((i) => `<button type="button" class="fvi ${i === it ? 'on' : ''}" data-act="fldv" data-fp="${i.k}">${A.icon(i.ic)}<span>${i.l}</span></button>`).join('')}</div>`;
      const rows = pids.map(([k, t]) => [k, t, it.v(t)]).filter(([, , v]) => v != null);
      rows.sort((a, b) => (it.low ? a[2] - b[2] : b[2] - a[2]) || (b[1].PO + b[1].A + b[1].E) - (a[1].PO + a[1].A + a[1].E));
      const max = Math.max(...rows.map((r) => r[2]), 0) || 1;
      html = `${btns}<div class="fvsel"><div class="fvch"><b class="nm">${it.l}</b><span class="small muted">${esc(it.note)}</span></div>
        <div class="fvbars">${rows.map(([k, t, v], i) => `<div class="fvbar"><span class="rk">${i + 1}</span><span class="who">${nm(k)}</span><span class="bar"><i style="width:${Math.max(2, Math.round((v / max) * 100))}%"></i></span><b>${it.f(v)}</b>${it.rate ? `<small class="muted">機会${t.PO + t.A + t.E}</small>` : ''}</div>`).join('') || '<div class="small muted">対象の選手がいません</div>'}</div>
        ${it.rate ? '<div class="small muted" style="margin-top:6px">率は守備機会の少ない選手も並びます。右の「機会」の数もあわせて見てください。</div>' : ''}</div>`;
    } else {
      const { pos, who } = posAgg(ag, '');
      const cur = POS9.includes(fp) ? fp : '';
      const box = (p) => {
        const x = pos[p], [cx, cy] = DIA_XY[p];
        const has = x && (x.OUTS || x.PO || x.A || x.E);
        const main = has && who[p] ? who[p].slice().sort((a, b) => (b[1].OUTS || 0) - (a[1].OUTS || 0))[0][0] : '';
        return `<button type="button" class="fdb ${has ? '' : 'off'} ${p === cur ? 'on' : ''}" style="left:${cx}%;top:${cy}%" ${has ? `data-act="fldv" data-fp="${p}"` : 'disabled'}>
          <b>${POS_NAME[p]}${main ? `<small>${esc(A.P[main].name.split(/\s/)[0])}</small>` : ''}</b><span>守備率 <em>${has ? fpct(x) : '-'}</em></span><span>${has ? `${(who[p] || []).length}人` : '記録なし'}</span></button>`;
      };
      const dia = `<div class="fdia"><svg class="fdbg" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true"><path d="M50 116 L4 66 Q50 -12 96 66 Z" fill="#e3efe7"/><path d="M50 106 L26 80 L50 56 L74 80 Z" fill="#efe3d0" stroke="#d8c7a8" stroke-width=".6"/></svg>${POS9.map(box).join('')}</div>`;
      let list = '<div class="small muted">ポジションを押すと、そのポジションを守った選手ごとの成績が下に出ます。</div>';
      if (cur) {
        const ws = (who[cur] || []).slice().sort((a, b) => (b[1].OUTS || 0) - (a[1].OUTS || 0));
        list = `<div class="fvch"><b class="nm">${POS_NAME[cur]}</b><span class="small muted">${ws.length}人・チーム守備率 ${fpct(pos[cur])}</span></div>
          ${ws.map(([k, x0]) => { const x = { ...F0(), ...x0 }; return `<div class="fvcard"><div class="fvch"><b>${nm(k)}</b><span class="small muted">${x.G || 0}試合・${ipText(x.OUTS)}回</span></div>
            <div class="fvrates">${['pct', 'er', 'rf'].map((key) => { const it = FLD_ITEMS.find((i) => i.k === key); const v = it.v(x); return `<div class="fvr"><b>${v == null ? '-' : it.f(v)}</b><span>${it.l}</span></div>`; }).join('')}</div>
            <div class="fvnums"><span>刺殺 <b>${x.PO}</b></span><span>補殺 <b>${x.A}</b></span><span>失策 ${eCell(x.E, k, cur, '失策')}</span><span>併殺 <b>${x.DP}</b></span></div></div>`; }).join('')}`;
      }
      html = `${dia}<div class="fvsel">${list}</div>`;
    }
    return `${tabs}${html}<div class="small muted" style="margin-top:8px">守備（捕った選手）を記録した試合が対象です。失策の数字を押すと、その場面の一覧が出ます。RF＝9イニングあたりの（刺殺＋補殺）。</div>`;
  };

  // 走塁分析
  const STEAL = { 1: '二盗', 2: '三盗', 3: '本盗' };
  A.runItems = (pid, y, cat) => {
    const ag = A.seasonAgg(y, cat);
    const b = sumBat(ag, pid);
    if (!b.PA) return [];
    const nm = pid ? A.P[pid].name : 'チーム';
    const own = ownSet();
    const mineRunner = (row, bb) => { const x = row.basesBefore && (row.basesBefore[bb] || row.basesBefore[Number(bb)]); return x && x.player_id && own.has(x.player_id) && (!pid || x.player_id === pid) ? x.player_id : ''; };
    // 盗塁（塁別）
    const st = { 1: { ok: [], ng: [] }, 2: { ok: [], ng: [] }, 3: { ok: [], ng: [] } };
    const other = {};
    for (const it of allRows(y, cat)) {
      const { row } = it;
      if (row.play.kind !== 'runner') continue;
      const code = row.play.result;
      const d = destOf(row);
      for (const bb of ['1', '2', '3']) {
        if (!mineRunner(row, bb)) continue;
        const to = d[bb];
        if (code === 'SB' || code === 'CS') { if (to && to !== '-') st[bb][to === 'O' ? 'ng' : 'ok'].push(it); continue; }
        if (!to || to === '-') continue;
        const lab = `${(E.RUNNER_EVENTS[code] || {}).label || code}${to === 'O' ? 'でアウト' : 'で進塁'}`;
        (other[lab] = other[lab] || []).push(it);
      }
    }
    const reach = (b.H || 0) + (b.BB || 0) + (b.HBP || 0);
    const att = (b.SB || 0) + (b.CS || 0);
    const kv = (l, v, f) => (Number(v) > 0 && f ? `<div class="tap" ${scn(`${nm}：${l}`, f)}><span>${l}</span><b>${v}</b></div>` : `<div><span>${l}</span><b>${v}</b></div>`);
    const off = `<div class="ptiles t4"><div class="ptile"><b>${b.SB || 0}</b><span>盗塁</span></div><div class="ptile"><b>${pct(att ? b.SB / att : null)}</b><span>盗塁成功率</span></div><div class="ptile"><b>${b.R || 0}</b><span>得点</span></div><div class="ptile"><b>${pct(reach ? b.R / reach : null)}</b><span>生還率（得点÷出塁）</span></div></div>
      <div class="pkv">${kv('出塁', reach)}${kv('得点', b.R || 0, () => batScenes(pid, 'R', y, cat))}${kv('盗塁', b.SB || 0, () => batScenes(pid, 'SB', y, cat))}${kv('盗塁刺', b.CS || 0, () => batScenes(pid, 'CS', y, cat))}${kv('盗塁企図', att)}${kv('得点圏の打席', b.RPA || 0, () => batScenes(pid, 'RPA', y, cat))}</div>
      <div class="small muted">生還率は、出塁（安打・四球・死球）のうち得点できた割合の目安です（失策・野選での出塁や代走は含みません）。数字に下線があるものは、押すと場面の一覧が出ます。</div>`;
    const base = `<div class="ls"><table class="sttb nw"><thead><tr><th class="l">盗塁</th><th>企図</th><th>成功</th><th>失敗</th><th>成功率</th></tr></thead><tbody>${['1', '2', '3'].map((bb) => { const s0 = st[bb]; const n = s0.ok.length + s0.ng.length; return `<tr><td class="l">${STEAL[bb]}</td>${tdS(n, `${nm}：${STEAL[bb]}の企図`, () => [...s0.ok, ...s0.ng])}${tdS(s0.ok.length, `${nm}：${STEAL[bb]}の成功`, () => s0.ok, 1)}${tdS(s0.ng.length, `${nm}：${STEAL[bb]}の失敗`, () => s0.ng)}<td><b>${pct(n ? s0.ok.length / n : null)}</b></td></tr>`; }).join('')}</tbody></table></div>
      ${vbars(['1', '2', '3'].map((bb) => { const n = st[bb].ok.length + st[bb].ng.length; return { l: STEAL[bb], v: n ? st[bb].ok.length / n : null, sub: `${st[bb].ok.length}/${n}`, a: n ? scn(`${nm}：${STEAL[bb]}`, () => [...st[bb].ok, ...st[bb].ng]) : '' }; }), (v) => (v == null ? '-' : pct(v)), '#1baf7a')}
      <div class="small muted">棒は成功率です。走者のプレーで「盗塁」「盗塁死」と記録したものを、どの塁へ走ったかで分けています。</div>`;
    const oth = Object.keys(other).length ? `<div class="pkv">${Object.entries(other).sort((a2, b2) => b2[1].length - a2[1].length).map(([l, L]) => kv(l, L.length, () => L)).join('')}</div><div class="small muted">暴投・捕逸・ボークなど、盗塁以外の走者のプレーで動いた回数です。押すと場面の一覧が出ます。</div>` : '<div class="small muted">盗塁以外の走者のプレーの記録がありません。</div>';
    const list = pid ? null : (() => {
      const P = Object.entries(ag.bat).filter(([, s]) => (s.PA || 0) > 0).map(([k, s]) => ({ k, s, reach: (s.H || 0) + (s.BB || 0) + (s.HBP || 0), att: (s.SB || 0) + (s.CS || 0) })).sort((a2, b2) => (b2.s.SB || 0) - (a2.s.SB || 0) || (b2.s.R || 0) - (a2.s.R || 0));
      return `<div class="ls"><table class="sttb nw"><thead><tr><th class="l">選手</th><th>出塁</th><th>得点</th><th>生還率</th><th>盗塁</th><th>盗塁刺</th><th>成功率</th></tr></thead><tbody>${P.map((x) => `<tr><td class="l">${esc(A.P[x.k].name)}</td><td>${x.reach}</td>${tdS(x.s.R || 0, `${A.P[x.k].name}：得点`, () => batScenes(x.k, 'R', y, cat))}<td>${pct(x.reach ? (x.s.R || 0) / x.reach : null)}</td>${tdS(x.s.SB || 0, `${A.P[x.k].name}：盗塁`, () => batScenes(x.k, 'SB', y, cat), 1)}${tdS(x.s.CS || 0, `${A.P[x.k].name}：盗塁刺`, () => batScenes(x.k, 'CS', y, cat))}<td>${pct(x.att ? (x.s.SB || 0) / x.att : null)}</td></tr>`).join('')}</tbody></table></div>`;
    })();
    return [
      { k: 'off', l: '走塁成績', ic: 'doc', sum: `盗塁${b.SB || 0}・得点${b.R || 0}`, body: off },
      { k: 'base', l: '塁別の盗塁', ic: 'game', sum: att ? `成功率 ${pct(b.SB / att)}` : 'なし', body: base },
      { k: 'oth', l: '盗塁以外の走塁', ic: 'trend', sum: `${Object.values(other).reduce((t, L) => t + L.length, 0)}回`, body: oth },
      list ? { k: 'list', l: '選手別の走塁', ic: 'team', sum: `${Object.keys(ag.bat).length}人`, body: list } : null,
    ].filter(Boolean);
  };
  A.views.analysis = {
    tab: 'more',
    render(r) {
      const p = A.P[r.args[0]];
      if (!p) return '<div class="card">選手が見つかりません</div>';
      const y = r.q.has('y') ? r.q.get('y') : A.curSeason(), cat = r.q.get('c') || '';
      const years = [...new Set(A.S.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
      A.scnReset();
      const qs = (o) => `#/analysis/${p.id}?y=${encodeURIComponent(o.y ?? y)}&c=${encodeURIComponent(o.c ?? cat)}${r.q.get('s') ? `&s=${encodeURIComponent(r.q.get('s'))}` : ''}`;
      return {
        html: `<div class="row"><a class="small" href="#/stats?y=${encodeURIComponent(y)}&c=${encodeURIComponent(cat)}">‹ 集計</a><span class="sp"></span><a class="small" href="#/player/${esc(p.id)}">選手情報</a></div>
          <h1>打撃分析：${esc(p.name)}<span class="small muted">　${esc(p.throws_bats || '')}</span></h1>
          ${A.filterSel(y, cat)}
          ${A.analysisHtml(p.id, y, cat, r.q.get('s') || '')}`,
        on: { go: (el) => A.go(el.dataset.v), fy: (el) => A.go(qs({ y: el.value })), fc: (el) => A.go(qs({ c: el.value })), gfOpen: (el) => A.gameFilterSheet(el.dataset.v, (c) => A.go(qs({ c })), y), ...A.analysisOn, ...A.scnOn, ...A.iselOn },
      };
    },
  };

  // ---------- 月の出欠表（LINEで毎月作っていた出欠表に相当） ----------
  // 月の出欠表：タップした回答はすぐには保存せず、「保存する」で確認してからまとめて更新する
  const attDraft = {}; // event_id → status（自分の未保存の回答）
  const lsLeft = {};
  const lsTop = {}; // 月ごとの表の横スクロール位置
  A.views.attmonth = {
    tab: 'schedule',
    render(r) {
      const ym = r.q.get('m') || A.today().slice(0, 7);
      const evs = A.S.events.filter((e) => e.date.slice(0, 7) === ym && e.status !== 'cancelled' && !A.noRsvp(e));
      const mem0 = A.members();
      const mem = [...mem0.filter((p) => p.id === A.me.player_id), ...mem0.filter((p) => p.id !== A.me.player_id)];
      const mark = { yes: '○', no: '×', maybe: '△', unanswered: '' };
      const [y, m] = ym.split('-').map(Number);
      // 試合の列を色分け：公式戦=薄緑、練習試合・オープン戦=薄青
      const col = (e) => (e.type === 'official' ? 'gc-official' : e.type === 'open' ? 'gc-open' : e.type === 'lottery' ? 'gc-lottery' : e.type === 'drinks' ? 'gc-drinks' : '');
      const tag = (e) => (e.type === 'official' ? '<span class="gtag">公式</span>' : e.type === 'open' ? '<span class="gtag">練試</span>' : e.type === 'lottery' ? '<span class="gtag">抽選</span>' : e.type === 'drinks' ? '<span class="gtag">飲み会</span>' : '');
      const nGame = evs.filter((e) => A.isGameType(e.type)).length;
      const shift = (n) => new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
      const me = A.me.player_id;
      // 予定が消えた・他端末で同じ回答になったものは下書きから外す
      for (const id of Object.keys(attDraft)) if (!A.E[id] || A.attStatus('event', id, me) === attDraft[id]) delete attDraft[id];
      const changes = Object.keys(attDraft).map((id) => ({ e: A.E[id], from: A.attStatus('event', id, me), to: attDraft[id] })).sort((p, q) => p.e.date.localeCompare(q.e.date));
      const statusOf = (e, p) => (p.id === me && attDraft[e.id] ? attDraft[e.id] : A.attStatus('event', e.id, p.id));
      // 参加の人数（未保存の自分の回答も反映）。マネージャーは別に数える
      const yesCount = (e) => { const c = A.pmCount([...mem.filter((p) => statusOf(e, p) === 'yes'), ...A.obJoined('event', e.id)]); return `${c.p}${c.m || c.i || c.o ? `<div class="pmcol">${c.m ? `<span class="pmc pmc-m" title="マネージャー">${A.PMI.m}${c.m}</span>` : ''}${c.i ? `<span class="pmc pmc-i" title="故障${c.im ? `（うちマネージャー業務兼任${c.im}人）` : ''}">${A.PMI.i}${c.i}</span>` : ''}${c.o ? `<span class="pmc pmc-o" title="OB・引退">${A.PMI.o}${c.o}</span>` : ''}</div>` : ''}`; };
      const lbl = (s) => A.ATT[s] || '未回答';
      return {
        html: `<div class="row"><a class="small" href="#/schedule?v=month&m=${ym}">‹ 予定</a></div>
          <div class="row" style="margin:8px 0"><a class="btn sm" href="#/attmonth?m=${shift(-1)}">‹</a><b style="flex:1;text-align:center">${y}年${m}月の出欠表</b><a class="btn sm" href="#/attmonth?m=${shift(1)}">›</a></div>
          <p class="small muted">○参加 ×不参加 △未定 空欄＝未回答。自分の行（いちばん上）をタップして回答を選び、最後に「保存する」を押してください。</p>
          <div class="row small gleg"><span><i class="gc-official"></i>公式戦</span><span><i class="gc-open"></i>オープン戦</span><span><i class="gc-lottery"></i>抽選日</span><span><i class="gc-drinks"></i>飲み会</span><span class="sp"></span><span class="muted">今月の試合 ${nGame}試合</span></div>
          <a class="btn sm iline" href="#/attdrinks" style="margin-bottom:8px">${A.icon('beer')}飲み会の出欠表</a>
          <div class="card ls stk"><table><thead><tr><th class="l">名前</th>${evs.map((e) => `<th class="${col(e)}" title="${esc(A.eventTitle(e))}"><a href="#/event/${esc(e.id)}">${Number(e.date.slice(8))}<br>${A.DOW[A.dow(e.date)]}${tag(e)}</a></th>`).join('')}</tr>
          <tr class="totr"><th class="l small"><b>参加</b>${mem.some(A.isManagerOnly) || mem.some(A.isInjured) ? `<div class="tiny muted">上：プレイヤー</div>` : ''}</th>${evs.map((e) => `<th class="${col(e)}"><b>${yesCount(e)}</b></th>`).join('')}</tr></thead><tbody>
          ${mem.map((p) => `<tr class="${p.id === me ? 'merow' : ''}"><td class="l small">${esc(p.name)}${A.isInjured(p) ? ' ' + A.injTag(p, true) : ''}</td>${evs.map((e) => {
            const s = statusOf(e, p);
            const mine = p.id === me;
            return `<td class="st-${s} ${col(e)} ${mine ? 'mine' : ''} ${mine && attDraft[e.id] ? 'chg' : ''}" ${mine ? `data-act="cyc" data-id="${esc(e.id)}" style="cursor:pointer"` : ''}>${mark[s]}</td>`;
          }).join('')}</tr>`).join('')}</tbody></table></div>
          <button class="sm" data-act="copy">LINE用にコピー</button>
          ${changes.length ? `<div class="savebar"><div class="small" style="flex:1"><b>未保存の変更 ${changes.length}件</b><div class="muted">${changes.slice(0, 3).map((c) => `${esc(A.fmtDate(c.e.date))} ${lbl(c.from)}→${lbl(c.to)}`).join('、')}${changes.length > 3 ? ' ほか' : ''}</div></div>
            <button class="sm" data-act="undo">元に戻す</button><button class="sm primary" data-act="save">保存する</button></div>` : ''}`,
        on: {
          cyc: (el) => {
            const id = el.dataset.id;
            const orig = A.attStatus('event', id, me);
            const order = ['yes', 'no', 'maybe'];
            const cur = attDraft[id] || orig;
            const nx = order[(order.indexOf(cur) + 1) % 3];
            if (nx === orig) delete attDraft[id]; else attDraft[id] = nx;
            const y0 = window.scrollY; A.render(); window.scrollTo(0, y0);
          },
          undo: () => { if (!A.confirm('未保存の変更を元に戻しますか？')) return; for (const k of Object.keys(attDraft)) delete attDraft[k]; const y0 = window.scrollY; A.render(); window.scrollTo(0, y0); },
          save: async () => {
            const msg = `出欠を${changes.length}件更新してもよろしいですか？\n\n` + changes.map((c) => `${A.fmtDate(c.e.date)} ${A.eventTitle(c.e)}：${lbl(c.from)} → ${lbl(c.to)}`).join('\n');
            if (!A.confirm(msg)) return;
            try {
              for (const c of changes) {
                const cur = A.att('event', c.e.id, me) || {};
                await A.api('/api/attendance', { body: { target_type: 'event', target_id: c.e.id, player_id: me, status: c.to, late_time: cur.late_time, leave_time: cur.leave_time, comment: cur.comment } });
                delete attDraft[c.e.id];
              }
              A.toast(`出欠を${changes.length}件更新しました`);
            } catch (err) { A.toast(err.message, true); }
            await A.load();
            const y0 = window.scrollY; A.render(); window.scrollTo(0, y0);
          },
          copy: () => A.copy(`【${m}月の出欠】\n` + evs.map((e) => { const s = A.attSummary('event', e.id); return `${A.fmtDate(e.date)} ${A.eventTitle(e)}：参加${A.pmText(s.yes)} 未定${s.maybe.length} 未回答${s.unanswered.length}`; }).join('\n') + `\n${location.origin}/#/attmonth?m=${ym}`),
        },
        after(root) {
          // 表の横スクロール位置を保つ（タップしても左端に戻らないように）
          const ls = root.querySelector('.ls');
          A.stickTable(root);
          if (ls) { ls.scrollLeft = lsLeft[ym] || 0; ls.scrollTop = lsTop[ym] || 0; ls.addEventListener('scroll', () => { lsLeft[ym] = ls.scrollLeft; lsTop[ym] = ls.scrollTop; }, { passive: true }); }
          if (!changes.length) return;
          A.dirty = true; // 他端末の更新で画面が書き換わらないように
          A.leaveGuard = () => (Object.keys(attDraft).length ? `保存していない出欠の変更が${Object.keys(attDraft).length}件あります。保存せずに移動しますか？` : null);
          A.leaveDiscard = () => { for (const k of Object.keys(attDraft)) delete attDraft[k]; };
        },
      };
    },
  };

  // ---------- 飲み会の出欠表（確定した飲み会＋日程調整中の候補日。関係者も並べる） ----------
  const drDraft = {}; // key → status（'a:種類:ID' = 自分の回答 / 'g:ID:名前' = 関係者の回答）
  let drLeft = 0;
  let drTop = 0;
  A.views.attdrinks = {
    tab: 'schedule',
    render() {
      const today = A.today();
      const me = A.me.player_id;
      const lead = A.me.is_leader;
      const nk = (n) => String(n || '').replace(/[\s　]+/g, '');
      // 列：日程調整中（飲み会）の候補日と、30日前以降の飲み会
      const cols = [];
      for (const pl of A.S.polls.filter((x) => x.kind === 'drinks' && x.status === 'open')) {
        for (const o of A.S.poll_options.filter((x) => x.poll_id === pl.id)) cols.push({ type: 'option', id: o.id, date: o.date, title: pl.title, href: `#/poll/${pl.id}`, cand: true });
      }
      for (const e of A.S.events.filter((x) => x.type === 'drinks' && x.status !== 'cancelled' && x.date >= A.addDays(today, -30))) cols.push({ type: 'event', id: e.id, date: e.date, title: e.title || '飲み会', href: `#/event/${e.id}` });
      cols.sort((a, b) => a.date.localeCompare(b.date) || (a.cand ? 1 : -1));
      // 列の見出しを飲み会ごとにまとめる
      const groups = [];
      for (const c of cols) { const g = groups[groups.length - 1]; if (g && g.title === c.title && g.cand === !!c.cand && g.href === c.href) g.n++; else groups.push({ title: c.title, cand: !!c.cand, href: c.href, n: 1 }); }
      // 行：チームに登録されたことのある人全員（どの列でも対象外の人は出さない）
      const exOf = {}; for (const c of cols) exOf[c.id] = A.drinkExclude(c.type, c.id) || new Set();
      const inCol = (c, p) => !exOf[c.id].has(p.id);
      const mem1 = A.allPlayers().filter((p) => cols.some((c) => inCol(c, p)));
      const mem = [...mem1.filter((p) => p.id === me), ...mem1.filter((p) => p.id !== me)];
      const GA = A.S.guest_answers || [];
      const colIds = new Set(cols.map((c) => c.id));
      const gNames = [...new Map(GA.filter((g) => colIds.has(g.event_id)).map((g) => [nk(g.name), g.name])).values()];
      const gRow = (c, name) => GA.find((g) => g.event_id === c.id && nk(g.name) === nk(name));
      const mark = { yes: '○', no: '×', maybe: '△', unanswered: '' };
      const lbl = (s) => A.ATT[s] || '未回答';
      const mKey = (c) => `a:${c.type}:${c.id}`;
      const gKey = (c, n) => `g:${c.id}:${nk(n)}`;
      const mOrig = (c, pid) => A.attStatus(c.type, c.id, pid);
      const gOrig = (c, n) => (gRow(c, n) || {}).status || 'unanswered';
      const mStat = (c, p) => (p.id === me && drDraft[mKey(c)]) || mOrig(c, p.id);
      const gStat = (c, n) => drDraft[gKey(c, n)] || gOrig(c, n);
      // 消えた列・同じ回答になったものは下書きから外す
      for (const k of Object.keys(drDraft)) {
        const [t, a, b] = k.split(':');
        const c = cols.find((x) => x.id === (t === 'a' ? b : a));
        if (!c) { delete drDraft[k]; continue; }
        const orig = t === 'a' ? mOrig(c, me) : gOrig(c, gNames.find((n) => nk(n) === b) || b);
        if (orig === drDraft[k]) delete drDraft[k];
      }
      const changes = Object.keys(drDraft).map((k) => {
        const [t, a, b] = k.split(':');
        const c = cols.find((x) => x.id === (t === 'a' ? b : a));
        const name = t === 'a' ? A.pname(me) : gNames.find((n) => nk(n) === b) || b;
        return { k, t, c, name, from: t === 'a' ? mOrig(c, me) : gOrig(c, name), to: drDraft[k] };
      }).sort((p, q) => p.c.date.localeCompare(q.c.date));
      const yesN = (c) => mem.filter((p) => inCol(c, p) && mStat(c, p) === 'yes').length + gNames.filter((n) => gStat(c, n) === 'yes').length;
      const cell = (s, c, attrs, cls) => `<td class="st-${s} ${c.cand ? 'gc-cand' : 'gc-drinks'} ${cls}" ${attrs}>${mark[s]}</td>`;
      const head = `<tr><th class="l" rowspan="2">名前</th>${groups.map((g) => `<th colspan="${g.n}" class="${g.cand ? 'gc-cand' : 'gc-drinks'} dgh"><a href="${esc(g.href)}">${esc(g.title)}${g.cand ? '<span class="gtag">候補日</span>' : ''}</a></th>`).join('')}</tr>
        <tr>${cols.map((c) => `<th class="${c.cand ? 'gc-cand' : 'gc-drinks'}"><a href="${esc(c.href)}">${Number(c.date.slice(5, 7))}/${Number(c.date.slice(8))}<br>${A.DOW[A.dow(c.date)]}</a></th>`).join('')}</tr>
        <tr class="totr"><th class="l small"><b>参加</b></th>${cols.map((c) => `<th class="${c.cand ? 'gc-cand' : 'gc-drinks'}"><b>${yesN(c)}</b></th>`).join('')}</tr>`;
      const html = `<div class="row"><a class="small" href="#/attmonth">‹ 月の出欠表</a></div>
        <h1 class="ih">${A.icon('beer')}飲み会の出欠表</h1>
        <p class="small muted">○参加 ×不参加 △未定 空欄＝未回答 −＝対象外。チームに登録されたことのある人全員（OB・引退を含む）が対象です。自分の行（いちばん上）をタップして回答を選び、最後に「保存する」を押してください。${lead ? '関係者（アプリ外）の行もタップして代わりに変更できます。' : ''}</p>
        <div class="row small gleg"><span><i class="gc-drinks"></i>飲み会（確定）</span><span><i class="gc-cand"></i>日程調整中の候補日</span></div>
        ${cols.length ? `<div class="card ls stk"><table><thead>${head}</thead><tbody>
        ${mem.map((p, i) => { const mine = p.id === me; return `${p.active === '0' && p.id !== me && (i === 0 || mem[i - 1].active !== '0' || mem[i - 1].id === me) ? `<tr><td class="l small dsep" colspan="${cols.length + 1}">OB・引退</td></tr>` : ''}<tr class="${mine ? 'merow' : ''}"><td class="l small">${esc(p.name)}</td>${cols.map((c) => (inCol(c, p) ? cell(mStat(c, p), c, mine ? `data-act="cyc" data-k="${esc(mKey(c))}" style="cursor:pointer"` : '', `${mine ? 'mine' : ''} ${mine && drDraft[mKey(c)] ? 'chg' : ''}`) : `<td class="na ${c.cand ? 'gc-cand' : 'gc-drinks'}" title="対象外">−</td>`)).join('')}</tr>`; }).join('')}
        ${gNames.length ? `<tr><td class="l small dsep" colspan="${cols.length + 1}">関係者（アプリ外）</td></tr>` : ''}
        ${gNames.map((n) => `<tr><td class="l small">${esc(n)}<i class="gtagx">関係者</i></td>${cols.map((c) => cell(gStat(c, n), c, lead ? `data-act="cyc" data-k="${esc(gKey(c, n))}" style="cursor:pointer"` : '', drDraft[gKey(c, n)] ? 'chg' : '')).join('')}</tr>`).join('')}
        </tbody></table></div>`
        : '<div class="card muted">これからの飲み会・日程調整中の飲み会はありません</div>'}
        <p class="small muted">関係者は、ログイン画面の「飲み会の出欠入力をする」からパスワードなしで回答できます。</p>
        ${changes.length ? `<div class="savebar"><div class="small" style="flex:1"><b>未保存の変更 ${changes.length}件</b><div class="muted">${changes.slice(0, 3).map((c) => `${esc(A.fmtDate(c.c.date))} ${esc(c.name)} ${lbl(c.from)}→${lbl(c.to)}`).join('、')}${changes.length > 3 ? ' ほか' : ''}</div></div>
          <button class="sm" data-act="undo">元に戻す</button><button class="sm primary" data-act="save">保存する</button></div>` : ''}`;
      const rerender = () => { const y0 = window.scrollY; A.render(); window.scrollTo(0, y0); };
      return {
        html,
        on: {
          cyc: (el) => {
            const k = el.dataset.k;
            const [t, a, b] = k.split(':');
            const c = cols.find((x) => x.id === (t === 'a' ? b : a));
            const orig = t === 'a' ? mOrig(c, me) : gOrig(c, gNames.find((n) => nk(n) === b));
            const order = ['yes', 'no', 'maybe'];
            const nx = order[(order.indexOf(drDraft[k] || orig) + 1) % 3];
            if (nx === orig) delete drDraft[k]; else drDraft[k] = nx;
            rerender();
          },
          undo: () => { if (!A.confirm('未保存の変更を元に戻しますか？')) return; for (const k of Object.keys(drDraft)) delete drDraft[k]; rerender(); },
          save: async () => {
            const msg = `飲み会の出欠を${changes.length}件更新してもよろしいですか？\n\n` + changes.map((c) => `${A.fmtDate(c.c.date)} ${c.c.title}${c.c.cand ? '（候補日）' : ''} ${c.name}：${lbl(c.from)} → ${lbl(c.to)}`).join('\n');
            if (!A.confirm(msg)) return;
            try {
              const ops = [];
              for (const c of changes) {
                if (c.t === 'a') {
                  const cur = A.att(c.c.type, c.c.id, me) || {};
                  await A.api('/api/attendance', { body: { target_type: c.c.type, target_id: c.c.id, player_id: me, status: c.to, late_time: cur.late_time, leave_time: cur.leave_time, comment: cur.comment } });
                } else {
                  const r = gRow(c.c, c.name);
                  ops.push(r ? { op: 'update', table: 'guest_answers', id: r.id, data: { status: c.to } } : { op: 'create', table: 'guest_answers', data: { event_id: c.c.id, name: c.name, status: c.to, comment: '' } });
                }
              }
              if (ops.length) await A.api('/api/batch', { body: { ops } });
              for (const k of Object.keys(drDraft)) delete drDraft[k];
              A.toast(`飲み会の出欠を${changes.length}件更新しました`);
            } catch (err) { A.toast(err.message, true); }
            await A.load();
            rerender();
          },
        },
        after(root) {
          const ls = root.querySelector('.ls');
          A.stickTable(root);
          if (ls) { ls.scrollLeft = drLeft; ls.scrollTop = drTop; ls.addEventListener('scroll', () => { drLeft = ls.scrollLeft; drTop = ls.scrollTop; }, { passive: true }); }
          if (!changes.length) return;
          A.dirty = true;
          A.leaveGuard = () => (Object.keys(drDraft).length ? `保存していない飲み会の出欠の変更が${Object.keys(drDraft).length}件あります。保存せずに移動しますか？` : null);
          A.leaveDiscard = () => { for (const k of Object.keys(drDraft)) delete drDraft[k]; };
        },
      };
    },
  };

  // ---------- 設定 ----------
  const setOpen = new Set(); // 設定で開いている項目（画面を移っても覚えておく）
  A.views.settings = {
    tab: 'more',
    render() {
      const S = A.S.settings;
      const wd = Number(S.menu_deadline_weekday);
      return {
        html: `<h1>設定</h1>
          <div class="card"><b>自分</b><div class="small">${esc(A.me.name)}${A.rolesOf(A.P[A.me.player_id]).length ? '（' + esc(A.rolesOf(A.P[A.me.player_id]).join('・')) + '）' : A.me.is_leader ? '（管理者）' : ''}</div>
            <div class="row" style="margin-top:6px"><button class="sm" data-act="who">名前を変える</button><button class="sm" data-act="logout">ログアウト</button></div></div>
          ${A.pushCardHtml ? A.pushCardHtml() : ''}
          <details class="card fold" data-k="ops" ${setOpen.has('ops') ? 'open' : ''}><summary><b>運用の設定</b><span class="small muted">期限・練習時間・シーズン・審判・イニング</span></summary><form id="sf">
            <div class="grid2"><div><label class="f">メニュー共有期限の曜日</label><select name="menu_deadline_weekday">${A.DOW.map((d, i) => opt(i, d + '曜', wd)).join('')}</select></div>
            <div><label class="f">時刻</label><input type="time" name="menu_deadline_time" value="${esc(S.menu_deadline_time)}"></div></div>
            <div class="grid2"><div><label class="f">出欠の回答期限（何日前）</label><input type="number" name="rsvp_deadline_days" value="${esc(S.rsvp_deadline_days)}"></div>
            <div><label class="f">時刻</label><input type="time" name="rsvp_deadline_time" value="${esc(S.rsvp_deadline_time)}"></div></div>
            <div class="grid3"><div><label class="f">土曜の練習（分）</label><input type="number" name="practice_minutes_sat" value="${esc(S.practice_minutes_sat)}"></div>
            <div><label class="f">日曜（分）</label><input type="number" name="practice_minutes_sun" value="${esc(S.practice_minutes_sun)}"></div>
            <div><label class="f">その他（分）</label><input type="number" name="practice_minutes_default" value="${esc(S.practice_minutes_default)}"></div></div>
            <label class="f">現在のシーズン（ホームに表示する目標のシーズン）</label>
            <div class="row"><select name="season" style="flex:1">${opt('', '自動（その年。1月に切り替わる）', S.season || '')}${A.seasons().map((y) => opt(y, y + 'シーズン', S.season || '')).join('')}</select><button type="button" class="sm" data-act="addSeason">＋追加</button></div>
            <label class="f">オープン戦の審判が未確認のとき、何日前から警告するか</label><input type="number" name="umpire_alert_days" value="${esc(S.umpire_alert_days || 7)}">
            <label class="f">試合のイニング数（初期値）</label><select name="default_innings">${[5, 6, 7, 9].map((n) => opt(n, n + '回', S.default_innings)).join('')}</select>
            <div class="small muted">予定に開始・終了時刻がある場合は、その時間を練習時間として使います。</div>
            <button class="primary block" style="margin-top:8px" ${A.me.is_leader ? '' : 'disabled'}>保存</button></form></details>
          ${A.me.is_leader ? `<details class="card fold" data-k="pw" ${setOpen.has('pw') ? 'open' : ''}><summary><b>利用パスワードの変更</b></summary>
            <label class="f">現在のパスワード</label><input type="password" id="pw0">
            <label class="f">新しいパスワード</label><input type="password" id="pw1">
            <label class="chk"><input type="checkbox" id="pwlo">他の端末をログアウトさせる</label>
            <button class="block" data-act="pw">変更</button>
            <div class="small muted">パスワードはサーバーにハッシュ化して保存され、画面のプログラムには含まれません。</div></details>` : ''}
          <details class="card fold" data-k="data" ${setOpen.has('data') ? 'open' : ''}><summary><b>データ</b><span class="small muted">保存状態の確認、バックアップの書き出し・取り込み</span></summary>
            <div id="dstat" class="card small" style="margin:6px 0">保存状態を確認しています…</div>
            <a class="btn block" href="/api/export" style="margin-top:6px">全データを書き出す（バックアップ）</a>
            ${A.me.is_leader ? `<label class="f">旧アプリのデータ・バックアップを取り込む（JSON）</label><input type="file" id="imp" accept=".json,application/json">
            <div class="row" style="margin-top:6px"><button class="sm" data-act="dry">内容を確認</button><button class="sm primary" data-act="imp">取り込む</button></div>
            <div class="small muted">取り込み前に自動でバックアップを作成します。既存データは上書き・削除しません。</div>
            <pre class="share" id="impr" hidden></pre>` : ''}</details>
          <div class="small muted center">更新：他の端末の変更は約15秒ごとに自動で反映されます</div>`,
        on: {
          who: async () => { A.me = await A.api('/api/me', { body: {} }); A.render(); },
          logout: async () => { await A.api('/api/logout', { body: {} }); A.me = null; A.renderLogin(); },
          pw: async () => {
            await A.api('/api/password', { body: { current: document.getElementById('pw0').value, next: document.getElementById('pw1').value, logout_others: document.getElementById('pwlo').checked } });
            A.toast('パスワードを変更しました');
            A.render();
          },
          addSeason: async () => { if (await A.addSeason()) A.render(); },
          dry: () => doImport(true),
          imp: () => doImport(false),
        },
        after(root) {
          if (A.pushMount) A.pushMount(root);
          // データの保存状態（アップデートで消えていないか）
          A.api('/api/health').then((h) => {
            const d = h.data || {}; const c = d.counts || {}; const b = d.budget_balance || {};
            const el = root.querySelector('#dstat'); if (!el) return;
            const disk = d.persistent_disk === false ? '<b class="st-no">保存用ディスクが付いていません。アップデートのたびにデータが初期状態に戻ります。Render の設定を確認してください。</b>' : d.persistent_disk ? '<b class="st-yes">保存用ディスクに保存されています</b>' : '保存先：' + esc(d.data_dir || '');
            el.innerHTML = `<b>データの保存状態</b><div>${disk}</div>
              <div class="muted">データベース作成 ${esc(A.fmtDT(d.db_created_at || ''))}・最終起動 ${esc(A.fmtDT(d.last_started_at || ''))}</div>
              <div>選手 ${c.players}人・予定 ${c.events}件・出欠 ${c.attendance}件・試合 ${c.games}件</div>
              <div>部費の記録 ${c.budget_entries}件（選手部費 残高 ${A.yen ? A.yen(b.player) : b.player}／会社部費 ${A.yen ? A.yen(b.company) : b.company}）・集金 ${c.collections}件・物品購入 ${c.purchases}件</div>`;
          }).catch(() => {});
          root.querySelectorAll('details.fold').forEach((d) => d.addEventListener('toggle', () => { if (d.open) setOpen.add(d.dataset.k); else setOpen.delete(d.dataset.k); }));
          root.querySelector('#sf').onsubmit = async (ev) => {
            ev.preventDefault();
            await A.api('/api/settings', { body: A.form(ev.target) });
            await A.load();
            A.toast('保存しました');
            A.render();
          };
        },
      };
      async function doImport(dry) {
        const f = document.getElementById('imp').files[0];
        if (!f) return A.toast('ファイルを選択してください', true);
        const data = JSON.parse(await f.text());
        if (!dry && !A.confirm('取り込みます。よろしいですか？')) return;
        const res = await A.api('/api/import', { body: { data, dry_run: dry } });
        const out = document.getElementById('impr');
        out.hidden = false;
        out.textContent = (dry ? '【確認のみ・未反映】\n' : `【取り込み完了】バックアップ：${res.backup}\n`) + JSON.stringify(res.report, null, 2);
        if (!dry) await A.load();
      }
    },
  };
  // レポート出力（v-report.js）で使う計算
  A.RPT = { batCalc, pitCalc, fldCalc, f3, fmt2, pct, rate3, ipText, ourHalf, sumBat, BAT_M, PIT_M, avgOf, oppOf, countsPassed, dirOf, isHit, RES_GROUPS, pieChart, lineChart };
})();
