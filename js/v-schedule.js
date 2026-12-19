// 予定（年・月・日）、予定の登録・繰り返し登録・一括変更、出欠、日程調整
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  const opt = A.opt;

  // ---------- 予定一覧 ----------
  // LINE共有：選んだ予定をまとめてコピー（月をまたいで選べる）
  const picked = new Set();
  let pickMode = false;
  const card = (e) => A.eventCard(e, attLine(e), pickMode ? { on: picked.has(e.id) } : null);
  const shareText = () => {
    const evs = [...picked].map((id) => A.E[id]).filter(Boolean).sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || '')));
    const lines = ['【予定のお知らせ】'];
    for (const e of evs) {
      lines.push('', `■${A.fmtDate(e.date)} ${A.EVENT_TYPES[e.type] || ''}${e.status && e.status !== 'confirmed' ? `（${A.EVENT_STATUS[e.status]}）` : ''}`);
      const t = A.eventTitle(e);
      if (t && t !== A.EVENT_TYPES[e.type]) lines.push(`　${t}`);
      const tm = A.eventTime(e);
      if (tm) lines.push(`　${tm}`);
      if (e.place) lines.push(`　場所：${e.place}`);
      if (e.type === 'ground') lines.push(`　${e.start_time || ''}までにグラウンドを空けてください`);
      for (const n of A.groundNote(e)) if (n.clash) lines.push(`　※${n.text}`);
      if (e.status_note) lines.push(`　${e.status_note}`);
      if (e.note) lines.push(`　${e.note.replace(/\n/g, ' ')}`);
    }
    if (evs.some((e) => !A.noRsvp(e))) lines.push('', `出欠の回答はアプリから：${location.origin}/#/schedule`);
    return lines.join('\n');
  };

  A.views.schedule = {
    render(r) {
      const mode = r.q.get('v') || 'month';
      const ym = r.q.get('m') || A.today().slice(0, 7);
      const sel = r.q.get('d') || '';
      const seg = `<div class="seg">${[['month', '月'], ['year', '年'], ['list', '一覧']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-act="mode" data-v="${k}">${l}</button>`).join('')}</div>`;
      let html = `<div class="row"><h1 style="flex:1">予定</h1>${A.canEditEvents() ? '<button class="primary sm" data-act="new">＋予定</button>' : ''}</div>
        <div class="row" style="margin-bottom:8px">${A.canEditEvents() ? '<button class="sm" data-act="recur">＋繰り返し練習</button>' : ''}<a class="btn sm tbtn" href="#/tasks">${A.icon('check')}タスク${A.myTasksDue && A.myTasksDue().length ? `<i class="tbadge in">${A.myTasksDue().length}</i>` : ''}</a><a class="btn sm" href="#/polls">日程調整</a><a class="btn sm" href="#/attmonth?m=${ym}">月の出欠表</a></div>${seg}`;
      html += `<div class="row" style="margin:8px 0">${pickMode ? '<span class="small" style="flex:1">共有する予定をタップして選んでください（月をまたいで選べます）</span><button class="sm" data-act="pickEnd">やめる</button>' : '<span class="sp"></span><button class="sm line" data-act="pickStart">予定を選んでLINEで共有</button>'}</div>`;
      if (mode === 'month') html += month(ym, sel);
      else if (mode === 'year') html += year(Number(ym.slice(0, 4)));
      else html += list();
      if (pickMode) html += `<div class="savebar"><div class="small" style="flex:1"><b>${picked.size}件を選択中</b></div><button class="sm" data-act="pickCopy" ${picked.size ? '' : 'disabled'}>コピー</button><button class="sm line" data-act="pickLine" ${picked.size ? '' : 'disabled'}>LINEで送る</button></div>`;
      return {
        html,
        on: {
          mode: (el) => A.go(`#/schedule?v=${el.dataset.v}&m=${ym}`),
          mv: (el) => {
            const [y, m] = ym.split('-').map(Number);
            const d = new Date(Date.UTC(y, m - 1 + Number(el.dataset.n), 1));
            A.go(`#/schedule?v=month&m=${d.toISOString().slice(0, 7)}`);
          },
          yv: (el) => A.go(`#/schedule?v=year&m=${Number(ym.slice(0, 4)) + Number(el.dataset.n)}-01`),
          day: (el) => A.go(`#/schedule?v=month&m=${ym}&d=${el.dataset.d}`),
          new: () => A.go(`#/event-edit/new${sel ? '?date=' + sel : ''}`),
          recur: () => A.go('#/recur'),
          pickStart: () => { pickMode = true; picked.clear(); if (mode === 'year') A.go(`#/schedule?v=month&m=${ym}`); else A.render(); },
          pickEnd: () => { pickMode = false; picked.clear(); A.render(); },
          pick: (el) => { const id = el.dataset.id; if (picked.has(id)) picked.delete(id); else picked.add(id); const y0 = window.scrollY; A.render(); window.scrollTo(0, y0); },
          pickCopy: () => A.copy(shareText()),
          pickLine: () => A.lineShare(shareText()),
        },
      };
    },
  };

  function month(ym, sel) {
    const [y, m] = ym.split('-').map(Number);
    const first = `${ym}-01`;
    const start = A.addDays(first, -A.dow(first));
    const today = A.today();
    let cells = A.DOW.map((d, i) => `<div class="dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = A.addDays(start, i);
      if (i >= 35 && d.slice(0, 7) !== ym) break;
      const evs = A.S.events.filter((e) => e.date === d);
      cells += `<div class="d ${d.slice(0, 7) !== ym ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''}" data-act="day" data-d="${d}">
        <span class="${i % 7 === 0 ? 'sun' : i % 7 === 6 ? 'sat' : ''}">${Number(d.slice(8))}</span>
        <div class="dots">${evs.map((e) => `<i class="dot ${esc(e.type)} ${e.status === 'cancelled' ? 'x' : ''}"></i>`).join('')}${A.collectionsOn ? A.collectionsOn(d).map(() => '<i class="dot money"></i>').join('') : ''}${A.tasksOn ? A.tasksOn(d).map(() => '<i class="dot task"></i>').join('') : ''}</div></div>`;
    }
    const showDays = sel ? [sel] : null;
    const evs = A.S.events.filter((e) => (showDays ? e.date === sel : e.date.slice(0, 7) === ym));
    // 部費の集金期限（部費の管理で設定したもの）
    const colls = A.collectionsIn ? (sel ? A.collectionsOn(sel) : A.collectionsIn(ym)) : [];
    const tks = A.tasksIn ? (sel ? A.tasksOn(sel) : A.tasksIn(ym)) : [];
    return `<div class="row" style="margin:10px 0"><button class="sm" data-act="mv" data-n="-1">‹</button><b style="flex:1;text-align:center">${y}年${m}月</b><button class="sm" data-act="mv" data-n="1">›</button></div>
      <div class="cal">${cells}</div>
      <div class="small muted" style="margin-top:6px">${Object.entries(A.EVENT_TYPES).map(([k, v]) => `<i class="dot ${k}" style="display:inline-block"></i> ${v}`).join('　')}${A.collections && A.collections().length ? '　<i class="dot money" style="display:inline-block"></i> 集金期限' : ''}${(A.S.tasks || []).length ? '　<i class="dot task" style="display:inline-block"></i> タスクの締め切り' : ''}</div>
      <h2>${sel ? esc(A.fmtDate(sel)) + 'の予定' : `${m}月の予定（${evs.length}件）`}</h2>
      ${tks.map(A.taskCard).join('')}${colls.map(A.collectionCard).join('')}
      ${evs.map(card).join('') || (colls.length || tks.length ? '' : '<div class="card muted">予定はありません</div>')}`;
  }
  function attLine(e) {
    if (e.status === 'cancelled') return e.status_note ? `<div class="small st-no">${esc(e.status_note)}</div>` : '';
    const s = A.attSummary('event', e.id);
    const mine = A.me.player_id ? A.attStatus('event', e.id, A.me.player_id) : null;
    return `<div class="small"><span class="st-yes">参加${A.pmHtml(s.yes)}</span>・<span class="st-maybe">未定${s.maybe.length}</span>・<span class="muted">未回答${s.unanswered.length}</span>${mine ? `　自分：<b class="st-${mine}">${A.ATT[mine]}</b>` : ''}</div>`;
  }
  function year(y) {
    let html = `<div class="row" style="margin:10px 0"><button class="sm" data-act="yv" data-n="-1">‹</button><b style="flex:1;text-align:center">${y}年</b><button class="sm" data-act="yv" data-n="1">›</button></div>`;
    for (let m = 1; m <= 12; m++) {
      const ym = `${y}-${String(m).padStart(2, '0')}`;
      const evs = A.S.events.filter((e) => e.date.slice(0, 7) === ym);
      const cnt = {};
      evs.forEach((e) => { if (e.status !== 'cancelled') cnt[e.type] = (cnt[e.type] || 0) + 1; });
      html += `<a class="card link" href="#/schedule?v=month&m=${ym}"><div class="row"><b style="min-width:44px">${m}月</b>
        ${Object.entries(cnt).map(([k, n]) => `${A.evBadge(k)}<span class="small">${n}</span>`).join(' ') || '<span class="small muted">予定なし</span>'}</div>
        ${evs.filter((e) => e.type !== 'practice' && e.status !== 'cancelled').map((e) => `<div class="small">${esc(A.fmtDate(e.date))} ${esc(A.eventTitle(e))}${e.status === 'tentative' ? '（調整中）' : ''}</div>`).join('')}</a>`;
    }
    return html;
  }
  function list() {
    const evs = A.upcoming(0, true);
    const colls = A.collections ? A.collections().filter((c) => c.status !== 'closed' && c.deadline_date >= A.today()).sort((x, y) => x.deadline_date.localeCompare(y.deadline_date)) : [];
    const tks = (A.S.tasks || []).filter((t) => t.status !== 'closed' && t.deadline_date >= A.today()).sort((x, y) => x.deadline_date.localeCompare(y.deadline_date));
    return `<h2>今後の予定（${evs.length}件）</h2>${tks.map(A.taskCard).join('')}${colls.map(A.collectionCard).join('')}${evs.map(card).join('') || '<div class="card muted">予定はありません</div>'}`;
  }

  // 関係者向けのリンク（#/drinks/ID）をチームの人が開いたときは、予定の詳細へ
  A.views.drinks = { tab: 'schedule', render(r) { setTimeout(() => A.go(r.args[0] === 'poll' ? `#/poll/${r.args[1]}` : r.args[0] ? `#/event/${r.args[0]}` : '#/schedule'), 0); return ''; } };
  const drinkText = (e) => `【${e.title || '飲み会'}のご案内】\n${A.fmtDate(e.date)} ${e.start_time || ''}${e.end_time ? '〜' + e.end_time : ''}${e.place ? '\n場所：' + e.place : ''}\n出欠はこちらから入力してください（パスワード不要）。名前はフルネームを漢字かカタカナで入力してください。\n${location.origin}/#/drinks/${e.id}`;

  // ---------- 予定の詳細 ----------
  // ---------- 試しにオーダーを組む（参加者だけで・ダイヤモンドに置く） ----------
  const ORD_POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const ORD_NO = { P: 1, C: 2, '1B': 3, '2B': 4, '3B': 5, SS: 6, LF: 7, CF: 8, RF: 9 };
  // 球場の図（360×480の座標）。本塁(180,400)、塁間は対角95（一塁(275,305)・二塁(180,210)・三塁(85,305)）、
  // ファウルラインは本塁から45度、投手板は本塁から60.5/90の位置（二塁方向に約90）
  const OF_W = 360, OF_H = 500;
  const OF_PX = { LF: [64, 118], CF: [180, 62], RF: [296, 118], SS: [120, 198], '2B': [240, 198], '3B': [58, 268], '1B': [302, 268], P: [180, 318], C: [180, 456], DH: [306, 390], SC: [306, 462] };
  const ORD_XY = Object.fromEntries(Object.entries(OF_PX).map(([k, [x, y]]) => [k, [(x / OF_W) * 100, (y / OF_H) * 100]]));
  const ordFieldSvg = (() => {
    const H = [180, 400], B1 = [275, 305], B2 = [180, 210], B3 = [85, 305], M = [180, 400 - 95 * Math.SQRT2 * (60.5 / 90)];
    const R = 375, e = R / Math.SQRT2; // 外野フェンス（本塁中心）とファウルラインの交点
    const L = [H[0] - e, H[1] - e], Rt = [H[0] + e, H[1] - e];
    const fair = `M${H} L${L} A${R} ${R} 0 0 1 ${Rt} Z`;
    const dirtR = 95 * Math.SQRT2 * (95 / 90); // 内野の土の弧（投手板から95フィート）
    const g = 13; // 内野の芝を塁間より少し内側に
    const grass = `M${H[0]},${H[1] - g} L${B1[0] - g},${B1[1]} L${B2[0]},${B2[1] + g} L${B3[0] + g},${B3[1]} Z`;
    const base = ([x, y]) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" transform="rotate(45 ${x} ${y})" fill="#fff"/>`;
    return `<svg class="ofsvg" viewBox="0 0 ${OF_W} ${OF_H}" aria-hidden="true"><defs><clipPath id="ofair"><path d="${fair}"/></clipPath></defs>
      <rect width="${OF_W}" height="${OF_H}" fill="#5c9a58"/>
      <path d="${fair}" fill="#6fae6a"/>
      <circle cx="${M[0]}" cy="${M[1]}" r="${dirtR}" fill="#c9a77a" clip-path="url(#ofair)"/>
      <path d="${grass}" fill="#6fae6a"/>
      <circle cx="${M[0]}" cy="${M[1]}" r="13" fill="#c9a77a"/><rect x="${M[0] - 5}" y="${M[1] - 1}" width="10" height="2" fill="#fff"/>
      <circle cx="${H[0]}" cy="${H[1]}" r="20" fill="#c9a77a"/>
      <path d="M${H} L${L} M${H} L${Rt}" stroke="#fff" stroke-width="2" opacity=".85"/>
      <path d="M${H} L${B1} L${B2} L${B3} Z" fill="none" stroke="#fff" stroke-width="1.5" opacity=".7"/>
      ${base(B1)}${base(B2)}${base(B3)}
      <path d="M${H[0] - 5},${H[1] - 4} h10 v4 l-5,5 l-5,-5 Z" fill="#fff"/></svg>`;
  })();
  // 守備の交代（スコア入力）でも同じ球場の図と守備位置を使う
  A.fieldSvg = ordFieldSvg;
  A.FIELD_PCT = ORD_XY;
  const REL = ['P2', 'P3', 'P4'];
  const ordDraft = {};
  // 保存形式：{ dh, pos: { 守備位置: 選手ID }, ord: { 選手ID: 打順 } }（以前の打順リスト形式も読み込める）
  const ordInit = (e) => {
    let o = null;
    try { o = JSON.parse(e.trial_order || 'null'); } catch (x) { o = null; }
    if (o && Array.isArray(o.rows)) {
      const n = { dh: !!o.dh, pos: {}, ord: {} };
      o.rows.forEach((x, i) => { if (x.pid) { if (x.pos) n.pos[x.pos] = x.pid; n.ord[x.pid] = i + 1; } });
      if (o.dh && o.p) n.pos.P = o.p;
      o = n;
    }
    if (!o || !o.pos) o = { dh: false, pos: {}, ord: {} };
    o.ord = o.ord || {};
    o.rel = o.rel || {};
    o.scorer = o.scorer || '';
    return o;
  };
  let ordSel = null;
  let ordPend = null;
  // 名前を苗字と名前に分ける（空白があればそこで、なければ2文字目まで・5文字以上や「々」は3文字目まで）
  const ordSurname = (name) => {
    const n = String(name || '').replace(/[（(][^）)]*[）)]\s*$/, '').trim();
    const sp = n.split(/[\s　]+/);
    if (sp.length > 1) return [sp[0], sp.slice(1).join('')];
    const L = n.length <= 2 ? n.length : n.length >= 5 || n[2] === '々' ? 3 : 2;
    return [n.slice(0, L), n.slice(L)];
  };
  A.views.order = {
    tab: 'schedule',
    render(r) {
      const e = A.E[r.args[0]];
      if (!e) return '<div class="card">予定が見つかりません</div>';
      const o = (ordDraft[e.id] = ordDraft[e.id] || ordInit(e));
      const yes = A.attSummary('event', e.id).yes;
      const yesIds = new Set(yes.map((p) => p.id));
      const slots = o.dh ? [...ORD_POS, 'DH'] : ORD_POS;
      if (!o.dh) delete o.pos.DH;
      const posOf = (pid) => slots.find((k) => o.pos[k] === pid);
      const batters = slots.filter((k) => o.pos[k] && !(o.dh && k === 'P')).map((k) => o.pos[k]);
      // 表示は苗字だけ。同じ苗字がいるときは「苗字(名前の1文字目)」
      const pool = [...yes, ...Object.values(o.pos).filter((x) => x && !yesIds.has(x)).map((x) => A.P[x]).filter(Boolean)];
      const surCount = {};
      for (const p of pool) { const sn = ordSurname(p.name)[0]; surCount[sn] = (surCount[sn] || 0) + 1; }
      const short = (pid) => { const p = A.P[pid]; if (!p) return A.pname(pid) || ''; const [sn, gn] = ordSurname(p.name); return surCount[sn] > 1 && gn ? `${sn}(${gn[0]})` : sn; };
      const posName = (k) => (k === 'DH' ? '指名打者' : A.POS_FULL[k]);
      const posMark = (k) => (k === 'DH' ? '指' : A.POS_SHORT[k][0]);
      // 打順の重なり
      const ordCount = {};
      for (const pid of batters) { const n = o.ord[pid]; if (n) ordCount[n] = (ordCount[n] || 0) + 1; }
      const card = (k) => {
        const pid = o.pos[k];
        const [x, y] = ORD_XY[k];
        const pitcherOnly = o.dh && k === 'P';
        const n = pid && !pitcherOnly ? o.ord[pid] || '' : '';
        return `<div class="opcard pk-${k === 'DH' ? 'd' : A.POS_SHORT[k][1]}" style="left:${x}%;top:${y}%">
          <button type="button" class="opn" data-act="osel" data-v="${k}"><span class="dp">${posMark(k)}${k === 'DH' ? '' : `<i>${ORD_NO[k]}</i>`}</span><b class="${pid ? '' : 'empty'}">${pid ? esc(short(pid)) : '未定'}</b>${pid && A.isInjured(A.P[pid]) ? A.injTag(A.P[pid], true) : ''}</button>
          ${pid && !pitcherOnly ? `<button type="button" class="obat ${n ? 'on' : ''} ${n && ordCount[n] > 1 ? 'dup' : ''}" data-act="oob" data-k="${esc(pid)}">${n ? `${n}番` : '打順'}</button>` : pitcherOnly && pid ? '<span class="tiny muted">打席なし</span>' : ''}
        </div>`;
      };
      // 選んだ守備位置に入れる選手
      const relOf = (pid) => REL.find((k) => o.rel[k] === pid);
      const done = () => { ordSel = null; A.closeSheet(); A.render(); };
      const isMgr = (p) => !!p && (A.rolesOf(p).includes('マネージャー') || A.isManagerOnly(p) || (A.isInjured(p) && String(p.mgr_duty) === '1'));
      // スコアラー（マネージャーから選ぶ・DHの下）
      const openScorer = () => {
        const mg = yes.filter(isMgr), others = yes.filter((p) => !isMgr(p));
        const btn = (p) => { const at = posOf(p.id); return `<button type="button" class="${p.id === o.scorer ? 'on' : ''}" data-act="osc" data-v="${esc(p.id)}">${esc(p.name)}${at ? `<span class="tiny">（${posMark(at)}）</span>` : ''}</button>`; };
        A.sheet(`<h2>スコアラー</h2>
          <div class="small muted" style="margin-bottom:4px">マネージャー</div>
          <div class="chips">${mg.map(btn).join('') || '<span class="small muted">参加しているマネージャーがいません</span>'}</div>
          ${others.length ? `<details style="margin-top:8px"><summary class="small">ほかの参加者から選ぶ</summary><div class="chips" style="margin-top:6px">${others.map(btn).join('')}</div></details>` : ''}
          <div class="row" style="gap:6px;margin-top:10px">${o.scorer ? '<button class="ghost" data-act="oscrm">外す</button>' : ''}<span class="sp"></span><button data-act="oclose">閉じる</button></div>`, {
          oclose: done,
          oscrm: () => { o.scorer = ''; done(); },
          osc: (el) => { o.scorer = el.dataset.v; done(); },
        });
      };
      // 守備位置・継投に入れる選手を選ぶ（下から出る画面）
      const openPos = (k) => {
        ordSel = k;
        const isRel = REL.includes(k);
        const cur = isRel ? o.rel[k] : o.pos[k];
        const list = isRel ? yes.filter((p) => p.id !== o.pos.P && !A.isManagerOnly(p)) : yes;
        const title = isRel ? `${k.slice(1)}番手の投手` : `${posName(k)}${k === 'DH' ? '' : `（${ORD_NO[k]}）`}に入る選手`;
        A.sheet(`<h2>${title}</h2>
          <div class="chips">${list.map((p) => { const at = posOf(p.id), r = relOf(p.id); const note = isRel ? (r && p.id !== cur ? `${r.slice(1)}番手` : at ? posMark(at) : '') : at && p.id !== cur ? posMark(at) : ''; return `<button type="button" class="${p.id === cur ? 'on' : ''}" data-act="oput" data-v="${esc(p.id)}">${esc(p.name)}${note ? `<span class="tiny">（${note}）</span>` : ''}${A.isInjured(p) ? '<span class="tiny">（故障）</span>' : A.isOB(p) ? '<span class="tiny">（OB）</span>' : A.isManagerOnly(p) ? '<span class="tiny">（M）</span>' : ''}</button>`; }).join('') || '<span class="small muted">参加者がいません</span>'}</div>
          <div class="small muted" style="margin:6px 0">${isRel ? 'ほかの番手にいる選手を選ぶと、入れ替わります。' : 'ほかの守備位置にいる選手を選ぶと、入れ替わります。'}</div>
          <div class="row" style="gap:6px">${cur ? '<button class="ghost" data-act="orm">外す</button>' : ''}<span class="sp"></span><button data-act="oclose">閉じる</button></div>`, {
          oclose: done,
          orm: () => { if (isRel) delete o.rel[k]; else delete o.pos[k]; done(); },
          oput: (el) => {
            const pid = el.dataset.v;
            if (isRel) {
              const r = relOf(pid);
              if (r && r !== k) { if (cur) o.rel[r] = cur; else delete o.rel[r]; }
              o.rel[k] = pid;
            } else {
              const from = posOf(pid);
              if (from && from !== k) { if (cur) o.pos[from] = cur; else delete o.pos[from]; }
              o.pos[k] = pid;
              // 打順がまだなら、続けて打順を選ぶ
              if (!o.ord[pid] && !(o.dh && k === 'P')) ordPend = { t: 'ord', pid };
            }
            done();
          },
        });
      };
      // 打順を選ぶ（1〜9のボタン、埋まった打順は灰色）
      const openOrd = (pid) => {
        const taken = {};
        for (const x of batters) if (x !== pid && o.ord[x]) taken[o.ord[x]] = x;
        const cur = o.ord[pid];
        A.sheet(`<h2>${esc(short(pid))}の打順</h2>
          <div class="ogrid">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `<button type="button" class="${Number(cur) === i ? 'on' : ''} ${taken[i] ? 'taken' : ''}" data-act="oset" data-v="${i}"><b>${i}</b><span>${taken[i] ? esc(short(taken[i])) : '&nbsp;'}</span></button>`).join('')}</div>
          <div class="small muted" style="margin:6px 0">灰色はほかの選手が入っている打順です。押すと入れ替わります。</div>
          <div class="row" style="gap:6px">${cur ? '<button class="ghost" data-act="ounset">打順を外す</button>' : ''}<span class="sp"></span><button data-act="oclose">閉じる</button></div>`, {
          oclose: done,
          ounset: () => { delete o.ord[pid]; done(); },
          oset: (el) => {
            const n = Number(el.dataset.v), t = taken[n];
            if (t) { if (cur) o.ord[t] = Number(cur); else delete o.ord[t]; }
            o.ord[pid] = n;
            done();
          },
        });
      };
      // 登録ポジション別の参加者（置いた人は灰色）
      const regRows = ORD_POS.map((k) => [A.POS_SHORT[k][0], yes.filter((p) => A.positionsOf(p).includes(k)), A.POS_SHORT[k][1]]);
      const mgrs = yes.filter(isMgr);
      if (mgrs.length) regRows.push(['ス', mgrs, 'm']);
      const noReg = yes.filter((p) => !A.positionsOf(p).length);
      if (noReg.length) regRows.push(['未', noReg, 'd']);
      const regHtml = `<div class="card oreg"><div class="oregh">登録ポジション別の参加者<span class="tiny muted">（置いた人は灰色）</span></div>${regRows.map(([lab, l, cat]) => `<div class="oregr pk-${cat}"><span class="dp">${lab}</span><div>${l.map((p) => `<span class="onm ${(cat === 'm' ? o.scorer === p.id : posOf(p.id)) ? 'used' : ''}">${esc(short(p.id))}</span>`).join('') || '<span class="muted">－</span>'}</div></div>`).join('')}<div class="tiny muted" style="margin-top:4px">ス＝スコアラーになれるマネージャー　未＝ポジション未登録</div></div>`;
      // 打順の一覧と注意
      const byOrd = Array.from({ length: 9 }, (_, i) => batters.filter((pid) => Number(o.ord[pid]) === i + 1));
      const warn = [];
      for (const [n, c] of Object.entries(ordCount)) if (c > 1) warn.push(`${n}番が${c}人います`);
      const noOrd = batters.filter((pid) => !o.ord[pid]);
      if (noOrd.length) warn.push(`打順が決まっていない選手：${noOrd.map(short).join('・')}`);
      if (o.scorer && !yesIds.has(o.scorer)) warn.push(`スコアラーの${A.pname(o.scorer)}さんは参加になっていません`);
      for (const pid of Object.values(o.pos)) if (pid && !yesIds.has(pid)) warn.push(`${A.pname(pid)}さんは参加になっていません`);
      const bench = yes.filter((p) => !posOf(p.id));
      return {
        html: `<div class="row"><a class="small" href="#/event/${esc(e.id)}">‹ 予定に戻る</a></div>
          <h1>オーダーを組む（試し）</h1>
          <div class="small muted">${esc(A.fmtDate(e.date))} ${esc(A.eventTitle(e))}・参加 ${A.pmHtml(yes)} 人から選びます</div>
          <div class="row" style="gap:6px;margin:8px 0"><label class="chk"><input type="checkbox" data-chg="odh" ${o.dh ? 'checked' : ''}>DH（指名打者）あり</label><span class="sp"></span><button class="sm" data-act="oauto">守備位置から自動で組む</button></div>
          <div class="small muted">守備位置をタップして選手を置き、名前の下の「打順」を押して選びます。投手の順番は左下で選びます。</div>
          <div class="ofield">${ordFieldSvg}${slots.map(card).join('')}
            <div class="opcard pk-m scc" style="left:${ORD_XY.SC[0]}%;top:${ORD_XY.SC[1]}%"><button type="button" class="opn" data-act="oscore"><span class="dp">スコアラー</span><b class="${o.scorer ? '' : 'empty'}">${o.scorer ? esc(short(o.scorer)) : '未定'}</b></button></div>
            <div class="opcard prel pk-p"><span class="dp">投手の順番</span>
              <div class="prl"><i>先発</i><b class="${o.pos.P ? '' : 'empty'}">${o.pos.P ? esc(short(o.pos.P)) : '未定'}</b></div>
              ${REL.map((k) => `<button type="button" class="prl" data-act="osel" data-v="${k}"><i>${k.slice(1)}番手</i><b class="${o.rel[k] ? '' : 'empty'}">${o.rel[k] ? esc(short(o.rel[k])) : '－'}</b></button>`).join('')}
            </div></div>
          ${warn.length ? `<div class="card alert small">${warn.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}
          ${regHtml}
          <div class="card fcard">
          ${A.fsec('打順', `${batters.filter((pid) => o.ord[pid]).length}/9`, `<ol class="olist">${byOrd.map((l, i) => `<li><b>${i + 1}</b>${l.length ? l.map((pid) => `${posMark(posOf(pid))} ${esc(A.pname(pid))}`).join('／') : '<span class="muted">－</span>'}</li>`).join('')}${o.dh && o.pos.P ? `<li><b>投</b>${esc(A.pname(o.pos.P))}</li>` : ''}</ol>`, false)}
          ${A.fsec('控え', `${bench.length}人`, bench.length ? `<div>${bench.map((p) => `<span class="badge ${A.isInjured(p) ? 'injb' : A.isManagerOnly(p) ? 'mgr' : ''}" style="margin:2px">${A.injTag(p)}${esc(p.name)}${relOf(p.id) ? `（${relOf(p.id).slice(1)}番手）` : ''}${o.scorer === p.id ? '（スコアラー）' : ''}</span>`).join('')}</div>` : '<div class="small muted">いません</div>', false)}
          </div>
          <div class="row" style="gap:6px;margin-top:10px"><button class="primary" data-act="osave">保存してチームに見せる</button><button data-act="ocopy">LINE用にコピー</button><button class="ghost" data-act="oclear">クリア</button></div>
          <div class="small muted" style="margin-top:6px">${e.trial_order ? '保存されたオーダーをもとに表示しています。変えても「保存」を押すまではチームには見えません。' : '保存しなければ、自分の端末だけで試せます。'}</div>`,
        after: () => {
          if (!ordPend) return;
          const x = ordPend;
          ordPend = null;
          if (x.t === 'ord') openOrd(x.pid); else openPos(x.k);
        },
        on: {
          osel: (el) => openPos(el.dataset.v),
          oob: (el) => openOrd(el.dataset.k),
          oscore: () => openScorer(),
          odh: (el) => { o.dh = el.checked; if (o.dh && !o.pos.DH) ordPend = { t: 'pos', k: 'DH' }; A.render(); },
          oauto: () => {
            if (Object.keys(o.pos).length && !A.confirm('今のオーダーを消して、守備位置から自動で組みますか？')) return;
            const left = yes.filter((p) => !A.isManagerOnly(p) && !A.isInjured(p));
            const asg = {};
            const want = o.dh ? ['P', 'C', 'SS', '2B', 'CF', '3B', '1B', 'LF', 'RF', 'DH'] : ['P', 'C', 'SS', '2B', 'CF', '3B', '1B', 'LF', 'RF'];
            for (const rank of [0, 1, 2]) for (const k of want) {
              if (asg[k]) continue;
              const ix = left.findIndex((p) => A.positionsOf(p)[rank] === k);
              if (ix >= 0) asg[k] = left.splice(ix, 1)[0].id;
            }
            for (const k of want) if (!asg[k] && left.length) asg[k] = left.shift().id;
            o.pos = asg;
            o.ord = {};
            o.rel = {};
            o.scorer = (yes.find((p) => A.isManagerOnly(p)) || yes.find(isMgr) || {}).id || '';
            ordSel = null;
            A.render();
            A.toast('守備位置（選手登録のメイン→サブの順）をもとに置きました。打順は名前の下の「打順」から選んでください');
          },
          oclear: () => { if (!A.confirm('オーダーをクリアしますか？（保存済みのものは消えません）')) return; ordDraft[e.id] = { dh: o.dh, pos: {}, ord: {}, rel: {}, scorer: '' }; ordSel = null; A.render(); },
          osave: async () => {
            const keep = {};
            for (const pid of batters) if (o.ord[pid]) keep[pid] = o.ord[pid];
            const rel = {};
            for (const k of REL) if (o.rel[k] && o.rel[k] !== o.pos.P) rel[k] = o.rel[k];
            await A.update('events', e.id, { trial_order: JSON.stringify({ dh: o.dh, pos: o.pos, ord: keep, rel, scorer: o.scorer || '' }) }, 'オーダーを保存しました');
            A.render();
          },
          ocopy: () => {
            const lines = byOrd.map((l, i) => `${i + 1}番 ${l.length ? l.map((pid) => `${posMark(posOf(pid))} ${A.pname(pid)}`).join('／') : '（未定）'}`);
            if (o.dh) lines.push(`投手 ${o.pos.P ? A.pname(o.pos.P) : '（未定）'}`);
            const rl = REL.filter((k) => o.rel[k]).map((k) => `${k.slice(1)}番手 ${A.pname(o.rel[k])}`);
            if (rl.length) lines.push(`継投：先発 ${o.pos.P ? A.pname(o.pos.P) : '（未定）'} → ${rl.join(' → ')}`);
            if (o.scorer) lines.push(`スコアラー ${A.pname(o.scorer)}`);
            const bn = bench.filter((p) => p.id !== o.scorer);
            if (bn.length) lines.push(`控え：${bn.map((p) => p.name).join('、')}`);
            A.copy(`【オーダー（試し）】${A.fmtDate(e.date)} ${A.eventTitle(e)}\n${lines.join('\n')}`);
          },
        },
      };
    },
  };

  A.views.event = {
    tab: 'schedule',
    render(r) {
      const e = A.E[r.args[0]];
      if (!e) return '<div class="card">予定が見つかりません（削除された可能性があります）</div>';
      const me = A.me.player_id;
      const s = A.attSummary('event', e.id);
      const mine = me ? A.att('event', e.id, me) || {} : {};
      const dl = A.rsvpDeadline(e);
      const series = e.series_id ? A.S.events.filter((x) => x.series_id === e.series_id) : [];
      const menus = A.menusOf(e.id);
      const game = e.game_id && A.G[e.game_id];
      let html = `<div class="row"><a href="#/schedule?v=month&m=${e.date.slice(0, 7)}&d=${e.date}" class="small">‹ 予定</a><span class="sp"></span>${e.type === 'drinks' ? '<a class="btn sm" href="#/attdrinks">全体の出欠確認</a>' : ''}${A.canEditEvent(e) ? `<a class="btn sm" href="#/event-edit/${esc(e.id)}">編集</a>` : ''}</div>
      <div class="card ${e.status === 'cancelled' ? 'cancelled' : A.evTone(e)}">
        <div class="row">${A.evBadge(e.type)}${A.stBadge(e.status) || '<span class="badge s-confirmed">確定</span>'}${series.length ? `<span class="badge">繰り返し ${series.length}回</span>` : ''}</div>
        <div class="title" style="font-size:19px">${esc(A.eventTitle(e))}</div>
        ${e.status_note ? `<div class="small st-no">${esc(e.status_note)}</div>` : ''}
        <dl class="kv" style="margin-top:8px">
          <dt>日付</dt><dd>${esc(A.fmtDate(e.date, true))}</dd>
          ${e.meet_time ? `<dt>集合</dt><dd>${esc(e.meet_time)}</dd>` : ''}
          ${e.start_time ? `<dt>時間</dt><dd>${esc(e.start_time)}${e.end_time ? '–' + esc(e.end_time) : ''}</dd>` : ''}
          ${e.place || A.safeUrl(e.place_url) ? `<dt>場所</dt><dd>${esc(e.place || '')}${A.safeUrl(e.place_url) ? `<div><a href="${esc(A.safeUrl(e.place_url))}" target="_blank" rel="noopener">お店・地図を開く</a></div>` : ''}</dd>` : ''}
          ${e.type === 'drinks' && e.fee ? `<dt>会費</dt><dd>${esc(e.fee)}</dd>` : ''}
          ${e.type === 'drinks' && A.orgIds(e).length ? `<dt>幹事</dt><dd>${esc(A.orgNames(e))}</dd>` : ''}
          ${e.opponent_team_id || e.opponent_name ? `<dt>対戦相手</dt><dd>${esc(A.teamName(e.opponent_team_id, e.opponent_name))}</dd>` : ''}
          ${e.type === 'ground' ? `<dt>使用するチーム</dt><dd><b>${esc(e.ground_team || '他チーム')}</b></dd>` : ''}
          ${e.owner ? `<dt>${e.type === 'ground' ? '窓口' : '担当'}</dt><dd>${esc(e.owner)}</dd>` : ''}
          ${A.isSelfPractice(e) ? '<dt>練習</dt><dd>自主練（練習メニューの共有期限の対象外）</dd>' : ''}
          ${e.note ? `<dt>備考</dt><dd style="white-space:pre-wrap">${esc(e.note)}</dd>` : ''}
        </dl>
        ${!A.canEditEvents() ? '' : `<div class="row" style="margin-top:10px">${['confirmed', 'tentative', 'postponed', 'cancelled'].filter((k) => k !== (e.status || 'confirmed')).map((k) => `<button class="sm ${k === 'cancelled' ? 'danger' : ''}" data-act="status" data-v="${k}">${A.EVENT_STATUS[k]}にする</button>`).join('')}</div>`}
        ${e.type === 'practice' && A.videos(e).length ? `<div style="margin-top:8px"><div class="small muted">練習の動画</div>${A.videoBtns(e, 'practice')}</div>` : ''}
        ${game && game.video === '1' && A.videos(game).length ? `<div style="margin-top:8px"><div class="small muted">試合の動画（試合記録に登録）</div>${A.videoBtns(game, 'game')}</div>` : ''}
        ${A.metaLine(e)}
      </div>`;

      // 審判の準備（練習試合）
      if (e.type === 'open' && e.status !== 'cancelled') {
        const us = e.umpire_status || 'undecided';
        const done = e.umpire_done === '1' || us === 'none';
        const days = Math.round((Date.parse(e.date) - Date.parse(A.today())) / 86400e3);
        html += `<h2>審判の準備${done ? '<span class="badge s-confirmed">確認済み</span>' : `<span class="badge ump ${A.umpireAlert(e) ? 'on' : ''}">未確認</span>`}</h2>
          <div class="card ${done ? '' : A.umpireAlert(e) ? 'alert' : 'warn'}">
            ${done ? '' : `<div class="small ${A.umpireAlert(e) ? 'st-no' : 'muted'}" style="margin-bottom:6px">${days >= 0 ? `試合まであと${days}日。` : ''}${us === 'opponent' ? '相手チームが準備してくれるか、確認が取れたらチェックしてください。' : '審判を誰が準備するか決めて、手配できたらチェックしてください。'}</div>`}
            <div class="chips">${Object.entries(A.UMP).map(([k, v]) => `<button class="${us === k ? 'on' : ''}" data-act="ump" data-v="${k}">${v}</button>`).join('')}</div>
            <div class="row" style="margin-top:8px"><input id="umpn" value="${esc(e.umpire_note || '')}" placeholder="メモ（例：球審・塁審2人／〇〇さんに依頼済み）"><button class="sm" data-act="umpNote">保存</button></div>
            ${us !== 'none' ? `<div class="row" style="margin-top:8px"><span class="small" style="flex:none">担当</span>${A.ownerSelect('umpire_owner', e.umpire_owner, 'data-chg="umpOwner" style="flex:1"')}</div>
            <label class="chk ump-done"><input type="checkbox" data-chg="umpDone" ${e.umpire_done === '1' ? 'checked' : ''}>${us === 'opponent' ? '相手チームの準備を確認済み' : '手配済み'}</label>` : ''}
          </div>`;
        // お礼品（審判へ・相手チームへ）
        const gdl = A.giftDeadline(e);
        const allDone = A.GIFTS.every(([k]) => !A.giftNeeds(e, k));
        html += `<h2>お礼品の準備${allDone ? '<span class="badge s-confirmed">準備済み</span>' : `<span class="badge ump ${A.GIFTS.some(([k]) => A.giftAlert(e, k)) ? 'on' : ''}">未準備あり</span>`}<span class="sp"></span><span class="small ${A.GIFTS.some(([k]) => A.giftOverdue(e, k)) ? 'st-no' : 'muted'}">期限 ${esc(A.fmtDate(gdl))}</span></h2>`;
        for (const [k, label] of A.GIFTS) {
          const st = e[`gift_${k}_status`] || '';
          const gdone = st === 'none' || e[`gift_${k}_done`] === '1';
          html += `<div class="card gift ${gdone ? '' : A.giftAlert(e, k) ? 'alert' : 'warn'}">
            <div class="row"><b style="flex:1">${label}</b>${gdone ? `<span class="badge s-confirmed">${st === 'none' ? '不要' : '準備済み'}</span>` : A.giftOverdue(e, k) ? '<span class="badge s-cancelled">期限切れ</span>' : '<span class="badge ump">未準備</span>'}</div>
            <div class="chips" style="margin-top:6px"><button class="${st === 'need' ? 'on' : ''}" data-act="gift" data-k="${k}" data-v="need">用意する</button><button class="${st === 'none' ? 'on' : ''}" data-act="gift" data-k="${k}" data-v="none">不要</button></div>
            ${st !== 'none' ? `<div class="row" style="margin-top:8px"><input id="gi-${k}" value="${esc(e[`gift_${k}_item`] || '')}" placeholder="${k === 'ump' ? '例：お茶・タオル（2人分）' : '例：お菓子の詰め合わせ'}"><button class="sm" data-act="giftItem" data-k="${k}">保存</button></div>
            <div class="row" style="margin-top:8px"><span class="small" style="flex:none">担当</span>${A.ownerSelect(`gift_${k}_owner`, e[`gift_${k}_owner`], `data-chg="giftOwner" data-k="${k}" style="flex:1"`)}</div>
            <label class="chk ump-done"><input type="checkbox" data-chg="giftDone" data-k="${k}" ${e[`gift_${k}_done`] === '1' ? 'checked' : ''}>準備済み</label>` : ''}
          </div>`;
        }
      }

      // 他チームのグラウンド使用：この日の自チームの予定と、LINE用の文面
      if (A.noRsvp(e)) {
        const same = A.S.events.filter((x) => x.date === e.date && x.type !== 'ground' && x.status !== 'cancelled');
        html += `<h2>この日の自チームの予定</h2>${same.map((x) => A.eventCard(x)).join('') || '<div class="card small muted">この日の自チームの予定はありません</div>'}
          <div class="card small muted">この予定は他チームのグラウンド使用のお知らせです（出欠は取りません）。同じ日の練習などには「${esc(e.start_time || '')}までにグラウンドを空ける」と赤字で表示されます。</div>
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><button class="sm line" data-act="gline">LINEで送る</button><button class="sm" data-act="gcopy">コピー</button></div>`;
        if (A.canEditEvents()) html += `<div class="actions"><button class="danger" data-act="del">予定を削除</button></div>`;
        const text = `【グラウンド使用のお知らせ】\n${A.fmtDate(e.date)} ${e.start_time || ''}${e.end_time ? '〜' + e.end_time : ''}\n${e.ground_team || '他チーム'}がグラウンド（${e.place || ''}）を使用します。\n${e.start_time ? e.start_time + 'までにグラウンドを空けてください。\n' : ''}${e.owner ? '窓口：' + e.owner + '\n' : ''}${e.note ? e.note + '\n' : ''}${location.origin}/#/event/${e.id}`;
        return { html, on: {
          gline: () => A.lineShare(text), gcopy: () => A.copy(text),
          status: async (el) => {
            const v = el.dataset.v;
            let note = '';
            if (v === 'cancelled' || v === 'postponed') { const n = prompt(`${A.EVENT_STATUS[v]}の理由（任意）`, e.status_note || ''); if (n === null) return; note = n; }
            await A.update('events', e.id, { status: v, status_note: note }, `${A.EVENT_STATUS[v]}にしました`, e.updated_at);
            A.render();
          },
          del: async () => { if (!A.confirm('この予定を削除しますか？')) return; await A.remove('events', e.id, '削除しました'); A.go('#/schedule'); },
        } };
      }
      // 他チームが使う日の自チームの予定には、空ける時刻を表示
      const gn = A.groundNote(e);
      if (gn.length) html += gn.map((n) => `<a class="card link ${n.clash ? 'alert' : ''}" href="#/event/${esc(n.g.id)}"><b class="iline">${A.icon(n.clash ? 'warn' : 'field')}${n.clash ? 'グラウンドを空ける時刻' : '他チームのグラウンド使用'}</b><div class="small">${esc(n.text)}</div></a>`).join('');

      // 飲み会：関係者（ログインしない人）の出欠と、関係者向けの入力ページの共有
      if (e.type === 'drinks') {
        const gs = (A.S.guest_answers || []).filter((g) => g.event_id === e.id);
        const gl = (k) => gs.filter((g) => g.status === k);
        html += `<h2>関係者の出欠（アプリ外）</h2><div class="card">
          <div class="small">参加 <b class="st-yes">${gl('yes').length}</b>・未定 <b class="st-maybe">${gl('maybe').length}</b>・不参加 <b class="st-no">${gl('no').length}</b>　<span class="muted">チームの参加 ${s.yes.length}人と合わせて <b>${s.yes.length + gl('yes').length}人</b></span></div>
          ${['yes', 'maybe', 'no'].map((k) => gl(k).length ? `<div style="margin-top:4px"><span class="small st-${k}">${A.ATT[k]}：</span>${gl(k).map((g) => `<span class="badge" style="margin:2px">${esc(g.name)}${g.comment ? `<span class="muted">（${esc(g.comment)}）</span>` : ''}</span>`).join('')}</div>` : '').join('')}
          <div class="small muted" style="margin-top:6px">関係者は、ログイン画面の「飲み会の出欠入力をする」から、パスワードなしで入力できます。</div>
          <div class="row" style="gap:6px;margin-top:6px"><button class="sm line" data-act="dline">関係者向けにLINEで送る</button><button class="sm" data-act="dcopy">リンクをコピー</button></div></div>`;
      }

      // 出欠
      const rnEv = A.renotifyBtn && A.canEditEvents() && e.status !== 'cancelled' && e.type !== 'ground' ? A.renotifyBtn({
        kind: 'rsvp', title: '出欠の回答をお願いします', body: `${A.eventTitle(e)}\n${A.fmtDate(e.date)}${e.start_time ? ' ' + e.start_time + '〜' : ''}${e.place ? ' ' + e.place : ''}\n回答期限：${A.fmtDT(dl)}`, url: `/#/event/${e.id}`, pendLabel: '未回答の人',
        people: ['unanswered', 'maybe', 'no', 'yes'].flatMap((k) => s[k].filter((p) => p && p.id && A.P[p.id]).map((p) => ({ id: p.id, st: A.ATT[k] || '未回答', pending: k === 'unanswered' }))),
      }) : '';
      html += `<h2>出欠<span class="sp"></span>${rnEv}<span class="small muted">期限 ${esc(A.fmtDT(dl))}（${esc(A.until(dl))}）</span></h2>`;
      if (me && e.status !== 'cancelled' && !(A.me.read_only && e.type !== 'drinks')) {
        html += `<div class="card"><div class="small muted">自分の回答</div>${A.attButtons('event', e.id, me)}
          <div class="grid2" style="margin-top:8px"><div><label class="f">遅刻（到着予定）</label><input type="time" id="late" value="${esc(mine.late_time || '')}"></div>
          <div><label class="f">早退（退出予定）</label><input type="time" id="leave" value="${esc(mine.leave_time || '')}"></div></div>
          <label class="f">ひとこと（任意）</label><input id="cmt" value="${esc(mine.comment || '')}" placeholder="例：投球練習のみ参加">
          <button class="sm" style="margin-top:8px" data-act="saveExtra">遅刻・早退・ひとことを保存</button>
          ${mine.updated_at ? `<div class="meta">回答更新：${esc(A.fmtDT(mine.updated_at))}</div>` : ''}</div>`;
      }
      html += `<div class="card"><div class="counts">
        <div><b class="st-yes">${s.yes.length}</b><span class="small">参加</span>${A.pmCount(s.yes).m ? `<span class="pm2">P:${A.pmCount(s.yes).p} / M:${A.pmCount(s.yes).m}</span>` : ''}</div><div><b class="st-no">${s.no.length}</b><span class="small">不参加</span></div>
        <div><b class="st-maybe">${s.maybe.length}</b><span class="small">未定</span></div><div><b class="st-unanswered">${s.unanswered.length}</b><span class="small">未回答</span></div></div>
        ${attListHtml('event', e.id, s)}
        <div class="row" style="margin-top:8px"><button class="sm" data-act="hist">回答の変更履歴</button><button class="sm" data-act="proxy">代理で回答</button><button class="sm" data-act="copyAtt">出欠をコピー</button>${e.type !== 'drinks' && e.status !== 'cancelled' ? `<button class="sm" data-act="obJoin">OBの参加</button><a class="btn sm" href="#/order/${esc(e.id)}">${e.trial_order ? 'オーダーを見る・組む' : 'オーダーを組む'}</a>` : ''}</div></div>`;

      // 練習メニュー
      if (A.isSelfPractice(e) && !menus.length) {
        html += `<h2>練習メニュー</h2><div class="card small muted">自主練のため、練習メニューの共有期限の対象外です。必要なときだけ作成できます。<div style="margin-top:6px"><button class="sm" data-act="newMenu">＋メニュー作成</button></div></div>`;
      } else if (e.type === 'practice' || menus.length) {
        const mdl = (menus[0] && menus[0].share_deadline) || A.menuDeadline(e);
        const rnMenu = A.renotifyBtn && A.canEditEvents() && e.status !== 'cancelled' ? A.renotifyBtn({
          kind: 'event', title: '練習メニューの共有をお願いします', body: `${A.fmtDate(e.date)} ${A.eventTitle(e)}\n共有期限：${A.fmtDT(mdl)}`, url: `/#/event/${e.id}`, pendLabel: '担当者',
          people: A.S.players.filter((p) => !p.deleted_at && p.active !== '0' && A.ownTeam() && p.team_id === A.ownTeam().id).map((p) => ({ id: p.id, st: p.name === e.owner ? '担当' : '', pending: !!e.owner && p.name === e.owner })),
        }) : '';
        html += `<h2><span style="white-space:nowrap">練習メニュー</span><span class="sp"></span>${rnMenu}<span class="small ${menus.some((m) => m.status !== 'planning') || !A.isPast(mdl) ? 'muted' : 'st-no'}">共有期限 ${esc(A.fmtDT(mdl))}</span></h2>`;
        html += menus.map((m) => {
          const items = A.menuItems(m.id);
          const tot = items.reduce((t, i) => t + (Number(i.minutes) || 0), 0);
          return `<a class="card link" href="#/menu/${esc(m.id)}"><div class="row"><b>${esc(m.label || 'メニュー')}</b>${A.menuBadge(m.status)}${m.is_primary === '1' ? '<span class="badge">採用案</span>' : ''}<span class="sp"></span><span class="small muted">${items.length}種目・${tot}分</span></div>
            <div class="small muted">${items.slice(0, 4).map((i) => esc(i.title)).join('・')}</div></a>`;
        }).join('');
        html += `<div class="row"><button class="primary sm" data-act="newMenu">＋メニュー作成</button><button class="sm" data-act="dupPrev">前回のメニューを複製</button></div>`;
      }
      // 試合
      if (A.isGameType(e.type)) {
        html += '<h2>試合記録</h2>';
        if (game) html += `<a class="card link" href="#/game/${esc(game.id)}"><b>試合記録を開く</b><div class="small muted">${esc(game.status === 'final' ? '試合終了' : 'メンバー表・スコア入力へ')}</div></a>`;
        else html += `<div class="card"><div class="small muted">予定が確定したら、試合記録を作成してメンバー表とスコア入力へ進めます。出欠の「参加」がメンバー表の選択肢の先頭に表示されます。</div>
          <button class="primary block" style="margin-top:8px" data-act="mkGame" ${e.status === 'cancelled' ? 'disabled' : ''}>試合記録を作成</button></div>`;
      }
      // 繰り返し
      if (series.length && A.canEditEvents()) {
        html += `<h2>繰り返し予定</h2><div class="card"><div class="small muted">${series.length}回（${esc(A.fmtDate(series[0].date))}〜${esc(A.fmtDate(series[series.length - 1].date))}）</div>
          <div class="row" style="margin-top:8px"><button class="sm" data-act="seriesEdit">この回以降をまとめて変更</button><button class="sm danger" data-act="seriesCancel">この回以降を中止</button></div></div>`;
      }
      if (A.canEditEvents()) html += `<div class="actions"><button class="danger" data-act="del">予定を削除</button></div>`;
      else html += '<div class="small muted" style="margin:12px 2px">予定の登録・変更・削除は、リーダー以上の役職の人が行います。</div>';

      return {
        html,
        after(root) {
          // 審判・お礼品：リーダー以上は全て、担当者は準備状況のチェックとメモのみ
          if (A.canEditEvents()) return;
          const off = (sel) => root.querySelectorAll(sel).forEach((x) => { x.disabled = true; });
          off('[data-chg=umpOwner]');
          // お礼品は現役全員が変更できる。審判は担当者のみ
          if (A.me.read_only) off('[data-chg=giftOwner]');
          if (!A.isMyTask(e, 'umpire')) off('[data-act=ump],[data-act=umpNote],#umpn,[data-chg=umpDone]');
          for (const [k] of A.GIFTS) if (A.me.read_only) off(`[data-act=gift][data-k=${k}],[data-act=giftItem][data-k=${k}],#gi-${k},[data-chg=giftDone][data-k=${k}]`);
        },
        on: {
          status: async (el) => {
            const v = el.dataset.v;
            let note = e.status_note || '';
            if (v === 'cancelled' || v === 'postponed') {
              const n = prompt(`${A.EVENT_STATUS[v]}の理由（任意・例：雨天のため）`, note);
              if (n === null) return;
              note = n;
            } else note = '';
            await A.update('events', e.id, { status: v, status_note: note }, `${A.EVENT_STATUS[v]}にしました`, e.updated_at);
            A.render();
          },
          ump: async (el) => { await A.update('events', e.id, { umpire_status: el.dataset.v, umpire_done: el.dataset.v === 'none' ? '1' : e.umpire_status === el.dataset.v ? e.umpire_done : '0' }, `審判：${A.UMP[el.dataset.v]}`); A.render(); },
          umpNote: async () => { await A.update('events', e.id, { umpire_note: document.getElementById('umpn').value.trim() }, 'メモを保存しました'); A.render(); },
          umpOwner: async (el) => { await A.update('events', e.id, { umpire_owner: el.value }, el.value ? `審判の担当：${el.value}` : '担当を外しました'); A.render(); },
          gift: async (el) => { const k = el.dataset.k; await A.update('events', e.id, { [`gift_${k}_status`]: el.dataset.v, ...(el.dataset.v === 'none' ? { [`gift_${k}_done`]: '0' } : {}) }, el.dataset.v === 'none' ? 'お礼品：不要にしました' : 'お礼品：用意する'); A.render(); },
          giftItem: async (el) => { const k = el.dataset.k; await A.update('events', e.id, { [`gift_${k}_item`]: document.getElementById('gi-' + k).value.trim(), [`gift_${k}_status`]: 'need' }, '保存しました'); A.render(); },
          giftOwner: async (el) => { const k = el.dataset.k; await A.update('events', e.id, { [`gift_${k}_owner`]: el.value, [`gift_${k}_status`]: 'need' }, el.value ? `お礼品の担当：${el.value}` : '担当を外しました'); A.render(); },
          giftDone: async (el) => { const k = el.dataset.k; await A.update('events', e.id, { [`gift_${k}_done`]: el.checked ? '1' : '0', [`gift_${k}_status`]: 'need' }, el.checked ? 'お礼品を準備済みにしました' : '未準備に戻しました'); A.render(); },
          umpDone: async (el) => { await A.update('events', e.id, { umpire_done: el.checked ? '1' : '0', umpire_status: e.umpire_status || 'own' }, el.checked ? '審判の準備を確認済みにしました' : '未確認に戻しました'); A.render(); },
          saveExtra: async () => {
            await A.answer('event', e.id, me, { late_time: document.getElementById('late').value, leave_time: document.getElementById('leave').value, comment: document.getElementById('cmt').value.trim() });
            A.toast('保存しました');
            A.render();
          },
          hist: () => A.showAttHistory('event', [e.id]),
          proxy: () => proxySheet('event', e.id),
          obJoin: () => A.obJoinSheet(e.id),
          copyAtt: () => A.copy(attText(e)),
          dline: () => A.lineShare(drinkText(e)),
          dcopy: () => A.copy(drinkText(e)),
          newMenu: () => A.newMenu(e),
          dupPrev: () => A.dupPrevMenu(e),
          mkGame: () => A.createGameFromEvent(e),
          seriesEdit: () => seriesEditSheet(e),
          seriesCancel: async () => {
            const targets = A.S.events.filter((x) => x.series_id === e.series_id && x.date >= e.date && x.status !== 'cancelled');
            const why = prompt(`${A.fmtDate(e.date)}以降の${targets.length}回を中止にします。理由（任意）`, '');
            if (why === null) return;
            await A.batch(targets.map((x) => ({ op: 'update', table: 'events', id: x.id, data: { status: 'cancelled', status_note: why } })), `${targets.length}回を中止にしました`);
            A.render();
          },
          del: async () => {
            if (!A.confirm('この予定を削除しますか？（出欠・メニューは残り、設定画面のバックアップから復元できます）')) return;
            await A.remove('events', e.id, '削除しました');
            A.go('#/schedule');
          },
        },
      };
    },
  };

  // ひとことマーク（吹き出し）
  const MSG_ICON = '<svg class="msgi" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H7.2L4 14v-2.5H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5z" fill="currentColor"/><circle cx="5.2" cy="7" r=".9" fill="#fff"/><circle cx="8" cy="7" r=".9" fill="#fff"/><circle cx="10.8" cy="7" r=".9" fill="#fff"/></svg>';
  A.MSG_ICON = MSG_ICON;
  function attListHtml(type, id, s) {
    const msgs = [];
    const line = (k) => (p) => {
      const a = A.att(type, id, p.id) || {};
      const extra = [a.late_time ? `遅刻${a.late_time}` : '', a.leave_time ? `早退${a.leave_time}` : ''].filter(Boolean).join('・');
      const cm = String(a.comment || '').trim();
      if (cm) msgs.push({ k, p, cm });
      return `<span class="badge attb ${A.isOB(p) ? '' : A.isInjured(p) ? 'injb' : A.isManagerOnly(p) ? 'mgr' : ''}" style="margin:2px">${A.isOB(p) ? '<i class="mtag obtag">OB</i>' : A.isInjured(p) ? A.injTag(p) : A.isManagerOnly(p) ? '<i class="mtag">M</i>' : ''}${esc(A.pname(p.id))}${extra ? ` <span class="muted">${esc(extra)}</span>` : ''}${cm ? `<span class="msgm" title="ひとことあり">${MSG_ICON}</span>` : ''}</span>`;
    };
    const lists = ['yes', 'maybe', 'no', 'unanswered'].map((k) => (s[k].length ? `<h3 class="st-${k}">${A.ATT[k]}（${s[k].length}）${k === 'yes' ? A.pmChips(s[k]) : ''}</h3><div>${s[k].map(line(k)).join('')}</div>` : '')).join('');
    const msgHtml = msgs.length ? `<h3 class="msgh"><span class="msgm">${MSG_ICON}</span>ひとこと（${msgs.length}）</h3><ul class="msgl">${msgs.map(({ k, p, cm }) => `<li><div class="row" style="gap:6px"><b>${esc(A.pname(p.id))}</b><span class="tiny st-${k} msgst">${A.ATT[k]}</span></div><div class="msgt">${esc(cm)}</div></li>`).join('')}</ul>` : '';
    return lists + msgHtml;
  }
  A.attListHtml = attListHtml;

  function attText(e) {
    const s = A.attSummary('event', e.id);
    const fmt = (arr) => arr.map((p) => {
      const a = A.att('event', e.id, p.id) || {};
      return p.name + (a.late_time ? `(遅刻${a.late_time})` : '') + (a.leave_time ? `(早退${a.leave_time})` : '');
    }).join('、') || 'なし';
    return `【出欠】${A.fmtDate(e.date)} ${A.eventTitle(e)}\n参加${A.pmText(s.yes, '名')}：${fmt(s.yes)}\n未定${s.maybe.length}名：${fmt(s.maybe)}\n不参加${s.no.length}名：${fmt(s.no)}\n未回答${s.unanswered.length}名：${fmt(s.unanswered)}\n回答期限：${A.fmtDT(A.rsvpDeadline(e))}\n${location.origin}/#/event/${e.id}`;
  }

  A.showAttHistory = async (type, ids) => {
    const atts = A.S.attendance.filter((a) => a.target_type === type && ids.includes(a.target_id));
    if (!atts.length) return A.sheet('<h2>回答の変更履歴</h2><p class="muted">まだ回答がありません</p><button class="block" data-act="close">閉じる</button>');
    const { rows } = await A.api(`/api/history?table=attendance&ids=${atts.map((a) => a.id).join(',')}`);
    const byId = Object.fromEntries(atts.map((a) => [a.id, a]));
    const lines = rows.map((r) => {
      const a = byId[r.row_id];
      const d = JSON.parse(r.data || '{}');
      let what = '';
      if (r.op === 'create') what = `回答：${A.ATT[d.status] || d.status}`;
      else what = Object.entries(d).map(([k, [o, n]]) => (k === 'status' ? `${A.ATT[o] || o || '未回答'} → <b>${A.ATT[n] || n}</b>` : k === 'late_time' ? `遅刻 ${n || 'なし'}` : k === 'leave_time' ? `早退 ${n || 'なし'}` : k === 'comment' ? `ひとこと「${esc(n)}」` : '')).filter(Boolean).join('、');
      const opt = type === 'option' ? A.S.poll_options.find((o) => o.id === a.target_id) : null;
      return `<li><div class="small muted">${esc(A.fmtDT(r.at))}・入力：${esc(r.by)}</div><b>${esc(A.P[a.player_id] ? A.P[a.player_id].name : '')}</b>${opt ? `（${esc(A.fmtDate(opt.date))}）` : ''}　${what}</li>`;
    });
    A.sheet(`<h2>回答の変更履歴</h2><ul class="list">${lines.join('')}</ul><button class="block" data-act="close">閉じる</button>`);
  };

  // 代理回答（リーダーが電話・LINEで聞いた回答を入力）
  function proxySheet(type, id) {
    const draw = () => `<h2>代理で回答</h2><p class="small muted">本人から聞いた回答を入力できます（入力者は記録されます）。</p>
      <ul class="list">${A.members().map((p) => `<li><div class="row"><b style="flex:1">${esc(A.pname(p.id))}</b><span class="small st-${A.attStatus(type, id, p.id)}">${A.ATT[A.attStatus(type, id, p.id)]}</span></div>${A.attButtons(type, id, p.id, true)}</li>`).join('')}</ul>
      <button class="block" data-act="close">閉じる</button>`;
    A.sheet(draw());
    A._sheetRefresh = () => { document.getElementById('sheet-body').innerHTML = draw(); };
  }
  A.proxySheet = proxySheet;

  function seriesEditSheet(e) {
    const targets = A.S.events.filter((x) => x.series_id === e.series_id && x.date >= e.date);
    A.sheet(`<h2>${esc(A.fmtDate(e.date))}以降の${targets.length}回をまとめて変更</h2>
      <p class="small muted">入力した項目だけを変更します（空欄は変更しません）。</p>
      <div class="grid3"><div><label class="f">集合</label><input type="time" name="meet_time"></div><div><label class="f">開始</label><input type="time" name="start_time"></div><div><label class="f">終了</label><input type="time" name="end_time"></div></div>
      <label class="f">場所</label>${A.venueSelect('place', '', { blank: '変更しない' })}
      <label class="f">担当</label>${A.ownerSelect('owner', '').replace('（未設定）', '変更しない')}
      <label class="f">自主練</label><select name="self_practice"><option value="">変更しない</option>${opt('1', '自主練にする（メニューなし）')}${opt('0', '通常の練習にする')}</select>
      <label class="f">タイトル</label><input name="title" placeholder="${esc(e.title || '')}">
      <label class="f">状態</label><select name="status"><option value="">変更しない</option>${Object.entries(A.EVENT_STATUS).map(([k, v]) => opt(k, v)).join('')}</select>
      <div class="actions"><button data-act="close">やめる</button><button class="primary" data-act="apply">変更する</button></div>`, {
      close: A.closeSheet,
      apply: async () => {
        const f = A.form(document.getElementById('sheet-body'));
        const data = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
        if (!Object.keys(data).length) return A.toast('変更する項目を入力してください', true);
        if (data.status && data.status !== 'cancelled') data.status_note = '';
        await A.batch(targets.map((x) => ({ op: 'update', table: 'events', id: x.id, data })), `${targets.length}回を変更しました`);
        A.closeSheet();
        A.render();
      },
    });
  }

  // ---------- 予定の登録・編集 ----------
  A.views['event-edit'] = {
    tab: 'schedule',
    render(r) {
      const id = r.args[0];
      const isNew = id === 'new';
      if (!A.canEditEvents() && (isNew || !A.canEditEvent(A.E[id]))) return '<div class="card">予定の登録・変更は、リーダー以上の役職の人（飲み会は幹事）のみ行えます。</div>';
      const setup = r.q.get('setup') === '1';
      const e = isNew ? (r.q.get('type') === 'drinks' ? { type: 'drinks', date: r.q.get('date') || A.today(), status: 'confirmed', start_time: '18:30', end_time: '' } : { type: r.q.get('type') || 'practice', date: r.q.get('date') || A.today(), status: 'confirmed', start_time: '09:00', end_time: '12:00', meet_time: '08:45' }) : A.E[id];
      if (!e) return '<div class="card">予定が見つかりません</div>';
      const opps = A.S.teams.filter((t) => !A.ownTeam() || t.id !== A.ownTeam().id);
      const dk = e.type === 'drinks';
      const html = `<h1>${isNew ? '予定を登録' : '予定を編集'}</h1>
        ${setup ? `<div class="card ok"><b class="iline">${A.icon('beer')}日程が決まりました</b><div class="small">飲み会の場所（お店のURL）・時間・会費を入力して保存してください。</div></div>` : ''}
        <form id="ef" class="card">
        <div ${A.canEditEvents() ? '' : 'hidden'}><label class="f">種類</label><div class="chips">${Object.entries(A.EVENT_TYPES).map(([k, v]) => `<button type="button" class="${e.type === k ? 'on' : ''}" data-act="type" data-v="${k}">${v}</button>`).join('')}</div>
        </div><input type="hidden" name="type" value="${esc(e.type)}">
        <label class="f">タイトル（空欄なら種類・対戦相手から自動）</label><input name="title" value="${esc(e.title || '')}" placeholder="例：全体練習、〇〇大会 1回戦">
        <div class="grid2"><div><label class="f">日付</label><input type="date" name="date" value="${esc(e.date)}" required></div>
        <div><label class="f">状態</label><select name="status">${Object.entries(A.EVENT_STATUS).map(([k, v]) => opt(k, v, e.status || 'confirmed')).join('')}</select></div></div>
        <div class="grid3"><div class="nodk" ${dk ? 'hidden' : ''}><label class="f">集合</label><input type="time" name="meet_time" value="${esc(e.meet_time || '')}"></div>
        <div><label class="f">開始</label><input type="time" name="start_time" value="${esc(e.start_time || '')}"></div>
        <div><label class="f">終了</label><input type="time" name="end_time" value="${esc(e.end_time || '')}"></div></div>
        <div class="nodk" ${dk ? 'hidden' : ''}><label class="f">球場・場所</label>${A.venueSelect('place', dk ? '' : e.place || '')}</div>
        <div class="dkonly" ${dk ? '' : 'hidden'}>
          <label class="f">お店・場所</label><input name="dk_place" value="${esc(dk ? e.place || '' : '')}" placeholder="例：居酒屋〇〇（宇佐市）">
          <label class="f">お店・地図のURL</label><input name="place_url" type="url" inputmode="url" value="${esc(e.place_url || '')}" placeholder="https://（Googleマップやお店のページ）">
          <label class="f">会費</label><input name="fee" value="${esc(e.fee || '')}" placeholder="例：5,000円（OBは4,000円）">
          ${A.orgPicker(A.orgIds(e))}
        </div>
        <div id="groundBox" ${e.type === 'ground' ? '' : 'hidden'}><label class="f">使用するチーム</label><input name="ground_team" value="${esc(e.ground_team || '')}" placeholder="例：オールドボーイズ" list="gteams"><datalist id="gteams">${[...new Set(A.S.events.map((x) => x.ground_team).filter(Boolean))].map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
          <div class="small muted">開始時刻＝自チームがグラウンドを空ける時刻です。出欠は取りません。担当者には窓口の人を選んでください。</div></div>
        <div id="oppBox" ${A.isGameType(e.type) || e.type === 'trip' ? '' : 'hidden'}>
          <label class="f">対戦相手</label><select name="opponent_team_id"><option value="">（登録済みチームから選択）</option>${A.teamOptions(opps, e.opponent_team_id)}</select>
          <input name="opponent_name" value="${esc(e.opponent_name || '')}" placeholder="未登録の場合はチーム名を入力" style="margin-top:6px">
        </div>
        <div id="umpBox" ${e.type === 'open' ? '' : 'hidden'}>
          <label class="f">審判の準備</label><select name="umpire_status">${Object.entries(A.UMP).map(([k, v]) => opt(k, v, e.umpire_status || 'undecided')).join('')}</select>
        </div>
        <div id="drinkBox" ${e.type === 'drinks' ? '' : 'hidden'}>${A.drinkPicker(JSON.parse(e.drink_exclude || '[]'))}</div>
        <div class="nodk" ${dk ? 'hidden' : ''}><label class="f">担当者</label>${A.ownerSelect('owner', e.owner)}</div>
        <div id="selfBox" ${e.type === 'practice' ? '' : 'hidden'}><label class="chk"><input type="checkbox" name="self_practice" ${e.self_practice === '1' ? 'checked' : ''}>自主練（練習メニューを事前に作らない・共有期限の対象外）</label>
          <label class="f">練習の動画のURL（1行に1つ。URLのあとに空白をあけて「バント練習」などの名前を書けます）</label><textarea name="video_url" placeholder="https://youtu.be/... バント練習" style="min-height:60px">${esc(e.video_url || '')}</textarea>
          <div class="small muted">試合の動画は、試合記録の「試合情報」に登録します。</div></div>
        <datalist id="owners">${A.members().map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
        <label class="f">出欠の回答期限（空欄なら ${esc(A.setting('rsvp_deadline_days', 2))}日前 ${esc(A.setting('rsvp_deadline_time', '20:00'))}）</label><input type="datetime-local" name="rsvp_deadline" value="${esc(e.rsvp_deadline || '')}">
        <label class="f">備考</label><textarea name="note" placeholder="持ち物、駐車場など">${esc(e.note || '')}</textarea>
        ${A.metaLine(e)}
        <div class="actions"><button type="button" data-act="back">戻る</button><button class="primary">保存</button></div></form>`;
      return {
        html,
        on: {
          type: (el) => {
            const f = document.getElementById('ef');
            f.type.value = el.dataset.v;
            f.querySelectorAll('[data-act=type]').forEach((b) => b.classList.toggle('on', b === el));
            document.getElementById('oppBox').hidden = !(A.isGameType(el.dataset.v) || el.dataset.v === 'trip');
            document.getElementById('umpBox').hidden = el.dataset.v !== 'open';
            document.getElementById('selfBox').hidden = el.dataset.v !== 'practice';
            document.getElementById('groundBox').hidden = el.dataset.v !== 'ground';
            document.getElementById('drinkBox').hidden = el.dataset.v !== 'drinks';
            f.querySelectorAll('.nodk').forEach((x) => { x.hidden = el.dataset.v === 'drinks'; });
            f.querySelectorAll('.dkonly').forEach((x) => { x.hidden = el.dataset.v !== 'drinks'; });
            A.dirty = true;
          },
        },
        after(root) {
          A.drinkPickerBind(root);
          A.orgPickerBind(root);
          root.querySelector('#ef').onsubmit = async (ev) => {
            ev.preventDefault();
            const f = A.form(ev.target);
            if (f.type === 'drinks') {
              f.drink_exclude = A.drinkPickerVal(root);
              f.organizers = A.orgPickerVal(root);
              f.place = f.dk_place || '';
              f.meet_time = '';
              if (f.place_url && !A.safeUrl(f.place_url)) return A.toast('URLは https:// から始まる形で入力してください', true);
            } else { f.place_url = ''; f.fee = ''; }
            delete f.dk_place;
            if (!A.canEditEvents()) delete f.type;
            if (f.status !== 'cancelled' && f.status !== 'postponed') f.status_note = '';
            try {
              if (isNew) {
                const row = await A.create('events', f, '登録しました');
                A.go(`#/event/${row.id}`);
              } else {
                await A.update('events', e.id, f, '保存しました', e.updated_at);
                // 試合記録と連携している場合、日付・球場・開始時刻を反映
                if (e.game_id && A.G[e.game_id]) await A.update('games', e.game_id, { date: f.date, ballpark: f.place, start_time: f.start_time });
                A.go(`#/event/${e.id}`);
              }
            } catch (err) { /* toast済み */ }
          };
        },
      };
    },
  };

  // ---------- 繰り返し練習のまとめ登録 ----------
  A.views.recur = {
    tab: 'schedule',
    render() {
      if (!A.canEditEvents()) return '<div class="card">予定の登録・変更は、リーダー以上の役職の人のみ行えます。</div>';
      const t = A.today();
      const html = `<h1>繰り返し練習をまとめて登録</h1><form id="rf" class="card">
        <label class="f">曜日</label><div>${A.DOW.map((d, i) => `<label class="chk"><input type="checkbox" name="wd" data-multi="1" value="${i}" ${i === 6 || i === 0 ? 'checked' : ''}>${d}</label>`).join('')}</div>
        <div class="grid2"><div><label class="f">開始日</label><input type="date" name="from" value="${t}"></div><div><label class="f">終了日</label><input type="date" name="to" value="${A.addDays(t, 90)}"></div></div>
        <label class="f">間隔</label><select name="every">${opt('1', '毎週', '1')}${opt('2', '隔週')}</select>
        <label class="f">タイトル</label><input name="title" value="全体練習">
        <h3>曜日ごとの時間（土曜は約3時間30分・日曜は約2時間を初期値にしています）</h3>
        <div id="times"></div>
        <label class="f">場所</label>${A.venueSelect('place', (A.venues().find((v) => v.is_home === '1') || {}).name || '')}
        <label class="f">担当（任意）</label>${A.ownerSelect('owner', '')}
        <label class="chk"><input type="checkbox" name="weekday_self" checked>平日（月〜金）は自主練にする（練習メニューの共有期限の対象外）</label>
        <label class="f">除外する日（祝日・大会日など。カンマ区切り 例：2026-11-03,2026-11-23）</label><input name="skip" placeholder="YYYY-MM-DD">
        <p id="pv" class="small muted"></p>
        <div class="actions"><button type="button" data-act="back">戻る</button><button type="button" data-act="pv">確認</button><button class="primary">登録</button></div></form>`;
      const timeRow = (i) => {
        const sat = i === 6, sun = i === 0;
        const st = sat ? '09:00' : sun ? '09:00' : '19:00';
        const en = A.addMin(st, sat ? Number(A.setting('practice_minutes_sat', 210)) : sun ? Number(A.setting('practice_minutes_sun', 120)) : Number(A.setting('practice_minutes_default', 150)));
        return `<div class="grid3" data-wd="${i}"><div><label class="f">${A.DOW[i]} 集合</label><input type="time" name="meet_${i}" value="${A.addMin(st, -15)}"></div><div><label class="f">開始</label><input type="time" name="start_${i}" value="${st}"></div><div><label class="f">終了</label><input type="time" name="end_${i}" value="${en}"></div></div>`;
      };
      const dates = (f) => {
        const out = [];
        const wds = (f.wd || []).map(Number);
        const skip = new Set((f.skip || '').split(/[,\s、]+/).filter(Boolean));
        const startWeek = A.addDays(f.from, -A.dow(f.from));
        for (let d = f.from; d <= f.to && out.length < 200; d = A.addDays(d, 1)) {
          const week = Math.floor((Date.parse(d) - Date.parse(startWeek)) / (7 * 86400e3));
          if (wds.includes(A.dow(d)) && week % Number(f.every) === 0 && !skip.has(d)) out.push(d);
        }
        return out;
      };
      return {
        html,
        after(root) {
          const form = root.querySelector('#rf');
          const draw = () => {
            const checked = [...form.querySelectorAll('[name=wd]:checked')].map((c) => Number(c.value));
            const box = root.querySelector('#times');
            const keep = {};
            box.querySelectorAll('input').forEach((i) => (keep[i.name] = i.value));
            box.innerHTML = checked.map(timeRow).join('');
            box.querySelectorAll('input').forEach((i) => { if (keep[i.name]) i.value = keep[i.name]; });
          };
          form.querySelectorAll('[name=wd]').forEach((c) => (c.onchange = draw));
          draw();
          form.onsubmit = async (ev) => {
            ev.preventDefault();
            const f = A.form(form);
            const ds = dates(f);
            if (!ds.length) return A.toast('対象の日がありません', true);
            if (!A.confirm(`${ds.length}回の練習を登録します`)) return;
            const sid = 'S' + Date.now().toString(36);
            await A.batch(ds.map((d) => {
              const w = A.dow(d);
              const self = f.weekday_self === '1' && w >= 1 && w <= 5;
              return { op: 'create', table: 'events', data: { type: 'practice', title: self ? '自主練' : f.title, date: d, meet_time: f[`meet_${w}`], start_time: f[`start_${w}`], end_time: f[`end_${w}`], place: f.place, owner: f.owner, status: 'confirmed', series_id: sid, self_practice: self ? '1' : '0' } };
            }), `${ds.length}回を登録しました`);
            A.go(`#/schedule?v=month&m=${ds[0].slice(0, 7)}`);
          };
          A._on = { pv: () => { const ds = dates(A.form(form)); root.querySelector('#pv').textContent = `${ds.length}回：` + ds.slice(0, 12).map((d) => A.fmtDate(d)).join('、') + (ds.length > 12 ? ' …' : ''); } };
        },
      };
    },
  };

  // ---------- 日程調整 ----------
  A.views.polls = {
    tab: 'schedule',
    render() {
      const polls = A.S.polls.slice().sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      return {
        html: `<div class="row"><h1 style="flex:1">日程調整</h1><button class="primary sm" data-act="new">＋候補日を出す</button></div>
          <p class="small muted">オープン戦や追加練習、飲み会の候補日を出し、参加人数を見てから予定を確定します。「確定後の予定の種類」を飲み会にすると、アプリ外の関係者もパスワードなしで回答できます。</p>
          ${polls.map((p) => {
            const opts = A.S.poll_options.filter((o) => o.poll_id === p.id);
            return `<a class="card link" href="#/poll/${esc(p.id)}"><div class="row"><span class="badge ${p.status === 'open' ? 's-tentative' : 's-confirmed'}">${p.status === 'open' ? '回答受付中' : p.status === 'decided' ? '確定済み' : '終了'}</span><b>${esc(p.title)}</b></div>
              <div class="small muted">候補 ${opts.map((o) => esc(A.fmtDate(o.date))).join('・')}${p.deadline ? `　期限 ${esc(A.fmtDT(p.deadline))}` : ''}</div></a>`;
          }).join('') || '<div class="card muted">まだありません</div>'}`,
        on: { new: () => A.go('#/poll-edit/new') },
      };
    },
  };

  A.views['poll-edit'] = {
    tab: 'schedule',
    render(r) {
      const id = r.args[0];
      const p = id === 'new' ? { kind: 'open', title: '', deadline: '' } : A.S.polls.find((x) => x.id === id);
      const opts = id === 'new' ? [{}, {}, {}] : A.S.poll_options.filter((o) => o.poll_id === id);
      const optRow = (o, i) => `<div class="card optc" data-opt="${esc(o.id || '')}"><div class="row"><b>候補${i + 1}</b><span class="sp"></span><button type="button" class="ghost sm" data-act="rm">削除</button></div>
        <div class="grid3"><div><label class="f optx">日付</label><input type="date" data-k="date" value="${esc(o.date || '')}"></div><div class="optx"><label class="f">開始</label><input type="time" data-k="start_time" value="${esc(o.start_time || '')}"></div><div class="optx"><label class="f">終了</label><input type="time" data-k="end_time" value="${esc(o.end_time || '')}"></div></div>
        <div class="optx"><label class="f">場所</label>${A.venueSelect('place', o.place || '', { dk: true })}<div><label class="f">対戦相手（候補）</label><input data-k="opponent_name" value="${esc(o.opponent_name || '')}"></div></div></div>`;
      const optSum = (list) => { const d = list.map((o) => o.date).filter(Boolean).sort(); return d.length ? `${d.length}日：${d.map((x) => esc(A.fmtDate(x))).join('・')}` : '未設定'; };
      const updOpt = () => { const b = document.querySelector('#optBox .fsum'); if (b) b.innerHTML = optSum([...document.querySelectorAll('#opts [data-k=date]')].map((x) => ({ date: x.value }))); };
      const html = `<h1>${id === 'new' ? '候補日を出す' : '日程調整を編集'}</h1><form id="pf" class="editing ${p.kind === 'drinks' ? 'pdk' : ''}">
        <div class="card"><label class="f">タイトル</label><input name="title" value="${esc(p.title)}" placeholder="例：11月のオープン戦" required>
        <label class="f">確定後の予定の種類</label><select name="kind">${Object.entries(A.EVENT_TYPES).map(([k, v]) => opt(k, v, p.kind)).join('')}</select>
        <label class="f">回答期限</label><input type="datetime-local" name="deadline" value="${esc(p.deadline || '')}"></div>
        <div class="card fcard">
        ${A.fsec('候補日', optSum(opts), `<div class="small muted dkonly2">飲み会の候補は日付だけ出します。場所（お店のURL）・時間・会費は、日程が決まってから入力します。</div>
          <div id="opts">${opts.map(optRow).join('')}</div><button type="button" class="block sm" data-act="add">＋候補日を追加</button>`, id === 'new', 'optBox')}
        <div id="drinkBox" ${p.kind === 'drinks' ? '' : 'hidden'}>${A.orgPicker(A.orgIds(p))}${A.drinkPicker(JSON.parse(p.drink_exclude || '[]'))}</div>
        ${A.fsec('説明', p.note ? esc(String(p.note).slice(0, 20)) + (String(p.note).length > 20 ? '…' : '') : '（任意）', `<textarea name="note">${esc(p.note || '')}</textarea>`, false)}
        </div>
        <div class="actions"><button type="button" data-act="back">戻る</button><button class="primary">保存して回答を集める</button></div></form>`;
      return {
        html,
        on: {
          add: () => { const box = document.getElementById('opts'); box.insertAdjacentHTML('beforeend', optRow({}, box.children.length)); box.querySelectorAll('[data-opt] b').forEach((b, i) => { b.textContent = `候補${i + 1}`; }); },
          rm: (el) => { el.closest('[data-opt]').remove(); updOpt(); },
        },
        after(root) {
          root.querySelector('#optBox').addEventListener('input', updOpt);
          A.drinkPickerBind(root);
          A.orgPickerBind(root);
          root.querySelector('[name=kind]').onchange = (ev) => { const d = ev.target.value === 'drinks'; root.querySelector('#drinkBox').hidden = !d; root.querySelector('#pf').classList.toggle('pdk', d); };
          root.querySelector('#pf').onsubmit = async (ev) => {
            ev.preventDefault();
            const f = A.form(ev.target);
            if (f.kind === 'drinks') { f.drink_exclude = A.drinkPickerVal(root); f.organizers = A.orgPickerVal(root); }
            const rows = [...root.querySelectorAll('[data-opt]')].map((c) => {
              const o = { id: c.dataset.opt };
              c.querySelectorAll('[data-k]').forEach((i) => (o[i.dataset.k] = i.value));
              if (o.place === '__other') o.place = o.place__other || '';
              delete o.place__other;
              return o;
            }).filter((o) => o.date);
            if (!rows.length) return A.toast('候補日を1つ以上入力してください', true);
            const pid = id === 'new' ? A.uid() : id;
            const ops = [id === 'new' ? { op: 'create', table: 'polls', id: pid, data: { ...f, status: 'open' } } : { op: 'update', table: 'polls', id, data: f }];
            const keep = new Set(rows.map((o) => o.id).filter(Boolean));
            for (const o of opts) if (o.id && !keep.has(o.id)) ops.push({ op: 'delete', table: 'poll_options', id: o.id });
            for (const o of rows) {
              const data = f.kind === 'drinks' ? { poll_id: pid, date: o.date, start_time: '', end_time: '', place: '', opponent_name: '' } : { poll_id: pid, date: o.date, start_time: o.start_time, end_time: o.end_time, place: o.place, opponent_name: o.opponent_name };
              ops.push(o.id ? { op: 'update', table: 'poll_options', id: o.id, data } : { op: 'create', table: 'poll_options', data });
            }
            await A.batch(ops, '保存しました');
            A.go(`#/poll/${pid}`);
          };
        },
      };
    },
  };

  A.views.poll = {
    tab: 'schedule',
    render(r) {
      const p = A.S.polls.find((x) => x.id === r.args[0]);
      if (!p) return '<div class="card">見つかりません</div>';
      const opts = A.S.poll_options.filter((o) => o.poll_id === p.id).sort((a, b) => a.date.localeCompare(b.date));
      const me = A.me.player_id;
      const best = Math.max(0, ...opts.map((o) => A.attSummary('option', o.id).yes.length));
      const canDecide = A.me.is_leader || (p.kind === 'drinks' && A.isOrganizer(p));
      let html = `<div class="row"><a class="small" href="#/polls">‹ 日程調整</a><span class="sp"></span>${p.kind === 'drinks' ? '<a class="btn sm" href="#/attdrinks">全体の出欠確認</a>' : ''}${p.status === 'open' ? `<a class="btn sm" href="#/poll-edit/${esc(p.id)}">編集</a>` : ''}</div>
        <div class="card"><div class="title">${esc(p.title)}</div>${p.kind === 'drinks' ? `<div class="small">幹事：${A.orgIds(p).length ? esc(A.orgNames(p)) : '<span class="muted">未設定（編集から選べます）</span>'}</div>` : ''}${p.note ? `<div class="small" style="white-space:pre-wrap">${esc(p.note)}</div>` : ''}
        <div class="small muted rndl">${p.status === 'open' && canDecide && A.renotifyBtn && opts.length ? (() => {
          const ppl = A.attPeople('option', opts[0].id);
          const answered = (id) => opts.some((o) => A.attStatus('option', o.id, id) !== 'unanswered');
          return A.renotifyBtn({ kind: 'event', title: '日程調整の回答をお願いします', body: `${p.title}\n候補：${opts.map((o) => A.fmtDate(o.date)).join('／')}${p.deadline ? '\n回答期限：' + A.fmtDT(p.deadline) : ''}`, url: `/#/poll/${p.id}`, pendLabel: '未回答の人',
            people: ppl.filter((x) => x && x.id && A.P[x.id]).map((x) => ({ id: x.id, st: answered(x.id) ? '回答済み' : '未回答', pending: !answered(x.id) })) });
        })() : ''}<span>確定後：${esc(A.EVENT_TYPES[p.kind] || '')}${p.deadline ? `　回答期限 ${esc(A.fmtDT(p.deadline))}（${esc(A.until(p.deadline))}）` : ''}</span></div>${A.metaLine(p)}</div>`;
      for (const o of opts) {
        const s = A.attSummary('option', o.id);
        const decided = p.decided_option_id === o.id;
        const gs = p.kind === 'drinks' ? (A.S.guest_answers || []).filter((g) => g.event_id === o.id) : [];
        const gl = (k) => gs.filter((g) => g.status === k);
        html += `<div class="card ${decided ? '' : ''}" style="${decided ? 'border:2px solid var(--green2)' : ''}">
          <div class="row"><b>${esc(A.fmtDate(o.date))}</b><span class="small">${esc(o.start_time || '')}${o.end_time ? '–' + esc(o.end_time) : ''}</span>${decided ? '<span class="badge s-confirmed">確定</span>' : ''}${s.yes.length === best && best > 0 ? '<span class="badge">最多</span>' : ''}</div>
          <div class="small muted">${esc([o.place, o.opponent_name ? 'vs ' + o.opponent_name : ''].filter(Boolean).join('　'))}</div>
          <div class="small"><span class="st-yes">参加${A.pmHtml(s.yes)}</span>・<span class="st-maybe">未定${s.maybe.length}</span>・<span class="st-no">不参加${s.no.length}</span>・<span class="muted">未回答${s.unanswered.length}</span></div>
          ${p.kind === 'drinks' ? `<div class="small">関係者：<span class="st-yes">参加${gl('yes').length}</span>・<span class="st-maybe">未定${gl('maybe').length}</span>・<span class="st-no">不参加${gl('no').length}</span>　<span class="muted">合計の参加 <b>${s.yes.length + gl('yes').length}人</b></span></div>
          ${gs.length ? `<details><summary class="small">関係者の回答を見る</summary>${['yes', 'maybe', 'no'].map((k) => gl(k).length ? `<div><span class="small st-${k}">${A.ATT[k]}：</span>${gl(k).map((g) => `<span class="badge" style="margin:2px">${esc(g.name)}${g.comment ? `<span class="muted">（${esc(g.comment)}）</span>` : ''}</span>`).join('')}</div>` : '').join('')}</details>` : ''}` : ''}
          ${me && p.status === 'open' ? `<div style="margin-top:6px">${A.attButtons('option', o.id, me, true)}</div>` : ''}
          <details><summary class="small">回答者を見る</summary>${A.attListHtml('option', o.id, s)}</details>
          ${canDecide && p.status === 'open' ? `<button class="primary sm" style="margin-top:8px" data-act="decide" data-id="${esc(o.id)}">この日で確定して予定を作成</button>` : ''}</div>`;
      }
      html += `<div class="row"><button class="sm" data-act="hist">回答の変更履歴</button>${A.me.is_leader ? '<button class="sm" data-act="proxy">代理で回答</button>' : ''}<button class="sm" data-act="share">回答のお願いをコピー</button></div>`;
      if (p.kind !== 'drinks' && /飲み会|忘年会|新年会|歓迎会|送別会|懇親会|打ち上げ/.test(p.title || '')) html += `<div class="card alert"><b class="iline">${A.icon('warn')}確定後の予定の種類が「${esc(A.EVENT_TYPES[p.kind] || '未設定')}」です</b>
        <div class="small">「飲み会」にすると、アプリ外の関係者もログイン画面の「飲み会の出欠入力をする」から回答できるようになります。</div>
        ${A.me.is_leader && p.status === 'open' ? '<button class="sm primary" style="margin-top:6px" data-act="toDrinks">種類を「飲み会」にする</button>' : ''}</div>`;
      if (p.kind === 'drinks') html += `<div class="card"><b class="iline">${A.icon('beer')}関係者（アプリ外）にも回答してもらう</b>
        <div class="small muted">ログイン画面の「飲み会の出欠入力をする」から、パスワードなしで候補日ごとに回答できます。確定すると、関係者の回答も飲み会の出欠に引き継がれます。</div>
        <div class="row" style="gap:6px;margin-top:6px"><button class="sm line" data-act="gline">関係者向けにLINEで送る</button><button class="sm" data-act="gcopy">リンクをコピー</button></div></div>`;
      if (p.event_id && A.E[p.event_id]) html += `<a class="card link" href="#/event/${esc(p.event_id)}"><b>確定した予定を開く ›</b></a>`;
      if (p.status === 'open' && A.me.is_leader) html += `<div class="actions"><button class="danger" data-act="closePoll">確定せずに締め切る</button></div>`;
      const guestText = () => `【飲み会の日程調整】${p.title}\n候補：${opts.map((o) => A.fmtDate(o.date)).join('／')}\n${p.deadline ? '回答期限：' + A.fmtDT(p.deadline) + '\n' : ''}下のリンクから、名前（フルネームを漢字かカタカナ）を入れて、候補日ごとに参加・不参加・未定を回答してください。パスワードは不要です。\n${location.origin}/#/drinks/poll/${p.id}`;
      return {
        html,
        on: {
          decide: async (el) => {
            const o = opts.find((x) => x.id === el.dataset.id);
            if (!A.confirm(`${A.fmtDate(o.date)}で確定し、予定を作成します。候補日への回答は予定の出欠に引き継ぎます。`)) return;
            const evId = A.uid();
            const ops = [
              { op: 'create', table: 'events', id: evId, data: { type: p.kind || 'practice', title: p.title, date: o.date, start_time: o.start_time, end_time: o.end_time, place: o.place, opponent_name: o.opponent_name, status: 'confirmed', poll_id: p.id, ...(p.kind === 'drinks' ? { drink_exclude: p.drink_exclude || '', organizers: p.organizers || '', start_time: '', end_time: '', place: '', opponent_name: '' } : {}) } },
              { op: 'update', table: 'polls', id: p.id, data: { status: 'decided', decided_option_id: o.id, event_id: evId } },
            ];
            for (const a of A.S.attendance.filter((x) => x.target_type === 'option' && x.target_id === o.id)) {
              ops.push({ op: 'create', table: 'attendance', data: { target_type: 'event', target_id: evId, player_id: a.player_id, status: a.status, comment: a.comment, late_time: a.late_time, leave_time: a.leave_time } });
            }
            for (const g of (A.S.guest_answers || []).filter((x) => x.event_id === o.id)) {
              ops.push({ op: 'create', table: 'guest_answers', data: { event_id: evId, name: g.name, status: g.status, comment: g.comment } });
            }
            await A.batch(ops, '予定を確定しました');
            A.go(p.kind === 'drinks' ? `#/event-edit/${evId}?setup=1` : `#/event/${evId}`);
          },
          hist: () => A.showAttHistory('option', opts.map((o) => o.id)),
          proxy: () => {
            A.sheet(`<h2>代理で回答：候補日を選択</h2>${opts.map((o) => `<button class="block" style="margin:4px 0" data-act="po" data-id="${esc(o.id)}">${esc(A.fmtDate(o.date))}</button>`).join('')}<button class="block" data-act="close">閉じる</button>`, { po: (el) => A.proxySheet('option', el.dataset.id), close: A.closeSheet });
          },
          share: () => A.copy(`【日程調整のお願い】${p.title}\n候補：${opts.map((o) => A.fmtDate(o.date) + (o.start_time ? ' ' + o.start_time : '')).join('／')}\n${p.deadline ? '回答期限：' + A.fmtDT(p.deadline) + '\n' : ''}${p.kind === 'drinks' ? `パスワードなしで回答できます。名前を選んで、候補日ごとに参加・不参加・未定を回答してください\n${location.origin}/#/drinks/poll/${p.id}` : `アプリから参加・不参加・未定を回答してください\n${location.origin}/#/poll/${p.id}`}`),
          gline: () => A.lineShare(guestText()),
          toDrinks: async () => { await A.update('polls', p.id, { kind: 'drinks' }, '種類を「飲み会」にしました'); A.render(); },
          gcopy: () => A.copy(guestText()),
          closePoll: async () => { await A.update('polls', p.id, { status: 'closed' }, '締め切りました'); A.render(); },
        },
      };
    },
  };
})();
