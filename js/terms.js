// LUMOS：利用規約（登録時の同意）
// チェック欄は、利用規約を一度開くまで押せない。規約の版（TERMS_VERSION）を変えたら、全員にもう一度同意してもらう
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  A.TERMS_VERSION = '2026-12-19';
  const TBC = (t) => `<b class="lz-tbc">【要確認】${esc(t || '')}</b>`;

  A.termsHtml = () => `<div class="lz-terms">
    <h2>LUMOS 利用規約</h2>
    <div class="small muted">版：${esc(A.TERMS_VERSION.replace(/-0?/g, '/'))}</div>
    <ol>
      <li><b>このアプリについて</b><br>LUMOS（以下「このアプリ」）は、系列店と大分県の社会人野球チームの会員のためのアプリです。運営：${TBC('（LUMOS側の会社名）')}。システムの提供：Haloアプリ開発。</li>
      <li><b>会員登録とログイン</b><br>本人のメールアドレスで、1人1つのアカウントを登録してください。ログインのパスワード（数字4桁）は、ほかの人に教えないでください。</li>
      <li><b>記録の公開</b><br>スコアや選手名は、チームの非公開設定にしたがって、ほかのチームの会員に表示されます。LUMOSの管理者は、設定にかかわらずすべて見られます。</li>
      <li><b>応援</b><br>「公開する」を選んだ応援（ひとことを含む）は、ログインした会員みんなに表示されます。名前を出さずに送ることもできます。選手名を非公開にしているチームの選手あての応援は公開されません。送った人・受け取った人・LUMOSの管理者は、応援の公開をやめられます。</li>
      <li><b>クーポン</b><br>クーポンは系列店で使えます。期限と条件は、クーポンに書いてあるとおりです。現金には替えられません。</li>
      <li><b>してはいけないこと</b><br>ほかの人になりすますこと、悪口や嫌がらせ、ほかの人の個人情報を書くこと、クーポンなどの売り買い、アプリを正しくない方法で使うこと。</li>
      <li><b>個人情報</b><br>名前・メールアドレス・誕生日（任意）・試合の記録は、このアプリの運営のためにだけ使います。法令にもとづく場合を除き、ほかの会社や人には渡しません。詳しい取り扱い：${TBC('（プライバシーポリシー）')}</li>
      <li><b>利用の停止</b><br>この規約に反したときは、応援の公開をやめたり、アカウントの利用を止めたりすることがあります。</li>
      <li><b>未成年の方</b><br>${TBC('（未成年の会員の扱い）')}</li>
      <li><b>規約の変更</b><br>規約を変えるときは、アプリでお知らせし、もう一度同意をお願いします。</li>
      <li><b>お問い合わせ</b><br>系列店のスタッフ、または ${TBC('（問い合わせ先）')}</li>
    </ol>
    ${A.ptOn && A.ptOn() ? '<p class="small">応援ptを使うときは、<a href="#/pt-terms">応援ptの決まり</a>にもしたがってください。</p>' : ''}
  </div>`;

  // 登録画面に入れる同意欄。規約を開くまで、チェック欄は押せない
  A.termsBlock = () => `<div class="lz-agree" id="lzAgree">
    <button type="button" class="block" id="lzTermsOpen">利用規約を読む</button>
    <label class="lz-check lz-agree-ck"><input type="checkbox" id="lzTermsCk" disabled><span><b>利用規約に同意する</b><span class="small muted" id="lzTermsNote">利用規約を開くと、チェックできます</span></span></label>
  </div>`;
  A.bindTerms = (root) => {
    const open = root.querySelector('#lzTermsOpen'), ck = root.querySelector('#lzTermsCk'), note = root.querySelector('#lzTermsNote');
    if (!open) return;
    open.onclick = () => {
      A.sheet(`${A.termsHtml()}<div class="actions"><button class="primary" data-act="ok">読みました</button></div>`, { ok: A.closeSheet });
      ck.disabled = false; note.textContent = '内容を確認したら、チェックしてください';
      open.textContent = '利用規約をもう一度読む';
    };
  };
  A.termsChecked = (root) => { const ck = root.querySelector('#lzTermsCk'); return !!(ck && ck.checked); };
  A.agreeTerms = async () => { A.sbChk(await A.sb.rpc('agree_terms', { p_version: A.TERMS_VERSION })); if (A.L.member) A.L.member.terms_version = A.TERMS_VERSION; };
  A.needTerms = (m) => !!m && m.terms_version !== A.TERMS_VERSION;

  // 登録ずみで、いまの版にまだ同意していない会員に出す画面
  A.renderTermsAgree = (shell) => {
    const root = document.getElementById('app');
    document.getElementById('tabbar').hidden = true;
    root.innerHTML = shell(`<div class="card"><h1>利用規約の確認</h1>
      <p class="small">続けて使うには、利用規約への同意が必要です。</p>
      ${A.termsBlock()}
      <button class="primary block" id="lzTermsGo" style="margin-top:12px">同意して進む</button>
      <p id="lzTermsErr" class="small st-no"></p>
      <button class="ghost block" id="lzTermsOut" style="margin-top:6px">ログアウト</button></div>`);
    A.bindTerms(root);
    root.querySelector('#lzTermsGo').onclick = async () => {
      const err = root.querySelector('#lzTermsErr');
      if (!A.termsChecked(root)) { err.textContent = '利用規約を開いて内容を確認し、「同意する」にチェックしてください'; return; }
      try { await A.agreeTerms(); A.afterAuth(); } catch (x) { err.textContent = A.jaError(x); }
    };
    root.querySelector('#lzTermsOut').onclick = async () => { await A.sb.auth.signOut(); A.renderLogin('top'); };
  };

  A.views.terms = { tab: 'mypage', render: () => `<h1>利用規約</h1><div class="card">${A.termsHtml()}<div class="small muted">同意した日：${esc(A.L.member && A.L.member.terms_agreed_at ? A.L.member.terms_agreed_at.slice(0, 10).replace(/-0?/g, '/') : '')}</div></div>` };
})();
