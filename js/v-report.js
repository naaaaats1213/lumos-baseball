// レポートの出力：期間を選んで、試合記録・集計・ランキング・練習の出席率・部費を1つの印刷用ページにまとめる（PDFに保存して共有）
(() => {
  const A = window.App;
  const E = window.Engine;
  const esc = A.esc;
  const ymd = (d) => (d ? String(d).slice(0, 10).replace(/-0?/g, '/') : '');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const STAMP_ROLES = ['相談役', '監督', 'キャプテン'];
  const stampRole = (p) => A.rolesOf(p).find((r) => STAMP_ROLES.includes(r)) || '';

  // ---------- 出力の条件を選ぶシート ----------
  A.reportSheet = (init) => {
    const years = [...new Set(A.S.games.map((g) => String(g.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
    const cats = [...new Set(A.S.games.map((g) => g.category).filter(Boolean))];
    const all = A.allPlayers();
    const me = A.me && A.me.player_id;
    const st = { d: (() => { try { return localStorage.getItem('bs_rp_dept') || ''; } catch (e) { return ''; } })(), mode: 'year', y: years[0] || String(new Date().getFullYear()), f: `${years[0] || new Date().getFullYear()}-01-01`, t: today(), c: '' };
    if (init) Object.assign(st, init);
    // 押印欄の並び（左上から順。上席者を先に）。前回の並びを覚えておく
    const rankOf = (p) => { const i = STAMP_ROLES.indexOf(stampRole(p)); return i < 0 ? 9 : i; };
    let saved = []; try { saved = JSON.parse(localStorage.getItem('bs_rp_order') || '[]'); } catch (e) { saved = []; }
    if (!(init && init.order)) st.order = (saved.length ? saved : all.filter((p) => !A.isOB(p) && stampRole(p)).sort((a, b) => rankOf(a) - rankOf(b)).map((p) => p.id)).filter((id) => A.P[id]);
    const saveOrder = () => { try { localStorage.setItem('bs_rp_order', JSON.stringify(st.order)); } catch (e) { /* 保存できなくてもよい */ } };
    const chip = (p) => `<button type="button" class="${st.order.includes(p.id) ? 'on' : ''}" data-act="rpSel" data-v="${esc(p.id)}">${esc(p.name)}${stampRole(p) ? `<span class="tiny">（${esc(stampRole(p))}）</span>` : ''}${A.isOB(p) ? '<span class="tiny">（OB）</span>' : ''}</button>`;
    const draw = () => `<h2>レポートを出力</h2>
      <label class="f">部署名（表紙に入ります）</label>
      <input type="text" data-chg="rpD" value="${esc(st.d)}" placeholder="例：虚空乃蔵">
      <label class="f">期間</label>
      <div class="seg"><button class="${st.mode === 'year' ? 'on' : ''}" data-act="rpMode" data-v="year">シーズン</button><button class="${st.mode === 'range' ? 'on' : ''}" data-act="rpMode" data-v="range">期間を指定</button></div>
      ${st.mode === 'year' ? `<select data-chg="rpY" style="margin-top:8px">${years.map((y) => `<option value="${y}" ${st.y === y ? 'selected' : ''}>${y}年シーズン</option>`).join('')}</select>`
        : `<div class="row" style="gap:8px;margin-top:8px"><input type="date" data-chg="rpF" value="${esc(st.f)}"><span>〜</span><input type="date" data-chg="rpT" value="${esc(st.t)}"></div>`}
      <label class="f">集計する試合</label>
      <button type="button" class="gfbtn" data-act="rpGf">${A.icon('list')}<span>${esc(A.catLabel(st.c) || 'すべての試合')}</span></button>
      <label class="f">見てほしい人（表紙の上の押印欄）</label>
      <div class="small muted">選んだ人の名前と、その横に押印欄を並べます（予備を3つ足します）。表紙の下の押印欄（相談役・監督・キャプテン・副キャプテン・マネージャー・作成者）はいつも入ります。作成者は出力した人（${esc(me && A.P[me] ? A.P[me].name : (A.me && A.me.name) || 'あなた')}）です。</div>
      <div class="row" style="gap:6px;margin-top:6px"><button class="sm" data-act="rpAll">現役を全員選ぶ</button><button class="sm" data-act="rpNone">すべて外す</button></div>
      <div class="chips" style="margin-top:6px">${all.filter((p) => !A.isOB(p)).map(chip).join('')}</div>
      ${all.some(A.isOB) ? `<div class="tiny muted" style="margin:8px 0 2px">OB・引退</div><div class="chips">${all.filter(A.isOB).map(chip).join('')}</div>` : ''}
      <label class="f">押印欄の並び（左上から順。1段に10人）</label>
      <div class="small muted">上席の人を上に置きたいときは、矢印で順番を変えてください。番号が押印欄の場所です（1〜10が1段目、11〜20が2段目）。</div>
      <div class="rpord">${st.order.map((id, i) => `<div class="rpo"><b>${i + 1}</b><span>${esc(A.P[id].name)}${stampRole(A.P[id]) ? `<i class="tiny muted">（${esc(stampRole(A.P[id]))}）</i>` : ''}</span><span class="sp"></span><button class="sm" data-act="rpUp" data-i="${i}" ${i ? '' : 'disabled'} aria-label="上へ"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button><button class="sm" data-act="rpDn" data-i="${i}" ${i < st.order.length - 1 ? '' : 'disabled'} aria-label="下へ"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><button class="sm" data-act="rpTop" data-i="${i}" ${i ? '' : 'disabled'}>先頭へ</button></div>`).join('') || '<div class="small muted">まだ選んでいません</div>'}</div>
      <div class="small" style="margin-top:6px">${st.order.length}人を選択中（上の押印欄は予備を入れて${st.order.length + 3}個）</div>
      <div class="actions"><button data-act="close">やめる</button><button data-act="rpGoX">Excelで出力</button><button class="primary" data-act="rpGo">レポートを作る</button></div>`;
    const re = () => { const b = document.getElementById('sheet-body'); const y0 = b.scrollTop; b.innerHTML = draw(); b.scrollTop = y0; };
    A.sheet(draw(), {
      close: A.closeSheet,
      rpMode: (el) => { st.mode = el.dataset.v; re(); },
      rpY: (el) => { st.y = el.value; },
      rpD: (el) => { st.d = el.value; try { localStorage.setItem('bs_rp_dept', st.d); } catch (e) { /* 保存できなくてもよい */ } },
      rpF: (el) => { st.f = el.value; },
      rpT: (el) => { st.t = el.value; },
      rpGf: () => A.gameFilterSheet(st.c, (c) => A.reportSheet({ ...st, c }), st.mode === 'year' ? st.y : `${st.f || ''}~${st.t || ''}`),
      rpSel: (el) => { const v = el.dataset.v; st.order = st.order.includes(v) ? st.order.filter((x) => x !== v) : [...st.order, v]; saveOrder(); re(); },
      rpAll: () => { const act = all.filter((p) => !A.isOB(p)).sort((a, b) => rankOf(a) - rankOf(b) || byNo(a.id, b.id)).map((p) => p.id); st.order = [...st.order.filter((id) => act.includes(id) || A.isOB(A.P[id])), ...act.filter((id) => !st.order.includes(id))]; saveOrder(); re(); },
      rpNone: () => { st.order = []; saveOrder(); re(); },
      rpUp: (el) => { const i = Number(el.dataset.i); if (i > 0) { [st.order[i - 1], st.order[i]] = [st.order[i], st.order[i - 1]]; saveOrder(); re(); } },
      rpDn: (el) => { const i = Number(el.dataset.i); if (i < st.order.length - 1) { [st.order[i + 1], st.order[i]] = [st.order[i], st.order[i + 1]]; saveOrder(); re(); } },
      rpTop: (el) => { const i = Number(el.dataset.i); const [x] = st.order.splice(i, 1); st.order.unshift(x); saveOrder(); re(); },
      rpGoX: () => go(true),
      rpGo: () => go(false),
    });
    const go = (xl) => {
        const q = new URLSearchParams();
        if (st.mode === 'year') q.set('y', st.y); else { q.set('f', st.f || ''); q.set('t', st.t || ''); }
        if (st.c) q.set('c', st.c);
        if (st.d) q.set('d', st.d);
        q.set('r', st.order.join(','));
        if (xl) q.set('x', '1');
        A.closeSheet();
        A.go(`#/report?${q}`);
    };
  };

  // ---------- レポート本体 ----------
  const tbl = (head, rows, cls = '') => `<table class="rpt ${cls}"><thead><tr>${head.map((h, i) => `<th class="${i === 0 ? 'l' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">記録なし</td></tr>`}</tbody></table>`;
  // 数字だけのセルは右寄せ、文字のセルは左寄せ
  const isNum = (c) => /^[\d.,\-+/%¥ 回位]*$/.test(String(c).replace(/<[^>]+>/g, '').trim());
  const tr = (cells) => `<tr>${cells.map((c, i) => `<td class="${i === 0 || !isNum(c) ? 'l' : ''}">${c}</td>`).join('')}</tr>`;
  const sec = (title, body, lead) => `<section class="rp-sec"><h2 class="rp-h">${title}</h2>${lead ? `<p class="rp-lead">${lead}</p>` : ''}${body}</section>`;
  const nameNo = (pid) => { const n = A.numberOf(pid); return `${esc(A.P[pid] ? A.P[pid].name : '')}${n ? `<span class="rp-no">#${esc(n)}</span>` : ''}`; };
  const byNo = (a, b) => (Number(A.numberOf(a)) || 999) - (Number(A.numberOf(b)) || 999) || String((A.P[a] || {}).kana || '').localeCompare(String((A.P[b] || {}).kana || ''));

  // ランキングの項目：[キー, 項目名, 野球での意味, 値の取り出し, 表示, 大きいほど上位か, 対象（規定）]
  const rankDefs = (ctx) => {
    const { f3, fmt2, pct, ipText } = A.RPT;
    const qPA = (b) => b.PA >= ctx.qPA, qIP = (p) => p.outs >= ctx.qOuts;
    return [
      ['bat', '打率', '安打÷打数。ヒットを打つ確実さ。', (b) => b.avg, f3, 1, qPA],
      ['bat', '出塁率', '（安打＋四球＋死球）÷（打数＋四球＋死球＋犠飛）。アウトにならずに塁に出る力。', (b) => b.obp, f3, 1, qPA],
      ['bat', '長打率', '塁打÷打数。1打数あたりに進めた塁の数で、長打の力を表す。', (b) => b.slg, f3, 1, qPA],
      ['bat', 'OPS', '出塁率＋長打率。得点につながる打撃の総合力の目安。', (b) => b.ops, f3, 1, qPA],
      ['bat', '安打', 'ヒットの数（単打・二塁打・三塁打・本塁打）。', (b) => b.H, String, 1, (b) => b.H > 0],
      ['bat', '本塁打', 'ホームランの数。', (b) => b.HR, String, 1, (b) => b.HR > 0],
      ['bat', '打点', '自分の打撃で入った点の数（失策・併殺打での得点は除く）。', (b) => b.RBI, String, 1, (b) => b.RBI > 0],
      ['bat', '得点', '自分がホームに還った回数。', (b) => b.R, String, 1, (b) => b.R > 0],
      ['bat', '四死球', '四球と死球の合計。選球眼と粘りの目安。', (b) => b.BB + b.HBP, String, 1, (b) => b.BB + b.HBP > 0],
      ['bat', '盗塁', '盗塁を決めた数。', (b) => b.SB, String, 1, (b) => b.SB > 0],
      ['bat', '得点圏打率', '走者が二塁・三塁にいるときの打率。チャンスでの強さ。', (b) => b.risp, f3, 1, (b) => b.RAB >= ctx.qRisp],
      ['pit', '防御率', '9回あたりの自責点（自責点×9÷投球回）。低いほど点を取られていない。', (p) => p.era, fmt2, 0, qIP],
      ['pit', 'WHIP', '1回あたりに出した走者（（被安打＋与四球）÷投球回）。低いほど走者を出していない。', (p) => p.whip, fmt2, 0, qIP],
      ['pit', '奪三振', '三振を取った数。', (p) => p.SO, String, 1, (p) => p.SO > 0],
      ['pit', '奪三振率', '9回あたりの奪三振（奪三振×9÷投球回）。打者を圧倒する力。', (p) => p.k9, fmt2, 1, qIP],
      ['pit', '与四死球率', '9回あたりの四死球（（与四球＋与死球）×9÷投球回）。低いほど制球が良い。', (p) => p.bb9, fmt2, 0, qIP],
      ['pit', '投球回', '投げたイニングの数。チームへの貢献の量。', (p) => p.outs, (v) => ipText(v), 1, (p) => p.outs > 0],
      ['pit', 'ストライク率', '投げた球のうちストライク（ファウル・打球を含む）の割合。', (p) => p.strp, pct, 1, (p) => p.NP >= ctx.qNP],
      ['fld', '守備率', '（刺殺＋補殺）÷（刺殺＋補殺＋失策）。守備機会でミスをしなかった割合。', (f) => f.fpct, f3, 1, (f) => f.PO + f.A + f.E >= ctx.qCh],
      ['fld', '守備機会', '刺殺＋補殺＋失策。アウトに関わった機会の多さ。', (f) => f.PO + f.A + f.E, String, 1, (f) => f.PO + f.A + f.E > 0],
      ['fld', '盗塁阻止率', '捕手が盗塁を刺した割合（盗塁刺÷（許盗塁＋盗塁刺））。', (f) => f.cs, f3, 1, (f) => f.SBA + f.CSO >= 3],
      ['att', '練習出席率', '練習（自主練を含む）に参加した割合（参加÷対象の練習）。チームの活動への参加の度合い。', (a) => a.rate, pct, 1, (a) => a.n > 0],
    ];
  };

  // ---------- ランキング（レポートとアプリの集計で共用）：項目ごとに上位5人を横棒グラフで ----------
  const RK_IC = { 打率: 'bat', 出塁率: 'game', 長打率: 'bolt', OPS: 'stats', 安打: 'check', 本塁打: 'arrow', 打点: 'target', 得点: 'home', 四死球: 'eye', 盗塁: 'run', 得点圏打率: 'goal', 防御率: 'shield', WHIP: 'layers', 奪三振: 'ball', 奪三振率: 'bars', 与四死球率: 'compass', 投球回: 'clock', ストライク率: 'target', 守備率: 'glove', 守備機会: 'field', 盗塁阻止率: 'mask', 練習出席率: 'cal' };
  const RK_GRP = { bat: '打撃', pit: '投手', fld: '守備', att: '練習' };
  const PRAC_FROM0 = '2026-10-01';
  A.rankingData = (y, cat, topN = 5) => {
    const R0 = A.RPT;
    const ag = A.seasonAgg(y, cat);
    const ys = String(y || '');
    const range = ys.includes('~') ? ys.split('~') : null;
    const end0 = range ? range[1] || today() : `${ys || new Date().getFullYear()}-12-31`;
    const pEnd = end0 < today() ? end0 : today();
    const n = ag.games.length;
    const ctx = { qPA: Math.max(1, n * 2), qOuts: Math.max(3, n * 3), qRisp: Math.max(5, n), qNP: 30, qCh: Math.max(5, n) };
    const ok = (id) => !!A.P[id];
    const pracs = A.S.events.filter((e) => e.type === 'practice' && e.status !== 'cancelled' && e.date && e.date >= PRAC_FROM0 && e.date <= pEnd && (!range || !range[0] || e.date >= range[0]));
    const attOf = (pid) => { const c = pracs.filter((e) => A.attStatus('event', e.id, pid) === 'yes').length; return { n: pracs.length, yes: c, rate: pracs.length ? c / pracs.length : null }; };
    const src = {
      bat: Object.fromEntries(Object.keys(ag.bat).filter(ok).map((id) => [id, R0.batCalc(ag.bat[id])])),
      pit: Object.fromEntries(Object.keys(ag.pit).filter(ok).map((id) => [id, R0.pitCalc(ag.pit[id])])),
      fld: Object.fromEntries(Object.keys(ag.fld).filter(ok).map((id) => [id, R0.fldCalc(ag.fld[id], ag.fpos[id])])),
      att: Object.fromEntries(A.allPlayers().filter((p) => !A.isOB(p)).map((p) => [p.id, attOf(p.id)])),
    };
    const condOf = (nm) => (({ 打率: 1, 出塁率: 1, 長打率: 1, OPS: 1 })[nm] ? `規定打席（${ctx.qPA}打席）以上` : ({ 防御率: 1, WHIP: 1, 奪三振率: 1, 与四死球率: 1 })[nm] ? `規定投球回（${R0.ipText(ctx.qOuts)}回）以上` : nm === '得点圏打率' ? `得点圏打数${ctx.qRisp}以上` : nm === '守備率' ? `守備機会${ctx.qCh}以上` : nm === 'ストライク率' ? `投球数${ctx.qNP}以上` : nm === '盗塁阻止率' ? '盗塁企図3以上' : nm === '練習出席率' ? '2026/10/1以降の練習（自主練を含む）' : '1以上の選手');
    const items = rankDefs(ctx).map(([grp, nm, mean, get, fmt, hi, okf]) => {
      const list = Object.entries(src[grp]).filter(([, x]) => okf(x) && get(x) != null && isFinite(get(x))).map(([id, x]) => [id, get(x)]).sort((a, b) => (hi ? b[1] - a[1] : a[1] - b[1]));
      let last = null, rk = 0;
      const rows = list.map(([id, v], i) => { if (v !== last) { rk = i + 1; last = v; } return { id, v, rk, txt: fmt(v) }; }).filter((x) => x.rk <= topN);
      return { grp, nm, mean: mean + (hi ? '' : '小さいほど上位です。'), hi, cond: condOf(nm), rows };
    });
    return { ctx, items, games: n };
  };
  // 横棒：大きいほど上位の項目は値の大きさ、小さいほど上位の項目（防御率など）は1位を最長にして比べる
  A.rankingBars = (data, mode) => {
    const nameOf = (id) => { const no = A.numberOf(id); return `${esc(A.P[id] ? A.P[id].name : '')}${no ? `<span class="rkb-no">#${esc(no)}</span>` : ''}`; };
    const card = (it) => {
      const vals = it.rows.map((x) => x.v);
      const mx = Math.max(...vals, 0), mn = Math.min(...vals);
      const w = (v) => { if (!vals.length) return 0; if (it.hi) return mx > 0 ? Math.max(3, (v / mx) * 100) : 3; return v > 0 ? Math.max(3, (mn / v) * 100) : 100; };
      return `<div class="rkb-card"><div class="rkb-h"><span class="rkb-ic">${A.icon(RK_IC[it.nm] || 'stats')}</span><b>${esc(it.nm)}</b><span class="rkb-grp">${RK_GRP[it.grp]}</span></div>
        <div class="rkb-d">${esc(it.mean)}<span>対象：${esc(it.cond)}</span></div>
        ${it.rows.length ? it.rows.map((x) => `<div class="rkb-row${x.rk === 1 ? ' top' : ''}"><span class="rkb-rk">${x.rk}位</span><span class="rkb-nm">${nameOf(x.id)}</span><span class="rkb-bw"><i style="width:${w(x.v).toFixed(1)}%"></i></span><b class="rkb-v">${esc(x.txt)}</b></div>`).join('') : '<div class="rkb-none">対象の選手がいません</div>'}</div>`;
    };
    return `<div class="rkb ${mode === 'app' ? 'rkb-app' : 'rkb-print'}">${data.items.map(card).join('')}</div>`;
  };
  A.rankingHtml = (y, cat) => { const d = A.rankingData(y, cat); return `${A.rankingBars(d, 'app')}<div class="small muted">項目ごとの上位5人です（同じ値は同じ順位）。規定打席はチームの試合数×2（${d.ctx.qPA}打席）、規定投球回はチームの試合数×1（${A.RPT.ipText(d.ctx.qOuts)}回）です。棒の長さは1位との比べ方で、防御率など小さいほど上位の項目は1位がいちばん長くなります。</div>`; };

  A.views.report = {
    tab: 'more',
    render(r) {
      const own = A.ownTeam();
      if (!own) return '<div class="card muted">自チームが設定されていません</div>';
      A.scnReset && A.scnReset();
      const R0 = A.RPT;
      const yq = r.q.get('y') || '', fq = r.q.get('f') || '', tq = r.q.get('t') || '', cat = r.q.get('c') || '', dept = r.q.get('d') || '';
      const y = yq || `${fq}~${tq}`;
      const label = yq ? `${yq}年シーズン` : `${ymd(fq) || 'はじめ'}〜${ymd(tq) || '現在'}`;
      const ag = A.seasonAgg(y, cat);
      const games = ag.games.slice().sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || '')));
      const pEnd = yq ? `${yq}-12-31` : tq || today();
      const pStart = yq ? `${yq}-01-01` : fq || '';
      const meId = A.me && A.me.player_id;
      const meName = meId && A.P[meId] ? A.P[meId].name : (A.me && A.me.name) || '';
      const td = new Date();

      // ---------- 表紙（会社の報告書の書式） ----------
      // 上の押印欄：選んだ人の名前と、その横に押印（予備3つ）。1段に4人
      const sel = (r.q.get('r') || '').split(',').filter((id) => A.P[id]);
      const rank = (p) => { const i = STAMP_ROLES.indexOf(stampRole(p)); return i < 0 ? 9 : i; };
      const people = sel.map((id) => A.P[id]); // 出力画面で決めた並び（左上から）
      const cells = [...people.map((p) => p.name), '', '', ''];
      // 名前は縦書きの細い欄、その右に正方形の押印欄。1段に10人（A4横）
      const PER = 10;
      const topRows = []; for (let i = 0; i < cells.length; i += PER) topRows.push(cells.slice(i, i + PER));
      const topGrid = `<div class="fg-top">${topRows.map((row) => `<div class="fg-trow">${row.map((n) => `<div class="fg-pair"><div class="fg-nm"><span>${esc(n)}</span></div><div class="fg-st"></div></div>`).join('')}</div>`).join('')}</div>`;
      // 下の押印欄（固定）
      const BOT = ['相談役', '', '', '監督', 'キャプテン', '副キャプテン', 'マネージャー', '作成者'];
      const cover = `<section class="rp-sec rp-fgn">
        ${topGrid}
        <div class="fg-mid"><span class="fg-title">報　告　書</span></div>
        <table class="fg-main"><colgroup><col style="width:40mm"><col style="width:38mm">${BOT.map(() => '<col style="width:14mm">').join('')}</colgroup><tbody>
          <tr class="fg-h"><td class="fg-date" rowspan="2"><span>${td.getFullYear()}　年　${td.getMonth() + 1}　月　${td.getDate()}　日</span></td><td class="fg-dlab">部　署　名</td>${BOT.map((l) => `<td class="fg-rl">${esc(l)}</td>`).join('')}</tr>
          <tr class="fg-s"><td class="fg-dept">${esc(dept)}</td>${BOT.map((l) => `<td class="fg-sb">${l === '作成者' ? `<span class="fg-mk">${esc(meName)}</span>` : ''}</td>`).join('')}</tr>
          <tr><td colspan="${2 + BOT.length}" class="fg-line fg-subj">件名：${esc(own.name)} 野球部　${esc(label)}　活動レポート${cat ? `（${esc(A.catLabel(cat))}）` : ''}</td></tr>
          <tr><td colspan="${2 + BOT.length}" class="fg-line">対象：${esc(label)}（${games.length}試合）</td></tr>
          <tr><td colspan="${2 + BOT.length}" class="fg-line">内容：別紙のとおり（目次を参照）</td></tr>
        </tbody></table>
        <table class="fg-foot"><tbody><tr><td class="fg-tk">備　考</td><td class="fg-tkb"></td></tr></tbody></table>
      </section>`;

      // ---------- 1. 試合記録（チーム） ----------
      const lines = games.map((g) => ({ g, s: A.gameLine(g) }));
      const opp = (g) => A.teamName(g.our_team_id === own.id ? g.opp_team_id : g.our_team_id);
      const gameRows = lines.map(({ g, s }, i) => tr([`${i + 1}`, ymd(g.date), esc(g.category || ''), esc(opp(g)), R0.ourHalf(g) === 'top' ? '先攻' : '後攻', `${s.our} - ${s.opp}`, `${esc(s.res || '')}${g.end_reason ? `（${esc(g.end_reason)}）` : ''}`, esc(g.end_note || '')]));
      const w = lines.filter((x) => x.s.res === '勝').length, l = lines.filter((x) => x.s.res === '負').length, d = lines.filter((x) => x.s.res === '分').length;
      const teamGames = sec('試合記録（チーム）', tbl(['No.', '日付', '区分', '相手', '先後', 'スコア', '結果', '備考'], gameRows), `${games.length}試合　${w}勝${l}敗${d}分　得点${ag.rf}・失点${ag.ra}`);

      // ---------- 2. 集計（チーム） ----------
      const tb = R0.batCalc(R0.sumBat(ag, null));
      const tp = R0.pitCalc(Object.values(ag.pit).reduce((o, st) => { for (const [k, v] of Object.entries(st)) o[k] = (o[k] || 0) + (Number(v) || 0); return o; }, {}));
      const tf = R0.fldCalc(Object.values(ag.fld).reduce((o, st) => { for (const [k, v] of Object.entries(st)) o[k] = (o[k] || 0) + (Number(v) || 0); return o; }, {}), {});
      const teamErr = lines.reduce((t, { g, s }) => t + ((s.r.totals[R0.ourHalf(g)] || {}).E || 0), 0);
      const kv = (list) => `<div class="rp-kv">${list.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
      const teamAgg = sec('集計（チーム）', `<h3 class="rp-h3">打撃</h3>${kv([['打率', R0.f3(tb.avg)], ['出塁率', R0.f3(tb.obp)], ['長打率', R0.f3(tb.slg)], ['OPS', R0.f3(tb.ops)], ['得点圏打率', R0.f3(tb.risp)], ['打席', tb.PA], ['打数', tb.AB], ['安打', tb.H], ['二塁打', tb.D], ['三塁打', tb.T], ['本塁打', tb.HR], ['打点', tb.RBI], ['得点', ag.rf], ['四球', tb.BB], ['死球', tb.HBP], ['三振', tb.SO], ['犠打', tb.SH], ['犠飛', tb.SF], ['併殺打', tb.GDP], ['残塁', tb.LOB]])}
        <h3 class="rp-h3">投手</h3>${kv([['防御率', R0.fmt2(tp.era)], ['WHIP', R0.fmt2(tp.whip)], ['奪三振率', R0.fmt2(tp.k9)], ['与四死球率', R0.fmt2(tp.bb9)], ['ストライク率', R0.pct(tp.strp)], ['投球回', R0.ipText(tp.outs)], ['打者', tp.BF], ['投球数', tp.NP], ['被安打', tp.H], ['被本塁打', tp.HR], ['与四球', tp.BB], ['与死球', tp.HBP], ['奪三振', tp.SO], ['暴投', tp.WP], ['失点', tp.R], ['自責点', tp.ER]])}
        <h3 class="rp-h3">守備・走塁</h3>${kv([['守備率', R0.f3(tf.fpct)], ['刺殺', tf.PO], ['補殺', tf.A], ['失策（イニング表）', teamErr], ['1試合あたり失策', games.length ? (teamErr / games.length).toFixed(2) : '-'], ['併殺', tf.DP], ['捕逸', tf.PB], ['盗塁', tb.SB], ['盗塁刺', tb.CS], ['盗塁成功率', R0.pct(tb.sbp)], ['盗塁阻止率', R0.f3(tf.cs)]])}`, '期間内の試合を、スコアの記録から集計しています。');

      // ---------- 3. 集計（個人）：まとめの表 → 各個人の分析（アプリの集計と同じ表・グラフ） ----------
      const bIds = Object.keys(ag.bat).filter((id) => A.P[id]).sort(byNo), pIds = Object.keys(ag.pit).filter((id) => A.P[id]).sort(byNo), fIds = Object.keys(ag.fld).filter((id) => A.P[id]).sort(byNo);
      const B = (id) => R0.batCalc(ag.bat[id]), P = (id) => R0.pitCalc(ag.pit[id]), F = (id) => R0.fldCalc(ag.fld[id], ag.fpos[id]);
      const indAgg = sec('集計（個人）', `<h3 class="rp-h3">打撃</h3>${tbl(['選手', '試合', '打席', '打数', '得点', '安打', '二塁打', '三塁打', '本塁打', '塁打', '打点', '四球', '死球', '三振', '犠打', '犠飛', '併殺打', '残塁', '盗塁', '盗塁刺', '打率', '出塁率', '長打率', 'OPS', '得点圏打率', '三振率'], bIds.map((id) => { const b = B(id); return tr([nameNo(id), b.G, b.PA, b.AB, b.R, b.H, b.D, b.T, b.HR, b.TB, b.RBI, b.BB, b.HBP, b.SO, b.SH, b.SF, b.GDP, b.LOB, b.SB, b.CS, `<b>${R0.f3(b.avg)}</b>`, R0.f3(b.obp), R0.f3(b.slg), R0.f3(b.ops), R0.f3(b.risp), R0.pct(b.kp)]); }), 'rpt-wide')}
        <h3 class="rp-h3">投手</h3>${tbl(['選手', '登板', '投球回', '打者', '投球数', '被安打', '被本塁打', '与四球', '与死球', '奪三振', '暴投', '失点', '自責点', '防御率', 'WHIP', '奪三振率', '与四死球率', 'ストライク率'], pIds.map((id) => { const p = P(id); return tr([nameNo(id), p.G, R0.ipText(p.outs), p.BF, p.NP, p.H, p.HR, p.BB, p.HBP, p.SO, p.WP, p.R, p.ER, `<b>${R0.fmt2(p.era)}</b>`, R0.fmt2(p.whip), R0.fmt2(p.k9), R0.fmt2(p.bb9), R0.pct(p.strp)]); }), 'rpt-wide')}
        <h3 class="rp-h3">守備</h3>${tbl(['選手', '守備回', '刺殺', '補殺', '失策', '併殺', 'FC', '守備率', '捕手回数', '捕逸', '許盗塁', '盗塁刺', '盗塁阻止率'], fIds.map((id) => { const f = F(id); return tr([nameNo(id), R0.ipText(f.outs), f.PO, f.A, f.E, f.DP, f.FC, `<b>${R0.f3(f.fpct)}</b>`, f.COUTS ? R0.ipText(f.COUTS) : '-', f.PB || '-', f.SBA || '-', f.CSO || '-', f.COUTS ? R0.f3(f.cs) : '-']); }), 'rpt-wide')}`);
      // 分析のページ：チーム全体（2〜3ページ・すべての項目）→ 1人1ページ。打撃・投手・守備・走塁で区切る（棒グラフは使わない）
      const f3 = R0.f3, pc = R0.pct;
      const mini = (head, rows, cls = '') => `<table class="rpm ${cls}"><thead><tr>${head.map((h, k) => `<th class="${k === 0 ? 'l' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="muted">記録なし</td></tr>`}</tbody></table>`;
      const mrow = (cells) => `<tr>${cells.map((c, k) => `<td class="${k === 0 || !isNum(c) ? 'l' : ''}">${c}</td>`).join('')}</tr>`;
      const kvm = (list, one) => one ? `<table class="rpm rpkv rpkv1"><tbody>${list.map(([k2, v]) => `<tr><th class="l">${k2}</th><td>${v}</td></tr>`).join('')}</tbody></table>` : `<table class="rpm rpkv"><tbody>${list.reduce((acc, x, k) => { if (k % 2 === 0) acc.push([x]); else acc[acc.length - 1].push(x); return acc; }, []).map((pr) => `<tr>${pr.map(([k2, v]) => `<th class="l">${k2}</th><td>${v}</td>`).join('')}${pr.length < 2 ? '<th></th><td></td>' : ''}</tr>`).join('')}</tbody></table>`;
      const box = (title, body, cls = '') => `<div class="rpb ${cls}"><div class="rpbt">${title}</div>${body}</div>`;
      const band = (title, body) => `<div class="rp-band rp-band-${{ 打撃: 'bat', 投手: 'pit', 守備: 'fld', 走塁: 'run' }[title] || ''}"><div class="rp-bandh">${title}</div><div class="rp-pbg">${body}</div></div>`;
      const onB = (bs, b) => !!(bs && (bs[b] || bs[String(b)]));
      const hasR = (bs) => [1, 2, 3].some((k) => onB(bs, k));
      // ドーナツの円グラフと、数・割合の表
      const pie = (parts, total, unit) => {
        const R = 15, C = 2 * Math.PI * R;
        let off = 0;
        const arcs = total ? parts.filter((x) => x[1]).map(([, n, col]) => { const len = (n / total) * C; const a = `<circle r="${R}" cx="20" cy="20" fill="none" stroke="${col}" stroke-width="8" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 20 20)"/>`; off += len; return a; }).join('') : '';
        const svg = `<svg class="rp-pie" viewBox="0 0 40 40" aria-hidden="true"><circle r="${R}" cx="20" cy="20" fill="none" stroke="#eee" stroke-width="8"/>${arcs}<text x="20" y="21.5" text-anchor="middle" font-size="6" font-weight="700">${total}</text><text x="20" y="27" text-anchor="middle" font-size="3.6">${unit}</text></svg>`;
        return `<div class="rp-piew">${svg}${mini(['', '数', '割合'], parts.map(([l, n, col]) => mrow([`<i class="rp-sw" style="background:${col}"></i>${l}`, n, pc(total ? n / total : null)])))}</div>`;
      };
      // 色の濃さで表す表（アプリの「状況別」と同じ。打率が高いほど濃い緑、投手は被打率が高いほど濃い赤）
      const heat = (v, n, sub, red) => (n ? `<td class="hc" style="background:${v == null ? '#f1efe8' : red ? `rgba(196,73,54,${(0.1 + v * 0.8).toFixed(2)})` : `rgba(15,110,90,${(0.12 + v * 0.75).toFixed(2)})`};${v != null && v > 0.45 ? 'color:#fff' : ''}"><b>${v == null ? '-' : f3(v)}</b><i>${sub}</i></td>` : '<td class="hc hc0">-</td>');
      const avgHeat = (L0) => { const o = R0.avgOf(L0); return heat(o.ab ? o.h / o.ab : null, L0.length, `${L0.length}打席`); };
      const oppHeat = (L0) => { const o = R0.oppOf(L0); return heat(o.avg, L0.length, `${L0.length}人`, true); };
      const RUN_G = [['走者なし', (bs) => !hasR(bs)], ['一塁', (bs) => onB(bs, 1) && !onB(bs, 2) && !onB(bs, 3)], ['二塁', (bs) => !onB(bs, 1) && onB(bs, 2) && !onB(bs, 3)], ['三塁', (bs) => !onB(bs, 1) && !onB(bs, 2) && onB(bs, 3)], ['一・二塁', (bs) => onB(bs, 1) && onB(bs, 2) && !onB(bs, 3)], ['一・三塁', (bs) => onB(bs, 1) && !onB(bs, 2) && onB(bs, 3)], ['二・三塁', (bs) => !onB(bs, 1) && onB(bs, 2) && onB(bs, 3)], ['満塁', (bs) => onB(bs, 1) && onB(bs, 2) && onB(bs, 3)], ['走者あり', hasR], ['得点圏', (bs) => onB(bs, 2) || onB(bs, 3)]];
      const RUN_K = ['000', '100', '010', '001', '110', '101', '011', '111'];
      const runGrid = (rows, cell, bsOf, outsOf) => `<table class="rpm rph icg"><thead><tr><th class="l">走者＼アウト</th><th>${A.outIc(0)}</th><th>${A.outIc(1)}</th><th>${A.outIc(2)}</th><th>計</th></tr></thead><tbody>${RUN_G.map(([l, f], k) => `<tr class="${k >= 8 ? 'sum' : ''}"><th class="${k >= 8 ? 'l' : 'c'}">${k >= 8 ? l : A.baseIc(RUN_K[k])}</th>${[0, 1, 2, null].map((o) => cell(rows.filter((x) => f(bsOf(x)) && (o == null || outsOf(x) === o)))).join('')}</tr>`).join('')}</tbody></table>`;
      const cntGrid = (cell) => `<table class="rpm rph icg"><thead><tr><th class="l">B＼S</th><th>${A.strikeIc(0)}</th><th>${A.strikeIc(1)}</th><th>${A.strikeIc(2)}</th></tr></thead><tbody>${[0, 1, 2, 3].map((bb) => `<tr><th class="c">${A.ballIc(bb)}</th>${[0, 1, 2].map((ss) => cell(bb, ss)).join('')}</tr>`).join('')}</tbody></table>`;
      const sumObj = (list) => list.reduce((o, st) => { for (const [k, v] of Object.entries(st || {})) o[k] = (o[k] || 0) + (Number(v) || 0); return o; }, {});
      const POSN = { P: '投手', C: '捕手', '1B': '一塁', '2B': '二塁', '3B': '三塁', SS: '遊撃', LF: '左翼', CF: '中堅', RF: '右翼' };
      const posAggOf = (pid) => { const out = {}; for (const [k, m] of Object.entries(ag.fpos)) { if (pid && k !== pid) continue; for (const [ps, x] of Object.entries(m)) { const t = (out[ps] = out[ps] || {}); for (const [f, v] of Object.entries(x)) t[f] = (t[f] || 0) + (Number(v) || 0); } } return out; };
      // 打球の方向：グラウンドを3つに分けて割合を書く（右打者は左方向が引っ張り、左打者は右方向が引っ張り）
      const dirField = (inPlay, hand) => {
        const n = inPlay.length;
        const cnt = { L: 0, C: 0, R: 0 }; for (const x of inPlay) cnt[x.d]++;
        const lab = (d) => (!hand ? '' : d === 'C' ? 'センター' : (d === 'L') === (hand !== '左') ? '引っ張り' : '流し');
        const sx = (deg) => 150 + 300 * Math.sin((deg * Math.PI) / 180), sy = (deg) => 252 - 300 * Math.cos((deg * Math.PI) / 180);
        const txt = (x, yy, d, nm) => `<text x="${x}" y="${yy}" text-anchor="middle" class="rp-ft1">${nm}</text><text x="${x}" y="${yy + 30}" text-anchor="middle" class="rp-ft2">${n ? Math.round((cnt[d] / n) * 100) : 0}%</text><text x="${x}" y="${yy + 47}" text-anchor="middle" class="rp-ft3">${lab(d) ? `${lab(d)}・` : ''}${cnt[d]}本</text>`;
        return n ? `<svg class="rp-field" viewBox="${A.SPRAY_VB}"><path class="rp-g" d="M150 252 L-14 88 A232 232 0 0 1 314 88 Z"/><line x1="150" y1="252" x2="${sx(-15).toFixed(1)}" y2="${sy(-15).toFixed(1)}" class="rp-fl"/><line x1="150" y1="252" x2="${sx(15).toFixed(1)}" y2="${sy(15).toFixed(1)}" class="rp-fl"/><polygon points="150,236 204,182 150,128 96,182" class="rp-inf"/>${txt(48, 112, 'L', '左方向')}${txt(150, 48, 'C', '中方向')}${txt(252, 112, 'R', '右方向')}</svg>` : '<div class="rpmz">方向のわかる打球なし</div>';
      };
      // ポジション：ダイヤモンドに位置ごとの割合と守備率
      const POS_XY = { P: [150, 194], C: [150, 248], '1B': [226, 176], '2B': [196, 130], '3B': [74, 176], SS: [104, 130], LF: [48, 86], CF: [150, 50], RF: [252, 86] };
      const posField = (fp, mode) => {
        const tot = Object.values(fp).reduce((t, x) => t + (mode === 'err' ? x.E || 0 : x.OUTS || 0), 0);
        const lab = (k) => { const x = fp[k]; if (!x) return ''; const v = mode === 'err' ? x.E || 0 : x.OUTS || 0; const [cx, cy] = POS_XY[k]; const fpv = R0.rate3((x.PO || 0) + (x.A || 0), (x.PO || 0) + (x.A || 0) + (x.E || 0)); const cls = (A.POS_SHORT[k] || ['', 'd'])[1]; return `<g><rect x="${cx - 31}" y="${cy - 17}" width="62" height="34" rx="6" class="rp-pb-${cls}"/><text x="${cx}" y="${cy - 3}" text-anchor="middle" class="rp-pt1">${(A.POS_SHORT[k] || [k])[0]} ${tot ? Math.round((v / tot) * 100) : 0}%</text><text x="${cx}" y="${cy + 11}" text-anchor="middle" class="rp-pt2">守備率${fpv}</text></g>`; };
        return `<svg class="rp-field" viewBox="-20 26 340 244"><path class="rp-g" d="M150 252 L-14 88 A232 232 0 0 1 314 88 Z"/><polygon points="150,236 204,182 150,128 96,182" class="rp-inf"/>${Object.keys(POS_XY).map(lab).join('')}</svg><div class="rpmz">${mode === 'err' ? '％は失策の割合（チームの失策のうち、その位置の失策）' : '％は守った回（イニング）の割合'}</div>`;
      };
      const posMarksOf = (list) => { const order = Object.keys(A.POS_SHORT); return `<span class="posm">${[...new Set(list)].filter((x) => A.POS_SHORT[x]).sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((x) => `<i class="pm-${A.POS_SHORT[x][1]}">${A.POS_SHORT[x][0]}</i>`).join('')}</span>`; };
      const stealOf = (pid) => {
        const st = { 1: [[], []], 2: [[], []], 3: [[], []] };
        const other = {};
        const own = new Set(bIds);
        for (const { s } of lines) for (const row of s.r.rows) {
          if (row.play.kind !== 'runner') continue;
          const d = E.parseJson(row.play.runners, {}) || {};
          for (const b2 of ['1', '2', '3']) {
            const x = row.basesBefore && (row.basesBefore[b2] || row.basesBefore[Number(b2)]);
            if (!x || !(pid ? x.player_id === pid : own.has(x.player_id))) continue;
            const to = d[b2];
            if (!to || to === '-') continue;
            if (row.play.result === 'SB' || row.play.result === 'CS') st[b2][to === 'O' ? 1 : 0].push(row);
            else { const lab = `${(E.RUNNER_EVENTS[row.play.result] || {}).label || row.play.result}${to === 'O' ? 'でアウト' : 'で進塁'}`; other[lab] = (other[lab] || 0) + 1; }
          }
        }
        return { st, other, adv: Object.entries(other).filter(([k]) => k.endsWith('進塁')).reduce((t, [, v]) => t + v, 0) };
      };
      const trendPts = (rows) => {
        const by = new Map(); for (const x of rows) { if (!by.has(x.g.id)) by.set(x.g.id, { g: x.g, L: [] }); by.get(x.g.id).L.push(x); }
        const list = [...by.values()].sort((a, b) => (a.g.date + (a.g.start_time || '')).localeCompare(b.g.date + (b.g.start_time || '')));
        let ab = 0, h = 0; const pts = [];
        for (const { g, L } of list) { for (const x of L) { if (x.def.ab) ab++; if (R0.isHit(x.code)) h++; } if (ab) pts.push({ l: g.date.slice(5).replace('-', '/'), v: h / ab }); }
        return pts;
      };
      const OUTK = [['GO', 'ゴロ', '#1b8fc4'], ['FO', 'フライ', '#74c0fc'], ['LO', 'ライナー', '#4c6ef5'], ['DP', '併殺打', '#0b3d91'], ['FC', '野選', '#99a3ad']];
      const ERRK = [['捕球', (e) => e.err_type === '捕球' || ['ground', 'fly', 'catch'].includes(e.cat), '#e8590c'], ['送球', (e) => e.cat === 'throw', '#c2255c'], ['判断', (e) => e.cat === 'judge', '#7048e8'], ['種類なし', (e) => e.cat === 'none', '#adb5bd']];
      const pageFor = (pid) => {
        const team = !pid;
        const b = team ? R0.batCalc(R0.sumBat(ag, null)) : B(pid);
        const hasBat = team ? bIds.length > 0 : !!ag.bat[pid];
        const hasPit = team ? pIds.length > 0 : !!ag.pit[pid];
        const fp = posAggOf(pid);
        const hasFld = Object.keys(fp).length > 0;
        const out = [];
        // ----- 打撃 -----
        if (hasBat) {
          const rows = A.anaRows(pid || null, y, cat);
          const parts = R0.RES_GROUPS.map(([l, f, col]) => [l, rows.filter((x) => f(x.code)).length, col]);
          const outs = rows.filter((x) => OUTK.some(([k]) => k === x.code));
          const inPlay = rows.filter((x) => ['1B', '2B', '3B', 'HR', 'GO', 'FO', 'LO', 'DP', 'SH', 'SF', 'E', 'FC'].includes(x.code)).map((x) => ({ ...x, d: R0.dirOf(x.p) })).filter((x) => x.d);
          const hands = [...new Set(rows.map((x) => x.bh).filter(Boolean))];
          const hand = !team && hands.length === 1 ? hands[0] : '';
          const cnt = rows.filter((x) => x.count);
          const pts = trendPts(rows);
          const items = [
            box('主な数字', kvm([['打率', `<b>${f3(b.avg)}</b>`], ['出塁率', f3(b.obp)], ['長打率', f3(b.slg)], ['OPS', f3(b.ops)], ['得点圏打率', f3(b.risp)], ['打席', b.PA], ['打数', b.AB], ['安打', b.H], ['二塁打', b.D], ['三塁打', b.T], ['本塁打', b.HR], ['打点', b.RBI], ['四死球', b.BB + b.HBP], ['三振', b.SO], ['犠打・犠飛', b.SH + b.SF], ['三振率', pc(b.kp)]])),
            box('打席結果の内訳', pie(parts, rows.length, '打席')),
            box('凡打の内訳', pie(OUTK.map(([k, l, col]) => [l, outs.filter((x) => x.code === k).length, col]), outs.length, '凡打')),
            box('打率の推移（試合ごとの通算）', pts.length >= 2 ? `<div class="rp-line">${R0.lineChart(pts, '通算打率')}</div>` : '<div class="rpmz">2試合以上の記録で表示</div>'),
            box(`打球の方向${hand ? `（${hand}打者）` : '（グラウンドの方向）'}`, dirField(inPlay, hand)),
            box('状況別：打席が終わったカウント（打率）', cnt.length ? cntGrid((bb, ss) => avgHeat(cnt.filter((x) => x.count.b === bb && x.count.s === ss))) : '<div class="rpmz">投球の記録なし</div>'),
            box('状況別：走者×アウト（打率）', runGrid(rows, avgHeat, (x) => x.row.basesBefore, (x) => x.row.outsBefore), 'rpb-w2'),
          ];
          // すべての選手（チームも）：打席の中身・場面別の打率・打球の強さ・試合ごとの打撃
          const pcsOf = (x) => String(x.p.pitches || '').replace(/[^BCSFX]/g, '');
          const wp = rows.filter((x) => pcsOf(x).length);
          const sw = wp.reduce((t, x) => t + [...pcsOf(x)].filter((c) => 'SFX'.includes(c)).length, 0), wh = wp.reduce((t, x) => t + [...pcsOf(x)].filter((c) => c === 'S').length, 0);
          const ar = (l, L0) => { const o = R0.avgOf(L0); return mrow([l, L0.length, `${o.h}/${o.ab}`, `<b>${o.avg}</b>`]); };
          const pw = rows.filter((x) => x.p.bb_power);
          const byG = new Map(); for (const x of rows) { if (!byG.has(x.g.id)) byG.set(x.g.id, { g: x.g, L: [] }); byG.get(x.g.id).L.push(x); }
          const gList = [...byG.values()].sort((a, b2) => (a.g.date + (a.g.start_time || '')).localeCompare(b2.g.date + (b2.g.start_time || '')));
          items.push(
            box('打席の中身', kvm([['1打席の球数', wp.length ? (wp.reduce((t, x) => t + pcsOf(x).length, 0) / wp.length).toFixed(1) : '-'], ['初球を振った', pc(wp.length ? wp.filter((x) => 'SFX'.includes(pcsOf(x)[0])).length / wp.length : null)], ['空振り率', pc(sw ? wh / sw : null)], ['見逃し三振', rows.filter((x) => x.code === 'KL').length], ['初球打ち 打率', R0.avgOf(wp.filter((x) => pcsOf(x) === 'X')).avg], ['追い込まれて 打率', R0.avgOf(wp.filter((x) => R0.countsPassed(pcsOf(x)).seen.some(([, s2]) => s2 === 2))).avg], ['フルカウント', wp.filter((x) => R0.countsPassed(pcsOf(x)).seen.some(([b2, s2]) => b2 === 3 && s2 === 2)).length], ['ファウル2球以上の打席', wp.filter((x) => [...pcsOf(x)].filter((c) => c === 'F').length >= 2).length]], 1)),
            box('場面別の打率', mini(['場面', '打席', '安打/打数', '打率'], [ar('1〜3回', rows.filter((x) => x.row.inning <= 3)), ar('4〜6回', rows.filter((x) => x.row.inning >= 4 && x.row.inning <= 6)), ar('7回以降', rows.filter((x) => x.row.inning >= 7)), ar('イニング先頭', rows.filter((x) => x.row.outsBefore === 0 && !hasR(x.row.basesBefore))), ar('0アウト', rows.filter((x) => x.row.outsBefore === 0)), ar('1アウト', rows.filter((x) => x.row.outsBefore === 1)), ar('2アウト', rows.filter((x) => x.row.outsBefore === 2))])),
            box('打球の強さ', pw.length ? mini(['強さ', '本', '割合', '打率'], [['S', '強い'], ['M', '普通'], ['W', '弱い']].map(([k, l]) => { const L0 = pw.filter((x) => x.p.bb_power === k); return mrow([l, L0.length, pc(L0.length / pw.length), R0.avgOf(L0).avg]); })) : '<div class="rpmz">強さの記録なし</div>'),
            box(team ? '試合ごとの打撃（チーム）' : '出場した試合ごとの打撃', mini(['日付', '相手', '打席', '打数', '安打', '本塁打', '打点', '四死球', '三振', '打率'], gList.map(({ g, L }) => { const o = R0.avgOf(L); const rbi = L.reduce((t, x) => t + ((x.row && x.row.rbi) || 0), 0); return mrow([ymd(g.date).slice(5), esc(opp(g)), L.length, o.ab, o.h, L.filter((x) => x.code === 'HR').length, rbi, L.filter((x) => x.def.bb || x.def.hbp).length, L.filter((x) => x.def.so).length, o.avg]); })), 'rpb-w2'),
          );
          if (team) {
            // チーム全体だけ：打順別・打球の地点・ケース別得点率
            const loc = rows.filter((x) => x.p.hit_x !== '' && x.p.hit_x != null && x.p.hit_y !== '' && x.p.hit_y != null);
            const marks = loc.map((x) => { const cx = Number(x.p.hit_x) * 300, cy = Number(x.p.hit_y) * 262; return R0.isHit(x.code) ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="#1baf7a"/>` : `<path d="M${cx - 3.5} ${cy - 3.5}L${cx + 3.5} ${cy + 3.5}M${cx + 3.5} ${cy - 3.5}L${cx - 3.5} ${cy + 3.5}" stroke="#1d2b4f" stroke-width="2"/>`; }).join('');
            const re24 = (A.anaItems(null, y, cat) || []).find((it) => it.k === 're24');
            items.push(
              box('状況別：打順', mini(['打順', '打席', '安打/打数', '打率'], Array.from({ length: 9 }, (_, k) => ar(`${k + 1}番`, rows.filter((x) => String(x.slot) === String(k + 1)))))),
              box('打球の地点', loc.length ? `<svg class="field spray rp-field" viewBox="${A.SPRAY_VB}">${A.sprayBase(marks)}</svg><div class="rpmz">緑の丸＝ヒット、×＝アウト（${loc.length}本）</div>` : '<div class="rpmz">地点の記録なし</div>'),
              re24 ? box('ケース別の得点率（アウト・走者）', `<div class="rp-re24">${typeof re24.body === 'function' ? re24.body() : re24.body}</div>`, 'rpb-w2') : '',
            );
          }
          out.push(band('打撃', items.join('')));
        }
        // ----- 投手（成績がある人だけ） -----
        if (hasPit) {
          const pp = team ? R0.pitCalc(sumObj(pIds.map((id) => ag.pit[id]))) : P(pid);
          const rows = A.pitRows(pid || null, y, cat), o = R0.oppOf(rows);
          const wp = rows.filter((x) => x.pcs.length);
          const first = wp.filter((x) => 'CSFX'.includes(x.pcs[0])).length;
          const caseRow = (l, L0) => { const q = R0.oppOf(L0); return mrow([l, q.n, f3(q.avg), f3(q.obp), q.so, q.runs]); };
          const passed = {}, fin = {};
          for (const x of wp) { const cp = R0.countsPassed(x.pcs); for (const [bb, ss] of cp.seen) (passed[`${bb}-${ss}`] = passed[`${bb}-${ss}`] || []).push(x); const last = cp.next[cp.next.length - 1]; if (last) (fin[`${last[0]}-${last[1]}`] = fin[`${last[0]}-${last[1]}`] || []).push(x); }
          const innBy = (k) => { const m = {}; for (const x of rows) if (!k || x.pid === k) m[x.inning] = (m[x.inning] || 0) + x.runs; return m; };
          const innAll = innBy(''), inns = Object.keys(innAll).map(Number).sort((a, b2) => a - b2);
          const innRow = (l, m) => `<tr><th class="l">${l}</th>${inns.map((n) => `<td>${m[n] || 0}</td>`).join('')}<td><b>${inns.reduce((t, n) => t + (m[n] || 0), 0)}</b></td></tr>`;
          const items = [
            box('主な数字', kvm([['防御率', `<b>${R0.fmt2(pp.era)}</b>`], ['WHIP', R0.fmt2(pp.whip)], ['奪三振率', R0.fmt2(pp.k9)], ['与四死球率', R0.fmt2(pp.bb9)], ['登板', team ? games.length : pp.G], ['投球回', R0.ipText(pp.outs)], ['打者', pp.BF], ['被安打', pp.H], ['被本塁打', pp.HR], ['奪三振', pp.SO], ['与四死球', pp.BB + pp.HBP], ['失点', pp.R], ['自責点', pp.ER], ['被打率', f3(o.avg)], ['ストライク率', pc(pp.strp)], ['初球ストライク', pc(wp.length ? first / wp.length : null)]])),
            box('状況別：ケース', mini(['ケース', '打者', '被打率', '被出塁', '三振', '失点'], [caseRow('走者なし', rows.filter((x) => !hasR(x.bases))), caseRow('走者あり', rows.filter((x) => hasR(x.bases))), caseRow('得点圏', rows.filter((x) => onB(x.bases, 2) || onB(x.bases, 3))), caseRow('イニング先頭', rows.filter((x) => x.outs === 0 && !hasR(x.bases))), caseRow('対 右打者', rows.filter((x) => x.bh === '右')), caseRow('対 左打者', rows.filter((x) => x.bh === '左')), caseRow('1〜25球', rows.filter((x) => x.npBefore < 25)), caseRow('26〜50球', rows.filter((x) => x.npBefore >= 25 && x.npBefore < 50)), caseRow('51球〜', rows.filter((x) => x.npBefore >= 50))]), 'rpb-w2'),
            box('状況別：通ったカウント（被打率）', wp.length ? cntGrid((bb, ss) => oppHeat(passed[`${bb}-${ss}`] || [])) : '<div class="rpmz">投球の記録なし</div>'),
            box('状況別：走者×アウト（被打率）', runGrid(rows, oppHeat, (x) => x.bases, (x) => x.outs), 'rpb-w2'),
            team ? box('状況別：打席が完了したカウント（被打率）', wp.length ? cntGrid((bb, ss) => oppHeat(fin[`${bb}-${ss}`] || [])) : '<div class="rpmz">投球の記録なし</div>') : '',
            box('イニング別の失点', inns.length ? `<table class="rpm rpi"><thead><tr><th class="l"></th>${inns.map((n) => `<th>${n}回</th>`).join('')}<th>計</th></tr></thead><tbody>${team ? innRow('チーム', innAll) + pIds.map((k) => innRow(esc(A.P[k].name), innBy(k))).join('') : innRow('失点', innAll)}</tbody></table>` : '<div class="rpmz">記録なし</div>', 'rpb-w3'),
            box(team ? '試合ごとの投手（チーム）' : '登板した試合', (() => { const by = new Map(); for (const x of rows) { if (!by.has(x.g.id)) by.set(x.g.id, { g: x.g, L: [] }); by.get(x.g.id).L.push(x); } const list = [...by.values()].sort((a, b2) => (a.g.date + (a.g.start_time || '')).localeCompare(b2.g.date + (b2.g.start_time || ''))); return mini(['日付', '相手', '打者', '球数', '被安打', '与四死球', '奪三振', '失点', '被打率'], list.map(({ g, L }) => { const q = R0.oppOf(L); return mrow([ymd(g.date).slice(5), esc(opp(g)), q.n, L.reduce((t, x) => t + x.pcs.length, 0), q.h, q.bb + q.hbp, q.so, q.runs, f3(q.avg)]); })); })(), 'rpb-w2'),
          ];
          out.push(band('投手', items.join('')));
        }
        // ----- 守備 -----
        if (hasFld) {
          const f = team ? R0.fldCalc(sumObj(Object.values(ag.fld)), {}) : F(pid);
          const er = ag.errs.filter((e) => (team || e.pid === pid) && e.cat !== 'fc');
          const posRows = Object.entries(fp).sort((a, b2) => (b2[1].OUTS || 0) - (a[1].OUTS || 0)).map(([k, x]) => mrow([POSN[k] || k, R0.ipText(x.OUTS || 0), x.PO || 0, x.A || 0, x.E || 0, x.DP || 0, R0.rate3((x.PO || 0) + (x.A || 0), (x.PO || 0) + (x.A || 0) + (x.E || 0))]));
          const ch = f.PO + f.A + f.E;
          const teamErr = lines.reduce((t, { g, s }) => t + ((s.r.totals[R0.ourHalf(g)] || {}).E || 0), 0);
          const items = [
            box(team ? 'ポジション別（失策の割合）' : 'ポジション別（守った割合）', posField(fp, team ? 'err' : 'outs')),
            box('ポジション別の成績', mini(['守備', '守備回', '刺殺', '補殺', '失策', '併殺', '守備率'], posRows, 'rpm-s')),
            box('失策の内訳・エラー率', pie(ERRK.map(([l, t, col]) => [l, er.filter(t).length, col]), er.length, '失策') + '<div style="height:1.5mm"></div>' + kvm([['守備率', `<b>${f3(f.fpct)}</b>`], ['エラー率', pc(ch ? f.E / ch : null)], ...(team ? [['失策（イニング表）', teamErr], ['1試合あたり', games.length ? (teamErr / games.length).toFixed(2) : '-']] : [['失策', f.E], ['守備機会', ch]])], 1) + (f.COUTS ? `<div style="height:1.5mm"></div>${kvm([['捕手回数', R0.ipText(f.COUTS)], ['捕逸', f.PB], ['許盗塁', f.SBA], ['盗塁刺', f.CSO], ['盗塁阻止率', f3(f.cs)]], 1)}` : '')),
          ];
          const ERRN = { throw: '送球', judge: '判断', none: '種類なし', ground: '捕球（ゴロ）', fly: '捕球（フライ）', catch: '捕球' };
          const bTxt = (bs) => { const k = [1, 2, 3].filter((n) => onB(bs, n)); return !k.length ? '走者なし' : k.length === 3 ? '満塁' : k.map((n) => ['', '一', '二', '三'][n]).join('・') + '塁'; };
          if (!team) items.push(box('失策の一覧', er.length ? mini(['日付', '相手', '回', 'アウト', '走者', ...(team ? ['選手'] : []), '守備', '種類', '入った点'], er.slice().sort((a, b2) => (a.g.date || '').localeCompare(b2.g.date || '') || a.inning - b2.inning).map((e) => mrow([ymd(e.g.date).slice(5), esc(opp(e.g)), `${e.inning}回`, e.outs, bTxt(e.bases), ...(team ? [esc((A.P[e.pid] || {}).name || '')] : []), POSN[e.pos] || esc(e.pos || ''), ERRN[e.cat] || esc(e.err_type || ''), Number(e.runs) || 0]))) : '<div class="rpmz">失策なし</div>', 'rpb-w2'));
          if (team) items.push(box('選手ごとのエラー率', mini(['選手', '守備機会', '失策', 'エラー率', '守備率'], fIds.map((k) => { const x = F(k); const c = x.PO + x.A + x.E; return c ? mrow([nameNo(k), c, x.E, pc(x.E / c), f3(x.fpct)]) : ''; }).filter(Boolean)), 'rpb-w3'));
          out.push(band('守備', items.join('')));
        }
        // ----- 走塁 -----
        if (hasBat) {
          const reach = b.H + b.BB + b.HBP;
          const { st, other, adv } = stealOf(pid);
          const t = (k) => `${st[k][0].length}/${st[k][0].length + st[k][1].length}`;
          const items = [box('走塁の成績', kvm([['出塁', reach], ['得点', b.R], ['生還率', pc(reach ? b.R / reach : null)], ['盗塁', b.SB], ['盗塁刺', b.CS], ['盗塁成功率', pc(b.sbp)], ['二盗（成功/企図）', t('1')], ['三盗（成功/企図）', t('2')], ['本盗（成功/企図）', t('3')], ['盗塁以外の進塁', adv]], 1))];
          items.push(box('盗塁以外の走塁', Object.keys(other).length ? mini(['プレー', '回数'], Object.entries(other).sort((a, b2) => b2[1] - a[1]).map(([k, v]) => mrow([k, v]))) : '<div class="rpmz">記録なし</div>'));
          items.push(box('塁ごとの盗塁', mini(['塁', '成功', '失敗', '成功率'], [['二盗', '1'], ['三盗', '2'], ['本盗', '3']].map(([l, k]) => { const ok = st[k][0].length, ng = st[k][1].length; return mrow([l, ok, ng, pc(ok + ng ? ok / (ok + ng) : null)]); }))));
          if (team) {
            items.push(box('選手別の走塁', mini(['選手', '出塁', '得点', '生還率', '盗塁', '盗塁刺', '成功率'], bIds.map((k) => { const x = B(k); const rc = x.H + x.BB + x.HBP; return mrow([nameNo(k), rc, x.R, pc(rc ? x.R / rc : null), x.SB, x.CS, pc(x.sbp)]); })), 'rpb-w3'));
          }
          out.push(band('走塁', items.join('')));
        }
        if (team) return `<section class="rp-sec rp-team rp-paged" data-title="分析：チーム全体"><div class="rp-phead"><h2 class="rp-h">分析：チーム全体</h2><div class="rp-who">${esc(own.name)}　${games.length}試合　${w}勝${l}敗${d}分</div></div>${out.join('')}</section>`;
        const p = A.P[pid];
        const poss = posMarksOf([...(A.positionsOf(p) || []), ...Object.keys(fp)]);
        const head = `<div class="rp-phead"><h2 class="rp-h">個人の分析：${esc(p.name)}</h2><div class="rp-who"><b>${esc(p.name)}</b>${A.numberOf(pid) ? `<span>背番号 ${esc(A.numberOf(pid))}</span>` : ''}<span class="rp-poss">ポジション ${poss}</span>${p.throws_bats ? `<span>${esc(p.throws_bats)}</span>` : ''}</div></div>`;
        return `<section class="rp-sec rp-player rp-paged" data-title="個人の分析：${esc(p.name)}">${head}${out.join('')}</section>`;
      };
      const perPlayer = pageFor(null) + [...new Set([...bIds, ...pIds, ...fIds])].sort(byNo).map(pageFor).join('');

      // ---------- 4. ランキング（ランキングの右に、項目の意味と対象） ----------
      const PRAC_FROM = '2026-10-01';
      const pracs = A.S.events.filter((e) => e.type === 'practice' && e.status !== 'cancelled' && e.date && e.date >= PRAC_FROM && e.date <= (pEnd < today() ? pEnd : today()));
      const members = A.allPlayers().filter((p) => !A.isOB(p));
      const attOf = (pid, list) => { const n = list.length; const c = { yes: 0, no: 0, maybe: 0, unanswered: 0 }; for (const e of list) { const k = A.attStatus('event', e.id, pid); c[k] = (c[k] || 0) + 1; } return { n, ...c, rate: n ? c.yes / n : null }; };
      const att = members.map((p) => ({ p, all: attOf(p.id, pracs), self: attOf(p.id, pracs.filter((e) => e.self_practice === '1')), reg: attOf(p.id, pracs.filter((e) => e.self_practice !== '1')) }));
      const qPA = Math.max(1, games.length * 2), qOuts = Math.max(3, games.length * 3), ctx = { qPA, qOuts, qRisp: Math.max(5, games.length), qNP: 30, qCh: Math.max(5, games.length) };
      const src = { bat: Object.fromEntries(bIds.map((id) => [id, B(id)])), pit: Object.fromEntries(pIds.map((id) => [id, P(id)])), fld: Object.fromEntries(fIds.map((id) => [id, F(id)])), att: Object.fromEntries(att.map((x) => [x.p.id, x.all])) };
      const GRP = { bat: '打撃', pit: '投手', fld: '守備', att: '練習' };
      const condOf = (nm) => (({ 打率: 1, 出塁率: 1, 長打率: 1, OPS: 1 })[nm] ? `規定打席（${qPA}打席）以上` : ({ 防御率: 1, WHIP: 1, 奪三振率: 1, 与四死球率: 1 })[nm] ? `規定投球回（${R0.ipText(qOuts)}回）以上` : nm === '得点圏打率' ? `得点圏打数${ctx.qRisp}以上` : nm === '守備率' ? `守備機会${ctx.qCh}以上` : nm === 'ストライク率' ? `投球数${ctx.qNP}以上` : nm === '盗塁阻止率' ? '盗塁企図3以上' : nm === '練習出席率' ? '2026/10/1以降の練習（自主練を含む）' : '1以上の選手');
      const rkData = A.rankingData(y, cat);
      const rankSec = sec('ランキング', A.rankingBars(rkData, 'print'), `項目ごとの上位5人です。規定打席はチームの試合数×2（${qPA}打席）、規定投球回はチームの試合数×1（${R0.ipText(qOuts)}回）です。同じ値は同じ順位です。棒の長さは1位との比べ方で、防御率など小さいほど上位の項目は1位がいちばん長くなります。`);

      // ---------- 5. 練習の出席率（2026/10/1以降・自主練を含む） ----------
      const attSec = sec('練習の出席率', `${kv([['対象の練習', `${pracs.length}回`], ['うち自主練', `${pracs.filter((e) => e.self_practice === '1').length}回`], ['チームの平均出席率', R0.pct(att.length && pracs.length ? att.reduce((t, x) => t + (x.all.rate || 0), 0) / att.length : null)]])}
        ${tbl(['選手', '参加', '不参加', '未定', '未回答', '練習の参加', '自主練の参加', '出席率'], att.slice().sort((a, b) => (b.all.rate || 0) - (a.all.rate || 0)).map((x) => tr([nameNo(x.p.id), `${x.all.yes}/${x.all.n}`, x.all.no, x.all.maybe, x.all.unanswered, `${x.reg.yes}/${x.reg.n}`, `${x.self.yes}/${x.self.n}`, `<b>${R0.pct(x.all.rate)}</b>`])))}`,
        `2026/10/1から${ymd(pEnd < today() ? pEnd : today())}までの練習（自主練を含む、中止は除く）です。出欠の回答が「参加」の回を出席として数えています。`);

      // ---------- 6. 部費の出入り（管理者の名前を右に） ----------
      const ents = (A.S.budget_entries || []).filter((x) => x.is_sample !== '1');
      const mgrOf = (k) => { const role = (A.BUDGET_ROLE || {})[k]; return role ? A.allPlayers().filter((p) => !A.isOB(p) && A.rolesOf(p).includes(role)).map((p) => p.name) : []; };
      const money = Object.entries(A.BUDGETS || { player: '選手部費', company: '会社部費' }).map(([k, nm]) => {
        const all = ents.filter((x) => (x.budget || 'player') === k).sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const sgn = (x) => (x.kind === 'income' ? 1 : -1) * (Number(x.amount) || 0);
        const before = all.filter((x) => pStart && x.date < pStart).reduce((t, x) => t + sgn(x), 0);
        const inPer = all.filter((x) => (!pStart || x.date >= pStart) && x.date <= pEnd);
        let bal = before;
        const rows = inPer.map((x) => { bal += sgn(x); return tr([ymd(x.date), esc(x.category || ''), esc(x.title || ''), esc(x.person || ''), x.kind === 'income' ? A.yen(x.amount) : '', x.kind === 'income' ? '' : A.yen(x.amount), A.yen(bal)]); });
        const inc = inPer.filter((x) => x.kind === 'income').reduce((t, x) => t + (Number(x.amount) || 0), 0), out = inPer.filter((x) => x.kind !== 'income').reduce((t, x) => t + (Number(x.amount) || 0), 0);
        const mg = mgrOf(k);
        return `<div class="rp-blk"><h3 class="rp-h3 rp-h3r"><span>${esc(nm)}</span><span class="rp-mgr">管理者：${esc(mg.join('・') || '［要確認］')}</span></h3>${kv([['期間はじめの残高', A.yen(before)], ['入金', A.yen(inc)], ['支出', A.yen(out)], ['期間おわりの残高', A.yen(before + inc - out)]])}${tbl(['日付', '区分', '内容', '担当', '入金', '支出', '残高'], rows)}</div>`;
      }).join('');
      const cols = (A.S.collections || []).filter((c) => c.is_sample !== '1' && (!pStart || String(c.deadline_date || c.created_at || '').slice(0, 10) >= pStart) && String(c.deadline_date || c.created_at || '').slice(0, 10) <= pEnd);
      const colRows = cols.map((c) => { const pays = (A.S.collection_pays || []).filter((x) => x.collection_id === c.id); const paid = pays.filter((x) => x.status === 'paid').length; return tr([esc(c.title || ''), esc((A.BUDGETS || {})[c.budget] || ''), A.yen(c.amount), ymd(c.deadline_date), `${paid}/${pays.length}人`]); });
      const moneyOk = (A.S.budget_entries || []).length > 0;
      const moneySec = sec('部費の出入り', !moneyOk ? '<p class="rp-lead">部費の記録を表示できません。部費の記録を見られる人（現役の選手で、部費の機能が使える人）が出力してください。</p>' : `${money}${cols.length ? `<h3 class="rp-h3">集金</h3>${tbl(['集金', '予算', '1人あたり', '期限', '支払い済み'], colRows)}` : ''}`, '部費の出入りに記録した入金・支出です（サンプルの記録は除きます）。');

      // ---------- 7. 選手名簿 ----------
      // 選手名簿：1ページに収めるため、左右2列に分ける
      const rosterRows = A.allPlayers().slice().sort((a, b) => byNo(a.id, b.id)).map((p) => tr([esc(A.numberOf(p.id) || ''), `${esc(p.name)}${A.isOB(p) ? '（OB）' : ''}`, esc(A.rolesOf(p).join('・')), esc((A.positionsOf(p) || []).map((x) => (A.POS_SHORT[x] || [x])[0]).join('・')), esc(p.throws_bats || '')]));
      const half = Math.ceil(rosterRows.length / 2);
      const RH = ['背番号', '名前', '役職', '守備', '投打'];
      const roster = sec('選手名簿', `<div class="rp-roster"><div>${tbl(RH, rosterRows.slice(0, half))}</div><div>${tbl(RH, rosterRows.slice(half))}</div></div>`);

      const toc = ['試合記録（チーム）', '集計（チーム）', '集計（個人）', '分析（チーム全体・個人）', 'ランキング', '練習の出席率', '部費の出入り', '選手名簿'];
      const tocSec = `<section class="rp-sec"><h2 class="rp-h">目次</h2><ol class="rp-toc">${toc.map((t) => `<li>${t}</li>`).join('')}</ol><p class="rp-lead">対象：${esc(label)}${cat ? `・${esc(A.catLabel(cat))}` : ''}（${games.length}試合）　出力日：${ymd(today())}　作成者：${esc(meName)}</p></section>`;

      // ---------- Excel（ページは関係なく、内容ごとにシートを分ける。分析項目はすべて数で出す） ----------
      const buildXlsx = () => {
        const T = (v) => ({ v, t: 'title' }), H = (v) => ({ v, t: 'head' }), SUB = (v) => ({ v, t: 'sub' });
        const AV = (v) => (v == null || !isFinite(v) ? '-' : { v, t: 'avg' }), PC = (v) => (v == null || !isFinite(v) ? '-' : { v, t: 'pct' }), D2 = (v) => (v == null || !isFinite(v) ? '-' : { v, t: 'dec2' });
        const DT = (v) => (v ? { v: String(v).slice(0, 10), t: 'date' } : ''), YEN = (v) => (v === '' || v == null || isNaN(Number(v)) ? '' : { v: Number(v), t: 'yen' });
        const IP = (outs) => (!outs ? 0 : outs % 3 ? R0.ipText(outs) : outs / 3);
        const nm = (pid) => (A.P[pid] ? A.P[pid].name : '');
        const no = (pid) => { const n = A.numberOf(pid); return n === '' || n == null ? '' : isNaN(Number(n)) ? String(n) : Number(n); };
        const head = (title, note) => [[T(title)], ...(note ? [[{ v: note, t: 'note' }]] : []), []];
        const sheets = [];
        const add = (name, rows, freeze) => sheets.push({ name, rows, freeze });
        const subjects = [[null, 'チーム', ''], ...[...new Set([...bIds, ...pIds, ...fIds])].sort(byNo).map((id) => [id, nm(id), no(id)])];
        const batSubjects = subjects.filter(([id]) => !id || ag.bat[id]);
        const pitSubjects = subjects.filter(([id]) => !id || ag.pit[id]);

        // 条件
        add('条件', [...head(`${own.name} 野球部　活動レポート`), [H('項目'), H('内容')], ['期間', label], ['試合', A.catLabel(cat) || 'すべての試合'], ['試合数', games.length], ['成績', `${w}勝${l}敗${d}分`], ['得点・失点', `${ag.rf} - ${ag.ra}`], ['部署名', dept], ['作成者', meName], ['出力日', DT(today())], [], [SUB('シート')], ...['試合一覧', '集計_チーム', '打撃成績', '投手成績', '守備成績', '走塁成績', '分析_打撃', '分析_状況別打撃', '分析_カウント別', '分析_走者アウト別', '分析_投手ケース', '分析_投手カウント', '分析_投手走者アウト', 'イニング別失点', '分析_守備', '失策一覧', 'ケース別得点率', '試合別_打撃', '試合別_投手', 'ランキング', '練習出席率', '部費', '選手名簿'].map((x) => [x])]);

        // 試合一覧（イニングごとの得点つき。1試合2行：自チーム・相手）
        const maxInn = Math.max(7, ...lines.map(({ s }) => Math.max((s.r.line.top || []).length, (s.r.line.bottom || []).length)));
        const gRows = [];
        lines.forEach(({ g, s }, i) => {
          const oh = R0.ourHalf(g), th = oh === 'top' ? 'bottom' : 'top';
          const ln = (h) => Array.from({ length: maxInn }, (_, k) => { const v = (s.r.line[h] || [])[k]; return v == null || v === '' ? '' : isNaN(Number(v)) ? String(v) : Number(v); });
          const tt = (h) => s.r.totals[h] || {};
          gRows.push([i + 1, DT(g.date), g.category || '', oh === 'top' ? '先攻' : '後攻', own.name, ...ln(oh), tt(oh).R || 0, tt(oh).H || 0, tt(oh).E || 0, s.res || '', g.end_reason || '', g.end_note || '']);
          gRows.push(['', '', '', oh === 'top' ? '後攻' : '先攻', opp(g), ...ln(th), tt(th).R || 0, tt(th).H || 0, tt(th).E || 0, '', '', '']);
        });
        add('試合一覧', [...head('試合一覧', `${games.length}試合　${w}勝${l}敗${d}分　得点${ag.rf}・失点${ag.ra}`), [H('No.'), H('日付'), H('区分'), H('先後'), H('チーム'), ...Array.from({ length: maxInn }, (_, k) => H(`${k + 1}回`)), H('得点'), H('安打'), H('失策'), H('結果'), H('終わり方'), H('備考')], ...gRows], [3, 0]);

        // 集計（チーム）
        const kvRows = (list) => list.map(([k, v]) => [k, v]);
        add('集計_チーム', [...head('集計（チーム）', '期間内の試合を、スコアの記録から集計しています。'), [SUB('打撃')], [H('項目'), H('値')],
          ...kvRows([['打率', AV(tb.avg)], ['出塁率', AV(tb.obp)], ['長打率', AV(tb.slg)], ['OPS', AV(tb.ops)], ['得点圏打率', AV(tb.risp)], ['打席', tb.PA], ['打数', tb.AB], ['安打', tb.H], ['二塁打', tb.D], ['三塁打', tb.T], ['本塁打', tb.HR], ['打点', tb.RBI], ['得点', ag.rf], ['四球', tb.BB], ['死球', tb.HBP], ['三振', tb.SO], ['犠打', tb.SH], ['犠飛', tb.SF], ['併殺打', tb.GDP], ['残塁', tb.LOB]]),
          [], [SUB('投手')], [H('項目'), H('値')],
          ...kvRows([['防御率', D2(tp.era)], ['WHIP', D2(tp.whip)], ['奪三振率', D2(tp.k9)], ['与四死球率', D2(tp.bb9)], ['ストライク率', PC(tp.strp)], ['投球回', IP(tp.outs)], ['打者', tp.BF], ['投球数', tp.NP], ['被安打', tp.H], ['被本塁打', tp.HR], ['与四球', tp.BB], ['与死球', tp.HBP], ['奪三振', tp.SO], ['暴投', tp.WP], ['失点', tp.R], ['自責点', tp.ER]]),
          [], [SUB('守備・走塁')], [H('項目'), H('値')],
          ...kvRows([['守備率', AV(tf.fpct)], ['刺殺', tf.PO], ['補殺', tf.A], ['失策（イニング表）', teamErr], ['1試合あたり失策', games.length ? D2(teamErr / games.length) : '-'], ['併殺', tf.DP], ['捕逸', tf.PB], ['盗塁', tb.SB], ['盗塁刺', tb.CS], ['盗塁成功率', PC(tb.sbp)], ['盗塁阻止率', AV(tf.cs)]])]);

        // 打撃成績（アプリの打撃成績と同じ列）
        const batRow = (id, label0, n0, raw, b) => [label0, n0, b.G, b.PA, b.AB, b.R, b.H, b.S1, b.D, b.T, b.HR, b.TB, b.RBI, b.SB, b.CS, b.SH, b.SF, b.BB, b.HBP, b.SO, b.GDP, b.LOB, AV(b.avg), AV(b.obp), AV(b.slg), AV(b.ops), AV(b.isop), AV(b.obp != null && b.avg != null ? b.obp - b.avg : null), b.SO ? D2(b.BB / b.SO) : '-', PC(b.kp), PC(b.sbp), raw.RPA || 0, b.RAB, b.RH, raw.RRBI || 0, AV(b.risp), AV(b.rispRbi)];
        add('打撃成績', [...head('打撃成績'), [H('選手'), H('背番号'), H('試合'), H('打席'), H('打数'), H('得点'), H('安打'), H('単打'), H('二塁打'), H('三塁打'), H('本塁打'), H('塁打'), H('打点'), H('盗塁'), H('盗塁刺'), H('犠打'), H('犠飛'), H('四球'), H('死球'), H('三振'), H('併殺打'), H('残塁'), H('打率'), H('出塁率'), H('長打率'), H('OPS'), H('IsoP'), H('IsoD'), H('四球/三振'), H('三振率'), H('盗塁成功率'), H('得点圏打席'), H('得点圏打数'), H('得点圏安打'), H('得点圏打点'), H('得点圏打率'), H('得点圏出塁率')],
          batRow(null, 'チーム', '', R0.sumBat(ag, null), tb), ...bIds.map((id) => batRow(id, nm(id), no(id), ag.bat[id], B(id)))], [3, 1]);

        // 投手成績
        const pitRow = (label0, n0, p, o) => [label0, n0, p.G, IP(p.outs), p.BF, p.NP, p.STR, p.H, p.HR, p.BB, p.HBP, p.SO, p.WP, p.R, p.ER, D2(p.era), D2(p.whip), D2(p.k9), D2(p.bb9), PC(p.strp), AV(o.avg), AV(o.obp), PC(o.kp), PC(o.bbp), p.BF ? D2(p.NP / p.BF) : '-'];
        add('投手成績', [...head('投手成績'), [H('選手'), H('背番号'), H('登板'), H('投球回'), H('打者'), H('投球数'), H('ストライク'), H('被安打'), H('被本塁打'), H('与四球'), H('与死球'), H('奪三振'), H('暴投'), H('失点'), H('自責点'), H('防御率'), H('WHIP'), H('奪三振率'), H('与四死球率'), H('ストライク率'), H('被打率'), H('被出塁率'), H('三振を取った割合'), H('四死球の割合'), H('打者1人あたりの球数')],
          pitRow('チーム', '', { ...tp, G: games.length }, R0.oppOf(A.pitRows(null, y, cat))), ...pIds.map((id) => pitRow(nm(id), no(id), P(id), R0.oppOf(A.pitRows(id, y, cat))))], [3, 1]);

        // 守備成績＋ポジション別
        const fldRow = (label0, n0, f) => { const c = f.PO + f.A + f.E; return [label0, n0, IP(f.outs), f.PO, f.A, f.E, f.DP, f.FC, c, AV(f.fpct), PC(c ? f.E / c : null), f.COUTS ? IP(f.COUTS) : '', f.COUTS ? f.PB : '', f.COUTS ? f.SBA : '', f.COUTS ? f.CSO : '', f.COUTS ? AV(f.cs) : '']; };
        const tfAll = R0.fldCalc(sumObj(Object.values(ag.fld)), posAggOf(null));
        const posList = (pid) => Object.entries(posAggOf(pid)).sort((a, b2) => (b2[1].OUTS || 0) - (a[1].OUTS || 0));
        const posRow = (label0, k, x) => { const c = (x.PO || 0) + (x.A || 0) + (x.E || 0); return [label0, POSN[k] || k, IP(x.OUTS || 0), x.PO || 0, x.A || 0, x.E || 0, x.DP || 0, c, AV(c ? ((x.PO || 0) + (x.A || 0)) / c : null), PC(c ? (x.E || 0) / c : null)]; };
        const teamPos = posAggOf(null), teamOuts = Object.values(teamPos).reduce((t, x) => t + (x.OUTS || 0), 0), teamE = Object.values(teamPos).reduce((t, x) => t + (x.E || 0), 0);
        add('守備成績', [...head('守備成績'), [H('選手'), H('背番号'), H('守備回'), H('刺殺'), H('補殺'), H('失策'), H('併殺'), H('野選'), H('守備機会'), H('守備率'), H('エラー率'), H('捕手回数'), H('捕逸'), H('許盗塁'), H('盗塁刺'), H('盗塁阻止率')],
          fldRow('チーム', '', tfAll), ...fIds.map((id) => fldRow(nm(id), no(id), F(id))),
          [], [SUB('ポジション別（チーム）')], [H('守備'), H('守った回の割合'), H('失策の割合'), H('守備回'), H('刺殺'), H('補殺'), H('失策'), H('併殺'), H('守備機会'), H('守備率')],
          ...Object.keys(POS_XY).filter((k) => teamPos[k]).map((k) => { const x = teamPos[k]; const c = (x.PO || 0) + (x.A || 0) + (x.E || 0); return [POSN[k], PC(teamOuts ? (x.OUTS || 0) / teamOuts : null), PC(teamE ? (x.E || 0) / teamE : null), IP(x.OUTS || 0), x.PO || 0, x.A || 0, x.E || 0, x.DP || 0, c, AV(c ? ((x.PO || 0) + (x.A || 0)) / c : null)]; }),
          [], [SUB('ポジション別（選手）')], [H('選手'), H('守備'), H('守備回'), H('刺殺'), H('補殺'), H('失策'), H('併殺'), H('守備機会'), H('守備率'), H('エラー率')],
          ...fIds.flatMap((id) => posList(id).map(([k, x]) => posRow(nm(id), k, x)))], [3, 1]);

        // 走塁成績
        const runRow = (pid, label0, n0, b) => { const reach = b.H + b.BB + b.HBP; const { st, adv } = stealOf(pid); const s2 = (k) => [st[k][0].length, st[k][0].length + st[k][1].length]; return [label0, n0, reach, b.R, PC(reach ? b.R / reach : null), b.SB, b.CS, PC(b.sbp), ...s2('1'), ...s2('2'), ...s2('3'), adv]; };
        const teamRun = stealOf(null);
        add('走塁成績', [...head('走塁成績', '生還率＝得点÷出塁（安打＋四球＋死球）'), [H('選手'), H('背番号'), H('出塁'), H('得点'), H('生還率'), H('盗塁'), H('盗塁刺'), H('盗塁成功率'), H('二盗成功'), H('二盗企図'), H('三盗成功'), H('三盗企図'), H('本盗成功'), H('本盗企図'), H('盗塁以外の進塁')],
          runRow(null, 'チーム', '', tb), ...bIds.map((id) => runRow(id, nm(id), no(id), B(id))),
          [], [SUB('盗塁以外の走塁（チーム）')], [H('プレー'), H('回数')], ...Object.entries(teamRun.other).sort((a, b2) => b2[1] - a[1]).map(([k, v]) => [k, v]),
          [], [SUB('盗塁以外の走塁（選手）')], [H('選手'), H('プレー'), H('回数')], ...bIds.flatMap((id) => Object.entries(stealOf(id).other).sort((a, b2) => b2[1] - a[1]).map(([k, v]) => [nm(id), k, v]))], [3, 1]);

        // 分析：打撃（打席結果・凡打・方向・打席の中身・打球の強さ）
        const rowsOf = {}; for (const [id] of batSubjects) rowsOf[id || ''] = A.anaRows(id || null, y, cat);
        const pcsOf = (x) => String(x.p.pitches || '').replace(/[^BCSFX]/g, '');
        const anaBat = batSubjects.map(([id, label0, n0]) => {
          const rows = rowsOf[id || ''];
          const res = R0.RES_GROUPS.map(([, f]) => rows.filter((x) => f(x.code)).length);
          const outs = rows.filter((x) => OUTK.some(([k]) => k === x.code));
          const ok = OUTK.map(([k]) => outs.filter((x) => x.code === k).length);
          const inPlay = rows.filter((x) => ['1B', '2B', '3B', 'HR', 'GO', 'FO', 'LO', 'DP', 'SH', 'SF', 'E', 'FC'].includes(x.code)).map((x) => ({ ...x, d: R0.dirOf(x.p) })).filter((x) => x.d);
          const dc = { L: 0, C: 0, R: 0 }; let pull = 0, oppo = 0; for (const x of inPlay) { dc[x.d]++; if (x.d !== 'C' && x.bh) { if ((x.d === 'L') === (x.bh !== '左')) pull++; else oppo++; } }
          const wp = rows.filter((x) => pcsOf(x).length);
          const sw = wp.reduce((t, x) => t + [...pcsOf(x)].filter((c) => 'SFX'.includes(c)).length, 0), wh = wp.reduce((t, x) => t + [...pcsOf(x)].filter((c) => c === 'S').length, 0);
          const pw = rows.filter((x) => x.p.bb_power); const pwc = ['S', 'M', 'W'].map((k) => pw.filter((x) => x.p.bb_power === k));
          const n = inPlay.length;
          return [label0, n0, rows.length, ...res, ...res.map((v) => PC(rows.length ? v / rows.length : null)), outs.length, ...ok, ...ok.map((v) => PC(outs.length ? v / outs.length : null)), n, dc.L, dc.C, dc.R, PC(n ? dc.L / n : null), PC(n ? dc.C / n : null), PC(n ? dc.R / n : null), pull, oppo, PC(pull + oppo ? pull / (pull + oppo) : null),
            wp.length, wp.length ? D2(wp.reduce((t, x) => t + pcsOf(x).length, 0) / wp.length) : '-', PC(wp.length ? wp.filter((x) => 'SFX'.includes(pcsOf(x)[0])).length / wp.length : null), PC(sw ? wh / sw : null), rows.filter((x) => x.code === 'KL').length, AV(R0.avgOf(wp.filter((x) => pcsOf(x) === 'X')).ab ? R0.avgOf(wp.filter((x) => pcsOf(x) === 'X')).h / R0.avgOf(wp.filter((x) => pcsOf(x) === 'X')).ab : null), (() => { const o = R0.avgOf(wp.filter((x) => R0.countsPassed(pcsOf(x)).seen.some(([, s2]) => s2 === 2))); return AV(o.ab ? o.h / o.ab : null); })(),
            pw.length, ...pwc.map((L0) => L0.length), ...pwc.map((L0) => { const o = R0.avgOf(L0); return AV(o.ab ? o.h / o.ab : null); })];
        });
        const RG = R0.RES_GROUPS.map(([l]) => l), OK = OUTK.map(([, l]) => l);
        add('分析_打撃', [...head('分析：打撃', '引っ張り・流しは打者の左右で決めます（右打者は左方向、左打者は右方向が引っ張り。センター方向は含めません）。'),
          [H('選手'), H('背番号'), H('打席'), ...RG.map(H), ...RG.map((l) => H(`${l}％`)), H('凡打'), ...OK.map(H), ...OK.map((l) => H(`${l}％`)), H('方向のわかる打球'), H('左方向'), H('中方向'), H('右方向'), H('左方向％'), H('中方向％'), H('右方向％'), H('引っ張り'), H('流し'), H('引っ張り％'), H('球数のわかる打席'), H('1打席の球数'), H('初球を振った'), H('空振り率'), H('見逃し三振'), H('初球打ち打率'), H('追い込まれて打率'), H('強さのわかる打球'), H('強い'), H('普通'), H('弱い'), H('強い打率'), H('普通打率'), H('弱い打率')], ...anaBat], [3, 1]);

        // 分析：状況別打撃（縦に長い表：対象・分類・状況）
        const avgCells = (L0) => { const o = R0.avgOf(L0); const ob = L0.filter((x) => x.def.bb || x.def.hbp).length; return [L0.length, o.ab, o.h, AV(o.ab ? o.h / o.ab : null), ob, L0.filter((x) => x.code === 'HR').length, L0.filter((x) => x.def.so).length]; };
        const SITS = [
          ['イニング', '1〜3回', (x) => x.row.inning <= 3], ['イニング', '4〜6回', (x) => x.row.inning >= 4 && x.row.inning <= 6], ['イニング', '7回以降', (x) => x.row.inning >= 7],
          ['アウト', 'イニング先頭', (x) => x.row.outsBefore === 0 && !hasR(x.row.basesBefore)], ['アウト', '0アウト', (x) => x.row.outsBefore === 0], ['アウト', '1アウト', (x) => x.row.outsBefore === 1], ['アウト', '2アウト', (x) => x.row.outsBefore === 2],
          ...RUN_G.map(([l, f]) => ['走者', l, (x) => f(x.row.basesBefore)]),
          ...Array.from({ length: 9 }, (_, k) => ['打順', `${k + 1}番`, (x) => String(x.slot) === String(k + 1)]),
          ['相手投手', '対 右投手', (x) => x.ph === '右'], ['相手投手', '対 左投手', (x) => x.ph === '左'],
          ['打者', '右打席', (x) => x.bh === '右'], ['打者', '左打席', (x) => x.bh === '左'],
        ];
        add('分析_状況別打撃', [...head('分析：状況別の打撃'), [H('選手'), H('分類'), H('状況'), H('打席'), H('打数'), H('安打'), H('打率'), H('四死球'), H('本塁打'), H('三振')],
          ...batSubjects.flatMap(([id, label0]) => SITS.map(([g0, l0, f]) => { const L0 = rowsOf[id || ''].filter(f); return L0.length ? [label0, g0, l0, ...avgCells(L0)] : null; }).filter(Boolean))], [3, 3]);

        // 分析：カウント別（打席が完了したカウント／通ったカウント）
        const CNTS = []; for (let bb = 0; bb <= 3; bb++) for (let ss = 0; ss <= 2; ss++) CNTS.push([bb, ss]);
        const cntRows = batSubjects.flatMap(([id, label0]) => {
          const rows = rowsOf[id || ''];
          return CNTS.map(([bb, ss]) => {
            const fin = rows.filter((x) => x.count && x.count.b === bb && x.count.s === ss);
            const pas = rows.filter((x) => pcsOf(x).length && R0.countsPassed(pcsOf(x)).seen.some(([b2, s2]) => b2 === bb && s2 === ss));
            if (!fin.length && !pas.length) return null;
            const a = R0.avgOf(fin), b2 = R0.avgOf(pas);
            return [label0, `${bb}-${ss}`, fin.length, a.ab, a.h, AV(a.ab ? a.h / a.ab : null), pas.length, b2.ab, b2.h, AV(b2.ab ? b2.h / b2.ab : null)];
          }).filter(Boolean);
        });
        add('分析_カウント別', [...head('分析：カウント別の打撃', 'カウントは「ボール-ストライク」。完了＝そのカウントで打席が終わった打者、通過＝そのカウントを通った打者（その打席の結果で数えます）。'), [H('選手'), H('カウント'), H('完了 打席'), H('完了 打数'), H('完了 安打'), H('完了 打率'), H('通過 打席'), H('通過 打数'), H('通過 安打'), H('通過 打率')], ...cntRows], [3, 2]);

        // 分析：走者×アウト（打者）
        const roRow = (label0, l0, L0, bsOf, outsOf, cellF) => [label0, l0, ...[0, 1, 2, null].flatMap((o) => cellF(L0.filter((x) => o == null || outsOf(x) === o)))];
        const batCell = (L0) => { const o = R0.avgOf(L0); return [L0.length, AV(o.ab ? o.h / o.ab : null)]; };
        add('分析_走者アウト別', [...head('分析：走者×アウトの打率'), [H('選手'), H('走者'), H('0アウト 打席'), H('0アウト 打率'), H('1アウト 打席'), H('1アウト 打率'), H('2アウト 打席'), H('2アウト 打率'), H('計 打席'), H('計 打率')],
          ...batSubjects.flatMap(([id, label0]) => RUN_G.map(([l0, f]) => { const L0 = rowsOf[id || ''].filter((x) => f(x.row.basesBefore)); return L0.length ? roRow(label0, l0, L0, null, (x) => x.row.outsBefore, batCell) : null; }).filter(Boolean))], [3, 2]);

        // 分析：投手
        const pRowsOf = {}; for (const [id] of pitSubjects) pRowsOf[id || ''] = A.pitRows(id || null, y, cat);
        const oppCells = (L0) => { const q = R0.oppOf(L0); return [q.n, q.ab, q.h, AV(q.avg), AV(q.obp), q.bb + q.hbp, q.so, q.hr, q.runs]; };
        const PCASE = [['走者なし', (x) => !hasR(x.bases)], ['走者あり', (x) => hasR(x.bases)], ['得点圏', (x) => onB(x.bases, 2) || onB(x.bases, 3)], ['イニング先頭', (x) => x.outs === 0 && !hasR(x.bases)], ['0アウト', (x) => x.outs === 0], ['1アウト', (x) => x.outs === 1], ['2アウト', (x) => x.outs === 2], ['対 右打者', (x) => x.bh === '右'], ['対 左打者', (x) => x.bh === '左'], ['1〜25球', (x) => x.npBefore < 25], ['26〜50球', (x) => x.npBefore >= 25 && x.npBefore < 50], ['51球〜', (x) => x.npBefore >= 50], ...Array.from({ length: 9 }, (_, k) => [`${k + 1}番打者`, (x) => x.slot === String(k + 1)])];
        add('分析_投手ケース', [...head('分析：投手のケース別'), [H('投手'), H('ケース'), H('打者'), H('打数'), H('被安打'), H('被打率'), H('被出塁率'), H('与四死球'), H('奪三振'), H('被本塁打'), H('失点')],
          ...pitSubjects.flatMap(([id, label0]) => { const rows = pRowsOf[id || '']; const wp = rows.filter((x) => x.pcs.length); return [[label0, '全体', ...oppCells(rows)], ...PCASE.map(([l0, f]) => { const L0 = rows.filter(f); return L0.length ? [label0, l0, ...oppCells(L0)] : null; }).filter(Boolean), [label0, '初球ストライク率', '', '', '', PC(wp.length ? wp.filter((x) => 'CSFX'.includes(x.pcs[0])).length / wp.length : null)]]; })], [3, 2]);
        add('分析_投手カウント', [...head('分析：投手のカウント別', '通過＝そのカウントを通った打者、完了＝そのカウントで打席が終わった打者。'), [H('投手'), H('カウント'), H('通過 打者'), H('通過 被安打'), H('通過 被打率'), H('完了 打者'), H('完了 被安打'), H('完了 被打率')],
          ...pitSubjects.flatMap(([id, label0]) => {
            const wp = pRowsOf[id || ''].filter((x) => x.pcs.length);
            const passed = {}, fin = {};
            for (const x of wp) { const cp = R0.countsPassed(x.pcs); for (const [bb, ss] of cp.seen) (passed[`${bb}-${ss}`] = passed[`${bb}-${ss}`] || []).push(x); const last = cp.next[cp.next.length - 1]; if (last) (fin[`${last[0]}-${last[1]}`] = fin[`${last[0]}-${last[1]}`] || []).push(x); }
            return CNTS.map(([bb, ss]) => { const a = R0.oppOf(passed[`${bb}-${ss}`] || []), b2 = R0.oppOf(fin[`${bb}-${ss}`] || []); return a.n || b2.n ? [label0, `${bb}-${ss}`, a.n, a.h, AV(a.avg), b2.n, b2.h, AV(b2.avg)] : null; }).filter(Boolean);
          })], [3, 2]);
        const pitCell = (L0) => { const q = R0.oppOf(L0); return [q.n, AV(q.avg)]; };
        add('分析_投手走者アウト', [...head('分析：投手の走者×アウト（被打率）'), [H('投手'), H('走者'), H('0アウト 打者'), H('0アウト 被打率'), H('1アウト 打者'), H('1アウト 被打率'), H('2アウト 打者'), H('2アウト 被打率'), H('計 打者'), H('計 被打率')],
          ...pitSubjects.flatMap(([id, label0]) => RUN_G.map(([l0, f]) => { const L0 = pRowsOf[id || ''].filter((x) => f(x.bases)); return L0.length ? roRow(label0, l0, L0, null, (x) => x.outs, pitCell) : null; }).filter(Boolean))], [3, 2]);
        const allP = pRowsOf[''] || [];
        const innsX = [...new Set(allP.map((x) => x.inning))].sort((a, b2) => a - b2);
        const innLine = (label0, L0) => { const m = {}; for (const x of L0) m[x.inning] = (m[x.inning] || 0) + x.runs; return [label0, ...innsX.map((n) => m[n] || 0), innsX.reduce((t, n) => t + (m[n] || 0), 0)]; };
        add('イニング別失点', [...head('イニング別の失点'), [H('投手'), ...innsX.map((n) => H(`${n}回`)), H('計')], innLine('チーム', allP), ...pIds.map((id) => innLine(nm(id), allP.filter((x) => x.pid === id)))], [3, 1]);

        // 分析：守備（失策の内訳・エラー率）
        const errOf = (pid) => ag.errs.filter((e) => (!pid || e.pid === pid) && e.cat !== 'fc');
        const fldSubjects = subjects.filter(([id]) => !id || ag.fld[id]);
        add('分析_守備', [...head('分析：守備（失策の内訳・エラー率）', 'エラー率＝失策÷守備機会（刺殺＋補殺＋失策）'), [H('選手'), H('背番号'), H('守備機会'), H('失策'), H('エラー率'), H('守備率'), ...ERRK.map(([l]) => H(l)), ...ERRK.map(([l]) => H(`${l}％`)), H('失策で入った点')],
          ...fldSubjects.map(([id, label0, n0]) => { const f = id ? F(id) : tfAll; const c = f.PO + f.A + f.E; const er = errOf(id); const ec = ERRK.map(([, t]) => er.filter(t).length); return [label0, n0, c, f.E, PC(c ? f.E / c : null), AV(f.fpct), ...ec, ...ec.map((v) => PC(er.length ? v / er.length : null)), er.reduce((t, e) => t + (Number(e.runs) || 0), 0)]; }),
          [], ['失策（イニング表）', teamErr], ['1試合あたり失策', games.length ? D2(teamErr / games.length) : '-']], [3, 1]);
        const ERRN = { throw: '送球', judge: '判断', none: '種類なし', ground: '捕球（ゴロ）', fly: '捕球（フライ）', catch: '捕球' };
        const baseTxt = (bs) => { const k = [1, 2, 3].filter((n) => onB(bs, n)); return !k.length ? '走者なし' : k.length === 3 ? '満塁' : k.map((n) => ['', '一', '二', '三'][n]).join('・') + '塁'; };
        add('失策一覧', [...head('失策の一覧'), [H('日付'), H('相手'), H('回'), H('アウト'), H('走者'), H('選手'), H('守備'), H('種類'), H('入った点'), H('メモ')],
          ...ag.errs.filter((e) => e.cat !== 'fc').slice().sort((a, b2) => (a.g.date || '').localeCompare(b2.g.date || '') || a.inning - b2.inning).map((e) => [DT(e.g.date), opp(e.g), `${e.inning}回`, e.outs, baseTxt(e.bases), nm(e.pid), POSN[e.pos] || e.pos || '', ERRN[e.cat] || e.err_type || '', Number(e.runs) || 0, e.note || ''])], [3, 0]);

        // ケース別得点率（アウト・走者）
        const re = A.re24Data ? A.re24Data(y, cat) : { st: {}, nHalf: 0, states: [] };
        add('ケース別得点率', [...head('ケース別の得点率', `そのケース（アウト・走者）のプレーで、そのまま得点できた確率です（${re.nHalf}イニング分）。`), [H('アウト'), H('走者'), H('そのケースになった回数'), H('得点できた回数'), H('得点率'), H('入った点の合計')],
          ...[0, 1, 2].flatMap((o) => re.states.map(([l0, b0]) => { const x = re.st[`${o}:${b0}`]; return [`${o}アウト`, l0, x ? x.n : 0, x ? x.scored : 0, PC(x && x.n ? x.scored / x.n : null), x ? x.runs : 0]; }))], [3, 0]);

        // 試合ごと（打撃・投手）
        const gbRows = [], gpRows = [];
        lines.forEach(({ g, s }) => {
          const mineB = Object.entries(s.r.batting).filter(([pid]) => A.P[pid] && A.P[pid].team_id === own.id).sort((a, b2) => byNo(a[0], b2[0]));
          const sumG = sumObj(mineB.map(([, st]) => st));
          const gb = (label0, st) => { const b = R0.batCalc(st); return [DT(g.date), opp(g), label0, b.PA, b.AB, b.R, b.H, b.D, b.T, b.HR, b.RBI, b.BB, b.HBP, b.SO, b.SB, b.SH + b.SF, AV(b.avg)]; };
          if (mineB.length) gbRows.push(gb('チーム', sumG), ...mineB.map(([pid, st]) => gb(nm(pid), st)));
          for (const [pid, st] of Object.entries(s.r.pitching)) { if (!A.P[pid] || A.P[pid].team_id !== own.id) continue; const p = R0.pitCalc(st); gpRows.push([DT(g.date), opp(g), nm(pid), IP(p.outs), p.BF, p.NP, p.H, p.HR, p.BB, p.HBP, p.SO, p.R, p.ER, D2(p.era), PC(p.strp)]); }
        });
        add('試合別_打撃', [...head('試合ごとの打撃'), [H('日付'), H('相手'), H('選手'), H('打席'), H('打数'), H('得点'), H('安打'), H('二塁打'), H('三塁打'), H('本塁打'), H('打点'), H('四球'), H('死球'), H('三振'), H('盗塁'), H('犠打・犠飛'), H('打率')], ...gbRows], [3, 3]);
        add('試合別_投手', [...head('試合ごとの投手（登板した試合）'), [H('日付'), H('相手'), H('投手'), H('投球回'), H('打者'), H('投球数'), H('被安打'), H('被本塁打'), H('与四球'), H('与死球'), H('奪三振'), H('失点'), H('自責点'), H('防御率'), H('ストライク率')], ...gpRows], [3, 3]);

        // ランキング（項目・順位・選手・値・意味・対象）
        const rkT = (fmt, v) => (fmt === f3 ? AV(v) : fmt === R0.fmt2 ? D2(v) : fmt === pc ? PC(v) : fmt === String ? v : fmt(v));
        const rkRows = [];
        for (const [grp, nm0, mean, get, fmt, hi, ok] of rankDefs(ctx)) {
          const list = Object.entries(src[grp]).filter(([, x]) => ok(x) && get(x) != null && isFinite(get(x))).map(([id, x]) => [id, get(x)]).sort((a, b2) => (hi ? b2[1] - a[1] : a[1] - b2[1]));
          let last = null, rk = 0;
          const top = list.map(([id, v], i) => { if (v !== last) { rk = i + 1; last = v; } return { id, v, rk }; }).filter((x) => x.rk <= 10);
          if (!top.length) rkRows.push([nm0, GRP[grp], '', '該当なし', '', condOf(nm0), mean + (hi ? '' : '小さいほど上位です。')]);
          top.forEach((x, i) => rkRows.push([i ? '' : nm0, i ? '' : GRP[grp], x.rk, nm(x.id), rkT(fmt, x.v), i ? '' : condOf(nm0), i ? '' : mean + (hi ? '' : '小さいほど上位です。')]));
        }
        add('ランキング', [...head('ランキング', `規定打席はチームの試合数×2（${qPA}打席）、規定投球回はチームの試合数×1（${R0.ipText(qOuts)}回）です。同じ値は同じ順位です。`), [H('項目'), H('区分'), H('順位'), H('選手'), H('値'), H('対象'), H('項目の意味')], ...rkRows], [3, 0]);

        // 練習出席率
        add('練習出席率', [...head('練習の出席率', `2026/10/1から${ymd(pEnd < today() ? pEnd : today())}までの練習（自主練を含む、中止は除く）。回答が「参加」の回を出席として数えています。`),
          [H('選手'), H('背番号'), H('対象の練習'), H('参加'), H('不参加'), H('未定'), H('未回答'), H('練習の参加'), H('練習の回数'), H('自主練の参加'), H('自主練の回数'), H('出席率')],
          ...att.slice().sort((a, b2) => (b2.all.rate || 0) - (a.all.rate || 0)).map((x) => [x.p.name, no(x.p.id), x.all.n, x.all.yes, x.all.no, x.all.maybe, x.all.unanswered, x.reg.yes, x.reg.n, x.self.yes, x.self.n, PC(x.all.rate)]),
          [], [SUB('練習ごとの参加人数')], [H('日付'), H('種類'), H('内容'), H('参加'), H('不参加'), H('未定'), H('未回答')],
          ...pracs.slice().sort((a, b2) => String(a.date).localeCompare(String(b2.date))).map((e) => { const c = { yes: 0, no: 0, maybe: 0, unanswered: 0 }; for (const p of members) { const k = A.attStatus('event', e.id, p.id); c[k] = (c[k] || 0) + 1; } return [DT(e.date), e.self_practice === '1' ? '自主練' : '練習', e.title || '', c.yes, c.no, c.maybe, c.unanswered]; })], [3, 1]);

        // 部費（予算ごと）＋集金
        const money0 = [];
        if (!moneyOk) money0.push([{ v: '部費の記録を表示できません。部費の記録を見られる人が出力してください。', t: 'note' }]);
        else for (const [k, nm0] of Object.entries(A.BUDGETS || { player: '選手部費', company: '会社部費' })) {
          const all = ents.filter((x) => (x.budget || 'player') === k).sort((a, b2) => String(a.date).localeCompare(String(b2.date)));
          const sgn = (x) => (x.kind === 'income' ? 1 : -1) * (Number(x.amount) || 0);
          const before = all.filter((x) => pStart && x.date < pStart).reduce((t, x) => t + sgn(x), 0);
          const inPer = all.filter((x) => (!pStart || x.date >= pStart) && x.date <= pEnd);
          const inc = inPer.filter((x) => x.kind === 'income').reduce((t, x) => t + (Number(x.amount) || 0), 0), outc = inPer.filter((x) => x.kind !== 'income').reduce((t, x) => t + (Number(x.amount) || 0), 0);
          let bal = before;
          money0.push([SUB(nm0), { v: `管理者：${mgrOf(k).join('・') || '［要確認］'}`, t: 'note' }], ['期間はじめの残高', YEN(before)], ['入金', YEN(inc)], ['支出', YEN(outc)], ['期間おわりの残高', YEN(before + inc - outc)], [H('日付'), H('区分'), H('内容'), H('担当'), H('入金'), H('支出'), H('残高')],
            ...inPer.map((x) => { bal += sgn(x); return [DT(x.date), x.category || '', x.title || '', x.person || '', x.kind === 'income' ? YEN(x.amount) : '', x.kind === 'income' ? '' : YEN(x.amount), YEN(bal)]; }), []);
        }
        if (moneyOk && cols.length) money0.push([SUB('集金')], [H('集金'), H('予算'), H('1人あたり'), H('期限'), H('支払い済み'), H('対象')], ...cols.map((c) => { const pays = (A.S.collection_pays || []).filter((x) => x.collection_id === c.id); return [c.title || '', (A.BUDGETS || {})[c.budget] || '', YEN(c.amount), DT(c.deadline_date), pays.filter((x) => x.status === 'paid').length, pays.length]; }));
        add('部費', [...head('部費の出入り', '部費の出入りに記録した入金・支出です（サンプルの記録は除きます）。'), ...money0]);

        // 選手名簿
        add('選手名簿', [...head('選手名簿'), [H('背番号'), H('名前'), H('OB'), H('役職'), H('守備'), H('投打')], ...A.allPlayers().slice().sort((a, b2) => byNo(a.id, b2.id)).map((p) => [no(p.id), p.name, A.isOB(p) ? 'OB' : '', A.rolesOf(p).join('・'), (A.positionsOf(p) || []).map((x) => POSN[x] || x).join('・'), p.throws_bats || ''])], [3, 0]);

        const fname = `${own.name}_活動レポート_${yq ? `${yq}年シーズン` : `${(fq || 'はじめ').replace(/-/g, '')}-${(tq || today()).replace(/-/g, '')}`}${cat ? `_${A.catShort(cat)}` : ''}.xlsx`.replace(/[\\/:*?"<>|]/g, '_');
        return { blob: window.XlsxLite.build(sheets), fname };
      };
      const xlsxNow = () => { try { const { blob, fname } = buildXlsx(); window.XlsxLite.download(blob, fname); A.toast && A.toast('Excelファイルを書き出しました'); } catch (e) { console.error(e); A.toast ? A.toast('Excelの書き出しに失敗しました') : alert('Excelの書き出しに失敗しました'); } };
      A.reportXlsxBuild = buildXlsx;
      return { html: `<div class="rp-bar noprint"><div class="small muted">${esc(label)}${cat ? `・${esc(A.catLabel(cat))}` : ''}のレポートです。「印刷・PDFで保存」から、PDFに保存して共有できます（用紙はA4横）。「Excelで出力」は、内容ごとにシートを分けて、分析の数をすべて書き出します。</div>
          <div class="row" style="gap:8px;margin-top:6px"><button class="primary" data-act="rpPrint">印刷・PDFで保存</button><button data-act="rpXlsx">Excelで出力</button><button data-act="rpEdit">条件を変える</button></div></div>
        <div class="rp-doc">${cover}${tocSec}${teamGames}${teamAgg}${indAgg}${perPlayer}${rankSec}${attSec}${moneySec}${roster}</div>`,
        on: { rpPrint: () => window.print(), rpXlsx: xlsxNow, rpEdit: () => A.reportSheet({ c: cat, ...(yq ? { mode: 'year', y: yq } : { mode: 'range', f: fq, t: tq }) }) },
        after: (root) => { paginate(root); if (r.q.get('x') === '1') { history.replaceState(null, '', location.hash.replace(/&x=1/, '')); setTimeout(xlsxNow, 50); } },
      };
    },
  };
  // 分析のページ分け：横向きの1ページ（本文の幅 256mm・高さ 160mm に収まるよう）に、項目を順に詰める。
  // 1ページに収まらないときは次のページへ送り、見出しに①②…をつける（帯の見出しは「（続き）」）
  const PG_LIMIT_MM = 160;
  const paginate = (root) => {
    const mm = (() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;visibility:hidden;width:100mm'; document.body.appendChild(d); const v = d.getBoundingClientRect().width / 100; d.remove(); return v; })();
    const limit = PG_LIMIT_MM * mm;
    const NUM = '①②③④⑤⑥⑦⑧⑨⑩';
    root.querySelectorAll('.rp-paged').forEach((S) => {
      const head = S.querySelector('.rp-phead');
      const bands = [...S.querySelectorAll(':scope > .rp-band')];
      const base = S.dataset.title || '';
      const pages = [];
      let page = null, pbg = null, shell = null;
      const newPage = () => {
        page = document.createElement('section');
        page.className = `${S.className.replace('rp-paged', '')} rp-page`;
        page.appendChild(head.cloneNode(true));
        S.parentNode.insertBefore(page, S);
        pages.push(page);
      };
      const mkShell = (cls, title, cont) => {
        shell = document.createElement('div');
        shell.className = cls;
        shell.innerHTML = `<div class="rp-bandh"></div><div class="rp-pbg"></div>`;
        shell.firstChild.textContent = cont ? `${title}（続き）` : title;
        page.appendChild(shell);
        pbg = shell.lastChild;
      };
      const content = (pg) => { const h = pg.querySelector('.rp-phead'); return pg.scrollHeight - (h ? 0 : 0); };
      newPage();
      // 帯ごとに、入る項目から順に詰める（入らない項目は飛ばして、次の項目を試す）。残りは次のページへ
      for (const b of bands) {
        const title = (b.querySelector('.rp-bandh') || {}).textContent || '';
        let pending = [...b.querySelectorAll(':scope > .rp-pbg > *')].filter((x) => x.textContent.trim() || x.querySelector('svg,table'));
        let cont = false;
        while (pending.length) {
          mkShell(b.className, title, cont);
          const rest = [];
          for (const bx of pending) {
            pbg.appendChild(bx);
            if (content(page) > limit) { pbg.removeChild(bx); rest.push(bx); }
          }
          if (!pbg.children.length) {
            shell.remove();
            const fresh = page.querySelectorAll('.rp-band').length === 0;
            if (fresh) { mkShell(b.className, title, cont); pbg.appendChild(rest.shift()); cont = true; } // 1つだけで1ページを超える項目は、そのまま置く
            else { newPage(); continue; }
          } else cont = true;
          pending = rest;
          if (pending.length) newPage();
        }
      }
      S.remove();
      pages.forEach((pg, i) => { const h = pg.querySelector('.rp-h'); if (h) h.textContent = pages.length > 1 ? `${base}${NUM[i] || `(${i + 1})`}` : base; });
    });
  };
})();
