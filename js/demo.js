// デモ（GitHub Pages）だけで動く部分：URLを開くだけで、選手A・応援者B・店舗担当者Cとして入る
// ?demo=player / ?demo=supporter / ?demo=store
(function () {
  const A = window.App;
  const cfg = window.LUMOS_CONFIG || {};
  if (!cfg.demo) return;
  const PERSONA = {
    player: { label: '選手A（野球 一郎・チームの代表）', short: '選手A', intent: 'member', hash: '#/home' },
    supporter: { label: '応援者B（応援 花子）', short: '応援者B', intent: 'member', hash: '#/home' },
    store: { label: '店舗担当者C（店舗 三郎・BAR LUMOS）', short: '店舗担当者C', intent: 'store', hash: '#/store' },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getP = () => { try { return localStorage.getItem('lz_demo') || ''; } catch (e) { return ''; } };
  function banner() {
    let b = document.getElementById('lzDemo');
    if (!b) { b = document.createElement('div'); b.id = 'lzDemo'; b.className = 'lz-demo'; document.body.insertBefore(b, document.body.firstChild); }
    const cur = getP();
    const base = location.pathname;
    b.innerHTML = `<span class="lz-demo-tag">デモ</span><span class="lz-demo-who">${cur && PERSONA[cur] ? esc(PERSONA[cur].label) + 'で表示中' : '架空のデータで動いています'}</span>
      <span class="lz-demo-sw">${Object.entries(PERSONA).map(([k, p]) => `<a href="${esc(base)}?demo=${k}" class="${k === cur ? 'on' : ''}">${esc(p.short)}</a>`).join('')}</span>`;
  }
  const s0 = A.start;
  A.start = async () => {
    const p = new URLSearchParams(location.search).get('demo');
    if (p && PERSONA[p]) {
      const root = document.getElementById('app');
      if (root) root.innerHTML = `<div class="card" style="margin:40px 16px">${esc(PERSONA[p].label)}として開いています…</div>`;
      try {
        await A.sb.auth.signOut().catch(() => {});
        const { data, error } = await A.sb.functions.invoke('demo-login', { body: { persona: p } });
        if (error || !data || data.result !== 'ok') throw new Error('デモに入れませんでした。時間をおいて開き直してください');
        const r = await A.sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
        if (r.error) throw r.error;
        try { localStorage.setItem('lz_intent', PERSONA[p].intent); localStorage.setItem('lz_demo', p); localStorage.removeItem('lz_pinreset'); } catch (e) { /* noop */ }
        if (A.L) { A.L.member = null; A.L.hasPin = false; }
        history.replaceState(null, '', location.pathname + PERSONA[p].hash);
      } catch (x) {
        banner();
        if (root) root.innerHTML = `<div class="card st-no" style="margin:40px 16px">${esc(A.jaError ? A.jaError(x) : x.message)}</div>`;
        return;
      }
    }
    banner();
    return s0();
  };
})();
