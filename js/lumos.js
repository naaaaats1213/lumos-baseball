// LUMOS の画面：ログイン・会員登録・ホーム・会員証・クーポン・練習試合・グラウンド・マイページ・管理・店舗
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  const chk = A.sbChk;
  const ic = (k) => A.icon(k);

  const POS_LABEL = { player: '選手（現役）', ob: '選手（OB）', supporter: '応援者' };
  const POS_ALL = { ...POS_LABEL, staff: '店舗スタッフ' };
  const SLOT_LABEL = { am: '午前', pm: '午後', all: '終日' };
  const slotText = (s) => SLOT_LABEL[s] || s || '';
  const GS_LABEL = { reserved: '予約済み', free: '空きあり（譲れる）', wanted: '使いたい' };
  const TRIGGERS = [
    ['win', '勝利', 'team'], ['draw', '引き分け', 'team'], ['loss', '敗戦（残念クーポン）', 'team'], ['shutout', '完封勝ち', 'team'],
    ['big_score', '大量得点（○点以上）', 'team'], ['played', '試合に出場', 'team'], ['hr', '本塁打（○本以上）', 'personal'],
    ['multi_hit', '猛打賞（○安打以上）', 'personal'], ['sb', '盗塁（○個以上）', 'personal'], ['so', '奪三振（○個以上）', 'personal'],
    ['cg', '完投', 'personal'], ['match_made', 'アプリで練習試合が成立', 'match'],
  ];
  const TRIG = Object.fromEntries(TRIGGERS.map((t) => [t[0], t]));
  const RECIP = { played: '出場した選手', achiever: '達成した選手', team: 'チームの会員全員', supporters: 'そのチームの応援者' };
  const fmtD = (d) => (d ? A.fmtDate(String(d).slice(0, 10)) : '');
  const jstDate = (ts) => (ts ? new Date(Date.parse(ts) + 9 * 3600e3).toISOString().slice(0, 10) : '');
  const storeName = (id) => (A.L.stores.find((s) => s.id === id) || {}).name || '';
  const storesText = (ids) => (ids && ids.length ? ids.map(storeName).filter(Boolean).join('・') : '系列店すべて');
  const M = () => A.L.member || {};
  const isAdmin = () => !!M().is_admin;
  const isStaff = () => !!M().staff_store_id || isAdmin();
  const isDev = () => !!M().is_developer;
  const DEMO_URL = 'https://naaaaats1213.github.io/lumos-baseball/';
  const SR_STATUS = { new: '新規', accepted: '対応中', configured: '設定変更済み', tested: 'デモで確認済み', done: '完了', rejected: '見送り', cancelled: '取り下げ' };
  const SR_NOTE = 'メールアドレスの変更はアプリ開発側で設定を変更する必要があります。Halo担当者に直接ご連絡ください。';
  const appSetting = async (keys) => { const r = chk(await A.sb.from('app_settings').select('*').in('key', keys)) || []; return Object.fromEntries(r.map((x) => [x.key, x.value])); };

  // ---------- 名前（姓・名）と読み（カタカナ） ----------
  // 保存は「姓 名」「セイ メイ」（間は半角スペース）。読みはひらがな・半角カナで入れてもカタカナにそろえる
  const toKata = (v) => String(v || '').normalize('NFKC').replace(/[\s\u3000]+/g, '').replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const cleanName = (v) => String(v || '').normalize('NFKC').replace(/[\s\u3000]+/g, '');
  const splitName = (v) => { const p = String(v || '').trim().split(/[\s\u3000]+/); return [p[0] || '', p.slice(1).join('')]; };
  const nameFields = (name, kana) => {
    const [sei, mei] = splitName(name), [ks, km] = splitName(kana);
    return `<div class="lz-name2"><label>姓<input name="sei" required maxlength="20" value="${esc(sei)}" placeholder="例：永松" autocomplete="family-name"></label>
      <label>名<input name="mei" required maxlength="20" value="${esc(mei)}" placeholder="例：寛之" autocomplete="given-name"></label></div>
      <div class="lz-name2"><label>セイ（カタカナ）<input name="sei_kana" required maxlength="30" value="${esc(ks)}" placeholder="例：ナガマツ"></label>
      <label>メイ（カタカナ）<input name="mei_kana" required maxlength="30" value="${esc(km)}" placeholder="例：ヒロユキ"></label></div>`;
  };
  // 入力から name・kana を作る。問題があれば文章を返す
  const readName = (v) => {
    const sei = cleanName(v.sei), mei = cleanName(v.mei), ks = toKata(v.sei_kana), km = toKata(v.mei_kana);
    if (!sei || !mei) return { err: '姓と名を入力してください' };
    if (!ks || !km) return { err: '読み（セイ・メイ）を入力してください' };
    if (!/^[\u30a1-\u30f6\u30fc]+$/.test(ks + km)) return { err: '読みはカタカナで入力してください' };
    return { name: `${sei} ${mei}`, kana: `${ks} ${km}` };
  };

  // ---------- ロゴ（案C：ボールの中に L、下に LUMOS） ----------
  A.lumosMark = (size = 28) => `<svg viewBox="0 0 180 180" width="${size}" height="${size}" aria-hidden="true"><rect width="180" height="180" rx="40" fill="#1f7a3a"/><circle cx="90" cy="78" r="46" fill="#fff"/><path d="M62 44 q14 34 0 68 M118 44 q-14 34 0 68" fill="none" stroke="#d62828" stroke-width="3" stroke-dasharray="5 4"/><text x="90" y="100" text-anchor="middle" font-size="62" font-weight="900" font-style="italic" fill="#1f7a3a" stroke="#fff" stroke-width="6" paint-order="stroke" font-family="'Arial Black','Hiragino Sans',sans-serif">L</text><text x="90" y="158" text-anchor="middle" font-size="30" font-weight="900" font-style="italic" fill="#fff" stroke="#0e4a22" stroke-width="6" paint-order="stroke" font-family="'Arial Black','Hiragino Sans',sans-serif">LUMOS</text></svg>`;

  // ---------- LUMOS 側のデータ（クーポン・練習試合・グラウンド） ----------
  A.X = { coupons: [], rules: [], posts: [], applies: [], grounds: [], slots: [], live: [] };
  A.loadExtra = async () => {
    if (!A.L.member) return;
    const from = A.addDays(A.today(), -30);
    const q = await Promise.all([
      A.sb.from('coupons').select('*').eq('member_id', A.L.member.user_id).order('issued_at', { ascending: false }),
      A.sb.from('coupon_rules').select('*').order('sort'),
      A.sb.from('match_posts').select('*').gte('date', from).order('date'),
      A.sb.from('match_applies').select('*').order('created_at'),
      A.sb.from('grounds').select('*').order('name'),
      A.sb.from('ground_slots').select('*').gte('date', A.today()).order('date'),
      A.sb.rpc('live_now'),
    ]);
    const [coupons, rules, posts, applies, grounds, slots, live] = q.map((r) => { try { return chk(r); } catch (e) { return []; } });
    Object.assign(A.X, { coupons: coupons || [], rules: rules || [], posts: posts || [], applies: applies || [], grounds: grounds || [], slots: slots || [], live: live || [] });
    if (A.loadCheer) { try { await A.loadCheer(); } catch (e) { /* noop */ } }
    A.X.devNew = 0;
    if (A.L.member.is_developer) { try { A.X.devNew = (chk(await A.sb.from('sender_requests').select('id').eq('status', 'new')) || []).length; } catch (e) { /* noop */ } }
  };
  const load0 = A.load;
  A.load = async () => {
    const s = await load0();
    try { await A.loadExtra(); } catch (e) { console.error(e); }
    return s;
  };
  const refresh = async (msg) => { await A.loadExtra(); if (msg) A.toast(msg); A.render(); };

  const couponState = (c) => (c.voided_at ? 'void' : c.used_at ? 'used' : c.expires_at && Date.parse(c.expires_at) < Date.now() ? 'expired' : 'ok');
  const usable = () => A.X.coupons.filter((c) => couponState(c) === 'ok');

  // ---------- ログイン前の画面（トップ・ログイン・新規会員登録・店舗・開発者） ----------
  // メールのリンクから戻ってきても続きができるよう、何をしようとしていたか（intent）を端末に残す
  // member=会員ログイン / register=新規会員登録 / store=店舗ログイン / store_register=店舗の新規登録 / dev=開発者
  const INTENT = 'lz_intent';
  const getIntent = () => { try { return localStorage.getItem(INTENT) || 'member'; } catch (e) { return 'member'; } };
  const setIntent = (v) => { try { localStorage.setItem(INTENT, v); } catch (e) { /* noop */ } };
  const ICON_STORE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9h18v1.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13v7h14v-7"/><path d="M10 20v-4h4v4"/></svg>';
  // パスワードを忘れた・まだ設定していないとき：メールで確認したあと、パスワードの設定画面に進む
  const RESET = 'lz_pinreset';
  const getReset = () => { try { return localStorage.getItem(RESET) === '1'; } catch (e) { return false; } };
  const setReset = (on) => { try { if (on) localStorage.setItem(RESET, '1'); else localStorage.removeItem(RESET); } catch (e) { /* noop */ } };
  // ログイン（メールアドレス＋数字4桁）の画面
  const PIN_MODES = {
    member: { title: 'ログイン' },
    store: { title: '店舗スタッフのログイン' },
    dev: { title: '開発者' },
  };
  // メールで本人確認する画面（新規登録のときと、パスワードを忘れたときだけ）
  const MODES = {
    member: { title: 'パスワードの再設定', lead: '登録したメールアドレスを入力してください。本人確認のあと、新しいパスワード（数字4桁）を決めます。', btn: '確認用のメールを送る', create: false },
    register: { title: '新規会員登録', lead: '会員登録に使うメールアドレスを入力してください。はじめに、このメールアドレスがあなたのものか確認します。', btn: '確認用のメールを送る', create: true },
    store: { title: 'パスワードの再設定（店舗スタッフ）', lead: '店舗スタッフとして登録したメールアドレスを入力してください。本人確認のあと、新しいパスワード（数字4桁）を決めます。', btn: '確認用のメールを送る', create: false },
    store_register: { title: '店舗スタッフの新規登録', lead: '登録に使うメールアドレスを入力してください。はじめに、このメールアドレスがあなたのものか確認します。LUMOSの管理者が承認すると使えるようになります。', btn: '確認用のメールを送る', create: true },
    dev: { title: 'パスワードの再設定（開発者）', lead: '登録したメールアドレスを入力してください。', btn: '確認用のメールを送る', create: false },
  };
  // 数字4桁のパスワードのチェック（サーバーの set_my_pin と同じ決まり）
  const SEQ = ['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210'];
  const pinErr = (p1, p2) => {
    if (!/^[0-9]{4}$/.test(p1 || '')) return 'パスワードは数字4桁で入力してください';
    if (/^(.)\1\1\1$/.test(p1) || SEQ.includes(p1)) return '同じ数字や連続した数字（1111、1234など）は使えません';
    if (p2 !== undefined && p1 !== p2) return '確認のために入れた2回のパスワードが同じではありません';
    return '';
  };
  const pinFields = (label = 'パスワード（数字4桁）') => `<label>${esc(label)}<input type="password" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required placeholder="数字4桁"></label>
    <label>確認のため、もう一度<input type="password" name="pin2" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required placeholder="数字4桁"></label>
    <p class="small muted">同じ数字（1111など）や連続した数字（1234など）は使えません。ほかの人に教えないでください。</p>`;
  // メールアドレス＋4桁でログインする（照合はサーバーの pin-login。まちがいの回数を制限している）
  const PIN_MSG = {
    ng: 'メールアドレスかパスワードが違います',
    hard: 'まちがいが続いたため、このメールアドレスのログインを止めています。下の「パスワードを忘れた・まだ設定していない」から、メールで確認してパスワードを設定し直してください。',
    bad_request: 'メールアドレスと、数字4桁のパスワードを入力してください',
  };
  A.pinLogin = async (email, pin) => {
    const { data, error } = await A.sb.functions.invoke('pin-login', { body: { email, pin } });
    if (error || !data) throw new Error('ログインできませんでした。時間をおいて、もう一度お試しください');
    if (data.result === 'locked') {
      const t = data.until ? new Date(data.until).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' }) : '';
      throw new Error(`まちがいが続いたため、${t ? t + 'まで' : 'しばらく'}ログインできません。パスワードを忘れたときは、下の「パスワードを忘れた・まだ設定していない」から設定し直してください。`);
    }
    if (data.result !== 'ok') throw new Error(PIN_MSG[data.result] || 'ログインできませんでした。時間をおいて、もう一度お試しください');
    chk(await A.sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' }));
  };
  const shell = (inner, opts = {}) => `<div class="lz-login${opts.store ? ' store' : ''}">
      <div class="lz-login-mark">${A.lumosMark(opts.small ? 64 : 96)}</div>
      ${opts.lead === false ? '' : `<p class="lz-login-lead">${opts.store ? '店舗スタッフ用' : '大分県の社会人野球チームの会員アプリ'}</p>`}
      ${inner}</div>
      ${opts.top ? `<button type="button" class="lz-storebtn" id="toStore" aria-label="店舗スタッフ用の画面">${ICON_STORE}<span>店舗</span></button>
      <button type="button" class="lz-devbtn" id="toDev" aria-label="開発者"></button>` : ''}`;

  A.renderLogin = async (mode) => {
    document.getElementById('tabbar').hidden = true;
    if (A.L) A.L.hasPin = false;
    document.getElementById('banner').hidden = true;
    const root = document.getElementById('app');
    if (!A.sb) { root.innerHTML = shell('<div class="card st-no">接続の設定（js/config.js）がまだありません</div>'); return; }
    const { data } = await A.sb.auth.getSession();
    if (data && data.session && !mode) return A.afterAuth();
    if (!mode || mode === 'top') {
      root.innerHTML = shell(`<div class="card lz-choice">
          <button class="primary block" id="goLogin">ログイン</button>
          <button class="block" id="goReg">新規会員登録</button>
          <p class="small muted">ログインは、メールアドレスと数字4桁のパスワードです。はじめての方は「新規会員登録」から。メールアドレスを確認したあと、パスワードを決めます。</p>
        </div>`, { top: true });
      document.getElementById('goLogin').onclick = () => A.renderLogin('member');
      document.getElementById('goReg').onclick = () => A.renderLogin('register');
      document.getElementById('toStore').onclick = () => A.renderLogin('store_top');
      document.getElementById('toDev').onclick = () => A.renderLogin('dev');
      return;
    }
    if (mode === 'store_top') {
      root.innerHTML = shell(`<div class="card lz-choice">
          <button class="primary block" id="goSLogin">ログイン</button>
          <button class="block" id="goSReg">新規登録</button>
          <p class="small muted">お客さまのクーポンを確認し、「使用済み」にするための画面です。新規登録したあと、LUMOSの管理者が承認すると使えるようになります。</p>
          <button class="ghost block" id="back">会員の画面に戻る</button>
        </div>`, { store: true, small: true });
      document.getElementById('goSLogin').onclick = () => A.renderLogin('store');
      document.getElementById('goSReg').onclick = () => A.renderLogin('store_register');
      document.getElementById('back').onclick = () => A.renderLogin('top');
      return;
    }
    // ログイン（メールアドレス＋4桁）
    if (PIN_MODES[mode]) {
      const isSt = mode === 'store';
      root.innerHTML = shell(`<div class="card">
          <h1>${esc(PIN_MODES[mode].title)}</h1>
          <form id="pf">
            <label>メールアドレス<input type="email" name="email" autocomplete="username" required placeholder="例：name@example.com"></label>
            <label>パスワード（数字4桁）<input type="password" name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="current-password" required placeholder="数字4桁"></label>
            <button class="primary block" style="margin-top:10px">ログイン</button>
          </form>
          <p id="lerr" class="small st-no"></p>
          <button class="ghost block" id="forgot">パスワードを忘れた・まだ設定していない</button>
          <button class="ghost block" id="back">戻る</button>
        </div>`, { store: isSt, small: true, lead: false });
      const pf = document.getElementById('pf'), err = document.getElementById('lerr');
      pf.onsubmit = async (e) => {
        e.preventDefault(); err.textContent = '';
        const b = pf.querySelector('button'); b.disabled = true;
        try {
          await A.pinLogin(pf.email.value.trim(), pf.pin.value.trim());
          setIntent(mode); setReset(false);
          await A.afterAuth();
        } catch (x) { err.textContent = A.jaError(x.sb || x); pf.pin.value = ''; }
        finally { b.disabled = false; }
      };
      document.getElementById('forgot').onclick = () => A.renderLogin(mode + '_mail');
      document.getElementById('back').onclick = () => A.renderLogin(isSt ? 'store_top' : 'top');
      return;
    }
    // メールでの本人確認（新規登録・パスワードの再設定）
    const reset = /_mail$/.test(mode);
    const base = mode.replace(/_mail$/, '');
    const M0 = MODES[base] || MODES.member;
    const isStore = base === 'store' || base === 'store_register';
    root.innerHTML = shell(`<div class="card">
        <h1>${esc(M0.title)}</h1>
        <form id="lf1">
          <p class="small">${esc(M0.lead)}</p>
          <label>メールアドレス<input type="email" name="email" autocomplete="email" required placeholder="例：name@example.com"></label>
          <button class="primary block" style="margin-top:10px">${esc(M0.btn)}</button>
        </form>
        <form id="lf2" hidden>
          <p class="small"><b id="sentTo"></b> にメールを送りました。メールの<b>リンクを押す</b>か、メールに書かれた<b>数字（コード）</b>を下に入力してください。</p>
          <p class="small muted">リンクは、このアプリを開いているのと同じブラウザで開いてください。</p>
          <label>コード（メールに数字が書かれているとき）<input name="code" inputmode="numeric" autocomplete="one-time-code" required maxlength="10" placeholder="数字"></label>
          <button class="primary block" style="margin-top:10px">${M0.create ? '次へ' : 'ログイン'}</button>
          <button type="button" class="ghost block" id="lback" style="margin-top:6px">メールアドレスを入れ直す</button>
        </form>
        <p id="lerr" class="small st-no"></p>
        <button class="ghost block" id="back">戻る</button>
      </div>`, { store: isStore, small: true, lead: false });
    const f1 = document.getElementById('lf1'), f2 = document.getElementById('lf2'), err = document.getElementById('lerr');
    let email = '';
    f1.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = '';
      email = f1.email.value.trim();
      const b = f1.querySelector('button'); b.disabled = true;
      setIntent(base); setReset(reset);
      try {
        // ログインのときは、登録のないアドレスで新しくアカウントを作らない
        chk(await A.sb.auth.signInWithOtp({ email, options: { shouldCreateUser: M0.create, emailRedirectTo: location.origin + location.pathname } }));
        f1.hidden = true; f2.hidden = false; document.getElementById('sentTo').textContent = email; f2.code.focus();
      } catch (x) {
        err.textContent = A.jaError(x.sb || x);
      } finally { b.disabled = false; }
    };
    f2.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = '';
      try { chk(await A.sb.auth.verifyOtp({ email, token: f2.code.value.trim(), type: 'email' })); }
      catch (x) { err.textContent = A.jaError(x.sb || x); return; }
      try { await A.afterAuth(); } catch (x) { err.textContent = A.jaError(x); }
    };
    document.getElementById('lback').onclick = () => { f2.hidden = true; f1.hidden = false; };
    document.getElementById('back').onclick = () => A.renderLogin(reset ? base : isStore ? 'store_top' : 'top');
  };

  // パスワード（数字4桁）の設定・変更。done：終わったあとにすること
  A.renderPinSetup = (opts = {}) => {
    document.getElementById('tabbar').hidden = true;
    const root = document.getElementById('app');
    const m = A.L.member || {};
    root.innerHTML = shell(`<div class="card">
        <h1>${opts.change ? 'パスワードの変更' : 'パスワードを決める'}</h1>
        <p class="small">${opts.change ? '新しいパスワード（数字4桁）を入力してください。' : `${esc(m.email || (A.L.user || {}).email || '')} の確認ができました。次から、メールアドレスとこのパスワードでログインします。`}</p>
        <form id="pinf">${pinFields('新しいパスワード（数字4桁）')}
          <button class="primary block" style="margin-top:10px">設定する</button></form>
        <p id="perr" class="small st-no"></p>
        ${opts.change ? '<button class="ghost block" id="pcancel">やめる</button>' : ''}
      </div>`, { store: m.position_type === 'staff', small: true, lead: false });
    const f = document.getElementById('pinf'), err = document.getElementById('perr');
    f.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = '';
      const p1 = f.pin.value.trim(), p2 = f.pin2.value.trim();
      const msg = pinErr(p1, p2);
      if (msg) { err.textContent = msg; return; }
      try {
        chk(await A.sb.rpc('set_my_pin', { p_pin: p1 }));
        A.L.hasPin = true; setReset(false);
        A.toast('パスワードを設定しました');
        if (opts.change) { location.hash = '#/mypage'; await A.boot(); } else await A.afterAuth();
      } catch (x) { err.textContent = A.jaError(x.sb || x); }
    };
    const c = document.getElementById('pcancel');
    if (c) c.onclick = async () => { location.hash = '#/mypage'; await A.boot(); };
  };

  const hasPin = async () => {
    if (A.L.hasPin) return true;
    try { A.L.hasPin = !!chk(await A.sb.rpc('has_my_pin')); } catch (e) { A.L.hasPin = false; }
    return A.L.hasPin;
  };
  // メールで本人確認ができたあと：何をしようとしていたかで行き先を分ける
  A.afterAuth = async () => {
    const root = document.getElementById('app');
    document.getElementById('tabbar').hidden = true;
    await A.loadMember();
    const intent = getIntent();
    const m = A.L.member;
    if (!m) {
      if (intent === 'register') return A.renderRegister();
      if (intent === 'store_register') return A.renderStoreRegister();
      root.innerHTML = shell(`<div class="card"><h1>登録がありません</h1>
        <p class="small">${esc((A.L.user || {}).email || '')} は、まだ登録されていません。</p>
        <button class="primary block" id="r1">会員として新規登録する</button>
        <button class="block" id="r2" style="margin-top:6px">店舗スタッフとして新規登録する</button>
        <button class="ghost block" id="out" style="margin-top:6px">別のメールアドレスで入り直す</button></div>`, { small: true });
      document.getElementById('r1').onclick = () => { setIntent('register'); A.renderRegister(); };
      document.getElementById('r2').onclick = () => { setIntent('store_register'); A.renderStoreRegister(); };
      document.getElementById('out').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
      return;
    }
    if (m.position_type === 'staff' && m.status === 'pending') {
      if (getReset() || !(await hasPin())) return A.renderPinSetup();
      root.innerHTML = shell(`<div class="card"><h1>承認待ち</h1>
        <p class="small">${esc(m.name)} さんの店舗スタッフ登録（${esc(storeName(m.requested_store_id))}）は、LUMOSの管理者の承認を待っています。承認されると、この画面からクーポンの確認ができるようになります。</p>
        <button class="primary block" id="re">承認されたか確認する</button>
        <button class="ghost block" id="out" style="margin-top:6px">ログアウト</button></div>`, { store: true, small: true });
      document.getElementById('re').onclick = () => A.afterAuth();
      document.getElementById('out').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
      return;
    }
    if (m.status === 'stopped') {
      root.innerHTML = shell(`<div class="card"><h1>利用停止中</h1><p class="small">このアカウントは利用を停止しています。LUMOSの管理者に連絡してください。</p><button class="ghost block" id="out">ログアウト</button></div>`, { small: true });
      document.getElementById('out').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
      return;
    }
    // 利用規約（いまの版）に同意していないとき
    if (A.needTerms(m)) return A.renderTermsAgree((h) => shell(h, { small: true }));
    // パスワード（4桁）がまだない・忘れて再設定するとき
    if (getReset() || !(await hasPin())) return A.renderPinSetup();
    // 行き先
    if (intent === 'dev') location.hash = '#/dev';
    else if (m.position_type === 'staff' || intent === 'store') { if (m.staff_store_id || m.is_admin) location.hash = '#/store'; }
    setIntent('member');
    await A.boot();
  };

  // ---------- 新規会員登録（チーム → 名前 → 立場） ----------
  A.renderRegister = async () => {
    document.getElementById('tabbar').hidden = true;
    const root = document.getElementById('app');
    await A.loadMember();
    if (A.L.member) return A.afterAuth();
    const user = A.L.user;
    if (!user) return A.renderLogin('register');
    const teams = A.L.teams.filter((t) => t.active);
    root.innerHTML = shell(`<div class="card">
          <h1>新規会員登録</h1>
          <form id="rf">
            <div class="lz-step"><span>1</span>メールアドレス</div>
            <div class="lz-val">${esc(user.email || '')}</div>
            <div class="lz-step"><span>2</span>チーム</div>
            <input type="search" id="tq" placeholder="チーム名で検索（例：三和、大分）" autocomplete="off" aria-label="チーム名で検索">
            <input type="hidden" name="team_id" id="tid">
            <div class="lz-teamlist" id="tlist" role="listbox" aria-label="チームの候補"></div>
            ${teams.length ? '' : '<p class="small st-no">チームがまだ登録されていません。LUMOSの管理者に連絡してください。</p>'}
            <p class="small muted">チームが一覧にないときは、LUMOSの管理者に登録を依頼してください。</p>
            <div class="lz-step"><span>3</span>名前</div>
            ${nameFields('', '')}
            <div class="lz-step"><span>4</span>立場</div>
            <div class="lz-radios">${Object.entries(POS_LABEL).map(([v, l], i) => `<label class="lz-radio"><input type="radio" name="position_type" value="${v}" ${i === 0 ? 'checked' : ''}>${l}</label>`).join('')}</div>
            <p class="small muted">チームの選手名簿に同じ名前の選手がいるときは、その選手と自動で紐付けます。違う選手と紐付いたときは、マイページで選び直せます。</p>
            <div class="lz-step"><span>5</span>ログインのパスワード</div>
            ${pinFields()}
            <div class="lz-step"><span>6</span>利用規約</div>
            ${A.termsBlock()}
            <button class="primary block" style="margin-top:14px">登録する</button>
          </form>
          <p id="rerr" class="small st-no"></p>
          <button class="ghost sm" id="rout" style="margin-top:8px">別のメールアドレスで入り直す</button>
        </div>`, { small: true, lead: false });
    const f = document.getElementById('rf');
    A.bindTerms(root);
    // チーム名の検索：ひらがな・カタカナ、全角・半角、空白の違いを区別せずに探す
    const norm = (x) => A.kanaNorm(String(x || '').normalize('NFKC').toLowerCase());
    const tq = document.getElementById('tq'), tid = document.getElementById('tid'), tl = document.getElementById('tlist');
    const drawTeams = () => {
      const q = norm(tq.value);
      const hit = teams.filter((t) => !q || norm(t.name).includes(q) || norm(t.short_name).includes(q));
      tl.innerHTML = hit.slice(0, 30).map((t) => `<button type="button" role="option" class="lz-teamopt${tid.value === t.id ? ' on' : ''}" data-id="${esc(t.id)}" aria-selected="${tid.value === t.id}">${esc(t.name)}</button>`).join('')
        || `<div class="small muted">「${esc(tq.value)}」に合うチームはありません。チームが一覧にないときは、LUMOSの管理者に登録を依頼してください。</div>`;
      tl.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => { tid.value = b.dataset.id; tq.value = b.textContent; drawTeams(); }));
    };
    tq.addEventListener('input', () => { tid.value = ''; drawTeams(); });
    drawTeams();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const v = A.form(f);
      if (!v.team_id) { document.getElementById('rerr').textContent = 'チームを検索して、候補から選んでください'; return; }
      const nm = readName(v);
      if (nm.err) { document.getElementById('rerr').textContent = nm.err; return; }
      const pe = pinErr(v.pin, v.pin2);
      if (pe) { document.getElementById('rerr').textContent = pe; return; }
      if (!A.termsChecked(root)) { document.getElementById('rerr').textContent = '利用規約を開いて内容を確認し、「同意する」にチェックしてください'; return; }
      try {
        chk(await A.sb.from('members').insert({ user_id: user.id, email: user.email, team_id: v.team_id, name: nm.name, kana: nm.kana, position_type: v.position_type }));
        await A.agreeTerms();
        chk(await A.sb.rpc('set_my_pin', { p_pin: v.pin })); A.L.hasPin = true; setReset(false);
        A.toast('会員登録が終わりました');
        setIntent('member');
        await A.afterAuth();
      } catch (x) { document.getElementById('rerr').textContent = A.jaError(x); }
    };
    document.getElementById('rout').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
  };
  A.renderWhoAmI = () => A.renderRegister();

  // ---------- 店舗スタッフの新規登録（店 → 名前。管理者の承認待ちになる） ----------
  A.renderStoreRegister = async () => {
    const root = document.getElementById('app');
    await A.loadMember();
    if (A.L.member) return A.afterAuth();
    const user = A.L.user;
    if (!user) return A.renderLogin('store_register');
    const stores = A.L.stores.filter((x) => x.active);
    root.innerHTML = shell(`<div class="card">
        <h1>店舗スタッフの新規登録</h1>
        <form id="sf">
          <div class="lz-step"><span>1</span>メールアドレス</div>
          <div class="lz-val">${esc(user.email || '')}</div>
          <div class="lz-step"><span>2</span>お店</div>
          <select name="store" required>${A.opt('', '選んでください', '')}${stores.map((x) => A.opt(x.id, x.name, '')).join('')}</select>
          <div class="lz-step"><span>3</span>名前</div>
          ${nameFields('', '')}
          <div class="lz-step"><span>4</span>ログインのパスワード</div>
          ${pinFields()}
          <div class="lz-step"><span>5</span>利用規約</div>
          ${A.termsBlock()}
          <p class="small muted">登録すると「承認待ち」になります。LUMOSの管理者が承認すると、クーポンの確認ができるようになります。</p>
          <button class="primary block" style="margin-top:10px">登録する</button>
        </form>
        <p id="serr" class="small st-no"></p>
        <button class="ghost sm" id="sout" style="margin-top:8px">別のメールアドレスで入り直す</button>
      </div>`, { store: true, small: true, lead: false });
    const f = document.getElementById('sf');
    A.bindTerms(root);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const v = A.form(f);
      if (!v.store) { document.getElementById('serr').textContent = 'お店を選んでください'; return; }
      const nm = readName(v);
      if (nm.err) { document.getElementById('serr').textContent = nm.err; return; }
      const pe = pinErr(v.pin, v.pin2);
      if (pe) { document.getElementById('serr').textContent = pe; return; }
      if (!A.termsChecked(root)) { document.getElementById('serr').textContent = '利用規約を開いて内容を確認し、「同意する」にチェックしてください'; return; }
      try {
        chk(await A.sb.from('members').insert({ user_id: user.id, email: user.email, name: nm.name, kana: nm.kana, position_type: 'staff', requested_store_id: v.store }));
        await A.agreeTerms();
        chk(await A.sb.rpc('set_my_pin', { p_pin: v.pin })); A.L.hasPin = true; setReset(false);
        setIntent('store');
        await A.afterAuth();
      } catch (x) { document.getElementById('serr').textContent = A.jaError(x); }
    };
    document.getElementById('sout').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
  };

  // ---------- Halo担当者：差出人メールアドレスの変更依頼 ----------
  async function drawDevRequests(box) {
    if (!box) return;
    const [list, st] = await Promise.all([A.sb.from('sender_requests').select('*').order('created_at', { ascending: false }).limit(30).then(chk), appSetting(['sender_email', 'sender_name', 'halo_contact'])]);
    const ids = [...new Set((list || []).map((r) => r.requested_by).filter(Boolean))];
    const mem = ids.length ? (chk(await A.sb.from('members').select('user_id,name,email').in('user_id', ids)) || []) : [];
    const who = (id) => mem.find((m) => m.user_id === id) || {};
    const open = (list || []).filter((r) => !['done', 'rejected', 'cancelled'].includes(r.status));
    const STEPS = [['accepted', '1. 受け付けた'], ['configured', '2. 設定を変更した'], ['tested', '3. デモで確認した'], ['done', '4. 依頼者に連絡した（完了）']];
    const order = ['new', 'accepted', 'configured', 'tested', 'done'];
    const card = (r) => {
      const w = who(r.requested_by);
      const idx = order.indexOf(r.status);
      return `<div class="card lz-req ${r.status}">
        <div class="lz-row"><div><div class="title">${esc(r.sender_email)}</div><div class="small muted">表示名：${esc(r.sender_name || '（未指定）')}・依頼 ${esc(A.fmtDT(r.created_at))}</div></div><span class="lz-tag ${r.status === 'new' ? 'lz-new' : ''}">${esc(SR_STATUS[r.status])}</span></div>
        <div class="small">依頼者：${esc(w.name || '')}（${esc(storeName(r.store_id) || 'LUMOS')}）<br>連絡先：${esc(r.contact || w.email || '')}${r.note ? `<br>メモ：${esc(r.note)}` : ''}</div>
        ${['rejected', 'cancelled', 'done'].includes(r.status) ? (r.dev_note ? `<div class="small muted">対応メモ：${esc(r.dev_note)}</div>` : '') : `
        <ol class="lz-steps">${STEPS.map(([k, l], i) => `<li class="${order.indexOf(k) <= idx ? 'ok' : ''}"><span>${l}</span>${order.indexOf(k) === idx + 1 ? `<button class="sm primary" data-sr="${esc(r.id)}" data-to="${k}">${k === 'done' ? '完了にする' : 'できた'}</button>` : ''}</li>`).join('')}</ol>
        <div class="lz-howto small">
          <b>設定の変更</b>：<a href="https://supabase.com/dashboard/project/biqdgklwcoyxvvuzvyyj/auth/smtp" target="_blank" rel="noopener">SupabaseのSMTP設定</a>で Sender email を <code>${esc(r.sender_email)}</code>、Sender name を <code>${esc(r.sender_name || 'LUMOS')}</code> にする（パスワードは依頼者から直接受け取り、ここには書かない）<br>
          <b>デモで確認</b>：<button class="sm" data-test="1">自分にテストメールを送る</button> <a class="btn sm" href="${DEMO_URL}" target="_blank" rel="noopener">デモを開く</a>
        </div>
        <label class="small">対応メモ<input data-note="${esc(r.id)}" value="${esc(r.dev_note || '')}" placeholder="例：12/20 設定済み、テスト送信OK"></label>
        <div class="actions"><button class="sm ghost" data-sr="${esc(r.id)}" data-to="rejected">見送る</button></div>`}
      </div>`;
    };
    box.innerHTML = `<h2>差出人メールアドレスの変更依頼${open.length ? `<span class="lz-tag lz-new">未完了 ${open.length}件</span>` : ''}</h2>
      <div class="card small">いまの差出人：<b>${esc(st.sender_email || 'Supabase標準（未設定）')}</b>${st.sender_name ? `（${esc(st.sender_name)}）` : ''}</div>
      ${open.map(card).join('') || '<div class="card muted small">対応中の依頼はありません。</div>'}
      ${(list || []).length > open.length ? A.fsec('終わった依頼', `${(list || []).length - open.length}件`, (list || []).filter((r) => !open.includes(r)).map(card).join('')) : ''}
      <div class="card"><label class="small">店舗の画面に出す Halo担当者の連絡先<input id="haloContact" value="${esc(st.halo_contact || '')}" placeholder="例：Halo 永松（電話・メール・LINEなど）"></label><div class="actions"><button class="sm" id="saveContact">保存</button></div></div>`;
    const setStatus = async (id, to) => {
      const r = list.find((x) => x.id === id);
      const note = (box.querySelector(`[data-note="${id}"]`) || {}).value || r.dev_note || null;
      if (to === 'rejected' && !A.confirm('この依頼を見送りにしますか？')) return;
      if (to === 'done' && !A.confirm(`依頼者に連絡しましたか？\n完了にすると、いまの差出人を「${r.sender_email}」として記録します。`)) return;
      chk(await A.sb.from('sender_requests').update({ status: to, dev_note: note }).eq('id', id));
      if (to === 'done') {
        chk(await A.sb.from('app_settings').upsert([{ key: 'sender_email', value: r.sender_email, updated_by: M().user_id }, { key: 'sender_name', value: r.sender_name || 'LUMOS', updated_by: M().user_id }], { onConflict: 'key' }));
      }
      A.toast(`「${SR_STATUS[to]}」にしました`);
      await A.loadExtra(); drawDevRequests(box); A.render();
    };
    box.querySelectorAll('[data-sr]').forEach((b) => (b.onclick = () => setStatus(b.dataset.sr, b.dataset.to).catch((e) => A.toast(e.message, true))));
    box.querySelectorAll('[data-test]').forEach((b) => (b.onclick = async () => {
      try {
        chk(await A.sb.auth.signInWithOtp({ email: M().email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } }));
        A.toast(`${M().email} にテストのログインメールを送りました。差出人と文面を確かめてください`);
      } catch (e) { A.toast(e.message, true); }
    }));
    box.querySelector('#saveContact').onclick = async () => {
      try { chk(await A.sb.from('app_settings').upsert({ key: 'halo_contact', value: box.querySelector('#haloContact').value.trim(), updated_by: M().user_id }, { onConflict: 'key' })); A.toast('保存しました'); } catch (e) { A.toast(e.message, true); }
    };
  }

  // ---------- 店舗の画面：お客様へ送られるメールアドレス（差出人） ----------
  async function drawSenderBox(box) {
    if (!box) return;
    const [list, st] = await Promise.all([A.sb.from('sender_requests').select('*').order('created_at', { ascending: false }).limit(5).then(chk), appSetting(['sender_email', 'sender_name', 'halo_contact'])]);
    const open = (list || []).filter((r) => !['done', 'rejected', 'cancelled'].includes(r.status));
    box.innerHTML = `<h2>お客様へ送られるメールアドレス（差出人）</h2>
      <div class="card">
        <div class="small">会員の登録・ログインのときにお客様へ届くメールの差出人です。ログインに使うメールアドレスとは別のものです。</div>
        <div style="margin-top:6px">いまの差出人：<b>${esc(st.sender_email || '未設定（仮の送信元から送っています）')}</b>${st.sender_name ? `（表示名：${esc(st.sender_name)}）` : ''}</div>
        ${open.map((r) => `<div class="lz-row small" style="margin-top:8px"><div>依頼中：<b>${esc(r.sender_email)}</b>（${esc(A.fmtDT(r.created_at))}）</div><span class="lz-tag">${esc(SR_STATUS[r.status])}</span></div>`).join('')}
        <div class="lz-note small">${esc(SR_NOTE)}${st.halo_contact ? `<br>Halo担当者の連絡先：<b>${esc(st.halo_contact)}</b>` : ''}</div>
        <div class="actions"><button class="sm primary" id="srNew">差出人のメールアドレスを登録する</button></div>
      </div>`;
    box.querySelector('#srNew').onclick = () => {
      A.sheet(`<h2>差出人のメールアドレスを登録</h2>
        <p class="small">お客様へ送られるメールの差出人にしたいアドレスを登録してください。ログインに使うメールアドレスとは別のものです。</p>
        <form id="srf">
          <label>差出人にするメールアドレス<input type="email" name="sender_email" required placeholder="例：lumos.bar@gmail.com"></label>
          <label>差出人の表示名<input name="sender_name" maxlength="40" value="LUMOS" placeholder="例：LUMOS"></label>
          <label>連絡先（Halo担当者から連絡するときの、担当者名と電話番号またはメール）<input name="contact" maxlength="100" required placeholder="例：山田 090-0000-0000"></label>
          <label>メモ（任意）<textarea name="note" rows="2"></textarea></label>
          <p class="small st-no">このアプリには、メールのパスワードを入力しないでください。設定に必要なことは、Halo担当者から直接ご案内します。</p>
          <div class="actions"><button class="primary">登録する</button></div>
        </form>`);
      document.getElementById('srf').onsubmit = async (e) => {
        e.preventDefault();
        const v = A.form(e.target);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.sender_email)) { A.toast('メールアドレスの形が正しくありません', true); return; }
        try {
          chk(await A.sb.from('sender_requests').insert({ sender_email: v.sender_email, sender_name: v.sender_name || 'LUMOS', contact: v.contact, note: v.note, store_id: M().staff_store_id || null }));
          A.sheet(`<h2>登録しました</h2><p>${esc(SR_NOTE)}</p>${st.halo_contact ? `<p>Halo担当者の連絡先：<b>${esc(st.halo_contact)}</b></p>` : ''}<p class="small muted">設定が終わると、この画面の「いまの差出人」が変わります。</p>`);
          drawSenderBox(box);
        } catch (x) { A.toast(x.message, true); }
      };
    };
  }

  // ---------- 開発者メニュー（管理者のみ） ----------
  A.views.dev = {
    tab: 'mypage',
    render() {
      if (!isAdmin() && !isDev()) return '<div class="card">開発者メニューは、Halo担当者とLUMOSの管理者のみ使えます。</div>';
      const on = document.body.classList.contains('lz-check-overflow');
      return {
        html: `<h1>開発者メニュー</h1>
        <div class="card small">
          <div>アカウント：${esc(M().email || '')}（No.${esc(M().member_no || '')}）</div>
          <div>接続先：${esc((window.LUMOS_CONFIG || {}).url || '')}</div>
          <div>接続確認：<b id="dvConn">確認中…</b></div>
        </div>
        ${isDev() ? '<section class="lz-sec" id="devReq"><h2>差出人メールアドレスの変更依頼</h2><div class="muted small">読み込み中…</div></section>' : ''}
        ${isDev() ? `<section class="lz-sec"><h2>応援pt</h2><div class="card"><div class="small">いまの設定：<b id="dvPt">確認中…</b></div>
          <p class="small muted">応援ptは、法律・規約・発行する会社の確認がすべて終わってから使います。使わない設定のあいだは、応援（ひとこと・公開/非公開）だけが使え、ptの販売・送る・使うはサーバー側で止まります。</p>
          <div class="actions"><button class="sm" id="dvPtBtn" disabled>切り替える</button></div></div></section>` : ''}
        ${isAdmin() ? '<a class="card link" href="#/admin"><div class="title">LUMOS 管理</div><div class="small muted">チーム・会員・店舗スタッフの承認・クーポンの出し方</div></a>' : ''}
        <a class="card link" href="#/store"><div class="title">店舗の画面</div><div class="small muted">会員番号でクーポンを確認・使用済みにする</div></a>
        <a class="card link" href="#/home"><div class="title">会員の画面</div></a>
        <div class="card"><label class="lz-check"><input type="checkbox" id="dvOv" ${on ? 'checked' : ''}><span><b>文字のはみ出しチェック</b><span class="small muted">枠からはみ出している文字・ボタンを赤い線で囲みます（この端末だけ）</span></span></label>
          <div id="dvOvN" class="small"></div></div>
        <button class="block" data-act="logout">ログアウト</button>`,
        after: (root) => {
          if (isDev()) drawDevRequests(root.querySelector('#devReq'));
          if (isDev()) {
            const lab = root.querySelector('#dvPt'), btn = root.querySelector('#dvPtBtn');
            appSetting(['pt_enabled']).then((st) => {
              const on = st.pt_enabled === 'true';
              lab.textContent = on ? '使う' : '使わない';
              btn.disabled = false; btn.textContent = on ? '使わない設定にする' : '使う設定にする';
              btn.onclick = async () => {
                if (!A.confirm(on ? '応援ptを使わない設定にします。販売・送る・使うができなくなります（ptの残高は消えません）。よろしいですか？' : '応援ptを使う設定にします。法律・規約・発行する会社の確認がすべて終わっていますか？')) return;
                try { chk(await A.sb.from('app_settings').upsert({ key: 'pt_enabled', value: on ? 'false' : 'true', updated_by: M().user_id }, { onConflict: 'key' })); await A.loadCheer(); A.toast('切り替えました'); A.render(); } catch (e) { A.toast(e.message, true); }
              };
            }).catch((e) => { lab.textContent = `エラー：${e.message}`; });
          }
          A.sb.from('stores').select('id', { count: 'exact', head: true }).then((r) => { const el = root.querySelector('#dvConn'); if (el) el.textContent = r.error ? `エラー：${r.error.message}` : 'OK'; });
          const cb = root.querySelector('#dvOv');
          const mark = () => { const n = A.markOverflow(); root.querySelector('#dvOvN').textContent = cb.checked ? `この画面ではみ出し ${n} か所` : ''; };
          cb.onchange = () => { document.body.classList.toggle('lz-check-overflow', cb.checked); try { localStorage.setItem('lz_ov', cb.checked ? '1' : ''); } catch (e) { /* noop */ } mark(); };
          mark();
        },
        on: { logout: async () => { await A.sb.auth.signOut(); A.L.member = null; A.me = null; A.renderLogin('top'); } },
      };
    },
  };
  // はみ出しの検出：文字や子要素が枠より広い・高い要素に印を付ける
  A.markOverflow = () => {
    document.querySelectorAll('.lz-ov').forEach((e) => e.classList.remove('lz-ov'));
    if (!document.body.classList.contains('lz-check-overflow')) return 0;
    let n = 0;
    document.querySelectorAll('#app *, .topbar *, .tabbar *').forEach((e) => {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || /auto|scroll/.test(cs.overflowX)) return;
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !e.closest('.scroll,pre,table')) { e.classList.add('lz-ov'); n++; }
    });
    return n;
  };
  try { if (localStorage.getItem('lz_ov')) document.body.classList.add('lz-check-overflow'); } catch (e) { /* noop */ }

  // ---------- 会員証 ----------
  const memberCard = (big) => {
    const m = M();
    return `<a class="lz-card${big ? ' big' : ''}" href="#/card">
      <div class="lz-card-top"><span class="lz-card-no">MEMBER No. ${String(m.member_no || '').padStart(4, '0')}</span>${A.lumosMark(big ? 40 : 28)}</div>
      <div class="lz-card-name">${esc(m.name || '')}</div>
      <div class="lz-card-sub">${esc((A.myTeam() || {}).name || 'チーム未登録')}・${esc(POS_LABEL[m.position_type] || '')}${m.is_team_leader ? '・チームの代表' : ''}</div>
      <span class="lz-card-btn">提示でクーポン利用</span>
    </a>`;
  };
  const couponCard = (c, showBtn = true) => {
    const st = couponState(c);
    const tag = { used: `使用済み ${fmtD(jstDate(c.used_at))}`, expired: '期限切れ', void: '取り消し' }[st];
    return `<div class="lz-coupon ${st}">
      <div class="lz-coupon-l">${ic('trophy')}</div>
      <div class="lz-coupon-b"><div class="lz-coupon-t">${esc(c.title)}</div><div class="lz-coupon-v">${esc(c.benefit)}</div>
      <div class="small muted">${esc(c.reason || '')}${c.expires_at ? `・期限 ${fmtD(jstDate(c.expires_at))}` : ''}・${esc(storesText(c.store_ids))}</div></div>
      ${tag ? `<span class="lz-tag">${esc(tag)}</span>` : showBtn ? `<button class="primary sm" data-act="showCoupon" data-id="${esc(c.id)}">使う</button>` : ''}
    </div>`;
  };
  const showCoupon = (id) => {
    const c = A.X.coupons.find((x) => x.id === id);
    if (!c) return;
    A.sheet(`<div class="lz-show">
      <div class="small muted">お店の人にこの画面を見せてください</div>
      ${memberCard(true)}
      <div class="lz-show-c"><div class="lz-coupon-t">${esc(c.title)}</div><div class="lz-show-v">${esc(c.benefit)}</div>
      <div class="lz-show-code">確認コード <b>${esc(c.id.slice(0, 8).toUpperCase())}</b></div>
      <div class="small muted">${esc(c.reason || '')}・${esc(storesText(c.store_ids))}${c.expires_at ? `・期限 ${fmtD(jstDate(c.expires_at))}` : ''}</div></div>
      <p class="small muted">お店の人が「使用済み」にすると、このクーポンは使えなくなります。</p>
      <div class="actions"><button data-act="reloadCoupon">使用済みになったか確認する</button></div></div>`, {
      reloadCoupon: async () => { await A.loadExtra(); const n = A.X.coupons.find((x) => x.id === id); if (n && n.used_at) { A.closeSheet(); A.toast('使用済みになりました'); A.render(); } else A.toast('まだ使用済みになっていません'); },
    });
  };

  // ---------- ホーム ----------
  A.views.home = {
    tab: 'home',
    render() {
      const today = A.today();
      const mine = M().team_id;
      const nextGames = (A.viewingOther() ? [] : A.S.games).filter((g) => (g.date || '') >= today && g.status !== 'final').sort((a, b) => (a.date + (a.start_time || '')).localeCompare(b.date + (b.start_time || ''))).slice(0, 2);
      const lastGame = (A.viewingOther() ? [] : A.S.games).find((g) => g.status === 'final');
      const open = A.X.posts.filter((p) => p.status === 'open' && p.date >= today && p.team_id !== mine).slice(0, 3);
      const myPosts = A.X.posts.filter((p) => p.team_id === mine && p.status === 'open' && p.date >= today);
      const newApplies = A.X.applies.filter((a) => a.status === 'pending' && myPosts.some((p) => p.id === a.post_id)).length;
      const slots = A.X.slots.filter((s) => s.status !== 'reserved').slice(0, 3);
      const cs = usable();
      const gname = (id) => (A.X.grounds.find((g) => g.id === id) || {}).name || '';
      return {
        html: `
        ${A.X.live.length ? `<section class="lz-sec"><h2><span class="lz-livetag"><i aria-hidden="true"></i>LIVE中</span>いま行われている試合</h2>
          ${A.X.live.map((g) => `<a class="card link lz-row" href="#/live/${esc(g.game_id)}"><div><div class="title">${esc(g.team_name)} vs ${esc(g.opp_name || '相手チーム')}</div><div class="small muted">${esc(g.ballpark || '')}${g.start_time ? ` ${esc(g.start_time)}〜` : ''}</div></div><span class="btn sm primary">見る</span></a>`).join('')}</section>` : ''}
        ${memberCard(false)}
        ${A.cheerHome ? A.cheerHome() : ''}
        <section class="lz-sec"><h2>${ic('trophy')}試合結果のクーポン<a class="lz-more" href="#/coupons">すべて</a></h2>
          ${cs.length ? cs.slice(0, 2).map((c) => couponCard(c)).join('') : '<div class="card muted small">使えるクーポンはありません。試合結果を確定すると、条件に合った人にクーポンが届きます。</div>'}
          ${cs.length > 2 ? `<div class="small muted">ほか ${cs.length - 2} 枚</div>` : ''}
        </section>
        <section class="lz-sec"><h2>${ic('cal')}次の試合<a class="lz-more" href="#/games">試合</a></h2>
          ${nextGames.length ? nextGames.map((g) => `<a class="card link" href="#/game/${esc(g.id)}"><div class="title">${fmtD(g.date)} vs ${esc(A.teamName(g.opp_team_id, '相手未定'))}</div><div class="small muted">${esc(g.ballpark || '')} ${esc(g.start_time || '')}</div></a>`).join('') : '<div class="card muted small">予定している試合はありません。</div>'}
          ${lastGame ? (() => { const l = A.gameLine(lastGame); return `<a class="card link" href="#/game/${esc(lastGame.id)}"><div class="small muted">前の試合</div><div class="title">${fmtD(lastGame.date)} vs ${esc(A.teamName(lastGame.opp_team_id))}　${l.our}-${l.opp} ${esc(l.res)}</div></a>`; })() : ''}
        </section>
        <section class="lz-sec"><h2>${ic('ball')}練習試合の募集<a class="lz-more" href="#/places">すべて</a></h2>
          ${newApplies ? `<a class="card link lz-alert" href="#/places">自チームの募集に、返事待ちの申し込みが ${newApplies} 件あります</a>` : ''}
          ${open.length ? open.map((p) => `<div class="card lz-row"><div><div class="title">${fmtD(p.date)} ${esc(slotText(p.time_slot))}</div><div class="small muted">${esc(A.lteamName(p.team_id))}・${esc(gname(p.ground_id) || p.place_note || '場所未定')}</div></div>${A.canWriteTeam() ? `<a class="btn primary sm" href="#/places?apply=${esc(p.id)}">申込</a>` : ''}</div>`).join('') : '<div class="card muted small">いま募集している練習試合はありません。</div>'}
        </section>
        <section class="lz-sec"><h2>${ic('pin')}グラウンド・練習場所<a class="lz-more" href="#/places#grounds">すべて</a></h2>
          ${slots.length ? slots.map((s) => `<div class="card lz-row"><div><div class="title">${fmtD(s.date)} ${esc(slotText(s.time_slot))} ${esc(gname(s.ground_id))}</div><div class="small muted">${esc(GS_LABEL[s.status])}${s.team_id ? `・${esc(A.lteamName(s.team_id))}` : ''}</div></div></div>`).join('') : '<div class="card muted small">空き・使いたい場所の情報はありません。</div>'}
        </section>
        <section class="lz-sec"><a class="card link" href="#/shared"><div class="title">${ic('eye')}他チームの記録を見る</div><div class="small muted">非公開にしていないチームの試合結果・成績</div></a></section>`,
        on: { showCoupon: (el) => showCoupon(el.dataset.id) },
      };
    },
  };

  A.views.card = {
    tab: 'home',
    render() {
      const cs = usable();
      return {
        html: `${memberCard(true)}<p class="small muted center">お店でこの画面を見せると、会員番号でクーポンを確認できます。</p>
        <section class="lz-sec"><h2>${ic('trophy')}使えるクーポン（${cs.length}枚）</h2>${cs.map((c) => couponCard(c)).join('') || '<div class="card muted small">ありません</div>'}</section>`,
        on: { showCoupon: (el) => showCoupon(el.dataset.id) },
      };
    },
  };

  // ---------- クーポン ----------
  A.views.coupons = {
    tab: 'coupons',
    render() {
      const cs = usable();
      const past = A.X.coupons.filter((c) => couponState(c) !== 'ok');
      const rules = A.X.rules.filter((r) => r.active);
      return {
        html: `<h1>クーポン</h1>
        <section class="lz-sec"><h2>使えるクーポン（${cs.length}枚）</h2>${cs.map((c) => couponCard(c)).join('') || '<div class="card muted small">使えるクーポンはありません。</div>'}</section>
        ${A.fsec('使用済み・期限切れ', `${past.length}枚`, past.map((c) => couponCard(c, false)).join('') || '<div class="muted small">ありません</div>')}
        ${A.fsec('クーポンがもらえる条件', `${rules.length}件`, rules.length ? `<table class="lz-t"><tr><th>条件</th><th>受け取る人</th><th>内容</th></tr>${rules.map((r) => `<tr><td>${esc(r.name)}<div class="small muted">${esc((TRIG[r.trigger_kind] || [])[1] || r.trigger_kind)}${r.threshold ? `（${r.threshold}）` : ''}</div></td><td>${esc(r.trigger_kind === 'match_made' ? '両チームの選手' : RECIP[r.recipients] || r.recipients)}</td><td>${esc(r.benefit)}<div class="small muted">${esc(storesText(r.store_ids))}${r.valid_days ? `・${r.valid_days}日間` : ''}</div></td></tr>`).join('')}</table>` : '<div class="muted small">まだ設定されていません。</div>')}`,
        on: { showCoupon: (el) => showCoupon(el.dataset.id) },
      };
    },
  };

  // ---------- 練習試合・グラウンド ----------
  const groundOptions = (cur) => `${A.opt('', '（未定・下に入力）', cur || '')}${A.X.grounds.map((g) => A.opt(g.id, g.name, cur || '')).join('')}`;
  const slotSelect = (name, cur) => `<select name="${name}">${Object.entries(SLOT_LABEL).map(([v, l]) => A.opt(v, l, cur || 'all')).join('')}</select>`;
  A.views.places = {
    tab: 'places',
    render(r) {
      const today = A.today();
      const mine = M().team_id;
      const canW = A.canWriteTeam() && !!mine;
      const gname = (id) => (A.X.grounds.find((g) => g.id === id) || {}).name || '';
      const posts = A.X.posts.filter((p) => p.date >= today || p.status === 'matched');
      const appliesOf = (pid) => A.X.applies.filter((a) => a.post_id === pid && a.status !== 'withdrawn');
      const ST = { open: '募集中', matched: '成立', closed: '締め切り' };
      const postCard = (p) => {
        const own = p.team_id === mine;
        const aps = appliesOf(p.id);
        const myAp = aps.find((a) => a.team_id === mine);
        return `<div class="card">
          <div class="lz-row"><div><div class="title">${fmtD(p.date)} ${esc(slotText(p.time_slot))}</div>
          <div class="small muted">${esc(A.lteamName(p.team_id))}・${esc(gname(p.ground_id) || p.place_note || '場所未定')}</div></div>
          <span class="lz-tag ${p.status}">${ST[p.status]}${p.status === 'matched' ? `：${esc(A.lteamName(p.matched_team_id))}` : ''}</span></div>
          ${p.note ? `<div class="small">${esc(p.note)}</div>` : ''}
          ${own ? `${aps.length ? `<div class="lz-aps">${aps.map((a) => `<div class="lz-row"><div class="small"><b>${esc(A.lteamName(a.team_id))}</b>${a.note ? `：${esc(a.note)}` : ''}<span class="muted">（${{ pending: '返事待ち', accepted: '成立', declined: '見送り' }[a.status] || ''}）</span></div>${a.status === 'pending' && p.status === 'open' && canW ? `<span><button class="primary sm" data-act="accept" data-id="${esc(a.id)}">受ける</button> <button class="sm" data-act="decline" data-id="${esc(a.id)}">見送る</button></span>` : ''}</div>`).join('')}</div>` : '<div class="small muted">まだ申し込みはありません</div>'}
            ${p.status === 'open' && canW ? `<div class="actions"><button class="sm ghost" data-act="closePost" data-id="${esc(p.id)}">募集を締め切る</button></div>` : ''}`
            : p.status === 'open' && canW ? (myAp ? `<div class="small muted">申し込み済み（${{ pending: '返事待ち', accepted: '成立', declined: '見送り' }[myAp.status]}）${myAp.status === 'pending' ? ` <button class="sm ghost" data-act="withdraw" data-id="${esc(myAp.id)}">取り下げる</button>` : ''}</div>` : `<div class="actions"><button class="primary sm" data-act="apply" data-id="${esc(p.id)}">申し込む</button></div>`) : ''}
        </div>`;
      };
      const gslots = (gid) => A.X.slots.filter((s) => s.ground_id === gid);
      const html = `<h1>練習試合・グラウンド</h1>
        <section class="lz-sec"><h2>${ic('ball')}練習試合の募集${canW ? '<button class="sm primary lz-more" data-act="newPost">募集を出す</button>' : ''}</h2>
          ${posts.length ? posts.map(postCard).join('') : '<div class="card muted small">募集はありません。</div>'}
        </section>
        <section class="lz-sec" id="grounds"><h2>${ic('pin')}グラウンド・練習場所<button class="sm lz-more" data-act="newGround">場所を登録</button></h2>
          ${A.X.grounds.length ? A.X.grounds.map((g) => `<div class="card">
            <div class="lz-row"><div><div class="title">${esc(g.name)}</div><div class="small muted">${esc(g.address || '')}${A.safeUrl(g.map_url) ? ` <a href="${esc(A.safeUrl(g.map_url))}" target="_blank" rel="noopener">地図</a>` : ''}</div></div>
            <button class="sm" data-act="newSlot" data-id="${esc(g.id)}">使用予定を登録</button></div>
            ${g.booking_note ? `<div class="small">予約：${esc(g.booking_note)}</div>` : ''}
            ${gslots(g.id).length ? `<table class="lz-t">${gslots(g.id).map((s) => `<tr><td>${fmtD(s.date)} ${esc(slotText(s.time_slot))}</td><td>${esc(GS_LABEL[s.status])}</td><td>${esc(s.team_id ? A.lteamName(s.team_id) : '')}${s.note ? `<div class="small muted">${esc(s.note)}</div>` : ''}</td><td>${s.created_by === M().user_id || isAdmin() ? `<button class="sm ghost" data-act="delSlot" data-id="${esc(s.id)}" >消す</button>` : ''}</td></tr>`).join('')}</table>` : '<div class="small muted">これからの使用予定はありません</div>'}
          </div>`).join('') : '<div class="card muted small">まだ場所が登録されていません。</div>'}
        </section>`;
      const applySheet = (id) => {
        const p = A.X.posts.find((x) => x.id === id);
        if (!p) return;
        A.sheet(`<h2>練習試合に申し込む</h2><div class="card"><b>${fmtD(p.date)} ${esc(slotText(p.time_slot))}</b><div class="small muted">${esc(A.lteamName(p.team_id))}・${esc(gname(p.ground_id) || p.place_note || '場所未定')}</div></div>
          <form id="apf"><label>ひとこと（任意）<textarea name="note" rows="3" placeholder="例：9時集合でお願いしたいです"></textarea></label>
          <div class="actions"><button class="primary">申し込む</button></div></form>`);
        document.getElementById('apf').onsubmit = async (e) => {
          e.preventDefault();
          try { chk(await A.sb.from('match_applies').insert({ post_id: id, team_id: mine, note: e.target.note.value.trim(), created_by: M().user_id })); A.closeSheet(); await refresh('申し込みました'); } catch (x) { A.toast(x.message, true); }
        };
      };
      return {
        html,
        after: () => { const a = r.q.get('apply'); if (a && canW) setTimeout(() => applySheet(a), 50); },
        on: {
          apply: (el) => applySheet(el.dataset.id),
          withdraw: async (el) => { chk(await A.sb.from('match_applies').update({ status: 'withdrawn' }).eq('id', el.dataset.id)); await refresh('取り下げました'); },
          decline: async (el) => { chk(await A.sb.from('match_applies').update({ status: 'declined' }).eq('id', el.dataset.id)); await refresh('見送りました'); },
          accept: async (el) => {
            const a = A.X.applies.find((x) => x.id === el.dataset.id);
            if (!a || !A.confirm(`${A.lteamName(a.team_id)} との練習試合を成立にしますか？`)) return;
            chk(await A.sb.from('match_applies').update({ status: 'accepted' }).eq('id', a.id));
            chk(await A.sb.from('match_posts').update({ status: 'matched', matched_team_id: a.team_id }).eq('id', a.post_id));
            const others = A.X.applies.filter((x) => x.post_id === a.post_id && x.id !== a.id && x.status === 'pending');
            for (const o of others) chk(await A.sb.from('match_applies').update({ status: 'declined' }).eq('id', o.id));
            let n = 0;
            try { n = chk(await A.sb.rpc('issue_match_coupons', { p_post_id: a.post_id })) || 0; } catch (x) { A.toast('クーポンの発行：' + A.jaError(x), true); }
            await refresh(`練習試合が成立しました${n ? `（クーポン ${n} 件）` : ''}`);
          },
          closePost: async (el) => { if (!A.confirm('この募集を締め切りますか？')) return; chk(await A.sb.from('match_posts').update({ status: 'closed' }).eq('id', el.dataset.id)); await refresh('締め切りました'); },
          newPost: () => {
            A.sheet(`<h2>練習試合の募集を出す</h2><form id="npf">
              <label>日付<input type="date" name="date" required min="${A.today()}"></label>
              <label>時間帯${slotSelect('time_slot', 'all')}</label>
              <label>グラウンド<select name="ground_id">${groundOptions('')}</select></label>
              <label>場所（一覧にないとき）<input name="place_note" maxlength="60" placeholder="例：相手チームのグラウンド希望"></label>
              <label>ひとこと<textarea name="note" rows="3" placeholder="例：審判は各チーム1名ずつ"></textarea></label>
              <div class="actions"><button class="primary">募集を出す</button></div></form>`);
            document.getElementById('npf').onsubmit = async (e) => {
              e.preventDefault();
              const v = A.form(e.target);
              try { chk(await A.sb.from('match_posts').insert({ team_id: mine, date: v.date, time_slot: v.time_slot, ground_id: v.ground_id || null, place_note: v.place_note, note: v.note, created_by: M().user_id })); A.closeSheet(); await refresh('募集を出しました'); } catch (x) { A.toast(x.message, true); }
            };
          },
          newGround: () => {
            A.sheet(`<h2>場所を登録</h2><form id="ngf">
              <label>名前<input name="name" required maxlength="60" placeholder="例：宇佐市平成の森公園野球場"></label>
              <label>住所<input name="address" maxlength="120"></label>
              <label>地図のURL<input name="map_url" type="url" placeholder="https://"></label>
              <label>予約の方法・連絡先<textarea name="booking_note" rows="2"></textarea></label>
              <label>メモ<textarea name="note" rows="2"></textarea></label>
              <div class="actions"><button class="primary">登録する</button></div></form>`);
            document.getElementById('ngf').onsubmit = async (e) => {
              e.preventDefault();
              const v = A.form(e.target);
              try { chk(await A.sb.from('grounds').insert({ ...v, created_by: M().user_id })); A.closeSheet(); await refresh('登録しました'); } catch (x) { A.toast(x.message, true); }
            };
          },
          newSlot: (el) => {
            const g = A.X.grounds.find((x) => x.id === el.dataset.id);
            A.sheet(`<h2>使用予定を登録</h2><div class="card"><b>${esc(g.name)}</b></div><form id="nsf">
              <label>日付<input type="date" name="date" required min="${A.today()}"></label>
              <label>時間帯${slotSelect('time_slot', 'all')}</label>
              <label>状況<select name="status">${Object.entries(GS_LABEL).map(([v, l]) => A.opt(v, l, 'reserved')).join('')}</select></label>
              ${mine && A.canWriteTeam() ? `<label class="lz-check"><input type="checkbox" name="mine" checked>${esc(A.lteamName(mine))}として登録する</label>` : ''}
              <label>メモ<input name="note" maxlength="80" placeholder="例：午後は空いています"></label>
              <div class="actions"><button class="primary">登録する</button></div></form>`);
            document.getElementById('nsf').onsubmit = async (e) => {
              e.preventDefault();
              const v = A.form(e.target);
              try { chk(await A.sb.from('ground_slots').insert({ ground_id: g.id, date: v.date, time_slot: v.time_slot, status: v.status, note: v.note, team_id: v.mine === '1' ? mine : null, created_by: M().user_id })); A.closeSheet(); await refresh('登録しました'); } catch (x) { A.toast(x.message, true); }
            };
          },
          delSlot: async (el) => { if (!A.confirm('この使用予定を消しますか？')) return; chk(await A.sb.from('ground_slots').delete().eq('id', el.dataset.id)); await refresh('消しました'); },
        },
      };
    },
  };

  // ---------- 他チームの記録 ----------
  A.views.shared = {
    tab: 'home',
    render() {
      const mine = M().team_id;
      const list = A.L.teams.filter((t) => t.active && t.id !== mine);
      const row = (t) => {
        const ok = A.teamShared(t);
        const note = isAdmin() && t.hide_scores ? '（非公開。管理者のため見られます）' : ok ? (t.hide_players ? '試合のスコアを公開（選手名は非公開）' : '試合のスコア・選手名を公開') : '非公開';
        return `<div class="card lz-row"><div><div class="title">${esc(t.name)}</div><div class="small muted">${esc(note)}</div></div>${ok ? `<button class="sm primary" data-act="view" data-id="${esc(t.id)}">見る</button>` : ''}</div>`;
      };
      return {
        html: `<h1>他チームの記録</h1><p class="small muted">各チームの「非公開設定」に従って表示します。見ている間は記録を変更できません。</p>${list.map(row).join('') || '<div class="card muted small">ほかのチームはありません</div>'}`,
        on: { view: async (el) => { await A.viewTeam(el.dataset.id); } },
      };
    },
  };

  // ---------- マイページ ----------
  A.views.mypage = {
    tab: 'mypage',
    render() {
      const m = M();
      const t = A.myTeam();
      const lead = A.isLeaderL() && t;
      const pv = lead ? `<section class="lz-sec"><h2>${ic('lock')}非公開設定（${esc(t.name)}）</h2>
        <div class="card"><p class="small muted">チェックを入れた項目は、他チームの会員には見えません。LUMOSの管理者は、設定にかかわらずすべて見られます。</p>
        <form id="pvf">${A.PRIVACY_ITEMS.map(([k, l, d]) => `<label class="lz-check"><input type="checkbox" name="${k}" ${t[k] ? 'checked' : ''}><span><b>${esc(l)}</b><span class="small muted">${esc(d)}</span></span></label>`).join('')}
        <p class="small muted">予定・出欠・チーム内の連絡は、設定にかかわらず他チームには見えません。</p>
        <div class="actions"><button class="primary">保存する</button></div></form></div></section>` : t ? `<section class="lz-sec"><h2>${ic('lock')}非公開設定</h2><div class="card small">${A.PRIVACY_ITEMS.map(([k, l]) => `${esc(l)}：<b>${t[k] ? '非公開' : '公開'}</b>`).join('<br>')}<div class="muted">変更はチームの代表が行います。</div></div></section>` : '';
      return {
        html: `<h1>マイページ</h1>${memberCard(false)}
        <section class="lz-sec"><h2>${ic('team')}会員の情報</h2><div class="card"><form id="mf">
          ${nameFields(m.name, m.kana)}
          <label>誕生日（任意。誕生日クーポンに使います）<input type="date" name="birthday" value="${esc(m.birthday || '')}"></label>
          <div class="small muted">メールアドレス：${esc(m.email || '')}<br>チーム・立場の変更は、LUMOSの管理者に依頼してください。</div>
          <div class="actions"><button class="primary">保存する</button></div></form></div></section>
        <section class="lz-sec"><h2>${ic('lock')}ログイン</h2><div class="card">
          <div class="small">メールアドレス：<b>${esc(m.email || '')}</b><br>パスワード：数字4桁（表示はしません）</div>
          <div class="actions"><button data-act="pin">パスワードを変更する</button></div></div></section>
        ${linkBox()}
        ${pv}
        <section class="lz-sec"><h2>${ic('more')}そのほか</h2>
          ${t ? `<a class="card link" href="#/team"><div class="title">チームの選手（名簿・背番号）</div></a>` : ''}
          <a class="card link" href="#/cheers"><div class="title">届いた応援${A.ptOn && A.ptOn() ? '・応援pt' : ''}</div><div class="small muted">${A.ptOn && A.ptOn() ? 'ptの残高と期限、ptの動き' : '自分とチームに届いた応援、公開/非公開'}</div></a>
          <a class="card link" href="#/shared"><div class="title">他チームの記録</div></a>
          <a class="card link lz-linkrow" href="#/install"><span class="lz-ic-home">${A.homeIcon ? A.homeIcon(22) : ''}</span><span><span class="title">ホーム画面に追加</span><span class="small muted">スマホのホーム画面に、アプリのアイコンを置く</span></span></a>
          <a class="card link" href="#/terms"><div class="title">利用規約</div></a>
          ${isStaff() ? `<a class="card link" href="#/store"><div class="title">店舗：クーポンの確認</div><div class="small muted">会員番号でクーポンを確認し、使用済みにする</div></a>` : ''}
          ${isAdmin() ? `<a class="card link" href="#/admin"><div class="title">LUMOS 管理</div><div class="small muted">チーム・会員・クーポンの出し方・店舗</div></a>` : ''}
          ${isDev() ? `<a class="card link" href="#/dev"><div class="title">開発者メニュー（Halo）</div><div class="small muted">差出人メールアドレスの変更依頼・接続確認</div></a>` : ''}
          <button class="block" data-act="logout" style="margin-top:8px">ログアウト</button>
        </section>`,
        after: (root) => {
          root.querySelector('#mf').onsubmit = async (e) => {
            e.preventDefault();
            const v = A.form(e.target);
            const nm = readName(v);
            if (nm.err) { A.toast(nm.err, true); return; }
            try { const r = chk(await A.sb.from('members').update({ name: nm.name, kana: nm.kana, birthday: v.birthday || null }).eq('user_id', m.user_id).select().single()); A.L.member = r; A.me.name = r.name; await A.syncPlayerName(); A.toast('保存しました'); A.render(); } catch (x) { A.toast(x.message, true); }
          };
          const pvf = root.querySelector('#pvf');
          if (pvf) pvf.onsubmit = async (e) => {
            e.preventDefault();
            try { await A.setTeamPrivacy(t.id, pvf.hide_scores.checked, pvf.hide_players.checked); A.toast('非公開設定を保存しました'); A.render(); } catch (x) { A.toast(x.message, true); }
          };
        },
        on: {
          logout: async () => { if (!A.confirm('ログアウトしますか？')) return; await A.sb.auth.signOut(); A.L.member = null; A.L.hasPin = false; A.me = null; A.renderLogin('top'); },
          pin: () => A.renderPinSetup({ change: true }),
          link: async () => {
            const sel = document.getElementById('lkSel');
            if (!sel || !sel.value) { A.toast('選手を選んでください', true); return; }
            const p = (A.S.players || []).find((x) => x.id === sel.value);
            if (!A.confirm(`このアカウントを、名簿の「${p ? p.name : ''}」と紐付けます。よろしいですか？`)) return;
            try { await A.linkPlayer(sel.value); A.toast('紐付けました'); A.render(); } catch (x) { A.toast(x.message, true); }
          },
        },
      };
    },
  };
  // マイページ：アカウントと、チームの選手名簿（登録選手）の紐付け
  function linkBox() {
    const m = M();
    if (!A.S || !m.team_id || !['player', 'ob'].includes(m.position_type) || A.viewingOther()) return '';
    const ps = (A.S.players || []).filter((p) => p.team_id === m.team_id && !p._hidden);
    const mine = ps.find((p) => p.member_id === m.user_id);
    const free = ps.filter((p) => !p.member_id);
    return `<section class="lz-sec"><h2>${ic('team')}選手名簿との紐付け</h2><div class="card">
      <div class="small">いま紐付いている選手：<b>${mine ? esc(mine.name) : 'なし'}</b>${mine ? `（背番号 ${esc(A.numberOf(mine.id) || 'なし')}）` : ''}</div>
      <p class="small muted">スコアや成績は、紐付いた選手のものとして記録されます。チームの代表が先に名簿へ登録していた選手が自分のときは、ここで選び直してください。</p>
      ${free.length ? `<select id="lkSel">${A.opt('', '名簿の選手を選ぶ', '')}${free.map((p) => A.opt(p.id, p.name + (p.active === '0' ? '（OB・引退）' : ''), '')).join('')}</select>
      <div class="actions"><button data-act="link">この選手と紐付ける</button></div>` : '<p class="small muted">紐付けできる選手（まだだれとも紐付いていない選手）は名簿にいません。</p>'}
    </div></section>`;
  }

  // ---------- 店舗：クーポンの確認 ----------
  A.views.store = {
    tab: 'mypage',
    render() {
      if (!isStaff()) return '<div class="card">店舗スタッフのみ使えます。</div>';
      const fixed = M().staff_store_id;
      const st = A._storeSel || fixed || (A.L.stores[0] || {}).id;
      return {
        html: `<h1>店舗：クーポンの確認</h1>
        <div class="card"><form id="sf">
          <label>お店${fixed && !isAdmin() ? `<div class="lz-val">${esc(storeName(fixed))}</div><input type="hidden" name="store" value="${esc(fixed)}">` : `<select name="store">${A.L.stores.filter((s) => s.active).map((s) => A.opt(s.id, s.name, st)).join('')}</select>`}</label>
          <label>会員番号<input name="no" inputmode="numeric" required placeholder="会員証の MEMBER No."></label>
          <div class="actions"><button class="primary">確認する</button></div></form></div>
        <div id="sres"></div>
        <section class="lz-sec" id="senderBox"></section>
        ${M().position_type === 'staff' ? '<button class="block" id="sLogout" style="margin-top:16px">ログアウト</button>' : ''}`,
        after: (root) => {
          const res = root.querySelector('#sres');
          const show = async (no, store) => {
            const mem = chk(await A.sb.rpc('find_member_by_no', { p_no: Number(no) }));
            const m = (mem || [])[0];
            if (!m) { res.innerHTML = '<div class="card st-no">その会員番号の会員は見つかりません</div>'; return; }
            const cs = chk(await A.sb.from('coupons').select('*').eq('member_id', m.user_id).order('issued_at', { ascending: false })) || [];
            const ok = cs.filter((c) => couponState(c) === 'ok');
            res.innerHTML = `<div class="card"><div class="title">No.${String(m.member_no).padStart(4, '0')} ${esc(m.name)}</div><div class="small muted">${esc(m.team_name || '')}・${esc(POS_LABEL[m.position_type] || '')}</div></div>
              <h2>使えるクーポン（${ok.length}枚）</h2>
              ${''}${ok.map((c) => { const here = !c.store_ids.length || c.store_ids.includes(store); return `<div class="lz-coupon"><div class="lz-coupon-b"><div class="lz-coupon-t">${esc(c.title)}</div><div class="lz-coupon-v">${esc(c.benefit)}</div><div class="small muted">確認コード ${esc(c.id.slice(0, 8).toUpperCase())}・${esc(c.reason || '')}${c.expires_at ? `・期限 ${fmtD(jstDate(c.expires_at))}` : ''}</div>${here ? '' : `<div class="small st-no">この店では使えません（${esc(storesText(c.store_ids))}）</div>`}</div>${here ? `<button class="primary sm" data-use="${esc(c.id)}">使用済みにする</button>` : ''}</div>`; }).join('') || '<div class="card muted small">使えるクーポンはありません</div>'}`;
            res.insertAdjacentHTML('beforeend', '<div id="ptBox"></div>');
            if (A.drawStorePt) A.drawStorePt(res.querySelector('#ptBox'), no, store);
            res.querySelectorAll('[data-use]').forEach((b) => (b.onclick = async () => {
              if (!A.confirm('このクーポンを使用済みにしますか？元に戻せません。')) return;
              try { chk(await A.sb.rpc('use_coupon', { p_coupon_id: b.dataset.use, p_store_id: store })); A.toast('使用済みにしました'); await show(no, store); } catch (x) { A.toast(x.message, true); }
            }));
          };
          drawSenderBox(root.querySelector('#senderBox')).catch(() => {});
          const lo = root.querySelector('#sLogout');
          if (lo) lo.onclick = async () => { if (!A.confirm('ログアウトしますか？')) return; await A.sb.auth.signOut(); A.L.member = null; A.me = null; A.renderLogin('top'); };
          root.querySelector('#sf').onsubmit = async (e) => {
            e.preventDefault();
            const v = A.form(e.target);
            A._storeSel = v.store;
            try { await show(v.no, v.store); } catch (x) { A.toast(x.message, true); }
          };
        },
      };
    },
  };

  // ---------- LUMOS 管理 ----------
  A.views.admin = {
    tab: 'mypage',
    render() {
      if (!isAdmin()) return '<div class="card">LUMOSの管理者のみ使えます。</div>';
      return {
        html: `<h1>LUMOS 管理</h1><div id="adm"><p class="muted">読み込み中…</p></div>`,
        after: () => drawAdmin(),
      };
    },
  };
  async function drawAdmin() {
    const box = document.getElementById('adm');
    if (!box) return;
    const [members, coupons, teams, stores] = await Promise.all([
      A.sb.from('members').select('*').order('member_no'),
      A.sb.from('coupons').select('*').order('issued_at', { ascending: false }).limit(100),
      A.sb.from('teams').select('*').order('sort').order('name'),
      A.sb.from('stores').select('*').order('sort'),
    ]).then((r) => r.map(chk));
    A.L.teams = teams || []; A.L.stores = stores || [];
    const memName = (id) => ((members || []).find((m) => m.user_id === id) || {}).name || '';
    const pendingStaff = (members || []).filter((m) => m.position_type === 'staff' && m.status === 'pending');
    const teamCount = (id) => (members || []).filter((m) => m.team_id === id).length;
    box.innerHTML = `
      ${pendingStaff.length ? `<div class="card lz-alert"><div class="title">店舗スタッフの承認待ち ${pendingStaff.length}人</div>${pendingStaff.map((m) => `<div class="lz-row" style="margin-top:6px"><div class="small"><b>${esc(m.name)}</b>（${esc(storeName(m.requested_store_id))}）<br><span class="muted">${esc(m.email)}</span></div><span><button class="sm primary" data-a="approve" data-id="${esc(m.user_id)}">承認</button> <button class="sm" data-a="reject" data-id="${esc(m.user_id)}">見送る</button></span></div>`).join('')}</div>` : ''}
      ${A.fsec('チーム', `${A.L.teams.length}チーム`, `<button class="sm primary" data-a="team">チームを追加</button>
        <table class="lz-t"><tr><th>チーム</th><th>会員</th><th>非公開</th><th></th></tr>${A.L.teams.map((t) => `<tr class="${t.active ? '' : 'muted'}"><td>${esc(t.name)}${t.active ? '' : '（停止）'}</td><td>${teamCount(t.id)}</td><td class="small">${t.hide_scores ? 'スコア' : ''}${t.hide_scores && t.hide_players ? '・' : ''}${t.hide_players ? '選手名' : ''}${!t.hide_scores && !t.hide_players ? 'なし' : ''}</td><td><button class="sm" data-a="team" data-id="${esc(t.id)}">編集</button> <button class="sm" data-a="view" data-id="${esc(t.id)}">記録</button></td></tr>`).join('')}</table>`, true)}
      ${A.fsec('会員', `${(members || []).length}人`, `<table class="lz-t"><tr><th>No.</th><th>名前</th><th>チーム・立場</th><th></th></tr>${(members || []).map((m) => `<tr class="${m.status === 'active' ? '' : 'muted'}"><td>${m.member_no}</td><td>${esc(m.name)}<div class="small muted">${esc(m.kana || '')}<br>${esc(m.email)}</div></td><td class="small">${esc(A.lteamName(m.team_id) || '—')}<br>${esc(POS_ALL[m.position_type] || '')}${m.is_team_leader ? '・代表' : ''}${m.is_admin ? '・管理者' : ''}${m.staff_store_id ? `・${esc(storeName(m.staff_store_id))}スタッフ` : ''}${m.status !== 'active' ? `・${m.status === 'pending' ? '承認待ち' : '停止'}` : ''}</td><td><button class="sm" data-a="member" data-id="${esc(m.user_id)}">編集</button></td></tr>`).join('')}</table>`)}
      ${A.fsec('クーポンの出し方', `${A.X.rules.length}件`, `<button class="sm primary" data-a="rule">出し方を追加</button>
        <table class="lz-t"><tr><th>名前・条件</th><th>受け取る人</th><th>内容</th><th></th></tr>${A.X.rules.map((r) => `<tr class="${r.active ? '' : 'muted'}"><td>${esc(r.name)}<div class="small muted">${esc((TRIG[r.trigger_kind] || [])[1] || r.trigger_kind)}${r.threshold ? `：${r.threshold}` : ''}${r.game_scope !== 'all' ? `・${r.game_scope === 'official' ? '公式戦のみ' : '練習試合のみ'}` : ''}${r.active ? '' : '・停止中'}</div></td><td class="small">${esc(r.trigger_kind === 'match_made' ? '両チームの選手' : RECIP[r.recipients])}</td><td class="small">${esc(r.benefit)}<div class="muted">${esc(storesText(r.store_ids))}${r.valid_days ? `・${r.valid_days}日` : '・期限なし'}</div></td><td><button class="sm" data-a="rule" data-id="${esc(r.id)}">編集</button></td></tr>`).join('')}</table>`)}
      ${A.fsec('店舗', `${A.L.stores.length}店`, `<button class="sm primary" data-a="store">店舗を追加</button><table class="lz-t">${A.L.stores.map((s) => `<tr class="${s.active ? '' : 'muted'}"><td>${esc(s.name)}${s.active ? '' : '（停止）'}</td><td><button class="sm" data-a="store" data-id="${esc(s.id)}">編集</button></td></tr>`).join('')}</table>`)}
      ${A.fsec('発行したクーポン（新しい100件）', `${(coupons || []).length}件`, `<table class="lz-t"><tr><th>発行日</th><th>会員</th><th>クーポン</th><th>状態</th></tr>${(coupons || []).map((c) => { const s = couponState(c); return `<tr><td class="small">${fmtD(jstDate(c.issued_at))}</td><td class="small">${esc(memName(c.member_id))}</td><td class="small">${esc(c.title)}<div class="muted">${esc(c.reason || '')}</div></td><td class="small">${{ ok: '未使用', used: `使用済み<br>${esc(storeName(c.used_store_id))}`, expired: '期限切れ', void: '取り消し' }[s]}${s === 'ok' ? `<br><button class="sm ghost" data-a="void" data-id="${esc(c.id)}">取り消す</button>` : ''}</td></tr>`; }).join('')}</table>`)}`;
    box.insertAdjacentHTML('beforeend', '<div id="ptAdm"></div>');
    box.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => adminAct(b.dataset.a, b.dataset.id, members || [])));
    if (A.drawPtAdmin) A.drawPtAdmin(box.querySelector('#ptAdm'));
  }
  const checkStores = (sel) => `<div class="lz-checks">${A.L.stores.filter((s) => s.active).map((s) => `<label class="lz-check"><input type="checkbox" name="store_ids" data-multi="1" value="${esc(s.id)}" ${sel.includes(s.id) ? 'checked' : ''}>${esc(s.name)}</label>`).join('')}</div><div class="small muted">どれも選ばないと、系列店すべてで使えます。</div>`;
  async function adminAct(a, id, members) {
    const done = async (msg) => { A.closeSheet(); await A.loadMember(); await A.loadExtra(); A.toast(msg); drawAdmin(); };
    const sheetForm = (html, onSave) => {
      A.sheet(`<form id="af">${html}<div class="actions"><button class="primary">保存する</button></div></form>`);
      document.getElementById('af').onsubmit = async (e) => { e.preventDefault(); try { await onSave(A.form(e.target)); } catch (x) { A.toast(x.message, true); } };
    };
    if (a === 'view') { await A.viewTeam(id); return; }
    if (a === 'approve' || a === 'reject') {
      const m = members.find((x) => x.user_id === id);
      if (a === 'approve') {
        if (!A.confirm(`${m.name} さんを ${storeName(m.requested_store_id)} のスタッフとして承認しますか？`)) return;
        chk(await A.sb.from('members').update({ staff_store_id: m.requested_store_id, status: 'active' }).eq('user_id', id));
        A.toast('承認しました');
      } else {
        if (!A.confirm(`${m.name} さんの登録を見送り、利用停止にしますか？`)) return;
        chk(await A.sb.from('members').update({ status: 'stopped' }).eq('user_id', id));
        A.toast('見送りました');
      }
      drawAdmin(); return;
    }
    if (a === 'void') { if (!A.confirm('このクーポンを取り消しますか？')) return; chk(await A.sb.rpc('void_coupon', { p_coupon_id: id })); A.toast('取り消しました'); drawAdmin(); return; }
    if (a === 'team') {
      const t = A.L.teams.find((x) => x.id === id) || { active: true, hide_scores: true, hide_players: true, sort: 0 };
      sheetForm(`<h2>${id ? 'チームの編集' : 'チームの追加'}</h2>
        <label>チーム名<input name="name" required value="${esc(t.name || '')}"></label>
        <label>略称・読み（会員登録の検索に使います。例：さんわ、べっぷ）<input name="short_name" value="${esc(t.short_name || '')}"></label>
        <label>並び順<input name="sort" type="number" value="${esc(t.sort || 0)}"></label>
        <label>メモ<input name="note" value="${esc(t.note || '')}"></label>
        <label class="lz-check"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}>利用中（外すと会員登録のチーム一覧に出ません）</label>
        <h3>非公開設定</h3>${A.PRIVACY_ITEMS.map(([k, l, d]) => `<label class="lz-check"><input type="checkbox" name="${k}" ${t[k] ? 'checked' : ''}><span><b>${esc(l)}</b><span class="small muted">${esc(d)}</span></span></label>`).join('')}`,
      async (v) => {
        const row = { name: v.name, short_name: v.short_name, sort: Number(v.sort) || 0, note: v.note, active: v.active === '1', hide_scores: v.hide_scores === '1', hide_players: v.hide_players === '1' };
        chk(id ? await A.sb.from('teams').update(row).eq('id', id) : await A.sb.from('teams').insert(row));
        await done('保存しました');
      });
    }
    if (a === 'member') {
      const m = members.find((x) => x.user_id === id);
      sheetForm(`<h2>会員の編集</h2><div class="card"><b>No.${m.member_no} ${esc(m.name)}</b><div class="small muted">${esc(m.email)}</div></div>
        ${nameFields(m.name, m.kana)}
        <label>チーム<select name="team_id">${A.opt('', '（なし）', m.team_id || '')}${A.L.teams.map((t) => A.opt(t.id, t.name, m.team_id || '')).join('')}</select></label>
        <label>立場<select name="position_type">${Object.entries(POS_ALL).map(([v, l]) => A.opt(v, l, m.position_type)).join('')}</select></label>
        <label class="lz-check"><input type="checkbox" name="is_team_leader" ${m.is_team_leader ? 'checked' : ''}>チームの代表（スコアの確定、クーポンの発行、非公開設定）</label>
        <label>店舗スタッフ<select name="staff_store_id">${A.opt('', '（スタッフではない）', m.staff_store_id || '')}${A.L.stores.map((s) => A.opt(s.id, s.name, m.staff_store_id || '')).join('')}</select></label>
        <label>状態<select name="status">${[['active', '利用中'], ['pending', '承認待ち'], ['stopped', '停止']].map(([v, l]) => A.opt(v, l, m.status)).join('')}</select></label>
        <label class="lz-check"><input type="checkbox" name="is_admin" ${m.is_admin ? 'checked' : ''} ${m.user_id === M().user_id ? 'disabled' : ''}>LUMOSの管理者</label>
        ${A.ptOn && A.ptOn() ? `<label class="lz-check"><input type="checkbox" name="pt_frozen" ${m.pt_frozen ? 'checked' : ''}><span><b>応援ptの利用を止める</b><span class="small muted">転売などが分かったときに。販売・送る・使うができなくなります（無料の応援はできます）</span></span></label>` : ''}`,
      async (v) => {
        const nm = readName(v);
        if (nm.err) throw new Error(nm.err);
        const row = { name: nm.name, kana: nm.kana, team_id: v.team_id || null, position_type: v.position_type, is_team_leader: v.is_team_leader === '1', staff_store_id: v.staff_store_id || null, status: v.status };
        if (m.user_id !== M().user_id) row.is_admin = v.is_admin === '1';
        chk(await A.sb.from('members').update(row).eq('user_id', id));
        if (A.ptOn && A.ptOn() && (v.pt_frozen === '1') !== !!m.pt_frozen) chk(await A.sb.rpc('pt_set_frozen', { p_member: id, p_frozen: v.pt_frozen === '1' }));
        await done('保存しました');
      });
    }
    if (a === 'rule') {
      const r = A.X.rules.find((x) => x.id === id) || { recipients: 'played', game_scope: 'all', active: true, store_ids: [], trigger_kind: 'win', sort: 0 };
      sheetForm(`<h2>${id ? 'クーポンの出し方の編集' : 'クーポンの出し方の追加'}</h2>
        <label>クーポンの名前<input name="name" required value="${esc(r.name || '')}" placeholder="例：勝利クーポン"></label>
        <label>条件<select name="trigger_kind">${TRIGGERS.map(([v, l]) => A.opt(v, l, r.trigger_kind)).join('')}</select></label>
        <label>条件の数（○点・○本など。不要なら空欄）<input name="threshold" type="number" min="1" value="${esc(r.threshold || '')}"></label>
        <label>受け取る人（チームの結果のとき）<select name="recipients">${Object.entries(RECIP).filter(([v]) => v !== 'achiever').map(([v, l]) => A.opt(v, l, r.recipients)).join('')}</select></label>
        <div class="small muted">個人の成績の条件は達成した本人に、練習試合の成立は両チームの選手に届きます。</div>
        <label>クーポンの内容<input name="benefit" required value="${esc(r.benefit || '')}" placeholder="例：ドリンク1杯無料"></label>
        <label>有効期限（発行から何日。空欄なら期限なし）<input name="valid_days" type="number" min="1" value="${esc(r.valid_days || '')}"></label>
        <label>対象の試合<select name="game_scope">${[['all', 'すべての試合'], ['official', '公式戦・大会のみ'], ['practice', '練習試合・オープン戦のみ']].map(([v, l]) => A.opt(v, l, r.game_scope)).join('')}</select></label>
        <h3>使える店</h3>${checkStores(r.store_ids || [])}
        <label>並び順<input name="sort" type="number" value="${esc(r.sort || 0)}"></label>
        <label class="lz-check"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}>この出し方を使う</label>`,
      async (v) => {
        const kind = (TRIG[v.trigger_kind] || [])[2];
        const row = { name: v.name, trigger_kind: v.trigger_kind, threshold: v.threshold ? Number(v.threshold) : null, recipients: kind === 'personal' ? 'achiever' : v.recipients, benefit: v.benefit, valid_days: v.valid_days ? Number(v.valid_days) : null, game_scope: v.game_scope, store_ids: v.store_ids || [], sort: Number(v.sort) || 0, active: v.active === '1' };
        chk(id ? await A.sb.from('coupon_rules').update(row).eq('id', id) : await A.sb.from('coupon_rules').insert(row));
        await done('保存しました');
      });
    }
    if (a === 'store') {
      const s = A.L.stores.find((x) => x.id === id) || { active: true, sort: 0 };
      sheetForm(`<h2>${id ? '店舗の編集' : '店舗の追加'}</h2>
        <label>店名<input name="name" required value="${esc(s.name || '')}"></label>
        <label>並び順<input name="sort" type="number" value="${esc(s.sort || 0)}"></label>
        <label class="lz-check"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}>利用中</label>`,
      async (v) => {
        const row = { name: v.name, sort: Number(v.sort) || 0, active: v.active === '1' };
        chk(id ? await A.sb.from('stores').update(row).eq('id', id) : await A.sb.from('stores').insert(row));
        await done('保存しました');
      });
    }
  }

  // ---------- 画面の共通部分 ----------
  // 他チームの記録を見ているときの帯、上のバーの表示
  const render0 = A.render;
  A.render = () => {
    const m = A.L.member;
    if (A.me && m) {
      // 承認待ち・停止中は、案内の画面へ
      if (m.status !== 'active') { A.afterAuth(); return; }
      // 利用規約（いまの版）にまだ同意していないときは、確認の画面へ
      if (A.needTerms && A.needTerms(m)) { A.afterAuth(); return; }
      // 店舗スタッフは、店舗の画面と開発者メニューだけ
      if (m.position_type === 'staff' && !m.is_admin && !['store', 'dev'].includes(A.route().name)) { location.replace('#/store'); return; }
    }
    render0();
    if (!A.me) return;
    const staffOnly = m && m.position_type === 'staff' && !m.is_admin;
    document.getElementById('tabbar').hidden = staffOnly;
    document.body.classList.toggle('lz-staff', !!staffOnly);
    if (document.body.classList.contains('lz-check-overflow')) setTimeout(A.markOverflow, 300);
    const who = document.getElementById('who');
    if (who) who.textContent = `${M().name || ''}${M().is_admin ? '（管理者）' : M().is_team_leader ? '（代表）' : M().position_type === 'supporter' ? '（応援者）' : M().position_type === 'staff' ? `（${storeName(M().staff_store_id)}）` : ''}`;
    if (who) who.setAttribute('href', staffOnly ? '#/store' : '#/mypage');
    const b = document.getElementById('banner');
    if (!A.viewingOther() && M().is_developer && A.X.devNew > 0 && A.route().name !== 'dev') {
      b.innerHTML = `<span>新規の依頼が届いています（${A.X.devNew}件）</span> <a class="btn sm" href="#/dev">開く</a>`;
      b.hidden = false; b.dataset.lz = 'dev';
    } else if (b.dataset.lz === 'dev') { b.hidden = true; b.dataset.lz = ''; }
    if (A.viewingOther()) {
      b.innerHTML = `<span>${esc(A.lteamName(A.L.viewTeam))} の記録を表示中（見るだけ）</span> <button class="sm" id="backOwn">自チームに戻る</button>`;
      b.hidden = false;
      document.getElementById('backOwn').onclick = () => A.viewTeam(null);
    } else if (b && b.querySelector('#backOwn')) b.hidden = true;
  };
  // 他チームを見ているときは、試合の画面以外へ移ったら自チームに戻す
  window.addEventListener('hashchange', () => {
    if (!A.viewingOther()) return;
    const n = A.route().name;
    if (!['games', 'game', 'gamelog', 'stats', 'pstats', 'analysis', 'report', 'team', 'player', 'tournaments', 'tournament', 'live'].includes(n)) A.viewTeam(null);
  });

  // 試合の詳細：確定した試合で、まだクーポンを出していないときに発行できるボタン
  const gameView = A.views.game;
  if (gameView) {
    const r0 = gameView.render;
    gameView.render = (r) => {
      const out = r0(r);
      const g = A.G[r.args[0]];
      if (!g) return out;
      const html = typeof out === 'string' ? out : out.html;
      const live = g.status === 'live' ? '<span class="lz-livetag"><i aria-hidden="true"></i>LIVE中</span>' : '';
      let extra = `<div class="card lz-row"><div>${live}<span class="small">試合の経過を、一球速報のような画面で見られます。</span></div><span><a class="btn sm${g.status === 'live' ? ' primary' : ''}" href="#/live/${esc(g.id)}">LIVEで見る</a>${A.canWriteTeam() && !A.viewingOther() ? ` <button class="sm" data-act="lzShare">共有URL</button>` : ''}</span></div>`;
      if (!A.viewingOther() && A.isLeaderL() && g.locked === '1') extra += `<div class="card lz-row"><div class="small">この試合の結果で、クーポンの条件に合った会員にクーポンを発行します（同じ人に二重には出ません）。</div><button class="sm primary" data-act="lzIssue">クーポンを発行</button></div>`;
      const on = { ...((out && out.on) || {}), lzShare: () => A.shareRecord('games', g.id), lzIssue: async () => { const n = await A.issueCoupons(g.id); if (!n) A.toast('新しく発行するクーポンはありませんでした'); await A.loadExtra(); } };
      return typeof out === 'string' ? { html: html + extra, on } : { ...out, html: html + extra, on };
    };
  }

  // 試合の予定の詳細：共有URLのボタン（公式戦・オープン戦）
  const evView = A.views.event;
  if (evView) {
    const e0 = evView.render;
    evView.render = (r) => {
      const out = e0(r);
      const e = A.E[r.args[0]];
      if (!e || !A.isGameType(e.type) || A.viewingOther() || !A.canWriteTeam()) return out;
      const html = typeof out === 'string' ? out : out.html;
      const g = e.game_id && A.G[e.game_id];
      const extra = `<div class="card lz-row"><div class="small">この試合の予定をURLで共有できます。ログインしなくても、試合前は予定、試合中はLIVE、試合後は結果が見られます。</div><span>${g ? `<a class="btn sm" href="#/live/${esc(g.id)}">LIVE</a> ` : ''}<button class="sm primary" data-act="lzShareEv">共有URL</button></span></div>`;
      const on = { ...((out && out.on) || {}), lzShareEv: () => A.shareRecord('events', e.id) };
      return typeof out === 'string' ? { html: html + extra, on } : { ...out, html: html + extra, on };
    };
  }
})();
