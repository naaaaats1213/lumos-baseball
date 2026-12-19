// スコア入力（タップ中心）
// 流れ：①打席結果 → ②打球の方向・守備（球場の絵をタップ） → ③ランナーの動き（ボタンで確認） → 記録
// 状況（回・アウト・走者・得点）は保存せず、プレーを順に再計算する（修正しても後続が自動で整合）
(function () {
  'use strict';
  const A = window.App;
  const E = window.Engine;
  const esc = A.esc;
  const H = () => A.gameHelpers;
  const HALF = { top: '表', bottom: '裏' };

  let P = null; // 入力中のプレー
  // 動画編集用：経過時間（スコアをつけ始めた時刻から）と、時刻つきのメモ
  let vTimer = null;
  const hms = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
  const hmsJ = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${Math.floor(sec / 3600)}時間${Math.floor((sec % 3600) / 60)}分${sec % 60}秒`; };
  const vElapsed = (g) => (g.video_start ? (Date.now() - new Date(g.video_start).getTime()) / 1000 : 0);
  const vNotes = (g) => { try { return (JSON.parse(g.video_notes || '[]') || []).filter((x) => x && x.text != null); } catch (e) { return []; } };
  const vBarHtml = (g) => {
    if (g.video_sync !== '1') {
      if (g.status === 'final') return '';
      return `<label class="vchk"><input type="checkbox" data-chg="vsync"><span><b>動画編集にも使用</b><small>チェックしてからスコアをつけ始めると、上に経過時間が出ます。プレーを記録した時刻を、あとで動画にスコアを載せるときに使います。</small></span></label>`;
    }
    const st = g.video_start ? new Date(g.video_start) : null;
    const n = vNotes(g).length;
    return `<div class="vbar"><span class="vlab">動画</span><b class="vclock" data-start="${esc(g.video_start || '')}">${hms(vElapsed(g))}</b><span class="tiny muted">${st ? `開始 ${String(st.getHours()).padStart(2, '0')}:${String(st.getMinutes()).padStart(2, '0')}:${String(st.getSeconds()).padStart(2, '0')}` : ''}</span><span class="sp"></span><button type="button" class="sm" data-act="vmemo">メモ${n ? `（${n}）` : ''}</button></div>`;
  };
  const vMemoSheet = (g) => {
    const sec0 = Math.floor(vElapsed(g));
    const st = { h: Math.floor(sec0 / 3600), m: Math.floor((sec0 % 3600) / 60), s: sec0 % 60, text: '' };
    const PRESET = ['スコア修正ミス', '入力漏れ', '入力の遅れ', '打者の入れ違い', '撮影の中断'];
    const list = () => vNotes(g).slice().sort((a, b) => a.sec - b.sec);
    const draw = () => `<h2>動画用のメモ</h2>
      <div class="small muted">動画の経過時間と、その時刻に起きたこと（スコアの修正ミスなど）を残します。動画にスコアを載せるときに、この時刻の前後を確認できます。</div>
      <label class="f">時刻（経過時間）</label>
      <div class="row vtime"><input type="number" min="0" inputmode="numeric" data-chg="vh" value="${st.h}"><span>時間</span><input type="number" min="0" max="59" inputmode="numeric" data-chg="vm" value="${st.m}"><span>分</span><input type="number" min="0" max="59" inputmode="numeric" data-chg="vs" value="${st.s}"><span>秒</span><button type="button" class="sm" data-act="vnow">今の時刻</button></div>
      <label class="f">メモ</label>
      <div class="chips">${PRESET.map((t) => `<button type="button" class="${st.text === t ? 'on' : ''}" data-act="vpre" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <textarea data-chg="vtx" placeholder="例：3回表の打者を入れ違えて、あとで修正" style="min-height:56px;margin-top:6px">${esc(st.text)}</textarea>
      <div class="actions"><button data-act="close">閉じる</button><button class="primary" data-act="vadd">メモを追加</button></div>
      <h3 class="sub">これまでのメモ</h3>
      ${list().length ? `<div class="vnotes">${list().map((x) => `<div class="vnote"><b>${esc(hmsJ(x.sec))}</b><span>${esc(x.text)}</span><button type="button" class="sm" data-act="vdel" data-v="${esc(x.id)}">削除</button></div>`).join('')}</div>` : '<div class="small muted">まだありません</div>'}
      <div class="small muted" style="margin-top:10px">経過時間は ${g.video_start ? `${esc(new Date(g.video_start).toLocaleString('ja-JP'))}` : '（未設定）'} から数えています。</div>
      <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap"><button type="button" class="sm" data-act="vreset">今から0秒で数え直す</button><button type="button" class="sm" data-act="voff">動画編集に使わない</button></div>`;
    const re = () => { const b = document.getElementById('sheet-body'); if (b) b.innerHTML = draw(); };
    const save = async (notes, msg) => { await A.update('games', g.id, { video_notes: JSON.stringify(notes) }, msg); g = A.G[g.id] || g; re(); };
    A.sheet(draw(), {
      close: () => { A.closeSheet(); A.render(); },
      vh: (el) => { st.h = Math.max(0, Number(el.value) || 0); },
      vm: (el) => { st.m = Math.min(59, Math.max(0, Number(el.value) || 0)); },
      vs: (el) => { st.s = Math.min(59, Math.max(0, Number(el.value) || 0)); },
      vtx: (el) => { st.text = el.value; },
      vpre: (el) => { st.text = el.dataset.v; re(); },
      vnow: () => { const t = Math.floor(vElapsed(g)); st.h = Math.floor(t / 3600); st.m = Math.floor((t % 3600) / 60); st.s = t % 60; re(); },
      vadd: async () => {
        const ta = document.querySelector('#sheet-body textarea'); if (ta) st.text = ta.value;
        if (!st.text.trim()) { A.toast('メモを入力してください', true); return; }
        const sec = st.h * 3600 + st.m * 60 + st.s;
        const notes = [...vNotes(g), { id: Math.random().toString(36).slice(2, 10), sec, text: st.text.trim(), at: new Date().toISOString() }];
        st.text = '';
        await save(notes, `${hmsJ(sec)}にメモを追加しました`);
      },
      vdel: async (el) => { if (!A.confirm('このメモを削除しますか')) return; await save(vNotes(g).filter((x) => x.id !== el.dataset.v), 'メモを削除しました'); },
      vreset: async () => { if (!A.confirm('経過時間を今から0秒で数え直します。すでに残したメモの時刻は変わりません。')) return; await A.update('games', g.id, { video_start: new Date().toISOString() }, '経過時間を0秒にしました'); g = A.G[g.id] || g; re(); },
      voff: async () => { if (!A.confirm('動画編集に使わない設定にします（メモは残ります）')) return; await A.update('games', g.id, { video_sync: '0' }, '動画編集に使わない設定にしました'); A.closeSheet(); A.render(); },
    });
  };
  const pitchDraft = {}; // 試合ID → 投球の途中記録（B=ボール C=見逃し S=空振り F=ファウル）
  const pitchKey = {}; // 試合ID → その投球を記録した回（回が変わったら引き継がない）

  // 結果ボタンの並び（よく使うものを先に）
  const GROUPS = [
    { key: 'hit', label: '安打', codes: ['1B', '2B', '3B', 'HR'] },
    { key: 'out', label: 'アウト', codes: ['GO', 'FO', 'LO', 'DP', 'K', 'KL', 'KS'] },
    { key: 'walk', label: '四死球', codes: ['BB', 'HBP', 'IBB'] },
    { key: 'sac', label: '犠打・犠飛', codes: ['SH', 'SF'] },
    { key: 'etc', label: '失策・その他', codes: ['E', 'FC', 'INT'] },
  ];
  const LABEL = { '1B': '単打', '2B': '二塁打', '3B': '三塁打', HR: '本塁打', GO: 'ゴロ', FO: 'フライ', LO: 'ライナー', K: '空振り三振', KL: '見逃し三振', DP: '併殺', KS: '振り逃げ', BB: '四球', HBP: '死球', IBB: '敬遠', SH: '犠打', SF: '犠飛', E: '失策で出塁', FC: 'Fielder’s Choice', INT: '打撃妨害' };
  const groupOf = (code) => (GROUPS.find((g) => g.codes.includes(code)) || {}).key || 'etc';
  // 結果のタグ（同じプレーの失策などは灰色の別タグに）
  const tagsOf = (p) => { const x = E.labelParts(p); return `<span class="tagr r-${clsOf(p.result, p.kind)}">${esc(x.main || '')}</span>${x.extra ? x.extra.split('・').map((t) => `<span class="tagr r-etc">${esc(t)}</span>`).join('') : ''}`; };
  // 同じプレーで起きた失策（複数）：[{ f: 守備番号, t: 種類 }] の入力欄。「＋」で増やす
  const exHtml = (list, title) => `<div class="mv exbox"><div class="mv-who">${title || '同じプレーで起きた失策'}<span class="small muted">（守備・走塁の途中のエラー。いくつでも）</span></div>
      ${list.map((x, i) => `<div class="exrow"><div class="row"><b class="small">失策${i + 1}</b><span class="sp"></span><button class="sm ghost" data-act="exDel" data-i="${i}" aria-label="この失策を消す">消す</button></div>
        <div class="chips bbc">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((f) => `<button class="${String(x.f || '') === f ? 'on' : ''}" data-act="exF" data-i="${i}" data-v="${f}">${E.FIELD[f]}</button>`).join('')}</div>
        <div class="chips bbc" style="margin-top:4px">${ERR_TYPES.map((k) => `<button class="${x.t === k ? 'on' : ''}" data-act="exT" data-i="${i}" data-v="${k}">${k}</button>`).join('')}</div></div>`).join('')}
      <button class="sm exadd" data-act="exAdd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>失策を追加</button>
      ${list.length ? '<div class="tiny muted" style="margin-top:4px">失策した選手と種類を選びます。失策で進んだ分は「ランナーの動き」で先の塁にしてください。選んだ選手に失策がつき、失策で進んだ分は自責点になりません。</div>' : ''}</div>`;
  const exOn = (getList, rr) => ({
    exAdd: () => { getList().push({ f: '', t: '' }); rr(); },
    exDel: (el) => { getList().splice(Number(el.dataset.i), 1); rr(); },
    exF: (el) => { getList()[Number(el.dataset.i)].f = el.dataset.v; rr(); },
    exT: (el) => { const x = getList()[Number(el.dataset.i)]; x.t = x.t === el.dataset.v ? '' : el.dataset.v; rr(); },
  });
  const clsOf = (code, kind) => (kind === 'runner' ? (['CS', 'PO'].includes(code) ? 'out' : ['POE', 'RE'].includes(code) ? 'etc' : 'run') : ['K', 'KL', 'KS'].includes(code) ? 'so' : groupOf(code));
  // 守備を入れる意味がある結果か／打球方向（1か所）だけか
  const FIELD_MODE = { '1B': 'dir', '2B': 'dir', '3B': 'dir', HR: 'dir', GO: 'seq', FO: 'one', LO: 'one', DP: 'seq', SH: 'seq', SF: 'one', E: 'seq', FC: 'seq' };
  // 三振のアウトの取り方（第3ストライクを捕手が捕れなかったとき）
  const K_OUTS = [['', '捕手が捕球'], ['2-3', '捕手→一塁送球（2-3）'], ['2', '捕手が打者にタッチ']];
  const K_FIELDERS = K_OUTS.map(([v]) => v);
  const FIELD_HINT = { dir: '打球の方向をタップ（省略可）', one: '捕った選手をタップ（省略可）', seq: '捕った選手 → 送球先の順にタップ（例：遊 → 一）' };

  // 打球の種類・強さ・失策の種類
  const BB_TYPES = [['G', 'ゴロ'], ['L', 'ライナー'], ['F', 'フライ'], ['P', 'ポップ'], ['B', 'バント']];
  const BB_DEFAULT = { GO: 'G', DP: 'G', FO: 'F', LO: 'L', SF: 'F', SH: 'B' };
  const BB_POWER = [['S', '強'], ['M', '普'], ['W', '弱']];
  const ERR_TYPES = ['捕球', '送球', '判断'];
  // 打球地点の図（ホーム 150,252、ファウルライン 45度、外野フェンスは半径200）
  const HOME = [150, 252];
  A.SPRAY_VB = '-20 0 340 262';
  A.sprayBase = (inner = '') => `<path class="grass" d="M150 252 L-14 88 A232 232 0 0 1 314 88 Z"></path>
      <path class="dirt" d="M150 252 L92 178 A82 82 0 0 1 208 178 Z"></path>
      <polygon class="infield" points="150,236 204,182 150,128 96,182"></polygon>
      <line class="fl" x1="150" y1="252" x2="-14" y2="88"></line><line class="fl" x1="150" y1="252" x2="314" y2="88"></line>
      ${[[46, 96, '左'], [150, 56, '中'], [254, 96, '右'], [112, 140, '遊'], [188, 140, '二'], [86, 180, '三'], [214, 180, '一'], [150, 196, '投']].map(([x, y, t]) => `<text class="zl" x="${x}" y="${y}" text-anchor="middle">${t}</text>`).join('')}
      ${inner}`;
  // 打球地点 → いちばん近い守備位置（打球方向の自動入力用）
  const NEAR = [[1, 150, 196], [3, 214, 182], [4, 184, 140], [5, 86, 182], [6, 116, 140], [7, 46, 96], [8, 150, 56], [9, 254, 96]];
  const nearestPos = (x, y) => NEAR.reduce((b, [no, px, py]) => { const d = (px - x) ** 2 + (py - y) ** 2; return d < b.d ? { no, d } : b; }, { no: 0, d: 1e9 }).no;

  // 球場の絵の守備位置（数字はスコアブックの守備番号）
  const SPOTS = [[1, 150, 168], [2, 150, 238], [3, 214, 150], [4, 188, 112], [5, 86, 150], [6, 112, 112], [7, 58, 58], [8, 150, 32], [9, 242, 58]];

  const pn = (g, pid) => H().pn(g, pid);

  function fieldSvg(selected, mode) {
    const order = selected || [];
    const spots = SPOTS.map(([no, x, y]) => {
      const idx = order.indexOf(String(no));
      const on = idx >= 0;
      return `<g class="spot ${on ? 'on' : ''}" data-act="fpos" data-v="${no}" role="button" aria-label="${E.FIELD[no]}">
        <circle cx="${x}" cy="${y}" r="19"></circle>
        <text x="${x}" y="${y + 5}" text-anchor="middle">${E.FIELD[no]}</text>
        ${on && mode === 'seq' ? `<circle class="badge" cx="${x + 15}" cy="${y - 15}" r="8"></circle><text class="badge-t" x="${x + 15}" y="${y - 11.5}" text-anchor="middle">${idx + 1}</text>` : ''}
      </g>`;
    }).join('');
    return `<svg class="field" viewBox="0 0 300 262" aria-label="守備位置">
      <path class="grass" d="M150 252 L8 110 A200 200 0 0 1 292 110 Z"></path>
      <path class="dirt" d="M150 252 L92 178 A82 82 0 0 1 208 178 Z"></path>
      <polygon class="infield" points="150,236 204,182 150,128 96,182"></polygon>
      <rect class="base" x="199" y="177" width="10" height="10" transform="rotate(45 204 182)"></rect>
      <rect class="base" x="145" y="123" width="10" height="10" transform="rotate(45 150 128)"></rect>
      <rect class="base" x="91" y="177" width="10" height="10" transform="rotate(45 96 182)"></rect>
      ${spots}
    </svg>`;
  }

  // ダイヤモンド（走者表示）。tap=true なら走者をタップできる
  function diamondSvg(g, bases, tap, big) {
    const pos = { 1: [228, 118], 2: [150, 44], 3: [72, 118] };
    const name = (b) => {
      const r = bases[b];
      if (!r) return '';
      const p = A.P[r.player_id];
      return p ? p.name.replace(/\s.*$/, '').slice(0, 4) : `${r.slot}番`;
    };
    return `<svg class="dia ${big ? 'big' : ''}" viewBox="0 0 300 200">
      <polygon class="line" points="150,182 228,118 150,44 72,118"></polygon>
      ${[1, 2, 3].map((b) => {
        const [x, y] = pos[b];
        const on = !!bases[b];
        return `<g class="b ${on ? 'on' : ''}" ${on && tap ? `data-act="runnerTap" data-b="${b}" role="button"` : ''}>
          <rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="4" transform="rotate(45 ${x} ${y})"></rect>
          ${on ? `<text x="${x}" y="${y + (b === 2 ? -28 : 40)}" text-anchor="middle" class="nm">${esc(name(b))}</text>` : ''}
        </g>`;
      }).join('')}
      <polygon class="hp" points="150,172 162,182 158,194 142,194 138,182"></polygon>
    </svg>`;
  }

  function countHtml(pitches) {
    const s = String(pitches || '');
    let b = 0, st = 0;
    for (const c of s) { if (c === 'B') b++; else if (c === 'S' || c === 'C') st++; else if (c === 'F' && st < 2) st++; }
    const dots = (n, max, cls) => Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on ' + cls : ''}"></i>`).join('');
    return { b, st, html: `<div class="cnt"><span>B</span>${dots(Math.min(b, 3), 3, 'cb')}<span>S</span>${dots(Math.min(st, 2), 2, 'cs')}</div>` };
  }

  // 直前の状況から、各走者・打者の行き先（既定値＋指定）を求める
  function destinations(base, panel) {
    const isRunner = panel.kind === 'runner';
    const def = E.defaultDestinations(panel.result, base.bases, isRunner);
    const out = {};
    for (const b of ['3', '2', '1']) if (base.bases[b]) out[b] = panel.runners[b] !== undefined && panel.runners[b] !== '' ? panel.runners[b] : def[b] || '-';
    if (!isRunner) out.B = panel.runners.B !== undefined && panel.runners.B !== '' ? panel.runners.B : def.B || 'O';
    return out;
  }
  function afterState(base, dest) {
    const nb = { 1: null, 2: null, 3: null };
    let runs = 0, outs = 0;
    for (const [k, d] of Object.entries(dest)) {
      const who = k === 'B' ? { slot: 'B', player_id: base.batterId } : base.bases[k];
      const to = d === '-' ? k : d;
      if (to === 'O' || to === 'OX') outs++;
      else if (to === 'H') runs++;
      else nb[to] = who;
    }
    return { nb, runs, outs };
  }

  A.views.score = {
    tab: 'games',
    render(r) {
      const g = A.G[r.args[0]];
      if (!g) return '<div class="card">試合が見つかりません</div>';
      if (g.locked === '1' && !A.isManager()) return A.lockedNotice(g);
      if (P && P.gameId !== g.id) P = null;
      if (g.score_mode === 'linescore' || g.score_mode === 'total') return H().linescoreEditor(g);
      const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
      const plays = A.S.plays.filter((p) => p.game_id === g.id).sort((a, b) => Number(a.seq) - Number(b.seq));
      const R = E.replay(g, entries, plays);
      const cur = R.current;
      const sideTeam = H().sideTeam;
      const batTeamName = A.teamName(sideTeam(g, cur.half));
      const ourTop = g.our_side === 'top';

      // 入力の基準となる状況（修正・挿入なら、そのプレー直前の状況）
      let base = { bases: cur.bases, half: cur.half, inning: cur.inning, outs: cur.outs, slot: String(cur.nextBatterSlot) };
      let editRow = null;
      if (P && P.playId) {
        editRow = R.rows.find((x) => x.play.id === P.playId);
        if (editRow) base = { bases: editRow.basesBefore, half: editRow.half, inning: editRow.inning, outs: editRow.outsBefore, slot: editRow.batter ? String(editRow.batter.slot) : String(cur.nextBatterSlot) };
      }
      const lu = R.lineups[base.half];
      const batter = lu[base.slot] || {};
      base.batterId = batter.player_id;
      const lineupMissing = !Object.keys(R.lineups[cur.half]).some((k) => k !== 'P' && R.lineups[cur.half][k].player_id);

      // 打者の今日の結果
      const todayOf = (pid) => R.rows.filter((x) => x.play.kind === 'pa' && x.batter && x.batter.player_id && x.batter.player_id === pid).map((x) => ((lp) => `<span class="mini r-${clsOf(x.play.result, 'pa')}">${esc(lp.main)}</span>${lp.extra ? `<span class="mini r-etc">${esc(lp.extra)}</span>` : ''}`)(E.labelParts(x.play))).join('');
      const ck = `${cur.inning}:${cur.half}`;
      if (pitchDraft[g.id] && pitchKey[g.id] && pitchKey[g.id] !== ck) pitchDraft[g.id] = '';
      const pitches = pitchDraft[g.id] || '';
      const cnt = countHtml(pitches);
      const pitcher = cur.pitcher;
      const np = pitcher && R.pitching[pitcher.player_id] ? R.pitching[pitcher.player_id].NP + (P ? 0 : pitches.length) : pitches.length;

      // 投手を設定：メンバー表の打順にいればその守備位置を「投」に、いなければ打順に入らない投手として登録
      const setPitcher = async (pid) => {
        const tid = sideTeam(g, cur.half === 'top' ? 'bottom' : 'top');
        const es = A.S.lineup_entries.filter((x) => x.game_id === g.id && x.team_id === tid);
        const ord = es.find((x) => x.kind === 'order' && x.player_id === pid);
        const pe = es.find((x) => x.kind === 'pitcher');
        const ops = [];
        if (ord) ops.push({ op: 'update', table: 'lineup_entries', id: ord.id, data: { position: 'P' } });
        else if (pe) ops.push({ op: 'update', table: 'lineup_entries', id: pe.id, data: { player_id: pid, position: 'P', number_snapshot: A.numberOf(pid, g.date) || '', name_snapshot: (A.P[pid] || {}).name || '' } });
        else ops.push({ op: 'create', table: 'lineup_entries', data: { game_id: g.id, team_id: tid, kind: 'pitcher', slot: '', player_id: pid, position: 'P', number_snapshot: A.numberOf(pid, g.date) || '', name_snapshot: (A.P[pid] || {}).name || '' } });
        await A.batch(ops, `投手を${(A.P[pid] || {}).name || ''}にしました`);
        A.render();
      };
      let html = `<div class="row"><a class="small" href="#/game/${esc(g.id)}">‹ 試合詳細</a><span class="sp"></span><a class="btn sm" href="#/lineup/${esc(g.id)}">メンバー表</a>${g.status === 'final' ? '' : '<a class="btn sm" role="button" tabindex="0" data-act="gameEnd">試合終了</a>'}</div>${vBarHtml(g)}
        <div class="sb">
          <div class="sb-score"><span>${esc(A.teamName(sideTeam(g, 'top')))}</span><b>${R.totals.top.R}</b><em>-</em><b>${R.totals.bottom.R}</b><span>${esc(A.teamName(sideTeam(g, 'bottom')))}</span></div>
          <div class="sb-sit"><b>${cur.ended ? '試合終了' : `${cur.inning}回${HALF[cur.half]}`}</b><span class="sb-outs">${[0, 1, 2].map((i) => `<i class="${i < cur.outs ? 'on' : ''}"></i>`).join('')}<small>アウト</small></span></div>
        </div>
        <details class="lsd"><summary>イニング表を見る</summary>${A.lineScoreHtml(g, R)}</details>`;

      // 守りの回のはじめ：前の攻撃で代打・代走が出ていたら、守備位置の確認をうながす
      if (!P && g.status !== 'final' && !cur.ended && cur.outs === 0) {
        const fs = cur.half === 'top' ? 'bottom' : 'top';
        const started = R.rows.some((x) => x.inning === cur.inning && x.half === cur.half && x.play.kind !== 'sub');
        const ackKey = `defchk:${cur.inning}:${cur.half}`;
        const acked = (E.parseJson(g.score_ack, []) || []).includes(ackKey);
        // 守備位置を入力していないチーム（投手だけ設定した相手など）は確認しない
        const hasPos = Object.values(R.lineups[fs] || {}).some((x) => x && x.position && x.position !== 'P');
        if (!started && !acked && hasPos) {
          // 直前のその守備側チームの攻撃（または今までのどこか）で出た代打・代走のうち、まだ守備の交代が記録されていない選手
          // そのチームが最後に守っていたプレーより後に出た代打・代走（まだ守備の記録がない選手）
          let lastDefIdx = -1;
          R.rows.forEach((x, i) => { if (x.play.kind !== 'sub' && x.half !== fs) lastDefIdx = i; });
          const lu = R.lineups[fs] || {};
          const pending = R.rows.filter((x, i) => i > lastDefIdx && x.play.kind === 'sub' && x.sub && x.sub.side === fs && (x.sub.type === '代打' || x.sub.type === '代走')).filter((x) => {
            const k = String(x.sub.slot);
            if (!lu[k] || lu[k].player_id !== x.sub.to) return false;
            const after = R.rows.slice(R.rows.indexOf(x) + 1);
            return !after.some((y) => y.play.kind === 'sub' && y.sub && y.sub.side === fs && String(y.sub.slot) === k && !['代打', '代走'].includes(y.sub.type));
          });
          const seen = new Set();
          const list = pending.filter((x) => (seen.has(x.sub.slot) ? false : seen.add(x.sub.slot)));
          if (list.length) html += `<div class="card defchk"><div class="serrh" style="color:#8a5a00">${A.icon('warn')}守備位置の確認（${cur.inning}回${cur.half === 'top' ? '表' : '裏'}の守り）</div>
            <div class="small">${esc(A.teamName(sideTeam(g, fs)))}は前の攻撃で代打・代走が出ました。この回の守備位置が正しいか確認してください。</div>
            ${list.map((x) => `<div class="small" style="margin-top:4px">${esc(x.sub.slot)}番 <b>${esc(H().pn(g, x.sub.to))}</b>（${esc(x.sub.type)}）：今の守備位置は <b>${esc(E.POS_LABEL[(lu[String(x.sub.slot)] || {}).position] || (lu[String(x.sub.slot)] || {}).position || '未設定')}</b></div>`).join('')}
            <div class="actions"><button class="primary" data-act="defchk" data-v="${fs}">ダイヤモンドで守備を直す</button><button data-act="defok" data-k="${ackKey}">このままで正しい</button></div></div>`;
        }
      }
      if (!P && A.scoreIssues) { const open = A.scoreIssues(g, R).filter((x) => !x.ok); if (open.length) html += `<div class="card serr small row"><span>${A.icon('warn')}スコアエラーが${open.length}件あります</span><span class="sp"></span><a class="btn sm" href="#/game/${esc(g.id)}">確認する</a></div>`; }
      if (cur.ended && g.status !== 'final' && !P) {
        if (cur.uraSkip) html += `<div class="card warn small">${cur.uraSkip}回表が終わり、後攻がリードしているため試合終了の条件を満たしました。オープン戦などで${cur.uraSkip}回ウラも行う場合は「ウラまで行う」を押してください。<div class="actions"><button class="primary" data-act="final">試合を終了する</button><button data-act="ura" data-k="${cur.uraSkip}">ウラまで行う</button></div></div>`;
        else html += `<div class="card warn small row">試合終了の条件を満たしました<span class="sp"></span><button class="sm primary" data-act="final">試合を終了する</button></div>`;
      }
      // 延長（同点で規定回を超えた）：タイブレークにするか選ぶ
      {
        const maxInn = Number(g.innings) || 7;
        const ack = E.parseJson(g.score_ack, []) || [];
        const tbKey = ack.find((k) => /^tb:\d+$/.test(k));
        const tbN = tbKey ? Number(tbKey.slice(3)) : 0;
        const halfPlays = R.rows.filter((x) => x.inning === cur.inning && x.half === cur.half && x.play.kind !== 'sub').length;
        if (!P && g.status !== 'final' && !cur.ended && cur.inning > maxInn && cur.half === 'top' && !halfPlays) {
          const name = (sl) => { const e = (R.lineups.top || {})[sl]; return e && e.player_id ? pn(g, e.player_id) : `${sl}番`; };
          const n = Number(cur.nextBatterSlot) || 1, s1 = ((n + 7) % 9) + 1, s2 = ((n + 6) % 9) + 1;
          if (!tbN && !ack.includes(`tbno:${cur.inning}`)) html += `<div class="card warn small"><b>${cur.inning}回から延長です</b><div>タイブレークにすると、各回を無死一・二塁から始めます（2塁＝打順で次の打者の2つ前、1塁＝1つ前の選手）。この回なら 2塁 ${esc(name(s2))}・1塁 ${esc(name(s1))} です。</div><div class="actions"><button class="primary" data-act="tbOn" data-k="${cur.inning}">タイブレークで続ける</button><button data-act="tbNo">通常の延長で続ける</button></div></div>`;
          else if (tbN === cur.inning) html += `<div class="card small row">${cur.inning}回からタイブレーク（無死一・二塁）<span class="sp"></span><button class="sm ghost" data-act="tbOff">取り消す</button></div>`;
        } else if (tbN && cur.inning >= tbN && !cur.ended && g.status !== 'final' && !P) html += `<div class="small muted" style="margin:0 2px 6px">タイブレーク中（${tbN}回から・無死一・二塁で開始）</div>`;
      }
      // 守っているチームの投手がわからない（相手の守備位置が未入力など）ときは、その場で選べるようにする
      const fieldTeamId = sideTeam(g, cur.half === 'top' ? 'bottom' : 'top');
      if (!P && !pitcher && g.status !== 'final' && !cur.ended) {
        const fe = entries.filter((x) => x.team_id === fieldTeamId && x.player_id && x.kind !== 'bench');
        const inLu = fe.map((x) => x.player_id);
        const others = A.gamePlayers(g, fieldTeamId).filter((x) => !inLu.includes(x.id));
        html += `<div class="card warn small"><b>${esc(A.teamName(fieldTeamId))}の投手が決まっていません</b><div class="muted">守備位置が入力されていないため、投手がわかりません。投げている選手を選ぶと、これまでの打席にも反映されます。</div>
          <select data-chg="setPit" style="margin-top:6px"><option value="">投手を選ぶ</option>${fe.length ? `<optgroup label="メンバー表の選手">${fe.filter((x) => x.kind === 'order').sort((a, b) => Number(a.slot) - Number(b.slot)).map((x) => `<option value="${esc(x.player_id)}">${esc(x.slot)}番　${esc(pn(g, x.player_id))}</option>`).join('')}</optgroup>` : ''}${others.length ? `<optgroup label="${fe.length ? 'そのほかの選手' : '選手'}">${others.map((x) => `<option value="${esc(x.id)}">${esc(pn(g, x.id))}</option>`).join('')}</optgroup>` : ''}</select>
          <div class="tiny muted" style="margin-top:6px">選手に登録がないときは、名前を入れて追加できます</div><div class="row"><input id="npitN" placeholder="氏名" style="flex:2"><input id="npitNo" placeholder="背番号" inputmode="numeric" style="flex:1"><button class="sm" data-act="addPit">追加して投手にする</button></div></div>`;
      }
      if (lineupMissing) html += `<div class="card alert small">${esc(batTeamName)}のメンバー表がありません。<a href="#/lineup/${esc(g.id)}">メンバー表</a>を作ると打者名が表示されます（なくても記録はできます）。</div>`;

      if (!P) {
        // ---- 待機中：状況と打者、結果ボタン ----
        html += `<div class="card sit">
          <div class="sit-top"><span class="small muted">攻撃：${esc(batTeamName)}</span></div>
          <div class="sit-grid">
            <div>${diamondSvg(g, cur.bases, true, true)}<div class="small muted center">走者をタップ → 盗塁・牽制死など</div></div>
            <div class="bat">
              <div class="small muted">打者</div>
              <div class="bat-name">${esc(base.slot)}番 ${esc(pn(g, batter.player_id))}</div>
              <div class="small muted">${esc(A.POS_FULL[batter.position] || (batter.position === 'DH' ? '指名打者' : batter.position || ''))}${todayOf(batter.player_id) ? '　今日：' : ''}</div>
              <div class="todays">${todayOf(batter.player_id)}</div>
              <div class="small muted">投手：${esc(pitcher ? pn(g, pitcher.player_id) : '未設定')}${np ? `　${np}球` : ''}</div>
            </div>
          </div>
          <div class="cntrow">${cnt.html}<span class="sp"></span>${pitches ? '<button class="ghost sm" data-act="pitchUndo">1球戻す</button>' : '<span class="small muted">カウント（任意）</span>'}</div>
          <div class="pbtn p4"><button class="pb-b" data-act="pitch" data-v="B">ボール</button><button class="pb-s" data-act="pitch" data-v="C">見逃し<small>ストライク</small></button><button class="pb-w" data-act="pitch" data-v="S">空振り<small>ストライク</small></button><button class="pb-f" data-act="pitch" data-v="F">ファウル</button></div>
          ${pitches ? `<div class="pseq">${[...pitches].map((c) => `<span class="ps ps-${c}">${{ B: 'ボ', C: '見', S: '空', F: 'フ' }[c] || c}</span>`).join('')}</div>` : ''}
        </div>
        <h2>打席結果をタップ</h2>
        ${resultGrid(null)}
        <div class="qa">
          <button data-act="wp" ${Object.values(cur.bases).some(Boolean) ? '' : 'disabled'}>暴投・捕逸・牽制悪送球<br><small>走者ごとに進塁を選ぶ</small></button>
          <button data-act="sub">選手交代<br><small>代打・代走・守備の交代</small></button>
          <button data-act="endHalf">この回を終了<br><small>コールドなど</small></button>
          <button data-act="undo" ${plays.length ? '' : 'disabled'}>1つ戻す<br><small>直前を取り消し</small></button>
          ${g.status !== 'final' && plays.length ? `<button data-act="draw" ${R.totals.top.R === R.totals.bottom.R ? '' : 'disabled'}>引き分けで終了<br><small>${R.totals.top.R === R.totals.bottom.R ? '時間切れ・規定回など' : '同点のときに押せます'}</small></button>` : ''}
        </div>`;
      } else {
        html += entryHtml(g, R, base, batter, editRow);
      }

      // ---- 記録一覧（新しい順、半イニングごと） ----
      html += `<h2>記録（${R.rows.length}）<span class="sp"></span><span class="small muted">行をタップして修正</span></h2>`;
      const groups = [];
      for (const row of R.rows) {
        const key = `${row.inning}-${row.half}`;
        if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, inning: row.inning, half: row.half, rows: [] });
        groups[groups.length - 1].rows.push(row);
      }
      html += groups.reverse().map((gr) => {
        const runs = gr.rows.reduce((t, x) => t + (x.runs || 0), 0);
        return `<div class="inn"><div class="inn-h"><b>${gr.inning}回${HALF[gr.half]}</b><span>${esc(A.teamName(sideTeam(g, gr.half)))}</span><span class="sp"></span>${runs ? `<span class="runs">${runs}点</span>` : '<span class="muted small">0点</span>'}</div>
          ${gr.rows.slice().reverse().map((row) => logRow(g, row)).join('')}</div>`;
      }).join('') || '<div class="card muted">まだ記録がありません。上の打席結果をタップして始めます。</div>';
      html += `<div class="actions"><a class="btn" href="#/game/${esc(g.id)}">試合詳細・成績を見る</a></div>`;
      if (P) html += '<div style="height:84px"></div>';

      // ---- 操作 ----
      const rr = () => { const y = window.scrollY; A.render(); window.scrollTo(0, y); };
      const nextSeq = () => (plays.length ? Math.floor(Number(plays[plays.length - 1].seq)) + 1 : 1);
      const save = async (data, msg) => {
        const ops = [];
        if (P && P.mode === 'edit') ops.push({ op: 'update', table: 'plays', id: P.playId, data });
        else {
          let seq = data.seq != null ? Number(data.seq) : nextSeq();
          if (data.seq == null && P && P.mode === 'insert') {
            const i = plays.findIndex((p) => p.id === P.beforeId);
            seq = ((i > 0 ? Number(plays[i - 1].seq) : 0) + Number(plays[i].seq)) / 2;
          }
          // 同じプレーのIDを使い回し、通信が切れて押し直しても二重に記録されないようにする
          if (P) P.newId = P.newId || A.uid();
          const id = P ? P.newId : A.uid();
          const nd = { game_id: g.id, seq: String(seq), ...data };
          // 打席の途中（カウントあり）で盗塁死などにより3アウトになったときは、
          // そのカウントを回を終わらせたプレーの投球として記録し、次の打者には引き継がない
          const draft = pitchDraft[g.id] || '';
          // 打席の途中の走者のプレー（暴投・捕逸・盗塁など）：直前に入れた投球（例：ボール）がそのプレーの球
          if (draft && nd.kind === 'runner' && !(P && P.mode === 'insert')) {
            const rj = E.parseJson(nd.runners, {}) || {};
            if (!rj.AP) { rj.AP = draft.length; nd.runners = JSON.stringify(rj); }
          }
          if (draft && nd.kind !== 'pa' && !(P && P.mode === 'insert')) {
            const R2 = E.replay(g, entries, [...plays, { ...nd, id }].sort((a, b) => Number(a.seq) - Number(b.seq)));
            if (R2.current.half !== cur.half || R2.current.inning !== cur.inning || R2.current.ended) { nd.pitches = draft; pitchDraft[g.id] = ''; }
          }
          ops.push({ op: 'create', table: 'plays', id, data: nd });
        }
        if (g.status === 'scheduled') ops.push({ op: 'update', table: 'games', id: g.id, data: { status: 'live' } });
        const okMsg = msg || (P && P.mode === 'edit' ? '修正しました' : '記録しました');
        try {
          await A.batch(ops, okMsg);
        } catch (e) {
          // 1回目が届いていた場合（押し直しで同じIDが重なった）は、記録できたものとして進める
          const nid = ops[0].op === 'create' ? ops[0].id : null;
          if (!nid) throw e;
          try { await A.load(); } catch (e2) { throw e; }
          if (!A.S.plays.some((x) => x.id === nid && !x.deleted_at)) throw e;
          A.toast(okMsg);
        }
        P = null;
        window.scrollTo(0, 0);
        A.render();
      };
      // 結果を変えたとき：守備の記録の形（方向／捕球／送球の順）が変わるなら守備の記録を消す（ゴロ(1-3) → 見逃し三振 など）
      const setResult = (code) => {
        const was = P.kind === 'pa' && FIELD_MODE[P.result], now = P.kind === 'pa' && FIELD_MODE[code];
        P.result = code; P.runners = {}; P.pickResult = false;
        if (['K', 'KL'].includes(code)) { if (!K_FIELDERS.includes(P.fielders.join('-'))) P.fielders = []; }
        else if (was !== now) P.fielders = [];
        if (!now) { P.hx = ''; P.hy = ''; }
        if (!P.bbt && BB_DEFAULT[code]) P.bbt = BB_DEFAULT[code];
      };
      const startPanel = (code, kind, extra = {}) => {
        P = { mode: 'new', gameId: g.id, kind: kind || 'pa', result: code, runners: {}, rbi: '', note: '', fielders: [], ...extra };
        window.scrollTo(0, 0);
        A.render();
      };
      // 試合詳細の「交代の記録」から来たときは、その交代の修正画面を開く
      const subQ = A.route().q.get('sub');
      return {
        html,
        on: {
          res: (el) => {
            if (P) { setResult(el.dataset.v); rr(); }
            else startPanel(el.dataset.v, 'pa', { bbt: BB_DEFAULT[el.dataset.v] || '' });
          },
          pitch: (el) => {
            pitchDraft[g.id] = (pitchDraft[g.id] || '') + el.dataset.v;
            pitchKey[g.id] = `${cur.inning}:${cur.half}`;
            const c = countHtml(pitchDraft[g.id]);
            if (c.b >= 4) { A.toast('4ボール：四球を選びました'); return startPanel('BB', 'pa'); }
            if (c.st >= 3) {
              const look = el.dataset.v === 'C';
              A.toast(look ? '3ストライク：見逃し三振を選びました' : '3ストライク：空振り三振を選びました');
              return startPanel(look ? 'KL' : 'K', 'pa');
            }
            rr();
          },
          pitchUndo: () => { pitchDraft[g.id] = (pitchDraft[g.id] || '').slice(0, -1); rr(); },
          changeRes: () => { P.pickResult = !P.pickResult; rr(); },
          ePitch: (el) => { P.pitches = (P.pitches || '') + el.dataset.v; rr(); },
          ePitchUndo: () => { P.pitches = (P.pitches || '').slice(0, -1); rr(); },
          ePitchClr: () => { P.pitches = ''; rr(); },
          fpos: (el) => {
            const mode = FIELD_MODE[P.result] || 'one';
            const v = el.dataset.v;
            if (mode === 'seq') P.fielders = P.fielders[P.fielders.length - 1] === v ? P.fielders.slice(0, -1) : [...P.fielders, v].slice(0, 5);
            else P.fielders = P.fielders[0] === v ? [] : [v];
            rr();
          },
          fclear: () => { P.fielders = []; rr(); },
          kout: (el) => { P.fielders = el.dataset.v ? el.dataset.v.split('-') : []; rr(); },
          edF: () => { P.edF = true; P.edH = false; rr(); },
          svF: () => { P.edF = false; rr(); },
          edH: () => { P.edH = true; P.edF = false; rr(); },
          svH: () => { P.edH = false; rr(); },
          hclear: () => { P.hx = ''; P.hy = ''; rr(); },
          bbt: (el) => { P.bbt = P.bbt === el.dataset.v ? '' : el.dataset.v; rr(); },
          bbp: (el) => { P.bbp = P.bbp === el.dataset.v ? '' : el.dataset.v; rr(); },
          errt: (el) => { P.errt = P.errt === el.dataset.v ? '' : el.dataset.v; rr(); },
          dest: (el) => { P.runners[el.dataset.b] = el.dataset.v; rr(); },
          apSel: (el) => { if (el.dataset.v) P.runners.AP = Number(el.dataset.v); else delete P.runners.AP; rr(); },
          tp: (el) => { P.runners.TP = el.dataset.v; rr(); },
          errf: (el) => { P.runners.EF = el.dataset.v; rr(); },
          hitE: (el) => { if (el.dataset.v) P.runners.X = 'E'; else { delete P.runners.X; delete P.runners.XE; delete P.runners.XT; } rr(); },
          hitEF: (el) => { P.runners.XE = el.dataset.v; rr(); },
          ...exOn(() => { if (!Array.isArray(P.runners.EX)) P.runners.EX = []; return P.runners.EX; }, () => rr()),
          hitET: (el) => { P.runners.XT = P.runners.XT === el.dataset.v ? '' : el.dataset.v; rr(); },
          xtra: (el) => {
            const v = el.dataset.v, had = P.runners.X;
            const base = P._base;
            if (v) P.runners.X = v; else delete P.runners.X;
            // はじめて暴投・捕逸を選んだときは、走者を（押し出しの分に加えて）1つ先へ
            if (v && !had && base) {
              const def = E.defaultDestinations(P.result, base.bases, false);
              const nextOf = (d) => ({ '-': null, 1: '2', 2: '3', 3: 'H' }[d]);
              for (const b of ['3', '2', '1']) {
                if (!base.bases[b] || (P.runners[b] !== undefined && P.runners[b] !== '')) continue;
                const d = def[b] || '-';
                P.runners[b] = d === '-' ? nextOf(b) : nextOf(d) || d;
              }
            }
            if (!v && had && base) for (const b of ['3', '2', '1']) delete P.runners[b];
            rr();
          },
          rbi: (el) => { P.rbi = el.value; },
          note: (el) => { P.note = el.value; },
          cancel: () => { P = null; rr(); },
          commit: () => {
            if (!P.result) return A.toast('結果を選んでください', true);
            const inPlay = P.kind === 'pa' && FIELD_MODE[P.result];
            if (P.kind === 'pa' && ['K', 'KL'].includes(P.result) && (P.runners.B || 'O') !== 'O') P.fielders = [];
            if (Array.isArray(P.runners.EX)) { P.runners.EX = P.runners.EX.filter((x) => x && x.f).map((x) => ({ f: x.f, t: x.t || '' })); if (!P.runners.EX.length) delete P.runners.EX; }
            const data = { kind: P.kind, result: P.result, runners: JSON.stringify(P.runners), rbi: P.rbi, note: P.note || '', fielders: P.fielders.join('-'),
              hit_x: inPlay ? P.hx || '' : '', hit_y: inPlay ? P.hy || '' : '', bb_type: inPlay ? P.bbt || '' : '', bb_power: inPlay ? P.bbp || '' : '', err_type: P.result === 'E' ? P.errt || '' : '' };
            if (P.mode !== 'new' && P.kind === 'pa' && (P.pitches || P.pitches0)) {
              // 修正・挿入：カウントを直した内容で保存（記録がなかった打席は、何も入れなければそのまま）
              data.pitches = (P.pitches || '') + (['K', 'KL', 'KS', 'BB', 'IBB'].includes(P.result) ? '' : 'X');
            }
            if (P.mode === 'new' && P.kind === 'pa') {
              // 投球の記録（B/S/F）。打球が前に飛んだ・死球のときは最後の1球を X として数える
              data.pitches = (pitchDraft[g.id] || '') + (['K', 'KL', 'KS', 'BB', 'IBB'].includes(P.result) ? '' : 'X');
              pitchDraft[g.id] = '';
            }
            return save(data);
          },
          editRow: (el) => {
            const p = plays.find((x) => x.id === el.dataset.id);
            if (!p) return;
            if (p.kind === 'sub') return H().editSub(g, R, p);
            if (p.kind === 'end') {
              if (A.confirm('「この回を終了」の記録を取り消しますか？')) A.remove('plays', p.id, '取り消しました').then(() => A.render());
              return;
            }
            P = { mode: 'edit', gameId: g.id, playId: p.id, kind: p.kind, result: p.result, runners: E.parseJson(p.runners, {}) || {}, rbi: p.rbi || '', note: p.note || '', fielders: String(p.fielders || '').split('-').filter(Boolean), pitches: String(p.pitches || '').replace(/X$/, ''), pitches0: p.pitches || '', hx: p.hit_x || '', hy: p.hit_y || '', bbt: p.bb_type || '', bbp: p.bb_power || '', errt: p.err_type || '' };
            // 結果に合わない守備の記録（例：見逃し三振なのに 1-3）は、開いた時点で外す（保存すると直る）
            if (P.kind === 'pa' && ['K', 'KL'].includes(P.result) && !K_FIELDERS.includes(P.fielders.join('-'))) P.fielders = [];
            else if (P.kind === 'pa' && !FIELD_MODE[P.result] && !['K', 'KL'].includes(P.result)) P.fielders = [];
            window.scrollTo(0, 0);
            A.render();
          },
          delPlay: async () => {
            if (!A.confirm('このプレーを削除しますか？後の状況は自動で再計算されます')) return;
            await A.remove('plays', P.playId, '削除しました');
            P = null;
            A.render();
          },
          insertBefore: () => { P = { mode: 'insert', gameId: g.id, beforeId: P.playId, playId: P.playId, kind: 'pa', result: '', runners: {}, rbi: '', note: '', fielders: [], pickResult: true }; rr(); },
          pkind: (el) => {
            if (el.dataset.v === 'sub' || el.dataset.v === 'def') {
              const before = P.beforeId;
              P = null;
              A.render();
              return H().defenseSheet(g, R, { at: before });
            }
            P.kind = el.dataset.v; P.result = ''; P.runners = {}; P.fielders = []; P.pickResult = true; rr(); },
          pres: (el) => { setResult(el.dataset.v); rr(); },
          runnerTap: (el) => runnerSheet(g, R, cur, Number(el.dataset.b), save),
          gameEnd: () => A.finalSheet(g, () => A.go(`#/game/${g.id}`)),
          wp: () => wpSheet(g, cur, save),
          sub: () => H().defenseSheet(g, R, {}),
          def: () => H().defenseSheet(g, R, {}),
          defchk: (el) => H().defenseSheet(g, R, { side: el.dataset.v, focus: 'field' }),
          defok: async (el) => {
            const cur0 = E.parseJson(g.score_ack, []) || [];
            await A.update('games', g.id, { score_ack: JSON.stringify([...new Set([...cur0, el.dataset.k])]) }, '守備位置を確認しました');
            A.render();
          },
          endHalf: () => { if (A.confirm(`${cur.inning}回${HALF[cur.half]}を終了します（コールド・時間切れなど）`)) save({ kind: 'end', result: 'half' }, 'この回を終了しました'); },
          undo: async () => {
            const last = plays[plays.length - 1];
            if (!last || !A.confirm(`直前の記録「${last.kind === 'pa' ? E.shortLabel(last) : last.kind === 'sub' ? '交代' : last.kind === 'end' ? '回の終了' : E.shortLabel(last)}」を取り消しますか？`)) return;
            await A.remove('plays', last.id, '取り消しました');
            A.render();
          },
          draw: async () => {
            if (R.totals.top.R !== R.totals.bottom.R) return A.toast('同点のときだけ、引き分けで終了できます', true);
            if (!A.confirm(`${R.totals.top.R} - ${R.totals.bottom.R} の引き分けで試合を終了しますか？（試合詳細の「記録中に戻す」で再開できます）`)) return;
            await A.update('games', g.id, { status: 'final' }, '引き分けで試合を終了しました');
            A.go(`#/game/${g.id}`);
          },
          tbOn: async (el) => { const a0 = (E.parseJson(g.score_ack, []) || []).filter((k) => !/^tb:/.test(k)); await A.update('games', g.id, { score_ack: JSON.stringify([...a0, `tb:${el.dataset.k}`]) }, `${el.dataset.k}回からタイブレーク（無死一・二塁）`); A.render(); },
          tbOff: async () => { const a0 = (E.parseJson(g.score_ack, []) || []).filter((k) => !/^tb:/.test(k)); await A.update('games', g.id, { score_ack: JSON.stringify(a0) }, 'タイブレークを取り消しました'); A.render(); },
          tbNo: async () => { const a0 = E.parseJson(g.score_ack, []) || []; await A.update('games', g.id, { score_ack: JSON.stringify([...new Set([...a0, `tbno:${cur.inning}`])]) }, '通常の延長で続けます'); A.render(); },
          ura: async (el) => {
            const cur0 = E.parseJson(g.score_ack, []) || [];
            await A.update('games', g.id, { score_ack: JSON.stringify([...new Set([...cur0, `ura:${el.dataset.k}`])]) }, `${el.dataset.k}回ウラを行います`);
            A.render();
          },
          setPit: async (el) => { if (el.value) await setPitcher(el.value); },
          addPit: async () => {
            const name = document.getElementById('npitN').value.trim(), no = document.getElementById('npitNo').value.trim();
            if (!name) return A.toast('氏名を入力してください', true);
            const pid = A.uid();
            const ops = [{ op: 'create', table: 'players', id: pid, data: { team_id: fieldTeamId, name, active: '1', positions: 'P' } }];
            if (no) ops.push({ op: 'create', table: 'player_numbers', data: { player_id: pid, number: no, start_date: '' } });
            await A.batch(ops, `${name}を追加しました`);
            await setPitcher(pid);
          },
          final: async () => { await A.update('games', g.id, { status: 'final' }, '試合終了にしました'); A.go(`#/game/${g.id}`); },
          vsync: async (el) => { if (!el.checked) return; await A.update('games', g.id, { video_sync: '1', video_start: g.video_start || new Date().toISOString() }, '動画編集にも使用します。経過時間を数え始めました'); A.render(); },
          vmemo: () => vMemoSheet(g),
        },
        after(root) {
          if (g.locked === '1') root.insertAdjacentHTML('afterbegin', A.lockedBanner(g));
          if (vTimer) { clearInterval(vTimer); vTimer = null; }
          if (root.querySelector('.vclock')) vTimer = setInterval(() => { const el = document.querySelector('.vclock'); if (!el) { clearInterval(vTimer); vTimer = null; return; } const t0 = el.dataset.start; if (t0) el.textContent = hms((Date.now() - new Date(t0).getTime()) / 1000); }, 1000);
          const playQ = A.route().q.get('play');
          if (playQ) {
            history.replaceState(null, '', `#/score/${g.id}`);
            const rowEl = root.querySelector(`[data-act=editRow][data-id="${playQ}"]`);
            if (rowEl) setTimeout(() => rowEl.click(), 0);
          }
          if (subQ) {
            const sp = plays.find((x) => x.id === subQ && x.kind === 'sub');
            history.replaceState(null, '', `#/score/${g.id}`);
            if (sp) H().editSub(g, R, sp);
          }
          // 打球地点：タップで置き、ドラッグで動かす（離したときに守備位置の方向も自動で入れる）
          const svg = root.querySelector('#spray');
          if (!svg || !P || !P.edH) return;
          const mark = svg.querySelector('#hmark');
          let drag = false;
          const pt = (ev) => {
            const r = svg.getBoundingClientRect();
            const x = Math.max(-20, Math.min(320, -20 + ((ev.clientX - r.left) / r.width) * 340));
            const y = Math.max(0, Math.min(262, ((ev.clientY - r.top) / r.height) * 262));
            return [x, y];
          };
          const put = ([x, y]) => {
            mark.style.display = '';
            mark.querySelectorAll('circle').forEach((c) => { c.setAttribute('cx', x); c.setAttribute('cy', y); });
            P.hx = (x / 300).toFixed(3); P.hy = (y / 262).toFixed(3);
          };
          svg.addEventListener('pointerdown', (ev) => { drag = true; svg.setPointerCapture(ev.pointerId); put(pt(ev)); ev.preventDefault(); });
          svg.addEventListener('pointermove', (ev) => { if (drag) { put(pt(ev)); ev.preventDefault(); } });
          const end = () => {
            if (!drag) return;
            drag = false;
            const md = FIELD_MODE[P.result];
            if (md && !P.fielders.length) { const no = nearestPos(Number(P.hx) * 300, Number(P.hy) * 262); if (no) P.fielders = [String(no)]; }
            rr();
          };
          svg.addEventListener('pointerup', end);
          svg.addEventListener('pointercancel', end);
        },
      };
    },
  };

  function resultGrid(sel, act = 'res') {
    return GROUPS.map((gr) => `<div class="rg"><div class="rg-h r-t-${gr.key}">${gr.label}</div><div class="rg-b">${gr.codes.map((c) => `<button class="rb r-${['K', 'KL', 'KS'].includes(c) ? 'so' : gr.key} ${sel === c ? 'on' : ''}" data-act="${act}" data-v="${c}"${LABEL[c].length > 7 ? ' style="font-size:12px;line-height:1.25"' : ''}>${LABEL[c]}</button>`).join('')}</div></div>`).join('');
  }

  function entryHtml(g, R, base, batter, editRow) {
    const isRunner = P.kind === 'runner';
    const title = P.mode === 'edit' ? `修正：${base.inning}回${HALF[base.half]} ${base.outs}アウト` : P.mode === 'insert' ? `この前に挿入：${base.inning}回${HALF[base.half]}` : `${base.inning}回${HALF[base.half]} ${base.outs}アウト`;
    let h = `<div class="card entry">
      <div class="row"><b>${title}</b><span class="sp"></span><button class="ghost sm" data-act="cancel">やめる</button></div>`;
    if (P.mode === 'insert') h += `<div class="seg" style="margin:6px 0"><button class="${!isRunner ? 'on' : ''}" data-act="pkind" data-v="pa">打席</button><button class="${isRunner ? 'on' : ''}" data-act="pkind" data-v="runner">走者のプレー</button><button data-act="pkind" data-v="sub">選手交代</button></div>`;
    if (!isRunner) h += `<div class="small muted">打者　<b class="ink">${esc(base.slot)}番 ${esc(pn(g, batter.player_id))}</b></div>`;

    // ① 結果
    if (!P.result || P.pickResult) {
      h += `<div class="step-h"><span class="sn">1</span>${isRunner ? '走者のプレー' : '打席結果'}を選ぶ</div>`;
      h += isRunner ? `<div class="rg-b">${Object.entries(E.RUNNER_EVENTS).map(([k, v]) => `<button class="rb r-${clsOf(k, 'runner')} ${P.result === k ? 'on' : ''}" data-act="pres" data-v="${k}">${v.label}</button>`).join('')}</div>` : resultGrid(P.result, 'pres');
      return h + '</div>';
    }
    const fake = { kind: P.kind, result: P.result, fielders: P.fielders.join('-'), runners: JSON.stringify(P.runners || {}), err_type: P.errt || '' };
    h += `<div class="res-now r-${clsOf(P.result, P.kind)}"><span>${esc(E.shortLabel(fake) || LABEL[P.result] || '')}</span><button class="sm" data-act="changeRes">結果を変える</button></div>`;

    const edit = P.mode !== 'new';
    let step = 2;
    // 修正・挿入のときは、カウント（投球）も確認・修正できる
    if (edit && !isRunner) {
      const c = countHtml(P.pitches);
      h += `<div class="step-h"><span class="sn">${step++}</span>カウント<span class="small muted">（${P.pitches ? `${P.pitches.length}球` : '記録なし'}・省略可）</span></div>
        <div class="cntrow">${c.html}<span class="sp"></span>${P.pitches ? '<button class="ghost sm" data-act="ePitchUndo">1球戻す</button><button class="ghost sm" data-act="ePitchClr">消す</button>' : ''}</div>
        <div class="pbtn p4"><button class="pb-b" data-act="ePitch" data-v="B">ボール</button><button class="pb-s" data-act="ePitch" data-v="C">見逃し<small>ストライク</small></button><button class="pb-w" data-act="ePitch" data-v="S">空振り<small>ストライク</small></button><button class="pb-f" data-act="ePitch" data-v="F">ファウル</button></div>
        ${P.pitches ? `<div class="pseq">${[...P.pitches].map((x) => `<span class="ps ps-${x}">${{ B: 'ボ', C: '見', S: '空', F: 'フ' }[x] || x}</span>`).join('')}</div>` : ''}
        <div class="tiny muted">結果の1球（打球・死球）は入れなくてかまいません。保存のときに自動で数えます。</div>`;
    }
    // ② 守備
    const mode = !isRunner && FIELD_MODE[P.result];
    let fldLater = '';
    if (mode) {
      const hx = P.hx !== '' && P.hx != null ? Number(P.hx) * 300 : null, hy = P.hy !== '' && P.hy != null ? Number(P.hy) * 262 : null;
      // 図は「記録する」を押してからタップできる（スクロール中にさわって入力されないように）。「保存する」で確定
      const lockBar = (ed, what, val, onAct, offAct, clearAct, hasVal) => ed
        ? `<div class="lockbar on"><span class="small">${what}をタップしてください</span><span class="sp"></span>${hasVal ? `<button class="ghost sm" data-act="${clearAct}">やり直す</button>` : ''}<button class="primary sm" data-act="${offAct}">保存する</button></div>`
        : `<div class="lockbar"><span class="small">${val ? `<b>${esc(val)}</b>` : '<span class="muted">未入力</span>'}</span><span class="sp"></span><button class="sm" data-act="${onAct}">${val ? '直す' : '記録する'}</button></div>`;
      const locH = (n) => `<div class="step-h"><span class="sn">${n}</span>打球が飛んだ地点<span class="small muted">（省略可・印はドラッグで動かせます）</span></div>
        ${lockBar(P.edH, '打球が飛んだ地点', hx != null ? '地点あり' : '', 'edH', 'svH', 'hclear', hx != null)}
        <div class="lockbox ${P.edH ? 'editing' : 'locked'}"><svg class="field spray" id="spray" viewBox="${A.SPRAY_VB}">${A.sprayBase(`<g id="hmark" ${hx == null ? 'style="display:none"' : ''}><circle cx="${hx || 0}" cy="${hy || 0}" r="9" class="hm"></circle><circle cx="${hx || 0}" cy="${hy || 0}" r="3" class="hm2"></circle></g>`)}</svg></div>`;
      const fVal = P.fielders.length ? P.fielders.map((x) => E.FIELD[x]).join(' → ') : '';
      const fldH = `${lockBar(P.edF, '守備位置', fVal, 'edF', 'svF', 'fclear', P.fielders.length)}<div class="lockbox ${P.edF ? 'editing' : 'locked'}">${fieldSvg(P.fielders, mode)}</div>`;
      if (edit) {
        // 修正のときは、守備の動きをランナーの動きのあとで確認・修正する
        h += locH(step++);
        fldLater = `<span class="sn">#</span>守備の動き<span class="small muted">（${FIELD_HINT[mode]}）</span></div>${fldH}`;
      } else if (mode === 'dir') {
        // 安打は地点をタップすると方向も自動で入る。方向（守備位置）は必要なときだけ開く
        h += locH(step++);
        h += `<details class="fsec" ${P.edF ? 'open' : ''}><summary><b>打球の方向（守備位置）</b><span class="fsum">${P.fielders.length ? esc(P.fielders.map((x) => E.FIELD[x]).join('-')) : '地点から自動'}</span></summary>${fldH}</details>`;
      } else {
        h += `<div class="step-h"><span class="sn">${step++}</span>${FIELD_HINT[mode]}</div>${fldH}`;
        h += locH(step++);
      }
      h += `<div class="step-h"><span class="sn">${step++}</span>打球の種類・強さ<span class="small muted">（省略可）</span></div>
        <div class="chips bbc">${BB_TYPES.map(([k, l]) => `<button class="${P.bbt === k ? 'on' : ''}" data-act="bbt" data-v="${k}">${l}</button>`).join('')}</div>
        <div class="chips bbc" style="margin-top:4px">${BB_POWER.map(([k, l]) => `<button class="${P.bbp === k ? 'on' : ''}" data-act="bbp" data-v="${k}">強さ：${l}</button>`).join('')}</div>
        ${P.result === 'E' ? `<div class="small" style="margin-top:6px">失策の種類</div><div class="chips bbc">${ERR_TYPES.map((k) => `<button class="${P.errt === k ? 'on' : ''}" data-act="errt" data-v="${k}">${k}</button>`).join('')}</div>
          ${P.fielders.length >= 2 ? (() => { const auto = P.errt === '捕球' ? P.fielders.length - 1 : P.errt === '送球' ? P.fielders.length - 2 : 0; const ef = P.runners.EF && P.fielders.lastIndexOf(String(P.runners.EF)) >= 0 ? P.fielders.lastIndexOf(String(P.runners.EF)) : auto; return `<div class="small" style="margin-top:6px">失策した選手<span class="muted">（例：5-3で一塁手が捕れなかった → 3）</span></div><div class="chips bbc">${P.fielders.map((f, i) => `<button class="${ef === i ? 'on' : ''}" data-act="errf" data-v="${f}">${E.FIELD[f]}（${f}）</button>`).join('')}</div><div class="tiny muted">記録：${P.fielders.map((f, i) => (i === ef ? f + 'E' : f)).join('-')}　失策は${E.FIELD[P.fielders[ef]]}につきます${ef > 0 ? '。送球した選手には補殺がつきます' : ''}</div>`; })() : ''}` : ''}`;
    }

    // 修正・挿入の走者のプレー：次の打席の何球目で起きたか
    if (isRunner && P.mode !== 'new') {
      const plays = A.S.plays.filter((x) => x.game_id === g.id && !x.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
      const idx = P.mode === 'insert' ? plays.findIndex((x) => x.id === P.beforeId) : plays.findIndex((x) => x.id === P.playId) + 1;
      const np = plays.slice(Math.max(0, idx)).find((x) => x.kind === 'pa');
      const seqP = np ? String(np.pitches || '').replace(/[^BCSF]/g, '') : '';
      const L = { B: 'ボール', C: '見逃し', S: '空振り', F: 'ファウル' };
      const cur = String(P.runners.AP || '');
      const nums = seqP.length ? [...seqP].map((c, i) => [String(i + 1), `${i + 1}球目 ${L[c]}`]) : ['1', '2', '3', '4', '5', '6'].map((n) => [n, `${n}球目`]);
      h += `<div class="mv"><div class="mv-who">何球目のプレーか<span class="small muted">（${seqP.length ? `次の打席の投球：${[...seqP].map((c) => L[c].slice(0, 1)).join('・')}。その球の結果が、このプレーの球です` : '次の打席に投球の記録がありません'}）</span></div>
        <div class="chips">${nums.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" data-act="apSel" data-v="${v}">${l}</button>`).join('')}<button class="${cur ? '' : 'on'}" data-act="apSel" data-v="">記録しない</button></div></div>`;
    }
    // ランナー
    const dest = destinations(base, P);
    const after = afterState(base, dest);
    const movers = [...['3', '2', '1'].filter((b) => base.bases[b]), ...(!isRunner ? ['B'] : [])];
    h += `<div class="step-h"><span class="sn">${step}</span>ランナーの動き<span class="small muted">（よくある動きを選択済み・違えばタップ）</span></div>`;
    if (!movers.length) h += '<div class="small muted">走者はいません</div>';
    for (const b of movers) {
      const who = b === 'B' ? `打者 ${pn(g, batter.player_id)}` : `${b}塁 ${pn(g, base.bases[b].player_id)}`;
      const choices = b === 'B'
        ? [['O', 'アウト', 'out'], ['1', '一塁', 'adv'], ['2', '二塁', 'adv'], ['3', '三塁', 'adv'], ['H', '生還', 'home'], ...(['1B', '2B', '3B', 'E', 'FC', 'BB', 'HBP', 'IBB'].includes(P.result) ? [['OX', '進塁してアウト', 'out']] : [])]
        : [['-', 'そのまま', 'stay'], ...['1', '2', '3'].filter((x) => Number(x) > Number(b)).map((x) => [x, `${x}塁へ`, 'adv']), ['H', '生還', 'home'], ['O', 'アウト', 'out']];
      h += `<div class="mv"><div class="mv-who">${esc(who)}</div><div class="mv-b">${choices.map(([v, l, c]) => `<button class="d-${c} ${dest[b] === v ? 'on' : ''}" data-act="dest" data-b="${b}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    }
    // 安打と同じプレーで起きた失策（例：右安のあと右翼手がはじいて打者が二塁へ）
    // （以前の形式で記録した失策があるときだけ表示。新しい失策は下の「同じプレーで起きた失策」で）
    if (!isRunner && ['1B', '2B', '3B'].includes(P.result) && P.runners.X === 'E') {
      const on = P.runners.X === 'E';
      h += `<div class="mv"><div class="mv-who">同じプレーでの失策<span class="small muted">（安打のあとにエラーで進塁したとき）</span></div><div class="chips"><button class="${on ? '' : 'on'}" data-act="hitE" data-v="">なし</button><button class="${on ? 'on' : ''}" data-act="hitE" data-v="E">失策あり</button></div>
        ${on ? `<div class="small" style="margin-top:6px">失策した選手</div><div class="chips bbc">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((f) => `<button class="${String(P.runners.XE || '') === f ? 'on' : ''}" data-act="hitEF" data-v="${f}">${E.FIELD[f]}</button>`).join('')}</div>
          <div class="small" style="margin-top:6px">失策の種類</div><div class="chips bbc">${ERR_TYPES.map((k) => `<button class="${P.runners.XT === k ? 'on' : ''}" data-act="hitET" data-v="${k}">${k}</button>`).join('')}</div>
          <div class="tiny muted" style="margin-top:4px">失策で進んだ分は、上の「ランナーの動き」（打者も）で先の塁にしてください。打者には安打、選んだ選手には失策がつきます。失策で還った点は打点・自責点になりません。</div>` : ''}</div>`;
    }
    // 同じプレーで起きたほかの失策（どの結果・走者のプレーでも、複数可）
    if (!Array.isArray(P.runners.EX)) P.runners.EX = [];
    h += exHtml(P.runners.EX);
    // 四球・三振と同時に起きた暴投・捕逸（走者がいるとき）
    if (!isRunner && ['BB', 'K', 'KL'].includes(P.result) && ['1', '2', '3'].some((b) => base.bases[b])) {
      P._base = base;
      h += `<div class="mv"><div class="mv-who">同時に起きたこと<span class="small muted">（その1球が暴投・捕逸だったとき）</span></div><div class="chips">${[['', 'なし'], ['WP', '暴投'], ['PB', '捕逸']].map(([v, l]) => `<button class="${(P.runners.X || '') === v ? 'on' : ''}" data-act="xtra" data-v="${v}">${l}</button>`).join('')}</div>
        ${P.runners.X ? '<div class="tiny muted" style="margin-top:4px">走者を1つ先の塁へ動かしました。違うときは上の「ランナーの動き」で直してください。暴投・捕逸で還った点は打点になりません（捕逸のときは自責点にもなりません）。</div>' : ''}</div>`;
    }
    // 三振で打者アウトのとき：アウトの取り方（捕手が落球して送球アウトにしたか）
    if (!isRunner && ['K', 'KL'].includes(P.result) && dest.B === 'O') {
      const cur = P.fielders.join('-');
      h += `<div class="mv"><div class="mv-who">アウトの取り方</div><div class="chips">${K_OUTS.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" data-act="kout" data-v="${v}">${l}</button>`).join('')}</div></div>`;
    }
    if (fldLater) h += `<div class="step-h">${fldLater.replace('<span class="sn">#</span>', `<span class="sn">${step + 1}</span>`)}`;
    const outsAfter = Math.min(3, base.outs + after.outs);
    // 3アウト目のプレーの得点：打者の一塁到達前のアウト・封殺なら無効、それ以外はタイムプレー（先にホームインなら有効）
    let tpHtml = '';
    let runsValid = after.runs;
    if (base.outs + after.outs >= 3 && after.runs) {
      const batterRuns = !isRunner && !['K', 'KL', 'KS'].includes(P.result);
      const forced = (b) => batterRuns && ['1', '2', '3'].slice(0, Number(b) - 1).every((x) => base.bases[x]);
      const voidOut = (!isRunner && dest.B === 'O') || ['1', '2', '3'].some((b) => base.bases[b] && dest[b] === 'O' && forced(b));
      const tp = String(P.runners.TP || '');
      const count = tp === '1' ? true : tp === '0' ? false : !voidOut;
      runsValid = count ? after.runs : 0;
      tpHtml = `<div class="mv"><div class="mv-who">3アウト目のプレーの得点<span class="small muted">（${voidOut ? '打者の一塁到達前のアウト・封殺のため、ふつうは得点なし' : 'タイムプレー：アウトより先にホームインしていれば得点'}）</span></div>
        <div class="chips"><button class="${count ? 'on' : ''}" data-act="tp" data-v="1">得点を認める（先にホームイン）</button><button class="${count ? '' : 'on'}" data-act="tp" data-v="0">得点なし</button></div></div>`;
    }
    h += tpHtml;
    h += `<div class="after">${diamondSvg(g, after.nb, false, false)}
      <div><div class="after-t">記録すると</div>
      <div class="after-v"><span class="outs">${[0, 1, 2].map((i) => `<i class="${i < outsAfter ? 'on' : ''}"></i>`).join('')}</span> ${outsAfter}アウト${outsAfter >= 3 ? '（チェンジ）' : ''}</div>
      ${runsValid ? `<div class="after-runs">＋${runsValid}点</div>` : after.runs && outsAfter >= 3 ? '<div class="small st-no">3アウト目のプレーのため得点は入りません</div>' : ''}</div></div>`;
    if (!isRunner) {
      const def = E.RESULTS[P.result] || {};
      h += `<details class="more"><summary>打点・メモ</summary>
        <div class="row"><label class="small" style="flex:none">打点</label><input type="number" inputmode="numeric" data-chg="rbi" value="${esc(P.rbi)}" placeholder="自動（${def.norbi ? 0 : runsValid}）"></div>
        <input data-chg="note" value="${esc(P.note || '')}" placeholder="メモ（例：初球、エンドラン）" style="margin-top:6px"></details>`;
    }
    if (editRow && editRow.warnings.length) h += `<div class="small st-no iline">${A.icon('warn')}${editRow.warnings.map(esc).join(' / ')}</div>`;
    if (P.mode === 'edit') h += `<div class="row" style="margin-top:10px"><button class="sm" data-act="insertBefore">この前にプレーを挿入</button><span class="sp"></span><button class="sm danger" data-act="delPlay">このプレーを削除</button></div>`;
    h += `</div>
      <div class="commit-bar"><button data-act="cancel">やめる</button><button class="primary" data-act="commit">${P.mode === 'edit' ? '修正を保存' : '記録する'}</button></div>`;
    return h;
  }

  function logRow(g, row) {
    const p = row.play;
    let main = '', cls = '';
    if (p.kind === 'sub' && row.sub.dhEnd) { main = 'DH解除（打順外の枠をなくす）'; cls = 'sub'; } else if (p.kind === 'sub') { main = `交代（${esc(row.sub.type || '')}）${row.sub.slot === 'P' ? '打順外' : esc(row.sub.slot) + '番'} ${esc(pn(g, row.sub.from))} → <b>${esc(pn(g, row.sub.to))}</b>`; cls = 'sub'; }
    else if (p.kind === 'end') { main = row.endGame ? '試合終了' : 'この回を終了'; cls = 'sub'; }
    else if (p.kind === 'runner') { main = tagsOf(p); }
    else main = `<span class="who">${esc(row.batter.slot)} ${esc(pn(g, row.batter.player_id))}</span>${E.shortLabel(p) ? tagsOf(p) : `<span class="tagr r-${clsOf(p.result, 'pa')}">未選択</span>`}`;
    const extra = p.kind === 'pa' || p.kind === 'runner' ? `${row.runs ? `<span class="runs">${row.runs}点</span>` : ''}<span class="muted small">${row.outsAfter}死</span>${row.rbi ? `<span class="muted small">打点${row.rbi}</span>` : ''}` : '';
    return `<div class="lr ${cls} ${row.warnings.length ? 'warn' : ''}" data-act="editRow" data-id="${esc(p.id)}" role="button">
      <div class="lr-m">${main}</div><div class="lr-x">${extra}</div>
      ${p.note ? `<div class="small muted lr-note">${esc(p.note)}</div>` : ''}
      ${row.warnings.length ? `<div class="small st-no lr-note iline">${A.icon('warn')}${row.warnings.map(esc).join(' / ')}</div>` : ''}
    </div>`;
  }

  // 暴投・捕逸・ボーク：走者ごとに、そのまま／進塁／生還／アウトを選ぶ（初期値は全員1つ進塁）
  function wpSheet(g, cur, save) {
    const occ = ['3', '2', '1'].filter((b) => cur.bases[b]);
    let kind = 'WP';
    const dest = {};
    for (const b of occ) dest[b] = b === '3' ? 'H' : String(Number(b) + 1);
    const KINDS = [['WP', '暴投'], ['PB', '捕逸'], ['BK', 'ボーク'], ['POE', '牽制悪送球（1E）']];
    const opts = (b) => [['-', 'そのまま'], ...['2', '3'].filter((x) => Number(x) > Number(b)).map((x) => [x, `${x}塁へ`]), ['H', '生還'], ['O', 'アウト']];
    const check = () => {
      const land = {};
      for (const b of occ) { const d = dest[b] === '-' ? b : dest[b]; if (d !== 'H' && d !== 'O') land[d] = (land[d] || 0) + 1; }
      const dup = Object.keys(land).filter((d) => land[d] > 1);
      return dup.length ? `${dup.join('・')}塁に走者が重なっています。前の走者を先に進めてください` : '';
    };
    const draw = () => {
      const err = check();
      const body = A.sheet(`<h2>暴投・捕逸・ボーク・牽制悪送球</h2>
        <div class="chips">${KINDS.map(([k, l]) => `<button class="${kind === k ? 'on' : ''}" data-act="wk" data-v="${k}">${l}</button>`).join('')}</div>
        <div class="small muted" style="margin:6px 0">走者ごとに、どこまで進んだかを選んでください。</div>
        ${occ.map((b) => `<div class="wprow"><div class="small"><b>${b}塁走者</b>　${esc(pn(g, cur.bases[b].player_id))}</div>
          <div class="chips">${opts(b).map(([v, l]) => `<button class="${dest[b] === v ? 'on' : ''} ${v === 'O' ? 'out' : v === 'H' ? 'home' : ''}" data-act="wd" data-b="${b}" data-v="${v}">${l}</button>`).join('')}</div></div>`).join('')}
        ${err ? `<div class="small st-no" style="margin-top:6px">${esc(err)}</div>` : ''}
        <div class="actions"><button data-act="close">閉じる</button><button class="primary" data-act="wok" ${err || occ.every((b) => dest[b] === '-') ? 'disabled' : ''}>記録する</button></div>`, {
        close: A.closeSheet,
        wk: (el) => { kind = el.dataset.v; draw(); },
        wd: (el) => { dest[el.dataset.b] = el.dataset.v; draw(); },
        wok: () => {
          A.closeSheet();
          const label = KINDS.find((k) => k[0] === kind)[1];
          const moved = occ.filter((b) => dest[b] !== '-').length;
          save({ kind: 'runner', result: kind, runners: JSON.stringify(dest), fielders: '' }, `${label}：${moved}人の走者を記録しました`);
        },
      });
      return body;
    };
    draw();
  }

  // 走者をタップしたときの操作
  function runnerSheet(g, R, cur, b, save) {
    const r = cur.bases[b];
    if (!r) return;
    const next = b === 3 ? 'H' : String(b + 1);
    const nextFree = next === 'H' || !cur.bases[next];
    const nm = pn(g, r.player_id);
    // 同時に起きた失策（例：盗塁の送球がそれて三塁へ）。先に「＋失策を追加」で入れてから、プレーを押す
    const errs = [];
    const rec = (result, runners, msg) => {
      const ex = errs.filter((x) => x.f).map((x) => ({ f: x.f, t: x.t || '' }));
      A.closeSheet();
      save({ kind: 'runner', result, runners: JSON.stringify(ex.length ? { ...runners, EX: ex } : runners), fielders: '' }, msg + (ex.length ? `（失策${ex.length}）` : ''));
    };
    const draw = () => `<h2>${b}塁走者：${esc(nm)}</h2>
      <div class="rs">
        <button class="d-adv" data-act="sb" ${nextFree ? '' : 'disabled'}>盗塁成功<small>${next === 'H' ? '本盗' : next + '塁へ'}</small></button>
        <button class="d-out" data-act="cs">盗塁死<small>アウト</small></button>
        <button class="d-out" data-act="po">牽制死<small>アウト</small></button>
        <button class="d-adv" data-act="poe" ${nextFree ? '' : 'disabled'}>牽制悪送球<small>1E・${next === 'H' ? '生還' : next + '塁へ'}</small></button>
        <button class="d-adv" data-act="adv" ${nextFree ? '' : 'disabled'}>進塁<small>暴投・捕逸・ボーク等</small></button>
        ${b === 3 ? '<button class="d-home" data-act="home">生還<small>暴投・捕逸等で</small></button>' : ''}
        <button class="d-out" data-act="out">走塁死<small>飛び出し等</small></button>
        <button data-act="pr">代走を出す<small>選手交代</small></button>
      </div>
      ${exHtml(errs, '同時に起きた失策')}
      <div class="tiny muted">失策で走者がさらに進んだときは、記録したあとにプレーを押して「ランナーの動き」で直せます。</div>`;
    const re = () => { document.getElementById('sheet-body').innerHTML = draw(); };
    A.sheet(draw(), {
      close: A.closeSheet,
      ...exOn(() => errs, re),
      sb: () => rec('SB', { [b]: next }, `${nm}：盗塁成功`),
      cs: () => rec('CS', { [b]: 'O' }, `${nm}：盗塁死`),
      po: () => rec('PO', { [b]: 'O' }, `${nm}：牽制死`),
      poe: () => rec('POE', { [b]: next }, `${nm}：牽制悪送球で進塁（投手の失策）`),
      adv: () => rec('ADV', { [b]: next }, `${nm}：進塁`),
      home: () => rec('ADV', { [b]: 'H' }, `${nm}：生還`),
      out: () => rec('ADV', { [b]: 'O' }, `${nm}：走塁死`),
      pr: () => { A.closeSheet(); H().subSheet(g, R, null, (data) => save(data, '代走を記録しました'), { sub_type: '代走', sub_slot: r.slot, side: cur.half }); },
    });
  }

  // ---------- スコアの確認（試合の経過）：試合終了後に、回ごとの打席の流れを見る ----------
  const miniBases = (b) => `<svg class="mbase" viewBox="0 -2 30 24" aria-hidden="true">${[[1, 22, 11], [2, 15, 4], [3, 8, 11]].map(([k, x, y]) => `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})" class="${b && b[k] ? 'on' : ''}"/>`).join('')}</svg>`;
  const BASE_JP = { 1: '一', 2: '二', 3: '三' };
  const pitchText = (s) => {
    if (!s) return '';
    let b = 0, k = 0;
    for (const c of s.replace(/X$/, '')) { if (c === 'B') b++; else if (c === 'C' || c === 'S') k++; else if (c === 'F' && k < 2) k++; }
    return `${s.length}球（${Math.min(b, 3)}B-${Math.min(k, 2)}S）`;
  };
  A.views.gamelog = {
    tab: 'games',
    render(r) {
      const g = A.G[r.args[0]];
      if (!g) return '<div class="card">試合が見つかりません</div>';
      const back = `<div class="row"><a class="small" href="#/game/${esc(g.id)}">‹ 試合詳細</a></div>`;
      if (g.status !== 'final') return `${back}<div class="card">スコアの確認は、試合終了にしたあとに見られます。</div>`;
      const entries = A.S.lineup_entries.filter((x) => x.game_id === g.id);
      const plays = A.S.plays.filter((p) => p.game_id === g.id && !p.deleted_at).sort((a, b) => Number(a.seq) - Number(b.seq));
      const R = E.replay(g, entries, plays);
      const s = A.gameLine(g);
      const sideTeam = H().sideTeam;
      const teamOf = (half) => A.teamName(sideTeam(g, half));
      // 回ごとにまとめる
      const halves = [];
      for (const row of R.rows) {
        const k = `${row.inning}:${row.half}`;
        let h = halves[halves.length - 1];
        if (!h || h.k !== k) halves.push((h = { k, inning: row.inning, half: row.half, rows: [] }));
        h.rows.push(row);
      }
      const hlPlay = r.q.get('play') || '';
      const runnerNames = (row) => row.scorers.filter(Boolean).map((x) => pn(g, x.player_id)).join('・');
      const line = (row) => {
        const p = row.play;
        if (p.kind === 'sub') {
          const sb = row.sub || {};
          const what = sb.dhEnd ? 'DH解除（打順外の枠をなくす）' : sb.from === sb.to ? `${esc(pn(g, sb.to))} → ${esc(E.POS_LABEL[sb.position] || sb.position || '')}` : `${sb.slot === 'P' ? '打順外' : esc(sb.slot) + '番'} ${esc(pn(g, sb.from))} → <b>${esc(pn(g, sb.to))}</b>${sb.position ? `（${esc(E.POS_LABEL[sb.position] || sb.position)}）` : ''}`;
          return `<div class="glr sub"><span class="glk">交代</span><div class="glm"><span class="tiny muted">${esc(teamOf(sb.side))}・${esc(sb.type || '')}</span><div>${what}</div></div></div>`;
        }
        if (p.kind === 'end') return `<div class="glr sub"><span class="glk">終了</span><div class="glm">${row.endGame ? '試合終了' : 'この回を終了'}</div></div>`;
        const label = tagsOf(p);
        const who = p.kind === 'pa' ? `<b>${esc(row.batter.slot)}番 ${esc(pn(g, row.batter.player_id))}</b>` : '<span class="muted">走者のプレー</span>';
        const extra = [];
        if (p.kind === 'pa' && p.pitches) extra.push(pitchText(p.pitches));
        if (row.runs) extra.push(`<b class="st-no">${row.runs}点</b>（${esc(runnerNames(row))}）`);
        if (row.rbi) extra.push(`打点${row.rbi}`);
        if (p.note) extra.push(esc(p.note));
        const onb = [1, 2, 3].filter((b) => row.basesAfter && row.basesAfter[b]).map((b) => BASE_JP[b]).join('・');
        return `<div class="glr${row.play.id === hlPlay ? ' hl' : ''}" ${row.play.id === hlPlay ? 'id="glhl"' : ''}><span class="glk">${miniBases(row.basesBefore)}<i>${row.outsBefore}死</i></span><div class="glm"><div>${who} ${label}</div>${extra.length ? `<div class="small muted">${extra.join('　')}</div>` : ''}</div><span class="gla">${row.outsAfter >= 3 ? '<b>3死</b>' : `${row.outsAfter}死${onb ? `<br><span class="tiny">${onb}塁</span>` : ''}`}</span></div>`;
      };
      const lc = A.lineCells(g, R);
      const body = halves.map((h, i) => {
        const runs = h.rows.reduce((t, x) => t + (x.runs || 0), 0);
        const hits = h.rows.filter((x) => x.play.kind === 'pa' && ['1B', '2B', '3B', 'HR'].includes(x.play.result)).length;
        const sum = `${runs}点${hits ? `・${hits}安打` : ''}`;
        const head = `${h.inning}回${h.half === 'top' ? '表' : '裏'}　${esc(teamOf(h.half))}の攻撃`;
        const hasHl = hlPlay && h.rows.some((x) => x.play.id === hlPlay);
        return A.fsec(head, sum, `<div class="gl">${h.rows.map(line).join('')}</div>`, hlPlay ? hasHl : i === 0, `gl${i}`);
      }).join('');
      return {
        html: `${back}
          <h1>スコアの確認</h1>
          <div class="small muted">${esc(A.fmtDate(g.date, true))}　${esc(g.category || '')}　${esc(A.teamName(g.our_team_id))} ${s.our} - ${s.opp} ${esc(A.teamName(g.opp_team_id))}${s.res ? `（${s.res}）` : ''}</div>
          ${A.lineScoreHtml(g, R)}
          <div class="row" style="gap:6px;margin:6px 0"><span class="small muted">回ごとの打席の流れです。左の図は打席の前の走者とアウト数、右は打席のあとのアウト数と走者です。</span></div>
          <div class="actions"><button class="sm" data-act="glopen">すべて開く</button><button class="sm" data-act="glclose">すべて閉じる</button></div>
          <div class="card fcard">${body || '<div class="small muted">記録がありません</div>'}</div>
          <div class="small muted">記録を直すときは、試合詳細の「スコア入力・修正」から行います。</div>`,
        on: {
          glopen: () => document.querySelectorAll('#app details.fsec').forEach((d) => { d.open = true; }),
          glclose: () => document.querySelectorAll('#app details.fsec').forEach((d) => { d.open = false; }),
        },
        after() {
          const el = document.getElementById('glhl');
          if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 50);
        },
      };
    },
  };
})();
