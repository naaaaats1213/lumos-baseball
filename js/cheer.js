// LUMOS：応援（無料の応援・コメント・公開/非公開）と応援pt（ptの残高と期限・お店での販売と利用・管理）
// 応援ptは、サーバーの設定（app_settings の pt_enabled）が 'true' のときだけ使う。本番は確認が終わるまで使わない（デモだけ使う）
// ptは系列店で買う。系列店の飲食にだけ使え、現金には替えられない。期限は買った日から6か月（人に送っても延びない）
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  const chk = A.sbChk;
  const M = () => A.L.member || {};
  const fmt = (n) => Number(n || 0).toLocaleString('ja-JP');
  const day = (ts) => { if (!ts) return ''; const d = new Date(Date.parse(ts) + 9 * 3600e3); return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const dt = (ts) => { if (!ts) return ''; const d = new Date(Date.parse(ts) + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  const STEPS = Array.from({ length: 20 }, (_, i) => (i + 1) * 500); // 500〜10,000pt（500pt単位）
  const QUICK = [500, 1000, 2000, 3000, 5000, 10000];
  const MSG_MAX = 100;
  const ptOn = () => !!(A.X.pt && A.X.pt.enabled);
  A.ptOn = ptOn;
  const EV = { purchase: 'お店で購入', cheer_out: '応援で送った', cheer_in: '応援で受け取った', use: 'お店で使った', freeze: '利用停止', unfreeze: '利用停止を解除' };

  // ブラスバンド（ラッパ）のアイコン
  A.trumpet = (size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10.5h2.5"/><path d="M4.5 9v3"/><path d="M4.5 10.5H15l6-4.5v12l-6-4.5H8.5"/><path d="M8 10.5V14a1.6 1.6 0 0 0 3.2 0v-3.5"/><path d="M9.5 7.5v3M12 7.5v3M14.5 7.5v3"/></svg>`;

  // ---------- 読み込み（ホームを開くたび） ----------
  A.loadCheer = async () => {
    A.X.pt = null; A.X.inbox = [];
    if (!M().user_id || M().position_type === 'staff') return;
    try {
      const [pt, inbox] = await Promise.all([A.sb.rpc('my_pt'), A.sb.rpc('cheer_inbox')]);
      A.X.pt = chk(pt); A.X.inbox = chk(inbox) || [];
    } catch (e) { console.error(e); }
  };
  const unseen = () => (A.X.inbox || []).filter((c) => !c.seen && (c.to_kind === 'me' || M().is_team_leader)).length;

  // ---------- ホームに出す「応援」のまとまり ----------
  A.cheerHome = () => {
    if (!M().user_id || M().position_type === 'staff') return '';
    const pt = A.X.pt || { balance: 0 };
    const n = unseen();
    const left = ptOn()
      ? `<div class="small muted">応援pt</div><div class="title">${fmt(pt.balance)} pt</div>${pt.next_expiry ? `<div class="small muted">いちばん早い期限 ${day(pt.next_expiry)}</div>` : '<div class="small muted">系列店で買えます（500pt単位）</div>'}`
      : '<div class="small">チームや選手に、ひとことを添えて応援を送れます。</div>';
    return `<section class="lz-sec"><h2><span class="lz-trumpet">${A.trumpet(18)}</span>応援<a class="lz-more" href="#/cheers">届いた応援${ptOn() ? '・pt' : ''}</a></h2>
      ${n ? `<a class="card link lz-alert" href="#/cheers">応援が届きました（${n}件）</a>` : ''}
      <div class="card lz-row"><div>${left}</div>
        <a class="btn primary" href="#/cheer">${A.trumpet(18)} 応援する</a></div>
    </section>`;
  };

  // ---------- 応援する ----------
  A.views.cheer = {
    tab: 'home',
    render() {
      return {
        html: `<h1>応援する</h1>
        <p class="small muted">チームや選手に応援を送れます。ブラスバンドのマークを押すと、相手にお知らせが届きます。ひとこと（100文字まで）を添えられます。${ptOn() ? '応援ptを添えることもできます。' : ''}</p>
        <input type="search" id="cq" placeholder="チーム名・選手名で探す" autocomplete="off" aria-label="チーム名・選手名で探す">
        <div id="clist"><p class="muted small">読み込み中…</p></div>
        <section class="lz-sec"><h2><span class="lz-trumpet">${A.trumpet(18)}</span>みんなの応援（公開）</h2><div id="cpub" class="card"><p class="muted small">読み込み中…</p></div></section>
        ${ptOn() ? '<p class="small"><a href="#/pt-terms">応援ptの決まり</a></p>' : ''}`,
        after: async (root) => {
          drawPublic(root.querySelector('#cpub'));
          let T;
          try { T = chk(await A.sb.rpc('cheer_targets')) || { teams: [], players: [] }; } catch (e) { root.querySelector('#clist').innerHTML = `<div class="card st-no">${esc(A.jaError(e))}</div>`; return; }
          const q = new URLSearchParams((location.hash.split('?')[1]) || '');
          const norm = (x) => A.kanaNorm(String(x || '').normalize('NFKC').toLowerCase());
          const draw = () => {
            const k = norm(root.querySelector('#cq').value);
            const teams = T.teams.filter((t) => !k || norm(t.name).includes(k) || norm(t.short_name).includes(k));
            const pls = T.players.filter((p) => !k || norm(p.name).includes(k) || norm(p.kana).includes(k) || norm(p.team_name).includes(k));
            root.querySelector('#clist').innerHTML = `
              <h2>チーム</h2>${teams.map((t) => `<button class="block lz-target" data-t="${esc(t.id)}"><span>${esc(t.name)}</span><span class="lz-trumpet">${A.trumpet(20)}</span></button>`).join('') || '<div class="muted small">見つかりません</div>'}
              <h2>選手</h2>${pls.slice(0, 80).map((p) => `<button class="block lz-target" data-m="${esc(p.id)}"><span>${esc(p.name)}<span class="small muted">　${esc(p.team_name)}</span></span><span class="lz-trumpet">${A.trumpet(20)}</span></button>`).join('') || '<div class="muted small">見つかりません（選手名を非公開にしているチームの選手は出ません）</div>'}`;
            root.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => openCheer({ team: T.teams.find((t) => t.id === b.dataset.t) })));
            root.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => openCheer({ player: T.players.find((p) => p.id === b.dataset.m) })));
          };
          root.querySelector('#cq').oninput = draw;
          draw();
          if (q.get('t')) { const t = T.teams.find((x) => x.id === q.get('t')); if (t) openCheer({ team: t }); }
          if (q.get('m')) { const p = T.players.find((x) => x.id === q.get('m')); if (p) openCheer({ player: p }); }
        },
      };
    },
  };

  // 公開の応援の一覧（p_team を入れると、そのチームとチームの選手あてだけ）
  async function drawPublic(box, team) {
    if (!box) return;
    let rows = [];
    try { rows = chk(await A.sb.rpc('cheers_public', { p_team: team || null, p_limit: 30 })) || []; } catch (e) { box.innerHTML = `<div class="small st-no">${esc(A.jaError(e))}</div>`; return; }
    box.innerHTML = rows.map((c) => `<div class="lz-cheer-item lz-pub"><div class="small"><b>${esc(c.from_name ? `${c.from_name} さん` : '名前を出さない会員さん')}</b> → <b>${esc(c.to_name)}</b>${c.to_kind === 'player' ? `<span class="muted">（${esc(c.team_name)}）</span>` : ''}</div>
        ${c.message ? `<div class="lz-msg">${esc(c.message)}</div>` : '<div class="small muted">応援を送りました</div>'}
        <div class="lz-row small muted"><span>${esc(dt(c.created_at))}</span>${c.can_hide ? `<button type="button" class="sm ghost" data-hide="${esc(c.id)}">公開をやめる</button>` : ''}</div></div>`).join('')
      || '<div class="muted small">まだ公開の応援はありません。</div>';
    box.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = async () => {
      if (!A.confirm('この応援の公開をやめます（相手には届いたままです）。よろしいですか？')) return;
      try { chk(await A.sb.rpc('cheer_hide', { p_id: b.dataset.hide })); A.toast('公開をやめました'); drawPublic(box, team); } catch (x) { A.toast(A.jaError(x), true); }
    }));
  }
  A.drawPublicCheers = drawPublic;

  function openCheer(target) {
    const pt = A.X.pt || { balance: 0 };
    const name = target.team ? target.team.name : target.player.name;
    const sub = target.team ? `チームへの応援${ptOn() ? '（ptはチームの代表が管理します）' : ''}` : target.player.team_name;
    const pubOk = target.team ? true : target.player.public_ok !== false;
    let amount = 0;
    A.sheet(`<div class="lz-cheer">
      <div class="lz-cheer-to"><b>${esc(name)}</b><div class="small muted">${esc(sub)}</div></div>
      <label>ひとこと（任意・${MSG_MAX}文字まで）<textarea id="chMsg" rows="2" maxlength="${MSG_MAX}" placeholder="例：次の試合もがんばってください"></textarea></label>
      <div class="small muted lz-count"><span id="chCnt">0</span>/${MSG_MAX}</div>
      <div class="lz-radios">
        <label class="lz-radio"><input type="radio" name="chPub" value="0" checked><span><b>公開しない</b><span class="small muted">　相手${target.team ? '（チーム）' : ''}にだけ届きます</span></span></label>
        <label class="lz-radio${pubOk ? '' : ' lz-off'}"><input type="radio" name="chPub" value="1" ${pubOk ? '' : 'disabled'}><span><b>公開する</b><span class="small muted">　「みんなの応援」に出ます</span></span></label>
      </div>
      ${pubOk ? '' : '<div class="small muted">この選手のチームは選手名を非公開にしているので、応援は公開されません。</div>'}
      <label class="lz-check"><input type="checkbox" id="chAnon">名前を出さずに送る</label>
      <button type="button" class="lz-cheer-btn" id="chFree" aria-label="応援を送る">${A.trumpet(40)}</button>
      <div class="center"><b>押して応援${ptOn() ? '（無料）' : ''}</b></div>
      ${ptOn() ? `<h3>応援ptを添える（500pt単位）</h3>
      <div class="lz-chips">${QUICK.map((v) => `<button type="button" class="lz-chip" data-v="${v}">${fmt(v)}</button>`).join('')}</div>
      <label>そのほかのpt<select id="chSel">${A.opt('0', '選ぶ', '0')}${STEPS.map((v) => A.opt(String(v), `${fmt(v)} pt`, '')).join('')}</select></label>
      <div class="small muted">残り ${fmt(pt.balance)} pt${pt.next_expiry ? `（いちばん早い期限 ${day(pt.next_expiry)}）` : ''}。期限の早いptから使います。送ったptの期限は延びません。</div>
      <button class="primary block" id="chSend" disabled>ptを選んでください</button>
      <p class="small"><a href="#/pt-terms">応援ptの決まり</a>（現金への払い戻しはできません）</p>` : ''}
      <p id="chErr" class="small st-no"></p>
    </div>`);
    const send = document.getElementById('chSend'), err = document.getElementById('chErr'), sel = document.getElementById('chSel');
    const msgEl = document.getElementById('chMsg');
    msgEl.oninput = () => { document.getElementById('chCnt').textContent = String([...msgEl.value].length); };
    const setAmt = (v) => {
      if (!send) return;
      amount = v;
      document.querySelectorAll('.lz-chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.v) === v));
      if (!QUICK.includes(v)) sel.value = String(v); else sel.value = '0';
      send.disabled = !v; send.textContent = v ? `${fmt(v)} pt で応援する` : 'ptを選んでください';
      err.textContent = v > (pt.balance || 0) ? `ptが足りません（残り ${fmt(pt.balance)} pt）。系列店で買えます` : '';
    };
    document.querySelectorAll('.lz-chip').forEach((c) => (c.onclick = () => setAmt(amount === Number(c.dataset.v) ? 0 : Number(c.dataset.v))));
    if (sel) sel.onchange = () => setAmt(Number(sel.value));
    const go = async (v) => {
      err.textContent = '';
      if (v > (pt.balance || 0)) { err.textContent = `ptが足りません（残り ${fmt(pt.balance)} pt）。系列店で買えます`; return; }
      const msg = msgEl.value.trim();
      if ([...msg].length > MSG_MAX) { err.textContent = `ひとことは${MSG_MAX}文字までです`; return; }
      const pub = (document.querySelector('input[name="chPub"]:checked') || {}).value === '1';
      if (v && !A.confirm(`${name} に ${fmt(v)} pt の応援を送ります。送ったptは戻せません。よろしいですか？`)) return;
      try {
        chk(await A.sb.rpc('cheer_send', { p_to_member: target.player ? target.player.id : null, p_to_team: target.team ? target.team.id : null, p_pt: v, p_anonymous: document.getElementById('chAnon').checked, p_message: msg, p_public: pub }));
        A.closeSheet();
        await A.loadCheer();
        A.toast(`${v ? `${fmt(v)} pt の` : ''}応援を送りました${pub ? '（公開）' : ''}`);
        const pb = document.getElementById('cpub'); if (pb) drawPublic(pb);
      } catch (x) { err.textContent = A.jaError(x); }
    };
    document.getElementById('chFree').onclick = () => go(0);
    if (send) send.onclick = () => go(amount);
  }

  // ---------- 届いた応援・ptの残高 ----------
  A.views.cheers = {
    tab: 'home',
    render() {
      const pt = A.X.pt || { balance: 0, lots: [], events: [] };
      const inbox = A.X.inbox || [];
      const mine = inbox.filter((c) => c.to_kind === 'me');
      const team = inbox.filter((c) => c.to_kind === 'team');
      const canHide = (c) => c.is_public && (c.to_kind === 'me' || M().is_team_leader);
      const item = (c) => `<div class="lz-cheer-item ${c.seen ? '' : 'lz-new-row'}"><div class="lz-row"><div><span class="lz-trumpet">${A.trumpet(18)}</span> ${esc(c.from_name ? `${c.from_name} さん` : '名前を出さない会員さん')}から${c.pt ? ` <b>${fmt(c.pt)} pt</b>` : '応援'}</div>${c.seen ? '' : '<span class="lz-tag lz-new">新着</span>'}</div>
        ${c.message ? `<div class="lz-msg">${esc(c.message)}</div>` : ''}
        <div class="lz-row small muted"><span>${esc(dt(c.created_at))}${c.pt || !ptOn() ? '' : '・無料の応援'}・${c.is_public ? '公開' : '非公開'}</span>${canHide(c) ? `<button type="button" class="sm ghost" data-hide="${esc(c.id)}">公開をやめる</button>` : ''}</div></div>`;
      return {
        html: `<h1>届いた応援${ptOn() ? '・pt' : ''}</h1>
        ${ptOn() ? `<div class="card"><div class="small muted">応援pt（自分）</div><div class="lz-big">${fmt(pt.balance)} pt</div>
          ${pt.frozen ? '<div class="st-no small">このアカウントのptは利用を止めています。LUMOSの管理者に連絡してください。</div>' : ''}
          ${(pt.lots || []).length ? `<table class="lz-t small"><tr><th>pt</th><th>期限</th><th>種類</th></tr>${pt.lots.map((l) => `<tr><td>${fmt(l.remaining)}</td><td>${day(l.expires_at)}</td><td>${l.source === 'purchase' ? '購入' : '応援で受け取り'}</td></tr>`).join('')}</table>` : ''}
          <div class="small muted">系列店で、飲食の代金に使えます。お店で会員証を見せて「ptを使う」と伝えてください。現金には替えられません。</div></div>` : ''}
        ${ptOn() && pt.team ? `<div class="card"><div class="small muted">チームの応援pt（代表が管理）</div><div class="lz-big">${fmt(pt.team.balance)} pt</div>${pt.team.next_expiry ? `<div class="small muted">いちばん早い期限 ${day(pt.team.next_expiry)}</div>` : ''}</div>` : ''}
        <section class="lz-sec"><h2>自分に届いた応援（${mine.length}件）</h2><div class="card">${mine.map(item).join('') || '<div class="muted small">まだありません</div>'}</div></section>
        ${M().team_id ? `<section class="lz-sec"><h2>チームに届いた応援（${team.length}件）</h2><div class="card">${team.map(item).join('') || '<div class="muted small">まだありません</div>'}</div></section>` : ''}
        ${!ptOn() ? '' : A.fsec('ptの動き', `${(pt.events || []).length}件`, `<table class="lz-t small"><tr><th>日時</th><th>内容</th><th>pt</th></tr>${(pt.events || []).map((e) => `<tr><td>${esc(dt(e.created_at))}</td><td>${esc(EV[e.kind] || e.kind)}${e.store_name ? `<div class="muted">${esc(e.store_name)}</div>` : ''}</td><td>${e.kind === 'cheer_out' || e.kind === 'use' ? '−' : '＋'}${fmt(e.amount)}</td></tr>`).join('')}</table>`)}
        <div class="actions"><a class="btn primary" href="#/cheer">${A.trumpet(18)} 応援する</a>${ptOn() ? '<a class="btn" href="#/pt-terms">応援ptの決まり</a>' : ''}</div>`,
        after: async (root) => {
          root.querySelectorAll('[data-hide]').forEach((b) => (b.onclick = async () => {
            if (!A.confirm('この応援の公開をやめます。よろしいですか？')) return;
            try { chk(await A.sb.rpc('cheer_hide', { p_id: b.dataset.hide })); const c = (A.X.inbox || []).find((x) => x.id === b.dataset.hide); if (c) c.is_public = false; A.toast('公開をやめました'); A.render(); } catch (x) { A.toast(A.jaError(x), true); }
          })); if (unseen()) { try { chk(await A.sb.rpc('cheers_mark_seen')); (A.X.inbox || []).forEach((c) => { if (c.to_kind === 'me' || M().is_team_leader) c.seen = true; }); } catch (e) { /* noop */ } } },
      };
    },
  };

  // ---------- 応援ptの決まり ----------
  A.views['pt-terms'] = {
    tab: 'home',
    render() {
      return `<h1>応援ptの決まり</h1><div class="card lz-terms">
        <ol>
          <li>応援ptは、系列店（BAR LUMOS・BAR JUST・スナック るーもす!・ASOBIBA LUMOS・都町中華 とりちゃおず）で、500pt単位（1回500〜10,000pt）で買えます。アプリの中での支払いはありません。</li>
          <li>応援ptは、系列店での飲食の代金にだけ使えます。現金への払い戻し・換金はできません。</li>
          <li>有効期限は、買った日から6か月です。応援で送ったptも、買ったときの期限のままです（受け取っても期限は延びません）。期限を過ぎたptは使えなくなります。</li>
          <li>応援ptは、選手やチームに応援として送れます。受け取ったptも、系列店での飲食にだけ使えます。チームあてのptは、チームの代表が使います。</li>
          <li>応援ptの売買・転売、アプリの外でのやり取りは禁止です。見つかった場合は、ptの利用を止めることがあります。</li>
          <li>応援ptの発行者：<b class="lz-tbc">【要確認】（LUMOS側の会社名）</b>。お問い合わせは系列店のスタッフまで。</li>
        </ol></div>`;
    },
  };

  // ---------- お店：会員番号でptを確認・販売・利用 ----------
  A.drawStorePt = async (box, no, store) => {
    if (!box) return;  // ptを使わない設定のときは pt_lookup がエラーになり、何も出さない
    let p;
    try { p = chk(await A.sb.rpc('pt_lookup', { p_member_no: Number(no) })); } catch (e) { box.innerHTML = ''; return; }
    box.innerHTML = `<h2>応援pt</h2><div class="card">
      <div class="lz-row"><div><div class="small muted">No.${String(p.member_no).padStart(4, '0')} ${esc(p.name)} の残り</div><div class="lz-big">${fmt(p.balance)} pt</div>${p.next_expiry ? `<div class="small muted">いちばん早い期限 ${day(p.next_expiry)}</div>` : ''}</div></div>
      ${p.frozen ? '<div class="st-no small">この会員のptは利用を止めています。販売・利用はできません。</div>' : `
      <h3>ptを販売する（代金はレジで受け取る）</h3>
      <div class="lz-row"><select id="spSell">${STEPS.map((v) => A.opt(String(v), `${fmt(v)} pt`, '1000')).join('')}</select><button class="primary" id="spSellBtn">販売した</button></div>
      <div class="small muted">期限は今日から6か月（${day(new Date(new Date().setMonth(new Date().getMonth() + 6)).toISOString())}ごろ）。現金への払い戻しはできないことを伝えてください。</div>
      <h3>ptを使う（飲食の代金に）</h3>
      <div class="lz-row"><input id="spUse" type="number" min="1" step="1" inputmode="numeric" placeholder="使うpt"><button id="spUseBtn">使用済みにする</button></div>
      ${p.is_leader && p.team_balance != null ? `<div class="lz-row" style="margin-top:6px"><div class="small">チーム（${esc(p.team_name || '')}）のpt：<b>${fmt(p.team_balance)} pt</b></div><button id="spTeamBtn" class="sm">チームのptから使う</button></div>` : ''}`}
      <p id="spErr" class="small st-no"></p></div>`;
    const err = box.querySelector('#spErr');
    const redo = () => A.drawStorePt(box, no, store);
    const sb = box.querySelector('#spSellBtn');
    if (sb) sb.onclick = async () => {
      const v = Number(box.querySelector('#spSell').value);
      if (!A.confirm(`No.${p.member_no} ${p.name} さんに ${fmt(v)} pt を販売しました。代金を受け取りましたか？`)) return;
      try { chk(await A.sb.rpc('pt_sell', { p_member_no: Number(no), p_store: store, p_amount: v })); A.toast(`${fmt(v)} pt を販売しました`); redo(); } catch (x) { err.textContent = A.jaError(x); }
    };
    const use = async (team) => {
      const v = Number(box.querySelector('#spUse').value);
      if (!v || v < 1) { err.textContent = '使うptを入力してください'; return; }
      if (!A.confirm(`${team ? 'チームの' : ''}${fmt(v)} pt を使用済みにします。元に戻せません。よろしいですか？`)) return;
      try { chk(await A.sb.rpc('pt_use', { p_member_no: Number(no), p_store: store, p_amount: v, p_team: !!team })); A.toast(`${fmt(v)} pt を使用済みにしました`); redo(); } catch (x) { err.textContent = A.jaError(x); }
    };
    const ub = box.querySelector('#spUseBtn'); if (ub) ub.onclick = () => use(false);
    const tb = box.querySelector('#spTeamBtn'); if (tb) tb.onclick = () => use(true);
  };

  // ---------- 管理：ptの動き ----------
  A.drawPtAdmin = async (box) => {
    if (!box || !ptOn()) return;
    let rows = [];
    try { rows = chk(await A.sb.rpc('pt_admin_events', { p_limit: 200 })) || []; } catch (e) { box.innerHTML = ''; return; }
    const sold = rows.filter((r) => r.kind === 'purchase').reduce((s, r) => s + r.amount, 0);
    box.innerHTML = A.fsec('応援ptの動き（新しい200件）', `${rows.length}件`, `<div class="small muted">この一覧の中の販売合計：${fmt(sold)} pt。利用停止は、会員の「編集」から行います。</div>
      <table class="lz-t small"><tr><th>日時</th><th>内容</th><th>会員・チーム</th><th>pt</th><th>店・操作した人</th></tr>${rows.map((r) => `<tr><td>${esc(dt(r.created_at))}</td><td>${esc(EV[r.kind] || r.kind)}</td><td>${esc(r.member_name || '')}${r.team_name ? `<div class="muted">${esc(r.team_name)}</div>` : ''}</td><td>${r.amount ? fmt(r.amount) : ''}</td><td>${esc(r.store_name || '')}<div class="muted">${esc(r.by_name || '')}</div></td></tr>`).join('')}</table>`);
  };
})();
