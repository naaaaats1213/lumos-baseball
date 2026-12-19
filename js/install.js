// LUMOS：ホーム画面に追加（URLのコピー・Safariで開く・Chromeで開く・共有画面を出す）
(function () {
  'use strict';
  const A = window.App;
  const esc = A.esc;
  const SV = (size, body) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  A.homeIcon = (s = 22) => SV(s, '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M12 8.5v6M9 11.5h6"/>');
  const IC = {
    copy: SV(20, '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    safari: SV(20, '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>'),
    chrome: SV(20, '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5h8M9 13.8L5 6.8M15 13.8l-4 7"/>'),
    share: SV(20, '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
    add: SV(20, '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>'),
  };

  // 端末とブラウザの見分け
  const env = () => {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    const inApp = /Line\/|FBAN|FBAV|Instagram|MicroMessenger|KAKAOTALK/i.test(ua);
    const chromeIOS = /CriOS/.test(ua);
    const safari = ios && !chromeIOS && !/FxiOS|EdgiOS/.test(ua) && !inApp;
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    return { ios, android, inApp, chromeIOS, safari, standalone };
  };
  // アプリのURL（#やデモ用の ?demo= は付けない）
  const appUrl = () => location.origin + location.pathname;

  // Android の Chrome などが出す「インストール」の合図をとっておく
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      t.remove(); return ok;
    }
  };

  A.views.install = {
    tab: 'mypage',
    render() {
      const e = env();
      const url = appUrl();
      const host = url.replace(/^https:\/\//, '');
      const steps = e.ios
        ? `<ol class="lz-steps"><li>Safariでこのページを開きます（下の「Safariで開く」。開けないときは「URLをコピー」して、Safariのアドレス欄に貼り付けます）。</li><li>画面の下（iPadは上）の共有ボタン ${IC.share} を押します。下の「共有画面を出す」でも開けます。</li><li>「ホーム画面に追加」を選び、右上の「追加」を押します。</li></ol>`
        : e.android
          ? `<ol class="lz-steps"><li>Chromeでこのページを開きます（下の「Chromeで開く」。開けないときは「URLをコピー」して、Chromeのアドレス欄に貼り付けます）。</li><li>「ホーム画面に追加する」ボタンを押します。出ないときは、右上の︙から「ホーム画面に追加」を選びます。</li><li>「追加」（または「インストール」）を押します。</li></ol>`
          : '<ol class="lz-steps"><li>スマートフォンで、このアプリのURLを開きます（「URLをコピー」して、自分あてにメッセージなどで送ると便利です）。</li><li>iPhoneはSafari、AndroidはChromeで開き、「ホーム画面に追加」を選びます。</li></ol>';
      return {
        html: `<h1>ホーム画面に追加</h1>
        <div class="card lz-inst-head"><img src="icons/apple-touch-icon.png" width="60" height="60" alt="LUMOSのアイコン"><div><b>LUMOS</b><div class="small muted">ホーム画面のアイコンから、すぐに開けるようになります。</div></div></div>
        ${e.standalone ? '<div class="card st-ok small">いまは、ホーム画面のアイコンから開いています。追加はすんでいます。</div>' : ''}
        ${e.inApp ? '<div class="card lz-alert small">LINEなどのアプリの中で開いています。この画面からはホーム画面に追加できないので、SafariかChromeで開いてください。</div>' : ''}
        <div class="lz-inst-btns">
          ${deferred ? `<button class="primary block" id="inAdd">${IC.add}<span>ホーム画面に追加する</span></button>` : ''}
          <button class="block" id="inCopy">${IC.copy}<span>URLをコピー</span></button>
          <button class="block" id="inSafari">${IC.safari}<span>Safariで開く</span></button>
          <button class="block" id="inChrome">${IC.chrome}<span>Chromeで開く</span></button>
          <button class="block" id="inShare">${IC.share}<span>共有画面を出す</span></button>
        </div>
        <div class="small muted lz-url">${esc(host)}</div>
        <section class="lz-sec"><h2>${e.ios ? 'iPhone・iPad' : e.android ? 'Android' : 'スマートフォン'}での追加のしかた</h2><div class="card small">${steps}</div></section>
        <p class="small muted">「Safariで開く」はiOS 17以降、「Chromeで開く」はChromeが入っているときに使えます。開けないときは「URLをコピー」を使ってください。</p>`,
        after: (root) => {
          const say = (m, bad) => A.toast(m, bad);
          const add = root.querySelector('#inAdd');
          if (add) add.onclick = async () => { deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; if (r && r.outcome === 'accepted') say('ホーム画面に追加しました'); A.render(); };
          root.querySelector('#inCopy').onclick = async () => say((await copy(url)) ? 'URLをコピーしました' : 'コピーできませんでした。URLを長押ししてコピーしてください', false);
          root.querySelector('#inSafari').onclick = () => {
            if (!e.ios) { say('Safariで開けるのは、iPhone・iPadだけです。URLをコピーして使ってください', true); return; }
            location.href = 'x-safari-' + url;
          };
          root.querySelector('#inChrome').onclick = () => {
            if (e.ios) location.href = url.replace(/^https:/, 'googlechromes:');
            else if (e.android) location.href = `intent://${host}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
            else { window.open(url, '_blank'); }
          };
          root.querySelector('#inShare').onclick = async () => {
            if (navigator.share) { try { await navigator.share({ title: 'LUMOS', url }); } catch (x) { /* 閉じたとき */ } return; }
            say((await copy(url)) ? 'この端末では共有画面を出せないので、URLをコピーしました' : '共有画面を出せませんでした', false);
          };
        },
      };
    },
  };
})();
