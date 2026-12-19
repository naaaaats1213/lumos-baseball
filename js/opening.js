// LUMOS：オープニング（アプリを開いたとき、1回の起動につき1回。画面を押すと飛ばせる）
(function () {
  'use strict';
  try { if (sessionStorage.getItem('lz_op')) return; sessionStorage.setItem('lz_op', '1'); } catch (e) { /* 保存できない端末でも出す */ }
  if (/[?&]noop=1/.test(location.search)) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'lz-op' + (reduce ? ' still' : '');
  el.setAttribute('role', 'presentation');
  el.innerHTML = `<div class="lz-op-in">
    <svg class="lz-op-ball" viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">
      <circle class="b" cx="60" cy="60" r="50"/>
      <path class="s s1" d="M36 18 Q58 60 36 102"/>
      <path class="s s2" d="M84 18 Q62 60 84 102"/>
      <path class="st st1" d="M40 26l7 -3M44 36l7 -2M46 47l7 -1M46 60h7M46 73l7 1M44 84l7 2M40 94l7 3"/>
      <path class="st st2" d="M80 26l-7 -3M76 36l-7 -2M74 47l-7 -1M74 60h-7M74 73l-7 1M76 84l-7 2M80 94l-7 3"/>
    </svg>
    <div class="lz-op-logo"><svg viewBox="0 0 220 56" width="220" height="56" aria-label="LUMOS"><text x="110" y="45" text-anchor="middle" font-size="48" font-weight="900" font-style="italic" fill="#fff" stroke="#0e4a22" stroke-width="7" paint-order="stroke" font-family="Arial Black, Hiragino Sans, sans-serif">LUMOS</text></svg></div>
    <div class="lz-op-sub">野球アプリ</div>
  </div>
  <div class="lz-op-skip">押すと飛ばせます</div>`;
  const close = () => {
    if (el.classList.contains('out')) return;
    el.classList.add('out');
    setTimeout(() => el.remove(), 380);
  };
  el.addEventListener('click', close);
  const mount = () => { document.body.appendChild(el); setTimeout(close, reduce ? 900 : 2600); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
